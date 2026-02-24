"""
1Кооперативный — Python Backend (Flask)
All DB calls use PostgreSQL directly.
"""

import os
import re as _re
import json
import hashlib
import time
import smtplib
import threading
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from collections import defaultdict
from contextlib import contextmanager

from flask import Flask, request, jsonify, send_from_directory, abort, g
from flask_cors import CORS
import hmac
import base64
import gzip as _gzip
from io import BytesIO
from dotenv import load_dotenv
import psycopg2
import psycopg2.extras
from psycopg2.pool import ThreadedConnectionPool

load_dotenv()

# ── Config ──────────────────────────────────────
DATABASE_URL = os.environ.get("DATABASE_URL", "postgresql://coop:coop@localhost:5432/coop")
SECRET_KEY = os.environ.get("SERVER_SECRET", "coop-secret-change-me")

# ── SMTP Config ─────────────────────────────────
SMTP_HOST = os.environ.get("SMTP_HOST", "")
SMTP_PORT = int(os.environ.get("SMTP_PORT", "587"))
SMTP_USER = os.environ.get("SMTP_USER", "")
SMTP_PASS = os.environ.get("SMTP_PASS", "")
SMTP_FROM = os.environ.get("SMTP_FROM", SMTP_USER or "noreply@1kooperativniy.ru")
SMTP_ENABLED = bool(SMTP_HOST and SMTP_USER and SMTP_PASS)

if not SMTP_ENABLED:
    print("⚠️  SMTP not configured — email notifications disabled.")
    print(f"   SMTP_HOST={'SET' if SMTP_HOST else 'MISSING'}, SMTP_USER={'SET' if SMTP_USER else 'MISSING'}, SMTP_PASS={'SET' if SMTP_PASS else 'MISSING'}")
    print("   Set SMTP_HOST, SMTP_USER, SMTP_PASS in .env to enable emails")
else:
    print(f"✅ SMTP configured: {SMTP_HOST}:{SMTP_PORT} as {SMTP_USER}")

# ── Upload directory for files ──
UPLOAD_DIR = os.path.join(os.path.dirname(__file__), "uploads")
os.makedirs(UPLOAD_DIR, exist_ok=True)

app = Flask(__name__, static_folder=None)
app.config['MAX_CONTENT_LENGTH'] = 50 * 1024 * 1024  # 50 MB
CORS(app, resources={r"/api/*": {"origins": "*"}})


# ── PostgreSQL connection pool ─────────────────
_pool = None

def get_pool():
    global _pool
    if _pool is None:
        _pool = ThreadedConnectionPool(2, 20, DATABASE_URL)
    return _pool

@contextmanager
def get_db():
    pool = get_pool()
    conn = pool.getconn()
    try:
        conn.autocommit = False
        cur = conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor)
        yield cur
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        cur.close()
        pool.putconn(conn)


# ── Gzip compression middleware ────────────────
@app.after_request
def compress_response(response):
    if (
        response.status_code < 200 or response.status_code >= 300
        or response.direct_passthrough
        or 'Content-Encoding' in response.headers
        or len(response.get_data()) < 500
    ):
        return response
    accept_enc = request.headers.get('Accept-Encoding', '')
    if 'gzip' not in accept_enc.lower():
        return response
    ct = response.content_type or ''
    if not any(t in ct for t in ('text/', 'json', 'javascript', 'css', 'svg', 'xml')):
        return response
    buf = BytesIO()
    with _gzip.GzipFile(fileobj=buf, mode='wb', compresslevel=6) as gz:
        gz.write(response.get_data())
    response.set_data(buf.getvalue())
    response.headers['Content-Encoding'] = 'gzip'
    response.headers['Content-Length'] = len(response.get_data())
    response.headers['Vary'] = 'Accept-Encoding'
    return response


@app.after_request
def admin_token_refresh(response):
    """Auto-refresh admin token if older than 30 min. Sent via response header."""
    try:
        payload = getattr(g, 'admin_payload', None)
        if payload:
            age = time.time() - payload.get("ts", 0)
            if age > ADMIN_TOKEN_REFRESH:
                new_token = _create_admin_token(payload)
                response.headers['X-Admin-Token-Refresh'] = new_token
    except Exception:
        pass
    return response


# ── Rate limiting ───────────────────────────────
_rate_store: dict[str, list[float]] = defaultdict(list)
RATE_LIMIT = 30  # requests per minute per IP

# ── Admin HMAC-signed tokens (stateless, survives server restarts) ────
ADMIN_TOKEN_TTL = 3600  # 1 hour inactivity window
ADMIN_TOKEN_REFRESH = 1800  # refresh token after 30 min


def _create_admin_token(admin_info: dict) -> str:
    """Create an HMAC-signed token. No server-side state needed."""
    payload = json.dumps({
        "id": admin_info.get("id", 0),
        "u": admin_info.get("username", "admin"),
        "ts": int(time.time())
    }, separators=(',', ':'))
    sig = hmac.new(SECRET_KEY.encode(), payload.encode(), hashlib.sha256).hexdigest()
    token = base64.urlsafe_b64encode(f"{payload}|{sig}".encode()).decode()
    return token


def _verify_admin_token() -> bool:
    """Verify HMAC-signed token. No server-side state needed."""
    auth = request.headers.get("Authorization", "")
    token_str = ""
    if auth.startswith("Bearer "):
        token_str = auth[7:]
    if not token_str:
        token_str = request.headers.get("X-Admin-Token", "")
    if not token_str:
        return False
    try:
        decoded = base64.urlsafe_b64decode(token_str).decode()
        payload_str, sig = decoded.rsplit("|", 1)
        expected = hmac.new(SECRET_KEY.encode(), payload_str.encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(sig, expected):
            return False
        payload = json.loads(payload_str)
        age = time.time() - payload.get("ts", 0)
        if age > ADMIN_TOKEN_TTL:
            return False
        # Store payload for potential token refresh
        g.admin_payload = payload
        return True
    except Exception:
        return False


def rate_limited():
    ip = request.remote_addr or "unknown"
    now = time.time()
    window = [t for t in _rate_store[ip] if now - t < 60]
    _rate_store[ip] = window
    if len(window) >= RATE_LIMIT:
        return True
    _rate_store[ip].append(now)
    return False


# ── Helpers ────────────────────────────────────
def hash_password(pw: str) -> str:
    """Simple SHA-256 hash for passwords. Better than plaintext."""
    return hashlib.sha256(pw.encode()).hexdigest()


def _normalize_address_part(part: str) -> str:
    s = part.strip().lower()
    s = s.replace('.', ' ').replace(',', ' ')
    prefixes = [
        r'^дом\s*', r'^д\s*', r'^улица\s*', r'^ул\s*',
        r'^город\s*', r'^гор\s*', r'^г\s*',
        r'^проспект\s*', r'^пр-кт\s*', r'^пр\s*',
        r'^переулок\s*', r'^пер\s*',
        r'^бульвар\s*', r'^б-р\s*',
        r'^шоссе\s*', r'^ш\s*',
    ]
    for prefix in prefixes:
        s = _re.sub(prefix, '', s, count=1)
    return s.strip()


def normalize_address_key(address: str) -> str:
    parts = [p.strip() for p in address.split(',') if p.strip()]
    normalized = []
    for p in parts[:3]:
        normalized.append(_normalize_address_part(p))
    return ', '.join(normalized)


def _find_forum_by_normalized_address(cur, address: str):
    target_key = normalize_address_key(address)
    if not target_key:
        return None
    try:
        cur.execute("SELECT * FROM coop_forums WHERE address_key NOT IN ('general', 'social')")
        forums = cur.fetchall()
        for f in (forums or []):
            existing_key = normalize_address_key(f.get("address_key", ""))
            if existing_key == target_key:
                return dict(f)
    except:
        pass
    return None


def _ensure_local_forum(cur, address: str):
    if not address:
        return
    parts = [p.strip() for p in address.split(',') if p.strip()]
    address_key = ', '.join(parts[:3])
    if not address_key:
        return
    try:
        cur.execute("SELECT id FROM coop_forums WHERE address_key = %s LIMIT 1", (address_key,))
        if cur.fetchone():
            return
        normalized_match = _find_forum_by_normalized_address(cur, address_key)
        if normalized_match:
            return
        cur.execute(
            "INSERT INTO coop_forums (name, address_key, description) VALUES (%s, %s, %s)",
            (address_key, address_key, f"Форум для адреса: {address_key}")
        )
        print(f"✅ Created local forum for: {address_key}")
    except Exception as e:
        print(f"⚠️ Forum creation error for '{address_key}': {e}")


def _row_to_dict(row):
    """Convert a RealDictRow to a plain dict with JSON-safe types."""
    if row is None:
        return None
    from decimal import Decimal
    d = dict(row)
    for k, v in d.items():
        if hasattr(v, 'isoformat'):
            d[k] = v.isoformat()
        elif isinstance(v, memoryview):
            d[k] = bytes(v).decode('utf-8', errors='replace')
        elif isinstance(v, Decimal):
            d[k] = float(v)
        elif k == 'items' and isinstance(v, (list, dict)):
            # JSONB comes as Python object — serialize to string for frontend compatibility
            d[k] = json.dumps(v, ensure_ascii=False)
    return d


def _rows_to_list(rows):
    return [_row_to_dict(r) for r in (rows or [])]


# ── Email helpers ──────────────────────────────
def _send_email_sync(to: str, subject: str, html_body: str):
    if not SMTP_ENABLED or not to:
        print(f"📧 Email skipped: SMTP_ENABLED={SMTP_ENABLED}, to={to or 'empty'}")
        return
    print(f"📧 Sending email to {to}: {subject}")
    try:
        msg = MIMEMultipart("alternative")
        msg["From"] = SMTP_FROM
        msg["To"] = to
        msg["Subject"] = subject
        msg.attach(MIMEText(html_body, "html", "utf-8"))
        with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=15) as s:
            s.ehlo()
            s.starttls()
            s.login(SMTP_USER, SMTP_PASS)
            s.send_message(msg)
        print(f"✅ Email sent to {to}")
    except Exception as e:
        print(f"❌ Email send error to {to}: {e}")
        app.logger.error(f"Email send error to {to}: {e}")


def send_email(to: str, subject: str, html_body: str):
    threading.Thread(target=_send_email_sync, args=(to, subject, html_body), daemon=True).start()


def _email_wrapper(content: str) -> str:
    return f"""<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f4f6f8;font-family:'Segoe UI',Roboto,Arial,sans-serif;-webkit-font-smoothing:antialiased">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6f8;padding:32px 16px">
<tr><td align="center">
<table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%">
  <tr><td style="background:linear-gradient(135deg,#2E7D32 0%,#43A047 100%);padding:28px 32px;border-radius:16px 16px 0 0;text-align:center">
    <div style="font-size:22px;font-weight:800;color:#fff;letter-spacing:-0.3px">1Кооперативный</div>
    <div style="font-size:12px;color:rgba(255,255,255,0.75);margin-top:4px;text-transform:uppercase;letter-spacing:1.5px">Закрытый потребительский кооператив</div>
  </td></tr>
  <tr><td style="background:#ffffff;padding:32px;border-left:1px solid #e8e8e8;border-right:1px solid #e8e8e8">
    {content}
  </td></tr>
  <tr><td style="background:#fafafa;padding:20px 32px;border-radius:0 0 16px 16px;border:1px solid #e8e8e8;border-top:none;text-align:center">
    <p style="margin:0;color:#999;font-size:12px;line-height:1.5">С уважением, команда <b style="color:#2E7D32">1Кооперативный</b></p>
    <p style="margin:6px 0 0;color:#bbb;font-size:11px">Это автоматическое письмо, пожалуйста, не отвечайте на него</p>
  </td></tr>
</table>
</td></tr></table>
</body></html>"""


def email_welcome(name: str, email: str):
    content = f"""
    <div style="text-align:center;margin-bottom:24px">
      <table width="64" height="64" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:0 auto 12px auto">
        <tr><td align="center" valign="middle" width="64" height="64" style="width:64px;height:64px;background:#E8F5E9;border-radius:50%;text-align:center;vertical-align:middle;font-size:28px;line-height:64px">
          &#128075;
        </td></tr>
      </table>
      <h2 style="margin:0;color:#1B5E20;font-size:22px;font-weight:700">Добро пожаловать, {name}!</h2>
    </div>
    <p style="color:#444;font-size:15px;line-height:1.6;margin:0 0 16px">Вы успешно зарегистрировались в закрытом потребительском кооперативе <b style="color:#2E7D32">1Кооперативный</b>.</p>
    <div style="background:#FFF8E1;border:1px solid #FFE082;border-radius:12px;padding:16px 20px;margin:20px 0">
      <p style="margin:0;font-size:14px;color:#F57F17;font-weight:600">&#9203; Заявка на рассмотрении</p>
      <p style="margin:6px 0 0;font-size:13px;color:#795548;line-height:1.5">Администратор рассмотрит вашу заявку. После одобрения вы получите уведомление и сможете оформлять заказы.</p>
    </div>
    <p style="color:#888;font-size:13px;line-height:1.5;margin:20px 0 0">Следите за обновлениями — мы скоро вернёмся к вам!</p>"""
    send_email(email, "Добро пожаловать в 1Кооперативный!", _email_wrapper(content))


def email_order_confirmation(name: str, email: str, order_id: int, total: float, items_str: str):
    try:
        items = json.loads(items_str) if isinstance(items_str, str) else items_str
        rows = "".join(
            f"<tr><td style='padding:10px 12px;border-bottom:1px solid #f0f0f0;font-size:14px;color:#333'>{it.get('name','')}</td>"
            f"<td style='padding:10px 12px;border-bottom:1px solid #f0f0f0;text-align:center;font-size:14px;color:#666'>{it.get('qty',1)}</td>"
            f"<td style='padding:10px 12px;border-bottom:1px solid #f0f0f0;text-align:right;font-size:14px;font-weight:600;color:#333'>{int(float(it.get('price',0)) * it.get('qty',1)):,} ₽</td></tr>"
            for it in items
        )
    except:
        rows = ""
    content = f"""
    <div style="text-align:center;margin-bottom:24px">
      <table width="64" height="64" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:0 auto 12px auto">
        <tr><td align="center" valign="middle" width="64" height="64" style="width:64px;height:64px;background:#E8F5E9;border-radius:50%;text-align:center;vertical-align:middle;font-size:28px;line-height:64px">
          &#9989;
        </td></tr>
      </table>
      <h2 style="margin:0;color:#1B5E20;font-size:22px;font-weight:700">Заказ #{order_id} принят!</h2>
      <p style="margin:6px 0 0;color:#888;font-size:14px">Здравствуйте, {name}!</p>
    </div>
    <p style="color:#444;font-size:15px;line-height:1.6;margin:0 0 20px">Ваш заказ успешно оформлен и будет обработан в ближайшее время.</p>
    <div style="background:#fafafa;border-radius:12px;overflow:hidden;border:1px solid #eee">
      <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">
        <thead><tr style="background:linear-gradient(135deg,#E8F5E9,#f5f5f5)">
          <th style="padding:12px;text-align:left;font-size:12px;color:#666;text-transform:uppercase;letter-spacing:0.5px;font-weight:600">Товар</th>
          <th style="padding:12px;text-align:center;font-size:12px;color:#666;text-transform:uppercase;letter-spacing:0.5px;font-weight:600">Кол-во</th>
          <th style="padding:12px;text-align:right;font-size:12px;color:#666;text-transform:uppercase;letter-spacing:0.5px;font-weight:600">Сумма</th>
        </tr></thead>
        <tbody>{rows}</tbody>
      </table>
    </div>
    <div style="background:linear-gradient(135deg,#2E7D32,#43A047);border-radius:12px;padding:16px 20px;margin:20px 0;text-align:center">
      <span style="color:rgba(255,255,255,0.8);font-size:13px">Итого к оплате</span>
      <div style="color:#fff;font-size:26px;font-weight:800;margin-top:4px">{int(total):,} ₽</div>
    </div>
    <p style="color:#888;font-size:13px;line-height:1.5;margin:0">Уведомление об изменении статуса заказа придёт на вашу электронную почту.</p>"""
    send_email(email, f"Заказ #{order_id} принят — 1Кооперативный", _email_wrapper(content))


def _email_order_status_change(name: str, email: str, order_id: int, total: float, new_status: str):
    """Send email when order status changes to processing/done/cancelled."""
    status_map = {
        "processing": ("В обработке", "#d4ac0d", "&#9881;", "#FEF9E7",
                        "Ваш заказ принят в обработку. Мы готовим вашу посылку."),
        "done": ("Выполнен", "#27ae60", "&#9989;", "#EAFAF1",
                 "Ваш заказ собран и готов! Ожидайте доставку."),
        "cancelled": ("Отменён", "#e74c3c", "&#10060;", "#FDEDEC",
                       "К сожалению, ваш заказ был отменён. Свяжитесь с администрацией, если это ошибка."),
    }
    info = status_map.get(new_status)
    if not info:
        return
    label, color, icon, bg_color, desc = info
    content = f"""
    <div style="text-align:center;margin-bottom:24px">
      <table width="64" height="64" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:0 auto 12px auto">
        <tr><td align="center" valign="middle" width="64" height="64" style="width:64px;height:64px;background:{bg_color};border-radius:50%;text-align:center;vertical-align:middle;font-size:28px;line-height:64px">
          {icon}
        </td></tr>
      </table>
      <h2 style="margin:0;color:{color};font-size:22px;font-weight:700">Заказ #{order_id} — {label}</h2>
      <p style="margin:6px 0 0;color:#888;font-size:14px">Здравствуйте, {name}!</p>
    </div>
    <div style="background:{bg_color};border:1px solid {color}40;border-radius:12px;padding:16px 20px;margin:20px 0">
      <p style="margin:0;font-size:14px;color:{color};font-weight:600">Статус: {label}</p>
      <p style="margin:6px 0 0;font-size:13px;color:#444;line-height:1.5">{desc}</p>
    </div>
    <div style="background:linear-gradient(135deg,#2E7D32,#43A047);border-radius:12px;padding:14px 20px;margin:16px 0;text-align:center">
      <span style="color:rgba(255,255,255,0.8);font-size:12px">Сумма заказа</span>
      <div style="color:#fff;font-size:22px;font-weight:800;margin-top:2px">{int(total):,} ₽</div>
    </div>"""
    send_email(email, f"Заказ #{order_id} — {label} | 1Кооперативный", _email_wrapper(content))


def email_forgot_password(name: str, email: str, temp_password: str):
    content = f"""
    <div style="text-align:center;margin-bottom:24px">
      <table width="64" height="64" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:0 auto 12px auto">
        <tr><td align="center" valign="middle" width="64" height="64" style="width:64px;height:64px;background:#FFF3E0;border-radius:50%;text-align:center;vertical-align:middle;font-size:28px;line-height:64px">
          &#128273;
        </td></tr>
      </table>
      <h2 style="margin:0;color:#1B5E20;font-size:22px;font-weight:700">Восстановление пароля</h2>
      <p style="margin:6px 0 0;color:#888;font-size:14px">Здравствуйте, {name}!</p>
    </div>
    <p style="color:#444;font-size:15px;line-height:1.6;margin:0 0 16px">Был запрошен сброс пароля для вашего аккаунта. Ваш временный пароль:</p>
    <div style="background:#f8f9fa;border:2px dashed #2E7D32;border-radius:12px;padding:20px;text-align:center;margin:20px 0">
      <div style="font-size:32px;font-weight:800;letter-spacing:4px;color:#1B5E20;font-family:monospace">{temp_password}</div>
    </div>
    <p style="color:#444;font-size:14px;line-height:1.6;margin:0 0 16px">Войдите с этим паролем, затем смените его в профиле.</p>
    <div style="background:#FFEBEE;border:1px solid #EF9A9A;border-radius:10px;padding:12px 16px;margin:16px 0">
      <p style="margin:0;font-size:13px;color:#C62828">⚠️ Если вы не запрашивали сброс пароля — проигнорируйте это письмо. Ваш аккаунт в безопасности.</p>
    </div>"""
    send_email(email, "Восстановление пароля — 1Кооперативный", _email_wrapper(content))


# ── Static files ────────────────────────────────
FRONTEND_DIST = os.path.join(os.path.dirname(__file__), "frontend", "dist")


@app.route("/")
def serve_index():
    return send_from_directory(FRONTEND_DIST, "index.html")


@app.route("/forums")
def serve_forums_page():
    return send_from_directory(FRONTEND_DIST, "index.html")


@app.route("/assets/<path:filename>")
def serve_assets(filename):
    resp = send_from_directory(os.path.join(FRONTEND_DIST, "assets"), filename)
    resp.headers['Cache-Control'] = 'public, max-age=31536000, immutable'
    return resp


@app.route("/admin")
@app.route("/admin.html")
def serve_admin():
    return send_from_directory(".", "admin.html")


@app.route("/logo.png")
def serve_logo():
    return send_from_directory(os.path.dirname(__file__), "logo.png")


@app.route("/uploads/<path:filename>")
def serve_upload(filename):
    return send_from_directory(UPLOAD_DIR, filename)


# ══════════════════════════════════════════════════
#  PUBLIC API
# ══════════════════════════════════════════════════

@app.route("/api/data")
def api_data():
    if rate_limited():
        return jsonify({"error": "rate limit"}), 429
    try:
        with get_db() as cur:
            cur.execute("SELECT * FROM coop_categories ORDER BY created_at ASC")
            cats = _rows_to_list(cur.fetchall())
            cur.execute("SELECT * FROM coop_subcategories ORDER BY created_at ASC")
            subcats = _rows_to_list(cur.fetchall())
            cur.execute("SELECT * FROM coop_products ORDER BY created_at ASC")
            prods = _rows_to_list(cur.fetchall())
            cur.execute("SELECT * FROM coop_product_images ORDER BY sort_order ASC, id ASC")
            imgs = _rows_to_list(cur.fetchall())
            # Attach images array to each product
            img_map: dict = {}
            for img in imgs:
                pid = img.get("product_id")
                if pid not in img_map:
                    img_map[pid] = []
                img_map[pid].append(img)
            for p in prods:
                p["images"] = img_map.get(p["id"], [])
            cur.execute("SELECT * FROM coop_suppliers ORDER BY name ASC")
            supps = _rows_to_list(cur.fetchall())
            cur.execute("SELECT * FROM coop_music ORDER BY sort_order ASC")
            music = _rows_to_list(cur.fetchall())
        return jsonify({"categories": cats, "subcategories": subcats, "products": prods, "suppliers": supps, "music": music})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/register", methods=["POST"])
def api_register():
    if rate_limited():
        return jsonify({"error": "rate limit"}), 429
    d = request.json or {}
    full_name = (d.get("full_name") or "").strip()
    phone = (d.get("phone") or "").strip()
    address = (d.get("address") or "").strip()
    password = (d.get("password") or "").strip()
    telegram_username = (d.get("telegram_username") or "").strip()
    email = (d.get("email") or "").strip()
    if not full_name or not phone or not address or not password:
        return jsonify({"error": "Заполните все обязательные поля"}), 400
    if len(password) < 6:
        return jsonify({"error": "Пароль минимум 6 символов"}), 400
    try:
        with get_db() as cur:
            cur.execute("SELECT id FROM coop_users WHERE phone = %s LIMIT 1", (phone,))
            if cur.fetchone():
                return jsonify({"error": "Пользователь с таким номером уже существует"}), 409
            cur.execute(
                """INSERT INTO coop_users (full_name, phone, address, password, telegram_username, email, is_approved)
                   VALUES (%s, %s, %s, %s, %s, %s, FALSE) RETURNING *""",
                (full_name, phone, address, hash_password(password), telegram_username, email)
            )
            user = _row_to_dict(cur.fetchone())
            user.pop("password", None)
            _ensure_local_forum(cur, address)
        if email:
            email_welcome(full_name, email)
        return jsonify({"user": user})
    except Exception as e:
        app.logger.error(f"Registration error: {e}")
        return jsonify({"error": f"Ошибка регистрации: {e}"}), 500


@app.route("/api/login", methods=["POST"])
def api_login():
    if rate_limited():
        return jsonify({"error": "rate limit"}), 429
    d = request.json or {}
    phone = (d.get("phone") or "").strip()
    password = (d.get("password") or "").strip()
    if not phone or not password:
        return jsonify({"error": "Заполните все поля"}), 400
    pw_hash = hash_password(password)
    try:
        with get_db() as cur:
            cur.execute("SELECT * FROM coop_users WHERE phone = %s AND password = %s LIMIT 1", (phone, pw_hash))
            user = cur.fetchone()
            if not user:
                # Fallback: try plaintext password for legacy users
                cur.execute("SELECT * FROM coop_users WHERE phone = %s AND password = %s LIMIT 1", (phone, password))
                user = cur.fetchone()
                if user:
                    cur.execute("UPDATE coop_users SET password = %s WHERE id = %s", (pw_hash, user['id']))
            if not user:
                return jsonify({"error": "Неверный номер или пароль"}), 401
            user = _row_to_dict(user)
            if user.get("is_blocked"):
                return jsonify({"error": "Ваш аккаунт заблокирован. Обратитесь к администратору."}), 403
            if user.get("is_approved") is False:
                return jsonify({"error": "Ваша заявка ещё не одобрена администратором. Ожидайте уведомления на email."}), 403
            user.pop("password", None)
            return jsonify({"user": user})
    except Exception as e:
        return jsonify({"error": "Ошибка входа"}), 500


@app.route("/api/user/<int:user_id>")
def api_get_user(user_id):
    if rate_limited():
        return jsonify({"error": "rate limit"}), 429
    try:
        with get_db() as cur:
            cur.execute("SELECT * FROM coop_users WHERE id = %s LIMIT 1", (user_id,))
            user = cur.fetchone()
        if not user:
            return jsonify({"error": "not found"}), 404
        user = _row_to_dict(user)
        user.pop("password", None)
        return jsonify({"user": user})
    except:
        return jsonify({"error": "error"}), 500


@app.route("/api/user/<int:user_id>", methods=["PATCH"])
def api_update_user(user_id):
    if rate_limited():
        return jsonify({"error": "rate limit"}), 429
    d = request.json or {}
    allowed = {"full_name", "phone", "address", "telegram_username", "password", "email"}
    updates = {}
    for k in allowed:
        if k in d:
            v = (d[k] or "").strip()
            if k == "password":
                if v and len(v) >= 6:
                    updates["password"] = hash_password(v)
            else:
                updates[k] = v
    if not updates:
        return jsonify({"error": "Нечего обновлять"}), 400
    try:
        with get_db() as cur:
            sets = ', '.join(f"{k} = %s" for k in updates)
            vals = list(updates.values()) + [user_id]
            cur.execute(f"UPDATE coop_users SET {sets} WHERE id = %s RETURNING *", vals)
            user = _row_to_dict(cur.fetchone())
            if user:
                user.pop("password", None)
        return jsonify({"user": user})
    except Exception as e:
        return jsonify({"error": "Ошибка обновления"}), 500


# ── Development fee constant ──
DEVELOPMENT_FEE = 200  # рублей


@app.route("/api/orders", methods=["POST"])
def api_create_order():
    if rate_limited():
        return jsonify({"error": "rate limit"}), 429
    d = request.json or {}
    required = ["full_name", "phone", "address", "items", "total"]
    for f in required:
        if not d.get(f):
            return jsonify({"error": f"Поле {f} обязательно"}), 400
    # Add development fee to total
    total_with_fee = float(d["total"]) + DEVELOPMENT_FEE
    items_raw = d["items"]
    if isinstance(items_raw, str):
        items_list = json.loads(items_raw)
    else:
        items_list = items_raw
    # Add development fee item
    items_list.append({"name": "На развитие, поддержание сайта и продвижение проекта", "qty": 1, "price": DEVELOPMENT_FEE})
    items_json = json.dumps(items_list, ensure_ascii=False)
    try:
        with get_db() as cur:
            cur.execute(
                """INSERT INTO coop_orders (full_name, phone, address, comment, items, total, status, user_id)
                   VALUES (%s, %s, %s, %s, %s, %s, 'new', %s) RETURNING *""",
                (d["full_name"], d["phone"], d["address"], d.get("comment", ""),
                 items_json, total_with_fee, d.get("user_id"))
            )
            created = _row_to_dict(cur.fetchone())
            # Send order confirmation email
            if created and d.get("user_id"):
                cur.execute("SELECT email, full_name FROM coop_users WHERE id = %s LIMIT 1", (d["user_id"],))
                u = cur.fetchone()
                if u and u.get("email"):
                    email_order_confirmation(
                        u["full_name"], u["email"],
                        created["id"], float(created.get("total", 0)), created.get("items", "[]")
                    )
        return jsonify(created)
    except Exception as e:
        return jsonify({"error": "Ошибка создания заказа"}), 500


@app.route("/api/user/<int:user_id>/orders")
def api_user_orders(user_id):
    if rate_limited():
        return jsonify({"error": "rate limit"}), 429
    try:
        with get_db() as cur:
            cur.execute("SELECT * FROM coop_orders WHERE user_id = %s ORDER BY created_at DESC", (user_id,))
            orders = _rows_to_list(cur.fetchall())
        return jsonify(orders or [])
    except:
        return jsonify([]), 500


@app.route("/api/orders/<int:oid>/cancel", methods=["PATCH"])
def api_cancel_order(oid):
    if rate_limited():
        return jsonify({"error": "rate limit"}), 429
    try:
        with get_db() as cur:
            cur.execute("SELECT * FROM coop_orders WHERE id = %s LIMIT 1", (oid,))
            o = cur.fetchone()
            if not o:
                return jsonify({"error": "Заказ не найден"}), 404
            if o.get("status") not in ("new", "collecting"):
                return jsonify({"error": "Заказ нельзя отменить в текущем статусе"}), 400
            cur.execute("UPDATE coop_orders SET status = 'cancelled' WHERE id = %s", (oid,))
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/orders/<int:oid>/modify", methods=["PATCH"])
def api_modify_order(oid):
    if rate_limited():
        return jsonify({"error": "rate limit"}), 429
    d = request.json or {}
    try:
        with get_db() as cur:
            cur.execute("SELECT * FROM coop_orders WHERE id = %s LIMIT 1", (oid,))
            o = cur.fetchone()
            if not o:
                return jsonify({"error": "Заказ не найден"}), 404
            if o.get("status") not in ("new", "collecting"):
                return jsonify({"error": "Заказ нельзя изменить в текущем статусе"}), 400
            if "items" in d and "total" in d:
                cur.execute("UPDATE coop_orders SET items = %s, total = %s WHERE id = %s", (d["items"], d["total"], oid))
            elif "items" in d:
                cur.execute("UPDATE coop_orders SET items = %s WHERE id = %s", (d["items"], oid))
            elif "total" in d:
                cur.execute("UPDATE coop_orders SET total = %s WHERE id = %s", (d["total"], oid))
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/reviews")
def api_get_reviews():
    try:
        with get_db() as cur:
            cur.execute("SELECT * FROM coop_reviews ORDER BY created_at DESC LIMIT 50")
            reviews = _rows_to_list(cur.fetchall())
        return jsonify(reviews or [])
    except:
        return jsonify([])


@app.route("/api/reviews", methods=["POST"])
def api_add_review():
    if rate_limited():
        return jsonify({"error": "rate limit"}), 429
    d = request.json or {}
    user_id = d.get("user_id")
    text = (d.get("text") or "").strip()
    rating = d.get("rating", 5)
    if not user_id or not text:
        return jsonify({"error": "Заполните текст отзыва"}), 400
    try:
        with get_db() as cur:
            cur.execute("SELECT full_name FROM coop_users WHERE id = %s LIMIT 1", (user_id,))
            u = cur.fetchone()
            user_name = u["full_name"] if u else ""
            cur.execute(
                "INSERT INTO coop_reviews (user_id, user_name, text, rating) VALUES (%s, %s, %s, %s) RETURNING *",
                (user_id, user_name, text, rating)
            )
            result = _row_to_dict(cur.fetchone())
        return jsonify(result)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/turnover")
def api_turnover():
    try:
        with get_db() as cur:
            cur.execute("SELECT COALESCE(SUM(total), 0) AS turnover FROM coop_orders WHERE status != 'cancelled'")
            row = cur.fetchone()
        return jsonify({"turnover": float(row["turnover"]) if row else 0})
    except:
        return jsonify({"turnover": 0})


@app.route("/api/settings")
def api_settings():
    try:
        with get_db() as cur:
            cur.execute("SELECT key, value FROM coop_settings")
            rows = cur.fetchall()
        settings = {r["key"]: r["value"] for r in (rows or [])}
        return jsonify(settings)
    except Exception as e:
        print(f"⚠️ Settings fetch error: {e}")
        return jsonify({})


@app.route("/api/admin/settings", methods=["PATCH"])
def api_admin_save_settings():
    d = request.json or {}
    results = {}
    try:
        with get_db() as cur:
            for key, value in d.items():
                cur.execute(
                    """INSERT INTO coop_settings (key, value) VALUES (%s, %s)
                       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value""",
                    (key, str(value))
                )
                results[key] = value
    except Exception as e:
        print(f"Settings save error: {e}")
    return jsonify(results)


@app.route("/api/forums")
def api_forums():
    try:
        with get_db() as cur:
            cur.execute("SELECT * FROM coop_forums ORDER BY id ASC")
            forums = _rows_to_list(cur.fetchall())
        return jsonify(forums or [])
    except:
        return jsonify([])


@app.route("/api/forums/<int:fid>/posts")
def api_forum_posts(fid):
    try:
        with get_db() as cur:
            cur.execute("SELECT * FROM coop_forum_posts WHERE forum_id = %s ORDER BY created_at DESC LIMIT 100", (fid,))
            posts = _rows_to_list(cur.fetchall())
        return jsonify(posts or [])
    except:
        return jsonify([])


@app.route("/api/forums/posts", methods=["POST"])
def api_create_forum_post():
    if rate_limited():
        return jsonify({"error": "rate limit"}), 429
    d = request.json or {}
    forum_id = d.get("forum_id")
    user_id = d.get("user_id")
    user_name = (d.get("user_name") or "").strip()
    text = (d.get("text") or "").strip()
    if not forum_id or not text:
        return jsonify({"error": "Заполните текст сообщения"}), 400
    try:
        with get_db() as cur:
            cur.execute(
                "INSERT INTO coop_forum_posts (forum_id, user_id, user_name, text) VALUES (%s, %s, %s, %s) RETURNING *",
                (forum_id, user_id, user_name, text)
            )
            result = _row_to_dict(cur.fetchone())
        return jsonify(result)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/forums/find-or-create", methods=["POST"])
def api_find_or_create_forum():
    d = request.json or {}
    address_key = (d.get("address_key") or "").strip()
    name = (d.get("name") or "").strip()
    if not address_key:
        return jsonify({"error": "address_key required"}), 400
    try:
        with get_db() as cur:
            cur.execute("SELECT * FROM coop_forums WHERE address_key = %s LIMIT 1", (address_key,))
            existing = cur.fetchone()
            if existing:
                return jsonify(_row_to_dict(existing))
            normalized_match = _find_forum_by_normalized_address(cur, address_key)
            if normalized_match:
                return jsonify(normalized_match)
            cur.execute(
                "INSERT INTO coop_forums (name, address_key, description) VALUES (%s, %s, %s) RETURNING *",
                (name or address_key, address_key, f"Форум для адреса: {name or address_key}")
            )
            result = _row_to_dict(cur.fetchone())
        return jsonify(result)
    except Exception as e:
        print(f"Forum find-or-create error: {e}")
        return jsonify({"error": str(e)}), 500


@app.route("/api/members")
def api_members():
    try:
        with get_db() as cur:
            cur.execute("SELECT full_name FROM coop_users WHERE is_approved = TRUE ORDER BY full_name ASC")
            users = cur.fetchall()
        members = []
        for u in (users or []):
            parts = (u.get("full_name") or "").split()
            if len(parts) >= 2:
                display = parts[1]
                if len(parts) >= 3:
                    display += " " + parts[2]
                display += " " + parts[0][0] + "."
                members.append({"name": display})
            elif parts:
                members.append({"name": parts[0]})
        return jsonify(members)
    except:
        return jsonify([])


@app.route("/api/forgot-password", methods=["POST"])
def api_forgot_password():
    if rate_limited():
        return jsonify({"error": "rate limit"}), 429
    d = request.json or {}
    email = (d.get("email") or "").strip()
    if not email:
        return jsonify({"error": "Укажите email"}), 400
    try:
        with get_db() as cur:
            cur.execute("SELECT id, full_name FROM coop_users WHERE email = %s LIMIT 1", (email,))
            user = cur.fetchone()
            if not user:
                return jsonify({"error": "Пользователь с таким email не найден"}), 404
            import secrets
            temp_pw = secrets.token_urlsafe(8)
            cur.execute("UPDATE coop_users SET password = %s WHERE id = %s", (hash_password(temp_pw), user['id']))
        email_forgot_password(user.get("full_name", ""), email, temp_pw)
        return jsonify({"success": True, "message": "Временный пароль отправлен на email"})
    except Exception as e:
        app.logger.error(f"Forgot password error: {e}")
        return jsonify({"error": "Ошибка сервера"}), 500


# ══════════════════════════════════════════════════
#  ADMIN API
# ══════════════════════════════════════════════════

@app.before_request
def admin_auth_guard():
    """Protect all /api/admin/* routes (except login) with token auth."""
    path = request.path
    if path.startswith("/api/admin") and path != "/api/admin/login":
        if not _verify_admin_token():
            return jsonify({"error": "Unauthorized"}), 401


@app.route("/api/admin/login", methods=["POST"])
def api_admin_login():
    if rate_limited():
        return jsonify({"error": "rate limit"}), 429
    d = request.json or {}
    username = (d.get("username") or "").strip()
    password = (d.get("password") or "").strip()
    if not username or not password:
        return jsonify({"error": "Введите логин и пароль"}), 400
    try:
        with get_db() as cur:
            # Check admins table — try hashed password first, then plaintext for migration
            pw_hash = hash_password(password)
            cur.execute("SELECT * FROM coop_admins WHERE username = %s AND password = %s LIMIT 1", (username, pw_hash))
            admin = cur.fetchone()
            if not admin:
                # Fallback: plaintext password (legacy), then migrate to hash
                cur.execute("SELECT * FROM coop_admins WHERE username = %s AND password = %s LIMIT 1", (username, password))
                admin = cur.fetchone()
                if admin:
                    cur.execute("UPDATE coop_admins SET password = %s WHERE id = %s", (pw_hash, admin['id']))
            if admin:
                info = _row_to_dict(admin)
                info.pop("password", None)
                token = _create_admin_token(info)
                return jsonify({"admin": info, "token": token})
            # Check master admin (username must be 'admin')
            if username == "admin":
                cur.execute("SELECT value FROM coop_settings WHERE key = 'admin_password' LIMIT 1")
                row = cur.fetchone()
                master = row["value"] if row else "admin1coop"
                if password == master:
                    info = {"id": 0, "username": "admin", "display_name": "Администратор"}
                    token = _create_admin_token(info)
                    return jsonify({"admin": info, "token": token})
        return jsonify({"error": "Неверный логин или пароль"}), 401
    except Exception as e:
        return jsonify({"error": "Ошибка входа"}), 500


@app.route("/api/admin/data")
def api_admin_data():
    try:
        with get_db() as cur:
            cur.execute("SELECT * FROM coop_categories ORDER BY created_at ASC")
            cats = _rows_to_list(cur.fetchall())
            cur.execute("SELECT * FROM coop_products ORDER BY created_at ASC")
            prods = _rows_to_list(cur.fetchall())
            cur.execute("SELECT * FROM coop_orders ORDER BY created_at DESC")
            ords = _rows_to_list(cur.fetchall())
            cur.execute("SELECT * FROM coop_suppliers ORDER BY name ASC")
            supps = _rows_to_list(cur.fetchall())
            cur.execute("SELECT * FROM coop_music ORDER BY sort_order ASC")
            music = _rows_to_list(cur.fetchall())
            cur.execute("SELECT * FROM coop_admins ORDER BY created_at ASC")
            admins = _rows_to_list(cur.fetchall())
            cur.execute("SELECT * FROM coop_users ORDER BY created_at DESC")
            users = _rows_to_list(cur.fetchall())
            for u in users:
                u.pop("password", None)
        return jsonify({
            "categories": cats, "products": prods, "orders": ords,
            "suppliers": supps, "music": music, "admins": admins, "users": users,
        })
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ── CRUD: categories ──
@app.route("/api/admin/categories", methods=["POST"])
def api_add_category():
    d = request.json or {}
    try:
        with get_db() as cur:
            cur.execute("INSERT INTO coop_categories (name, description) VALUES (%s, %s) RETURNING *",
                        (d.get("name", ""), d.get("description", "")))
            result = _row_to_dict(cur.fetchone())
        return jsonify(result)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/admin/categories/<int:cid>", methods=["PATCH"])
def api_update_category(cid):
    d = request.json or {}
    try:
        with get_db() as cur:
            sets = ', '.join(f"{k} = %s" for k in d)
            vals = list(d.values()) + [cid]
            cur.execute(f"UPDATE coop_categories SET {sets} WHERE id = %s RETURNING *", vals)
            result = _row_to_dict(cur.fetchone())
        return jsonify(result)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/admin/categories/<int:cid>", methods=["DELETE"])
def api_delete_category(cid):
    try:
        with get_db() as cur:
            cur.execute("DELETE FROM coop_categories WHERE id = %s", (cid,))
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ── CRUD: products ──
@app.route("/api/admin/products", methods=["POST"])
def api_add_product():
    d = request.json or {}
    try:
        with get_db() as cur:
            cols = list(d.keys())
            placeholders = ', '.join(['%s'] * len(cols))
            col_names = ', '.join(cols)
            cur.execute(f"INSERT INTO coop_products ({col_names}) VALUES ({placeholders}) RETURNING *", list(d.values()))
            result = _row_to_dict(cur.fetchone())
        return jsonify(result)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/admin/products/<int:pid>", methods=["PATCH"])
def api_update_product(pid):
    d = request.json or {}
    try:
        with get_db() as cur:
            # If making unavailable, set counter_reset_at for box products
            if 'is_available' in d and not d['is_available']:
                cur.execute("SELECT product_type FROM coop_products WHERE id = %s", (pid,))
                row = cur.fetchone()
                if row and row.get('product_type') == 'box':
                    d['counter_reset_at'] = time.strftime('%Y-%m-%dT%H:%M:%S')
            sets = ', '.join(f"{k} = %s" for k in d)
            vals = list(d.values()) + [pid]
            cur.execute(f"UPDATE coop_products SET {sets} WHERE id = %s RETURNING *", vals)
            result = _row_to_dict(cur.fetchone())
        return jsonify(result)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/admin/products/<int:pid>", methods=["DELETE"])
def api_delete_product(pid):
    try:
        with get_db() as cur:
            # Collect all image URLs for this product (main + gallery)
            cur.execute("SELECT image_url FROM coop_products WHERE id = %s", (pid,))
            prod = cur.fetchone()
            urls_to_delete = []
            if prod and prod.get("image_url"):
                urls_to_delete.append(prod["image_url"])
            cur.execute("SELECT url FROM coop_product_images WHERE product_id = %s", (pid,))
            for row in (cur.fetchall() or []):
                if row.get("url"):
                    urls_to_delete.append(row["url"])
            # Delete product (cascades to product_images)
            cur.execute("DELETE FROM coop_products WHERE id = %s", (pid,))
        # Remove files from filesystem
        for url in urls_to_delete:
            if url and url.startswith("/uploads/"):
                fpath = os.path.join(UPLOAD_DIR, url.replace("/uploads/", ""))
                if os.path.exists(fpath):
                    try:
                        os.remove(fpath)
                        print(f"🗑️ Deleted product file: {fpath}")
                    except:
                        pass
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ── CRUD: product images ──
@app.route("/api/admin/products/<int:pid>/images")
def api_get_product_images(pid):
    try:
        with get_db() as cur:
            cur.execute("SELECT * FROM coop_product_images WHERE product_id = %s ORDER BY sort_order ASC, id ASC", (pid,))
            return jsonify(_rows_to_list(cur.fetchall()))
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/admin/products/<int:pid>/images", methods=["POST"])
def api_add_product_image(pid):
    try:
        d = request.json or {}
        url = d.get("url", "")
        is_main = d.get("is_main", False)
        if not url:
            return jsonify({"error": "URL required"}), 400
        with get_db() as cur:
            # Check max 7 images
            cur.execute("SELECT COUNT(*) as cnt FROM coop_product_images WHERE product_id = %s", (pid,))
            cnt = cur.fetchone()["cnt"]
            if cnt >= 7:
                return jsonify({"error": "Максимум 7 фото на товар"}), 400
            if is_main:
                cur.execute("UPDATE coop_product_images SET is_main = FALSE WHERE product_id = %s", (pid,))
            cur.execute(
                "INSERT INTO coop_product_images (product_id, url, is_main, sort_order) VALUES (%s, %s, %s, %s) RETURNING *",
                (pid, url, is_main, cnt)
            )
            img = _row_to_dict(cur.fetchone())
            # If is_main, also update product's main image_url
            if is_main:
                cur.execute("UPDATE coop_products SET image_url = %s WHERE id = %s", (url, pid))
        return jsonify(img)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/admin/product-images/<int:img_id>/set-main", methods=["POST"])
def api_set_main_image(img_id):
    try:
        with get_db() as cur:
            cur.execute("SELECT * FROM coop_product_images WHERE id = %s", (img_id,))
            img = cur.fetchone()
            if not img:
                return jsonify({"error": "Image not found"}), 404
            pid = img["product_id"]
            cur.execute("UPDATE coop_product_images SET is_main = FALSE WHERE product_id = %s", (pid,))
            cur.execute("UPDATE coop_product_images SET is_main = TRUE WHERE id = %s", (img_id,))
            cur.execute("UPDATE coop_products SET image_url = %s WHERE id = %s", (img["url"], pid))
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/admin/product-images/<int:img_id>", methods=["DELETE"])
def api_delete_product_image(img_id):
    try:
        with get_db() as cur:
            cur.execute("SELECT * FROM coop_product_images WHERE id = %s", (img_id,))
            img = cur.fetchone()
            if not img:
                return jsonify({"error": "Not found"}), 404
            url = img.get("url", "")
            was_main = img.get("is_main", False)
            pid = img["product_id"]
            cur.execute("DELETE FROM coop_product_images WHERE id = %s", (img_id,))
            # If deleted was main, set next image as main
            if was_main:
                cur.execute("SELECT * FROM coop_product_images WHERE product_id = %s ORDER BY sort_order ASC, id ASC LIMIT 1", (pid,))
                nxt = cur.fetchone()
                if nxt:
                    cur.execute("UPDATE coop_product_images SET is_main = TRUE WHERE id = %s", (nxt["id"],))
                    cur.execute("UPDATE coop_products SET image_url = %s WHERE id = %s", (nxt["url"], pid))
                else:
                    cur.execute("UPDATE coop_products SET image_url = NULL WHERE id = %s", (pid,))
        # Remove file
        if url and url.startswith("/uploads/"):
            fpath = os.path.join(UPLOAD_DIR, url.replace("/uploads/", ""))
            if os.path.exists(fpath):
                try:
                    os.remove(fpath)
                except:
                    pass
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ── CRUD: orders ──
@app.route("/api/admin/orders")
def api_get_orders():
    try:
        with get_db() as cur:
            cur.execute("SELECT * FROM coop_orders ORDER BY created_at DESC")
            orders = _rows_to_list(cur.fetchall())
        return jsonify(orders)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/admin/orders/<int:oid>", methods=["PATCH"])
def api_update_order(oid):
    d = request.json or {}
    new_status = d.get("status")
    try:
        with get_db() as cur:
            # Get old status before update
            old_status = None
            if new_status:
                cur.execute("SELECT status, user_id FROM coop_orders WHERE id = %s LIMIT 1", (oid,))
                old_row = cur.fetchone()
                if old_row:
                    old_status = old_row.get("status")
            sets = ', '.join(f"{k} = %s" for k in d)
            vals = list(d.values()) + [oid]
            cur.execute(f"UPDATE coop_orders SET {sets} WHERE id = %s RETURNING *", vals)
            result = _row_to_dict(cur.fetchone())
            # Send email notification if status changed
            if new_status and old_status and new_status != old_status and result:
                uid = result.get("user_id")
                if uid:
                    cur.execute("SELECT full_name, email FROM coop_users WHERE id = %s LIMIT 1", (uid,))
                    u = cur.fetchone()
                    if u and u.get("email"):
                        _email_order_status_change(
                            u["full_name"], u["email"], oid,
                            float(result.get("total", 0)), new_status
                        )
        return jsonify(result)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/admin/orders/<int:oid>", methods=["DELETE"])
def api_delete_order(oid):
    try:
        with get_db() as cur:
            cur.execute("DELETE FROM coop_orders WHERE id = %s", (oid,))
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ── CRUD: suppliers ──
@app.route("/api/admin/suppliers", methods=["POST"])
def api_add_supplier():
    d = request.json or {}
    try:
        with get_db() as cur:
            cols = list(d.keys())
            placeholders = ', '.join(['%s'] * len(cols))
            col_names = ', '.join(cols)
            cur.execute(f"INSERT INTO coop_suppliers ({col_names}) VALUES ({placeholders}) RETURNING *", list(d.values()))
            result = _row_to_dict(cur.fetchone())
        return jsonify(result)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/admin/suppliers/<int:sid>", methods=["PATCH"])
def api_update_supplier(sid):
    d = request.json or {}
    try:
        with get_db() as cur:
            sets = ', '.join(f"{k} = %s" for k in d)
            vals = list(d.values()) + [sid]
            cur.execute(f"UPDATE coop_suppliers SET {sets} WHERE id = %s RETURNING *", vals)
            result = _row_to_dict(cur.fetchone())
        return jsonify(result)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/admin/suppliers/<int:sid>", methods=["DELETE"])
def api_delete_supplier(sid):
    try:
        with get_db() as cur:
            cur.execute("DELETE FROM coop_suppliers WHERE id = %s", (sid,))
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ── CRUD: music ──
@app.route("/api/admin/music", methods=["POST"])
def api_add_music():
    d = request.json or {}
    try:
        with get_db() as cur:
            cols = list(d.keys())
            placeholders = ', '.join(['%s'] * len(cols))
            col_names = ', '.join(cols)
            cur.execute(f"INSERT INTO coop_music ({col_names}) VALUES ({placeholders}) RETURNING *", list(d.values()))
            result = _row_to_dict(cur.fetchone())
        return jsonify(result)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/admin/music/<int:mid>", methods=["DELETE"])
def api_delete_music(mid):
    try:
        with get_db() as cur:
            cur.execute("DELETE FROM coop_music WHERE id = %s", (mid,))
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ── CRUD: admins ──
@app.route("/api/admin/admins", methods=["POST"])
def api_add_admin():
    d = request.json or {}
    try:
        pw = d.get("password", "")
        pw_hashed = hash_password(pw) if pw else ""
        with get_db() as cur:
            cur.execute("INSERT INTO coop_admins (username, display_name, password) VALUES (%s, %s, %s) RETURNING *",
                        (d.get("username", ""), d.get("display_name", ""), pw_hashed))
            result = _row_to_dict(cur.fetchone())
        return jsonify(result)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/admin/admins/<int:aid>", methods=["DELETE"])
def api_delete_admin(aid):
    try:
        with get_db() as cur:
            cur.execute("DELETE FROM coop_admins WHERE id = %s", (aid,))
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ── CRUD: users (admin) ──
@app.route("/api/admin/users")
def api_get_users():
    try:
        with get_db() as cur:
            cur.execute("SELECT * FROM coop_users ORDER BY created_at DESC")
            users = _rows_to_list(cur.fetchall())
            for u in users:
                u.pop("password", None)
        return jsonify(users)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/admin/users/<int:uid>", methods=["DELETE"])
def api_delete_user(uid):
    try:
        with get_db() as cur:
            cur.execute("DELETE FROM coop_users WHERE id = %s", (uid,))
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/admin/users/<int:uid>/approve", methods=["PATCH"])
def api_approve_user(uid):
    try:
        with get_db() as cur:
            cur.execute("UPDATE coop_users SET is_approved = TRUE, is_blocked = FALSE WHERE id = %s", (uid,))
            cur.execute("SELECT full_name, email FROM coop_users WHERE id = %s LIMIT 1", (uid,))
            u = cur.fetchone()
        if u and u.get("email"):
            website_url = os.environ.get('WEBSITE_URL', 'http://localhost:5000')
            approval_content = f"""
            <div style="text-align:center;margin-bottom:24px">
              <table width="64" height="64" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:0 auto 12px auto">
                <tr><td align="center" valign="middle" width="64" height="64" style="width:64px;height:64px;background:#E8F5E9;border-radius:50%;text-align:center;vertical-align:middle;font-size:28px;line-height:64px">
                  &#127881;
                </td></tr>
              </table>
              <h2 style="margin:0;color:#1B5E20;font-size:22px;font-weight:700">Добро пожаловать в кооператив!</h2>
              <p style="margin:6px 0 0;color:#888;font-size:14px">Здравствуйте, {u['full_name']}!</p>
            </div>
            <p style="color:#444;font-size:15px;line-height:1.6;margin:0 0 16px">Ваша заявка на вступление в кооператив <b style="color:#2E7D32">1Кооперативный</b> одобрена.</p>
            <div style="background:#E8F5E9;border:1px solid #A5D6A7;border-radius:12px;padding:16px 20px;margin:20px 0">
              <p style="margin:0;font-size:14px;color:#2E7D32;font-weight:600">&#9989; Заявка одобрена</p>
              <p style="margin:6px 0 0;font-size:13px;color:#444;line-height:1.5">Теперь вы можете войти на сайт и оформлять заказы по выгодным ценам.</p>
            </div>
            <div style="text-align:center;margin:24px 0">
              <a href="{website_url}"
                 style="display:inline-block;padding:14px 32px;background:linear-gradient(135deg,#2E7D32,#43A047);color:#fff;text-decoration:none;border-radius:10px;font-weight:700;font-size:15px;box-shadow:0 4px 16px rgba(46,125,50,0.25)">
                Войти на сайт
              </a>
            </div>
            <p style="color:#888;font-size:13px;line-height:1.5;margin:20px 0 0">Добро пожаловать в сообщество! Мы рады видеть вас среди участников.</p>"""
            send_email(u["email"], "Заявка одобрена — 1Кооперативный", _email_wrapper(approval_content))
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/admin/users/<int:uid>/block", methods=["PATCH"])
def api_block_user(uid):
    try:
        with get_db() as cur:
            cur.execute("UPDATE coop_users SET is_blocked = TRUE, is_approved = FALSE WHERE id = %s", (uid,))
            cur.execute("SELECT full_name, email FROM coop_users WHERE id = %s LIMIT 1", (uid,))
            u = cur.fetchone()
        if u and u.get("email"):
            block_content = f"""
            <div style="text-align:center;margin-bottom:24px">
              <table width="64" height="64" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:0 auto 12px auto">
                <tr><td align="center" valign="middle" width="64" height="64" style="width:64px;height:64px;background:#FFEBEE;border-radius:50%;text-align:center;vertical-align:middle;font-size:28px;line-height:64px">
                  &#128683;
                </td></tr>
              </table>
              <h2 style="margin:0;color:#C62828;font-size:22px;font-weight:700">Аккаунт заблокирован</h2>
              <p style="margin:6px 0 0;color:#888;font-size:14px">Здравствуйте, {u['full_name']}.</p>
            </div>
            <p style="color:#444;font-size:15px;line-height:1.6;margin:0 0 16px">Ваш аккаунт в кооперативе <b style="color:#2E7D32">1Кооперативный</b> был заблокирован администратором.</p>
            <div style="background:#FFEBEE;border:1px solid #EF9A9A;border-radius:12px;padding:16px 20px;margin:20px 0">
              <p style="margin:0;font-size:13px;color:#C62828;line-height:1.5">Если вы считаете это ошибкой, свяжитесь с администрацией кооператива.</p>
            </div>"""
            send_email(u["email"], "Аккаунт заблокирован — 1Кооперативный", _email_wrapper(block_content))
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/admin/users/<int:uid>/unblock", methods=["PATCH"])
def api_unblock_user(uid):
    try:
        with get_db() as cur:
            cur.execute("UPDATE coop_users SET is_blocked = FALSE WHERE id = %s", (uid,))
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/admin/users/pending-count")
def api_pending_count():
    try:
        with get_db() as cur:
            cur.execute("SELECT COUNT(*) AS cnt FROM coop_users WHERE is_approved = FALSE AND (is_blocked IS NULL OR is_blocked = FALSE)")
            row = cur.fetchone()
        return jsonify({"count": row["cnt"] if row else 0})
    except:
        return jsonify({"count": 0})


@app.route("/api/admin/reviews/<int:rid>", methods=["DELETE"])
def api_delete_review(rid):
    try:
        with get_db() as cur:
            cur.execute("DELETE FROM coop_reviews WHERE id = %s", (rid,))
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ── Subcategories ──
@app.route("/api/subcategories")
def api_get_subcategories():
    try:
        with get_db() as cur:
            cur.execute("SELECT * FROM coop_subcategories ORDER BY name ASC")
            subs = _rows_to_list(cur.fetchall())
        return jsonify(subs or [])
    except:
        return jsonify([])


@app.route("/api/admin/subcategories", methods=["POST"])
def api_add_subcategory():
    d = request.json or {}
    try:
        with get_db() as cur:
            cur.execute("INSERT INTO coop_subcategories (name, category_id) VALUES (%s, %s) RETURNING *",
                        (d.get("name"), d.get("category_id")))
            result = _row_to_dict(cur.fetchone())
        return jsonify(result)
    except Exception as e:
        print(f"Subcategory add error: {e}")
        return jsonify({"error": str(e)}), 500


@app.route("/api/admin/subcategories/<int:sid>", methods=["PATCH"])
def api_update_subcategory(sid):
    d = request.json or {}
    try:
        with get_db() as cur:
            sets = ', '.join(f"{k} = %s" for k in d)
            vals = list(d.values()) + [sid]
            cur.execute(f"UPDATE coop_subcategories SET {sets} WHERE id = %s RETURNING *", vals)
            result = _row_to_dict(cur.fetchone())
        return jsonify(result)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/admin/subcategories/<int:sid>", methods=["DELETE"])
def api_delete_subcategory(sid):
    try:
        with get_db() as cur:
            cur.execute("DELETE FROM coop_subcategories WHERE id = %s", (sid,))
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/product-order-counts")
def api_product_order_counts():
    try:
        with get_db() as cur:
            # Get counter_reset_at for box products
            cur.execute("SELECT id, counter_reset_at FROM coop_products WHERE product_type = 'box' AND counter_reset_at IS NOT NULL")
            reset_map = {}
            for r in (cur.fetchall() or []):
                reset_map[r['id']] = r['counter_reset_at']
            cur.execute("SELECT items, created_at FROM coop_orders WHERE status != 'cancelled'")
            orders = cur.fetchall()
        counts = {}
        for o in (orders or []):
            try:
                items_data = o.get("items", [])
                if isinstance(items_data, str):
                    items_data = json.loads(items_data)
                order_time = o.get("created_at")
                for it in items_data:
                    pid = it.get("id")
                    qty = it.get("qty", 1)
                    if pid:
                        # Skip orders before counter reset for box products
                        reset_at = reset_map.get(pid)
                        if reset_at and order_time and order_time < reset_at:
                            continue
                        counts[pid] = counts.get(pid, 0) + qty
            except:
                pass
        return jsonify(counts)
    except:
        return jsonify({})


# ── File upload (images & music) — local filesystem ──
@app.route("/api/admin/upload", methods=["POST"])
def api_upload():
    if "file" not in request.files:
        return jsonify({"error": "No file"}), 400
    f = request.files["file"]
    ext = f.filename.rsplit(".", 1)[-1] if "." in f.filename else "bin"
    prefix = request.form.get("prefix", "file")
    old_url = request.form.get("old_url", "")
    filename = f"{prefix}_{int(time.time() * 1000)}.{ext}"
    filepath = os.path.join(UPLOAD_DIR, filename)
    f.save(filepath)
    public_url = f"/uploads/{filename}"
    # Delete old file if provided
    if old_url and old_url.startswith("/uploads/"):
        old_path = os.path.join(UPLOAD_DIR, old_url.replace("/uploads/", ""))
        if os.path.exists(old_path):
            try:
                os.remove(old_path)
                print(f"🗑️ Deleted old file: {old_path}")
            except:
                pass
    return jsonify({"url": public_url})


# ══════════════════════════════════════════════════
if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    print(f"🚀 Server starting on http://localhost:{port}")
    app.run(host="0.0.0.0", port=port, debug=True)

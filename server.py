"""
1Кооперативный — Python Backend (Flask)
Proxies all Supabase DB calls so keys stay server-side.
"""

import os
import re as _re
import hashlib
import time
import smtplib
import threading
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from collections import defaultdict
from urllib.parse import quote as _url_quote

from flask import Flask, request, jsonify, send_from_directory, abort
from flask_cors import CORS
import gzip as _gzip
from io import BytesIO
from dotenv import load_dotenv
import httpx

load_dotenv()

# ── Config ──────────────────────────────────────
SUPABASE_URL = os.environ.get("SUPABASE_URL", "")
SUPABASE_KEY = os.environ.get("SUPABASE_KEY", "")
SUPABASE_SERVICE_KEY = os.environ.get("SUPABASE_SERVICE_KEY", SUPABASE_KEY)  # optional: full access
SECRET_KEY = os.environ.get("SERVER_SECRET", "coop-secret-change-me")

# ── SMTP Config ─────────────────────────────────
SMTP_HOST = os.environ.get("SMTP_HOST", "")
SMTP_PORT = int(os.environ.get("SMTP_PORT", "587"))
SMTP_USER = os.environ.get("SMTP_USER", "")
SMTP_PASS = os.environ.get("SMTP_PASS", "")
SMTP_FROM = os.environ.get("SMTP_FROM", SMTP_USER or "noreply@1kooperativniy.ru")
SMTP_ENABLED = bool(SMTP_HOST and SMTP_USER and SMTP_PASS)

if not SUPABASE_URL or not SUPABASE_KEY:
    raise SystemExit("❌ SUPABASE_URL and SUPABASE_KEY must be set in .env")

if not SMTP_ENABLED:
    print("⚠️  SMTP not configured — email notifications disabled.")
    print(f"   SMTP_HOST={'SET' if SMTP_HOST else 'MISSING'}, SMTP_USER={'SET' if SMTP_USER else 'MISSING'}, SMTP_PASS={'SET' if SMTP_PASS else 'MISSING'}")
    print("   Set SMTP_HOST, SMTP_USER, SMTP_PASS in .env to enable emails")
else:
    print(f"✅ SMTP configured: {SMTP_HOST}:{SMTP_PORT} as {SMTP_USER}")

SUPA_HEADERS = {
    "apikey": SUPABASE_KEY,
    "Authorization": f"Bearer {SUPABASE_KEY}",
    "Content-Type": "application/json",
    "Prefer": "return=representation",
}

SUPA_REST = f"{SUPABASE_URL}/rest/v1"
SUPA_STORAGE = f"{SUPABASE_URL}/storage/v1"

app = Flask(__name__, static_folder=None)
CORS(app, resources={r"/api/*": {"origins": "*"}})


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

# ── Rate limiting ───────────────────────────────
_rate_store: dict[str, list[float]] = defaultdict(list)
RATE_LIMIT = 30  # requests per minute per IP


def rate_limited():
    ip = request.remote_addr or "unknown"
    now = time.time()
    window = [t for t in _rate_store[ip] if now - t < 60]
    _rate_store[ip] = window
    if len(window) >= RATE_LIMIT:
        return True
    _rate_store[ip].append(now)
    return False


# ── Supabase helpers ────────────────────────────
http = httpx.Client(timeout=15)


def supa_get(path, params=None):
    r = http.get(f"{SUPA_REST}/{path}", headers=SUPA_HEADERS, params=params or {})
    r.raise_for_status()
    return r.json()


def _mutate_headers():
    # Use service key if provided for mutating operations
    if SUPABASE_SERVICE_KEY and SUPABASE_SERVICE_KEY != SUPABASE_KEY:
        h = SUPA_HEADERS.copy()
        h["apikey"] = SUPABASE_SERVICE_KEY
        h["Authorization"] = f"Bearer {SUPABASE_SERVICE_KEY}"
        return h
    return SUPA_HEADERS

def supa_post(path, json_data):
    r = http.post(f"{SUPA_REST}/{path}", headers=_mutate_headers(), json=json_data)
    r.raise_for_status()
    return r.json()


def supa_patch(path, json_data):
    r = http.patch(f"{SUPA_REST}/{path}", headers=_mutate_headers(), json=json_data)
    r.raise_for_status()
    return r.json()


def supa_delete(path):
    r = http.delete(f"{SUPA_REST}/{path}", headers=_mutate_headers())
    r.raise_for_status()
    return True


def hash_password(pw: str) -> str:
    """Simple SHA-256 hash for passwords. Better than plaintext."""
    return hashlib.sha256(pw.encode()).hexdigest()


def _normalize_address_part(part: str) -> str:
    """Normalize an address part: strip common prefixes (д, дом, ул, улица, г, город, пр, проспект etc.)
    and extract the core value for comparison.
    Examples: 'д5' -> '5', 'дом 5' -> '5', 'ул. Ленина' -> 'ленина', 'г. Москва' -> 'москва'
    """
    s = part.strip().lower()
    s = s.replace('.', ' ').replace(',', ' ')
    # Strip common prefixes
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
    """Build a normalized address_key from an address string like 'Город, Улица, Дом'.
    Only uses city, street, house (first 3 parts). Strips prefixes and lowercases.
    """
    parts = [p.strip() for p in address.split(',') if p.strip()]
    # Take up to 3 parts: city, street, house
    normalized = []
    for p in parts[:3]:
        normalized.append(_normalize_address_part(p))
    return ', '.join(normalized)


def _find_forum_by_normalized_address(address: str):
    """Find existing forum matching the normalized address.
    Compares normalized versions of address_key to handle д5 == 5 etc.
    """
    target_key = normalize_address_key(address)
    if not target_key:
        return None
    try:
        # Get all non-general forums
        forums = supa_get("coop_forums?address_key=neq.general&select=*")
        for f in (forums or []):
            existing_key = normalize_address_key(f.get("address_key", ""))
            if existing_key == target_key:
                return f
    except:
        pass
    return None


def _ensure_local_forum(address: str):
    """Find or create a local forum for the given address (city, street, house).
    Uses normalized matching so 'д5' matches '5', 'ул. Ленина' matches 'Ленина', etc.
    """
    if not address:
        return
    parts = [p.strip() for p in address.split(',') if p.strip()]
    # Build address_key from city, street, house (first 3 parts)
    address_key = ', '.join(parts[:3])
    if not address_key:
        return
    try:
        # Check exact match first
        encoded_key = _url_quote(address_key, safe='')
        existing = supa_get(f"coop_forums?address_key=eq.{encoded_key}&select=id&limit=1")
        if existing:
            return  # Forum already exists for this exact address
        # Check normalized match
        normalized_match = _find_forum_by_normalized_address(address_key)
        if normalized_match:
            return  # Forum already exists with equivalent address
        # Create new local forum
        supa_post("coop_forums", [{
            "name": address_key,
            "address_key": address_key,
            "description": f"Форум для адреса: {address_key}",
        }])
        print(f"✅ Created local forum for: {address_key}")
    except Exception as e:
        print(f"⚠️ Forum creation error for '{address_key}': {e}")


# ── Email helpers ──────────────────────────────
def _send_email_sync(to: str, subject: str, html_body: str):
    """Send an HTML email via SMTP. Called in a background thread."""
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
    """Fire-and-forget email in a background thread."""
    threading.Thread(target=_send_email_sync, args=(to, subject, html_body), daemon=True).start()


def _email_wrapper(content: str) -> str:
    """Wrap email content in a premium styled template."""
    return f"""<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f4f6f8;font-family:'Segoe UI',Roboto,Arial,sans-serif;-webkit-font-smoothing:antialiased">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6f8;padding:32px 16px">
<tr><td align="center">
<table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%">
  <!-- Header -->
  <tr><td style="background:linear-gradient(135deg,#2E7D32 0%,#43A047 100%);padding:28px 32px;border-radius:16px 16px 0 0;text-align:center">
    <div style="font-size:22px;font-weight:800;color:#fff;letter-spacing:-0.3px">1Кооперативный</div>
    <div style="font-size:12px;color:rgba(255,255,255,0.75);margin-top:4px;text-transform:uppercase;letter-spacing:1.5px">Закрытый потребительский кооператив</div>
  </td></tr>
  <!-- Body -->
  <tr><td style="background:#ffffff;padding:32px;border-left:1px solid #e8e8e8;border-right:1px solid #e8e8e8">
    {content}
  </td></tr>
  <!-- Footer -->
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
      <div style="width:64px;height:64px;background:linear-gradient(135deg,#E8F5E9,#C8E6C9);border-radius:50%;display:inline-flex;align-items:center;justify-content:center;margin-bottom:12px">
        <span style="font-size:28px">👋</span>
      </div>
      <h2 style="margin:0;color:#1B5E20;font-size:22px;font-weight:700">Добро пожаловать, {name}!</h2>
    </div>
    <p style="color:#444;font-size:15px;line-height:1.6;margin:0 0 16px">Вы успешно зарегистрировались в закрытом потребительском кооперативе <b style="color:#2E7D32">1Кооперативный</b>.</p>
    <div style="background:#FFF8E1;border:1px solid #FFE082;border-radius:12px;padding:16px 20px;margin:20px 0">
      <p style="margin:0;font-size:14px;color:#F57F17;font-weight:600">⏳ Заявка на рассмотрении</p>
      <p style="margin:6px 0 0;font-size:13px;color:#795548;line-height:1.5">Администратор рассмотрит вашу заявку. После одобрения вы получите уведомление и сможете оформлять заказы.</p>
    </div>
    <p style="color:#888;font-size:13px;line-height:1.5;margin:20px 0 0">Следите за обновлениями — мы скоро вернёмся к вам!</p>"""
    send_email(email, "Добро пожаловать в 1Кооперативный!", _email_wrapper(content))


def email_order_confirmation(name: str, email: str, order_id: int, total: float, items_str: str):
    import json
    try:
        items = json.loads(items_str)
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
      <div style="width:64px;height:64px;background:linear-gradient(135deg,#E8F5E9,#C8E6C9);border-radius:50%;display:inline-flex;align-items:center;justify-content:center;margin-bottom:12px">
        <span style="font-size:28px">✅</span>
      </div>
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
    <p style="color:#888;font-size:13px;line-height:1.5;margin:0">Вы будете уведомлены об изменении статуса заказа.</p>"""
    send_email(email, f"Заказ #{order_id} принят — 1Кооперативный", _email_wrapper(content))


def email_forgot_password(name: str, email: str, temp_password: str):
    content = f"""
    <div style="text-align:center;margin-bottom:24px">
      <div style="width:64px;height:64px;background:linear-gradient(135deg,#FFF3E0,#FFE0B2);border-radius:50%;display:inline-flex;align-items:center;justify-content:center;margin-bottom:12px">
        <span style="font-size:28px">🔑</span>
      </div>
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


@app.route("/assets/<path:filename>")
def serve_assets(filename):
    resp = send_from_directory(os.path.join(FRONTEND_DIST, "assets"), filename)
    # Vite hashed assets are immutable — cache for 1 year
    resp.headers['Cache-Control'] = 'public, max-age=31536000, immutable'
    return resp


@app.route("/admin")
@app.route("/admin.html")
def serve_admin():
    return send_from_directory(".", "admin.html")


@app.route("/logo.png")
def serve_logo():
    return send_from_directory(FRONTEND_DIST, "logo.png")


@app.route("/supabase.js")
def serve_supabase_js():
    return send_from_directory(".", "supabase.js")


# ══════════════════════════════════════════════════
#  PUBLIC API  (used by index.html / script.js)
# ══════════════════════════════════════════════════

# ── Load all public data (categories + products + suppliers + music) ──
@app.route("/api/data")
def api_data():
    if rate_limited():
        return jsonify({"error": "rate limit"}), 429
    try:
        cats = supa_get("coop_categories?order=created_at.asc&select=*")
        prods = supa_get("coop_products?order=created_at.asc&select=*")
        supps = supa_get("coop_suppliers?order=name.asc&select=*")
        music = supa_get("coop_music?order=sort_order.asc&select=*")
        return jsonify({"categories": cats, "products": prods, "suppliers": supps, "music": music})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ── Auth: register ──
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
    # Check existing
    existing = supa_get(f"coop_users?phone=eq.{phone}&select=id&limit=1")
    if existing:
        return jsonify({"error": "Пользователь с таким номером уже существует"}), 409
    user_data = {
        "full_name": full_name,
        "phone": phone,
        "address": address,
        "password": hash_password(password),
        "telegram_username": telegram_username,
        "email": email,
        "is_approved": False,
    }
    try:
        result = supa_post("coop_users", [user_data])
        user = result[0] if result else None
        if not user:
            # Retry without new columns in case table doesn't have them yet
            user_data.pop("email", None)
            user_data.pop("is_approved", None)
            result = supa_post("coop_users", [user_data])
            user = result[0] if result else None
        if not user:
            return jsonify({"error": "Ошибка регистрации"}), 500
        # Don't send password hash to client
        user.pop("password", None)
        # Create or attach local forum for user's address (city, street, house)
        _ensure_local_forum(address)
        # Send welcome email
        if email:
            email_welcome(full_name, email)
        return jsonify({"user": user})
    except Exception as e:
        # Retry without new columns
        try:
            user_data.pop("email", None)
            user_data.pop("is_approved", None)
            result = supa_post("coop_users", [user_data])
            user = result[0] if result else None
            if user:
                user.pop("password", None)
                if email:
                    email_welcome(full_name, email)
                return jsonify({"user": user})
        except:
            pass
        app.logger.error(f"Registration error: {e}")
        return jsonify({"error": f"Ошибка регистрации: {e}"}), 500


# ── Auth: login ──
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
        encoded_phone = _url_quote(phone, safe='')
        users = supa_get(f"coop_users?phone=eq.{encoded_phone}&password=eq.{pw_hash}&select=*&limit=1")
        if not users:
            # Fallback: try plaintext password for legacy users
            users = supa_get(f"coop_users?phone=eq.{encoded_phone}&password=eq.{password}&select=*&limit=1")
            if users:
                # Migrate to hashed password
                supa_patch(f"coop_users?id=eq.{users[0]['id']}", {"password": pw_hash})
        if not users:
            return jsonify({"error": "Неверный номер или пароль"}), 401
        user = users[0]
        # Check blocked
        if user.get("is_blocked"):
            return jsonify({"error": "Ваш аккаунт заблокирован. Обратитесь к администратору."}), 403
        # Check approved
        if user.get("is_approved") is False:
            return jsonify({"error": "Ваша заявка ещё не одобрена администратором. Ожидайте уведомления на email."}), 403
        user.pop("password", None)
        return jsonify({"user": user})
    except Exception as e:
        return jsonify({"error": "Ошибка входа"}), 500


# ── User: get by id ──
@app.route("/api/user/<int:user_id>")
def api_get_user(user_id):
    if rate_limited():
        return jsonify({"error": "rate limit"}), 429
    try:
        users = supa_get(f"coop_users?id=eq.{user_id}&select=*&limit=1")
        if not users:
            return jsonify({"error": "not found"}), 404
        user = users[0]
        user.pop("password", None)
        return jsonify({"user": user})
    except:
        return jsonify({"error": "error"}), 500


# ── User: update profile ──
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
        result = supa_patch(f"coop_users?id=eq.{user_id}", updates)
        user = result[0] if result else None
        if user:
            user.pop("password", None)
        return jsonify({"user": user})
    except Exception as e:
        return jsonify({"error": "Ошибка обновления"}), 500


# ── Orders: create ──
@app.route("/api/orders", methods=["POST"])
def api_create_order():
    if rate_limited():
        return jsonify({"error": "rate limit"}), 429
    d = request.json or {}
    required = ["full_name", "phone", "address", "items", "total"]
    for f in required:
        if not d.get(f):
            return jsonify({"error": f"Поле {f} обязательно"}), 400
    order = {
        "full_name": d["full_name"],
        "phone": d["phone"],
        "address": d["address"],
        "comment": d.get("comment", ""),
        "items": d["items"],
        "total": d["total"],
        "status": "new",
        "user_id": d.get("user_id"),
    }
    try:
        result = supa_post("coop_orders", [order])
        created = result[0] if result else None
        # Send order confirmation email
        if created and d.get("user_id"):
            try:
                users = supa_get(f"coop_users?id=eq.{d['user_id']}&select=email,full_name&limit=1")
                if users and users[0].get("email"):
                    email_order_confirmation(
                        users[0]["full_name"], users[0]["email"],
                        created["id"], float(created.get("total", 0)), created.get("items", "[]")
                    )
            except:
                pass
        return jsonify(created)
    except Exception as e:
        return jsonify({"error": "Ошибка создания заказа"}), 500


# ── User: get orders ──
@app.route("/api/user/<int:user_id>/orders")
def api_user_orders(user_id):
    if rate_limited():
        return jsonify({"error": "rate limit"}), 429
    try:
        orders = supa_get(f"coop_orders?user_id=eq.{user_id}&order=created_at.desc&select=*")
        return jsonify(orders or [])
    except:
        return jsonify([]), 500


# ── Orders: cancel ──
@app.route("/api/orders/<int:oid>/cancel", methods=["PATCH"])
def api_cancel_order(oid):
    if rate_limited():
        return jsonify({"error": "rate limit"}), 429
    try:
        orders = supa_get(f"coop_orders?id=eq.{oid}&select=*&limit=1")
        if not orders:
            return jsonify({"error": "Заказ не найден"}), 404
        o = orders[0]
        if o.get("status") not in ("new", "collecting"):
            return jsonify({"error": "Заказ нельзя отменить в текущем статусе"}), 400
        supa_patch(f"coop_orders?id=eq.{oid}", {"status": "cancelled"})
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ── Orders: modify ──
@app.route("/api/orders/<int:oid>/modify", methods=["PATCH"])
def api_modify_order(oid):
    if rate_limited():
        return jsonify({"error": "rate limit"}), 429
    d = request.json or {}
    try:
        orders = supa_get(f"coop_orders?id=eq.{oid}&select=*&limit=1")
        if not orders:
            return jsonify({"error": "Заказ не найден"}), 404
        o = orders[0]
        if o.get("status") not in ("new", "collecting"):
            return jsonify({"error": "Заказ нельзя изменить в текущем статусе"}), 400
        updates = {}
        if "items" in d:
            updates["items"] = d["items"]
        if "total" in d:
            updates["total"] = d["total"]
        if updates:
            supa_patch(f"coop_orders?id=eq.{oid}", updates)
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ── Reviews ──
@app.route("/api/reviews")
def api_get_reviews():
    try:
        reviews = supa_get("coop_reviews?order=created_at.desc&select=*&limit=50")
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
    # Get user name
    user_name = ""
    try:
        users = supa_get(f"coop_users?id=eq.{user_id}&select=full_name&limit=1")
        if users:
            user_name = users[0].get("full_name", "")
    except:
        pass
    try:
        result = supa_post("coop_reviews", [{"user_id": user_id, "user_name": user_name, "text": text, "rating": rating}])
        return jsonify(result[0] if result else None)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ── Turnover ──
@app.route("/api/turnover")
def api_turnover():
    try:
        orders = supa_get("coop_orders?status=neq.cancelled&select=total")
        total = sum(float(o.get("total", 0)) for o in (orders or []))
        return jsonify({"turnover": total})
    except:
        return jsonify({"turnover": 0})


# ── Public settings (hero video etc.) ──
@app.route("/api/settings")
def api_settings():
    """Return public settings like hero_video_url."""
    try:
        rows = supa_get("coop_settings?select=key,value")
        settings = {r["key"]: r["value"] for r in (rows or [])}
        return jsonify(settings)
    except Exception as e:
        print(f"⚠️ Settings fetch error (coop_settings table may not exist): {e}")
        return jsonify({})


# ── Admin: save settings ──
@app.route("/api/admin/settings", methods=["PATCH"])
def api_admin_save_settings():
    d = request.json or {}
    results = {}
    for key, value in d.items():
        try:
            existing = supa_get(f"coop_settings?key=eq.{key}&select=key&limit=1")
            if existing:
                supa_patch(f"coop_settings?key=eq.{key}", {"value": str(value)})
            else:
                supa_post("coop_settings", [{"key": key, "value": str(value)}])
            results[key] = value
        except Exception as e:
            print(f"Settings save error for {key}: {e}")
    return jsonify(results)


# ── Forums ──
@app.route("/api/forums")
def api_forums():
    try:
        forums = supa_get("coop_forums?select=*&order=id.asc")
        return jsonify(forums or [])
    except:
        return jsonify([])


@app.route("/api/forums/<int:fid>/posts")
def api_forum_posts(fid):
    try:
        posts = supa_get(f"coop_forum_posts?forum_id=eq.{fid}&select=*&order=created_at.desc&limit=100")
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
        result = supa_post("coop_forum_posts", [{"forum_id": forum_id, "user_id": user_id, "user_name": user_name, "text": text}])
        return jsonify(result[0] if result else None)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/forums/find-or-create", methods=["POST"])
def api_find_or_create_forum():
    """Find a forum by address_key (with normalization) or create one."""
    d = request.json or {}
    address_key = (d.get("address_key") or "").strip()
    name = (d.get("name") or "").strip()
    if not address_key:
        return jsonify({"error": "address_key required"}), 400
    try:
        # First try exact match
        encoded_key = _url_quote(address_key, safe='')
        existing = supa_get(f"coop_forums?address_key=eq.{encoded_key}&select=*&limit=1")
        if existing:
            return jsonify(existing[0])
        # Then try normalized match (д5 == 5, ул. Ленина == Ленина, etc.)
        normalized_match = _find_forum_by_normalized_address(address_key)
        if normalized_match:
            return jsonify(normalized_match)
        # Create new forum
        result = supa_post("coop_forums", [{"name": name or address_key, "address_key": address_key, "description": f"Форум для адреса: {name or address_key}"}])
        return jsonify(result[0] if result else {})
    except Exception as e:
        print(f"Forum find-or-create error: {e}")
        return jsonify({"error": str(e)}), 500


# ── Members (public, limited info) ──
@app.route("/api/members")
def api_members():
    try:
        # Try with is_approved filter, fallback to all users if column doesn't exist
        try:
            users = supa_get("coop_users?is_approved=eq.true&select=full_name&order=full_name.asc")
        except:
            users = supa_get("coop_users?select=full_name&order=full_name.asc")
        members = []
        for u in (users or []):
            parts = (u.get("full_name") or "").split()
            if len(parts) >= 2:
                # Name, Patronymic, first letter of surname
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


# ── Forgot password ──
@app.route("/api/forgot-password", methods=["POST"])
def api_forgot_password():
    if rate_limited():
        return jsonify({"error": "rate limit"}), 429
    d = request.json or {}
    email = (d.get("email") or "").strip()
    if not email:
        return jsonify({"error": "Укажите email"}), 400
    try:
        users = supa_get(f"coop_users?email=eq.{email}&select=id,full_name&limit=1")
        if not users:
            return jsonify({"error": "Пользователь с таким email не найден"}), 404
        user = users[0]
        # Generate temporary password
        import secrets
        temp_pw = secrets.token_urlsafe(8)
        # Update password in DB
        supa_patch(f"coop_users?id=eq.{user['id']}", {"password": hash_password(temp_pw)})
        # Send email with temp password
        email_forgot_password(user.get("full_name", ""), email, temp_pw)
        return jsonify({"success": True, "message": "Временный пароль отправлен на email"})
    except Exception as e:
        app.logger.error(f"Forgot password error: {e}")
        return jsonify({"error": "Ошибка сервера"}), 500


# ══════════════════════════════════════════════════
#  ADMIN API  (used by admin.html)
# ══════════════════════════════════════════════════

# ── Admin: login ──
@app.route("/api/admin/login", methods=["POST"])
def api_admin_login():
    if rate_limited():
        return jsonify({"error": "rate limit"}), 429
    d = request.json or {}
    username = (d.get("username") or "").strip()
    password = (d.get("password") or "").strip()
    if not password:
        return jsonify({"error": "Введите пароль"}), 400
    try:
        # 1. Try coop_admins table (username + password)
        if username:
            admins = supa_get(f"coop_admins?username=eq.{username}&password=eq.{password}&select=*&limit=1")
            if admins:
                return jsonify({"admin": admins[0]})
        # 2. Try master password from coop_settings
        settings = supa_get("coop_settings?key=eq.admin_password&select=value&limit=1")
        master = settings[0]["value"] if settings else "admin1coop"
        if password == master:
            return jsonify({"admin": {"id": 0, "username": "master"}})
        # 3. Try password-only match in coop_admins
        if not username:
            admins = supa_get(f"coop_admins?password=eq.{password}&select=id&limit=1")
            if admins:
                return jsonify({"admin": admins[0]})
        return jsonify({"error": "Неверные данные"}), 401
    except Exception as e:
        return jsonify({"error": "Ошибка входа"}), 500


# ── Admin: get all data ──
@app.route("/api/admin/data")
def api_admin_data():
    try:
        cats = supa_get("coop_categories?order=created_at.asc&select=*")
        prods = supa_get("coop_products?order=created_at.asc&select=*")
        ords = supa_get("coop_orders?order=created_at.desc&select=*")
        supps = supa_get("coop_suppliers?order=name.asc&select=*")
        music = supa_get("coop_music?order=sort_order.asc&select=*")
        admins = supa_get("coop_admins?order=created_at.asc&select=*")
        users = supa_get("coop_users?order=created_at.desc&select=*")
        # Strip passwords from users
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
        result = supa_post("coop_categories", [d])
        return jsonify(result[0] if result else None)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/admin/categories/<int:cid>", methods=["PATCH"])
def api_update_category(cid):
    d = request.json or {}
    try:
        result = supa_patch(f"coop_categories?id=eq.{cid}", d)
        return jsonify(result[0] if result else None)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/admin/categories/<int:cid>", methods=["DELETE"])
def api_delete_category(cid):
    try:
        supa_delete(f"coop_categories?id=eq.{cid}")
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ── CRUD: products ──
@app.route("/api/admin/products", methods=["POST"])
def api_add_product():
    d = request.json or {}
    try:
        result = supa_post("coop_products", [d])
        return jsonify(result[0] if result else None)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/admin/products/<int:pid>", methods=["PATCH"])
def api_update_product(pid):
    d = request.json or {}
    try:
        result = supa_patch(f"coop_products?id=eq.{pid}", d)
        return jsonify(result[0] if result else None)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/admin/products/<int:pid>", methods=["DELETE"])
def api_delete_product(pid):
    try:
        supa_delete(f"coop_products?id=eq.{pid}")
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ── CRUD: orders ──
@app.route("/api/admin/orders")
def api_get_orders():
    try:
        return jsonify(supa_get("coop_orders?order=created_at.desc&select=*"))
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/admin/orders/<int:oid>", methods=["PATCH"])
def api_update_order(oid):
    d = request.json or {}
    try:
        result = supa_patch(f"coop_orders?id=eq.{oid}", d)
        return jsonify(result[0] if result else None)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/admin/orders/<int:oid>", methods=["DELETE"])
def api_delete_order(oid):
    try:
        supa_delete(f"coop_orders?id=eq.{oid}")
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ── CRUD: suppliers ──
@app.route("/api/admin/suppliers", methods=["POST"])
def api_add_supplier():
    d = request.json or {}
    try:
        result = supa_post("coop_suppliers", [d])
        return jsonify(result[0] if result else None)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/admin/suppliers/<int:sid>", methods=["PATCH"])
def api_update_supplier(sid):
    d = request.json or {}
    try:
        result = supa_patch(f"coop_suppliers?id=eq.{sid}", d)
        return jsonify(result[0] if result else None)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/admin/suppliers/<int:sid>", methods=["DELETE"])
def api_delete_supplier(sid):
    try:
        supa_delete(f"coop_suppliers?id=eq.{sid}")
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ── CRUD: music ──
@app.route("/api/admin/music", methods=["POST"])
def api_add_music():
    d = request.json or {}
    try:
        result = supa_post("coop_music", [d])
        return jsonify(result[0] if result else None)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/admin/music/<int:mid>", methods=["DELETE"])
def api_delete_music(mid):
    try:
        supa_delete(f"coop_music?id=eq.{mid}")
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ── CRUD: admins ──
@app.route("/api/admin/admins", methods=["POST"])
def api_add_admin():
    d = request.json or {}
    try:
        result = supa_post("coop_admins", [d])
        return jsonify(result[0] if result else None)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/admin/admins/<int:aid>", methods=["DELETE"])
def api_delete_admin(aid):
    try:
        supa_delete(f"coop_admins?id=eq.{aid}")
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ── CRUD: users (admin) ──
@app.route("/api/admin/users")
def api_get_users():
    try:
        users = supa_get("coop_users?order=created_at.desc&select=*")
        for u in users:
            u.pop("password", None)
        return jsonify(users)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/admin/users/<int:uid>", methods=["DELETE"])
def api_delete_user(uid):
    try:
        supa_delete(f"coop_users?id=eq.{uid}")
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ── Admin: approve user ──
@app.route("/api/admin/users/<int:uid>/approve", methods=["PATCH"])
def api_approve_user(uid):
    try:
        supa_patch(f"coop_users?id=eq.{uid}", {"is_approved": True, "is_blocked": False})
        # Send approval email
        users = supa_get(f"coop_users?id=eq.{uid}&select=full_name,email&limit=1")
        if users and users[0].get("email"):
            u = users[0]
            send_email(u["email"], "Заявка одобрена — 1Кооперативный", f"""
            <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:20px">
              <h2 style="color:#2E7D32">Добро пожаловать в кооператив!</h2>
              <p>Здравствуйте, {u['full_name']}!</p>
              <p>Ваша заявка на вступление в кооператив <b>1Кооперативный</b> одобрена.</p>
              <p>Теперь вы можете войти на сайт и оформлять заказы.</p>
              <a href="{os.environ.get('WEBSITE_URL', 'http://localhost:5000')}"
                 style="display:inline-block;padding:10px 24px;background:#2E7D32;color:#fff;text-decoration:none;border-radius:8px;font-weight:bold;margin-top:12px">
                Войти на сайт
              </a>
              <hr style="margin:24px 0;border:none;border-top:1px solid #eee">
              <p style="color:#888;font-size:12px">С уважением, команда 1Кооперативный</p>
            </div>""")
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ── Admin: block user ──
@app.route("/api/admin/users/<int:uid>/block", methods=["PATCH"])
def api_block_user(uid):
    try:
        supa_patch(f"coop_users?id=eq.{uid}", {"is_blocked": True, "is_approved": False})
        # Send block email
        users = supa_get(f"coop_users?id=eq.{uid}&select=full_name,email&limit=1")
        if users and users[0].get("email"):
            u = users[0]
            send_email(u["email"], "Аккаунт заблокирован — 1Кооперативный", f"""
            <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:20px">
              <h2 style="color:#D32F2F">Аккаунт заблокирован</h2>
              <p>Здравствуйте, {u['full_name']}.</p>
              <p>Ваш аккаунт в кооперативе <b>1Кооперативный</b> был заблокирован администратором.</p>
              <p>Если вы считаете это ошибкой, свяжитесь с администрацией.</p>
              <hr style="margin:24px 0;border:none;border-top:1px solid #eee">
              <p style="color:#888;font-size:12px">С уважением, команда 1Кооперативный</p>
            </div>""")
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ── Admin: unblock user ──
@app.route("/api/admin/users/<int:uid>/unblock", methods=["PATCH"])
def api_unblock_user(uid):
    try:
        supa_patch(f"coop_users?id=eq.{uid}", {"is_blocked": False})
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ── Admin: pending users count ──
@app.route("/api/admin/users/pending-count")
def api_pending_count():
    try:
        try:
            users = supa_get("coop_users?is_approved=eq.false&is_blocked=is.null&select=id")
        except:
            try:
                users = supa_get("coop_users?is_approved=eq.false&select=id")
            except:
                users = []
        return jsonify({"count": len(users or [])})
    except:
        return jsonify({"count": 0})


# ── Admin: delete review (moderation) ──
@app.route("/api/admin/reviews/<int:rid>", methods=["DELETE"])
def api_delete_review(rid):
    try:
        supa_delete(f"coop_reviews?id=eq.{rid}")
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ── CRUD: subcategories ──
@app.route("/api/subcategories")
def api_get_subcategories():
    try:
        subs = supa_get("coop_subcategories?order=name.asc&select=*")
        return jsonify(subs or [])
    except:
        return jsonify([])


@app.route("/api/admin/subcategories", methods=["POST"])
def api_add_subcategory():
    d = request.json or {}
    try:
        payload = {
            "name": d.get("name"),
            "category_id": d.get("category_id")
        }
        result = supa_post("coop_subcategories", [payload])
        return jsonify(result[0] if result else {})
    except Exception as e:
        print(f"Subcategory add error: {e}")
        return jsonify({"error": str(e)}), 500


@app.route("/api/admin/subcategories/<int:sid>", methods=["PATCH"])
def api_update_subcategory(sid):
    d = request.json or {}
    try:
        result = supa_patch(f"coop_subcategories?id=eq.{sid}", d)
        return jsonify(result[0] if result else None)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/admin/subcategories/<int:sid>", methods=["DELETE"])
def api_delete_subcategory(sid):
    try:
        supa_delete(f"coop_subcategories?id=eq.{sid}")
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ── Order counts per product (for box aggregation display) ──
@app.route("/api/product-order-counts")
def api_product_order_counts():
    """Return total ordered qty per product from active orders."""
    try:
        orders = supa_get("coop_orders?status=neq.cancelled&select=items")
        import json as _json
        counts = {}
        for o in (orders or []):
            try:
                items = _json.loads(o.get("items", "[]"))
                for it in items:
                    pid = it.get("id")
                    qty = it.get("qty", 1)
                    if pid:
                        counts[pid] = counts.get(pid, 0) + qty
            except:
                pass
        return jsonify(counts)
    except:
        return jsonify({})


# ── Storage helper: delete old file ──
def _delete_storage_file(public_url: str):
    """Delete a file from Supabase Storage by its public URL."""
    if not public_url:
        return
    # Extract filename from URL like .../object/public/coop-images/filename.ext
    marker = "/object/public/coop-images/"
    idx = public_url.find(marker)
    if idx < 0:
        return
    filename = public_url[idx + len(marker):]
    if not filename:
        return
    try:
        r = http.request(
            "DELETE",
            f"{SUPA_STORAGE}/object/coop-images/{filename}",
            headers={
                "apikey": SUPABASE_SERVICE_KEY or SUPABASE_KEY,
                "Authorization": f"Bearer {SUPABASE_SERVICE_KEY or SUPABASE_KEY}",
            },
        )
        if r.status_code < 300:
            print(f"🗑️ Deleted old file: {filename}")
        else:
            print(f"⚠️ Could not delete {filename}: {r.status_code}")
    except Exception as e:
        print(f"⚠️ Storage delete error: {e}")


# ── File upload (images & music) ──
@app.route("/api/admin/upload", methods=["POST"])
def api_upload():
    if "file" not in request.files:
        return jsonify({"error": "No file"}), 400
    f = request.files["file"]
    ext = f.filename.rsplit(".", 1)[-1] if "." in f.filename else "bin"
    prefix = request.form.get("prefix", "file")
    old_url = request.form.get("old_url", "")
    filename = f"{prefix}_{int(time.time() * 1000)}.{ext}"
    content_type = f.content_type or "application/octet-stream"
    try:
        r = http.post(
            f"{SUPA_STORAGE}/object/coop-images/{filename}",
            headers={
                "apikey": SUPABASE_KEY,
                "Authorization": f"Bearer {SUPABASE_KEY}",
                "Content-Type": content_type,
                "x-upsert": "true",
            },
            content=f.read(),
        )
        r.raise_for_status()
        public_url = f"{SUPA_STORAGE}/object/public/coop-images/{filename}"
        # Delete old file from storage if provided
        if old_url:
            _delete_storage_file(old_url)
        return jsonify({"url": public_url})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ══════════════════════════════════════════════════
if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    print(f"🚀 Server starting on http://localhost:{port}")
    app.run(host="0.0.0.0", port=port, debug=True)

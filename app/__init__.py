"""
Кооператив Кокон — Flask Application Factory
"""

import os
import gzip as _gzip
from io import BytesIO
from urllib.parse import urlsplit

from flask import Flask, request, send_from_directory, g
from flask_cors import CORS

from .config import UPLOAD_DIR, FRONTEND_DIST, BASE_DIR
from .auth import admin_token_refresh, _verify_admin_token


_CLOSED_AUTH_PATHS = {
    "/api/login", "/api/register", "/api/email/send-code", "/api/email/verify-code",
    "/api/forgot-password", "/api/reset-password",
}


def _bootstrap_schema():
    """Idempotent columns added after the initial schema."""
    from .db import get_db
    migrations = [
        # Token revocation on password change.
        "ALTER TABLE coop_users ADD COLUMN password_changed_at TIMESTAMPTZ DEFAULT NULL",
        # Photo attachments: a JSON array of /uploads/... urls.
        "ALTER TABLE coop_reviews ADD COLUMN images TEXT DEFAULT '[]'",
        "ALTER TABLE coop_support_messages ADD COLUMN images TEXT DEFAULT '[]'",
        "ALTER TABLE coop_order_messages ADD COLUMN images TEXT DEFAULT '[]'",
        "ALTER TABLE coop_support_tickets ADD COLUMN buyer_seen_message_id BIGINT DEFAULT 0",
        # The RefSale account a member signs in with (refsale.ru/kokonkoop)
        "ALTER TABLE coop_users ADD COLUMN refsale_user_id INTEGER DEFAULT NULL",
        # Their picture there: one avatar for all of RefSale
        "ALTER TABLE coop_users ADD COLUMN avatar_url TEXT DEFAULT ''",
        # Seller flags used to appear only on the first "make seller" click,
        # so the Sellers admin pages failed on a database without them.
        "ALTER TABLE coop_users ADD COLUMN is_seller BOOLEAN DEFAULT FALSE",
        "ALTER TABLE coop_users ADD COLUMN is_vip_seller BOOLEAN DEFAULT FALSE",
        # Joining asks to accept the cooperative's charter: when, which version
        "ALTER TABLE coop_users ADD COLUMN charter_accepted_at TIMESTAMPTZ DEFAULT NULL",
        "ALTER TABLE coop_users ADD COLUMN charter_version VARCHAR(40) DEFAULT NULL",
        "ALTER TABLE coop_products ADD COLUMN is_adult BOOLEAN DEFAULT FALSE",
        "ALTER TABLE coop_products ADD COLUMN requires_variant BOOLEAN DEFAULT FALSE",
        "ALTER TABLE coop_users ADD COLUMN admin_note TEXT DEFAULT ''",
        "ALTER TABLE coop_users ADD COLUMN referral_code VARCHAR(20) DEFAULT NULL",
        "ALTER TABLE coop_users ADD COLUMN referred_by INTEGER DEFAULT NULL",
        "ALTER TABLE coop_music ADD COLUMN duration VARCHAR(20) DEFAULT ''",
    ]
    # Tables that used to come only from the hand-run migrations: without them
    # an order could not be moved to "ready" and the admin lists failed.
    template_columns = """(
        id SERIAL PRIMARY KEY, name VARCHAR(255) NOT NULL, bank_name VARCHAR(255) DEFAULT '',
        recipient_name VARCHAR(255) DEFAULT '', card_number VARCHAR(50) DEFAULT '', phone_number VARCHAR(50) DEFAULT '',
        account_number VARCHAR(50) DEFAULT '', bik VARCHAR(20) DEFAULT '', inn VARCHAR(20) DEFAULT '',
        extra_info TEXT DEFAULT '', is_default BOOLEAN DEFAULT FALSE, created_at TIMESTAMPTZ DEFAULT NOW())"""
    tables = [
        f"CREATE TABLE IF NOT EXISTS coop_payment_templates {template_columns}",
        f"CREATE TABLE IF NOT EXISTS coop_vip_payment_templates {template_columns}",
        """CREATE TABLE IF NOT EXISTS coop_promo_codes (
            id SERIAL PRIMARY KEY, code VARCHAR(50) NOT NULL UNIQUE,
            discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0, min_order_amount NUMERIC(12,2) DEFAULT 0,
            max_activations INTEGER DEFAULT NULL, current_activations INTEGER DEFAULT 0,
            expires_at TIMESTAMPTZ DEFAULT NULL, is_active BOOLEAN DEFAULT TRUE, is_vip BOOLEAN DEFAULT FALSE,
            created_at TIMESTAMPTZ DEFAULT NOW())""",
        """CREATE TABLE IF NOT EXISTS coop_promo_usages (
            id SERIAL PRIMARY KEY, promo_id INTEGER REFERENCES coop_promo_codes(id) ON DELETE CASCADE,
            user_id INTEGER REFERENCES coop_users(id) ON DELETE SET NULL,
            order_id INTEGER REFERENCES coop_orders(id) ON DELETE SET NULL,
            used_at TIMESTAMPTZ DEFAULT NOW())""",
        """CREATE TABLE IF NOT EXISTS coop_referral_rewards (
            id SERIAL PRIMARY KEY, referrer_id INTEGER NOT NULL REFERENCES coop_users(id) ON DELETE CASCADE,
            referred_id INTEGER NOT NULL REFERENCES coop_users(id) ON DELETE CASCADE,
            promo_id INTEGER REFERENCES coop_promo_codes(id) ON DELETE SET NULL,
            reward_amount NUMERIC(12,2) DEFAULT 200, is_claimed BOOLEAN DEFAULT FALSE,
            created_at TIMESTAMPTZ DEFAULT NOW())""",
    ]
    try:
        with get_db() as cur:
            # Gunicorn runs this bootstrap in every worker; serialize DDL.
            cur.execute("SELECT pg_advisory_xact_lock(724916230461)")
            for sql in tables:
                cur.execute(sql)
            for sql in migrations:
                cur.execute(
                    f"DO $$ BEGIN {sql}; EXCEPTION WHEN duplicate_column THEN NULL; END $$;"
                )
            cur.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_refsale ON coop_users(refsale_user_id) WHERE refsale_user_id IS NOT NULL")
            # Referral rewards belong to one member. Old codes carry the member's
            # number in the name, so the owner is read back from it once.
            cur.execute("""DO $$ BEGIN
                IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'coop_promo_codes' AND column_name = 'owner_user_id') THEN
                    ALTER TABLE coop_promo_codes ADD COLUMN owner_user_id INTEGER DEFAULT NULL;
                    UPDATE coop_promo_codes p SET owner_user_id = u.id FROM coop_users u
                    WHERE p.max_activations = 1 AND (p.code = 'REF' || u.id || '_REWARD' OR (p.code = 'WELCOME' || u.id AND u.referred_by IS NOT NULL));
                END IF;
            EXCEPTION WHEN undefined_table OR undefined_column THEN NULL; END $$;""")
            # "Latest message of a thread" lookups (unread badges, admin queues)
            cur.execute("CREATE INDEX IF NOT EXISTS idx_order_messages_order_id ON coop_order_messages(order_id, id DESC)")
            cur.execute("CREATE INDEX IF NOT EXISTS idx_support_messages_ticket_id ON coop_support_messages(ticket_id, id DESC)")
            # Read receipts moved from timestamps to message ids: carry the old
            # "seen at" over so already-read order chats stay read. The table
            # is created lazily by the order chat, so it may not exist yet.
            cur.execute("""DO $$ BEGIN
                ALTER TABLE coop_order_chat_seen ADD COLUMN IF NOT EXISTS seen_message_id BIGINT DEFAULT 0;
                UPDATE coop_order_chat_seen s SET seen_message_id = x.mid
                FROM (SELECT s2.order_id, MAX(m.id) AS mid
                      FROM coop_order_chat_seen s2
                      JOIN coop_order_messages m ON m.order_id = s2.order_id AND m.created_at <= s2.seen_at
                      GROUP BY s2.order_id) x
                WHERE x.order_id = s.order_id AND x.mid > COALESCE(s.seen_message_id, 0);
            EXCEPTION WHEN undefined_table THEN NULL; END $$;""")
    except Exception as e:
        print(f"⚠️  Schema migration skipped: {e}")


def create_app():
    app = Flask(__name__, static_folder=None)
    app.config['MAX_CONTENT_LENGTH'] = 50 * 1024 * 1024  # 50 MB
    from .config import CORS_ORIGINS
    CORS(app, resources={r"/api/*": {"origins": CORS_ORIGINS}})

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

    # ── Security headers ──────────────────────────
    @app.after_request
    def add_security_headers(response):
        response.headers['X-Content-Type-Options'] = 'nosniff'
        response.headers['X-Frame-Options'] = 'SAMEORIGIN'
        response.headers['X-XSS-Protection'] = '1; mode=block'
        response.headers['Referrer-Policy'] = 'strict-origin-when-cross-origin'
        response.headers['Permissions-Policy'] = 'camera=(), microphone=(), geolocation=()'
        return response

    # ── Admin token auto-refresh middleware ────────
    @app.after_request
    def _admin_token_refresh(response):
        return admin_token_refresh(response)

    # ── Broken numbers ─────────────────────────────
    # "NaN" is a valid number for Python and for a NUMERIC column, but not in
    # JSON: one such price and the whole catalogue stopped loading.
    @app.before_request
    def refuse_broken_numbers():
        from flask import jsonify
        from .utils import broken_number
        if request.method in {"POST", "PUT", "PATCH"} and request.path.startswith("/api/") and request.is_json:
            label = broken_number(request.get_json(silent=True))
            if label:
                return jsonify({"error": f"{label}: нужно обычное число от нуля"}), 400

    # ── Admin auth guard (app-level, protects all blueprints) ──
    @app.before_request
    def admin_auth_guard():
        from flask import jsonify
        path = request.path
        if path.startswith("/api/admin") and path not in (
            "/api/admin/login", "/api/admin/sso/exchange", "/api/admin/sso/logout"
        ):
            if not _verify_admin_token():
                return jsonify({"error": "Unauthorized"}), 401
            from .audit import too_many_fields
            if request.method != "GET" and too_many_fields():
                return jsonify({"error": "Слишком много полей в запросе"}), 400
            # Admin APIs use an HttpOnly cookie in the React panel. SameSite
            # helps, and this origin check closes CSRF from sibling origins
            # and clients that can otherwise attach that cookie.
            if request.cookies.get("kokonkoop_admin_session") and request.method in {"POST", "PUT", "PATCH", "DELETE"}:
                origin = request.headers.get("Origin", "")
                parsed = urlsplit(origin)
                forwarded_proto = request.headers.get("X-Forwarded-Proto", "").split(",", 1)[0].strip()
                expected_scheme = forwarded_proto or request.scheme
                if not origin or parsed.scheme != expected_scheme or parsed.netloc.casefold() != request.host.casefold():
                    return jsonify({"error": "Запрос отклонён: проверьте источник запроса"}), 403
        # Accounts are RefSale's now: the cooperative's own sign-in and sign-up
        # are closed (the old members are not carried over)
        if path in _CLOSED_AUTH_PATHS:
            return jsonify({"error": "Вход и регистрация — через аккаунт RefSale", "refsale_login": True}), 410

    # ── Register of admin actions (kept by RefSale) ─
    from . import audit
    app.before_request(audit.before_request)
    app.after_request(audit.after_request)

    # ── Static file routes ─────────────────────────
    @app.route("/")
    def serve_index():
        return send_from_directory(FRONTEND_DIST, "index.html")

    @app.route("/forums")
    def serve_forums_page():
        return send_from_directory(FRONTEND_DIST, "index.html")

    @app.route("/vip")
    def serve_vip_page():
        return send_from_directory(FRONTEND_DIST, "index.html")

    @app.route("/orders")
    def serve_orders_page():
        return send_from_directory(FRONTEND_DIST, "index.html")

    @app.route("/assets/<path:filename>")
    def serve_assets(filename):
        resp = send_from_directory(os.path.join(FRONTEND_DIST, "assets"), filename)
        resp.headers['Cache-Control'] = 'public, max-age=31536000, immutable'
        return resp

    @app.route("/admin")
    @app.route("/admin.html")
    @app.route("/poker/admin")
    def serve_admin():
        return send_from_directory(FRONTEND_DIST, "index.html")

    @app.route("/logo.png")
    def serve_logo():
        return send_from_directory(BASE_DIR, "logo.png")

    @app.route("/logo-vip.png")
    def serve_logo_vip():
        return send_from_directory(BASE_DIR, "logo-vip.png")

    @app.route("/uploads/<path:filename>")
    def serve_upload(filename):
        resp = send_from_directory(UPLOAD_DIR, filename)
        ext = filename.rsplit('.', 1)[-1].lower() if '.' in filename else ''
        if ext in ('mp4', 'webm', 'ogg', 'mov'):
            resp.headers['Accept-Ranges'] = 'bytes'
            resp.headers['Cache-Control'] = 'public, max-age=86400'
        elif ext in ('jpg', 'jpeg', 'png', 'gif', 'webp', 'svg'):
            resp.headers['Cache-Control'] = 'public, max-age=604800, immutable'
        elif ext in ('mp3', 'wav', 'flac'):
            resp.headers['Cache-Control'] = 'public, max-age=86400'
        return resp

    # ── Register blueprints ────────────────────────
    from .routes.public import bp as public_bp
    from .routes.admin import bp as admin_bp
    from .routes.vip import bp as vip_bp
    from .routes.support import bp as support_bp
    from .routes.order_chat import bp as order_chat_bp
    from .routes.poker_admin import bp as poker_admin_bp

    app.register_blueprint(public_bp)
    app.register_blueprint(admin_bp)
    app.register_blueprint(vip_bp)
    app.register_blueprint(support_bp)
    app.register_blueprint(order_chat_bp)
    app.register_blueprint(poker_admin_bp)
    from .routes.membership import bp as membership_bp
    app.register_blueprint(membership_bp)
    from .routes.internal import bp as internal_bp
    app.register_blueprint(internal_bp)

    _bootstrap_schema()
    return app

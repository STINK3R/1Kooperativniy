"""
Public API routes — no admin auth required.
Covers: /api/data, /api/register, /api/login, /api/user, /api/orders,
        /api/reviews, /api/turnover, /api/settings, /api/forums,
        /api/members, /api/forgot-password, /api/product-order-counts,
        /api/subscriptions
"""

import json
import secrets
import random
import string

from flask import Blueprint, request, jsonify

from ..db import get_db, _row_to_dict, _rows_to_list
from ..utils import rate_limited, rate_limited_auth, rate_limited_email, check_brute_force, record_login_fail, record_login_success, hash_password, verify_password, sanitize_string, validate_upload, _find_forum_by_normalized_address, _ensure_local_forum, normalize_address_key
from ..email_service import email_welcome, email_order_confirmation, email_admin_new_order, email_forgot_password, email_verification_code
from ..config import DEVELOPMENT_FEE

bp = Blueprint('public', __name__)


# ── Main data endpoint ─────────────────────────
@bp.route("/api/data")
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


# ── Auth ───────────────────────────────────────
@bp.route("/api/register", methods=["POST"])
def api_register():
    if rate_limited():
        return jsonify({"error": "rate limit"}), 429
    d = request.json or {}
    full_name = sanitize_string(d.get("full_name") or "", 200)
    phone = sanitize_string(d.get("phone") or "", 30)
    address = sanitize_string(d.get("address") or "", 500)
    password = (d.get("password") or "").strip()
    telegram_username = sanitize_string(d.get("telegram_username") or "", 100)
    email = sanitize_string(d.get("email") or "", 255)
    referral_code_input = sanitize_string(d.get("referral_code") or "", 20).upper()
    email_verified = d.get("email_verified", False)
    if not full_name or not phone or not address or not password:
        return jsonify({"error": "Заполните все обязательные поля"}), 400
    if not email:
        return jsonify({"error": "Укажите email для уведомлений"}), 400
    if len(password) < 6:
        return jsonify({"error": "Пароль минимум 6 символов"}), 400
    if not email_verified:
        return jsonify({"error": "Подтвердите email перед регистрацией"}), 400
    try:
        with get_db() as cur:
            cur.execute("SELECT id FROM coop_users WHERE phone = %s LIMIT 1", (phone,))
            if cur.fetchone():
                return jsonify({"error": "Пользователь с таким номером уже существует"}), 409
            cur.execute("SELECT id FROM coop_users WHERE email = %s LIMIT 1", (email,))
            if cur.fetchone():
                return jsonify({"error": "Пользователь с таким email уже существует"}), 409
            # Ensure v9 columns exist (safe idempotent — uses DO block to avoid tx abort)
            cur.execute("""
                DO $$ BEGIN
                    ALTER TABLE coop_users ADD COLUMN email_verified BOOLEAN DEFAULT FALSE;
                EXCEPTION WHEN duplicate_column THEN NULL;
                END $$;
                DO $$ BEGIN
                    ALTER TABLE coop_users ADD COLUMN referred_by INTEGER DEFAULT NULL;
                EXCEPTION WHEN duplicate_column THEN NULL;
                END $$;
                DO $$ BEGIN
                    ALTER TABLE coop_users ADD COLUMN referral_code VARCHAR(20) DEFAULT NULL;
                EXCEPTION WHEN duplicate_column THEN NULL;
                END $$;
            """)
            # Resolve referral
            referred_by = None
            if referral_code_input:
                cur.execute("SELECT id FROM coop_users WHERE referral_code = %s LIMIT 1", (referral_code_input,))
                referrer = cur.fetchone()
                if referrer:
                    referred_by = referrer["id"]
            cur.execute(
                """INSERT INTO coop_users (full_name, phone, address, password, telegram_username, email, is_approved, email_verified, referred_by)
                   VALUES (%s, %s, %s, %s, %s, %s, FALSE, %s, %s) RETURNING *""",
                (full_name, phone, address, hash_password(password), telegram_username, email, True, referred_by)
            )
            user = _row_to_dict(cur.fetchone())
            user.pop("password", None)
            _ensure_local_forum(cur, address)
            # Note: referrer promo is awarded when they accumulate N referred users who purchased.
            # See _check_referral_milestone() called from order completion.
            # Give the REFERRED user (who just registered) a welcome bonus promo
            if referred_by:
                _create_referred_user_bonus(cur, user["id"], referred_by)
        if email:
            email_welcome(full_name, email)
        return jsonify({"user": user})
    except Exception as e:
        print(f"⚠️ Registration error: {e}")
        return jsonify({"error": "Ошибка регистрации"}), 500


@bp.route("/api/login", methods=["POST"])
def api_login():
    if rate_limited_auth():
        return jsonify({"error": "Слишком много попыток. Подождите минуту."}), 429
    if check_brute_force():
        return jsonify({"error": "IP заблокирован на 5 минут из-за множества неудачных попыток входа."}), 429
    d = request.json or {}
    phone = sanitize_string(d.get("phone") or "", 50)
    password = (d.get("password") or "").strip()
    if not phone or not password:
        return jsonify({"error": "Заполните все поля"}), 400
    try:
        with get_db() as cur:
            cur.execute("SELECT * FROM coop_users WHERE phone = %s LIMIT 1", (phone,))
            user = cur.fetchone()
            if not user:
                record_login_fail()
                return jsonify({"error": "Неверный номер или пароль"}), 401
            stored_pw = user.get("password", "")
            if not verify_password(password, stored_pw):
                record_login_fail()
                return jsonify({"error": "Неверный номер или пароль"}), 401
            # Auto-upgrade legacy SHA-256 hash to bcrypt
            if not stored_pw.startswith('$2b$') and not stored_pw.startswith('$2a$'):
                cur.execute("UPDATE coop_users SET password = %s WHERE id = %s", (hash_password(password), user['id']))
            user = _row_to_dict(user)
            if user.get("is_blocked"):
                return jsonify({"error": "Ваш аккаунт заблокирован. Обратитесь к администратору."}), 403
            if user.get("is_approved") is False:
                return jsonify({"error": "Ваша заявка ещё не одобрена администратором. Ожидайте уведомления на email."}), 403
            user.pop("password", None)
            record_login_success()
            return jsonify({"user": user})
    except Exception as e:
        return jsonify({"error": "Ошибка входа"}), 500


@bp.route("/api/user/<int:user_id>")
def api_get_user(user_id):
    if rate_limited():
        return jsonify({"error": "rate limit"}), 429
    try:
        with get_db() as cur:
            cur.execute("SELECT * FROM coop_users WHERE id = %s LIMIT 1", (user_id,))
            user = cur.fetchone()
        if not user:
            return jsonify({"error": "Пользователь не найден"}), 404
        user = _row_to_dict(user)
        user.pop("password", None)
        return jsonify({"user": user})
    except:
        return jsonify({"error": "Ошибка получения статистики"}), 500


@bp.route("/api/user/<int:user_id>", methods=["PATCH"])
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
            from ..utils import safe_update
            row = safe_update(cur, 'coop_users', allowed, updates, 'id', user_id)
            user = _row_to_dict(row)
            if user:
                user.pop("password", None)
            # If address changed, ensure local forum exists for the new address
            if "address" in updates and updates["address"]:
                _ensure_local_forum(cur, updates["address"])
        return jsonify({"user": user})
    except Exception as e:
        return jsonify({"error": "Ошибка обновления"}), 500


@bp.route("/api/forgot-password", methods=["POST"])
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
            token = secrets.token_urlsafe(48)
            cur.execute(
                "INSERT INTO coop_password_reset_tokens (user_id, token, expires_at) VALUES (%s, %s, NOW() + INTERVAL '1 hour')",
                (user['id'], token)
            )
        # Build reset link — use configured domain to prevent host header injection
        from ..config import SITE_DOMAIN
        reset_url = f"{SITE_DOMAIN}/?reset_token={token}"
        email_forgot_password(user.get("full_name", ""), email, reset_url)
        return jsonify({"success": True, "message": "Ссылка для сброса пароля отправлена на email"})
    except Exception as e:
        return jsonify({"error": "Ошибка сервера"}), 500


@bp.route("/api/reset-password", methods=["POST"])
def api_reset_password():
    if rate_limited():
        return jsonify({"error": "rate limit"}), 429
    d = request.json or {}
    token = (d.get("token") or "").strip()
    new_password = (d.get("new_password") or "").strip()
    if not token or not new_password:
        return jsonify({"error": "Токен и новый пароль обязательны"}), 400
    if len(new_password) < 6:
        return jsonify({"error": "Пароль минимум 6 символов"}), 400
    try:
        with get_db() as cur:
            cur.execute(
                "SELECT * FROM coop_password_reset_tokens WHERE token = %s AND used = FALSE AND expires_at > NOW() LIMIT 1",
                (token,)
            )
            reset = cur.fetchone()
            if not reset:
                return jsonify({"error": "Ссылка устарела или уже использована. Запросите новую."}), 400
            cur.execute("UPDATE coop_users SET password = %s WHERE id = %s", (hash_password(new_password), reset['user_id']))
            cur.execute("UPDATE coop_password_reset_tokens SET used = TRUE WHERE id = %s", (reset['id'],))
        return jsonify({"success": True, "message": "Пароль успешно изменён"})
    except Exception as e:
        return jsonify({"error": "Ошибка сервера"}), 500


# ── Orders ─────────────────────────────────────
@bp.route("/api/orders", methods=["POST"])
def api_create_order():
    if rate_limited():
        return jsonify({"error": "rate limit"}), 429
    d = request.json or {}
    required = ["full_name", "phone", "address", "items", "total"]
    for f in required:
        if not d.get(f):
            return jsonify({"error": f"Поле {f} обязательно"}), 400
    d["full_name"] = sanitize_string(d["full_name"], 200)
    d["phone"] = sanitize_string(d["phone"], 30)
    d["address"] = sanitize_string(d["address"], 500)
    d["comment"] = sanitize_string(d.get("comment") or "", 1000)
    total_with_fee = float(d["total"]) + DEVELOPMENT_FEE
    items_raw = d["items"]
    if isinstance(items_raw, str):
        items_list = json.loads(items_raw)
    else:
        items_list = items_raw
    items_list.append({"name": "На развитие, поддержание сайта и продвижение проекта", "qty": 1, "price": DEVELOPMENT_FEE})

    # Handle promo code discount
    promo_code = (d.get("promo_code") or "").strip().upper()
    discount_amount = 0
    promo_id = None
    if promo_code and d.get("user_id"):
        try:
            with get_db() as cur:
                cur.execute(
                    "SELECT * FROM coop_promo_codes WHERE code = %s AND is_active = TRUE LIMIT 1",
                    (promo_code,)
                )
                promo = cur.fetchone()
                if promo:
                    valid = True
                    if promo.get("expires_at"):
                        cur.execute("SELECT NOW() > %s AS expired", (promo["expires_at"],))
                        if cur.fetchone().get("expired"):
                            valid = False
                    max_act = promo.get("max_activations")
                    cur_act = promo.get("current_activations", 0)
                    if max_act is not None and cur_act >= max_act:
                        valid = False
                    cur.execute(
                        "SELECT id FROM coop_promo_usages WHERE promo_id = %s AND user_id = %s LIMIT 1",
                        (promo["id"], d["user_id"])
                    )
                    if cur.fetchone():
                        valid = False
                    if valid:
                        discount_amount = float(promo["discount_amount"])
                        promo_id = promo["id"]
        except Exception:
            pass

    if discount_amount > 0:
        total_with_fee = max(0, total_with_fee - discount_amount)

    items_json = json.dumps(items_list, ensure_ascii=False)
    try:
        with get_db() as cur:
            # Ensure promo columns exist on orders table (safe before v9 migration)
            cur.execute("""
                DO $$ BEGIN ALTER TABLE coop_orders ADD COLUMN promo_code VARCHAR(50) DEFAULT NULL; EXCEPTION WHEN duplicate_column THEN NULL; END $$;
                DO $$ BEGIN ALTER TABLE coop_orders ADD COLUMN discount_amount NUMERIC(12,2) DEFAULT 0; EXCEPTION WHEN duplicate_column THEN NULL; END $$;
            """)
            cur.execute(
                """INSERT INTO coop_orders (full_name, phone, address, comment, items, total, status, user_id, promo_code, discount_amount)
                   VALUES (%s, %s, %s, %s, %s, %s, 'new', %s, %s, %s) RETURNING *""",
                (d["full_name"], d["phone"], d["address"], d.get("comment", ""),
                 items_json, total_with_fee, d.get("user_id"),
                 promo_code if promo_id else None, discount_amount)
            )
            created = _row_to_dict(cur.fetchone())
            # Record promo usage
            if promo_id and created:
                cur.execute(
                    "INSERT INTO coop_promo_usages (promo_id, user_id, order_id) VALUES (%s, %s, %s)",
                    (promo_id, d.get("user_id"), created["id"])
                )
                cur.execute(
                    "UPDATE coop_promo_codes SET current_activations = current_activations + 1 WHERE id = %s",
                    (promo_id,)
                )
            if created and d.get("user_id"):
                cur.execute("SELECT email, full_name FROM coop_users WHERE id = %s LIMIT 1", (d["user_id"],))
                u = cur.fetchone()
                if u and u.get("email"):
                    email_order_confirmation(
                        u["full_name"], u["email"],
                        created["id"], float(created.get("total", 0)), created.get("items", "[]")
                    )
            email_admin_new_order(
                created["id"], d["full_name"], d["phone"],
                float(created.get("total", 0)), created.get("items", "[]")
            )
        return jsonify(created)
    except Exception as e:
        return jsonify({"error": "Ошибка создания заказа"}), 500


@bp.route("/api/user/<int:user_id>/orders")
def api_user_orders(user_id):
    if rate_limited():
        return jsonify({"error": "rate limit"}), 429
    try:
        with get_db() as cur:
            cur.execute("SELECT * FROM coop_orders WHERE user_id = %s ORDER BY created_at DESC", (user_id,))
            orders = _rows_to_list(cur.fetchall())
            for o in orders:
                o["is_vip"] = False
            # Also include VIP orders
            cur.execute("SELECT * FROM coop_vip_orders WHERE user_id = %s ORDER BY created_at DESC", (user_id,))
            vip_orders = _rows_to_list(cur.fetchall())
            for o in vip_orders:
                o["is_vip"] = True
            all_orders = orders + vip_orders
            all_orders.sort(key=lambda x: x.get("created_at", ""), reverse=True)
        return jsonify(all_orders or [])
    except:
        return jsonify({"error": "Ошибка получения заказов"}), 500


@bp.route("/api/orders/<int:oid>/cancel", methods=["PATCH"])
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
        return jsonify({"error": "Ошибка отмены заказа"}), 500


@bp.route("/api/orders/<int:oid>/modify", methods=["PATCH"])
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
        return jsonify({"error": "Ошибка изменения заказа"}), 500


# ── Reviews ────────────────────────────────────
@bp.route("/api/reviews")
def api_get_reviews():
    try:
        with get_db() as cur:
            cur.execute("SELECT * FROM coop_reviews ORDER BY created_at DESC LIMIT 50")
            reviews = _rows_to_list(cur.fetchall())
        return jsonify(reviews or [])
    except:
        return jsonify({"error": "Ошибка получения отзывов"}), 500


@bp.route("/api/reviews", methods=["POST"])
def api_add_review():
    if rate_limited():
        return jsonify({"error": "rate limit"}), 429
    d = request.json or {}
    user_id = d.get("user_id")
    text = sanitize_string(d.get("text") or "", 2000)
    rating = min(5, max(1, int(d.get("rating", 5))))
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
        print(f"⚠️ Review error: {e}")
        return jsonify({"error": "Ошибка добавления отзыва"}), 500


# ── Misc ───────────────────────────────────────
@bp.route("/api/turnover")
def api_turnover():
    try:
        with get_db() as cur:
            cur.execute("SELECT COALESCE(SUM(total), 0) AS turnover FROM coop_orders WHERE status != 'cancelled'")
            row = cur.fetchone()
        return jsonify({"turnover": float(row["turnover"]) if row else 0})
    except:
        return jsonify({"error": "Ошибка получения оборота"}), 500


@bp.route("/api/settings")
def api_settings():
    try:
        with get_db() as cur:
            cur.execute("SELECT key, value FROM coop_settings")
            rows = cur.fetchall()
        settings = {r["key"]: r["value"] for r in (rows or [])}
        return jsonify(settings)
    except Exception as e:
        print(f"⚠️ Settings fetch error: {e}")
        return jsonify({"error": "Ошибка получения настроек"}), 500


@bp.route("/api/members")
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
        return jsonify({"error": "Ошибка получения списка участников"}), 500


@bp.route("/api/subcategories")
def api_get_subcategories():
    try:
        with get_db() as cur:
            cur.execute("SELECT * FROM coop_subcategories ORDER BY name ASC")
            subs = _rows_to_list(cur.fetchall())
        return jsonify(subs or [])
    except:
        return jsonify({"error": "Ошибка получения подкатегорий"}), 500


@bp.route("/api/product-order-counts")
def api_product_order_counts():
    try:
        with get_db() as cur:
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
                        reset_at = reset_map.get(pid)
                        if reset_at and order_time and order_time < reset_at:
                            continue
                        counts[pid] = counts.get(pid, 0) + qty
            except:
                pass
        return jsonify(counts)
    except:
        return jsonify({"error": "Ошибка получения количества заказов"}), 500


# ── Forums ─────────────────────────────────────
@bp.route("/api/forums")
def api_forums():
    try:
        with get_db() as cur:
            # Auto-create required forums if missing
            _REQUIRED = [
                ("general", "Общий форум", "Обсуждения для всех участников"),
                ("social", "Социальный форум", "Свободные темы и общение"),
                ("vip_general", "VIP Общий", "VIP обсуждения"),
                ("vip_social", "VIP Социальный", "VIP свободные темы"),
            ]
            for key, name, desc in _REQUIRED:
                cur.execute("SELECT id FROM coop_forums WHERE address_key = %s LIMIT 1", (key,))
                if not cur.fetchone():
                    cur.execute("INSERT INTO coop_forums (name, address_key, description) VALUES (%s, %s, %s)", (name, key, desc))
            cur.execute("SELECT * FROM coop_forums ORDER BY id ASC")
            forums = _rows_to_list(cur.fetchall())
        return jsonify(forums or [])
    except:
        return jsonify({"error": "Ошибка получения форумов"}), 500


@bp.route("/api/forums/<int:fid>/posts")
def api_forum_posts(fid):
    try:
        with get_db() as cur:
            cur.execute("SELECT * FROM coop_forum_posts WHERE forum_id = %s ORDER BY created_at DESC LIMIT 100", (fid,))
            posts = _rows_to_list(cur.fetchall())
        return jsonify(posts or [])
    except:
        return jsonify({"error": "Ошибка получения постов форума"}), 500


@bp.route("/api/forums/posts", methods=["POST"])
def api_create_forum_post():
    if rate_limited():
        return jsonify({"error": "rate limit"}), 429
    d = request.json or {}
    forum_id = d.get("forum_id")
    user_id = d.get("user_id")
    user_name = sanitize_string(d.get("user_name") or "", 200)
    text = sanitize_string(d.get("text") or "", 5000)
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
        return jsonify({"error": "Ошибка создания поста"}), 500


@bp.route("/api/forums/find-or-create", methods=["POST"])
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
        return jsonify({"error": str(e)}), 500


# ── Subscriptions ──────────────────────────────
@bp.route("/api/subscriptions")
def api_get_subscriptions():
    try:
        with get_db() as cur:
            cur.execute("SELECT * FROM coop_subscriptions WHERE is_active = TRUE AND (is_vip = FALSE OR is_vip IS NULL) ORDER BY id ASC")
            subs = _rows_to_list(cur.fetchall())
        return jsonify(subs or [])
    except:
        return jsonify([])


@bp.route("/api/user/<int:user_id>/subscriptions")
def api_user_subscriptions(user_id):
    try:
        with get_db() as cur:
            # Legacy plan-based subscriptions
            cur.execute(
                """SELECT us.*, s.name, s.category_id, s.description
                   FROM coop_user_subscriptions us
                   JOIN coop_subscriptions s ON s.id = us.subscription_id
                   WHERE us.user_id = %s AND us.is_active = TRUE AND us.expires_at > NOW()
                   ORDER BY us.expires_at DESC""",
                (user_id,)
            )
            subs = _rows_to_list(cur.fetchall())
            # Product-based subscriptions (subscription-as-product)
            cur.execute(
                """SELECT ps.id, ps.user_id, ps.product_id, ps.category_id, ps.purchased_at, ps.expires_at,
                          p.name, p.description, p.image_url
                   FROM coop_product_subscriptions ps
                   LEFT JOIN coop_products p ON p.id = ps.product_id
                   WHERE ps.user_id = %s AND ps.is_active = TRUE AND ps.expires_at > NOW()
                   ORDER BY ps.expires_at DESC""",
                (user_id,)
            )
            product_subs = _rows_to_list(cur.fetchall())
        return jsonify({"plan_subscriptions": subs or [], "product_subscriptions": product_subs or []})
    except:
        return jsonify({"plan_subscriptions": [], "product_subscriptions": []})


@bp.route("/api/subscriptions/purchase", methods=["POST"])
def api_purchase_subscription():
    if rate_limited():
        return jsonify({"error": "rate limit"}), 429
    d = request.json or {}
    user_id = d.get("user_id")
    subscription_id = d.get("subscription_id")
    if not user_id or not subscription_id:
        return jsonify({"error": "user_id and subscription_id required"}), 400
    try:
        with get_db() as cur:
            cur.execute("SELECT * FROM coop_subscriptions WHERE id = %s AND is_active = TRUE", (subscription_id,))
            sub = cur.fetchone()
            if not sub:
                return jsonify({"error": "Подписка не найдена"}), 404
            duration = sub.get("duration_days", 30)
            cur.execute(
                """INSERT INTO coop_user_subscriptions (user_id, subscription_id, expires_at)
                   VALUES (%s, %s, NOW() + INTERVAL '%s days') RETURNING *""",
                (user_id, subscription_id, duration)
            )
            result = _row_to_dict(cur.fetchone())
        return jsonify(result)
    except Exception as e:
        return jsonify({"error": "Ошибка покупки подписки"}), 500


# ── Promo Code Validation ─────────────────────
@bp.route("/api/promo/validate", methods=["POST"])
def api_validate_promo():
    if rate_limited():
        return jsonify({"error": "rate limit"}), 429
    d = request.json or {}
    code = (d.get("code") or "").strip().upper()
    user_id = d.get("user_id")
    if not code:
        return jsonify({"error": "Введите промокод"}), 400
    try:
        with get_db() as cur:
            cur.execute(
                "SELECT * FROM coop_promo_codes WHERE code = %s AND is_active = TRUE LIMIT 1",
                (code,)
            )
            promo = cur.fetchone()
            if not promo:
                return jsonify({"error": "Промокод не найден или неактивен"}), 404
            # Block VIP promo codes from being used on regular orders
            if promo.get("is_vip"):
                return jsonify({"error": "Этот промокод предназначен только для VIP"}), 400
            # Check expiration
            if promo.get("expires_at"):
                cur.execute("SELECT NOW() > %s AS expired", (promo["expires_at"],))
                if cur.fetchone().get("expired"):
                    return jsonify({"error": "Срок действия промокода истёк"}), 400
            # Check activation limit
            max_act = promo.get("max_activations")
            cur_act = promo.get("current_activations", 0)
            if max_act is not None and cur_act >= max_act:
                return jsonify({"error": "Промокод исчерпал лимит активаций"}), 400
            # Check if user already used this promo
            if user_id:
                cur.execute(
                    "SELECT id FROM coop_promo_usages WHERE promo_id = %s AND user_id = %s LIMIT 1",
                    (promo["id"], user_id)
                )
                if cur.fetchone():
                    return jsonify({"error": "Вы уже использовали этот промокод"}), 400
        min_order = float(promo.get("min_order_amount") or 0)
        return jsonify({
            "valid": True,
            "discount_amount": float(promo["discount_amount"]),
            "min_order_amount": min_order,
            "code": promo["code"],
            "promo_id": promo["id"],
        })
    except Exception as e:
        if "не найден" in str(e) or "истёк" in str(e) or "лимит" in str(e) or "уже использовали" in str(e):
            return jsonify({"error": str(e)}), 400
        return jsonify({"error": "Ошибка проверки промокода"}), 500


# ── User's Promo Codes ────────────────────────
@bp.route("/api/user/<int:user_id>/promo-codes")
def api_user_promo_codes(user_id):
    """Return promo codes available to this user (referral rewards etc.)."""
    if rate_limited():
        return jsonify({"error": "rate limit"}), 429
    try:
        with get_db() as cur:
            # Get referral reward promos for this user
            cur.execute("""
                SELECT pc.code, pc.discount_amount, pc.min_order_amount, pc.max_activations,
                       pc.current_activations, pc.expires_at, pc.is_active,
                       rr.created_at as earned_at
                FROM coop_referral_rewards rr
                JOIN coop_promo_codes pc ON pc.id = rr.promo_id
                WHERE rr.referrer_id = %s
                ORDER BY rr.created_at DESC
            """, (user_id,))
            referral_promos = _rows_to_list(cur.fetchall())
        return jsonify({"promos": referral_promos or []})
    except Exception:
        return jsonify({"promos": []})


# ── Email Verification ────────────────────────
def _generate_verification_code():
    return ''.join(random.choices(string.digits, k=6))


@bp.route("/api/email/send-code", methods=["POST"])
def api_send_email_code():
    if rate_limited_email():
        return jsonify({"error": "Слишком много запросов. Подождите минуту."}), 429
    d = request.json or {}
    email = (d.get("email") or "").strip()
    if not email:
        return jsonify({"error": "Укажите email"}), 400
    code = _generate_verification_code()
    try:
        with get_db() as cur:
            # Auto-create table if it doesn't exist (safe for first run before migration)
            cur.execute("""
                CREATE TABLE IF NOT EXISTS coop_email_verification_codes (
                    id SERIAL PRIMARY KEY,
                    user_id INTEGER DEFAULT NULL,
                    email VARCHAR(255) NOT NULL,
                    code VARCHAR(6) NOT NULL,
                    expires_at TIMESTAMPTZ NOT NULL,
                    used BOOLEAN DEFAULT FALSE,
                    created_at TIMESTAMPTZ DEFAULT NOW()
                )
            """)
            # Invalidate old codes for this email
            cur.execute(
                "UPDATE coop_email_verification_codes SET used = TRUE WHERE email = %s AND used = FALSE",
                (email,)
            )
            cur.execute(
                """INSERT INTO coop_email_verification_codes (email, code, expires_at)
                   VALUES (%s, %s, NOW() + INTERVAL '10 minutes')""",
                (email, code)
            )
        email_verification_code(email, code)
        return jsonify({"success": True, "message": "Код отправлен на email"})
    except Exception as e:
        print(f"⚠️ Email send-code error: {e}")
        return jsonify({"error": "Ошибка отправки кода. Проверьте настройки SMTP."}), 500


@bp.route("/api/email/verify-code", methods=["POST"])
def api_verify_email_code():
    if rate_limited():
        return jsonify({"error": "rate limit"}), 429
    d = request.json or {}
    email = (d.get("email") or "").strip()
    code = (d.get("code") or "").strip()
    if not email or not code:
        return jsonify({"error": "Укажите email и код"}), 400
    try:
        with get_db() as cur:
            cur.execute(
                """SELECT id FROM coop_email_verification_codes
                   WHERE email = %s AND code = %s AND used = FALSE AND expires_at > NOW()
                   ORDER BY created_at DESC LIMIT 1""",
                (email, code)
            )
            row = cur.fetchone()
            if not row:
                return jsonify({"error": "Неверный или просроченный код"}), 400
            cur.execute("UPDATE coop_email_verification_codes SET used = TRUE WHERE id = %s", (row["id"],))
        return jsonify({"verified": True})
    except Exception as e:
        return jsonify({"error": "Ошибка проверки кода"}), 500


# ── Referral System ───────────────────────────
REFERRAL_MILESTONE = 5  # Number of referred users who must PURCHASE before promo is awarded

def _generate_referral_code():
    chars = string.ascii_uppercase + string.digits
    return ''.join(random.choices(chars, k=8))


def _create_referred_user_bonus(cur, new_user_id, referrer_id):
    """Create a welcome bonus promo code for a user who registered via referral link."""
    try:
        cur.execute("SELECT value FROM coop_settings WHERE key = 'referral_referred_bonus' LIMIT 1")
        srow = cur.fetchone()
        bonus_amount = float(srow["value"]) if srow else 100
        if bonus_amount <= 0:
            return
        promo_code = f"WELCOME{new_user_id}"
        cur.execute("SELECT id FROM coop_promo_codes WHERE code = %s LIMIT 1", (promo_code,))
        if cur.fetchone():
            return  # Already exists
        cur.execute(
            """INSERT INTO coop_promo_codes (code, discount_amount, max_activations, is_active, is_vip)
               VALUES (%s, %s, 1, TRUE, FALSE) RETURNING id""",
            (promo_code, bonus_amount)
        )
        promo_row = cur.fetchone()
        if promo_row:
            # Auto-log so only this user can use it
            # (validation also checks user_id in promo_usages, but we don't insert usage yet — 
            #  user needs to actually USE it at checkout)
            pass
        print(f"🎁 Created welcome bonus {promo_code} ({bonus_amount}₽) for user {new_user_id}")
    except Exception as e:
        print(f"⚠️ Failed to create referred user bonus: {e}")


def _check_referral_milestone(cur, user_id):
    """Called after an order is marked done. Check if the user who placed the order
    was referred by someone, and if that referrer now has 5+ referred users who purchased."""
    try:
        cur.execute("SELECT referred_by FROM coop_users WHERE id = %s LIMIT 1", (user_id,))
        row = cur.fetchone()
        if not row or not row.get("referred_by"):
            return
        referrer_id = row["referred_by"]
        # Count referred users who have at least one completed order
        cur.execute("""
            SELECT COUNT(DISTINCT u.id) as cnt
            FROM coop_users u
            WHERE u.referred_by = %s
              AND EXISTS (SELECT 1 FROM coop_orders o WHERE o.user_id = u.id AND o.status = 'done')
        """, (referrer_id,))
        purchased_count = cur.fetchone()["cnt"]
        if purchased_count < REFERRAL_MILESTONE:
            return
        # Check if reward already given for this milestone
        cur.execute("""CREATE TABLE IF NOT EXISTS coop_referral_rewards (
            id SERIAL PRIMARY KEY, referrer_id INTEGER NOT NULL, referred_id INTEGER NOT NULL,
            promo_id INTEGER DEFAULT NULL, reward_amount NUMERIC(12,2) DEFAULT 200,
            is_claimed BOOLEAN DEFAULT FALSE, created_at TIMESTAMPTZ DEFAULT NOW())""")
        cur.execute("SELECT id FROM coop_referral_rewards WHERE referrer_id = %s LIMIT 1", (referrer_id,))
        if cur.fetchone():
            return  # Already rewarded
        # Award promo
        cur.execute("SELECT value FROM coop_settings WHERE key = 'referral_reward_amount' LIMIT 1")
        srow = cur.fetchone()
        reward_amount = float(srow["value"]) if srow else 200
        cur.execute("""CREATE TABLE IF NOT EXISTS coop_promo_codes (
            id SERIAL PRIMARY KEY, code VARCHAR(50) NOT NULL UNIQUE,
            discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
            max_activations INTEGER DEFAULT NULL, current_activations INTEGER DEFAULT 0,
            expires_at TIMESTAMPTZ DEFAULT NULL, is_active BOOLEAN DEFAULT TRUE,
            created_at TIMESTAMPTZ DEFAULT NOW())""")
        promo_code = f"REF{referrer_id}_REWARD"
        # Check if promo already exists
        cur.execute("SELECT id FROM coop_promo_codes WHERE code = %s LIMIT 1", (promo_code,))
        if cur.fetchone():
            return
        cur.execute(
            """INSERT INTO coop_promo_codes (code, discount_amount, max_activations, is_active)
               VALUES (%s, %s, 1, TRUE) RETURNING id""",
            (promo_code, reward_amount)
        )
        promo_row = cur.fetchone()
        promo_id = promo_row["id"] if promo_row else None
        cur.execute(
            """INSERT INTO coop_referral_rewards (referrer_id, referred_id, promo_id, reward_amount)
               VALUES (%s, %s, %s, %s)""",
            (referrer_id, user_id, promo_id, reward_amount)
        )
        # Send email notification to the referrer
        try:
            cur.execute("SELECT full_name, email FROM coop_users WHERE id = %s LIMIT 1", (referrer_id,))
            referrer_user = cur.fetchone()
            if referrer_user and referrer_user.get("email"):
                from ..email_service import email_referral_promo_earned
                email_referral_promo_earned(
                    referrer_user["full_name"], referrer_user["email"],
                    promo_code, reward_amount
                )
        except Exception:
            pass
    except Exception as e:
        print(f"⚠️ Referral milestone check error: {e}")


@bp.route("/api/user/<int:user_id>/referral-code", methods=["POST"])
def api_generate_referral_code(user_id):
    if rate_limited():
        return jsonify({"error": "rate limit"}), 429
    try:
        with get_db() as cur:
            cur.execute("SELECT referral_code FROM coop_users WHERE id = %s LIMIT 1", (user_id,))
            user = cur.fetchone()
            if not user:
                return jsonify({"error": "Пользователь не найден"}), 404
            if user.get("referral_code"):
                return jsonify({"referral_code": user["referral_code"]})
            # Generate unique referral code
            for _ in range(10):
                code = _generate_referral_code()
                cur.execute("SELECT id FROM coop_users WHERE referral_code = %s LIMIT 1", (code,))
                if not cur.fetchone():
                    break
            cur.execute(
                "UPDATE coop_users SET referral_code = %s WHERE id = %s RETURNING referral_code",
                (code, user_id)
            )
            result = cur.fetchone()
        return jsonify({"referral_code": result["referral_code"] if result else code})
    except Exception as e:
        return jsonify({"error": "Ошибка генерации кода"}), 500


@bp.route("/api/user/<int:user_id>/referral-stats")
def api_referral_stats(user_id):
    if rate_limited():
        return jsonify({"error": "rate limit"}), 429
    try:
        with get_db() as cur:
            cur.execute("SELECT referral_code FROM coop_users WHERE id = %s LIMIT 1", (user_id,))
            user = cur.fetchone()
            if not user:
                return jsonify({"error": "Пользователь не найден"}), 404
            # Get list of invited users with purchase status
            cur.execute("""
                SELECT u.id, u.full_name, u.created_at,
                       EXISTS (SELECT 1 FROM coop_orders o WHERE o.user_id = u.id AND o.status = 'done') as has_purchased
                FROM coop_users u
                WHERE u.referred_by = %s
                ORDER BY u.created_at DESC
            """, (user_id,))
            invited_users = _rows_to_list(cur.fetchall())
            referral_count = len(invited_users)
            purchased_count = sum(1 for u in invited_users if u.get("has_purchased"))
            # Get rewards
            rewards = []
            try:
                cur.execute(
                    """SELECT rr.*, pc.code as promo_code, pc.discount_amount
                       FROM coop_referral_rewards rr
                       LEFT JOIN coop_promo_codes pc ON pc.id = rr.promo_id
                       WHERE rr.referrer_id = %s ORDER BY rr.created_at DESC""",
                    (user_id,)
                )
                rewards = _rows_to_list(cur.fetchall())
            except Exception:
                pass
        return jsonify({
            "referral_code": user.get("referral_code"),
            "referral_count": referral_count,
            "purchased_count": purchased_count,
            "milestone": REFERRAL_MILESTONE,
            "invited_users": invited_users or [],
            "rewards": rewards or [],
        })
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ══════════════════════════════════════════════════
# QUICK ORDER (guest access via special code)
# ══════════════════════════════════════════════════

def _ensure_quick_order_tables(cur):
    """Create quick order tables if they don't exist yet."""
    cur.execute("""
        CREATE TABLE IF NOT EXISTS coop_quick_order_codes (
            id SERIAL PRIMARY KEY,
            code VARCHAR(50) UNIQUE NOT NULL,
            label VARCHAR(255) DEFAULT '',
            is_active BOOLEAN DEFAULT TRUE,
            max_uses INTEGER DEFAULT NULL,
            current_uses INTEGER DEFAULT 0,
            expires_at TIMESTAMPTZ DEFAULT NULL,
            created_at TIMESTAMPTZ DEFAULT NOW()
        )
    """)
    cur.execute("""
        CREATE TABLE IF NOT EXISTS coop_quick_orders (
            id SERIAL PRIMARY KEY,
            quick_code VARCHAR(50) NOT NULL,
            guest_name VARCHAR(255) NOT NULL,
            contact_type VARCHAR(20) NOT NULL,
            contact_value VARCHAR(255) NOT NULL,
            items JSONB NOT NULL DEFAULT '[]',
            total NUMERIC(12,2) NOT NULL DEFAULT 0,
            status VARCHAR(30) DEFAULT 'new',
            created_at TIMESTAMPTZ DEFAULT NOW()
        )
    """)


@bp.route("/api/quick-order/validate", methods=["POST"])
def api_quick_order_validate():
    """Validate a quick order code. Returns success if valid."""
    if rate_limited_auth():
        return jsonify({"error": "Слишком много попыток. Подождите минуту."}), 429
    d = request.json or {}
    code = (d.get("code") or "").strip().upper()
    if not code:
        return jsonify({"error": "Введите код быстрого заказа"}), 400
    try:
        with get_db() as cur:
            _ensure_quick_order_tables(cur)
            # Check global toggle
            cur.execute("SELECT value FROM coop_settings WHERE key = 'quick_orders_enabled' LIMIT 1")
            s = cur.fetchone()
            if s and s["value"] == "false":
                return jsonify({"error": "Быстрые заказы временно отключены"}), 403
            cur.execute(
                "SELECT * FROM coop_quick_order_codes WHERE code = %s AND is_active = TRUE LIMIT 1",
                (code,)
            )
            row = cur.fetchone()
            if not row:
                return jsonify({"error": "Неверный или неактивный код"}), 404
            # Check expiry
            if row.get("expires_at"):
                cur.execute("SELECT NOW() > %s AS expired", (row["expires_at"],))
                if cur.fetchone().get("expired"):
                    return jsonify({"error": "Срок действия кода истёк"}), 410
            # Check max uses
            max_uses = row.get("max_uses")
            cur_uses = row.get("current_uses", 0)
            if max_uses is not None and cur_uses >= max_uses:
                return jsonify({"error": "Код исчерпал лимит использований"}), 410
        return jsonify({"valid": True, "code": code})
    except Exception as e:
        return jsonify({"error": "Ошибка проверки кода"}), 500


@bp.route("/api/quick-order/submit", methods=["POST"])
def api_quick_order_submit():
    """Submit a quick order from a guest user."""
    if rate_limited():
        return jsonify({"error": "rate limit"}), 429
    d = request.json or {}
    code = (d.get("code") or "").strip().upper()
    guest_name = sanitize_string(d.get("guest_name") or "", 255)
    contact_type = (d.get("contact_type") or "").strip()
    contact_value = sanitize_string(d.get("contact_value") or "", 255)
    items_raw = d.get("items")
    total = d.get("total", 0)

    if not code:
        return jsonify({"error": "Код быстрого заказа обязателен"}), 400
    if not guest_name:
        return jsonify({"error": "Укажите ваше имя"}), 400
    if contact_type not in ("phone", "telegram"):
        return jsonify({"error": "Укажите способ связи (телефон или Telegram)"}), 400
    if not contact_value:
        return jsonify({"error": "Укажите контактные данные"}), 400
    if not items_raw:
        return jsonify({"error": "Корзина пуста"}), 400

    items_list = items_raw if isinstance(items_raw, list) else json.loads(items_raw)
    if not items_list:
        return jsonify({"error": "Корзина пуста"}), 400

    try:
        with get_db() as cur:
            _ensure_quick_order_tables(cur)
            # Check global toggle
            cur.execute("SELECT value FROM coop_settings WHERE key = 'quick_orders_enabled' LIMIT 1")
            s = cur.fetchone()
            if s and s["value"] == "false":
                return jsonify({"error": "Быстрые заказы временно отключены"}), 403
            # Validate code again
            cur.execute(
                "SELECT * FROM coop_quick_order_codes WHERE code = %s AND is_active = TRUE LIMIT 1",
                (code,)
            )
            qcode = cur.fetchone()
            if not qcode:
                return jsonify({"error": "Неверный или неактивный код"}), 404
            if qcode.get("expires_at"):
                cur.execute("SELECT NOW() > %s AS expired", (qcode["expires_at"],))
                if cur.fetchone().get("expired"):
                    return jsonify({"error": "Срок действия кода истёк"}), 410
            max_uses = qcode.get("max_uses")
            cur_uses = qcode.get("current_uses", 0)
            if max_uses is not None and cur_uses >= max_uses:
                return jsonify({"error": "Код исчерпал лимит использований"}), 410

            # Recalculate total server-side from actual DB prices to prevent client-side manipulation
            server_total = 0
            for it in items_list:
                pid = it.get("id")
                qty = it.get("qty", 1)
                if pid:
                    cur.execute("SELECT price FROM coop_products WHERE id = %s LIMIT 1", (pid,))
                    prod = cur.fetchone()
                    if prod:
                        it["price"] = float(prod["price"])
                        server_total += float(prod["price"]) * int(qty)
            items_json = json.dumps(items_list, ensure_ascii=False)
            cur.execute(
                """INSERT INTO coop_quick_orders (quick_code, guest_name, contact_type, contact_value, items, total, status)
                   VALUES (%s, %s, %s, %s, %s, %s, 'new') RETURNING *""",
                (code, guest_name, contact_type, contact_value, items_json, server_total)
            )
            created = _row_to_dict(cur.fetchone())
            # Increment usage counter
            cur.execute(
                "UPDATE coop_quick_order_codes SET current_uses = current_uses + 1 WHERE id = %s",
                (qcode["id"],)
            )
            # Notify admin via email
            try:
                contact_display = f"Телефон: {contact_value}" if contact_type == "phone" else f"Telegram: @{contact_value}"
                email_admin_new_order(
                    created["id"], f"[Быстрый заказ] {guest_name}", contact_display,
                    float(total), items_json
                )
            except Exception:
                pass
        return jsonify(created)
    except Exception as e:
        return jsonify({"error": "Ошибка создания заказа"}), 500

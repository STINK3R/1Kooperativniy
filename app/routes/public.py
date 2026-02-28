"""
Public API routes — no admin auth required.
Covers: /api/data, /api/register, /api/login, /api/user, /api/orders,
        /api/reviews, /api/turnover, /api/settings, /api/forums,
        /api/members, /api/forgot-password, /api/product-order-counts,
        /api/subscriptions
"""

import json
import secrets

from flask import Blueprint, request, jsonify

from ..db import get_db, _row_to_dict, _rows_to_list
from ..utils import rate_limited, hash_password, _find_forum_by_normalized_address, _ensure_local_forum, normalize_address_key
from ..email_service import email_welcome, email_order_confirmation, email_admin_new_order, email_forgot_password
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
        return jsonify({"error": f"Ошибка регистрации: {e}"}), 500


@bp.route("/api/login", methods=["POST"])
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


@bp.route("/api/user/<int:user_id>")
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
            sets = ', '.join(f"{k} = %s" for k in updates)
            vals = list(updates.values()) + [user_id]
            cur.execute(f"UPDATE coop_users SET {sets} WHERE id = %s RETURNING *", vals)
            user = _row_to_dict(cur.fetchone())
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
        # Build reset link using request host
        host = request.headers.get('X-Forwarded-Host') or request.headers.get('Host') or 'localhost'
        scheme = request.headers.get('X-Forwarded-Proto') or request.scheme or 'http'
        reset_url = f"{scheme}://{host}/?reset_token={token}"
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
    total_with_fee = float(d["total"]) + DEVELOPMENT_FEE
    items_raw = d["items"]
    if isinstance(items_raw, str):
        items_list = json.loads(items_raw)
    else:
        items_list = items_raw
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
        return jsonify([]), 500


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
        return jsonify({"error": str(e)}), 500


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
        return jsonify({"error": str(e)}), 500


# ── Reviews ────────────────────────────────────
@bp.route("/api/reviews")
def api_get_reviews():
    try:
        with get_db() as cur:
            cur.execute("SELECT * FROM coop_reviews ORDER BY created_at DESC LIMIT 50")
            reviews = _rows_to_list(cur.fetchall())
        return jsonify(reviews or [])
    except:
        return jsonify([])


@bp.route("/api/reviews", methods=["POST"])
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


# ── Misc ───────────────────────────────────────
@bp.route("/api/turnover")
def api_turnover():
    try:
        with get_db() as cur:
            cur.execute("SELECT COALESCE(SUM(total), 0) AS turnover FROM coop_orders WHERE status != 'cancelled'")
            row = cur.fetchone()
        return jsonify({"turnover": float(row["turnover"]) if row else 0})
    except:
        return jsonify({"turnover": 0})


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
        return jsonify({})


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
        return jsonify([])


@bp.route("/api/subcategories")
def api_get_subcategories():
    try:
        with get_db() as cur:
            cur.execute("SELECT * FROM coop_subcategories ORDER BY name ASC")
            subs = _rows_to_list(cur.fetchall())
        return jsonify(subs or [])
    except:
        return jsonify([])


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
        return jsonify({})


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
        return jsonify([])


@bp.route("/api/forums/<int:fid>/posts")
def api_forum_posts(fid):
    try:
        with get_db() as cur:
            cur.execute("SELECT * FROM coop_forum_posts WHERE forum_id = %s ORDER BY created_at DESC LIMIT 100", (fid,))
            posts = _rows_to_list(cur.fetchall())
        return jsonify(posts or [])
    except:
        return jsonify([])


@bp.route("/api/forums/posts", methods=["POST"])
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
        return jsonify({"error": str(e)}), 500

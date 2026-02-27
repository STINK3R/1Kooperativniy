"""
Admin API routes — all /api/admin/* endpoints.
Login endpoint is public; everything else requires token auth.
"""

import os
import json
import time

from flask import Blueprint, request, jsonify

from ..db import get_db, _row_to_dict, _rows_to_list
from ..utils import rate_limited, hash_password
from ..auth import _create_admin_token, _verify_admin_token
from ..email_service import email_order_status_change, email_user_approved, email_user_blocked
from ..config import UPLOAD_DIR

bp = Blueprint('admin', __name__)

# Auth guard is app-level in app/__init__.py — protects all /api/admin/* across all blueprints


def _activate_order_subscriptions(cur, order_id, user_id):
    """When an order is marked 'done', check if it contains subscription items and activate them.
    Subscriptions are activated automatically in coop_user_subscriptions table."""
    try:
        cur.execute("SELECT items FROM coop_orders WHERE id = %s", (order_id,))
        row = cur.fetchone()
        if not row:
            return
        items = row.get("items") or []
        if isinstance(items, str):
            import json as _json
            items = _json.loads(items)
        # Check if any order item references a subscription (by subscription_id field)
        for it in items:
            sub_id = it.get("subscription_id")
            if not sub_id:
                continue
            cur.execute("SELECT id, duration_days FROM coop_subscriptions WHERE id = %s LIMIT 1", (sub_id,))
            sub = cur.fetchone()
            if sub:
                days = sub.get("duration_days") or 30
                # Activate subscription immediately in coop_user_subscriptions
                cur.execute(
                    """INSERT INTO coop_user_subscriptions (user_id, subscription_id, expires_at, is_active)
                       VALUES (%s, %s, NOW() + INTERVAL '%s days', TRUE)""",
                    (user_id, sub_id, days)
                )
    except Exception:
        pass  # Don't crash order completion if subscription activation fails


# ── Login ──────────────────────────────────────
@bp.route("/api/admin/login", methods=["POST"])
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
            pw_hash = hash_password(password)
            cur.execute("SELECT * FROM coop_admins WHERE username = %s AND password = %s LIMIT 1", (username, pw_hash))
            admin = cur.fetchone()
            if not admin:
                cur.execute("SELECT * FROM coop_admins WHERE username = %s AND password = %s LIMIT 1", (username, password))
                admin = cur.fetchone()
                if admin:
                    cur.execute("UPDATE coop_admins SET password = %s WHERE id = %s", (pw_hash, admin['id']))
            if admin:
                info = _row_to_dict(admin)
                info.pop("password", None)
                token = _create_admin_token(info)
                return jsonify({"admin": info, "token": token})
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


# ── Bulk data ──────────────────────────────────
@bp.route("/api/admin/data")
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


# ── Settings ───────────────────────────────────
@bp.route("/api/admin/settings", methods=["PATCH"])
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


# ── CRUD: categories ───────────────────────────
@bp.route("/api/admin/categories", methods=["POST"])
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


@bp.route("/api/admin/categories/<int:cid>", methods=["PATCH"])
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


@bp.route("/api/admin/categories/<int:cid>", methods=["DELETE"])
def api_delete_category(cid):
    try:
        with get_db() as cur:
            cur.execute("DELETE FROM coop_categories WHERE id = %s", (cid,))
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ── CRUD: subcategories ────────────────────────
@bp.route("/api/admin/subcategories", methods=["POST"])
def api_add_subcategory():
    d = request.json or {}
    try:
        with get_db() as cur:
            cur.execute("INSERT INTO coop_subcategories (name, category_id) VALUES (%s, %s) RETURNING *",
                        (d.get("name"), d.get("category_id")))
            result = _row_to_dict(cur.fetchone())
        return jsonify(result)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@bp.route("/api/admin/subcategories/<int:sid>", methods=["PATCH"])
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


@bp.route("/api/admin/subcategories/<int:sid>", methods=["DELETE"])
def api_delete_subcategory(sid):
    try:
        with get_db() as cur:
            cur.execute("DELETE FROM coop_subcategories WHERE id = %s", (sid,))
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ── CRUD: products ─────────────────────────────
@bp.route("/api/admin/products", methods=["POST"])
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


@bp.route("/api/admin/products/<int:pid>", methods=["PATCH"])
def api_update_product(pid):
    d = request.json or {}
    try:
        with get_db() as cur:
            if 'is_available' in d and not d['is_available']:
                cur.execute("SELECT product_type, box_size, counter_reset_at FROM coop_products WHERE id = %s", (pid,))
                row = cur.fetchone()
                if row and row.get('product_type') == 'box' and row.get('box_size'):
                    box_size = row['box_size']
                    reset_at = row.get('counter_reset_at')
                    cur.execute("SELECT items, created_at FROM coop_orders WHERE status IN ('new', 'collecting')")
                    orders = cur.fetchall()
                    current_count = 0
                    for o in (orders or []):
                        try:
                            items_data = o.get("items", [])
                            if isinstance(items_data, str):
                                items_data = json.loads(items_data)
                            order_time = o.get("created_at")
                            for it in items_data:
                                if it.get("id") == pid:
                                    if reset_at and order_time and order_time < reset_at:
                                        continue
                                    current_count += it.get("qty", 1)
                        except:
                            pass
                    current_in_box = current_count % box_size
                    threshold = box_size * 0.8
                    if current_in_box > 0 and current_in_box < threshold:
                        _cancel_box_orders(cur, pid, reset_at)
                        print(f"📦 Box product #{pid}: {current_in_box}/{box_size} (<80%) — cancelled unfilled orders")
                    elif current_in_box >= threshold:
                        print(f"📦 Box product #{pid}: {current_in_box}/{box_size} (>=80%) — auto-completed")
                    d['counter_reset_at'] = time.strftime('%Y-%m-%dT%H:%M:%S')
            _PRODUCT_COLS = {'name','price','description','category_id','subcategory_id','supplier_id',
                            'badge','image_url','is_available','product_type','box_size',
                            'counter_reset_at','requires_subscription','is_adult'}
            safe = {k: v for k, v in d.items() if k in _PRODUCT_COLS}
            if not safe:
                cur.execute("SELECT * FROM coop_products WHERE id = %s", (pid,))
                result = _row_to_dict(cur.fetchone())
                return jsonify(result)
            sets = ', '.join(f"{k} = %s" for k in safe)
            vals = list(safe.values()) + [pid]
            cur.execute(f"UPDATE coop_products SET {sets} WHERE id = %s RETURNING *", vals)
            result = _row_to_dict(cur.fetchone())
        return jsonify(result)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


def _cancel_box_orders(cur, product_id: int, reset_at):
    """Cancel orders that contain an unfilled box product (< 80% threshold)."""
    cur.execute("SELECT id, items, user_id, total FROM coop_orders WHERE status IN ('new', 'collecting')")
    orders = cur.fetchall()
    for o in (orders or []):
        try:
            items_data = o.get("items", [])
            if isinstance(items_data, str):
                items_data = json.loads(items_data)
            order_time = o.get("created_at")
            has_product = False
            for it in items_data:
                if it.get("id") == product_id:
                    if reset_at and order_time and order_time < reset_at:
                        continue
                    has_product = True
                    break
            if has_product:
                cur.execute("UPDATE coop_orders SET status = 'cancelled' WHERE id = %s", (o['id'],))
                uid = o.get('user_id')
                if uid:
                    cur.execute("SELECT full_name, email FROM coop_users WHERE id = %s LIMIT 1", (uid,))
                    u = cur.fetchone()
                    if u and u.get("email"):
                        email_order_status_change(
                            u["full_name"], u["email"], o['id'],
                            float(o.get("total", 0)), "cancelled"
                        )
                print(f"  ❌ Cancelled order #{o['id']} (box not filled)")
        except Exception as e:
            print(f"  ⚠️ Error processing order #{o.get('id')}: {e}")


@bp.route("/api/admin/products/<int:pid>", methods=["DELETE"])
def api_delete_product(pid):
    try:
        with get_db() as cur:
            cur.execute("SELECT image_url FROM coop_products WHERE id = %s", (pid,))
            prod = cur.fetchone()
            urls_to_delete = []
            if prod and prod.get("image_url"):
                urls_to_delete.append(prod["image_url"])
            cur.execute("SELECT url FROM coop_product_images WHERE product_id = %s", (pid,))
            for row in (cur.fetchall() or []):
                if row.get("url"):
                    urls_to_delete.append(row["url"])
            cur.execute("DELETE FROM coop_products WHERE id = %s", (pid,))
        for url in urls_to_delete:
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


# ── CRUD: product images ──────────────────────
@bp.route("/api/admin/products/<int:pid>/images")
def api_get_product_images(pid):
    try:
        with get_db() as cur:
            cur.execute("SELECT * FROM coop_product_images WHERE product_id = %s ORDER BY sort_order ASC, id ASC", (pid,))
            return jsonify(_rows_to_list(cur.fetchall()))
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@bp.route("/api/admin/products/<int:pid>/images", methods=["POST"])
def api_add_product_image(pid):
    try:
        d = request.json or {}
        url = d.get("url", "")
        is_main = d.get("is_main", False)
        if not url:
            return jsonify({"error": "URL required"}), 400
        with get_db() as cur:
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
            if is_main:
                cur.execute("UPDATE coop_products SET image_url = %s WHERE id = %s", (url, pid))
        return jsonify(img)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@bp.route("/api/admin/product-images/<int:img_id>/set-main", methods=["POST"])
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


@bp.route("/api/admin/product-images/<int:img_id>", methods=["DELETE"])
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
            if was_main:
                cur.execute("SELECT * FROM coop_product_images WHERE product_id = %s ORDER BY sort_order ASC, id ASC LIMIT 1", (pid,))
                nxt = cur.fetchone()
                if nxt:
                    cur.execute("UPDATE coop_product_images SET is_main = TRUE WHERE id = %s", (nxt["id"],))
                    cur.execute("UPDATE coop_products SET image_url = %s WHERE id = %s", (nxt["url"], pid))
                else:
                    cur.execute("UPDATE coop_products SET image_url = NULL WHERE id = %s", (pid,))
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


# ── CRUD: orders ───────────────────────────────
@bp.route("/api/admin/orders")
def api_get_orders():
    try:
        with get_db() as cur:
            cur.execute("SELECT * FROM coop_orders ORDER BY created_at DESC")
            orders = _rows_to_list(cur.fetchall())
        return jsonify(orders)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@bp.route("/api/admin/orders/<int:oid>", methods=["PATCH"])
def api_update_order(oid):
    d = request.json or {}
    new_status = d.get("status")
    payment_template_id = d.pop("payment_template_id", None)
    try:
        with get_db() as cur:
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
            if new_status and old_status and new_status != old_status and result:
                uid = result.get("user_id")
                # Load payment template for "ready" orders (requisites sent at ready stage)
                payment_info = None
                if new_status == "ready" and payment_template_id:
                    cur.execute("SELECT * FROM coop_payment_templates WHERE id = %s LIMIT 1", (payment_template_id,))
                    tpl_row = cur.fetchone()
                    if tpl_row:
                        payment_info = _row_to_dict(tpl_row)
                elif new_status == "ready":
                    # Use default template if none specified
                    cur.execute("SELECT * FROM coop_payment_templates WHERE is_default = TRUE LIMIT 1")
                    tpl_row = cur.fetchone()
                    if tpl_row:
                        payment_info = _row_to_dict(tpl_row)
                if uid:
                    cur.execute("SELECT full_name, email FROM coop_users WHERE id = %s LIMIT 1", (uid,))
                    u = cur.fetchone()
                    if u and u.get("email"):
                        email_order_status_change(
                            u["full_name"], u["email"], oid,
                            float(result.get("total", 0)), new_status,
                            payment_info=payment_info
                        )
                # Activate subscriptions when order is done
                if new_status == "done" and uid:
                    _activate_order_subscriptions(cur, oid, uid)
        return jsonify(result)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@bp.route("/api/admin/orders/<int:oid>", methods=["DELETE"])
def api_delete_order(oid):
    try:
        with get_db() as cur:
            cur.execute("DELETE FROM coop_orders WHERE id = %s", (oid,))
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ── CRUD: suppliers ────────────────────────────
@bp.route("/api/admin/suppliers", methods=["POST"])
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


@bp.route("/api/admin/suppliers/<int:sid>", methods=["PATCH"])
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


@bp.route("/api/admin/suppliers/<int:sid>", methods=["DELETE"])
def api_delete_supplier(sid):
    try:
        with get_db() as cur:
            cur.execute("DELETE FROM coop_suppliers WHERE id = %s", (sid,))
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ── CRUD: music ────────────────────────────────
@bp.route("/api/admin/music", methods=["POST"])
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


@bp.route("/api/admin/music/<int:mid>", methods=["DELETE"])
def api_delete_music(mid):
    try:
        with get_db() as cur:
            cur.execute("DELETE FROM coop_music WHERE id = %s", (mid,))
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ── CRUD: admins ───────────────────────────────
@bp.route("/api/admin/admins", methods=["POST"])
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


@bp.route("/api/admin/admins/<int:aid>", methods=["DELETE"])
def api_delete_admin(aid):
    try:
        with get_db() as cur:
            cur.execute("DELETE FROM coop_admins WHERE id = %s", (aid,))
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ── CRUD: users ────────────────────────────────
@bp.route("/api/admin/users")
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


@bp.route("/api/admin/users/<int:uid>", methods=["DELETE"])
def api_delete_user(uid):
    try:
        with get_db() as cur:
            cur.execute("DELETE FROM coop_users WHERE id = %s", (uid,))
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@bp.route("/api/admin/users/<int:uid>/approve", methods=["PATCH"])
def api_approve_user(uid):
    try:
        with get_db() as cur:
            cur.execute("UPDATE coop_users SET is_approved = TRUE, is_blocked = FALSE WHERE id = %s", (uid,))
            cur.execute("SELECT full_name, email FROM coop_users WHERE id = %s LIMIT 1", (uid,))
            u = cur.fetchone()
        if u and u.get("email"):
            email_user_approved(u["full_name"], u["email"])
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@bp.route("/api/admin/users/<int:uid>/block", methods=["PATCH"])
def api_block_user(uid):
    try:
        with get_db() as cur:
            cur.execute("UPDATE coop_users SET is_blocked = TRUE, is_approved = FALSE WHERE id = %s", (uid,))
            cur.execute("SELECT full_name, email FROM coop_users WHERE id = %s LIMIT 1", (uid,))
            u = cur.fetchone()
        if u and u.get("email"):
            email_user_blocked(u["full_name"], u["email"])
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@bp.route("/api/admin/users/<int:uid>/unblock", methods=["PATCH"])
def api_unblock_user(uid):
    try:
        with get_db() as cur:
            cur.execute("UPDATE coop_users SET is_blocked = FALSE WHERE id = %s", (uid,))
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@bp.route("/api/admin/users/pending-count")
def api_pending_count():
    try:
        with get_db() as cur:
            cur.execute("SELECT COUNT(*) AS cnt FROM coop_users WHERE is_approved = FALSE AND (is_blocked IS NULL OR is_blocked = FALSE)")
            row = cur.fetchone()
        return jsonify({"count": row["cnt"] if row else 0})
    except:
        return jsonify({"count": 0})


# ── Reviews ────────────────────────────────────
@bp.route("/api/admin/reviews/<int:rid>", methods=["DELETE"])
def api_delete_review(rid):
    try:
        with get_db() as cur:
            cur.execute("DELETE FROM coop_reviews WHERE id = %s", (rid,))
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ── Subscriptions ──────────────────────────────
@bp.route("/api/admin/subscriptions")
def api_admin_subscriptions():
    try:
        with get_db() as cur:
            cur.execute("SELECT * FROM coop_subscriptions ORDER BY id ASC")
            subs = _rows_to_list(cur.fetchall())
        return jsonify(subs or [])
    except:
        return jsonify([])


@bp.route("/api/admin/subscriptions", methods=["POST"])
def api_admin_add_subscription():
    d = request.json or {}
    try:
        with get_db() as cur:
            cur.execute(
                """INSERT INTO coop_subscriptions (category_id, name, price, duration_days, description)
                   VALUES (%s, %s, %s, %s, %s) RETURNING *""",
                (d.get("category_id"), d.get("name", ""), d.get("price", 0),
                 d.get("duration_days", 30), d.get("description", ""))
            )
            result = _row_to_dict(cur.fetchone())
        return jsonify(result)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@bp.route("/api/admin/subscriptions/<int:sid>", methods=["PATCH"])
def api_admin_update_subscription(sid):
    d = request.json or {}
    try:
        with get_db() as cur:
            sets = ', '.join(f"{k} = %s" for k in d)
            vals = list(d.values()) + [sid]
            cur.execute(f"UPDATE coop_subscriptions SET {sets} WHERE id = %s RETURNING *", vals)
            result = _row_to_dict(cur.fetchone())
        return jsonify(result)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@bp.route("/api/admin/subscriptions/<int:sid>", methods=["DELETE"])
def api_admin_delete_subscription(sid):
    try:
        with get_db() as cur:
            cur.execute("DELETE FROM coop_subscriptions WHERE id = %s", (sid,))
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@bp.route("/api/admin/subscription-orders")
def api_admin_subscription_orders():
    try:
        with get_db() as cur:
            cur.execute(
                """SELECT o.*, u.full_name as user_name
                   FROM coop_orders o
                   LEFT JOIN coop_users u ON u.id = o.user_id
                   WHERE o.items::text LIKE '%%subscription%%'
                   ORDER BY o.created_at DESC"""
            )
            orders = _rows_to_list(cur.fetchall())
        return jsonify(orders or [])
    except:
        return jsonify([])


@bp.route("/api/admin/subscription-approvals")
def api_admin_subscription_approvals():
    """List pending subscription approvals — orders with subscriptions that are done."""
    try:
        with get_db() as cur:
            cur.execute(
                """SELECT ps.id, ps.user_id, ps.product_id, ps.order_id, ps.expires_at,
                          ps.is_active, ps.purchased_at,
                          u.full_name as user_name, u.phone as user_phone, u.email as user_email,
                          s.name as subscription_name, s.duration_days,
                          o.total as order_total, o.status as order_status
                   FROM coop_product_subscriptions ps
                   LEFT JOIN coop_users u ON u.id = ps.user_id
                   LEFT JOIN coop_subscriptions s ON s.id = ps.product_id
                   LEFT JOIN coop_orders o ON o.id = ps.order_id
                   ORDER BY ps.is_active ASC, ps.purchased_at DESC"""
            )
            rows = _rows_to_list(cur.fetchall())
        return jsonify(rows or [])
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@bp.route("/api/admin/subscription-approvals/<int:sid>/approve", methods=["PATCH"])
def api_admin_approve_subscription(sid):
    """Approve a pending subscription — set is_active = TRUE and reset expires_at from now."""
    try:
        with get_db() as cur:
            cur.execute("SELECT * FROM coop_product_subscriptions WHERE id = %s LIMIT 1", (sid,))
            row = cur.fetchone()
            if not row:
                return jsonify({"error": "Подписка не найдена"}), 404
            # Get duration from the subscription plan
            sub_id = row.get("product_id")
            days = 30
            if sub_id:
                cur.execute("SELECT duration_days FROM coop_subscriptions WHERE id = %s LIMIT 1", (sub_id,))
                sub = cur.fetchone()
                if sub:
                    days = sub.get("duration_days") or 30
            cur.execute(
                """UPDATE coop_product_subscriptions
                   SET is_active = TRUE, expires_at = NOW() + INTERVAL '%s days'
                   WHERE id = %s RETURNING *""",
                (days, sid)
            )
            result = _row_to_dict(cur.fetchone())
        return jsonify(result)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@bp.route("/api/admin/subscription-approvals/<int:sid>/reject", methods=["DELETE"])
def api_admin_reject_subscription(sid):
    """Reject/delete a pending subscription."""
    try:
        with get_db() as cur:
            cur.execute("DELETE FROM coop_product_subscriptions WHERE id = %s", (sid,))
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ── File upload ────────────────────────────────
@bp.route("/api/admin/upload", methods=["POST"])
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
    if old_url and old_url.startswith("/uploads/"):
        old_path = os.path.join(UPLOAD_DIR, old_url.replace("/uploads/", ""))
        if os.path.exists(old_path):
            try:
                os.remove(old_path)
            except:
                pass
    return jsonify({"url": public_url})


# ── Forum moderation ──────────────────────────
_REQUIRED_FORUMS = [
    ("general", "Общий форум", "Общий форум для всех участников кооператива"),
    ("social", "Социальный форум", "Обсуждения, новости, свободные темы"),
    ("vip_general", "VIP Общий", "Общий форум для VIP участников"),
    ("vip_social", "VIP Социальный", "VIP обсуждения и новости"),
    ("vip_local", "VIP Локальный", "VIP локальные темы и предложения"),
]

@bp.route("/api/admin/forums")
def api_admin_forums():
    try:
        with get_db() as cur:
            # Auto-create required forums if missing
            for key, name, desc in _REQUIRED_FORUMS:
                cur.execute("SELECT id FROM coop_forums WHERE address_key = %s LIMIT 1", (key,))
                if not cur.fetchone():
                    cur.execute(
                        "INSERT INTO coop_forums (name, address_key, description) VALUES (%s, %s, %s)",
                        (name, key, desc)
                    )
            cur.execute("SELECT * FROM coop_forums ORDER BY id ASC")
            forums = _rows_to_list(cur.fetchall())
            for f in forums:
                cur.execute("SELECT COUNT(*) as cnt FROM coop_forum_posts WHERE forum_id = %s", (f['id'],))
                r = cur.fetchone()
                f['post_count'] = r['cnt'] if r else 0
        return jsonify(forums or [])
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@bp.route("/api/admin/forums/<int:fid>/posts")
def api_admin_forum_posts(fid):
    try:
        with get_db() as cur:
            cur.execute("SELECT * FROM coop_forum_posts WHERE forum_id = %s ORDER BY created_at DESC LIMIT 200", (fid,))
            posts = _rows_to_list(cur.fetchall())
        return jsonify(posts or [])
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@bp.route("/api/admin/forums/posts/<int:pid>", methods=["DELETE"])
def api_admin_delete_forum_post(pid):
    try:
        with get_db() as cur:
            cur.execute("DELETE FROM coop_forum_posts WHERE id = %s", (pid,))
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@bp.route("/api/admin/forums/<int:fid>", methods=["DELETE"])
def api_admin_delete_forum(fid):
    try:
        with get_db() as cur:
            cur.execute("DELETE FROM coop_forums WHERE id = %s", (fid,))
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ── Payment Templates ─────────────────────────
@bp.route("/api/admin/payment-templates")
def api_admin_payment_templates():
    try:
        with get_db() as cur:
            cur.execute("SELECT * FROM coop_payment_templates ORDER BY is_default DESC, id ASC")
            return jsonify(_rows_to_list(cur.fetchall()) or [])
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@bp.route("/api/admin/payment-templates", methods=["POST"])
def api_admin_create_payment_template():
    d = request.json or {}
    name = (d.get("name") or "").strip()
    if not name:
        return jsonify({"error": "Укажите название шаблона"}), 400
    try:
        with get_db() as cur:
            cur.execute(
                """INSERT INTO coop_payment_templates
                   (name, bank_name, recipient_name, card_number, phone_number, account_number, bik, inn, extra_info, is_default)
                   VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *""",
                (name, d.get("bank_name",""), d.get("recipient_name",""), d.get("card_number",""),
                 d.get("phone_number",""), d.get("account_number",""), d.get("bik",""), d.get("inn",""),
                 d.get("extra_info",""), d.get("is_default", False))
            )
            tpl = _row_to_dict(cur.fetchone())
            if tpl.get("is_default"):
                cur.execute("UPDATE coop_payment_templates SET is_default = FALSE WHERE id != %s", (tpl["id"],))
        return jsonify(tpl)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@bp.route("/api/admin/payment-templates/<int:tid>", methods=["PATCH"])
def api_admin_update_payment_template(tid):
    d = request.json or {}
    try:
        with get_db() as cur:
            allowed = ["name","bank_name","recipient_name","card_number","phone_number","account_number","bik","inn","extra_info","is_default"]
            updates = {k: v for k, v in d.items() if k in allowed}
            if not updates:
                return jsonify({"error": "nothing to update"}), 400
            sets = ', '.join(f"{k} = %s" for k in updates)
            vals = list(updates.values()) + [tid]
            cur.execute(f"UPDATE coop_payment_templates SET {sets} WHERE id = %s RETURNING *", vals)
            tpl = _row_to_dict(cur.fetchone())
            if tpl and tpl.get("is_default"):
                cur.execute("UPDATE coop_payment_templates SET is_default = FALSE WHERE id != %s", (tpl["id"],))
        return jsonify(tpl)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@bp.route("/api/admin/payment-templates/<int:tid>", methods=["DELETE"])
def api_admin_delete_payment_template(tid):
    try:
        with get_db() as cur:
            cur.execute("DELETE FROM coop_payment_templates WHERE id = %s", (tid,))
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500

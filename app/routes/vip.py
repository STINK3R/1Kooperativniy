"""
VIP API routes — public VIP endpoints + admin VIP management.
"""

import json

from flask import Blueprint, request, jsonify

from ..db import get_db, _row_to_dict, _rows_to_list
from ..utils import rate_limited, safe_update, safe_insert
from ..email_service import email_vip_order_confirmation, email_vip_order_status_change, email_admin_new_vip_order

bp = Blueprint('vip', __name__)


# ── Public VIP ─────────────────────────────────
@bp.route("/api/vip/products")
def api_vip_products():
    try:
        with get_db() as cur:
            cur.execute("SELECT * FROM coop_vip_products ORDER BY created_at ASC")
            prods = _rows_to_list(cur.fetchall())
        return jsonify(prods or [])
    except:
        return jsonify([])


@bp.route("/api/vip/orders", methods=["POST"])
def api_create_vip_order():
    if rate_limited():
        return jsonify({"error": "rate limit"}), 429
    d = request.json or {}
    required = ["full_name", "phone", "address", "items", "total"]
    for f in required:
        if not d.get(f):
            return jsonify({"error": f"Поле {f} обязательно"}), 400
    items_raw = d["items"]
    if isinstance(items_raw, str):
        items_list = json.loads(items_raw)
    else:
        items_list = items_raw
    items_json = json.dumps(items_list, ensure_ascii=False)
    try:
        with get_db() as cur:
            cur.execute(
                """INSERT INTO coop_vip_orders (full_name, phone, address, comment, items, total, status, user_id)
                   VALUES (%s, %s, %s, %s, %s, %s, 'new', %s) RETURNING *""",
                (d["full_name"], d["phone"], d["address"], d.get("comment", ""),
                 items_json, float(d["total"]), d.get("user_id"))
            )
            created = _row_to_dict(cur.fetchone())
            # Send VIP order confirmation email to user
            user_id = d.get("user_id")
            if user_id:
                cur.execute("SELECT email FROM coop_users WHERE id = %s", (user_id,))
                u = cur.fetchone()
                if u and u.get("email"):
                    try:
                        email_vip_order_confirmation(d["full_name"], u["email"], created["id"], float(d["total"]), items_list)
                    except:
                        pass
            # Send VIP order notification email to admin
            try:
                email_admin_new_vip_order(
                    created["id"], d["full_name"], d["phone"],
                    float(created.get("total", 0)), created.get("items", "[]")
                )
            except:
                pass
        return jsonify(created)
    except Exception as e:
        return jsonify({"error": "Ошибка создания заказа"}), 500


# ── Admin VIP ──────────────────────────────────
@bp.route("/api/admin/users/<int:uid>/vip", methods=["PATCH"])
def api_toggle_vip(uid):
    d = request.json or {}
    is_vip = d.get("is_vip", False)
    try:
        with get_db() as cur:
            cur.execute("UPDATE coop_users SET is_vip = %s WHERE id = %s RETURNING *", (is_vip, uid))
            user = _row_to_dict(cur.fetchone())
            if user:
                user.pop("password", None)
        return jsonify({"user": user})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@bp.route("/api/admin/vip/products", methods=["POST"])
def api_admin_add_vip_product():
    d = request.json or {}
    # Map admin field names to actual DB columns and filter unknown fields
    field_map = {
        'vip_category_id': 'category_id',
        'vip_subcategory_id': 'subcategory_id',
        'vip_supplier_id': 'supplier_id',
    }
    _VIP_PRODUCT_COLS = {'name','price','description','category_id','subcategory_id','supplier_id',
                         'badge','image_url','is_available','product_type','box_size',
                         'requires_subscription','subscription_id','is_adult',
                         'pack_quantity','pack_weight_kg'}
    safe = {}
    for k, v in d.items():
        col = field_map.get(k, k)
        if col in _VIP_PRODUCT_COLS:
            safe[col] = v
    if not safe.get('name'):
        return jsonify({"error": "Название обязательно"}), 400
    try:
        with get_db() as cur:
            cols = list(safe.keys())
            placeholders = ', '.join(['%s'] * len(cols))
            col_names = ', '.join(cols)
            cur.execute(f"INSERT INTO coop_vip_products ({col_names}) VALUES ({placeholders}) RETURNING *", list(safe.values()))
            result = _row_to_dict(cur.fetchone())
        return jsonify(result)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


_VIP_PRODUCT_COLS = {'name','price','description','category_id','subcategory_id','supplier_id',
                     'badge','image_url','is_available','product_type','box_size',
                     'requires_subscription','subscription_id','is_adult',
                     'pack_quantity','pack_weight_kg'}

@bp.route("/api/admin/vip/products/<int:pid>", methods=["PATCH"])
def api_admin_update_vip_product(pid):
    d = request.json or {}
    _map = {'vip_category_id':'category_id','vip_subcategory_id':'subcategory_id','vip_supplier_id':'supplier_id'}
    mapped = {_map.get(k,k): v for k,v in d.items()}
    try:
        with get_db() as cur:
            row = safe_update(cur, 'coop_vip_products', _VIP_PRODUCT_COLS, mapped, 'id', pid)
            result = _row_to_dict(row)
        return jsonify(result)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@bp.route("/api/admin/vip/products/<int:pid>", methods=["DELETE"])
def api_admin_delete_vip_product(pid):
    try:
        with get_db() as cur:
            cur.execute("DELETE FROM coop_vip_products WHERE id = %s", (pid,))
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@bp.route("/api/admin/vip/orders")
def api_admin_vip_orders():
    try:
        with get_db() as cur:
            cur.execute("SELECT * FROM coop_vip_orders ORDER BY created_at DESC")
            orders = _rows_to_list(cur.fetchall())
        return jsonify(orders or [])
    except:
        return jsonify([])


@bp.route("/api/admin/vip/orders/<int:oid>", methods=["PATCH"])
def api_admin_update_vip_order(oid):
    d = request.json or {}
    payment_template_id = d.pop("payment_template_id", None)
    try:
        with get_db() as cur:
            _VIP_ORDER_COLS = {'status','comment','items','total','full_name','phone','address'}
            row = safe_update(cur, 'coop_vip_orders', _VIP_ORDER_COLS, d, 'id', oid)
            result = _row_to_dict(row)
            # Send VIP status email if status changed
            new_status = d.get("status")
            if new_status and result:
                uid = result.get("user_id")
                # Load payment template for "ready" VIP orders
                payment_info = None
                if new_status == "ready":
                    if payment_template_id:
                        cur.execute("SELECT * FROM coop_vip_payment_templates WHERE id = %s LIMIT 1", (payment_template_id,))
                        tpl_row = cur.fetchone()
                        if tpl_row:
                            payment_info = _row_to_dict(tpl_row)
                    else:
                        cur.execute("SELECT * FROM coop_vip_payment_templates WHERE is_default = TRUE LIMIT 1")
                        tpl_row = cur.fetchone()
                        if tpl_row:
                            payment_info = _row_to_dict(tpl_row)
                if uid:
                    cur.execute("SELECT email FROM coop_users WHERE id = %s", (uid,))
                    u = cur.fetchone()
                    if u and u.get("email"):
                        try:
                            email_vip_order_status_change(
                                result.get("full_name", ""),
                                u["email"], oid,
                                float(result.get("total", 0)),
                                new_status,
                                payment_info=payment_info
                            )
                        except:
                            pass
        return jsonify(result)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@bp.route("/api/admin/vip/orders/<int:oid>", methods=["DELETE"])
def api_admin_delete_vip_order(oid):
    try:
        with get_db() as cur:
            cur.execute("DELETE FROM coop_vip_orders WHERE id = %s", (oid,))
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@bp.route("/api/vip/subscriptions")
def api_vip_subscriptions():
    try:
        with get_db() as cur:
            cur.execute("SELECT * FROM coop_subscriptions WHERE is_vip = TRUE AND is_active = TRUE ORDER BY id ASC")
            subs = _rows_to_list(cur.fetchall())
        return jsonify(subs or [])
    except:
        return jsonify([])


@bp.route("/api/admin/vip/data")
def api_admin_vip_data():
    try:
        with get_db() as cur:
            cur.execute("SELECT * FROM coop_vip_products ORDER BY created_at ASC")
            prods = _rows_to_list(cur.fetchall())
            cur.execute("SELECT * FROM coop_vip_orders ORDER BY created_at DESC")
            ords = _rows_to_list(cur.fetchall())
            cur.execute("SELECT * FROM coop_vip_categories ORDER BY created_at ASC")
            cats = _rows_to_list(cur.fetchall())
            cur.execute("SELECT * FROM coop_vip_subcategories ORDER BY id ASC")
            subcats = _rows_to_list(cur.fetchall())
            cur.execute("SELECT * FROM coop_vip_suppliers ORDER BY name ASC")
            supps = _rows_to_list(cur.fetchall())
        return jsonify({"products": prods, "orders": ords, "categories": cats, "subcategories": subcats, "suppliers": supps})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ── VIP Categories ────────────────────────────
@bp.route("/api/admin/vip/categories", methods=["POST"])
def api_admin_add_vip_category():
    d = request.json or {}
    try:
        with get_db() as cur:
            cur.execute("INSERT INTO coop_vip_categories (name, description) VALUES (%s, %s) RETURNING *",
                        (d.get("name", ""), d.get("description", "")))
            return jsonify(_row_to_dict(cur.fetchone()))
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@bp.route("/api/admin/vip/categories/<int:cid>", methods=["PATCH"])
def api_admin_update_vip_category(cid):
    d = request.json or {}
    try:
        with get_db() as cur:
            row = safe_update(cur, 'coop_vip_categories', {'name','description'}, d, 'id', cid)
            return jsonify(_row_to_dict(row))
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@bp.route("/api/admin/vip/categories/<int:cid>", methods=["DELETE"])
def api_admin_delete_vip_category(cid):
    try:
        with get_db() as cur:
            cur.execute("DELETE FROM coop_vip_categories WHERE id = %s", (cid,))
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ── VIP Subcategories ─────────────────────────
@bp.route("/api/admin/vip/subcategories", methods=["POST"])
def api_admin_add_vip_subcategory():
    d = request.json or {}
    try:
        with get_db() as cur:
            cur.execute("INSERT INTO coop_vip_subcategories (category_id, name) VALUES (%s, %s) RETURNING *",
                        (d.get("category_id"), d.get("name", "")))
            return jsonify(_row_to_dict(cur.fetchone()))
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@bp.route("/api/admin/vip/subcategories/<int:sid>", methods=["DELETE"])
def api_admin_delete_vip_subcategory(sid):
    try:
        with get_db() as cur:
            cur.execute("DELETE FROM coop_vip_subcategories WHERE id = %s", (sid,))
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ── VIP Suppliers ─────────────────────────────
@bp.route("/api/admin/vip/suppliers", methods=["POST"])
def api_admin_add_vip_supplier():
    d = request.json or {}
    try:
        with get_db() as cur:
            cur.execute(
                """INSERT INTO coop_vip_suppliers (name, delivery_day, delivery_note, assembly_day, contact_phone, contact_telegram)
                   VALUES (%s, %s, %s, %s, %s, %s) RETURNING *""",
                (d.get("name",""), d.get("delivery_day",""), d.get("delivery_note",""),
                 d.get("assembly_day",""), d.get("contact_phone",""), d.get("contact_telegram",""))
            )
            return jsonify(_row_to_dict(cur.fetchone()))
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@bp.route("/api/admin/vip/suppliers/<int:sid>", methods=["PATCH"])
def api_admin_update_vip_supplier(sid):
    d = request.json or {}
    try:
        with get_db() as cur:
            row = safe_update(cur, 'coop_vip_suppliers', {'name','delivery_day','delivery_note','assembly_day','contact_phone','contact_telegram'}, d, 'id', sid)
            return jsonify(_row_to_dict(row))
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@bp.route("/api/admin/vip/suppliers/<int:sid>", methods=["DELETE"])
def api_admin_delete_vip_supplier(sid):
    try:
        with get_db() as cur:
            cur.execute("DELETE FROM coop_vip_suppliers WHERE id = %s", (sid,))
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# ── VIP Payment Templates ────────────────────
@bp.route("/api/admin/vip/payment-templates")
def api_admin_vip_payment_templates():
    try:
        with get_db() as cur:
            cur.execute("SELECT * FROM coop_vip_payment_templates ORDER BY is_default DESC, id ASC")
            return jsonify(_rows_to_list(cur.fetchall()) or [])
    except:
        return jsonify([])


@bp.route("/api/admin/vip/payment-templates", methods=["POST"])
def api_admin_add_vip_payment_template():
    d = request.json or {}
    try:
        with get_db() as cur:
            if d.get("is_default"):
                cur.execute("UPDATE coop_vip_payment_templates SET is_default = FALSE WHERE is_default = TRUE")
            cur.execute(
                """INSERT INTO coop_vip_payment_templates (name, bank_name, recipient_name, card_number, phone_number, account_number, bik, inn, extra_info, is_default)
                   VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *""",
                (d.get("name",""), d.get("bank_name",""), d.get("recipient_name",""),
                 d.get("card_number",""), d.get("phone_number",""), d.get("account_number",""),
                 d.get("bik",""), d.get("inn",""), d.get("extra_info",""), d.get("is_default", False))
            )
            return jsonify(_row_to_dict(cur.fetchone()))
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@bp.route("/api/admin/vip/payment-templates/<int:tid>", methods=["PATCH"])
def api_admin_update_vip_payment_template(tid):
    d = request.json or {}
    try:
        with get_db() as cur:
            if d.get("is_default"):
                cur.execute("UPDATE coop_vip_payment_templates SET is_default = FALSE WHERE is_default = TRUE")
            _TPL_COLS = {'name','bank_name','recipient_name','card_number','phone_number','account_number','bik','inn','extra_info','is_default'}
            row = safe_update(cur, 'coop_vip_payment_templates', _TPL_COLS, d, 'id', tid)
            return jsonify(_row_to_dict(row))
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@bp.route("/api/admin/vip/payment-templates/<int:tid>", methods=["DELETE"])
def api_admin_delete_vip_payment_template(tid):
    try:
        with get_db() as cur:
            cur.execute("DELETE FROM coop_vip_payment_templates WHERE id = %s", (tid,))
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500

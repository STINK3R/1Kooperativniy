"""
Support ticket API routes — public + admin.
"""

from flask import Blueprint, request, jsonify

from ..db import get_db, _row_to_dict, _rows_to_list
from ..utils import rate_limited

bp = Blueprint('support', __name__)


# ── Public ─────────────────────────────────────
@bp.route("/api/support/tickets", methods=["POST"])
def api_create_ticket():
    if rate_limited():
        return jsonify({"error": "rate limit"}), 429
    d = request.json or {}
    user_id = d.get("user_id")
    user_name = (d.get("user_name") or "").strip()
    subject = (d.get("subject") or "").strip()
    text = (d.get("text") or "").strip()
    if not subject or not text:
        return jsonify({"error": "Заполните тему и текст обращения"}), 400
    try:
        with get_db() as cur:
            cur.execute(
                "INSERT INTO coop_support_tickets (user_id, user_name, subject) VALUES (%s, %s, %s) RETURNING *",
                (user_id, user_name, subject)
            )
            ticket = _row_to_dict(cur.fetchone())
            cur.execute(
                "INSERT INTO coop_support_messages (ticket_id, sender_type, sender_name, text) VALUES (%s, 'user', %s, %s) RETURNING *",
                (ticket['id'], user_name, text)
            )
            msg = _row_to_dict(cur.fetchone())
        return jsonify({"ticket": ticket, "message": msg})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@bp.route("/api/support/tickets/<int:user_id>")
def api_user_tickets(user_id):
    try:
        with get_db() as cur:
            cur.execute("SELECT * FROM coop_support_tickets WHERE user_id = %s ORDER BY updated_at DESC", (user_id,))
            tickets = _rows_to_list(cur.fetchall())
        return jsonify(tickets or [])
    except:
        return jsonify([])


@bp.route("/api/support/tickets/<int:tid>/messages")
def api_ticket_messages(tid):
    try:
        with get_db() as cur:
            cur.execute("SELECT * FROM coop_support_messages WHERE ticket_id = %s ORDER BY created_at ASC", (tid,))
            msgs = _rows_to_list(cur.fetchall())
        return jsonify(msgs or [])
    except:
        return jsonify([])


@bp.route("/api/support/tickets/<int:tid>/messages", methods=["POST"])
def api_add_ticket_message(tid):
    if rate_limited():
        return jsonify({"error": "rate limit"}), 429
    d = request.json or {}
    sender_type = d.get("sender_type", "user")
    sender_name = (d.get("sender_name") or "").strip()
    text = (d.get("text") or "").strip()
    if not text:
        return jsonify({"error": "Напишите сообщение"}), 400
    try:
        with get_db() as cur:
            cur.execute(
                "INSERT INTO coop_support_messages (ticket_id, sender_type, sender_name, text) VALUES (%s, %s, %s, %s) RETURNING *",
                (tid, sender_type, sender_name, text)
            )
            msg = _row_to_dict(cur.fetchone())
            cur.execute("UPDATE coop_support_tickets SET updated_at = NOW() WHERE id = %s", (tid,))
        return jsonify(msg)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@bp.route("/api/support/unread-count/<int:user_id>")
def api_support_unread_count(user_id):
    """Count tickets with unread admin replies for a user."""
    try:
        with get_db() as cur:
            # Count tickets where the latest message is from admin (i.e. user hasn't seen it)
            cur.execute("""
                SELECT COUNT(*) as cnt FROM coop_support_tickets t
                WHERE t.user_id = %s AND t.status != 'closed'
                AND EXISTS (
                    SELECT 1 FROM coop_support_messages m
                    WHERE m.ticket_id = t.id AND m.sender_type = 'admin'
                    AND m.id = (SELECT MAX(m2.id) FROM coop_support_messages m2 WHERE m2.ticket_id = t.id)
                )
            """, (user_id,))
            row = cur.fetchone()
            return jsonify({"count": row["cnt"] if row else 0})
    except:
        return jsonify({"count": 0})


# ── Admin ──────────────────────────────────────
@bp.route("/api/admin/support/tickets")
def api_admin_support_tickets():
    try:
        with get_db() as cur:
            cur.execute("SELECT * FROM coop_support_tickets ORDER BY updated_at DESC")
            tickets = _rows_to_list(cur.fetchall())
        return jsonify(tickets or [])
    except:
        return jsonify([])


@bp.route("/api/admin/support/tickets/<int:tid>/status", methods=["PATCH"])
def api_admin_update_ticket_status(tid):
    d = request.json or {}
    status = d.get("status", "open")
    try:
        with get_db() as cur:
            cur.execute("UPDATE coop_support_tickets SET status = %s, updated_at = NOW() WHERE id = %s RETURNING *",
                        (status, tid))
            result = _row_to_dict(cur.fetchone())
        return jsonify(result)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@bp.route("/api/admin/support/messages/<int:mid>", methods=["DELETE"])
def api_admin_delete_support_message(mid):
    """Admin-only: delete any support chat message (from user or admin)."""
    try:
        with get_db() as cur:
            cur.execute("DELETE FROM coop_support_messages WHERE id = %s", (mid,))
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500

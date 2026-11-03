"""Membership with a RefSale account (refsale.ru/kokonkoop).

- GET  /api/me          the member behind the token (made on first visit);
- POST /api/join        the application: address (for the local forum),
                        phone, Telegram, a referral code — the admin approves
                        it, as before;
- POST /api/poker/token a token of ours for the dice game: the game checks our
                        signature and keys players by the member id.
"""
from flask import Blueprint, jsonify, request

from ..auth import create_user_token, require_auth
from ..db import _row_to_dict, get_db
from ..utils import _ensure_local_forum, sanitize_string

bp = Blueprint('membership', __name__)


def _has_column(cur, table: str, column: str) -> bool:
    cur.execute(
        "SELECT 1 FROM information_schema.columns WHERE table_name = %s AND column_name = %s LIMIT 1",
        (table, column),
    )
    return bool(cur.fetchone())


def _member(cur, uid):
    cur.execute("SELECT * FROM coop_users WHERE id = %s", (uid,))
    user = _row_to_dict(cur.fetchone())
    if user:
        user.pop("password", None)
    return user


@bp.route("/api/me")
def api_me():
    uid, err = require_auth()
    if err:
        return err
    with get_db() as cur:
        user = _member(cur, uid)
    if not user:
        return jsonify({"error": "Пользователь не найден"}), 404
    return jsonify({"user": user})


@bp.route("/api/join", methods=["POST"])
def api_join():
    uid, err = require_auth()
    if err:
        return err
    d = request.json or {}
    address = sanitize_string(d.get("address") or "", 500)
    phone = sanitize_string(d.get("phone") or "", 30) or None
    telegram = sanitize_string(d.get("telegram_username") or "", 100).lstrip("@")
    referral = sanitize_string(d.get("referral_code") or "", 50).strip().upper()
    if not address:
        return jsonify({"error": "Укажите адрес — по нему подберём ближайший пункт и форум"}), 400
    try:
        with get_db() as cur:
            user = _member(cur, uid)
            if not user:
                return jsonify({"error": "Пользователь не найден"}), 404
            if user.get("is_approved"):
                return jsonify({"user": user})
            if phone:
                cur.execute("SELECT 1 FROM coop_users WHERE phone = %s AND id <> %s LIMIT 1", (phone, uid))
                if cur.fetchone():
                    phone = None
            cur.execute(
                "UPDATE coop_users SET address = %s, phone = COALESCE(%s, phone), telegram_username = %s WHERE id = %s",
                (address, phone, telegram, uid),
            )
            # Who invited them — on databases that have the referral columns
            if referral and _has_column(cur, "coop_users", "referred_by"):
                cur.execute("SELECT id FROM coop_users WHERE referral_code = %s AND id <> %s LIMIT 1", (referral, uid))
                ref = cur.fetchone()
                if ref:
                    cur.execute("UPDATE coop_users SET referred_by = COALESCE(referred_by, %s) WHERE id = %s", (ref["id"], uid))
            _ensure_local_forum(cur, address)
            user = _member(cur, uid)
        return jsonify({"user": user})
    except Exception as e:
        print(f"[/api/join] {e}")
        return jsonify({"error": "Не удалось отправить заявку"}), 500


@bp.route("/api/poker/token", methods=["POST"])
def api_poker_token():
    uid, err = require_auth()
    if err:
        return err
    with get_db() as cur:
        user = _member(cur, uid)
    if not user or not user.get("is_approved"):
        return jsonify({"error": "Игра доступна участникам кооператива"}), 403
    return jsonify({"token": create_user_token(uid), "name": user.get("full_name") or ""})

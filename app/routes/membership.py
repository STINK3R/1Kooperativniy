"""Membership with a RefSale account (refsale.ru/kokonkoop).

- GET  /api/me          the member behind the token (made on first visit);
- GET  /api/charter     the cooperative's charter (устав) the applicant accepts;
- POST /api/join        the application: address (for the local forum),
                        phone, Telegram, a referral code and the accepted
                        charter — the admin approves it, as before;
- POST /api/poker/token a token of ours for the dice game: the game checks our
                        signature and keys players by the member id. Only
                        for approved members, like the cooperative itself.
- GET  /api/poker/bonuses the member's tournament prizes with their deadlines:
                        things to claim and prize card packs to open. RefSale
                        shows them on its «Бонусы» page.
"""
import time

from flask import Blueprint, jsonify, request

from ..auth import create_poker_token, require_auth
from ..db import _row_to_dict, get_db
from ..utils import _ensure_local_forum, rate_limited, sanitize_string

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
        user.pop("admin_note", None)  # written about the member, not for them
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


# Shown when the admin has not put the charter in yet
DEFAULT_CHARTER = (
    "Устав потребительского кооператива «Кокон».\n\n"
    "Полный текст устава размещает администратор кооператива. Вступая, участник "
    "подтверждает, что ознакомился с уставом, принимает его положения, обязуется "
    "соблюдать решения общего собрания и порядок совместных закупок."
)


def charter(cur) -> dict:
    cur.execute("SELECT key, value FROM coop_settings WHERE key IN ('coop_charter_text', 'coop_charter_url', 'coop_charter_version')")
    vals = {r["key"]: r["value"] or "" for r in cur.fetchall()}
    return {
        "text": vals.get("coop_charter_text", "").strip() or DEFAULT_CHARTER,
        "url": vals.get("coop_charter_url", "").strip(),
        "version": vals.get("coop_charter_version", "").strip() or "1",
    }


@bp.route("/api/charter")
def api_charter():
    with get_db() as cur:
        return jsonify(charter(cur))


@bp.route("/api/join", methods=["POST"])
def api_join():
    uid, err = require_auth()
    if err:
        return err
    d = request.json or {}
    # The application is a request to join under the charter: no tick, no application
    if d.get("charter_accepted") is not True:
        return jsonify({"error": "Чтобы вступить, примите устав кооператива"}), 400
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
            version = charter(cur)["version"][:40]
            cur.execute(
                """UPDATE coop_users SET address = %s, phone = COALESCE(%s, phone), telegram_username = %s,
                          charter_accepted_at = NOW(), charter_version = %s
                   WHERE id = %s""",
                (address, phone, telegram, version, uid),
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
    # The game is for members: the same approval as the cooperative. An
    # applicant gets a clear answer (not a sign-in loop) and the way to apply.
    if not user or user.get("is_blocked"):
        return jsonify({"error": "Аккаунт не найден или заблокирован"}), 403
    if not user.get("is_approved"):
        waiting = bool((user.get("address") or "").strip())
        return jsonify({
            "error": ("Ваша заявка в кооператив на рассмотрении — игра откроется после одобрения."
                      if waiting else "Игра доступна участникам кооператива. Подайте заявку — после одобрения откроются и кооператив, и игра."),
            "need_approval": True, "applied": waiting,
        }), 403
    name = user.get("full_name") or ""
    return jsonify({"token": create_poker_token(uid, name), "name": name})


# Only what the «Бонусы» page shows: no delivery contacts leave the game here.
_BONUS_ITEM_FIELDS = ("id", "title", "image", "place", "tournament", "region_label", "status", "status_label",
                      "expires_at", "expires_label", "created_at_label", "overdue", "track", "note", "url")
_BONUS_PACK_FIELDS = ("count", "title", "from", "source", "expires_at", "expires_label", "url")
_BONUS_CACHE_SECONDS = 5
_bonus_cache: dict[int, tuple[float, dict]] = {}


@bp.route("/api/poker/bonuses")
def api_poker_bonuses():
    uid, err = require_auth()
    if err:
        return err
    uid = int(uid)
    now = time.monotonic()
    cached = _bonus_cache.get(uid)
    if cached and now - cached[0] < _BONUS_CACHE_SECONDS:
        # Частые обновления страницы не ходят в игру: каждый запрос — это вызов PHP
        payload = cached[1]
    else:
        if rate_limited():
            return jsonify({"error": "Слишком много запросов, попробуйте через минуту"}), 429
        from ..poker_bridge import PokerBridgeError, call
        try:
            status, result = call("user_bonuses", {"coop_user_id": uid}, "RefSale: бонусы")
        except PokerBridgeError as e:
            return jsonify({"error": str(e)}), e.status
        if status >= 400:
            return jsonify({"error": result.get("error") or "Сервер игры ответил с ошибкой"}), 502

        def pick(row, keys):
            return {k: row.get(k) for k in keys}

        payload = {
            "items": [pick(r, _BONUS_ITEM_FIELDS) for r in result.get("items") or [] if isinstance(r, dict)],
            "packs": [pick(r, _BONUS_PACK_FIELDS) for r in result.get("packs") or [] if isinstance(r, dict)],
            "player": bool(result.get("player")),
            "server_time": result.get("server_time"),
        }
        if len(_bonus_cache) > 5000:
            _bonus_cache.clear()
        _bonus_cache[uid] = (now, payload)
    response = jsonify(payload)
    response.headers["Cache-Control"] = "private, no-store"
    return response

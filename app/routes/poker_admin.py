"""
Poker Wars administration from the cooperative's own admin panel.

The game lives in its own MySQL database, so this module keeps a separate
connection pool to it. Everything here sits under /api/admin/*, which the
app-level guard in app/__init__.py already protects with an admin token.

The game ships its own admin panel too, but it needs a second login, its own
is_admin flag and a secret URL — for the handful of things the owner actually
does (top up a balance, ban a cheat) this is less friction and one less way in.
"""

import os

from flask import Blueprint, request, jsonify

bp = Blueprint('poker_admin', __name__)

# Balances are BIGINT in the game; keep single edits to a sane range so a typo
# can't mint a quadrillion coins.
MAX_ADJUSTMENT = 10_000_000


def _poker_config() -> dict:
    return {
        'host': os.environ.get('POKER_DB_HOST', 'poker-db'),
        'port': int(os.environ.get('POKER_DB_PORT', '3306')),
        'user': os.environ.get('POKER_DB_USER', 'poker'),
        'password': os.environ.get('POKER_DB_PASSWORD', ''),
        'database': os.environ.get('POKER_DB_NAME', 'poker'),
    }


def poker_db():
    """A short-lived connection to the game database.

    pymysql is imported lazily so the rest of the backend still boots if the
    game stack isn't installed.
    """
    import pymysql
    cfg = _poker_config()
    return pymysql.connect(
        host=cfg['host'], port=cfg['port'], user=cfg['user'],
        password=cfg['password'], database=cfg['database'],
        charset='utf8mb4', cursorclass=pymysql.cursors.DictCursor,
        autocommit=False, connect_timeout=5, read_timeout=10, write_timeout=10,
    )


def _unavailable(e: Exception):
    print(f"[poker-admin] database unavailable: {e}")
    return jsonify({"error": "База игры недоступна"}), 503


@bp.route("/api/admin/poker/players")
def api_poker_players():
    """Players with their balances, newest first. `q` filters by name."""
    q = (request.args.get('q') or '').strip()
    try:
        conn = poker_db()
    except Exception as e:
        return _unavailable(e)
    try:
        with conn.cursor() as cur:
            sql = (
                "SELECT id, username, email, coop_user_id, coins, dice_currency, "
                "level, rating, wins, losses, is_banned, is_admin, is_bot, last_seen "
                "FROM users WHERE is_bot = 0"
            )
            params = []
            if q:
                sql += " AND username LIKE %s"
                params.append(f"%{q}%")
            sql += " ORDER BY id DESC LIMIT 300"
            cur.execute(sql, params)
            players = cur.fetchall()
            cur.execute("SELECT COUNT(*) AS c, COALESCE(SUM(coins),0) AS coins FROM users WHERE is_bot = 0")
            totals = cur.fetchone() or {}
        for p in players:
            if p.get('last_seen'):
                p['last_seen'] = p['last_seen'].isoformat()
        return jsonify({
            "players": players,
            "total_players": int(totals.get('c') or 0),
            "total_coins": int(totals.get('coins') or 0),
        })
    except Exception as e:
        return _unavailable(e)
    finally:
        conn.close()


@bp.route("/api/admin/poker/players/<int:player_id>", methods=["PATCH"])
def api_poker_update_player(player_id):
    """Adjust a balance or flip the ban flag.

    Coins and dice may be given either as `add_*` (relative, can be negative)
    or `set_*` (absolute). Relative wins are clamped at zero so a balance can
    never go negative.
    """
    d = request.json or {}
    try:
        conn = poker_db()
    except Exception as e:
        return _unavailable(e)
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT id, username, coins, dice_currency, is_banned FROM users WHERE id = %s AND is_bot = 0", (player_id,))
            player = cur.fetchone()
            if not player:
                return jsonify({"error": "Игрок не найден"}), 404

            updates, params = [], []

            for field, column in (('coins', 'coins'), ('dice', 'dice_currency')):
                add_key, set_key = f'add_{field}', f'set_{field}'
                if add_key in d:
                    try:
                        delta = int(d[add_key])
                    except (TypeError, ValueError):
                        return jsonify({"error": "Некорректное значение"}), 400
                    if abs(delta) > MAX_ADJUSTMENT:
                        return jsonify({"error": f"За один раз можно изменить не больше {MAX_ADJUSTMENT:,}".replace(',', ' ')}), 400
                    updates.append(f"{column} = GREATEST(0, CAST({column} AS SIGNED) + %s)")
                    params.append(delta)
                elif set_key in d:
                    try:
                        value = int(d[set_key])
                    except (TypeError, ValueError):
                        return jsonify({"error": "Некорректное значение"}), 400
                    if value < 0 or value > MAX_ADJUSTMENT:
                        return jsonify({"error": f"Допустимо от 0 до {MAX_ADJUSTMENT:,}".replace(',', ' ')}), 400
                    updates.append(f"{column} = %s")
                    params.append(value)

            if 'is_banned' in d:
                updates.append("is_banned = %s")
                params.append(1 if d['is_banned'] else 0)

            if not updates:
                return jsonify({"error": "Нечего обновлять"}), 400

            params.append(player_id)
            cur.execute(f"UPDATE users SET {', '.join(updates)} WHERE id = %s", params)
            cur.execute(
                "SELECT id, username, coins, dice_currency, is_banned FROM users WHERE id = %s",
                (player_id,)
            )
            updated = cur.fetchone()
        conn.commit()
        print(f"[poker-admin] player {player_id} ({player['username']}): "
              f"coins {player['coins']} -> {updated['coins']}, "
              f"dice {player['dice_currency']} -> {updated['dice_currency']}, "
              f"banned {player['is_banned']} -> {updated['is_banned']}")
        return jsonify({"ok": True, "player": updated})
    except Exception as e:
        conn.rollback()
        return _unavailable(e)
    finally:
        conn.close()


# ── Tournaments ─────────────────────────────────────────────────────────────
# The game owns the tournament logic (refunds, prizes, bracket); these routes
# only pass the admin's request to it over the signed bridge.

def _admin_name() -> str:
    from flask import g
    payload = getattr(g, 'admin_payload', None) or {}
    return str(payload.get('u') or 'Администратор')[:80]


def _bridge(op: str, data: dict | None = None):
    from ..poker_bridge import call, PokerBridgeError
    try:
        status, result = call(op, data, _admin_name())
    except PokerBridgeError as e:
        return jsonify({"error": str(e)}), e.status
    if status >= 400 and 'error' not in result:
        result = {"error": "Сервер игры ответил с ошибкой"}
    return jsonify(result), status


@bp.route("/api/admin/poker/tournaments")
def api_poker_tournaments():
    return _bridge('list')


@bp.route("/api/admin/poker/tournaments/<int:tournament_id>")
def api_poker_tournament(tournament_id):
    return _bridge('detail', {'id': tournament_id})


@bp.route("/api/admin/poker/tournaments", methods=["POST"])
def api_poker_tournament_save():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Неверный запрос"}), 400
    return _bridge('save', data)


@bp.route("/api/admin/poker/tournaments/action", methods=["POST"])
def api_poker_tournament_action():
    data = request.get_json(silent=True)
    if not isinstance(data, dict) or not isinstance(data.get('action'), str):
        return jsonify({"error": "Неверный запрос"}), 400
    image = data.get('image')
    if image is not None and (not isinstance(image, str) or len(image) > 4_500_000):
        return jsonify({"error": "Картинка больше 3 МБ"}), 400
    return _bridge('action', data)


@bp.route("/api/admin/poker/tournaments/claims")
def api_poker_tournament_claims():
    status = (request.args.get('status') or '').strip()[:12]
    return _bridge('claims', {'status': status})


# ── Hero cards ──────────────────────────────────────────────────────────────
# Balance, card catalogue, art and per-player tools. The game validates
# everything; art arrives here as a data URL and is stored by the game.

HERO_ACTIONS = {'settings_save', 'card_save', 'art_upload', 'art_delete', 'perk_save', 'perk_remove', 'perk_image',
                'give_pack', 'give_card', 'take_card'}


@bp.route("/api/admin/poker/hero")
def api_poker_hero():
    return _bridge('hero_overview')


@bp.route("/api/admin/poker/hero/player")
def api_poker_hero_player():
    query = (request.args.get('user') or '').strip()[:80]
    if not query:
        return jsonify({"error": "Укажите ник или ID игрока"}), 400
    return _bridge('hero_player', {'user': query})


@bp.route("/api/admin/poker/hero/action", methods=["POST"])
def api_poker_hero_action():
    data = request.get_json(silent=True)
    if not isinstance(data, dict) or data.get('action') not in HERO_ACTIONS:
        return jsonify({"error": "Неверный запрос"}), 400
    image = data.get('image')
    if image is not None and (not isinstance(image, str) or len(image) > 4_500_000):
        return jsonify({"error": "Картинка больше 3 МБ"}), 400
    return _bridge('hero_action', data)

"""
Poker Wars administration from the cooperative's own admin panel.

The game lives in its own database and owns all of its rules, so nothing here
touches that database: every request goes to the game's PHP over the signed
bridge (see poker_bridge.py), which validates it and answers with a message for
the admin. Everything sits under /api/admin/*, which the app-level guard in
app/__init__.py already protects with an admin token.

The game ships its own admin panel too, but it needs a second login and a
secret URL, so nginx keeps it closed and this is the only way in.
"""

from flask import Blueprint, request, jsonify

bp = Blueprint('poker_admin', __name__)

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


# ── Club: overview, players, tables, chat, catalogues, settings ─────────────

CLUB_ACTIONS = {
    'gif_upload', 'catalog_save', 'catalog_delete', 'catalog_toggle', 'catalog_sort', 'settings_save', 'season_reset',
    'room_cancel', 'chat_delete', 'chat_clear_user', 'player_balance', 'player_ban', 'player_unban',
    'player_mute', 'player_unmute', 'player_warn', 'player_message',
}


@bp.route("/api/admin/poker/club")
def api_poker_club():
    return _bridge('club_overview')


@bp.route("/api/admin/poker/players")
def api_poker_players():
    args = request.args
    return _bridge('club_players', {
        'q': (args.get('q') or '').strip()[:60], 'filter': (args.get('filter') or '')[:12],
        'sort': (args.get('sort') or '')[:12], 'page': args.get('page', 1, type=int),
    })


@bp.route("/api/admin/poker/players/<int:player_id>")
def api_poker_player(player_id):
    return _bridge('club_player', {'id': player_id})


@bp.route("/api/admin/poker/rooms")
def api_poker_rooms():
    return _bridge('club_rooms', {'status': (request.args.get('status') or '')[:12]})


@bp.route("/api/admin/poker/chat")
def api_poker_chat():
    return _bridge('club_chat')


@bp.route("/api/admin/poker/catalog/<entity>")
def api_poker_catalog(entity):
    return _bridge('club_catalog', {'entity': entity[:40]})


@bp.route("/api/admin/poker/settings")
def api_poker_settings():
    return _bridge('club_settings')


@bp.route("/api/admin/poker/club/action", methods=["POST"])
def api_poker_club_action():
    data = request.get_json(silent=True)
    if not isinstance(data, dict) or data.get('action') not in CLUB_ACTIONS:
        return jsonify({"error": "Неверный запрос"}), 400
    image = data.get('image')
    if image is not None and (not isinstance(image, str) or len(image) > 7_000_000):
        return jsonify({"error": "Гифка больше 5 МБ"}), 400
    return _bridge('club_action', data)


# ── Tournaments ─────────────────────────────────────────────────────────────
# The game owns the tournament logic (refunds, prizes, bracket).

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

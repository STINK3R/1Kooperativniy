"""
Calls between our own services, never from a browser.

- POST /api/internal/poker/push  the dice game hands over push notifications
                                 for members: a prize won, its deadline close
                                 or gone, prize card packs, "your match is
                                 ready". Signed with SERVER_SECRET (shared with
                                 the game): HMAC-SHA256 of "poker-push:<ts>.<body>",
                                 ±120 s. We find each member's RefSale account
                                 and pass the notifications to RefSale, which
                                 keeps the devices' push subscriptions — signed
                                 with REFSALE_LINK_SECRET, set to the same value
                                 in both sites' .env.

- POST /api/internal/poker/avatars the game asks for its players' pictures:
                                 one avatar for all of RefSale. Signed the same
                                 way ("poker-avatars:<ts>.<body>"); we ask
                                 RefSale, keep the answer for our own pages and
                                 pass it on.

The edge nginx does not route /api/internal/ from outside; the signature is
the real check all the same.
"""
import hashlib
import hmac
import json
import os
import time
import urllib.error
import urllib.request

from flask import Blueprint, jsonify, request

from ..config import SECRET_KEY
from ..db import get_db

bp = Blueprint("internal", __name__)

_WINDOW = 120
_MAX_MESSAGES = 200
_warned_no_link = False


def _link_secret() -> str:
    return (os.environ.get("REFSALE_LINK_SECRET") or "").strip()


def _signed_by_game(body: bytes, purpose: str = "poker-push") -> bool:
    ts = request.headers.get("X-Poker-Timestamp", "")
    sig = (request.headers.get("X-Poker-Signature") or "").lower()
    if not ts.isdigit() or abs(time.time() - int(ts)) > _WINDOW or len(SECRET_KEY) < 16:
        return False
    expected = hmac.new(SECRET_KEY.encode(), f"{purpose}:{ts}.".encode() + body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, sig)


def _clean(m: dict) -> dict | None:
    """One message as RefSale gets it, or None if it is malformed."""
    try:
        member = int(m.get("coop_user_id") or 0)
    except (TypeError, ValueError):
        return None
    title = str(m.get("title") or "").strip()[:120]
    url = str(m.get("url") or "/").strip()[:255]
    key = str(m.get("key") or "").strip()[:160]
    if member <= 0 or not title or not key:
        return None
    # Only a path on our own site: a tapped notification never leaves refsale.ru
    if not url.startswith("/") or url.startswith("//") or "\\" in url:
        url = "/poker/"
    try:
        ttl = max(60, min(86400, int(m.get("ttl") or 3600)))
    except (TypeError, ValueError):
        ttl = 3600
    return {"member": member, "key": key, "title": title, "body": str(m.get("body") or "")[:240], "url": url, "ttl": ttl}


def _ask_refsale(path: str, data: dict) -> tuple[int, dict]:
    """Signed POST to RefSale: its HTTP status (0 when unreachable) and answer."""
    from ..refsale_sso import REFSALE_API
    body = json.dumps(data, ensure_ascii=False).encode()
    ts = str(int(time.time()))
    sig = hmac.new(_link_secret().encode(), f"refsale-link:{ts}.".encode() + body, hashlib.sha256).hexdigest()
    req = urllib.request.Request(
        f"{REFSALE_API}{path}", data=body, method="POST",
        headers={"Content-Type": "application/json", "X-Link-Timestamp": ts, "X-Link-Signature": sig},
    )
    try:
        with urllib.request.urlopen(req, timeout=4) as r:
            answer = json.loads(r.read() or b"{}")
            return r.status, answer if isinstance(answer, dict) else {}
    except urllib.error.HTTPError as e:
        print(f"[internal] RefSale answered {e.code} on {path}")
        return e.code, {}
    except Exception as e:
        print(f"[internal] RefSale unreachable: {e}")
        return 0, {}


@bp.route("/api/internal/poker/push", methods=["POST"])
def poker_push():
    global _warned_no_link
    body = request.get_data(cache=False, as_text=False) or b""
    if len(body) > 512 * 1024 or not _signed_by_game(body):
        return jsonify({"error": "Доступ запрещён"}), 403
    try:
        raw = json.loads(body.decode("utf-8")).get("messages") or []
    except (ValueError, AttributeError):
        return jsonify({"error": "Неверный запрос"}), 400
    msgs = [c for c in (_clean(m) for m in raw[:_MAX_MESSAGES] if isinstance(m, dict)) if c]
    if not msgs:
        return jsonify({"ok": True, "sent": 0, "skipped": 0})
    if len(_link_secret()) < 32:
        # Not set up yet: say "taken" so the game does not keep retrying
        if not _warned_no_link:
            print("[internal push] REFSALE_LINK_SECRET is not set (32+ characters) — game pushes are skipped")
            _warned_no_link = True
        return jsonify({"ok": True, "sent": 0, "skipped": len(msgs), "disabled": True})

    with get_db() as cur:
        cur.execute(
            "SELECT id, refsale_user_id FROM coop_users WHERE id = ANY(%s) AND refsale_user_id IS NOT NULL",
            (list({m["member"] for m in msgs}),),
        )
        accounts = {r["id"]: r["refsale_user_id"] for r in cur.fetchall()}
    out = [
        {"user_id": accounts[m["member"]], "key": m["key"], "title": m["title"], "body": m["body"], "url": m["url"], "ttl": m["ttl"]}
        for m in msgs if m["member"] in accounts
    ]
    if out:
        status, _ = _ask_refsale("/api/internal/notify", {"messages": out})
        if not 200 <= status < 300:
            # RefSale down or refusing: the game keeps them and retries
            return jsonify({"error": "RefSale недоступен"}), 502
    return jsonify({"ok": True, "sent": len(out), "skipped": len(msgs) - len(out)})


@bp.route("/api/internal/poker/avatars", methods=["POST"])
def poker_avatars():
    """{coop_user_ids: [...]} -> {avatars: {id: "/uploads/..." or ""}}. A member
    whose picture could not be checked is left out: the game keeps what it has."""
    from ..refsale_sso import clean_avatar
    body = request.get_data(cache=False, as_text=False) or b""
    if len(body) > 64 * 1024 or not _signed_by_game(body, "poker-avatars"):
        return jsonify({"error": "Доступ запрещён"}), 403
    try:
        ids = [int(i) for i in (json.loads(body.decode("utf-8")).get("coop_user_ids") or [])[:200]]
    except (ValueError, TypeError, AttributeError):
        return jsonify({"error": "Неверный запрос"}), 400
    if not ids:
        return jsonify({"avatars": {}})
    with get_db() as cur:
        cur.execute("SELECT id, refsale_user_id FROM coop_users WHERE id = ANY(%s)", (ids,))
        accounts = {r["id"]: r["refsale_user_id"] for r in cur.fetchall()}
    avatars = {str(i): "" for i in ids if not accounts.get(i)}  # no RefSale account, no picture
    linked = {i: rs for i, rs in accounts.items() if rs}
    if linked:
        if len(_link_secret()) < 32:
            return jsonify({"avatars": avatars, "disabled": True})
        status, answer = _ask_refsale("/api/internal/avatars", {"user_ids": list(linked.values())})
        got = answer.get("avatars")
        if status != 200 or not isinstance(got, dict):
            return jsonify({"error": "RefSale недоступен"}), 502
        fresh = {i: clean_avatar(got[str(rs)]) for i, rs in linked.items() if str(rs) in got}
        with get_db() as cur:
            for i, url in fresh.items():
                cur.execute("UPDATE coop_users SET avatar_url = %s WHERE id = %s AND avatar_url IS DISTINCT FROM %s", (url, i, url))
        avatars.update({str(i): url for i, url in fresh.items()})
    return jsonify({"avatars": avatars})

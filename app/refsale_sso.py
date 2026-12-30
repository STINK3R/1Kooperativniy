"""Sign-in through RefSale: the cooperative lives at refsale.ru/kokonkoop and
uses the RefSale account.

Both sites share one origin, so the browser holds a single token — RefSale's.
It is not signed with our key, so instead of checking the signature here we
ask RefSale's backend directly (over the shared Docker network, /api/sso/me)
whose account it is: RefSale
answers only for a token it issued and that is still valid (not revoked by a
password change, the account not blocked or deleted). The answer is cached
for a short while, so this is one call per member every couple of minutes,
not one per request.

The RefSale account is then tied to a cooperative member (coop_users row with
refsale_user_id). Old cooperative accounts are not linked — a RefSale account
starts a new member, who applies to join like before (address, then the
admin approves).
"""
import base64
import hashlib
import json
import os
import re
import secrets
import threading
import time
import urllib.error
import urllib.request

# RefSale's backend on the shared "edge" network (alias set in its compose file)
REFSALE_API = os.environ.get("REFSALE_API", "http://refsale-api:5000").rstrip("/")
OK_TTL = 120      # a confirmed token is trusted this long
BAD_TTL = 30      # a refused one is not re-asked for this long

_cache: dict[str, tuple[int | None, float]] = {}
_lock = threading.Lock()


def _claimed_uid(token: str) -> int | None:
    """The RefSale uid the token claims (not yet verified)."""
    try:
        decoded = base64.urlsafe_b64decode(token + "=" * (-len(token) % 4)).decode()
        payload = json.loads(decoded.rsplit("|", 1)[0])
        if payload.get("typ") != "user":
            return None
        return int(payload.get("uid"))
    except Exception:
        return None


def _refsale_profile(uid: int, token: str) -> dict | None:
    """RefSale's own answer for this token: the account, or None."""
    req = urllib.request.Request(
        f"{REFSALE_API}/api/sso/me",
        headers={"Authorization": f"Bearer {token}", "Accept": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=5) as r:
            data = json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        # Only RefSale's own "not this token" ends the session. A rate limit
        # or a server error is RefSale having a bad moment: answering
        # "signed out" then sent the player to RefSale's sign-in, which saw
        # them signed in and sent them straight back — round and round.
        if e.code in (401, 403, 404):
            return None
        print(f"[refsale sso] RefSale answered {e.code}")
        raise
    except Exception as e:
        print(f"[refsale sso] RefSale unreachable: {e}")
        raise
    user = data.get("user") if isinstance(data, dict) and "user" in data else data
    if not isinstance(user, dict) or int(user.get("id") or 0) != uid:
        return None
    if user.get("is_blocked") or user.get("deleted_at"):
        return None
    return user


def clean_avatar(url) -> str:
    """A picture uploaded to RefSale by its owner, or nothing: the address goes
    into other people's pages, here and in the game."""
    url = str(url or "").strip()
    return url if re.fullmatch(r"/uploads/u\d{1,10}_[A-Za-z0-9._-]{1,90}\.(?:jpe?g|png|webp|gif)", url, re.I) and len(url) <= 120 and ".." not in url else ""


def _member_for(cur, profile: dict) -> int:
    """The cooperative member tied to this RefSale account, made on first visit."""
    rs_uid = int(profile["id"])
    cur.execute("SELECT id FROM coop_users WHERE refsale_user_id = %s LIMIT 1", (rs_uid,))
    row = cur.fetchone()
    name = (profile.get("full_name") or "").strip()[:255] or "Участник"
    avatar = clean_avatar(profile.get("avatar_url"))
    if row:
        cur.execute("""UPDATE coop_users SET full_name = %s, avatar_url = %s
                       WHERE id = %s AND (full_name IS DISTINCT FROM %s OR avatar_url IS DISTINCT FROM %s)""",
                    (name, avatar, row["id"], name, avatar))
        return row["id"]
    # Email and phone are unique here; an old member may hold them — then the
    # new member goes without (the old account is not taken over).
    email = (profile.get("email") or "").strip().lower()
    if email:
        cur.execute("SELECT 1 FROM coop_users WHERE LOWER(email) = %s LIMIT 1", (email,))
        if cur.fetchone():
            email = ""
    phone = (profile.get("phone") or "").strip() or None
    if phone:
        cur.execute("SELECT 1 FROM coop_users WHERE phone = %s LIMIT 1", (phone,))
        if cur.fetchone():
            phone = None
    from .utils import hash_password
    cur.execute(
        """INSERT INTO coop_users (full_name, phone, address, password, email, is_approved, refsale_user_id, avatar_url)
           VALUES (%s, %s, '', %s, %s, FALSE, %s, %s) RETURNING id""",
        (name, phone, hash_password(secrets.token_urlsafe(24)), email, rs_uid, avatar),
    )
    return cur.fetchone()["id"]


def _mark_refsale_down() -> None:
    """Note on this request that RefSale could not say whose the token is,
    so the answer is "try again", not "signed out" (see auth._unauthorized)."""
    try:
        from flask import g
        g._refsale_down = True
    except RuntimeError:
        pass


def member_id_from_refsale_token(token: str) -> int | None:
    """Cooperative member id for a RefSale token, or None."""
    rs_uid = _claimed_uid(token)
    if not rs_uid:
        return None
    key = hashlib.sha256(token.encode()).hexdigest()
    now = time.time()
    with _lock:
        hit = _cache.get(key)
    if hit and now - hit[1] < (OK_TTL if hit[0] else BAD_TTL):
        return hit[0]
    try:
        profile = _refsale_profile(rs_uid, token)
    except Exception:
        # RefSale down: keep a member signed in on a token seen recently
        if hit:
            return hit[0]
        _mark_refsale_down()
        return None
    member = None
    if profile:
        from .db import get_db
        with get_db() as cur:
            member = _member_for(cur, profile)
    with _lock:
        if len(_cache) > 5000:
            _cache.clear()
        _cache[key] = (member, now)
    return member


_approved: dict[int, tuple[bool, float]] = {}
APPROVED_TTL = 30
# What an applicant (signed in, not yet approved) may call: their own state,
# the application, and the game — a section of RefSale, open to any RefSale
# account (its token request and prizes). Everything else treats them as a guest.
APPLICANT_PATHS = {"/api/me", "/api/join", "/api/poker/token", "/api/poker/bonuses"}


def is_approved(uid: int) -> bool:
    now = time.time()
    hit = _approved.get(uid)
    if hit and now - hit[1] < APPROVED_TTL:
        return hit[0]
    from .db import get_db
    with get_db() as cur:
        cur.execute("SELECT COALESCE(is_approved, FALSE) AS ok FROM coop_users WHERE id = %s", (uid,))
        row = cur.fetchone()
    ok = bool(row and row["ok"])
    _approved[uid] = (ok, now)
    return ok


# ── Admin sessions ─────────────────────────────────────────────────────────
# The cooperative's and the game's admin pages are opened by a RefSale admin
# session and end with it: sid -> (open, asked at, last time it was confirmed).
_admin_sessions: dict[str, tuple[bool, float, float]] = {}
ADMIN_ASK_EVERY = 30
ADMIN_GRACE = 600  # RefSale restarting must not throw an admin out mid-work


def refsale_internal(path: str, data: dict, timeout: float = 4) -> dict:
    """A call to RefSale's backend over the private network."""
    req = urllib.request.Request(
        f"{REFSALE_API}{path}", data=json.dumps(data, ensure_ascii=False, default=str).encode(), method="POST",
        headers={"Content-Type": "application/json", "Accept": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as r:
        result = json.loads(r.read() or b"{}")
    return result if isinstance(result, dict) else {}


def admin_session_alive(sid: str) -> tuple[bool, bool]:
    """(may go on, RefSale confirmed it)."""
    if not sid:
        return False, False
    now = time.time()
    hit = _admin_sessions.get(sid)
    if hit and now - hit[1] < ADMIN_ASK_EVERY:
        return hit[0], True
    try:
        alive = refsale_internal("/api/internal/admin-session", {"sid": sid}).get("active") is True
    except Exception as e:
        print(f"[refsale sso] admin session check failed: {e}")
        return bool(hit and hit[0] and now - hit[2] < ADMIN_GRACE), False
    if len(_admin_sessions) > 1000:
        _admin_sessions.clear()
    _admin_sessions[sid] = (alive, now, now if alive else 0)
    return alive, True


def close_admin_session(sid: str) -> bool:
    """Sign out everywhere: RefSale's admin, the cooperative's and the game's."""
    _admin_sessions.pop(sid, None)
    try:
        return refsale_internal("/api/internal/admin-session", {"sid": sid, "close": True}).get("active") is False
    except Exception as e:
        print(f"[refsale sso] admin sign-out failed: {e}")
        return False

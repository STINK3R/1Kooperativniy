"""
Admin HMAC-signed token authentication.
"""

import json
import time
import hmac
import hashlib
import base64

from flask import request, g

from .config import SECRET_KEY

ADMIN_TOKEN_TTL = 3600  # 1 hour
ADMIN_TOKEN_REFRESH = 1800  # refresh after 30 min


def _create_admin_token(admin_info: dict) -> str:
    """Create an HMAC-signed token. No server-side state needed."""
    payload = json.dumps({
        "id": admin_info.get("id", 0),
        "u": admin_info.get("username", "admin"),
        "ts": int(time.time())
    }, separators=(',', ':'))
    sig = hmac.new(SECRET_KEY.encode(), payload.encode(), hashlib.sha256).hexdigest()
    token = base64.urlsafe_b64encode(f"{payload}|{sig}".encode()).decode()
    return token


def _verify_admin_token() -> bool:
    """Verify HMAC-signed token. No server-side state needed."""
    auth = request.headers.get("Authorization", "")
    token_str = ""
    if auth.startswith("Bearer "):
        token_str = auth[7:]
    if not token_str:
        token_str = request.headers.get("X-Admin-Token", "")
    if not token_str:
        return False
    try:
        decoded = base64.urlsafe_b64decode(token_str).decode()
        payload_str, sig = decoded.rsplit("|", 1)
        expected = hmac.new(SECRET_KEY.encode(), payload_str.encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(sig, expected):
            return False
        payload = json.loads(payload_str)
        age = time.time() - payload.get("ts", 0)
        if age > ADMIN_TOKEN_TTL:
            return False
        g.admin_payload = payload
        return True
    except Exception:
        return False


def admin_token_refresh(response):
    """Auto-refresh admin token if older than 30 min."""
    try:
        payload = getattr(g, 'admin_payload', None)
        if payload:
            age = time.time() - payload.get("ts", 0)
            if age > ADMIN_TOKEN_REFRESH:
                new_token = _create_admin_token(payload)
                response.headers['X-Admin-Token-Refresh'] = new_token
    except Exception:
        pass
    return response

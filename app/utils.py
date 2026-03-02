"""
Shared utilities: rate limiting, password hashing, address normalization.
"""

import re as _re
import time
import hashlib
from collections import defaultdict

import bcrypt
from flask import request

# ── Rate limiting ───────────────────────────────
_rate_store: dict[str, list[float]] = defaultdict(list)
RATE_LIMIT = 30  # requests per minute per IP


def rate_limited():
    ip = request.remote_addr or "unknown"
    now = time.time()
    window = [t for t in _rate_store[ip] if now - t < 60]
    _rate_store[ip] = window
    if len(window) >= RATE_LIMIT:
        return True
    _rate_store[ip].append(now)
    return False


# ── Password hashing ──────────────────────────
def hash_password(pw: str) -> str:
    """Hash password with bcrypt. Returns bcrypt hash string."""
    return bcrypt.hashpw(pw.encode(), bcrypt.gensalt()).decode()


def verify_password(pw: str, stored_hash: str) -> bool:
    """Verify password against stored hash. Supports both bcrypt and legacy SHA-256."""
    if stored_hash.startswith('$2b$') or stored_hash.startswith('$2a$'):
        try:
            return bcrypt.checkpw(pw.encode(), stored_hash.encode())
        except Exception:
            return False
    # Legacy SHA-256 fallback
    return hashlib.sha256(pw.encode()).hexdigest() == stored_hash


def _legacy_sha256(pw: str) -> str:
    """Legacy SHA-256 hash for backward compat checks only."""
    return hashlib.sha256(pw.encode()).hexdigest()


# ── Address normalization ─────────────────────
def _normalize_address_part(part: str) -> str:
    s = part.strip().lower()
    s = s.replace('.', ' ').replace(',', ' ')
    prefixes = [
        r'^дом\s*', r'^д\s*', r'^улица\s*', r'^ул\s*',
        r'^город\s*', r'^гор\s*', r'^г\s*',
        r'^проспект\s*', r'^пр-кт\s*', r'^пр\s*',
        r'^переулок\s*', r'^пер\s*',
        r'^бульвар\s*', r'^б-р\s*',
        r'^шоссе\s*', r'^ш\s*',
    ]
    for prefix in prefixes:
        s = _re.sub(prefix, '', s, count=1)
    return s.strip()


def normalize_address_key(address: str) -> str:
    parts = [p.strip() for p in address.split(',') if p.strip()]
    normalized = []
    for p in parts[:3]:
        normalized.append(_normalize_address_part(p))
    return ', '.join(normalized)


def _find_forum_by_normalized_address(cur, address: str):
    target_key = normalize_address_key(address)
    if not target_key:
        return None
    try:
        cur.execute("SELECT * FROM coop_forums WHERE address_key NOT IN ('general', 'social')")
        forums = cur.fetchall()
        for f in (forums or []):
            existing_key = normalize_address_key(f.get("address_key", ""))
            if existing_key == target_key:
                return dict(f)
    except:
        pass
    return None


def _ensure_local_forum(cur, address: str):
    if not address:
        return
    parts = [p.strip() for p in address.split(',') if p.strip()]
    address_key = ', '.join(parts[:3])
    if not address_key:
        return
    try:
        cur.execute("SELECT id FROM coop_forums WHERE address_key = %s LIMIT 1", (address_key,))
        if cur.fetchone():
            return
        normalized_match = _find_forum_by_normalized_address(cur, address_key)
        if normalized_match:
            return
        cur.execute(
            "INSERT INTO coop_forums (name, address_key, description) VALUES (%s, %s, %s)",
            (address_key, address_key, f"Форум для адреса: {address_key}")
        )
        print(f"✅ Created local forum for: {address_key}")
    except Exception as e:
        print(f"⚠️ Forum creation error for '{address_key}': {e}")

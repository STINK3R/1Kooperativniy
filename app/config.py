"""
Configuration constants for the backend.
"""

import os
from dotenv import load_dotenv

load_dotenv()

# ── Database ──
DATABASE_URL = os.environ.get("DATABASE_URL", "postgresql://coop:coop@localhost:5432/coop")

# ── Security ──
SECRET_KEY = os.environ.get("SERVER_SECRET", "coop-secret-change-me")

# ── SMTP ──
SMTP_HOST = os.environ.get("SMTP_HOST", "")
SMTP_PORT = int(os.environ.get("SMTP_PORT", "587"))
SMTP_USER = os.environ.get("SMTP_USER", "")
SMTP_PASS = os.environ.get("SMTP_PASS", "")
SMTP_FROM = os.environ.get("SMTP_FROM", SMTP_USER or "noreply@1kooperativniy.ru")
SMTP_ENABLED = bool(SMTP_HOST and SMTP_USER and SMTP_PASS)
ADMIN_NOTIFY_EMAIL = os.environ.get("ADMIN_NOTIFY_EMAIL", "")

# ── Site Domain (used for password reset links — prevents host header injection) ──
SITE_DOMAIN = os.environ.get("SITE_DOMAIN", "http://localhost:5000")

# ── CORS (comma-separated origins, or "*" for dev) ──
_cors_raw = os.environ.get("CORS_ORIGINS", "*")
CORS_ORIGINS = _cors_raw if _cors_raw == "*" else [o.strip() for o in _cors_raw.split(",") if o.strip()]

# ── Paths ──
BASE_DIR = os.path.dirname(os.path.dirname(__file__))
UPLOAD_DIR = os.path.join(BASE_DIR, "uploads")
FRONTEND_DIST = os.path.join(BASE_DIR, "frontend", "dist")
os.makedirs(UPLOAD_DIR, exist_ok=True)

# ── Business constants ──
DEVELOPMENT_FEE = 200  # рублей

# ── Startup log ──
if not SMTP_ENABLED:
    print("⚠️  SMTP not configured — email notifications disabled.")
else:
    print(f"✅ SMTP configured: {SMTP_HOST}:{SMTP_PORT} as {SMTP_USER}")

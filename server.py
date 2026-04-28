"""
Кооператив Кокон — Python Backend (Flask)
Thin entrypoint — all logic lives in the app/ package.
"""

import os
from app import create_app

app = create_app()


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    print(f"🚀 Server starting on http://localhost:{port}")
    app.run(host="0.0.0.0", port=port, debug=True)

"""
ImmunoBridge API server.

    cd backend
    source venv/bin/activate
    python main.py          (auto-reloads on code and .env changes)
"""

import logging

from app import create_app

logging.basicConfig(level=logging.INFO, format="%(levelname)s  %(name)s  %(message)s")

app = create_app()

if __name__ == "__main__":
    import os

    import uvicorn

    # Local development: also restart when .env changes, so new keys apply at once.
    # (Hosting platforms start the server with: uvicorn main:app --host 0.0.0.0 --port $PORT)
    uvicorn.run(
        "main:app",
        host="0.0.0.0",
        port=int(os.getenv("PORT", "8000")),
        reload=True,
        reload_includes=["*.py", ".env"],
    )

from datetime import datetime, timezone
from pathlib import Path
import os
import platform
import shutil
import time

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

APP_STARTED = time.monotonic()
ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
app = FastAPI(title="NEXUS Workspace API", version="0.1.0")

origins = [value.strip() for value in os.getenv("NEXUS_ALLOWED_ORIGINS", "").split(",") if value.strip()]
if origins:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_credentials=True,
        allow_methods=["GET", "POST"],
        allow_headers=["Authorization", "Content-Type"],
    )

@app.get("/api/health")
def health():
    disk = shutil.disk_usage(ROOT)
    return {
        "status": "ok",
        "service": "nexus-workspace",
        "version": "0.1.0",
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "uptime_seconds": round(time.monotonic() - APP_STARTED, 2),
        "python": platform.python_version(),
        "platform": platform.platform(),
        "disk_free_bytes": disk.free,
    }

@app.get("/api/workspace")
def workspace():
    return {
        "name": os.getenv("NEXUS_WORKSPACE_NAME", "NEXUS Workspace"),
        "status": "running",
        "session_minutes": int(os.getenv("NEXUS_SESSION_MINUTES", "280")),
        "uptime_seconds": round(time.monotonic() - APP_STARTED, 2),
    }

@app.get("/api/config")
def config():
    return {
        "product": "NEXUS",
        "preview_base_path": "/web/",
        "features": {
            "workspace_monitor": True,
            "package_installation": False,
            "terminal": False,
            "github_oauth": False,
            "visual_builder": False,
        },
    }

@app.get("/api/ready")
def ready():
    return JSONResponse({"ready": True})

# One origin serves both API and dashboard through the named Cloudflare Tunnel.
if DIST.is_dir():
    app.mount("/", StaticFiles(directory=DIST, html=True), name="dashboard")

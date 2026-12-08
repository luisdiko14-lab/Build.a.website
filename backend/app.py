from datetime import datetime, timezone
from pathlib import Path
import base64
import hashlib
import hmac
import json
import os
import platform
import secrets
import shutil
import time

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

APP_STARTED = time.monotonic()
ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
STAFF_COOKIE = "nexus_staff_session"
STAFF_SESSION_SECONDS = 8 * 60 * 60
_LOGIN_ATTEMPTS = {}
app = FastAPI(title="NEXUS Workspace API", version="0.2.0")

origins = [value.strip() for value in os.getenv("NEXUS_ALLOWED_ORIGINS", "").split(",") if value.strip()]
if origins:
    app.add_middleware(CORSMiddleware, allow_origins=origins, allow_credentials=True,
                       allow_methods=["GET", "POST"], allow_headers=["Authorization", "Content-Type"])

class StaffLogin(BaseModel):
    password: str = Field(min_length=1, max_length=512)

def _staff_secret():
    return os.getenv("STAFF_PASSWORD", "")

def _session_signature(payload: str) -> str:
    secret = _staff_secret()
    return hmac.new(secret.encode(), payload.encode(), hashlib.sha256).hexdigest()

def _staff_session_valid(request: Request) -> bool:
    secret = _staff_secret()
    if not secret:
        return False
    token = request.cookies.get(STAFF_COOKIE, "")
    try:
        payload, signature = token.split(".", 1)
        if not hmac.compare_digest(signature, _session_signature(payload)):
            return False
        data = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
        return data.get("role") == "staff" and int(data.get("exp", 0)) > int(time.time())
    except (ValueError, TypeError, json.JSONDecodeError):
        return False

@app.get("/api/health")
def health():
    disk = shutil.disk_usage(ROOT)
    return {"status": "ok", "service": "nexus-workspace", "version": "0.2.0",
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "uptime_seconds": round(time.monotonic() - APP_STARTED, 2),
            "python": platform.python_version(), "platform": platform.platform(),
            "disk_free_bytes": disk.free}

@app.get("/api/workspace")
def workspace():
    return {"name": os.getenv("NEXUS_WORKSPACE_NAME", "NEXUS Workspace"), "status": "running",
            "session_minutes": int(os.getenv("NEXUS_SESSION_MINUTES", "280")),
            "uptime_seconds": round(time.monotonic() - APP_STARTED, 2)}

@app.get("/api/config")
def config():
    return {"product": "NEXUS", "preview_base_path": "/web/",
            "features": {"workspace_monitor": True, "staff_auth": True,
                         "package_installation": False, "terminal": False,
                         "github_oauth": False, "visual_builder": False}}

@app.get("/api/auth/github/config")
def github_oauth_config(request: Request):
    scheme = request.headers.get("x-forwarded-proto", request.url.scheme).split(",")[0].strip()
    host = request.headers.get("x-forwarded-host", request.headers.get("host", request.url.netloc)).split(",")[0].strip()
    return {"client_id_configured": bool(os.getenv("GITHUB_CLIENT_ID")),
            "redirect_uri": f"{scheme}://{host}/api/auth/github/callback",
            "oauth_enabled": False}

@app.get("/api/auth/github/callback")
def github_oauth_not_configured():
    raise HTTPException(status_code=501, detail="GitHub OAuth callback will be enabled in the OAuth implementation phase.")

@app.post("/api/staff/login")
def staff_login(body: StaffLogin, request: Request, response: Response):
    expected = _staff_secret()
    if not expected:
        raise HTTPException(status_code=503, detail="Staff login is not configured. Add STAFF_PASSWORD to GitHub Actions secrets.")
    client = request.client.host if request.client else "unknown"
    now = time.time()
    attempts = [t for t in _LOGIN_ATTEMPTS.get(client, []) if now - t < 300]
    if len(attempts) >= 8:
        raise HTTPException(status_code=429, detail="Too many attempts. Wait five minutes and try again.")
    if not hmac.compare_digest(body.password.encode(), expected.encode()):
        attempts.append(now)
        _LOGIN_ATTEMPTS[client] = attempts
        raise HTTPException(status_code=401, detail="Incorrect staff password.")
    _LOGIN_ATTEMPTS.pop(client, None)
    payload = base64.urlsafe_b64encode(json.dumps(
        {"role": "staff", "exp": int(now) + STAFF_SESSION_SECONDS, "nonce": secrets.token_urlsafe(12)},
        separators=(",", ":")).encode()).decode().rstrip("=")
    signature = _session_signature(payload)
    secure = request.headers.get("x-forwarded-proto", request.url.scheme).split(",")[0].strip() == "https"
    response.set_cookie(STAFF_COOKIE, f"{payload}.{signature}", max_age=STAFF_SESSION_SECONDS,
                        httponly=True, secure=secure, samesite="strict", path="/")
    return {"authenticated": True, "expires_in": STAFF_SESSION_SECONDS}

@app.get("/api/staff/me")
def staff_me(request: Request):
    return {"authenticated": _staff_session_valid(request)}

@app.post("/api/staff/logout")
def staff_logout(response: Response):
    response.delete_cookie(STAFF_COOKIE, path="/", httponly=True, samesite="strict")
    return {"authenticated": False}

@app.get("/api/ready")
def ready():
    return JSONResponse({"ready": True})

if DIST.is_dir():
    app.mount("/", StaticFiles(directory=DIST, html=True), name="dashboard")

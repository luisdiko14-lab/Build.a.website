from datetime import datetime, timezone
from pathlib import Path
import base64
import hashlib
import hmac
import json
import os
import platform
import shlex
import subprocess
import re
import secrets
import shutil
import time
import urllib.error
import urllib.parse
import urllib.request

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

APP_STARTED = time.monotonic()
ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
STAFF_COOKIE = "nexus_staff_session"
GITHUB_COOKIE = "nexus_github_session"
STAFF_SESSION_SECONDS = 8 * 60 * 60
GITHUB_SESSION_SECONDS = 12 * 60 * 60
_LOGIN_ATTEMPTS = {}
_GITHUB_OAUTH = {"client_id": "", "client_secret": ""}
_GITHUB_STATES = {}
_GITHUB_TOKENS = {}
app = FastAPI(title="NEXUS Workspace API", version="0.3.0")

origins = [value.strip() for value in os.getenv("NEXUS_ALLOWED_ORIGINS", "").split(",") if value.strip()]
if origins:
    app.add_middleware(CORSMiddleware, allow_origins=origins, allow_credentials=True,
                       allow_methods=["GET", "POST"], allow_headers=["Authorization", "Content-Type"])

class StaffLogin(BaseModel):
    password: str = Field(min_length=1, max_length=512)

class GitHubOAuthCredentials(BaseModel):
    client_id: str = Field(min_length=1, max_length=256)
    client_secret: str = Field(min_length=1, max_length=512)

def _staff_secret():
    return os.getenv("STAFF_PASSWORD", "")

def _session_signature(payload: str) -> str:
    return hmac.new(_staff_secret().encode(), payload.encode(), hashlib.sha256).hexdigest()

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

def _github_redirect_uri(request: Request) -> str:
    scheme = request.headers.get("x-forwarded-proto", request.url.scheme).split(",")[0].strip()
    host = request.headers.get("x-forwarded-host", request.headers.get("host", request.url.netloc)).split(",")[0].strip()
    return f"{scheme}://{host}/api/auth/github/callback"

@app.get("/api/health")
def health():
    disk = shutil.disk_usage(ROOT)
    return {"status": "ok", "service": "nexus-workspace", "version": "0.3.0",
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
                         "package_installation": False, "terminal": "python-and-project-tools", "file_editor": True, "templates": True,
                         "github_oauth": True, "visual_builder": False}}

@app.get("/api/auth/github/config")
def github_oauth_config(request: Request):
    return {"client_id_configured": bool(_GITHUB_OAUTH["client_id"]),
            "client_secret_configured": bool(_GITHUB_OAUTH["client_secret"]),
            "redirect_uri": _github_redirect_uri(request),
            "oauth_enabled": bool(_GITHUB_OAUTH["client_id"] and _GITHUB_OAUTH["client_secret"])}

@app.post("/api/auth/github/config")
def save_github_oauth(body: GitHubOAuthCredentials):
    _GITHUB_OAUTH["client_id"] = body.client_id.strip()
    _GITHUB_OAUTH["client_secret"] = body.client_secret.strip()
    _GITHUB_STATES.clear()
    return {"saved": True, "client_id_configured": True, "client_secret_configured": True}

@app.get("/api/auth/github/start")
def github_oauth_start(request: Request):
    if not _GITHUB_OAUTH["client_id"] or not _GITHUB_OAUTH["client_secret"]:
        raise HTTPException(status_code=400, detail="Enter and save your GitHub OAuth Client ID and Client Secret first.")
    state = secrets.token_urlsafe(32)
    _GITHUB_STATES[state] = time.time() + 600
    params = urllib.parse.urlencode({"client_id": _GITHUB_OAUTH["client_id"],
        "redirect_uri": _github_redirect_uri(request), "scope": "read:user user:email repo", "state": state})
    return RedirectResponse("https://github.com/login/oauth/authorize?" + params, status_code=302)

@app.get("/api/auth/github/callback")
def github_oauth_callback(request: Request, code: str = "", state: str = ""):
    expiry = _GITHUB_STATES.pop(state, 0)
    if not state or expiry < time.time():
        raise HTTPException(status_code=400, detail="GitHub authorization state is missing or expired. Try connecting again.")
    if not code:
        raise HTTPException(status_code=400, detail="GitHub did not return an authorization code.")
    payload = urllib.parse.urlencode({"client_id": _GITHUB_OAUTH["client_id"],
        "client_secret": _GITHUB_OAUTH["client_secret"], "code": code,
        "redirect_uri": _github_redirect_uri(request), "state": state}).encode()
    req = urllib.request.Request("https://github.com/login/oauth/access_token", data=payload,
        headers={"Accept": "application/json", "User-Agent": "NEXUS-Workspace"})
    try:
        with urllib.request.urlopen(req, timeout=20) as response:
            token_data = json.loads(response.read().decode())
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
        raise HTTPException(status_code=502, detail="GitHub token exchange failed.") from exc
    token = token_data.get("access_token")
    if not token:
        raise HTTPException(status_code=400, detail=token_data.get("error_description", "GitHub did not issue an access token."))
    session_id = secrets.token_urlsafe(32)
    _GITHUB_TOKENS[session_id] = {"token": token, "expires": time.time() + GITHUB_SESSION_SECONDS}
    secure = request.headers.get("x-forwarded-proto", request.url.scheme).split(",")[0].strip() == "https"
    response = RedirectResponse("/?github=connected", status_code=303)
    response.set_cookie(GITHUB_COOKIE, session_id, max_age=GITHUB_SESSION_SECONDS,
        httponly=True, secure=secure, samesite="lax", path="/")
    return response


class GitHubTokenLogin(BaseModel):
    token: str = Field(min_length=20, max_length=512)

@app.post("/api/auth/github/token")
def github_token_login(body: GitHubTokenLogin, request: Request, response: Response):
    token = body.token.strip()
    req = urllib.request.Request("https://api.github.com/user",
        headers={"Authorization": f"Bearer {token}", "Accept": "application/vnd.github+json",
                 "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "NEXUS-Workspace"})
    try:
        with urllib.request.urlopen(req, timeout=20) as upstream:
            user = json.loads(upstream.read().decode())
    except urllib.error.HTTPError as exc:
        if exc.code in (401, 403):
            raise HTTPException(status_code=401, detail="GitHub rejected this token. Check that it is valid and has repository Contents read/write permission.") from exc
        raise HTTPException(status_code=502, detail="GitHub token validation failed.") from exc
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
        raise HTTPException(status_code=502, detail="Could not validate the GitHub token.") from exc
    session_id = secrets.token_urlsafe(32)
    _GITHUB_TOKENS[session_id] = {"token": token, "expires": time.time() + GITHUB_SESSION_SECONDS,
                                  "login": user.get("login"), "auth_method": "personal_access_token"}
    secure = request.headers.get("x-forwarded-proto", request.url.scheme).split(",")[0].strip() == "https"
    response.set_cookie(GITHUB_COOKIE, session_id, max_age=GITHUB_SESSION_SECONDS,
        httponly=True, secure=secure, samesite="lax", path="/")
    return {"connected": True, "login": user.get("login"), "name": user.get("name"),
            "auth_method": "personal_access_token"}

@app.get("/api/auth/github/me")
def github_oauth_me(request: Request):
    session_id = request.cookies.get(GITHUB_COOKIE, "")
    session = _GITHUB_TOKENS.get(session_id)
    if not session or session["expires"] < time.time():
        _GITHUB_TOKENS.pop(session_id, None)
        return {"connected": False}
    req = urllib.request.Request("https://api.github.com/user",
        headers={"Authorization": f"Bearer {session['token']}", "Accept": "application/vnd.github+json",
                 "User-Agent": "NEXUS-Workspace"})
    try:
        with urllib.request.urlopen(req, timeout=15) as response:
            user = json.loads(response.read().decode())
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
        raise HTTPException(status_code=502, detail="Could not verify the GitHub session.") from exc
    return {"connected": True, "login": user.get("login"), "name": user.get("name"), "auth_method": session.get("auth_method", "oauth") }

@app.post("/api/auth/github/disconnect")
def github_oauth_disconnect(request: Request, response: Response):
    _GITHUB_TOKENS.pop(request.cookies.get(GITHUB_COOKIE, ""), None)
    response.delete_cookie(GITHUB_COOKIE, path="/", httponly=True, samesite="lax")
    return {"connected": False}


class GitHubPushRequest(BaseModel):
    owner: str = Field(min_length=1, max_length=100)
    repo: str = Field(min_length=1, max_length=100)
    branch: str = Field(min_length=1, max_length=120)
    commit_message: str = Field(min_length=1, max_length=200)
    files: dict[str, str]

def _github_api(token: str, method: str, path: str, payload=None):
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request("https://api.github.com" + path, data=data, method=method,
        headers={"Authorization": f"Bearer {token}", "Accept": "application/vnd.github+json",
                 "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "NEXUS-Workspace",
                 "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=30) as response:
            raw = response.read().decode()
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as exc:
        try:
            detail = json.loads(exc.read().decode()).get("message", "GitHub API request failed.")
        except (ValueError, UnicodeDecodeError):
            detail = "GitHub API request failed."
        if exc.code == 401:
            raise HTTPException(status_code=401, detail="GitHub authorization expired. Reconnect your account.") from exc
        if exc.code == 403:
            raise HTTPException(status_code=403, detail="GitHub denied this operation. Check that your account has write access and approve the repository permission.") from exc
        if exc.code == 404:
            raise HTTPException(status_code=404, detail="Repository or branch was not found, or your account cannot access it.") from exc
        raise HTTPException(status_code=502, detail=f"GitHub API error ({exc.code}): {detail}") from exc
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
        raise HTTPException(status_code=502, detail="Could not reach GitHub. Try again.") from exc

@app.get("/api/github/repositories")
def github_repositories(request: Request):
    session = _GITHUB_TOKENS.get(request.cookies.get(GITHUB_COOKIE, ""))
    if not session or session.get("expires", 0) < time.time():
        raise HTTPException(status_code=401, detail="Connect GitHub before selecting a repository.")
    repos = _github_api(session["token"], "GET", "/user/repos?per_page=100&sort=updated&affiliation=owner,collaborator,organization_member")
    return {"repositories": [{"full_name": item["full_name"], "default_branch": item.get("default_branch", "main"),
        "permissions": item.get("permissions", {})} for item in repos if item.get("permissions", {}).get("push")]}

@app.post("/api/github/push")
def github_push(body: GitHubPushRequest, request: Request):
    session = _GITHUB_TOKENS.get(request.cookies.get(GITHUB_COOKIE, ""))
    if not session or session.get("expires", 0) < time.time():
        raise HTTPException(status_code=401, detail="Connect GitHub with an account that has repository write access.")
    owner = body.owner.strip()
    repo = body.repo.strip()
    branch = body.branch.strip()
    if not re.fullmatch(r"[A-Za-z0-9_.-]+", owner) or not re.fullmatch(r"[A-Za-z0-9_.-]+", repo):
        raise HTTPException(status_code=400, detail="Enter a valid GitHub owner and repository name.")
    if not re.fullmatch(r"[A-Za-z0-9._/-]+", branch) or branch.startswith("/") or branch.endswith("/") or ".." in branch or "//" in branch:
        raise HTTPException(status_code=400, detail="Enter a valid branch name.")
    if not body.files or len(body.files) > 250:
        raise HTTPException(status_code=400, detail="A project must contain between 1 and 250 files.")
    tree_entries = []
    for name, content in body.files.items():
        path = name.replace("\\", "/")
        parts = path.split("/")
        if not path or path.startswith("/") or any(part in {"", ".", "..", ".git"} for part in parts):
            raise HTTPException(status_code=400, detail=f"Unsafe project file path: {name}")
        if not isinstance(content, str) or len(content.encode("utf-8")) > MAX_FILE_BYTES:
            raise HTTPException(status_code=413, detail=f"File is too large or invalid: {name}")
        tree_entries.append({"path": path, "mode": "100644", "type": "blob",
                             "content": content})
    token = session["token"]
    repository = _github_api(token, "GET", f"/repos/{owner}/{repo}")
    if not repository.get("permissions", {}).get("push"):
        raise HTTPException(status_code=403, detail="This GitHub account does not have push permission for that repository.")
    try:
        ref = _github_api(token, "GET", f"/repos/{owner}/{repo}/git/ref/heads/{urllib.parse.quote(branch, safe='/')}")
        parent_sha = ref["object"]["sha"]
    except HTTPException as exc:
        if exc.status_code != 404:
            raise
        default_branch = repository.get("default_branch") or "main"
        base_ref = _github_api(token, "GET", f"/repos/{owner}/{repo}/git/ref/heads/{urllib.parse.quote(default_branch, safe='/')}")
        parent_sha = base_ref["object"]["sha"]
        _github_api(token, "POST", f"/repos/{owner}/{repo}/git/refs",
                    {"ref": "refs/heads/" + branch, "sha": parent_sha})
    parent_commit = _github_api(token, "GET", f"/repos/{owner}/{repo}/git/commits/{parent_sha}")
    tree = _github_api(token, "POST", f"/repos/{owner}/{repo}/git/trees",
                       {"base_tree": parent_commit["tree"]["sha"], "tree": tree_entries})
    commit = _github_api(token, "POST", f"/repos/{owner}/{repo}/git/commits",
                         {"message": body.commit_message.strip(), "tree": tree["sha"], "parents": [parent_sha]})
    _github_api(token, "PATCH", f"/repos/{owner}/{repo}/git/refs/heads/{urllib.parse.quote(branch, safe='/')}",
                {"sha": commit["sha"], "force": False})
    return {"pushed": True, "repository": f"{owner}/{repo}", "branch": branch,
            "commit_sha": commit["sha"], "commit_url": commit.get("html_url"),
            "files_pushed": len(tree_entries)}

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


WORKSPACES = Path(os.getenv("NEXUS_WORKSPACES", "/tmp/nexus-workspaces")).resolve()
WORKSPACES.mkdir(parents=True, exist_ok=True)
MAX_FILE_BYTES = 1_000_000
# Commands run without a shell. Python packages are installed into each project's
# own virtual environment so one project cannot overwrite another project's packages.
ALLOWED_TERMINAL = {"pwd", "ls", "tree", "cat", "head", "tail", "python", "python3", "pip", "pip3"}
TERMINAL_LOCK_SECONDS = 60
_TERMINAL_LOCKOUTS = {}
_DANGEROUS_TERMINAL_PATTERNS = [
    re.compile(r"(^|[;&|\s])rm\s+.*(?:--no-preserve-root|(?:^|\s)/(?:\s|$))", re.I),
    re.compile(r"(^|[;&|\s])rm\s+-(?:[a-z]*r[a-z]*f|[a-z]*f[a-z]*r)\b", re.I),
    re.compile(r"(^|[;&|\s])(sudo|su|doas)\b", re.I),
    re.compile(r"(^|[;&|\s])(mkfs(?:\.[a-z0-9]+)?|fdisk|parted|dd|shred|wipefs|shutdown|reboot|poweroff|halt)\b", re.I),
]

def _terminal_actor_key(request: Request) -> str:
    staff_cookie = request.cookies.get(STAFF_COOKIE, "")
    github_cookie = request.cookies.get(GITHUB_COOKIE, "")
    identity = ("staff:" + staff_cookie) if staff_cookie else ("github:" + github_cookie)
    return hashlib.sha256(identity.encode()).hexdigest()

def _terminal_lock_remaining(actor: str) -> int:
    until = _TERMINAL_LOCKOUTS.get(actor, 0)
    remaining = max(0, int(until - time.time() + 0.999))
    if not remaining:
        _TERMINAL_LOCKOUTS.pop(actor, None)
    return remaining

def _is_dangerous_terminal_command(command: str) -> bool:
    normalized = command.lower().replace(chr(92), "/")
    normalized = re.sub(r"[\"\x27]+", "", normalized)
    normalized = re.sub(r"\s+", " ", normalized).strip()
    return any(pattern.search(normalized) for pattern in _DANGEROUS_TERMINAL_PATTERNS)

class FileWrite(BaseModel):
    project: str = Field(min_length=1, max_length=80)
    path: str = Field(min_length=1, max_length=240)
    content: str = Field(max_length=1_000_000)

class TerminalCommand(BaseModel):
    project: str = Field(min_length=1, max_length=80)
    command: str = Field(min_length=1, max_length=1000)

def _workspace_access(request: Request):
    if _staff_session_valid(request):
        return
    session_id = request.cookies.get(GITHUB_COOKIE, "")
    session = _GITHUB_TOKENS.get(session_id)
    if not session or session.get("expires", 0) < time.time():
        raise HTTPException(status_code=401, detail="Connect GitHub or sign in as staff to use workspace files and terminal.")

def _project_dir(name: str) -> Path:
    slug = re.sub(r"[^a-zA-Z0-9._-]+", "-", name).strip(".-")[:60]
    if not slug:
        raise HTTPException(status_code=400, detail="Invalid project name.")
    path = (WORKSPACES / slug).resolve()
    if WORKSPACES not in path.parents:
        raise HTTPException(status_code=400, detail="Invalid project path.")
    path.mkdir(parents=True, exist_ok=True)
    return path

def _safe_file(root: Path, relative: str) -> Path:
    path = (root / relative).resolve()
    if path != root and root not in path.parents:
        raise HTTPException(status_code=400, detail="Path must stay inside this project.")
    return path

@app.get("/api/workspace/files")
def workspace_files(request: Request, project: str = "default"):
    _workspace_access(request)
    root = _project_dir(project)
    files = []
    for path in root.rglob("*"):
        if path.is_file() and not any(part in {".git", "node_modules", ".venv"} for part in path.parts):
            files.append({"path": path.relative_to(root).as_posix(), "size": path.stat().st_size})
    return {"files": sorted(files, key=lambda item: item["path"])}

@app.get("/api/workspace/file")
def workspace_read_file(request: Request, project: str = "default", path: str = "index.html"):
    _workspace_access(request)
    target = _safe_file(_project_dir(project), path)
    if not target.is_file():
        raise HTTPException(status_code=404, detail="File not found.")
    if target.stat().st_size > MAX_FILE_BYTES:
        raise HTTPException(status_code=413, detail="File is too large for the browser editor.")
    try:
        return {"path": path, "content": target.read_text(encoding="utf-8")}
    except UnicodeDecodeError as exc:
        raise HTTPException(status_code=415, detail="This file is binary and cannot be edited as text.") from exc

@app.put("/api/workspace/file")
def workspace_write_file(body: FileWrite, request: Request):
    _workspace_access(request)
    target = _safe_file(_project_dir(body.project), body.path)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(body.content, encoding="utf-8")
    return {"saved": True, "path": body.path, "bytes": target.stat().st_size}

@app.post("/api/workspace/terminal")
def workspace_terminal(body: TerminalCommand, request: Request):
    _workspace_access(request)
    actor = _terminal_actor_key(request)
    remaining = _terminal_lock_remaining(actor)
    if remaining:
        return JSONResponse(status_code=429, content={"detail": "Terminal temporarily locked after a dangerous command attempt.", "lockout_seconds": remaining})
    if _is_dangerous_terminal_command(body.command):
        _TERMINAL_LOCKOUTS[actor] = time.time() + TERMINAL_LOCK_SECONDS
        return JSONResponse(status_code=403, content={"detail": "Dangerous command blocked before execution. Your terminal is locked for 60 seconds. Reason: attempted destructive or system-level command.", "lockout_seconds": TERMINAL_LOCK_SECONDS})
    try:
        args = shlex.split(body.command)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Invalid command quoting.") from exc
    if not args or args[0] not in ALLOWED_TERMINAL:
        raise HTTPException(status_code=403, detail="Command not allowed. Available: ls, pwd, tree, cat, head, tail, python, python3, pip, pip3.")
    if any(token in body.command for token in (";", "&&", "||", "|", ">", "<", "`", "$(", "\\n")):
        raise HTTPException(status_code=400, detail="Shell operators are disabled. Run one command at a time.")
    root = _project_dir(body.project)
    venv = root / ".venv"
    python_bin = venv / "bin" / "python"
    pip_bin = venv / "bin" / "pip"
    try:
        if args[0] in {"pip", "pip3"}:
            if len(args) < 2 or args[1] not in {"install", "list", "show", "freeze", "check"}:
                raise HTTPException(status_code=403, detail="pip only allows install, list, show, freeze, and check.")
            if not venv.exists():
                setup = subprocess.run([os.getenv("PYTHON", "python3"), "-m", "venv", str(venv)],
                    cwd=root, capture_output=True, text=True, timeout=60)
                if setup.returncode:
                    raise HTTPException(status_code=500, detail="Could not create this project's Python environment: " + (setup.stderr[-2000:] or "venv setup failed"))
            args = [str(pip_bin)] + args[1:]
        elif args[0] in {"python", "python3"}:
            if len(args) > 1 and args[1] == "-m" and len(args) > 2 and args[2] == "pip":
                if len(args) < 4 or args[3] not in {"install", "list", "show", "freeze", "check"}:
                    raise HTTPException(status_code=403, detail="python -m pip only allows install, list, show, freeze, and check.")
                if not venv.exists():
                    setup = subprocess.run([os.getenv("PYTHON", "python3"), "-m", "venv", str(venv)],
                        cwd=root, capture_output=True, text=True, timeout=60)
                    if setup.returncode:
                        raise HTTPException(status_code=500, detail="Could not create this project's Python environment.")
                args = [str(python_bin), "-m", "pip"] + args[3:]
            else:
                if len(args) > 1 and args[1].startswith("-") and args[1] not in {"--version", "-V"}:
                    raise HTTPException(status_code=403, detail="Run a Python file (for example: python app.py). Inline code and interpreter flags are disabled.")
                if not venv.exists():
                    setup = subprocess.run([os.getenv("PYTHON", "python3"), "-m", "venv", str(venv)],
                        cwd=root, capture_output=True, text=True, timeout=60)
                    if setup.returncode:
                        raise HTTPException(status_code=500, detail="Could not create this project's Python environment.")
                if len(args) > 1 and not args[1].startswith("-"):
                    script = _safe_file(root, args[1])
                    if not script.is_file():
                        raise HTTPException(status_code=404, detail="Python file not found in this project.")
                    args = [str(python_bin), str(script)] + args[2:]
                else:
                    args = [str(python_bin)] + args[1:]
        else:
            pass
        try:
            result = subprocess.run(args, cwd=root, capture_output=True, text=True, timeout=180,
                                    env={"PATH": str(venv / "bin") + os.pathsep + os.environ.get("PATH", ""),
                                         "HOME": str(root), "VIRTUAL_ENV": str(venv),
                                         "PYTHONPATH": str(root / ".nexus-packages"),
                                         "LANG": "C.UTF-8", "CI": "1", "PIP_DISABLE_PIP_VERSION_CHECK": "1",
                                         "PIP_NO_INPUT": "1"})
        except subprocess.TimeoutExpired:
            raise HTTPException(status_code=408, detail="Command exceeded the 180-second limit.")
        output = (result.stdout + result.stderr).strip()
        if len(output) > 20000:
            output = output[-20000:]
        return {"exit_code": result.returncode, "output": output or "(no output)"}
    except subprocess.TimeoutExpired:
        raise HTTPException(status_code=408, detail="Command exceeded the 180-second limit.")
    except FileNotFoundError:
        raise HTTPException(status_code=400, detail=f"Command not installed: {args[0]}")

@app.get("/api/ready")
def ready():
    return JSONResponse({"ready": True})

if DIST.is_dir():
    app.mount("/", StaticFiles(directory=DIST, html=True), name="dashboard")

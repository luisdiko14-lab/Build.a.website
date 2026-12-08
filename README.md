# NEXUS

**CREATE. BUILD. DEPLOY.**

NEXUS is a website creation platform combining a visual builder, full code editor, package installation, GitHub integration, collaboration and publishing.

## Current foundation

- React + Vite dashboard with a dark Liquid Glass-inspired interface
- FastAPI workspace health and configuration endpoints
- Manually dispatched GitHub Actions workspace workflow
- 280-minute workspace session target
- Dependency cache foundation
- Named Cloudflare Tunnel startup
- Workspace log artifact collection
- Frontend and backend CI checks

## Run locally

Requirements: Node.js 22+ and Python 3.12+.

\`\`\`bash
npm install
npm run build
python -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt
uvicorn app:app --app-dir backend --reload --host 0.0.0.0 --port 8000
\`\`\`

The dashboard and API are served from the same origin after building the frontend.

## GitHub Actions workspace setup

1. Create a named Cloudflare Tunnel.
2. Configure its public hostname service to \`http://localhost:8000\`.
3. Add the tunnel token as the repository Actions secret \`CLOUDFLARE_TUNNEL_TOKEN\`.
4. Merge the platform foundation into \`main\`.
5. Open Actions → NEXUS Cloud Workspace → Run workflow.

The hostname remains stable when the same named Tunnel is reused. The workspace is reachable only while its Actions runner and Tunnel are running.

## Security and repository rules

- Never commit secrets.
- Never expose GitHub or Cloudflare credentials to browser code or user project processes.
- User-supplied terminal commands and package lifecycle scripts must run in isolated project environments before multi-user public launch.
- The platform repository's \`main\` branch is reserved for NEXUS platform code. Website projects must be pushed to separate website branches.
- This first workspace is a foundation, not yet a secure multi-tenant execution environment.

## Planned modules

GitHub OAuth, persistent project records, isolated terminal execution, seven package managers, visual builder, collaboration, templates, GitHub repository operations and Cloudflare/GitHub Pages deployments.


## Phase 2 setup: staff access and Cloudflare Tunnel

Add these repository Actions secrets:

- \`STAFF_PASSWORD\`: the password used by the NEXUS Staff tab. It is checked only by the FastAPI server and is never sent to the browser except as the login request.
- \`TUNNEL_ID\`: the ID of the named Cloudflare Tunnel reserved for NEXUS.
- \`TUNNEL_SECRET\`: the connector token for that named Tunnel (Cloudflare Zero Trust → Networks → Tunnels → select your tunnel → Configure → Install connector).
- \`GITHUB_CLIENT_ID\`: optional at this stage; used to show whether the OAuth client ID has been configured. Do not add the OAuth client secret to frontend code.

The workflow installs \`cloudflared\` using Cloudflare's signed APT repository, then runs the named tunnel using \`TUNNEL_SECRET\`. \`TUNNEL_ID\` identifies the reserved tunnel for setup/verification; the token is the credential used by \`cloudflared tunnel run\`. On an ephemeral Actions runner, run the connector as a foreground/background process rather than installing a system service.

Set the named Tunnel's public hostname to the same reserved hostname and route it to \`http://localhost:8000\`. Reusing the same Tunnel and hostname preserves the URL across workflow runs; it does not keep the site online when the Actions runner is stopped.

### GitHub OAuth callback URL

Open NEXUS → Settings → GitHub OAuth setup. Copy the displayed callback URL and paste it into the GitHub OAuth App's **Authorization callback URL** field. It is calculated from the actual NEXUS hostname, so configure the reserved Cloudflare hostname first. The callback handler is intentionally not activated until the OAuth code-exchange flow is implemented.

### Staff tab

Open NEXUS → Staff and enter the password stored in \`STAFF_PASSWORD\`. Successful login creates an eight-hour HttpOnly, SameSite=Strict signed session cookie. The staff password is never embedded in the frontend bundle. Rate limiting is currently per-process and should be replaced with shared persistent rate limiting before scaling to multiple workers.

## Run Web workflow

The dedicated **Run Web** workflow is at `.github/workflows/run-web.yml`.

After the Phase 2 pull request is merged into the default branch:

1. Open the repository's **Actions** tab.
2. Select **Run Web** in the workflow list.
3. Select **Run workflow**, enter a workspace name and dispatch.
4. Open the reserved Cloudflare hostname configured for the named Tunnel.

Required repository Actions secrets: `TUNNEL_ID`, `TUNNEL_SECRET`, and `STAFF_PASSWORD`. `GITHUB_CLIENT_ID` is optional until GitHub OAuth is activated. The workflow builds the Vite frontend, starts FastAPI, connects the same reserved named Tunnel, monitors the web server, and uploads logs after the session. The URL remains the same across runs, but the web app is online only while the Actions runner is active.

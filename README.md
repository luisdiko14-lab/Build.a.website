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

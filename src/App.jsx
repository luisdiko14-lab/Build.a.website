import { useEffect, useMemo, useState } from 'react';
import {
  Activity, ArrowUpRight, Bell, Blocks, Box, Check, ChevronDown, CircleHelp,
  Cloud, Code2, Command, FolderKanban, Gauge, Github, Globe2, HardDrive,
  LayoutDashboard, LifeBuoy, Plus, Search, Settings, Sparkles, Terminal,
  UploadCloud, Users, Zap, Clock3, ExternalLink, Menu, X
} from 'lucide-react';

const initialProjects = [
  { id: 1, name: 'Nexus Studio', kind: 'React · Vite', status: 'Draft', updated: 'Just now', color: 'violet', icon: '✦' },
  { id: 2, name: 'Orbit Commerce', kind: 'HTML · CSS · JS', status: 'Published', updated: '2 hours ago', color: 'blue', icon: '◈' },
  { id: 3, name: 'Personal Portfolio', kind: 'React · Vite', status: 'Draft', updated: 'Yesterday', color: 'orange', icon: '◉' }
];

const nav = [
  { title: 'Workspace', items: [
    ['Overview', LayoutDashboard], ['Projects', FolderKanban], ['Templates', Blocks], ['Deployments', UploadCloud]
  ]},
  { title: 'Manage', items: [
    ['Team', Users], ['Domains', Globe2], ['Settings', Settings], ['Staff', LifeBuoy]
  ]}
];

function SettingsPanel() {
  const redirectUrl = `${window.location.origin}/api/auth/github/callback`;
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(redirectUrl); setCopied(true); }
    catch { setCopied(false); }
  };
  return <section className="panel settings-panel">
    <div className="panel-heading"><div><h3>GitHub OAuth setup</h3><p>Use this exact URL in your GitHub OAuth App.</p></div><Github size={18}/></div>
    <div className="oauth-url"><code>{redirectUrl}</code><button className="icon-text-btn" onClick={copy}><Check size={14}/>{copied ? 'Copied' : 'Copy URL'}</button></div>
    <div className="settings-note"><strong>Homepage URL</strong><code>{window.location.origin}</code></div>
    <p className="settings-help">GitHub → Settings → Developer settings → OAuth Apps → Authorization callback URL. The callback route will be enabled when OAuth credentials and the server-side code-exchange module are configured. Never put the OAuth client secret in frontend code.</p>
  </section>;
}

function StaffPanel() {
  const [password, setPassword] = useState('');
  const [status, setStatus] = useState('checking');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const refresh = async () => {
    try {
      const r = await fetch('/api/staff/me', { credentials: 'same-origin' });
      const d = await r.json();
      setStatus(d.authenticated ? 'authenticated' : 'locked');
    } catch { setStatus('unavailable'); }
  };
  useEffect(() => { refresh(); }, []);
  const login = async (e) => {
    e.preventDefault(); setBusy(true); setMessage('');
    try {
      const r = await fetch('/api/staff/login', { method: 'POST', headers: {'Content-Type':'application/json'}, credentials: 'same-origin', body: JSON.stringify({password}) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.detail || 'Staff sign-in failed');
      setPassword(''); setStatus('authenticated'); setMessage('Staff access granted.');
    } catch (err) { setMessage(err.message); }
    finally { setBusy(false); }
  };
  const logout = async () => {
    await fetch('/api/staff/logout', {method:'POST', credentials:'same-origin'});
    setStatus('locked'); setMessage('Signed out.');
  };
  return <section className="panel staff-panel">
    <div className="panel-heading"><div><h3>Staff access</h3><p>Restricted NEXUS administration area.</p></div><LifeBuoy size={18}/></div>
    {status === 'authenticated' ? <div className="staff-success"><strong>You're signed in as staff.</strong><p>Staff-only tools will appear here as they are implemented.</p><button className="hero-secondary" onClick={logout}>Sign out</button></div> :
      <form className="staff-login" onSubmit={login}><label htmlFor="staff-password">Staff password</label><input id="staff-password" type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Enter staff password" required/><button className="primary-btn" disabled={busy || status === 'unavailable'}>{busy ? 'Checking…' : 'Unlock staff area'}</button></form>}
    {status === 'unavailable' && <p className="settings-help">Staff authentication API is unavailable.</p>}
    {message && <p className="settings-help" role="status">{message}</p>}
  </section>;
}

function App() {
  const [active, setActive] = useState('Overview');
  const [projects, setProjects] = useState(initialProjects);
  const [query, setQuery] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [workspace, setWorkspace] = useState({ state: 'Checking', url: '', runId: null, updated: null });
  const [apiState, setApiState] = useState('Checking');

  useEffect(() => {
    let live = true;
    const check = async () => {
      try {
        const response = await fetch('/api/health', { cache: 'no-store' });
        if (!response.ok) throw new Error('API unavailable');
        const data = await response.json();
        if (live) { setApiState('Connected'); setWorkspace(v => ({ ...v, state: 'Ready', updated: data.timestamp })); }
      } catch {
        if (live) { setApiState('Offline'); setWorkspace(v => ({ ...v, state: 'Not connected' })); }
      }
    };
    check();
    const timer = setInterval(check, 15000);
    return () => { live = false; clearInterval(timer); };
  }, []);

  const filtered = useMemo(() => projects.filter(p => p.name.toLowerCase().includes(query.toLowerCase())), [projects, query]);
  const createProject = () => {
    const name = window.prompt('What is your new website called?');
    if (!name?.trim()) return;
    setProjects(items => [{ id: Date.now(), name: name.trim(), kind: 'HTML · CSS · JS', status: 'Draft', updated: 'Just now', color: 'violet', icon: '✦' }, ...items]);
    setActive('Projects');
  };

  return <div className="app-shell">
    <aside className={`sidebar ${menuOpen ? 'sidebar-open' : ''}`}>
      <div className="brand"><div className="brand-mark"><Command size={19}/></div><span>NEXUS</span><span className="brand-beta">BETA</span><button className="icon-btn mobile-close" onClick={() => setMenuOpen(false)}><X size={18}/></button></div>
      <button className="workspace-switch"><div className="workspace-avatar">L</div><div className="workspace-copy"><strong>Personal workspace</strong><small>Free workspace</small></div><ChevronDown size={15}/></button>
      <div className="nav-groups">{nav.map(group => <div className="nav-group" key={group.title}><div className="nav-label">{group.title}</div>{group.items.map(([label, Icon]) => <button key={label} className={`nav-item ${active === label ? 'active' : ''}`} onClick={() => { setActive(label); setMenuOpen(false); }}><Icon size={17}/><span>{label}</span>{label === 'Deployments' && <span className="nav-count">0</span>}</button>)}</div>)}</div>
      <div className="sidebar-bottom">
        <div className="workspace-mini"><div className="mini-top"><span className="pulse-dot"/><span>Workspace status</span><span className="mini-status">{workspace.state}</span></div><div className="mini-line"><span style={{width: apiState === 'Connected' ? '100%' : '12%'}}/></div><small>{apiState === 'Connected' ? 'Control API reachable' : 'Waiting for workspace API'}</small></div>
        <button className="nav-item"><CircleHelp size={17}/><span>Help & support</span></button>
        <div className="profile"><div className="profile-avatar">L</div><div className="profile-copy"><strong>Local preview</strong><small>Connect GitHub to begin</small></div><Settings size={16}/></div>
      </div>
    </aside>

    <main className="main-area">
      <header className="topbar"><div className="top-left"><button className="icon-btn mobile-menu" onClick={() => setMenuOpen(true)}><Menu size={19}/></button><div className="breadcrumb">Workspace <span>/</span> <strong>{active}</strong></div></div><div className="top-actions"><div className="search-box"><Search size={16}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search projects..." /><kbd>⌘ K</kbd></div><button className="icon-btn notification"><Bell size={18}/><i/></button><div className="top-avatar">L</div></div></header>
      <div className="page-content">
        <section className="welcome-row"><div><div className="eyebrow"><Sparkles size={14}/> YOUR CREATIVE WORKSPACE</div><h1>{active === 'Overview' ? 'Good things start here.' : active}</h1><p>{active === 'Overview' ? 'Everything you need to create, build and ship your next idea.' : `Manage your NEXUS ${active.toLowerCase()}.`}</p></div><button className="primary-btn" onClick={createProject}><Plus size={17}/> New project</button></section>

        {active === 'Settings' && <SettingsPanel/>}
        {active === 'Staff' && <StaffPanel/>}
        <div style={{ display: active === 'Settings' || active === 'Staff' ? 'none' : 'contents' }}>
        <section className="hero-card"><div className="hero-glow glow-one"/><div className="hero-glow glow-two"/><div className="hero-content"><div className="hero-pill"><span className="pill-spark">✦</span> THE NEXT GENERATION WEB WORKSPACE</div><h2>From first idea<br/>to <span>live website.</span></h2><p>Design visually. Edit every line. Collaborate in real time.<br className="desktop-break"/> Deploy when you're ready.</p><div className="hero-buttons"><button className="hero-primary" onClick={createProject}>Create your first site <ArrowUpRight size={16}/></button><button className="hero-secondary" onClick={() => setActive('Templates')}>Explore templates</button></div></div><div className="hero-art" aria-hidden="true"><div className="orbit orbit-a"/><div className="orbit orbit-b"/><div className="orbit-core"><Command size={42}/></div><div className="float-card float-code"><Code2 size={15}/><span>Clean code</span><Check size={14}/></div><div className="float-card float-cloud"><Cloud size={16}/><span>Ready to deploy</span></div><div className="float-card float-speed"><Zap size={15}/><span>Live preview</span></div></div><div className="hero-foot"><span><Check size={14}/> Visual + code editor</span><span><Check size={14}/> GitHub-powered saving</span><span><Check size={14}/> Cloud deployments</span></div></section>

        <section className="section-heading"><div><h3>Your workspace</h3><p>A quick look at your projects and infrastructure.</p></div><button className="text-btn" onClick={() => setActive('Projects')}>View all projects <ArrowUpRight size={15}/></button></section>
        <div className="stats-grid"><div className="stat-card"><div className="stat-icon purple"><FolderKanban size={18}/></div><div className="stat-label">Total projects</div><div className="stat-value">{projects.length}<span> projects</span></div><div className="stat-note">Ready for your next idea</div></div><div className="stat-card"><div className="stat-icon cyan"><Globe2 size={18}/></div><div className="stat-label">Published websites</div><div className="stat-value">0<span> live</span></div><div className="stat-note">Your launches will show here</div></div><div className="stat-card"><div className="stat-icon green"><Activity size={18}/></div><div className="stat-label">Workspace API</div><div className="stat-value api-value">{apiState}<span/></div><div className="stat-note">{apiState === 'Connected' ? 'Backend health check passed' : 'Start the Actions workspace to connect'}</div></div><div className="stat-card"><div className="stat-icon orange"><Clock3 size={18}/></div><div className="stat-label">Session length</div><div className="stat-value">280<span> min</span></div><div className="stat-note">Manual workflow dispatch</div></div></div>

        <section className="section-heading projects-heading"><div><h3>Recent projects</h3><p>Pick up where you left off.</p></div><button className="icon-text-btn" onClick={createProject}><Plus size={16}/> Add project</button></section>
        <div className="projects-grid">{filtered.map(project => <article className="project-card" key={project.id}><div className={`project-thumb thumb-${project.color}`}><div className="thumb-window"><div className="window-dots"><i/><i/><i/></div><div className="thumb-layout"><div/><div/><div/><div/></div></div><span className="project-glyph">{project.icon}</span></div><div className="project-info"><div className="project-title-row"><h4>{project.name}</h4><button className="icon-btn tiny"><ArrowUpRight size={15}/></button></div><div className="project-meta">{project.kind}</div><div className="project-bottom"><span className={`status ${project.status === 'Published' ? 'published' : ''}`}><i/>{project.status}</span><span>{project.updated}</span></div></div></article>)}
          <button className="new-project-card" onClick={createProject}><div className="new-plus"><Plus size={21}/></div><strong>Start something new</strong><span>Blank project or template</span></button>
        </div>

        <section className="bottom-grid"><div className="panel"><div className="panel-heading"><div><h3>Quick start</h3><p>Jump straight into building.</p></div><Sparkles size={17}/></div><div className="quick-list"><button onClick={createProject}><div className="quick-icon"><Plus size={17}/></div><span><strong>Create a blank project</strong><small>Start with a clean canvas</small></span><ArrowUpRight size={15}/></button><button onClick={() => setActive('Templates')}><div className="quick-icon"><Blocks size={17}/></div><span><strong>Browse templates</strong><small>Find a head start for your site</small></span><ArrowUpRight size={15}/></button><button onClick={() => setActive('Settings')}><div className="quick-icon"><Github size={17}/></div><span><strong>Connect GitHub</strong><small>Link repositories and save your work</small></span><ArrowUpRight size={15}/></button></div></div><div className="panel activity-panel"><div className="panel-heading"><div><h3>Activity</h3><p>Your latest workspace events.</p></div><Activity size={17}/></div><div className="empty-activity"><div className="activity-orb"><Activity size={21}/></div><strong>It's quiet in here</strong><span>Your project activity will appear here as you build.</span></div></div></section>
        </div>
        <footer><span>© 2026 NEXUS</span><span>CREATE. BUILD. DEPLOY.</span><span><span className="pulse-dot"/> All systems nominal</span></footer>
      </div>
    </main>
  </div>;
}

export default App;
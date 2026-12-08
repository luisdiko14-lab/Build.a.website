import { useEffect, useMemo, useState } from 'react';
import {
  Activity, ArrowUpRight, Bell, Blocks, Box, Check, ChevronDown, CircleHelp,
  Cloud, Code2, Command, FolderKanban, Gauge, Github, Globe2, HardDrive,
  LayoutDashboard, LifeBuoy, Plus, Search, Settings, Sparkles, Terminal,
  UploadCloud, Users, Zap, Clock3, ExternalLink, Menu, X, Play, Save, Bug, Eye, ArrowLeft, RefreshCw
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
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [config, setConfig] = useState({redirect_uri: window.location.origin + '/api/auth/github/callback', oauth_enabled: false});
  const [connected, setConnected] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const refresh = async () => {
    try {
      const results = await Promise.all([
        fetch('/api/auth/github/config', {cache:'no-store'}),
        fetch('/api/auth/github/me', {credentials:'same-origin', cache:'no-store'})
      ]);
      if (results[0].ok) setConfig(await results[0].json());
      if (results[1].ok) setConnected(await results[1].json());
    } catch { setMessage('OAuth backend unavailable. Start the NEXUS workspace first.'); }
  };
  useEffect(() => { refresh(); }, []);
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setMessage('');
    try {
      const response = await fetch('/api/auth/github/config', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({client_id:clientId, client_secret:clientSecret})
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || 'Could not save credentials');
      setClientSecret(''); setMessage('OAuth credentials saved in backend memory.');
      await refresh();
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  };
  const disconnect = async () => {
    await fetch('/api/auth/github/disconnect', {method:'POST', credentials:'same-origin'});
    setConnected({connected:false}); setMessage('GitHub disconnected.');
  };
  return <section className="panel settings-panel">
    <div className="panel-heading"><div><h3>GitHub connection</h3><p>Enter your OAuth credentials, save them, then connect your account.</p></div><Github size={18}/></div>
    <form className="oauth-form" onSubmit={save}>
      <label>OAuth Client ID<input value={clientId} onChange={e=>setClientId(e.target.value)} placeholder="Paste GitHub Client ID" autoComplete="off" required /></label>
      <label>OAuth Client Secret<input type="password" value={clientSecret} onChange={e=>setClientSecret(e.target.value)} placeholder="Paste GitHub Client Secret" autoComplete="new-password" required /></label>
      <div className="oauth-actions">
        <button className="primary-btn" disabled={busy}>{busy ? 'Saving…' : 'Save credentials'}</button>
        <button type="button" className="hero-secondary" disabled={!config.oauth_enabled} onClick={()=>window.location.assign('/api/auth/github/start')}><Github size={14}/> Connect GitHub <ExternalLink size={13}/></button>
      </div>
    </form>
    <div className="oauth-url"><code>{config.redirect_uri}</code><button type="button" className="icon-text-btn" onClick={async()=>{try{await navigator.clipboard.writeText(config.redirect_uri);setMessage('Callback URL copied.')}catch{setMessage('Could not copy callback URL.')}}}><Check size={14}/>Copy callback URL</button></div>
    <div className="settings-note"><strong>Homepage URL</strong><code>{window.location.origin}</code></div>
    <div className="oauth-status"><span className={connected?.connected ? 'connected-dot' : 'disconnected-dot'}/>{connected?.connected ? 'Connected as @' + connected.login : 'Not connected'}{connected?.connected && <button className="text-btn" type="button" onClick={disconnect}>Disconnect</button>}</div>
    <p className="settings-help">In GitHub Developer Settings → OAuth Apps, set Homepage URL and Authorization callback URL to the values above. The Client Secret is sent only to the backend and never returned to the browser or stored in browser storage. Credentials are held in backend memory for this running session and must be entered again after the workspace restarts.</p>
    {message && <p className="settings-help" role="status">{message}</p>}
  </section>;
}
function WebEditor({ project, onBack, onSave }) {
  const [source, setSource] = useState(project?.source || '<!doctype html>\\n<html>\\n<head><meta charset="utf-8"><title>My website</title></head>\\n<body><h1>Hello, NEXUS!</h1></body>\\n</html>');
  const [preview, setPreview] = useState('');
  const [logs, setLogs] = useState([{type:'info',text:'Debug console ready. Press Run to preview.'}]);
  const [tab, setTab] = useState('code');
  const [runKey, setRunKey] = useState(0);
  const run = () => {
    const closeScript = String.fromCharCode(60) + '/script>';
    const bridge = '<script>window.addEventListener("error",e=>parent.postMessage({type:"nexus-log",level:"error",message:e.message},"*"));["log","warn","error"].forEach(k=>{const old=console[k];console[k]=function(){parent.postMessage({type:"nexus-log",level:k,message:Array.from(arguments).map(String).join(" ")},"*");old.apply(console,arguments)}});' + closeScript;
    const bodyClose = source.toLowerCase().lastIndexOf('</body>');
    const html = bodyClose >= 0 ? source.slice(0,bodyClose) + bridge + source.slice(bodyClose) : source + bridge;
    setLogs([{type:'info',text:'Preview started.'}]); setPreview(html); setRunKey(v=>v+1); setTab('preview');
  };
  useEffect(() => { const receive = event => { if (event.data?.type === 'nexus-log') setLogs(items=>[...items.slice(-99),{type:event.data.level,text:event.data.message}]); }; window.addEventListener('message',receive); return () => window.removeEventListener('message',receive); }, []);
  const save = () => { onSave({...project,source,updated:'Just now'}); setLogs(items=>[...items,{type:'success',text:'Saved in this browser.'}]); };
  return <section className="editor-shell">
    <div className="editor-toolbar"><button className="editor-back" onClick={onBack}><ArrowLeft size={15}/> Projects</button><div className="editor-project-name"><strong>{project?.name || 'Untitled website'}</strong><span>HTML · CSS · JS</span></div><div className="editor-actions"><button className="editor-button" onClick={save}><Save size={14}/> Save</button><button className="editor-run" onClick={run}><Play size={14}/> Debug / Run</button></div></div>
    <div className="editor-workspace"><div className="editor-code-pane"><div className="editor-pane-title">index.html</div><textarea aria-label="Website source code" spellCheck="false" value={source} onChange={e=>setSource(e.target.value)}/></div>
    <div className="editor-preview-pane"><div className="editor-tabs"><button onClick={()=>setTab('code')} className={tab==='code'?'selected':''}>Editor</button><button onClick={()=>setTab('preview')} className={tab==='preview'?'selected':''}>Preview</button><button onClick={()=>setTab('debug')} className={tab==='debug'?'selected':''}>Debug console</button><button onClick={run} className="editor-refresh"><RefreshCw size={13}/></button></div>
    {tab==='preview' && <div className="preview-frame-wrap">{preview ? <iframe key={runKey} title="Website preview" sandbox="allow-scripts" srcDoc={preview}/> : <div className="editor-empty">Press Debug / Run to launch preview.</div>}</div>}
    {tab==='code' && <div className="editor-empty"><Code2 size={26}/><strong>Code editor</strong><span>Edit the HTML, then run it to preview.</span></div>}
    {tab==='debug' && <div className="debug-console"><div className="debug-console-head"><span>Console output</span><button onClick={()=>setLogs([])}>Clear</button></div>{logs.map((entry,i)=><div className={'debug-line '+entry.type} key={i}><span>{entry.type.toUpperCase()}</span><code>{entry.text}</code></div>)}</div>}</div></div>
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
  const [projects, setProjects] = useState(() => { try { const saved = JSON.parse(localStorage.getItem('nexus-projects') || 'null'); return Array.isArray(saved) ? saved : initialProjects; } catch { return initialProjects; } });
  const [selectedProject, setSelectedProject] = useState(null);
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
  const openProject = project => { setSelectedProject(project); setActive('Editor'); };
  const saveProject = project => { setProjects(items => { const next = items.map(item => item.id === project.id ? project : item); localStorage.setItem('nexus-projects', JSON.stringify(next)); return next; }); setSelectedProject(project); };
  const createProject = () => {
    const name = window.prompt('What is your new website called?');
    if (!name?.trim()) return;
    const project = { id: Date.now(), name: name.trim(), kind: 'HTML · CSS · JS', status: 'Draft', updated: 'Just now', color: 'violet', icon: '✦', source: '<!doctype html>\\n<html>\\n<head><title>'+name.trim()+'</title></head>\\n<body><h1>Hello, NEXUS!</h1></body>\\n</html>' };
    setProjects(items => { const next = [project, ...items]; localStorage.setItem('nexus-projects', JSON.stringify(next)); return next; });
    openProject(project);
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

        {active === 'Editor' && <WebEditor key={selectedProject?.id || 'new'} project={selectedProject} onBack={()=>setActive('Projects')} onSave={saveProject}/>}
        {active === 'Settings' && <SettingsPanel/>}
        {active === 'Staff' && <StaffPanel/>}
        {active === 'Overview' && <div>
        <section className="hero-card"><div className="hero-glow glow-one"/><div className="hero-glow glow-two"/><div className="hero-content"><div className="hero-pill"><span className="pill-spark">✦</span> THE NEXT GENERATION WEB WORKSPACE</div><h2>From first idea<br/>to <span>live website.</span></h2><p>Design visually. Edit every line. Collaborate in real time.<br className="desktop-break"/> Deploy when you're ready.</p><div className="hero-buttons"><button className="hero-primary" onClick={createProject}>Create your first site <ArrowUpRight size={16}/></button><button className="hero-secondary" onClick={() => setActive('Templates')}>Explore templates</button></div></div><div className="hero-art" aria-hidden="true"><div className="orbit orbit-a"/><div className="orbit orbit-b"/><div className="orbit-core"><Command size={42}/></div><div className="float-card float-code"><Code2 size={15}/><span>Clean code</span><Check size={14}/></div><div className="float-card float-cloud"><Cloud size={16}/><span>Ready to deploy</span></div><div className="float-card float-speed"><Zap size={15}/><span>Live preview</span></div></div><div className="hero-foot"><span><Check size={14}/> Visual + code editor</span><span><Check size={14}/> GitHub-powered saving</span><span><Check size={14}/> Cloud deployments</span></div></section>

        <section className="section-heading"><div><h3>Your workspace</h3><p>A quick look at your projects and infrastructure.</p></div><button className="text-btn" onClick={() => setActive('Projects')}>View all projects <ArrowUpRight size={15}/></button></section>
        <div className="stats-grid"><div className="stat-card"><div className="stat-icon purple"><FolderKanban size={18}/></div><div className="stat-label">Total projects</div><div className="stat-value">{projects.length}<span> projects</span></div><div className="stat-note">Ready for your next idea</div></div><div className="stat-card"><div className="stat-icon cyan"><Globe2 size={18}/></div><div className="stat-label">Published websites</div><div className="stat-value">0<span> live</span></div><div className="stat-note">Your launches will show here</div></div><div className="stat-card"><div className="stat-icon green"><Activity size={18}/></div><div className="stat-label">Workspace API</div><div className="stat-value api-value">{apiState}<span/></div><div className="stat-note">{apiState === 'Connected' ? 'Backend health check passed' : 'Start the Actions workspace to connect'}</div></div><div className="stat-card"><div className="stat-icon orange"><Clock3 size={18}/></div><div className="stat-label">Session length</div><div className="stat-value">280<span> min</span></div><div className="stat-note">Manual workflow dispatch</div></div></div>

        <section className="section-heading projects-heading"><div><h3>Recent projects</h3><p>Pick up where you left off.</p></div><button className="icon-text-btn" onClick={createProject}><Plus size={16}/> Add project</button></section>
        <div className="projects-grid">{filtered.map(project => <article className="project-card editor-project-card" key={project.id} onClick={()=>openProject(project)} role="button" tabIndex={0}><div className={`project-thumb thumb-${project.color}`}><div className="thumb-window"><div className="window-dots"><i/><i/><i/></div><div className="thumb-layout"><div/><div/><div/><div/></div></div><span className="project-glyph">{project.icon}</span></div><div className="project-info"><div className="project-title-row"><h4>{project.name}</h4><button className="icon-btn tiny"><ArrowUpRight size={15}/></button></div><div className="project-meta">{project.kind}</div><div className="project-bottom"><span className={`status ${project.status === 'Published' ? 'published' : ''}`}><i/>{project.status}</span><span>{project.updated}</span></div></div></article>)}
          <button className="new-project-card" onClick={createProject}><div className="new-plus"><Plus size={21}/></div><strong>Start something new</strong><span>Blank project or template</span></button>
        </div>

        <section className="bottom-grid"><div className="panel"><div className="panel-heading"><div><h3>Quick start</h3><p>Jump straight into building.</p></div><Sparkles size={17}/></div><div className="quick-list"><button onClick={createProject}><div className="quick-icon"><Plus size={17}/></div><span><strong>Create a blank project</strong><small>Start with a clean canvas</small></span><ArrowUpRight size={15}/></button><button onClick={() => setActive('Templates')}><div className="quick-icon"><Blocks size={17}/></div><span><strong>Browse templates</strong><small>Find a head start for your site</small></span><ArrowUpRight size={15}/></button><button onClick={() => setActive('Settings')}><div className="quick-icon"><Github size={17}/></div><span><strong>Connect GitHub</strong><small>Link repositories and save your work</small></span><ArrowUpRight size={15}/></button></div></div><div className="panel activity-panel"><div className="panel-heading"><div><h3>Activity</h3><p>Your latest workspace events.</p></div><Activity size={17}/></div><div className="empty-activity"><div className="activity-orb"><Activity size={21}/></div><strong>It's quiet in here</strong><span>Your project activity will appear here as you build.</span></div></div></section>
        </div>}

        {active === 'Projects' && <section className="panel workspace-section"><div className="panel-heading"><div><h3>Your projects</h3><p>Projects created in this browser session.</p></div><button className="primary-btn" onClick={createProject}><Plus size={15}/> New project</button></div><div className="projects-grid section-projects">{filtered.map(project => <article className="project-card" key={project.id}><div className={`project-thumb thumb-${project.color}`}><div className="thumb-window"><div className="window-dots"><i/><i/><i/></div><div className="thumb-layout"><div/><div/><div/><div/></div></div></div><div className="project-info"><h4>{project.name}</h4><div className="project-meta">{project.kind}</div><div className="project-bottom"><span className="status"><i/>{project.status}</span><span>{project.updated}</span></div></div></article>)}</div></section>}
        {active === 'Templates' && <section className="panel workspace-section"><div className="panel-heading"><div><h3>Starter templates</h3><p>Choose a starting point for a new website.</p></div><Blocks size={18}/></div><div className="template-grid">{[['Landing page','Responsive marketing site'],['Portfolio','Personal portfolio and project gallery'],['Storefront','Product catalogue layout'],['Documentation','Docs and knowledge base']].map(([name,desc])=><button className="template-card" key={name} onClick={createProject}><div className="template-preview"><Command size={24}/></div><strong>{name}</strong><span>{desc}</span><em>Use template <ArrowUpRight size={13}/></em></button>)}</div></section>}
        {active === 'Deployments' && <section className="panel workspace-section"><div className="panel-heading"><div><h3>Deployments</h3><p>Published site history will appear here when a deployment provider is connected.</p></div><Cloud size={18}/></div><div className="section-empty"><UploadCloud size={28}/><strong>No deployments yet</strong><span>Create a project, connect GitHub, and configure a deployment target to publish it.</span></div></section>}
        {active === 'Team' && <section className="panel workspace-section"><div className="panel-heading"><div><h3>Workspace team</h3><p>Collaborators and access management.</p></div><Users size={18}/></div><div className="section-empty"><Users size={28}/><strong>Personal workspace</strong><span>Invitations and role management are not enabled yet. This workspace is currently private to its owner.</span></div></section>}
        {active === 'Domains' && <section className="panel workspace-section"><div className="panel-heading"><div><h3>Custom domains</h3><p>Connect a domain to a published website.</p></div><Globe2 size={18}/></div><div className="section-empty"><Globe2 size={28}/><strong>No domains connected</strong><span>Domain verification and DNS management are not enabled in this build yet.</span></div></section>}
        <footer><span>© 2026 NEXUS</span><span>CREATE. BUILD. DEPLOY.</span><span><span className="pulse-dot"/> All systems nominal</span></footer>
      </div>
    </main>
  </div>;
}

export default App;
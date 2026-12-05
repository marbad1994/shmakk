// shmakk desktop — an Electron shell around the web interface.
//
// The shmakk server runs inside this process on a random loopback port with
// a one-off token; the windows are its only clients. Closing the last window
// stops the server and everything it started.
//
// One server, many windows: each window can be tied to a single space
// (`--design`, `--chat`, `--cowork`, `--code`) so two spaces can sit side by
// side. Windows share the server, so they share conversations and the token.

const { app, BrowserWindow, Menu, dialog, ipcMain, shell, nativeTheme, session, desktopCapturer } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const MODES = ['chat', 'code', 'design', 'cowork'];
const MODE_LABEL = { chat: 'Chat', code: 'Code', design: 'Design', cowork: 'Cowork' };

function loadServer() {
  const candidates = [
    path.join(__dirname, '..', 'src', 'webui', 'server.js'),                   // running from the repo / npm package
    path.join(process.resourcesPath || '', 'shmakk', 'src', 'webui', 'server.js'), // packaged app
  ];
  for (const c of candidates) if (fs.existsSync(c)) return require(c);
  return require('shmakk/src/webui/server');
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--workspace') out.workspace = argv[++i];
    else if (argv[i] === '--profile') out.profile = argv[++i];
    else if (argv[i] === '--mode') { const m = String(argv[++i] || '').toLowerCase(); if (MODES.includes(m)) out.mode = m; }
    else if (argv[i] === '--review') out.review = true;
    else if (argv[i] === '--yes-files') out.yesFiles = true;
    else if (argv[i] === '--debug') out.debug = true;
  }
  return out;
}

// Window geometry is remembered per window kind, so a narrow Design window
// does not resize the full one.
const statePath = (mode) => path.join(app.getPath('userData'), mode ? `window-${mode}.json` : 'window.json');
function loadState(mode) { try { return JSON.parse(fs.readFileSync(statePath(mode), 'utf8')); } catch { return {}; } }
function saveState(mode, state) { try { fs.writeFileSync(statePath(mode), JSON.stringify(state)); } catch { /* best effort */ } }

let server = null;
let quitting = false;
let serving = false;
const pending = [];                 // windows asked for before the server was up
const windows = new Map();          // '' (all spaces) or a mode id → BrowserWindow

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  // A second launch hands its mode to the running app, which opens the window.
  app.on('second-instance', (_e, argv) => { requestWindow(parseArgs(argv.slice(1)).mode ?? null); });
  app.whenReady().then(start).catch((e) => { dialog.showErrorBox('shmakk could not start', String(e && e.stack || e)); app.quit(); });
}

/** Open a window, or bring the existing one for that space forward. */
function requestWindow(mode) {
  if (!serving) { pending.push(mode); return; }
  openWindow(mode);
}

function urlFor(mode) {
  if (!mode) return server.url;
  const url = new URL(server.url);
  url.searchParams.set('mode', mode);
  url.searchParams.set('solo', '1');
  return url.href;
}

async function start() {
  const args = parseArgs(process.argv.slice(1));
  const allState = loadState(args.mode ?? null);
  const workspace = args.workspace || allState.workspace || os.homedir();

  const { startWebServer } = loadServer();
  server = await startWebServer({
    port: 0,
    host: '127.0.0.1',
    token: crypto.randomBytes(24).toString('base64url'),
    workspace: fs.existsSync(workspace) ? workspace : os.homedir(),
    open: false,
    quiet: true,
    review: args.review,
    yesFiles: args.yesFiles,
    debug: args.debug,
    profile: args.profile,
    onShutdown: () => app.quit(), // "Quit shmakk" in the UI
  });

  // Mic access is requested by voice input, screen capture by Show & tell;
  // nothing else is granted, and only to the shmakk UI itself.
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => {
    cb(wc.getURL().startsWith(server.baseUrl) && (permission === 'media' || permission === 'display-capture' || permission === 'notifications' || permission === 'clipboard-sanitized-write'));
  });

  // getDisplayMedia() needs a handler in Electron. Use the OS picker where
  // there is one (macOS); otherwise share the primary screen.
  session.defaultSession.setDisplayMediaRequestHandler((request, callback) => {
    if (!request.frame || !request.frame.url || !request.frame.url.startsWith(server.baseUrl)) return callback({});
    desktopCapturer.getSources({ types: ['screen', 'window'] }).then((sources) => {
      const screen = sources.find((s) => s.id.startsWith('screen:')) || sources[0];
      callback(screen ? { video: screen } : {});
    }).catch(() => callback({}));
  }, { useSystemPicker: true });

  ipcMain.handle('shmakk:pick-folder', async (event) => {
    const parent = BrowserWindow.fromWebContents(event.sender) || undefined;
    const r = await dialog.showOpenDialog(parent, { title: 'Choose a workspace', defaultPath: server.app.getWorkspace(), properties: ['openDirectory', 'createDirectory'] });
    return r.canceled || !r.filePaths[0] ? null : r.filePaths[0];
  });
  ipcMain.on('shmakk:open-external', (_e, url) => { if (/^https?:\/\//.test(url)) shell.openExternal(url); });
  // "Open this space in its own window" in the sidebar and the palette.
  ipcMain.on('shmakk:open-mode', (_e, mode) => { if (MODES.includes(String(mode))) requestWindow(String(mode)); });

  Menu.setApplicationMenu(buildMenu(process.platform === 'darwin'));

  serving = true;
  requestWindow(args.mode ?? null);
  for (const mode of pending.splice(0)) openWindow(mode);
}

function openWindow(mode = null) {
  const key = mode || '';
  const existing = windows.get(key);
  if (existing && !existing.isDestroyed()) {
    if (existing.isMinimized()) existing.restore();
    existing.show();
    existing.focus();
    return existing;
  }

  const mac = process.platform === 'darwin';
  const state = loadState(mode);
  const win = new BrowserWindow({
    width: state.width || (mode ? 1120 : 1280),
    height: state.height || 840,
    x: state.x,
    y: state.y,
    minWidth: 380,
    minHeight: 520,
    show: false,
    title: mode ? `shmakk ${MODE_LABEL[mode]}` : 'shmakk',
    icon: path.join(__dirname, 'icon.png'),
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0e100f' : '#f7f6f2',
    titleBarStyle: mac ? 'hiddenInset' : 'default',
    trafficLightPosition: mac ? { x: 16, y: 17 } : undefined,
    autoHideMenuBar: !mac,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
    },
  });
  windows.set(key, win);
  if (state.maximized) win.maximize();
  win.once('ready-to-show', () => win.show());

  // Only the shmakk UI lives in these windows; everything else opens in the
  // browser. A window.open() on our own origin becomes another shmakk window.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(server.baseUrl)) {
      const wanted = new URL(url).searchParams.get('mode');
      setTimeout(() => openWindow(MODES.includes(wanted) ? wanted : null), 0);
      return { action: 'deny' };
    }
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(server.baseUrl)) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); }
  });

  const remember = () => {
    if (win.isDestroyed()) return;
    const b = win.getNormalBounds();
    saveState(mode, { ...b, maximized: win.isMaximized(), workspace: server.app.getWorkspace() });
  };
  win.on('close', remember);
  win.on('closed', () => { windows.delete(key); });

  win.loadURL(urlFor(mode)).catch(() => { /* the error page is enough */ });
  return win;
}

function send(action) {
  return () => {
    const win = BrowserWindow.getFocusedWindow();
    if (win) win.webContents.send('shmakk:menu', action);
  };
}

function buildMenu(mac) {
  const view = (label, id, accelerator) => ({ label, accelerator, click: send(`view:${id}`) });
  const newWindow = MODES.map((mode, i) => ({
    label: MODE_LABEL[mode], accelerator: `CmdOrCtrl+Shift+${i + 1}`, click: () => requestWindow(mode),
  }));
  return Menu.buildFromTemplate([
    ...(mac ? [{ role: 'appMenu' }] : []),
    {
      label: 'File',
      submenu: [
        { label: 'New Chat', accelerator: 'CmdOrCtrl+N', click: send('new-chat') },
        { type: 'separator' },
        { label: 'New Window', submenu: [{ label: 'All spaces', click: () => requestWindow(null) }, ...newWindow] },
        { type: 'separator' },
        { label: 'Open Workspace…', accelerator: 'CmdOrCtrl+O', click: async () => {
          const win = BrowserWindow.getFocusedWindow();
          const r = await dialog.showOpenDialog(win || undefined, { properties: ['openDirectory', 'createDirectory'] });
          if (!r.canceled && r.filePaths[0]) server.app.setWorkspace(r.filePaths[0]);
        } },
        { type: 'separator' },
        view('Settings…', 'settings', 'CmdOrCtrl+,'),
        { type: 'separator' },
        mac ? { role: 'close' } : { role: 'quit' },
      ],
    },
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        { label: 'Command Palette…', accelerator: 'CmdOrCtrl+K', click: send('palette') },
        { label: 'Toggle Sidebar', accelerator: 'CmdOrCtrl+B', click: send('toggle-sidebar') },
        { label: 'Toggle Terminal', accelerator: 'Ctrl+`', click: send('toggle-terminal') },
        { type: 'separator' },
        view('Chat', 'chat'), view('Skills', 'skills'), view('Memory & Rules', 'memory'), view('Plan', 'plan'),
        view('Changes', 'changes'), view('Session Recall', 'recall'), view('Agents & Workflows', 'team'),
        view('MCP Servers', 'mcp'), view('Activity', 'activity'),
        { type: 'separator' },
        { role: 'reload' }, { role: 'toggleDevTools' }, { type: 'separator' },
        { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' },
      ],
    },
    { role: 'windowMenu' },
    { role: 'help', submenu: [{ label: 'shmakk on GitHub', click: () => shell.openExternal('https://github.com/marbad1994/shmakk') }] },
  ]);
}

app.on('window-all-closed', () => app.quit());
app.on('before-quit', (e) => {
  if (quitting || !server) return;
  // Stop running tasks, terminals and MCP servers before the process exits.
  quitting = true;
  e.preventDefault();
  Promise.race([server.close(), new Promise((r) => setTimeout(r, 2500))]).finally(() => app.exit(0));
});

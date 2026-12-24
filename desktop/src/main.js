const { app, BrowserWindow, Notification, Tray, Menu, globalShortcut, ipcMain, nativeImage, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const { spawn } = require('child_process');

const BACKEND_URL = process.env.STELLA_BACKEND_URL || 'http://127.0.0.1:8000';
const DEV_URL = process.env.STELLA_DEV_URL || 'http://localhost:5173';
const GLOBAL_SHORTCUT = 'CommandOrControl+Shift+Space';

let mainWindow = null;
let tray = null;
let backendProc = null;
let isQuitting = false;

function getPrefsPath() {
  return path.join(app.getPath('userData'), 'stella-desktop-prefs.json');
}

function loadDesktopPrefs() {
  const defaults = { launchAtLogin: false, minimizeToTray: true, globalShortcut: GLOBAL_SHORTCUT, backendUrl: BACKEND_URL };
  try {
    const p = getPrefsPath();
    if (fs.existsSync(p)) {
      return { ...defaults, ...JSON.parse(fs.readFileSync(p, 'utf-8')) };
    }
  } catch {
    // ignore corrupt prefs
  }
  return defaults;
}

function saveDesktopPrefs(patch) {
  const next = { ...loadDesktopPrefs(), ...patch, globalShortcut: GLOBAL_SHORTCUT };
  try {
    fs.writeFileSync(getPrefsPath(), JSON.stringify(next, null, 2), 'utf-8');
    if (typeof patch.launchAtLogin === 'boolean') {
      app.setLoginItemSettings({ openAtLogin: patch.launchAtLogin });
    }
  } catch {
    // ignore write error
  }
  return next;
}

function checkBackendHealth() {
  return new Promise((resolve) => {
    const req = http.get(`${BACKEND_URL}/api/health`, { timeout: 1200 }, (res) => {
      resolve(res.statusCode === 200);
      res.resume();
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function ensureBackendRunning() {
  const alive = await checkBackendHealth();
  if (alive) return;

  const backendDir = path.resolve(__dirname, '..', '..', 'backend');
  if (!fs.existsSync(backendDir)) return;

  const venvPython = process.platform === 'win32'
    ? path.join(backendDir, '.venv', 'Scripts', 'python.exe')
    : path.join(backendDir, '.venv', 'bin', 'python');
  const pythonBin = fs.existsSync(venvPython) ? venvPython : 'python';

  try {
    backendProc = spawn(
      pythonBin,
      ['-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', '8000'],
      { cwd: backendDir, stdio: 'ignore', windowsHide: true }
    );
    backendProc.on('exit', () => { backendProc = null; });
  } catch {
    // Backend may be launched manually by user
  }
}

function getIconPath() {
  const ico = path.join(__dirname, '..', 'assets', 'icon.ico');
  const png = path.join(__dirname, '..', 'assets', 'icon.png');
  if (process.platform === 'win32' && fs.existsSync(ico)) return ico;
  return fs.existsSync(png) ? png : undefined;
}

function showWindow() {
  if (!mainWindow) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function createWindow() {
  const iconPath = getIconPath();
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 420,
    minHeight: 600,
    frame: false,
    titleBarStyle: 'hidden',
    backgroundColor: '#080A12',
    icon: iconPath,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.once('ready-to-show', () => mainWindow.show());

  // Open external links in system browser safely
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  // Load Vite dev server if running, otherwise packaged shared frontend/dist
  const packagedDist = path.join(__dirname, '..', 'frontend-dist', 'index.html');
  const localDist = path.resolve(__dirname, '..', '..', 'frontend', 'dist', 'index.html');
  const isDevFlag = process.env.STELLA_DEV === '1';

  if (isDevFlag) {
    mainWindow.loadURL(DEV_URL);
  } else if (fs.existsSync(packagedDist)) {
    mainWindow.loadFile(packagedDist);
  } else if (fs.existsSync(localDist)) {
    mainWindow.loadFile(localDist);
  } else {
    mainWindow.loadURL(DEV_URL);
  }

  mainWindow.on('close', (e) => {
    const prefs = loadDesktopPrefs();
    if (!isQuitting && prefs.minimizeToTray && tray) {
      e.preventDefault();
      mainWindow.hide();
    }
  });
}

function createTray() {
  const iconPath = getIconPath();
  if (!iconPath) return;
  try {
    const img = nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 });
    tray = new Tray(img);
    tray.setToolTip('STELLA — Personal AI Assistant');
    const menu = Menu.buildFromTemplate([
      { label: 'Open STELLA', click: () => showWindow() },
      {
        label: 'Voice Conversation',
        click: () => {
          showWindow();
          mainWindow?.webContents.send('shortcut:voice');
        },
      },
      {
        label: 'New Chat',
        click: () => {
          showWindow();
          mainWindow?.webContents.send('shortcut:new-chat');
        },
      },
      { type: 'separator' },
      {
        label: 'Quit STELLA',
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]);
    tray.setContextMenu(menu);
    tray.on('double-click', () => showWindow());
  } catch {
    tray = null;
  }
}

ipcMain.on('window:minimize', () => mainWindow?.minimize());
ipcMain.on('window:maximize', () => {
  if (!mainWindow) return;
  if (mainWindow.isMaximized()) mainWindow.unmaximize();
  else mainWindow.maximize();
});
ipcMain.on('window:close', () => mainWindow?.close());
ipcMain.on('app:notify', (_ev, { title, body }) => {
  if (Notification.isSupported()) {
    new Notification({ title: title || 'STELLA', body: body || '', icon: getIconPath() }).show();
  }
});
ipcMain.handle('prefs:get', () => loadDesktopPrefs());
ipcMain.handle('prefs:set', (_ev, patch) => saveDesktopPrefs(patch || {}));

app.whenReady().then(async () => {
  await ensureBackendRunning();
  createWindow();
  createTray();

  try {
    globalShortcut.register(GLOBAL_SHORTCUT, () => {
      if (mainWindow?.isVisible() && mainWindow.isFocused()) {
        mainWindow.hide();
      } else {
        showWindow();
      }
    });
  } catch {
    // ignore shortcut conflict
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
    else showWindow();
  });
});

app.on('before-quit', () => {
  isQuitting = true;
  globalShortcut.unregisterAll();
  if (backendProc) {
    try { backendProc.kill(); } catch { /* ignore */ }
    backendProc = null;
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && isQuitting) {
    app.quit();
  }
});

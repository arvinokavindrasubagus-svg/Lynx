'use strict';

const path = require('node:path');
const { BrowserWindow, screen, globalShortcut, app } = require('electron');

const ROOT = path.join(__dirname, '..', '..', '..');
const ICON = path.join(ROOT, 'src', 'renderer', 'assets', 'icon.png');

let mainWindow = null;
let liveBar = null;
let shortcutRegistered = false;

function broadcast(channel, payload) {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send(channel, payload);
  }
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 1080,
    minHeight: 700,
    show: false,
    frame: false,
    backgroundColor: '#080808',
    title: 'LYNX',
    icon: ICON,
    webPreferences: {
      preload: path.join(ROOT, 'src', 'preload', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  mainWindow.setMenuBarVisibility(false);
  mainWindow.loadFile(path.join(ROOT, 'src', 'renderer', 'index.html'));
  mainWindow.once('ready-to-show', () => mainWindow.show());

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event) => event.preventDefault());

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  return mainWindow;
}

function computeLiveBarBounds() {
  const display = screen.getPrimaryDisplay();
  const area = display.workArea;
  const width = 860;
  const height = 168;
  return {
    width,
    height,
    x: Math.round(area.x + (area.width - width) / 2),
    y: Math.round(area.y + area.height - height - 22),
  };
}

function createLiveBar() {
  const bounds = computeLiveBarBounds();
  liveBar = new BrowserWindow({
    ...bounds,
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    movable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    alwaysOnTop: true,
    backgroundColor: '#00000000',
    title: 'LYNX Control Bar',
    webPreferences: {
      preload: path.join(ROOT, 'src', 'preload', 'preload-livebar.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  liveBar.setAlwaysOnTop(true, 'screen-saver');
  liveBar.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  liveBar.loadFile(path.join(ROOT, 'src', 'renderer', 'livebar.html'));
  liveBar.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  liveBar.webContents.on('will-navigate', (event) => event.preventDefault());

  liveBar.on('closed', () => {
    liveBar = null;
  });

  return liveBar;
}

function showLiveBar() {
  if (!liveBar) return false;
  const bounds = computeLiveBarBounds();
  liveBar.setBounds(bounds);
  liveBar.showInactive();
  broadcast('livebar:visible', true);
  return true;
}

function hideLiveBar() {
  if (!liveBar) return false;
  liveBar.hide();
  broadcast('livebar:visible', false);
  return true;
}

function toggleLiveBar() {
  if (!liveBar) return false;
  if (liveBar.isVisible()) {
    hideLiveBar();
    return false;
  }
  showLiveBar();
  return true;
}

function registerLiveBarShortcut() {
  try {
    shortcutRegistered = globalShortcut.register('Control+Alt+L', toggleLiveBar);
  } catch {
    shortcutRegistered = false;
  }
  return shortcutRegistered;
}

function shortcutStatus() {
  return {
    accelerator: 'Ctrl+Alt+L',
    registered: shortcutRegistered,
    notes: shortcutRegistered
      ? 'Global shortcut registered with the operating system.'
      : 'The global shortcut could not be registered. Another application may already own Ctrl+Alt+L.',
  };
}

function sendToMain(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, payload);
}

function getMainWindow() {
  return mainWindow;
}

function getLiveBar() {
  return liveBar;
}

const windowControls = {
  minimize() {
    const target = BrowserWindow.getFocusedWindow() || mainWindow;
    target?.minimize();
  },
  maximize() {
    const target = BrowserWindow.getFocusedWindow() || mainWindow;
    if (!target) return false;
    if (target.isMaximized()) target.unmaximize();
    else target.maximize();
    return target.isMaximized();
  },
  close() {
    const target = BrowserWindow.getFocusedWindow() || mainWindow;
    target?.close();
  },
};

module.exports = {
  app,
  createMainWindow,
  createLiveBar,
  showLiveBar,
  hideLiveBar,
  toggleLiveBar,
  registerLiveBarShortcut,
  shortcutStatus,
  broadcast,
  sendToMain,
  getMainWindow,
  getLiveBar,
  windowControls,
};

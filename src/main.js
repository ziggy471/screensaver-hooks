const {
  app,
  BrowserWindow,
  Menu,
  Notification,
  Tray,
  ipcMain,
  nativeImage,
  shell
} = require('electron');
const path = require('path');
const windowStateKeeper = require('electron-window-state');
const { ConfigStore } = require('./config');
const createScreensaverMonitor = require('./screensaver');
const { HookRunner } = require('./runner');
const { isAutostartEnabled, setAutostartEnabled } = require('./autostart');

const ICON_PATH = path.join(__dirname, '../assets/icon.png');
const NOTIFICATION_TIMEOUT_MS = 5000;

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
}

let configStore;
let config;
let mainWindow = null;
let tray = null;
let monitor = null;
let runner = null;
let activeNotification = null;
let notificationTimer = null;
let isQuitting = false;
let monitorStatus = { state: 'paused', detail: 'Not started' };

function clearActiveNotification() {
  if (notificationTimer) {
    clearTimeout(notificationTimer);
    notificationTimer = null;
  }
  if (activeNotification) {
    activeNotification.close();
    activeNotification = null;
  }
}

function showErrorNotification(hookName, detail) {
  if (!config || !config.notifyOnError || !Notification.isSupported()) return;
  clearActiveNotification();
  const notification = new Notification({
    title: `Screensaver Hook Failed: ${hookName || 'Hook'}`,
    body: detail,
    icon: ICON_PATH
  });
  activeNotification = notification;
  notification.on('close', () => {
    if (activeNotification === notification) activeNotification = null;
  });
  notification.show();
  notificationTimer = setTimeout(() => {
    if (activeNotification === notification) clearActiveNotification();
  }, NOTIFICATION_TIMEOUT_MS);
}

function sendToRenderer(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function toggleMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isVisible() && !mainWindow.isMinimized()) {
    mainWindow.hide();
  } else {
    showMainWindow();
  }
}

function quitApp() {
  isQuitting = true;
  clearActiveNotification();
  app.quit();
}

function setMonitorStatus(state, detail) {
  monitorStatus = { state, detail };
  sendToRenderer('monitor-status', monitorStatus);
  refreshTray();
}

function syncMonitor() {
  if (monitor) {
    monitor.stop();
    monitor = null;
  }

  if (!config.monitoringEnabled) {
    setMonitorStatus('paused', 'Monitoring is paused');
    runner.record('info', 'system', '', 'Screensaver monitoring paused.');
    return;
  }

  if (process.platform !== 'linux') {
    setMonitorStatus('error', 'D-Bus screensaver monitoring is only supported on Linux');
    return;
  }

  monitor = createScreensaverMonitor({
    getDebounceMs: () => (config.debounceSeconds || 0) * 1000,
    onEvent: (event) => {
      runner.dispatchEvent(config, event);
    },
    onStatus: (state, detail) => {
      setMonitorStatus(state, detail);
      runner.record(state === 'error' ? 'error' : 'info', 'system', '', detail);
    }
  });
}

function toggleMonitoring() {
  config = configStore.update({ monitoringEnabled: !config.monitoringEnabled });
  syncMonitor();
  sendToRenderer('config-updated', {
    config,
    autostart: isAutostartEnabled(),
    configPath: configStore.filePath
  });
}

function buildTrayMenu() {
  const isVisible = mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible();
  const statusLabel =
    monitorStatus.state === 'listening'
      ? 'Status: Listening'
      : monitorStatus.state === 'error'
        ? 'Status: Error'
        : 'Status: Paused';

  return Menu.buildFromTemplate([
    { label: statusLabel, enabled: false },
    {
      label: config.monitoringEnabled ? 'Pause Monitoring' : 'Resume Monitoring',
      click: () => toggleMonitoring()
    },
    { type: 'separator' },
    {
      label: 'Test Lock Hooks',
      click: () => runner.dispatchEvent(config, { type: 'lock', isTest: true })
    },
    {
      label: 'Test Unlock Hooks',
      click: () =>
        runner.dispatchEvent(config, {
          type: 'unlock',
          lockDurationSeconds: 600,
          isTest: true
        })
    },
    { type: 'separator' },
    {
      label: isVisible ? 'Hide Window' : 'Open Settings',
      click: () => toggleMainWindow()
    },
    { type: 'separator' },
    { label: 'Quit', click: () => quitApp() }
  ]);
}

function refreshTray() {
  if (!tray || tray.isDestroyed()) return;
  const stateText =
    monitorStatus.state === 'listening'
      ? 'Listening'
      : monitorStatus.state === 'error'
        ? 'Error'
        : 'Paused';
  tray.setToolTip(`Screensaver Hooks (${stateText})`);
  tray.setContextMenu(buildTrayMenu());
}

function createTray() {
  const icon = nativeImage.createFromPath(ICON_PATH).resize({ width: 22, height: 22 });
  tray = new Tray(icon);
  tray.on('click', () => toggleMainWindow());
  refreshTray();
}

function createWindow() {
  const winState = windowStateKeeper({
    defaultWidth: 860,
    defaultHeight: 680
  });

  mainWindow = new BrowserWindow({
    x: winState.x,
    y: winState.y,
    width: winState.width,
    height: winState.height,
    minWidth: 680,
    minHeight: 520,
    show: !config.startMinimized,
    title: 'Screensaver Hooks',
    icon: ICON_PATH,
    backgroundColor: '#0f172a',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  winState.manage(mainWindow);
  mainWindow.setMenuBarVisibility(false);

  mainWindow.on('close', (event) => {
    if (!isQuitting && config.closeToTray) {
      event.preventDefault();
      mainWindow.hide();
      refreshTray();
    }
  });

  mainWindow.on('show', () => refreshTray());
  mainWindow.on('hide', () => refreshTray());

  mainWindow.loadFile(path.join(__dirname, 'index.html'));
}

function registerIpc() {
  ipcMain.handle('app:init', () => ({
    version: app.getVersion(),
    config,
    autostart: isAutostartEnabled(),
    configPath: configStore.filePath,
    monitorStatus,
    logs: runner.getLogs()
  }));

  ipcMain.handle('config:save', (event, nextConfig) => {
    const prevMonitoring = config.monitoringEnabled;
    config = configStore.save(nextConfig);
    if (prevMonitoring !== config.monitoringEnabled) {
      syncMonitor();
    } else {
      refreshTray();
    }
    return {
      config,
      autostart: isAutostartEnabled(),
      configPath: configStore.filePath
    };
  });

  ipcMain.handle('autostart:set', (event, enabled) => {
    return setAutostartEnabled(app, Boolean(enabled));
  });

  ipcMain.handle('monitor:toggle', () => {
    toggleMonitoring();
    return { config, monitorStatus };
  });

  ipcMain.handle('hooks:test-event', (event, type) => {
    runner.dispatchEvent(config, {
      type: type === 'unlock' ? 'unlock' : 'lock',
      lockDurationSeconds: type === 'unlock' ? 600 : null,
      isTest: true
    });
    return true;
  });

  ipcMain.handle('hooks:test-single', (event, { type, hook }) => {
    runner.runHook(hook, {
      event: type === 'unlock' ? 'unlock' : 'lock',
      lockDurationSeconds: type === 'unlock' ? 600 : null,
      ignoreEnabled: true
    });
    return true;
  });

  ipcMain.handle('logs:clear', () => {
    runner.clearLogs();
    return [];
  });

  ipcMain.handle('config:open-folder', () => {
    shell.showItemInFolder(configStore.filePath);
    return true;
  });
}

if (gotTheLock) {
  app.on('second-instance', () => {
    showMainWindow();
  });

  app.whenReady().then(() => {
    if (process.platform === 'linux') {
      app.setAppUserModelId('screensaver-hooks');
    }

    configStore = new ConfigStore(app.getPath('userData'));
    config = configStore.getAll();

    runner = new HookRunner({
      onLog: (entry) => sendToRenderer('log-entry', entry),
      onHookError: (hookName, detail) => showErrorNotification(hookName, detail)
    });

    registerIpc();
    createWindow();
    createTray();
    syncMonitor();
  });

  app.on('before-quit', () => {
    isQuitting = true;
    clearActiveNotification();
  });

  app.on('will-quit', () => {
    if (monitor) {
      monitor.stop();
      monitor = null;
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}

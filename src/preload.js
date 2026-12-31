const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  init: () => ipcRenderer.invoke('app:init'),
  saveConfig: (cfg) => ipcRenderer.invoke('config:save', cfg),
  setAutostart: (enabled) => ipcRenderer.invoke('autostart:set', enabled),
  toggleMonitoring: () => ipcRenderer.invoke('monitor:toggle'),
  testEvent: (type) => ipcRenderer.invoke('hooks:test-event', type),
  testSingleHook: (type, hook) => ipcRenderer.invoke('hooks:test-single', { type, hook }),
  clearLogs: () => ipcRenderer.invoke('logs:clear'),
  openConfigFolder: () => ipcRenderer.invoke('config:open-folder'),
  onLogEntry: (cb) => ipcRenderer.on('log-entry', (_e, entry) => cb(entry)),
  onMonitorStatus: (cb) => ipcRenderer.on('monitor-status', (_e, status) => cb(status)),
  onConfigUpdated: (cb) => ipcRenderer.on('config-updated', (_e, data) => cb(data))
});

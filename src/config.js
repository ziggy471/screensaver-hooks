const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

function makeId() {
  return crypto.randomBytes(6).toString('hex');
}

function clampNumber(value, fallback, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(n, min), max);
}

function sanitizeHook(hook, includeMinLock = false) {
  if (!hook || typeof hook !== 'object') return null;
  const command = typeof hook.command === 'string' ? hook.command.trim() : '';
  const name = typeof hook.name === 'string' ? hook.name.trim() : '';

  const clean = {
    id: typeof hook.id === 'string' && hook.id.trim() ? hook.id.trim() : makeId(),
    name: name || command.slice(0, 40) || 'Untitled Hook',
    command,
    enabled: hook.enabled !== undefined ? Boolean(hook.enabled) : true,
    delaySeconds: clampNumber(hook.delaySeconds, 0, 0, 3600),
    timeoutSeconds: clampNumber(hook.timeoutSeconds, 30, 1, 3600)
  };

  if (includeMinLock) {
    clean.minLockSeconds = clampNumber(hook.minLockSeconds, 0, 0, 86400);
  }

  return clean;
}

const DEFAULTS = {
  monitoringEnabled: true,
  debounceSeconds: 1,
  startMinimized: false,
  closeToTray: true,
  notifyOnError: true,
  onLock: [
    {
      id: 'example-lock-1',
      name: 'Pause media players (example)',
      command: 'playerctl --all-players pause',
      enabled: false,
      delaySeconds: 0,
      timeoutSeconds: 15
    }
  ],
  onUnlock: [
    {
      id: 'example-unlock-1',
      name: 'Resume media player (example)',
      command: 'playerctl play',
      enabled: false,
      delaySeconds: 0.5,
      minLockSeconds: 0,
      timeoutSeconds: 15
    }
  ]
};

function sanitizeConfig(input = {}) {
  const merged = { ...DEFAULTS, ...input };
  const onLock = Array.isArray(merged.onLock)
    ? merged.onLock.map((h) => sanitizeHook(h, false)).filter(Boolean)
    : DEFAULTS.onLock.map((h) => ({ ...h }));
  const onUnlock = Array.isArray(merged.onUnlock)
    ? merged.onUnlock.map((h) => sanitizeHook(h, true)).filter(Boolean)
    : DEFAULTS.onUnlock.map((h) => ({ ...h }));

  return {
    monitoringEnabled: Boolean(merged.monitoringEnabled),
    debounceSeconds: clampNumber(merged.debounceSeconds, DEFAULTS.debounceSeconds, 0, 60),
    startMinimized: Boolean(merged.startMinimized),
    closeToTray: Boolean(merged.closeToTray),
    notifyOnError: Boolean(merged.notifyOnError),
    onLock,
    onUnlock
  };
}

class ConfigStore {
  constructor(userDataDir) {
    this.filePath = path.join(userDataDir, 'config.json');
    this.data = this._load();
  }

  _load() {
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf8');
        return sanitizeConfig(JSON.parse(raw));
      }
    } catch (err) {
      console.warn('Failed to load config, using defaults:', err.message);
    }
    const defaults = sanitizeConfig(DEFAULTS);
    this._saveData(defaults);
    return defaults;
  }

  _saveData(data) {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      fs.writeFileSync(this.filePath, JSON.stringify(data, null, 2), 'utf8');
    } catch (err) {
      console.error('Failed to save config:', err.message);
    }
  }

  getAll() {
    return JSON.parse(JSON.stringify(this.data));
  }

  save(nextConfig) {
    this.data = sanitizeConfig(nextConfig);
    this._saveData(this.data);
    return this.getAll();
  }

  update(partial) {
    return this.save({ ...this.data, ...partial });
  }
}

module.exports = { ConfigStore, DEFAULTS, makeId };

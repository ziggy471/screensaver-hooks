const { spawn } = require('child_process');

const SCREENSAVER_INTERFACES = [
  'org.freedesktop.ScreenSaver',
  'org.cinnamon.ScreenSaver',
  'org.gnome.ScreenSaver',
  'org.mate.ScreenSaver'
];

const HEADER_RE =
  /interface=(org\.(?:freedesktop|cinnamon|gnome|mate)\.ScreenSaver);\s*member=ActiveChanged\b/;

/**
 * Monitors the Linux D-Bus session bus for screensaver ActiveChanged(boolean) signals.
 */
module.exports = function createScreensaverMonitor({ getDebounceMs, onEvent, onStatus }) {
  const args = [
    '--session',
    ...SCREENSAVER_INTERFACES.map(
      (iface) => `type='signal',interface='${iface}',member='ActiveChanged'`
    )
  ];

  let child;
  try {
    child = spawn('dbus-monitor', args, { stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (err) {
    if (onStatus) onStatus('error', `Failed to start dbus-monitor: ${err.message}`);
    return null;
  }

  if (onStatus) onStatus('listening', 'Listening for Linux D-Bus screensaver signals');

  let buffer = '';
  let awaitingBoolean = false;
  let lastInterface = '';
  let lastActive = null;
  let lastEventAt = 0;
  let lockedAt = null;

  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    buffer += chunk;
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    for (const rawLine of lines) {
      const line = rawLine.trim();
      const match = HEADER_RE.exec(line);
      if (match) {
        awaitingBoolean = true;
        lastInterface = match[1];
        continue;
      }

      if (awaitingBoolean) {
        if (line === 'boolean true' || line === 'boolean false') {
          awaitingBoolean = false;
          const active = line === 'boolean true';
          const now = Date.now();
          const debounceMs = getDebounceMs ? getDebounceMs() : 1000;

          if (active === lastActive) continue;
          if (now - lastEventAt < debounceMs) continue;

          lastActive = active;
          lastEventAt = now;

          if (active) {
            lockedAt = now;
            onEvent({ type: 'lock', source: lastInterface, lockDurationSeconds: null });
          } else {
            const lockDurationSeconds =
              lockedAt !== null ? Math.round((now - lockedAt) / 1000) : 0;
            lockedAt = null;
            onEvent({ type: 'unlock', source: lastInterface, lockDurationSeconds });
          }
        } else if (line.startsWith('signal ') || line.startsWith('method ')) {
          awaitingBoolean = false;
        }
      }
    }
  });

  child.on('error', (err) => {
    if (onStatus) onStatus('error', `dbus-monitor unavailable: ${err.message}`);
  });

  child.on('exit', (code, signal) => {
    if (!child.killed && code !== 0 && onStatus) {
      onStatus('error', `dbus-monitor exited (code=${code}, signal=${signal})`);
    }
  });

  return {
    stop() {
      if (child && !child.killed) {
        child.kill();
      }
    }
  };
};

const fs = require('fs');
const os = require('os');
const path = require('path');

const AUTOSTART_DIR = path.join(os.homedir(), '.config', 'autostart');
const DESKTOP_FILE = path.join(AUTOSTART_DIR, 'screensaver-hooks.desktop');

function getExecCommand(app) {
  if (process.env.APPIMAGE) {
    return `"${process.env.APPIMAGE}"`;
  }
  if (app.isPackaged) {
    return `"${process.execPath}"`;
  }
  return `"${process.execPath}" "${app.getAppPath()}"`;
}

function isAutostartEnabled() {
  return fs.existsSync(DESKTOP_FILE);
}

function setAutostartEnabled(app, enabled) {
  if (enabled) {
    fs.mkdirSync(AUTOSTART_DIR, { recursive: true });
    const content = [
      '[Desktop Entry]',
      'Type=Application',
      'Name=Screensaver Hooks',
      'Comment=Run custom commands when the Linux screensaver locks or unlocks',
      `Exec=${getExecCommand(app)}`,
      'Icon=screensaver-hooks',
      'Terminal=false',
      'X-GNOME-Autostart-enabled=true',
      ''
    ].join('\n');
    fs.writeFileSync(DESKTOP_FILE, content, 'utf8');
  } else if (fs.existsSync(DESKTOP_FILE)) {
    fs.unlinkSync(DESKTOP_FILE);
  }
  return isAutostartEnabled();
}

module.exports = { isAutostartEnabled, setAutostartEnabled, DESKTOP_FILE };

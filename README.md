# Screensaver Hooks

A Linux desktop utility that listens to the D-Bus screensaver signal and runs your custom shell commands whenever the screen **locks** or **unlocks**.

Supports **Cinnamon**, **KDE Plasma / Xfce / LXQt** (`org.freedesktop.ScreenSaver`), **GNOME**, and **MATE** out of the box.

## Features

- **System Tray Integration**: Lives quietly in your system tray with live monitoring status, quick Pause/Resume, Test Lock/Unlock triggers, and single-instance focus.
- **Visual Hook Manager**: Add, edit, enable/disable, reorder, and individually test `On Lock` and `On Unlock` shell commands.
- **Per-Hook Controls**: Configure optional execution **delay**, command **timeout**, and (for unlock hooks) **minimum lock duration** so quick accidental locks don't trigger heavy unlock actions.
- **Live Activity Log**: Inspect recent lock/unlock events, execution timing, exit codes, and command output right inside the app.
- **Autostart on Login**: One-click toggle to manage `~/.config/autostart/screensaver-hooks.desktop`.
- **Smart Signal Deduplication**: Deduplicates back-to-back D-Bus signals (common on Cinnamon) with a configurable debounce window.

## Installation

### Prebuilt Packages (GitHub Releases)

- **openSUSE / Fedora (`.rpm`)**:
  ```bash
  sudo zypper install --allow-unsigned-rpm ./screensaver-hooks-*.rpm
  # or on Fedora:
  sudo dnf install ./screensaver-hooks-*.rpm
  ```
- **Ubuntu / Debian (`.deb`)**:
  ```bash
  sudo apt install ./screensaver-hooks-*.deb
  ```
- **Universal Linux (`.AppImage`)**:
  ```bash
  chmod +x screensaver-hooks-*.AppImage
  ./screensaver-hooks-*.AppImage
  ```

### Run from Source

```bash
npm install
npm start
```

## Building Packages Locally

> Building `.rpm` packages requires `rpmbuild` (e.g., `sudo zypper install rpm-build` on openSUSE or `sudo apt install rpm` on Debian/Ubuntu).

```bash
npm install

# Build AppImage, deb, and rpm
npm run build

# Or build a single target
npm run build:appimage
npm run build:deb
npm run build:rpm
```

Built packages are written to `dist/`.

## Environment Variables Passed to Hooks

- `SCREENSAVER_EVENT` — `"lock"` or `"unlock"`
- `SCREENSAVER_LOCK_DURATION` — integer seconds the screen was locked (set on `unlock`)

## Configuration File

Settings and hooks are stored in `~/.config/screensaver-hooks/config.json` and can be edited through the app UI or directly on disk.

## License

MIT — see [LICENSE](LICENSE).

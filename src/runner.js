const { exec } = require('child_process');

const MAX_LOG_ENTRIES = 200;

class HookRunner {
  constructor({ onLog, onHookError }) {
    this.onLog = onLog;
    this.onHookError = onHookError;
    this.logs = [];
  }

  getLogs() {
    return [...this.logs];
  }

  clearLogs() {
    this.logs = [];
  }

  record(level, event, hookName, message, output = '') {
    const entry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      level, // 'info' | 'success' | 'warn' | 'error'
      event, // 'lock' | 'unlock' | 'system' | 'test'
      hookName: hookName || '',
      message,
      output: output ? String(output).trim().slice(0, 1000) : ''
    };
    this.logs.unshift(entry);
    if (this.logs.length > MAX_LOG_ENTRIES) {
      this.logs.length = MAX_LOG_ENTRIES;
    }
    if (this.onLog) {
      this.onLog(entry);
    }
    return entry;
  }

  runHook(hook, { event, lockDurationSeconds = null, ignoreEnabled = false }) {
    if (!hook || !hook.command || !hook.command.trim()) {
      this.record('warn', event, hook && hook.name, 'Skipped: empty command');
      return;
    }

    if (!ignoreEnabled && !hook.enabled) {
      return;
    }

    if (
      !ignoreEnabled &&
      event === 'unlock' &&
      lockDurationSeconds !== null &&
      hook.minLockSeconds > 0 &&
      lockDurationSeconds < hook.minLockSeconds
    ) {
      this.record(
        'info',
        event,
        hook.name,
        `Skipped (locked ${lockDurationSeconds}s < min ${hook.minLockSeconds}s)`
      );
      return;
    }

    const delayMs = Math.max(0, Number(hook.delaySeconds || 0) * 1000);
    const timeoutMs = Math.max(1000, Number(hook.timeoutSeconds || 30) * 1000);

    const execute = () => {
      const startedAt = Date.now();
      const env = {
        ...process.env,
        SCREENSAVER_EVENT: event
      };
      if (lockDurationSeconds !== null) {
        env.SCREENSAVER_LOCK_DURATION = String(Math.round(lockDurationSeconds));
      }

      this.record('info', event, hook.name, `Running: ${hook.command}`);

      exec(
        hook.command,
        {
          shell: '/bin/sh',
          env,
          timeout: timeoutMs,
          maxBuffer: 1024 * 1024
        },
        (error, stdout, stderr) => {
          const elapsed = Date.now() - startedAt;
          const combinedOutput = [stdout, stderr].filter(Boolean).join('\n').trim();

          if (error) {
            const msg = error.killed
              ? `Timed out after ${Math.round(timeoutMs / 1000)}s`
              : `Exited with code ${error.code ?? 'error'} (${elapsed}ms)`;
            this.record('error', event, hook.name, msg, combinedOutput || error.message);
            if (this.onHookError) {
              this.onHookError(hook.name, msg);
            }
          } else {
            this.record('success', event, hook.name, `Completed (${elapsed}ms)`, combinedOutput);
          }
        }
      );
    };

    if (delayMs > 0) {
      this.record('info', event, hook.name, `Scheduled in ${hook.delaySeconds}s`);
      setTimeout(execute, delayMs);
    } else {
      execute();
    }
  }

  dispatchEvent(config, { type, source = '', lockDurationSeconds = null, isTest = false }) {
    const label = isTest ? `test-${type}` : type;
    const detail =
      type === 'unlock' && lockDurationSeconds !== null
        ? `Screensaver inactive (locked for ${lockDurationSeconds}s)${source ? ` via ${source}` : ''}`
        : `Screensaver active${source ? ` via ${source}` : ''}`;

    this.record('info', label, '', detail);

    const hooks = type === 'lock' ? config.onLock : config.onUnlock;
    const activeHooks = (hooks || []).filter((h) => h.enabled && h.command && h.command.trim());

    if (activeHooks.length === 0) {
      this.record('info', label, '', `No enabled ${type} hooks configured.`);
      return;
    }

    for (const hook of activeHooks) {
      this.runHook(hook, {
        event: type,
        lockDurationSeconds,
        ignoreEnabled: false
      });
    }
  }
}

module.exports = { HookRunner };

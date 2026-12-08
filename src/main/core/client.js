'use strict';

const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');
const { spawn } = require('node:child_process');

/**
 * Long-running native core client.
 *
 * lynx-core.exe speaks one JSON object per line on stdin/stdout. Keeping one
 * process alive avoids paying process startup for every status poll and lets
 * the core hold NVAPI sessions only when a driver operation needs them.
 */
class CoreClient {
  constructor({ exePath, dataDir, catalogPath }) {
    this.exePath = exePath;
    this.dataDir = dataDir;
    this.catalogPath = catalogPath;
    this.child = null;
    this.reader = null;
    this.pending = new Map();
    this.nextId = 1;
    this.stderrTail = '';
    this.lastError = null;
  }

  resolvePath() {
    if (process.env.LYNX_CORE) return path.resolve(process.env.LYNX_CORE);
    return this.exePath;
  }

  start() {
    if (this.child) return true;

    const exe = this.resolvePath();
    if (!fs.existsSync(exe)) {
      this.lastError =
        `Native core not found at ${exe}. Build it with "npm run core" before launching LYNX.`;
      return false;
    }

    try {
      this.child = spawn(exe, ['--data-dir', this.dataDir, '--catalog', this.catalogPath], {
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
    } catch (error) {
      this.lastError = `Could not start the native core: ${error.message}`;
      this.child = null;
      return false;
    }

    this.lastError = null;
    this.stderrTail = '';

    this.reader = readline.createInterface({ input: this.child.stdout });
    this.reader.on('line', (line) => this.handleLine(line));

    this.child.stderr.setEncoding('utf8');
    this.child.stderr.on('data', (chunk) => {
      this.stderrTail = `${this.stderrTail}${chunk}`.slice(-4000);
      for (const line of String(chunk).split(/\r?\n/)) {
        if (line.trim()) console.error('[lynx-core]', line.trim());
      }
    });

    this.child.on('error', (error) => {
      this.lastError = `Native core error: ${error.message}`;
      this.rejectPending(this.lastError);
    });

    this.child.on('exit', (code, signal) => {
      const detail = this.stderrTail.trim();
      const reason = `Native core exited (${signal || code}).${detail ? ` ${detail}` : ''}`;
      this.lastError = reason;
      this.rejectPending(reason);
      if (this.reader) this.reader.close();
      this.reader = null;
      this.child = null;
    });

    return true;
  }

  handleLine(line) {
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      return;
    }
    const entry = this.pending.get(message.id);
    if (!entry) return;
    this.pending.delete(message.id);
    clearTimeout(entry.timer);
    if (message.ok === true) {
      entry.resolve(message.result);
    } else {
      entry.reject(new Error(message.error || 'The native core rejected the request.'));
    }
  }

  rejectPending(reason) {
    for (const entry of this.pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(new Error(reason));
    }
    this.pending.clear();
  }

  request(method, params = {}, { timeout = 20000 } = {}) {
    if (!this.start()) {
      return Promise.reject(new Error(this.lastError || 'The native core is unavailable.'));
    }

    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`${method} timed out after ${Math.round(timeout / 1000)}s.`));
      }, timeout);
      this.pending.set(id, { resolve, reject, timer });

      const payload = `${JSON.stringify({ id, method, params })}\n`;
      this.child.stdin.write(payload, (error) => {
        if (!error) return;
        const entry = this.pending.get(id);
        if (!entry) return;
        this.pending.delete(id);
        clearTimeout(entry.timer);
        entry.reject(new Error(`Could not send ${method} to the native core: ${error.message}`));
      });
    });
  }

  status() {
    return {
      running: Boolean(this.child),
      pid: this.child?.pid || null,
      exePath: this.resolvePath(),
      error: this.lastError,
    };
  }

  stop() {
    if (!this.child) return;
    this.rejectPending('LYNX is shutting down.');
    try {
      this.child.stdin.end();
      this.child.kill();
    } catch {
      /* the process is already gone */
    }
    this.child = null;
  }
}

function resolveCorePath(app) {
  if (process.env.LYNX_CORE) return path.resolve(process.env.LYNX_CORE);
  if (app.isPackaged) return path.join(process.resourcesPath, 'native', 'lynx-core.exe');
  return path.join(app.getAppPath(), 'native', 'bin', 'lynx-core.exe');
}

module.exports = { CoreClient, resolveCorePath };

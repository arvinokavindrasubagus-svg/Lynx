'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { app } = require('electron');
const { execFile } = require('node:child_process');
const { FLAGS, PRESETS } = require('../data/fflags');

const FLAG_BY_KEY = new Map(FLAGS.map((flag) => [flag.key, flag]));
const CUSTOM_KEY = /^[A-Za-z][A-Za-z0-9_]{2,80}$/;
const MAX_SETTINGS_BYTES = 1024 * 1024;

const execFileAsync = (file, args, options) =>
  new Promise((resolve) => {
    execFile(file, args, { timeout: 4000, windowsHide: true, ...options }, (error, stdout) => {
      resolve(error ? null : String(stdout));
    });
  });

const clampInt = (value, min, max) => Math.min(max, Math.max(min, Math.round(value)));

function isValidCustomValue(type, value) {
  if (type === 'bool') return typeof value === 'boolean';
  if (type === 'int') return Number.isInteger(value);
  if (type === 'float') return typeof value === 'number' && Number.isFinite(value);
  if (type === 'string') return typeof value === 'string' && value.length <= 512;
  return false;
}

function validateValue(key, value) {
  const known = FLAG_BY_KEY.get(key);
  if (known) {
    if (known.type === 'bool' && typeof value !== 'boolean') {
      throw new Error(`${key} expects a boolean`);
    }
    if (known.type === 'int') {
      if (!Number.isInteger(value)) throw new Error(`${key} expects an integer`);
      const min = known.min ?? -2147483648;
      const max = known.max ?? 2147483647;
      if (value < min || value > max) {
        throw new Error(`${key} must be between ${min} and ${max}`);
      }
    }
    return value;
  }
  if (!CUSTOM_KEY.test(key)) throw new Error(`"${key}" is not a valid flag name`);
  if (!isValidCustomValue(typeof value === 'number' ? 'float' : typeof value, value)) {
    throw new Error(`Unsupported value for custom flag ${key}`);
  }
  return value;
}

class Roblox {
  constructor({ settings, activity }) {
    this.settings = settings;
    this.activity = activity;
    this.backupDir = path.join(app.getPath('userData'), 'roblox-backups');
    this.detection = null;
    this.detectedAt = 0;
  }

  localAppData() {
    return process.env.LOCALAPPDATA || process.env.APPDATA || '';
  }

  versionsRoot() {
    return path.join(this.localAppData(), 'Roblox', 'Versions');
  }

  findInstalls() {
    const root = this.versionsRoot();
    const installs = [];
    let entries = [];
    try {
      entries = fs.readdirSync(root, { withFileTypes: true });
    } catch {
      return installs;
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || !entry.name.startsWith('version-')) continue;
      const dir = path.join(root, entry.name);
      const exe = path.join(dir, 'RobloxPlayerBeta.exe');
      const studio = path.join(dir, 'RobloxStudioBeta.exe');
      try {
        const stat = fs.statSync(exe);
        installs.push({
          dir,
          exe,
          studio: fs.existsSync(studio),
          version: entry.name.replace(/^version-/, ''),
          modified: stat.mtimeMs,
        });
      } catch {
        /* not a player install */
      }
    }
    installs.sort((a, b) => b.modified - a.modified);
    return installs;
  }

  settingsPathFor(install) {
    return path.join(install.dir, 'ClientSettings', 'ClientAppSettings.json');
  }

  async isRunning() {
    const out = await execFileAsync('tasklist', [
      '/FI',
      'IMAGENAME eq RobloxPlayerBeta.exe',
      '/NH',
    ]);
    return Boolean(out && /RobloxPlayerBeta\.exe/i.test(out));
  }

  readFileSafe(file) {
    try {
      const stat = fs.statSync(file);
      if (stat.size > MAX_SETTINGS_BYTES) {
        return { ok: false, error: 'Configuration file is unexpectedly large; refusing to read it.' };
      }
      const raw = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return { ok: false, error: 'Configuration file is not a JSON object.' };
      }
      return { ok: true, values: parsed, bytes: stat.size, modified: stat.mtime.toISOString() };
    } catch (error) {
      if (error.code === 'ENOENT') return { ok: true, values: {}, missing: true };
      return { ok: false, error: `Could not read configuration: ${error.message}` };
    }
  }

  async status({ force = false } = {}) {
    const fresh = Date.now() - this.detectedAt < 20000;
    if (!force && this.detection && fresh) return this.detection;

    const installs = this.findInstalls();
    const current = installs[0] || null;
    const settingsFile = current ? this.settingsPathFor(current) : null;
    const read = settingsFile ? this.readFileSafe(settingsFile) : { ok: true, values: {} };

    this.detection = {
      platform: process.platform,
      supported: process.platform === 'win32',
      installs: installs.map((install) => ({
        version: install.version,
        dir: install.dir,
        studio: install.studio,
        modified: new Date(install.modified).toISOString(),
      })),
      install: current
        ? { version: current.version, dir: current.dir, exe: current.exe }
        : null,
      settingsPath: settingsFile,
      settings: read.ok
        ? { accessible: true, exists: !read.missing, values: read.values, modified: read.modified || null }
        : { accessible: false, exists: false, values: {}, error: read.error },
      running: await this.isRunning(),
      scannedAt: new Date().toISOString(),
    };
    this.detectedAt = Date.now();
    return this.detection;
  }

  catalog() {
    return FLAGS.map((flag) => ({ ...flag }));
  }

  presets() {
    return PRESETS.map((preset) => ({ ...preset }));
  }

  requireInstall(status) {
    if (!status.supported) {
      throw new Error('Roblox client configuration is only supported on Windows.');
    }
    if (!status.install) {
      throw new Error('No Roblox player installation found under %LOCALAPPDATA%\\Roblox\\Versions.');
    }
    return status;
  }

  backup(file) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const id = `${stamp}-${Math.random().toString(36).slice(2, 7)}`;
    fs.mkdirSync(this.backupDir, { recursive: true });
    const target = path.join(this.backupDir, `${id}.json`);
    if (fs.existsSync(file)) {
      fs.copyFileSync(file, target);
    } else {
      fs.writeFileSync(target, '{}', 'utf8');
    }
    return { id, file: target, createdAt: new Date().toISOString() };
  }

  listBackups() {
    try {
      return fs
        .readdirSync(this.backupDir)
        .filter((name) => name.endsWith('.json'))
        .map((name) => {
          const file = path.join(this.backupDir, name);
          const stat = fs.statSync(file);
          let keys = 0;
          try {
            keys = Object.keys(JSON.parse(fs.readFileSync(file, 'utf8'))).length;
          } catch {
            /* ignore unreadable backups */
          }
          return {
            id: name.replace(/\.json$/, ''),
            createdAt: stat.mtime.toISOString(),
            bytes: stat.size,
            keys,
          };
        })
        .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    } catch {
      return [];
    }
  }

  restoreBackup(id) {
    if (!/^[A-Za-z0-9-]+$/.test(String(id))) throw new Error('Invalid backup id');
    const file = path.join(this.backupDir, `${id}.json`);
    if (!fs.existsSync(file)) throw new Error('Backup not found');
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    const status = this.requireInstall(this.detection || this.findAndReadSync());
    const target = this.settingsPathFor({
      dir: status.install.dir,
    });
    fs.mkdirSync(path.dirname(target), { recursive: true });
    // Snapshot the file being replaced so a restore is itself reversible.
    const before = this.backup(target);
    fs.writeFileSync(target, JSON.stringify(parsed, null, 2), 'utf8');
    this.detection = null;
    this.settings.set({ ...this.settings.get(), profile: 'custom' });
    this.activity.add(
      'fflags',
      `Restored configuration backup ${id}. Previous file saved as backup ${before.id}.`,
    );
    return {
      id,
      keys: Object.keys(parsed).length,
      path: target,
      backupBeforeRestore: before.id,
    };
  }

  findAndReadSync() {
    const install = this.findInstalls()[0] || null;
    return {
      platform: process.platform,
      supported: process.platform === 'win32',
      install: install ? { dir: install.dir, version: install.version } : null,
      installs: [],
    };
  }

  apply(values, { source = 'manual', preset = null, reason = '' } = {}) {
    if (!values || typeof values !== 'object' || Array.isArray(values)) {
      throw new Error('Expected an object of flag values');
    }
    const entries = Object.entries(values);
    if (entries.length === 0) throw new Error('No values to apply');
    if (entries.length > 200) throw new Error('Too many values in one operation');

    const cleaned = {};
    for (const [key, value] of entries) {
      cleaned[key] = validateValue(key, value);
    }

    const status = this.requireInstall(this.detection || this.findAndReadSync());
    const target = this.settingsPathFor({ dir: status.install.dir });
    fs.mkdirSync(path.dirname(target), { recursive: true });

    const existing = this.readFileSafe(target);
    if (!existing.ok) throw new Error(existing.error);

    // Conflicting renderer preferences would leave an ambiguous file.
    for (const [key, value] of Object.entries(cleaned)) {
      const known = FLAG_BY_KEY.get(key);
      if (!known || !known.conflicts || value !== true) continue;
      for (const conflictKey of known.conflicts) {
        if (conflictKey in existing.values) delete existing.values[conflictKey];
        delete cleaned[conflictKey];
      }
    }

    const backup = this.backup(target);
    const merged = { ...existing.values, ...cleaned };
    fs.writeFileSync(target, JSON.stringify(merged, null, 2), 'utf8');
    this.detection = null;

    // Any write that did not come from a fixed preset leaves the configuration
    // in a hand-tuned state, so the active profile becomes Custom.
    if (source !== 'preset') {
      this.settings.set({ ...this.settings.get(), profile: 'custom' });
    }

    const label = preset ? `preset "${preset}"` : reason || 'manual edit';
    this.activity.add(
      'fflags',
      `Wrote ${Object.keys(cleaned).length} flag${Object.keys(cleaned).length === 1 ? '' : 's'} to the Roblox client config (${label}).`,
      { keys: Object.keys(cleaned), source, backup: backup.id },
    );

    return {
      written: Object.keys(cleaned).length,
      keys: Object.keys(cleaned),
      path: target,
      backup: backup.id,
      appliedAt: new Date().toISOString(),
      // Deliberately does not claim the client will honour these values.
      note: 'Written to ClientAppSettings.json. Roblox reads this file at launch; LYNX cannot verify the effect of individual flags.',
    };
  }

  applyPreset(presetId) {
    const preset = PRESETS.find((entry) => entry.id === presetId);
    if (!preset) throw new Error(`Unknown preset "${presetId}"`);
    if (preset.id === 'custom') throw new Error('The Custom preset has no fixed values');
    const result = this.apply(preset.values, { source: 'preset', preset: preset.name });
    this.settings.set({ ...this.settings.get(), profile: preset.id });
    return result;
  }

  exportPayload() {
    const status = this.detection || this.findAndReadSync();
    const pathToFile = status.install ? this.settingsPathFor({ dir: status.install.dir }) : null;
    const read = pathToFile ? this.readFileSafe(pathToFile) : { ok: true, values: {} };
    if (!read.ok) throw new Error(read.error);
    return {
      format: 'lynx.fflags/1',
      exportedAt: new Date().toISOString(),
      values: read.values,
    };
  }

  importPayload(payload) {
    if (!payload || payload.format !== 'lynx.fflags/1') {
      throw new Error('Not a LYNX flag configuration (expected format lynx.fflags/1)');
    }
    if (!payload.values || typeof payload.values !== 'object' || Array.isArray(payload.values)) {
      throw new Error('Configuration has no values object');
    }
    return this.apply(payload.values, { source: 'import', reason: 'imported file' });
  }
}

module.exports = { Roblox, FLAGS, PRESETS, FLAG_BY_KEY, validateValue, clampInt };

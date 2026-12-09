'use strict';

const { FLAGS, PRESETS } = require('../data/fflags');

const FLAG_BY_KEY = new Map(FLAGS.map((flag) => [flag.key, flag]));
const CUSTOM_KEY = /^[A-Za-z][A-Za-z0-9_]{2,80}$/;

const clampInt = (value, min, max) => Math.min(max, Math.max(min, Math.round(value)));

function isValidCustomValue(type, value) {
  if (type === 'bool') return typeof value === 'boolean';
  if (type === 'int') return Number.isInteger(value);
  if (type === 'float') return typeof value === 'number' && Number.isFinite(value);
  if (type === 'string') return typeof value === 'string' && value.length <= 512;
  return false;
}

// This mirrors the native validator. It gates extension manifests before the
// core ever sees them; the core repeats every check because it owns the write.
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
    if (known.type === 'float' && (typeof value !== 'number' || !Number.isFinite(value))) {
      throw new Error(`${key} expects a number`);
    }
    if (known.type === 'string' && (typeof value !== 'string' || value.length > 512)) {
      throw new Error(`${key} expects a string of at most 512 characters`);
    }
    return value;
  }
  if (!CUSTOM_KEY.test(key)) throw new Error(`"${key}" is not a valid flag name`);
  if (!isValidCustomValue(typeof value === 'number' ? 'float' : typeof value, value)) {
    throw new Error(`Unsupported value for custom flag ${key}`);
  }
  return value;
}

/**
 * Roblox module wrapper.
 *
 * All detection, validation and disk I/O now happen in lynx-core.exe. This
 * class keeps the Electron-facing behaviour: profile bookkeeping, activity
 * entries and a short status cache.
 */
class Roblox {
  constructor({ settings, activity, core }) {
    this.settings = settings;
    this.activity = activity;
    this.core = core;
    this.detection = null;
    this.detectedAt = 0;
  }

  async status({ force = false } = {}) {
    const fresh = Date.now() - this.detectedAt < 20000;
    if (!force && this.detection && fresh) return this.detection;

    this.detection = await this.core.request('roblox.status');
    this.detectedAt = Date.now();
    return this.detection;
  }

  catalog() {
    return FLAGS.map((flag) => ({ ...flag }));
  }

  presets() {
    return PRESETS.map((preset) => ({ ...preset }));
  }

  async apply(values, { source = 'manual', preset = null, reason = '' } = {}) {
    const result = await this.core.request('roblox.apply', {
      values,
      source,
      preset: preset || '',
      reason: reason || 'manual edit',
    });
    this.detection = null;

    // Any write that did not come from a fixed preset leaves the configuration
    // in a hand-tuned state, so the active profile becomes Custom.
    if (source !== 'preset') {
      this.settings.set({ ...this.settings.get(), profile: 'custom' });
    }

    const count = result.keys.length;
    const label = preset ? `preset "${preset}"` : reason || 'manual edit';
    this.activity.add(
      'fflags',
      `Wrote ${count} flag${count === 1 ? '' : 's'} to the Roblox client config (${label}).`,
      { keys: result.keys, source, backup: result.backup },
    );
    return result;
  }

  async applyPreset(presetId) {
    const preset = PRESETS.find((entry) => entry.id === presetId);
    if (!preset) throw new Error(`Unknown preset "${presetId}"`);
    if (preset.id === 'custom') throw new Error('The Custom preset has no fixed values');

    const result = await this.core.request('roblox.preset', { preset: presetId });
    this.detection = null;

    // Templates outside the five core profiles are fixed flag sets, but the
    // active profile selector only knows the core five. Mark them Custom
    // instead of silently leaving a stale profile selected.
    const group = preset.group || 'core';
    const activeProfile = group === 'core' ? preset.id : 'custom';
    this.settings.set({ ...this.settings.get(), profile: activeProfile });

    const count = result.keys.length;
    this.activity.add(
      'fflags',
      `Wrote ${count} flag${count === 1 ? '' : 's'} to the Roblox client config (preset "${preset.name}").`,
      {
        keys: result.keys,
        source: 'preset',
        preset: preset.id,
        template: group === 'performance' ? preset.id : null,
        backup: result.backup,
      },
    );
    return result;
  }

  async listBackups() {
    return this.core.request('roblox.backups.list');
  }

  async restoreBackup(id) {
    const result = await this.core.request('roblox.backups.restore', { id });
    this.detection = null;
    this.settings.set({ ...this.settings.get(), profile: 'custom' });
    this.activity.add(
      'fflags',
      `Restored configuration backup ${id}. Previous file saved as backup ${result.backupBeforeRestore}.`,
    );
    return result;
  }

  async exportPayload() {
    return this.core.request('roblox.export');
  }

  async importPayload(payload) {
    const result = await this.core.request('roblox.import', { payload });
    this.detection = null;
    this.settings.set({ ...this.settings.get(), profile: 'custom' });
    const count = result.keys.length;
    this.activity.add(
      'fflags',
      `Wrote ${count} flag${count === 1 ? '' : 's'} to the Roblox client config (imported file).`,
      { keys: result.keys, source: 'import', backup: result.backup },
    );
    return result;
  }
}

module.exports = { Roblox, FLAGS, PRESETS, FLAG_BY_KEY, validateValue, clampInt };

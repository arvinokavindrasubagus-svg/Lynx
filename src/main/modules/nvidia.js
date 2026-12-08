'use strict';

const path = require('node:path');
const crypto = require('node:crypto');
const { app } = require('electron');
const { JsonStore } = require('../lib/store');

/**
 * NVIDIA module.
 *
 * Driver telemetry, base-profile reads and writes all happen in lynx-core.exe
 * over NVAPI. This class adds the Electron-facing pieces: local profile
 * documents for comparison, activity entries and a short status cache.
 */
class Nvidia {
  constructor({ activity, core }) {
    this.activity = activity;
    this.core = core;
    this.store = new JsonStore(path.join(app.getPath('userData'), 'nvidia-profiles.json'), {
      profiles: [],
    });
    this.cache = null;
    this.cacheAt = 0;
  }

  async status({ force = false } = {}) {
    const fresh = Date.now() - this.cacheAt < 15000;
    if (!force && this.cache && fresh) {
      return { ...this.cache, profiles: this.listProfiles() };
    }

    const status = await this.core.request('nvidia.status', {}, { timeout: 30000 });
    this.cache = status;
    this.cacheAt = Date.now();
    return { ...status, profiles: this.listProfiles() };
  }

  driverProfile() {
    this.cacheAt = 0;
    return this.core.request('nvidia.profile.get', {}, { timeout: 30000 });
  }

  async applyDriver(entries, { confirm = false } = {}) {
    const result = await this.core.request(
      'nvidia.profile.apply',
      { entries, confirm: Boolean(confirm) },
      { timeout: 30000 },
    );
    this.cacheAt = 0;

    const keys = Array.isArray(result.applied) ? result.applied : [];
    this.activity.add(
      'nvidia',
      `Wrote ${keys.length} setting${keys.length === 1 ? '' : 's'} to the NVIDIA base profile (${keys.join(', ')}).`,
      { keys, values: result.values, backup: result.backup?.id },
    );
    return result;
  }

  async resetDriver({ confirm = false } = {}) {
    const result = await this.core.request(
      'nvidia.profile.reset',
      { confirm: Boolean(confirm) },
      { timeout: 30000 },
    );
    this.cacheAt = 0;
    this.activity.add(
      'nvidia',
      'Reset the managed NVIDIA base-profile settings to driver defaults.',
      { backup: result.backup?.id },
    );
    return result;
  }

  listDriverBackups() {
    return this.core.request('nvidia.backups.list');
  }

  async restoreDriverBackup(id, { confirm = false } = {}) {
    const result = await this.core.request(
      'nvidia.backups.restore',
      { id, confirm: Boolean(confirm) },
      { timeout: 30000 },
    );
    this.cacheAt = 0;
    this.activity.add(
      'nvidia',
      `Restored NVIDIA driver settings from backup ${id}. Previous state saved as ${result.backupBeforeRestore}.`,
    );
    return result;
  }

  listProfiles() {
    return this.store.get().profiles;
  }

  /** Which labels the driver currently accepts, keyed by setting name. */
  async settingCatalog() {
    const status = await this.status();
    const catalog = new Map();
    for (const setting of status.settings || []) {
      catalog.set(setting.key, new Set(setting.options || []));
    }
    return catalog;
  }

  async saveProfile({ name, entries, notes = '' }) {
    const cleanName = String(name || '').trim().slice(0, 60);
    if (cleanName.length < 2) throw new Error('Profile name must be at least 2 characters');
    if (!entries || typeof entries !== 'object') throw new Error('Profile entries must be an object');

    const catalog = await this.settingCatalog();
    const cleaned = {};
    for (const [key, value] of Object.entries(entries)) {
      const options = catalog.get(key);
      if (!options) throw new Error(`Unknown driver setting "${key}"`);
      if (!options.has(value)) throw new Error(`"${value}" is not a valid value for ${key}`);
      cleaned[key] = value;
    }
    if (!Object.keys(cleaned).length) throw new Error('Select at least one setting');

    const profile = {
      id: crypto.randomUUID(),
      name: cleanName,
      notes: String(notes || '').slice(0, 500),
      entries: cleaned,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.store.update((current) => {
      current.profiles.unshift(profile);
      current.profiles = current.profiles.slice(0, 50);
      return current;
    });
    this.activity.add('nvidia', `Saved local NVIDIA profile "${cleanName}" (not applied to driver).`);
    return profile;
  }

  removeProfile(id) {
    let removed = null;
    this.store.update((current) => {
      removed = current.profiles.find((profile) => profile.id === id) || null;
      current.profiles = current.profiles.filter((profile) => profile.id !== id);
      return current;
    });
    if (!removed) throw new Error('Profile not found');
    this.activity.add('nvidia', `Removed local NVIDIA profile "${removed.name}".`);
    return { removed: removed.id };
  }

  compareProfiles(leftId, rightId) {
    const profiles = this.listProfiles();
    const left = profiles.find((profile) => profile.id === leftId);
    const right = profiles.find((profile) => profile.id === rightId);
    if (!left || !right) throw new Error('Both profiles must exist');
    const keys = new Set([...Object.keys(left.entries), ...Object.keys(right.entries)]);
    return {
      left: { id: left.id, name: left.name },
      right: { id: right.id, name: right.name },
      rows: [...keys].map((key) => ({
        key,
        left: left.entries[key] ?? null,
        right: right.entries[key] ?? null,
        same: (left.entries[key] ?? null) === (right.entries[key] ?? null),
      })),
    };
  }

  exportPayload() {
    return {
      format: 'lynx.nvidia-profiles/1',
      exportedAt: new Date().toISOString(),
      profiles: this.listProfiles(),
    };
  }

  async importPayload(payload) {
    if (!payload || payload.format !== 'lynx.nvidia-profiles/1' || !Array.isArray(payload.profiles)) {
      throw new Error('Not a LYNX NVIDIA profile document');
    }

    // Imported files are untrusted. Every entry must exist in the live driver
    // catalog before it can be stored, so a later Apply cannot send junk.
    const catalog = await this.settingCatalog();
    if (!catalog.size) {
      throw new Error('NVIDIA driver settings are unavailable, so imported profiles cannot be validated');
    }

    const accepted = [];
    let skipped = 0;
    let droppedEntries = 0;
    for (const raw of payload.profiles.slice(0, 50)) {
      const name = String(raw?.name || '').trim().slice(0, 60);
      if (name.length < 2) {
        skipped += 1;
        continue;
      }
      const entries = {};
      for (const [key, value] of Object.entries(raw?.entries || {})) {
        const options = catalog.get(key);
        if (typeof value === 'string' && options && options.has(value)) {
          entries[key] = value;
        } else {
          droppedEntries += 1;
        }
      }
      if (!Object.keys(entries).length) {
        skipped += 1;
        continue;
      }
      accepted.push({
        id: crypto.randomUUID(),
        name,
        notes: String(raw?.notes || '').slice(0, 500),
        entries,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    }

    this.store.update((current) => {
      for (const profile of accepted) current.profiles.unshift(profile);
      current.profiles = current.profiles.slice(0, 50);
      return current;
    });

    const detail = [
      `Imported ${accepted.length} local NVIDIA profile(s).`,
      skipped ? `${skipped} skipped.` : '',
      droppedEntries ? `${droppedEntries} invalid setting(s) dropped.` : '',
    ]
      .filter(Boolean)
      .join(' ');
    this.activity.add('nvidia', detail);
    return { imported: accepted.length, skipped, droppedEntries };
  }
}

module.exports = { Nvidia };

'use strict';

const path = require('node:path');
const crypto = require('node:crypto');
const fs = require('node:fs');
const { app } = require('electron');
const { JsonStore } = require('../lib/store');
const {
  PERMISSIONS,
  ACTION_TYPES,
  ACTION_PERMISSION,
  CATEGORIES,
  SAMPLES,
  MAX_MANIFEST_BYTES,
} = require('../data/extensions');
const { validateValue } = require('./roblox');
const { PROFILES } = require('./settings');

const PERMISSION_IDS = new Set(PERMISSIONS.map((permission) => permission.id));
const ACTION_TYPE_SET = new Set(ACTION_TYPES);
const CATEGORY_SET = new Set(CATEGORIES);
const ID_PATTERN = /^[a-z0-9][a-z0-9._-]{2,63}$/;
const SEMVER = /^\d+\.\d+\.\d+$/;

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    const keys = Object.keys(value).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

const hashManifest = (manifest) =>
  crypto.createHash('sha256').update(canonical(manifest)).digest('hex');

const str = (value, max) => String(value ?? '').trim().slice(0, max);

function validateAction(action, permissions) {
  if (!action || typeof action !== 'object') throw new Error('Each action must be an object');
  const type = str(action.type, 40);
  if (!ACTION_TYPE_SET.has(type)) throw new Error(`Unsupported action type "${type}"`);
  const required = ACTION_PERMISSION[type];
  if (!permissions.has(required)) {
    throw new Error(`Action "${action.id}" requires the ${required} permission to be declared`);
  }
  const id = str(action.id, 60);
  if (!/^[a-z0-9][a-z0-9-]{1,59}$/.test(id)) throw new Error(`Invalid action id "${id}"`);
  const params = action.params && typeof action.params === 'object' ? action.params : {};

  if (type === 'set-fflag') {
    validateValue(params.key, params.value);
  } else if (type === 'set-setting') {
    if (params.path !== 'profile' || !PROFILES.includes(params.value) || params.value === 'custom') {
      throw new Error('set-setting supports fixed performance profiles only');
    }
  } else if (type === 'toggle-shader') {
    if (typeof params.id !== 'string' || !/^[a-z0-9-]{2,40}$/.test(params.id)) {
      throw new Error('toggle-shader needs a valid shader id');
    }
    if (typeof params.active !== 'boolean') throw new Error('toggle-shader needs an active boolean');
  } else if (type === 'open-external') {
    let url;
    try {
      url = new URL(String(params.url));
    } catch {
      throw new Error('open-external needs a valid URL');
    }
    if (url.protocol !== 'https:') throw new Error('Only https links can be opened');
  }

  return {
    id,
    label: str(action.label, 60) || id,
    description: str(action.description, 240),
    type,
    params,
  };
}

function validateManifest(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Manifest must be a JSON object');
  }
  const bytes = Buffer.byteLength(JSON.stringify(raw));
  if (bytes > MAX_MANIFEST_BYTES) throw new Error('Manifest is too large');

  const id = str(raw.id, 64);
  if (!ID_PATTERN.test(id)) throw new Error('Invalid extension id');
  const name = str(raw.name, 60);
  if (name.length < 2) throw new Error('Extension name is required');
  const version = str(raw.version, 20);
  if (!SEMVER.test(version)) throw new Error('Version must be semver, e.g. 1.0.0');
  const publisher = str(raw.publisher, 60);
  if (publisher.length < 2) throw new Error('Publisher is required');
  const category = str(raw.category, 20);
  if (!CATEGORY_SET.has(category)) throw new Error(`Unknown category "${category}"`);

  const declared = Array.isArray(raw.permissions) ? raw.permissions : [];
  const permissions = new Set();
  for (const permission of declared) {
    if (!PERMISSION_IDS.has(permission)) throw new Error(`Unknown permission "${permission}"`);
    permissions.add(permission);
  }

  const actionsRaw = Array.isArray(raw.actions) ? raw.actions : [];
  if (actionsRaw.length > 24) throw new Error('Too many actions in one extension');
  const actions = actionsRaw.map((action) => validateAction(action, permissions));

  return {
    schema: 1,
    id,
    name,
    version,
    publisher,
    description: str(raw.description, 600),
    category,
    permissions: [...permissions],
    actions,
  };
}

class Extensions {
  constructor({ activity, handlers }) {
    this.activity = activity;
    this.handlers = handlers;
    this.store = new JsonStore(path.join(app.getPath('userData'), 'extensions.json'), {
      extensions: [],
    });
    this.seed();
  }

  seed() {
    const current = this.store.get();
    const existing = new Set(current.extensions.map((entry) => entry.manifest.id));
    const missing = SAMPLES.filter((sample) => !existing.has(sample.id));
    if (!missing.length) return;
    this.store.update((state) => {
      for (const sample of missing) {
        const manifest = validateManifest(sample);
        state.extensions.push({
          manifest,
          integrity: hashManifest(manifest),
          installedAt: new Date().toISOString(),
          enabled: false,
          bundled: true,
          granted: [...manifest.permissions],
          rating: 0,
        });
      }
      return state;
    });
  }

  raw() {
    return this.store.get().extensions;
  }

  verify(entry) {
    return hashManifest(entry.manifest) === entry.integrity;
  }

  list() {
    return this.raw().map((entry) => {
      const integrityOk = this.verify(entry);
      return {
        ...entry,
        integrityOk,
        status: integrityOk ? 'verified' : 'tampered',
      };
    });
  }

  permissionsCatalog() {
    return PERMISSIONS;
  }

  install(rawManifest) {
    const manifest = validateManifest(rawManifest);
    const integrity = hashManifest(manifest);
    let outcome = { id: manifest.id, updated: false };

    this.store.update((state) => {
      const existing = state.extensions.find((entry) => entry.manifest.id === manifest.id);
      if (existing) {
        const [oldMajor, oldMinor, oldPatch] = existing.manifest.version.split('.').map(Number);
        const [major, minor, patch] = manifest.version.split('.').map(Number);
        const newer =
          major > oldMajor ||
          (major === oldMajor && minor > oldMinor) ||
          (major === oldMajor && minor === oldMinor && patch > oldPatch);
        if (!newer) throw new Error(`Version ${manifest.version} is not newer than installed ${existing.manifest.version}`);
        existing.manifest = manifest;
        existing.integrity = integrity;
        existing.enabled = false;
        existing.granted = existing.granted.filter((permission) => manifest.permissions.includes(permission));
        existing.updatedAt = new Date().toISOString();
        outcome = { id: manifest.id, updated: true };
        return state;
      }
      state.extensions.push({
        manifest,
        integrity,
        installedAt: new Date().toISOString(),
        enabled: false,
        bundled: false,
        granted: [],
        rating: 0,
      });
      return state;
    });

    this.activity.add(
      'extension',
      `${outcome.updated ? 'Updated' : 'Installed'} extension "${manifest.name}" ${manifest.version} (${manifest.publisher}).`,
    );
    return outcome;
  }

  installFromFile(file) {
    const stat = fs.statSync(file);
    if (stat.size > MAX_MANIFEST_BYTES) throw new Error('Manifest file is too large');
    const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error('Manifest is not valid JSON');
    }
    return this.install(parsed);
  }

  remove(id) {
    let name = null;
    this.store.update((state) => {
      const entry = state.extensions.find((candidate) => candidate.manifest.id === id);
      if (!entry) throw new Error('Extension not found');
      name = entry.manifest.name;
      state.extensions = state.extensions.filter((candidate) => candidate !== entry);
      return state;
    });
    this.activity.add('extension', `Removed extension "${name}".`);
    return { removed: id };
  }

  setEnabled(id, enabled) {
    let name = null;
    this.store.update((state) => {
      const entry = state.extensions.find((candidate) => candidate.manifest.id === id);
      if (!entry) throw new Error('Extension not found');
      if (!this.verify(entry)) throw new Error('Integrity check failed; reinstall this extension');
      entry.enabled = Boolean(enabled);
      name = entry.manifest.name;
      return state;
    });
    this.activity.add('extension', `${enabled ? 'Enabled' : 'Disabled'} extension "${name}".`);
    return this.list().find((entry) => entry.manifest.id === id);
  }

  setPermissions(id, permissions) {
    if (!Array.isArray(permissions)) throw new Error('Permissions must be an array');
    this.store.update((state) => {
      const entry = state.extensions.find((candidate) => candidate.manifest.id === id);
      if (!entry) throw new Error('Extension not found');
      // An extension can only ever be granted permissions it declares.
      const declared = new Set(entry.manifest.permissions);
      entry.granted = [...new Set(permissions)].filter((permission) => declared.has(permission));
      if (entry.granted.length !== entry.manifest.permissions.length) entry.enabled = false;
      return state;
    });
    return this.list().find((entry) => entry.manifest.id === id);
  }

  rate(id, rating) {
    const value = Number(rating);
    if (!Number.isInteger(value) || value < 0 || value > 5) throw new Error('Rating must be 0-5');
    this.store.update((state) => {
      const entry = state.extensions.find((candidate) => candidate.manifest.id === id);
      if (!entry) throw new Error('Extension not found');
      entry.rating = value;
      return state;
    });
    return this.list().find((entry) => entry.manifest.id === id);
  }

  /**
   * Executes a declared action. Every gate is real: integrity, enabled state,
   * declared permission, granted permission, and a handler for that action type.
   */
  async runAction(id, actionId) {
    const entry = this.raw().find((candidate) => candidate.manifest.id === id);
    if (!entry) throw new Error('Extension not found');
    if (!this.verify(entry)) throw new Error('Integrity check failed; action blocked');
    if (!entry.enabled) throw new Error('Enable the extension before running its actions');

    const action = entry.manifest.actions.find((candidate) => candidate.id === actionId);
    if (!action) throw new Error('Action not found');

    const required = ACTION_PERMISSION[action.type];
    if (!entry.granted.includes(required)) {
      throw new Error(`Permission ${required} has not been granted`);
    }

    let result;
    if (action.type === 'set-fflag') {
      result = await this.handlers.applyFlags(
        { [action.params.key]: action.params.value },
        entry.manifest.name,
      );
    } else if (action.type === 'set-setting') {
      result = await this.handlers.setProfile(action.params.value);
    } else if (action.type === 'toggle-shader') {
      result = await this.handlers.toggleShader(action.params.id, action.params.active);
    } else if (action.type === 'open-external') {
      await this.handlers.openExternal(action.params.url);
      result = { opened: action.params.url };
    } else {
      throw new Error('Unsupported action');
    }

    this.activity.add(
      'extension',
      `Ran "${action.label}" from extension "${entry.manifest.name}".`,
    );
    return result;
  }
}

module.exports = { Extensions, validateManifest, hashManifest };

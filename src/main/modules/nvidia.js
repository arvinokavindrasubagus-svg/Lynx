'use strict';

const path = require('node:path');
const crypto = require('node:crypto');
const { app } = require('electron');
const { execFile } = require('node:child_process');
const { JsonStore } = require('../lib/store');

const execFileAsync = (file, args, timeout = 6000) =>
  new Promise((resolve) => {
    execFile(file, args, { timeout, windowsHide: true }, (error, stdout) => {
      resolve(error ? null : String(stdout));
    });
  });

// "0" is a valid reading; "N/A" and blanks are not. Never collapse them.
const toNumber = (value) => {
  const numeric = Number(String(value).trim());
  return Number.isFinite(numeric) ? numeric : null;
};

/**
 * A small, honest subset of NVIDIA Profile Inspector settings. LYNX stores
 * these locally for inspection and comparison. It does not talk to NVAPI and
 * cannot write driver profiles, so every surface says so.
 */
const DRIVER_SETTINGS = [
  {
    key: 'Frame Rate Limiter',
    group: 'Sync',
    values: ['Off', '30', '60', '120', '144', '240'],
    note: 'Prototype value. Real profile values are hexadecimal.',
  },
  {
    key: 'Power Management Mode',
    group: 'Power',
    values: ['Adaptive', 'Optimal power', 'Prefer maximum performance'],
  },
  {
    key: 'Low Latency Mode',
    group: 'Sync',
    values: ['Off', 'On', 'Ultra'],
  },
  {
    key: 'Vertical Sync',
    group: 'Sync',
    values: ['Off', 'On', 'Fast', 'Adaptive'],
  },
  {
    key: 'Texture Filtering - Quality',
    group: 'Quality',
    values: ['High performance', 'Performance', 'Quality', 'High quality'],
  },
  {
    key: 'Antialiasing - Mode',
    group: 'Quality',
    values: ['Off', 'Application-controlled', 'Override'],
  },
  {
    key: 'Shader Cache Size',
    group: 'Cache',
    values: ['Disabled', 'Driver default', 'Unlimited'],
  },
];

class Nvidia {
  constructor({ activity }) {
    this.activity = activity;
    this.store = new JsonStore(path.join(app.getPath('userData'), 'nvidia-profiles.json'), {
      profiles: [],
    });
    this.cache = null;
    this.cacheAt = 0;
  }

  async queryGpus() {
    if (this.cache && Date.now() - this.cacheAt < 30000) return this.cache;

    const smi = await execFileAsync('nvidia-smi', [
      '--query-gpu=name,driver_version,memory.total,memory.used,temperature.gpu,utilization.gpu',
      '--format=csv,noheader,nounits',
    ]);

    let gpus = [];
    let source = 'none';

    if (smi) {
      gpus = smi
        .split(/\r?\n/)
        .filter(Boolean)
        .map((line) => {
          const [name, driver, total, used, temp, util] = line.split(',').map((v) => v.trim());
          return {
            name,
            driver,
            memoryTotalMB: toNumber(total),
            memoryUsedMB: toNumber(used),
            temperatureC: toNumber(temp),
            utilizationPct: toNumber(util),
          };
        });
      source = 'nvidia-smi';
    } else if (process.platform === 'win32') {
      const raw = await execFileAsync('powershell.exe', [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        'Get-CimInstance Win32_VideoController | Select-Object Name,DriverVersion,AdapterRAM | ConvertTo-Json -Compress',
      ]);
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          const list = Array.isArray(parsed) ? parsed : [parsed];
          gpus = list.map((gpu) => ({
            name: gpu.Name,
            driver: gpu.DriverVersion || 'unknown',
            memoryTotalMB: gpu.AdapterRAM ? Math.round(gpu.AdapterRAM / 1024 / 1024) : null,
            memoryUsedMB: null,
            temperatureC: null,
            utilizationPct: null,
          }));
          if (gpus.length) source = 'wmi';
        } catch {
          /* fall through with no GPUs */
        }
      }
    }

    this.cache = { gpus, source };
    this.cacheAt = Date.now();
    return this.cache;
  }

  async status() {
    const { gpus, source } = await this.queryGpus();
    const nvidia = gpus.filter((gpu) => /nvidia/i.test(gpu.name || ''));
    return {
      gpus,
      nvidiaGpus: nvidia,
      source,
      nvidiaSmi: source === 'nvidia-smi',
      // The only honest value here. No NVAPI integration exists.
      driverWriteSupported: false,
      settings: DRIVER_SETTINGS,
      profiles: this.listProfiles(),
      limitNote:
        'GPU details are read from nvidia-smi or Windows WMI. Profiles below are local documents only — they are never sent to the driver.',
    };
  }

  listProfiles() {
    return this.store.get().profiles;
  }

  saveProfile({ name, entries, notes = '' }) {
    const cleanName = String(name || '').trim().slice(0, 60);
    if (cleanName.length < 2) throw new Error('Profile name must be at least 2 characters');
    if (!entries || typeof entries !== 'object') throw new Error('Profile entries must be an object');

    const allowed = new Set(DRIVER_SETTINGS.map((setting) => setting.key));
    const cleaned = {};
    for (const [key, value] of Object.entries(entries)) {
      if (!allowed.has(key)) throw new Error(`Unknown driver setting "${key}"`);
      const definition = DRIVER_SETTINGS.find((setting) => setting.key === key);
      if (!definition.values.includes(value)) {
        throw new Error(`"${value}" is not a valid value for ${key}`);
      }
      cleaned[key] = value;
    }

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
      driverWriteSupported: false,
      profiles: this.listProfiles(),
    };
  }

  importPayload(payload) {
    if (!payload || payload.format !== 'lynx.nvidia-profiles/1' || !Array.isArray(payload.profiles)) {
      throw new Error('Not a LYNX NVIDIA profile document');
    }
    const imported = [];
    this.store.update((current) => {
      for (const raw of payload.profiles.slice(0, 50)) {
        const name = String(raw?.name || '').trim().slice(0, 60);
        if (name.length < 2) continue;
        const entries = {};
        for (const [key, value] of Object.entries(raw?.entries || {})) {
          const definition = DRIVER_SETTINGS.find((setting) => setting.key === key);
          if (definition && definition.values.includes(value)) entries[key] = value;
        }
        const profile = {
          id: crypto.randomUUID(),
          name,
          notes: String(raw?.notes || '').slice(0, 500),
          entries,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        current.profiles.unshift(profile);
        imported.push(profile);
      }
      current.profiles = current.profiles.slice(0, 50);
      return current;
    });
    this.activity.add('nvidia', `Imported ${imported.length} local NVIDIA profile(s).`);
    return { imported: imported.length };
  }
}

module.exports = { Nvidia, DRIVER_SETTINGS };

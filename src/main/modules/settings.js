'use strict';

const path = require('node:path');
const { app } = require('electron');
const { JsonStore } = require('../lib/store');

const DEFAULTS = {
  profile: 'balanced',
  appearance: {
    glass: 68,
    blur: 20,
    motion: 1,
    radius: 18,
    grain: true,
  },
  dashboard: {
    layout: 'grid',
    panels: {
      status: true,
      profile: true,
      gpu: true,
      graphics: true,
      extensions: true,
      activity: true,
    },
  },
  livebar: {
    opacity: 84,
    controls: {
      profile: true,
      fps: true,
      quality: true,
      shader: true,
      extensions: true,
      appearance: true,
      status: true,
    },
  },
  onboarding: { completed: false },
};

const PROFILES = ['performance', 'balanced', 'quality', 'low-resource', 'custom'];
const PANELS = Object.keys(DEFAULTS.dashboard.panels);
const LIVE_CONTROLS = Object.keys(DEFAULTS.livebar.controls);

const clamp = (value, min, max, fallback) =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback;

const bool = (value, fallback) => (typeof value === 'boolean' ? value : fallback);

function sanitize(input, base) {
  const out = structuredClone(base);
  if (!input || typeof input !== 'object') return out;

  if (PROFILES.includes(input.profile)) out.profile = input.profile;

  if (input.appearance && typeof input.appearance === 'object') {
    const a = input.appearance;
    out.appearance.glass = clamp(a.glass, 20, 100, out.appearance.glass);
    out.appearance.blur = clamp(a.blur, 0, 40, out.appearance.blur);
    out.appearance.motion = clamp(a.motion, 0, 2, out.appearance.motion);
    out.appearance.radius = clamp(a.radius, 0, 28, out.appearance.radius);
    out.appearance.grain = bool(a.grain, out.appearance.grain);
  }

  if (input.dashboard && typeof input.dashboard === 'object') {
    if (input.dashboard.layout === 'grid' || input.dashboard.layout === 'list') {
      out.dashboard.layout = input.dashboard.layout;
    }
    if (input.dashboard.panels && typeof input.dashboard.panels === 'object') {
      for (const key of PANELS) {
        out.dashboard.panels[key] = bool(input.dashboard.panels[key], out.dashboard.panels[key]);
      }
    }
  }

  if (input.livebar && typeof input.livebar === 'object') {
    out.livebar.opacity = clamp(input.livebar.opacity, 30, 100, out.livebar.opacity);
    if (input.livebar.controls && typeof input.livebar.controls === 'object') {
      for (const key of LIVE_CONTROLS) {
        out.livebar.controls[key] = bool(
          input.livebar.controls[key],
          out.livebar.controls[key],
        );
      }
    }
  }

  if (input.onboarding && typeof input.onboarding === 'object') {
    out.onboarding.completed = bool(input.onboarding.completed, out.onboarding.completed);
  }

  return out;
}

class Settings {
  constructor() {
    this.store = new JsonStore(path.join(app.getPath('userData'), 'settings.json'), DEFAULTS);
  }

  get() {
    return sanitize(this.store.get(), DEFAULTS);
  }

  set(patch) {
    const next = sanitize(patch, this.get());
    return this.store.set(next);
  }

  reset() {
    return this.store.set(structuredClone(DEFAULTS));
  }

  update(fn) {
    return this.store.update((current) => sanitize(fn(sanitize(current, DEFAULTS)), DEFAULTS));
  }
}

module.exports = { Settings, DEFAULTS, PROFILES, PANELS, LIVE_CONTROLS };

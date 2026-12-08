'use strict';

/**
 * Extension model.
 *
 * Extensions in LYNX are declarative: a manifest plus a list of actions drawn
 * from a fixed vocabulary. They cannot ship or execute arbitrary code. That is
 * a deliberate security boundary, not a missing feature.
 *
 * Every action requires a permission and is validated in the main process
 * before it is allowed to touch anything.
 */
const PERMISSIONS = [
  {
    id: 'fflags:write',
    label: 'Write configuration flags',
    description: 'Apply flag values to the local Roblox configuration file.',
    risk: 'writes',
  },
  {
    id: 'settings:write',
    label: 'Change LYNX settings',
    description: 'Switch performance profile and appearance settings.',
    risk: 'writes',
  },
  {
    id: 'shaders:toggle',
    label: 'Toggle shader previews',
    description: 'Enable or disable shader packs in the preview library.',
    risk: 'local',
  },
  {
    id: 'shell:open',
    label: 'Open external links',
    description: 'Open an HTTPS link in the system browser after confirmation.',
    risk: 'network',
  },
];

const ACTION_TYPES = ['set-fflag', 'set-setting', 'toggle-shader', 'open-external'];

const ACTION_PERMISSION = {
  'set-fflag': 'fflags:write',
  'set-setting': 'settings:write',
  'toggle-shader': 'shaders:toggle',
  'open-external': 'shell:open',
};

const CATEGORIES = ['performance', 'interface', 'visuals', 'utility'];

const SAMPLES = [
  {
    schema: 1,
    id: 'lynx.clean-hud',
    name: 'Clean HUD',
    version: '1.0.0',
    publisher: 'LYNX Samples',
    description:
      'Trims decorative rendering so the scene stays readable: disables post-processing and pulls grass draw distance in.',
    category: 'interface',
    permissions: ['fflags:write'],
    actions: [
      {
        id: 'disable-postfx',
        label: 'Disable post-processing',
        description: 'Writes FFlagDisablePostFx = true.',
        type: 'set-fflag',
        params: { key: 'FFlagDisablePostFx', value: true },
      },
      {
        id: 'trim-grass',
        label: 'Trim grass distance',
        description: 'Writes grass draw distances to 0.',
        type: 'set-fflag',
        params: { key: 'FIntFRMMaxGrassDistance', value: 0 },
      },
    ],
  },
  {
    schema: 1,
    id: 'lynx.low-latency',
    name: 'Low Latency',
    version: '0.4.2',
    publisher: 'LYNX Samples',
    description:
      'Pairs a high frame cap with the Performance profile. Useful on desktop GPUs with headroom.',
    category: 'performance',
    permissions: ['fflags:write', 'settings:write'],
    actions: [
      {
        id: 'cap-240',
        label: 'Set frame cap to 240',
        description: 'Writes DFIntTaskSchedulerTargetFps = 240.',
        type: 'set-fflag',
        params: { key: 'DFIntTaskSchedulerTargetFps', value: 240 },
      },
      {
        id: 'profile-performance',
        label: 'Switch to Performance profile',
        description: 'Changes the LYNX profile and applies its flag set.',
        type: 'set-setting',
        params: { path: 'profile', value: 'performance' },
      },
    ],
  },
  {
    schema: 1,
    id: 'lynx.mono-studies',
    name: 'Mono Studies',
    version: '1.1.0',
    publisher: 'LYNX Samples',
    description:
      'Enables the monochrome shader studies in the local preview library. Preview only; Roblox rendering is never modified.',
    category: 'visuals',
    permissions: ['shaders:toggle'],
    actions: [
      {
        id: 'enable-grade',
        label: 'Enable Mono Grade preview',
        description: 'Turns on the Mono Grade shader preview.',
        type: 'toggle-shader',
        params: { id: 'mono-grade', active: true },
      },
      {
        id: 'enable-grain',
        label: 'Enable Grain preview',
        description: 'Turns on the Film Grain shader preview.',
        type: 'toggle-shader',
        params: { id: 'film-grain', active: true },
      },
    ],
  },
];

const MAX_MANIFEST_BYTES = 64 * 1024;

module.exports = {
  PERMISSIONS,
  ACTION_TYPES,
  ACTION_PERMISSION,
  CATEGORIES,
  SAMPLES,
  MAX_MANIFEST_BYTES,
};

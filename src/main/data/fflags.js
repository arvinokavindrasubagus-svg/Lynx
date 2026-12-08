'use strict';

/**
 * Flag catalog.
 *
 * IMPORTANT: Roblox does not publish or support fast flags. Nothing in this
 * catalog is verified by LYNX against a running Roblox client, and no entry
 * here claims to produce a particular effect. `status` describes how well the
 * *key name* is established, not whether it will do anything useful:
 *
 *   documented  - key has appeared in publicly documented flag lists
 *   unverified  - key is plausible but LYNX could not confirm it
 *   deprecated  - key is believed to have been removed upstream
 *   unsupported - key is not exposed by the client on this platform
 *
 * The UI renders these states verbatim and never upgrades them on its own.
 */
const FLAGS = [
  {
    key: 'DFIntTaskSchedulerTargetFps',
    name: 'Frame rate cap',
    category: 'performance',
    type: 'int',
    min: 15,
    max: 360,
    unit: 'fps',
    status: 'documented',
    description:
      'Sets the task scheduler target frame rate. Commonly used to cap FPS. Roblox also applies its own cap in some menus.',
    conflicts: [],
  },
  {
    key: 'DFIntDebugFRMQualityLevelOverride',
    name: 'Graphics quality override',
    category: 'rendering',
    type: 'int',
    min: 1,
    max: 21,
    unit: 'level',
    status: 'documented',
    description:
      'Overrides the FRM quality level. Higher values enable more geometry, lighting and post effects. Exact visuals vary by experience.',
    conflicts: [],
  },
  {
    key: 'DFFlagDebugGraphicsPreferD3D11',
    name: 'Prefer Direct3D 11',
    category: 'rendering',
    type: 'bool',
    status: 'documented',
    description:
      'Asks the Windows client to prefer the Direct3D 11 backend. Ignored on other platforms. Can conflict with the other renderer preferences.',
    conflicts: [
      'DFFlagDebugGraphicsPreferVulkan',
      'DFFlagDebugGraphicsPreferOpenGL',
    ],
  },
  {
    key: 'DFFlagDebugGraphicsPreferVulkan',
    name: 'Prefer Vulkan',
    category: 'rendering',
    type: 'bool',
    status: 'documented',
    description:
      'Asks the Windows client to prefer a Vulkan backend where the device supports it. Support varies by GPU and driver.',
    conflicts: [
      'DFFlagDebugGraphicsPreferD3D11',
      'DFFlagDebugGraphicsPreferOpenGL',
    ],
  },
  {
    key: 'DFFlagDebugGraphicsPreferOpenGL',
    name: 'Prefer OpenGL',
    category: 'rendering',
    type: 'bool',
    status: 'documented',
    description:
      'Asks the client to prefer an OpenGL backend. Historically used on older or problematic drivers.',
    conflicts: [
      'DFFlagDebugGraphicsPreferD3D11',
      'DFFlagDebugGraphicsPreferVulkan',
    ],
  },
  {
    key: 'FIntFRMMaxGrassDistance',
    name: 'Max grass distance',
    category: 'rendering',
    type: 'int',
    min: 0,
    max: 500,
    unit: 'studs',
    status: 'unverified',
    description:
      'Upper bound for decorative grass rendering. Community lists pair it with the min distance flag. Confirmed only to be written to config in this build.',
    conflicts: [],
  },
  {
    key: 'FIntFRMMinGrassDistance',
    name: 'Min grass distance',
    category: 'rendering',
    type: 'int',
    min: 0,
    max: 500,
    unit: 'studs',
    status: 'unverified',
    description:
      'Lower bound for decorative grass rendering. Paired with the max distance flag in community configurations.',
    conflicts: [],
  },
  {
    key: 'FFlagDisablePostFx',
    name: 'Disable post-processing',
    category: 'rendering',
    type: 'bool',
    status: 'unverified',
    description:
      'Reported to disable post-processing effects such as bloom and depth of field. LYNX has not verified this key against a current client.',
    conflicts: [],
  },
  {
    key: 'FFlagHandleAltEnterFullscreenManually',
    name: 'Manual Alt+Enter fullscreen',
    category: 'interface',
    type: 'bool',
    status: 'documented',
    description:
      'Changes how Alt+Enter fullscreen is handled by the client window. Interface behaviour only; no rendering impact.',
    conflicts: [],
  },
  {
    key: 'DFFlagDebugPauseVoxelizer',
    name: 'Pause voxelizer (debug)',
    category: 'experimental',
    type: 'bool',
    status: 'unverified',
    description:
      'Debug switch associated with terrain voxel work. Present in community lists; not validated here. Treat as experimental.',
    conflicts: [],
  },
];

const PRESETS = [
  {
    id: 'performance',
    name: 'Performance',
    description: 'Maximum frame rate, lowest rendering cost.',
    values: {
      DFIntTaskSchedulerTargetFps: 240,
      DFIntDebugFRMQualityLevelOverride: 1,
      FIntFRMMaxGrassDistance: 0,
      FIntFRMMinGrassDistance: 0,
      FFlagDisablePostFx: true,
    },
  },
  {
    id: 'balanced',
    name: 'Balanced',
    description: 'Smooth frame pacing with moderate visual quality.',
    values: {
      DFIntTaskSchedulerTargetFps: 120,
      DFIntDebugFRMQualityLevelOverride: 8,
      FIntFRMMaxGrassDistance: 60,
      FIntFRMMinGrassDistance: 20,
    },
  },
  {
    id: 'quality',
    name: 'Visual Quality',
    description: 'Higher quality rendering at a lower frame cap.',
    values: {
      DFIntTaskSchedulerTargetFps: 60,
      DFIntDebugFRMQualityLevelOverride: 21,
      FIntFRMMaxGrassDistance: 250,
      FIntFRMMinGrassDistance: 100,
      FFlagDisablePostFx: false,
    },
  },
  {
    id: 'low-resource',
    name: 'Low Resource Usage',
    description: 'Caps work for laptops, integrated GPUs and background use.',
    values: {
      DFIntTaskSchedulerTargetFps: 45,
      DFIntDebugFRMQualityLevelOverride: 1,
      FIntFRMMaxGrassDistance: 0,
      FIntFRMMinGrassDistance: 0,
      FFlagDisablePostFx: true,
    },
  },
  {
    id: 'custom',
    name: 'Custom',
    description: 'Your own saved values. Created the first time you edit a flag.',
    values: {},
  },
];

const CATEGORIES = ['performance', 'rendering', 'interface', 'experimental'];

module.exports = { FLAGS, PRESETS, CATEGORIES };

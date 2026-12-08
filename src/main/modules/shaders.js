'use strict';

const path = require('node:path');
const crypto = require('node:crypto');
const { app } = require('electron');
const { JsonStore } = require('../lib/store');

const PREVIEW_NOTE =
  'Previews run in a local WebGL canvas. Roblox does not expose a shader pipeline, so LYNX cannot and does not modify Roblox rendering.';

const SCENE = `
vec3 scene(vec2 uv, float t){
  vec3 col = vec3(0.055);
  // layered monochrome shapes so each effect has something to act on
  float band = smoothstep(0.02, 0.0, abs(uv.y - 0.62)) * 0.10;
  vec3 glow = vec3(0.55) * exp(-3.5 * length(uv - vec2(0.5 + 0.16 * sin(t * 0.35), 0.5 + 0.10 * cos(t * 0.27))));
  float grid = step(0.985, fract(uv.x * 26.0)) + step(0.985, fract(uv.y * 26.0));
  col += glow * 0.55 + band + grid * 0.035;
  col += 0.02 * sin((uv.x + uv.y) * 18.0 + t * 0.6);
  return col;
}
`;

const SHADERS = [
  {
    id: 'mono-grade',
    name: 'Mono Grade',
    author: 'LYNX',
    category: 'color',
    description:
      'Luminance-weighted grade with adjustable contrast and vignette. A study in keeping a scene readable without colour.',
    compatibility: 'WebGL2 preview',
    params: [
      { key: 'intensity', label: 'Intensity', min: 0, max: 100, step: 1, default: 65 },
      { key: 'contrast', label: 'Contrast', min: 0, max: 200, step: 1, default: 112 },
      { key: 'vignette', label: 'Vignette', min: 0, max: 100, step: 1, default: 42 },
    ],
    source: `${SCENE}
uniform vec2 u_res;
uniform float u_time;
uniform float u_intensity;
uniform float u_contrast;
uniform float u_vignette;

out vec4 fragColor;

void main(){
  vec2 uv = gl_FragCoord.xy / u_res;
  vec3 col = scene(uv, u_time);
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  vec3 graded = vec3(luma);
  graded = (graded - 0.5) * (u_contrast / 100.0) + 0.5;
  float r = length(uv - 0.5);
  float vig = smoothstep(0.85, 0.15, r * (0.6 + u_vignette / 100.0));
  graded *= mix(1.0, vig, u_vignette / 100.0);
  col = mix(col, graded, u_intensity / 100.0);
  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`,
  },
  {
    id: 'film-grain',
    name: 'Film Grain',
    author: 'LYNX',
    category: 'texture',
    description:
      'Animated luminance grain with a soft halation band. Intensity scales both grain and glow.',
    compatibility: 'WebGL2 preview',
    params: [
      { key: 'intensity', label: 'Grain', min: 0, max: 100, step: 1, default: 38 },
      { key: 'size', label: 'Grain size', min: 1, max: 8, step: 1, default: 2 },
      { key: 'glow', label: 'Halation', min: 0, max: 100, step: 1, default: 30 },
    ],
    source: `${SCENE}
uniform vec2 u_res;
uniform float u_time;
uniform float u_intensity;
uniform float u_size;
uniform float u_glow;

out vec4 fragColor;

float rand(vec2 p){
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

void main(){
  vec2 uv = gl_FragCoord.xy / u_res;
  vec3 col = scene(uv, u_time);
  vec2 cell = floor(gl_FragCoord.xy / max(1.0, u_size));
  float grain = rand(cell + floor(u_time * 24.0)) - 0.5;
  col += grain * (u_intensity / 100.0) * 0.18;
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col += vec3(pow(luma, 3.0)) * (u_glow / 100.0) * 0.35;
  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`,
  },
  {
    id: 'scanline',
    name: 'Scanline',
    author: 'LYNX',
    category: 'texture',
    description:
      'Fine horizontal scanlines with a slow rolling refresh and edge falloff. Deliberately subtle at low intensity.',
    compatibility: 'WebGL2 preview',
    params: [
      { key: 'intensity', label: 'Intensity', min: 0, max: 100, step: 1, default: 28 },
      { key: 'density', label: 'Density', min: 80, max: 900, step: 10, default: 360 },
      { key: 'speed', label: 'Roll speed', min: 0, max: 100, step: 1, default: 20 },
    ],
    source: `${SCENE}
uniform vec2 u_res;
uniform float u_time;
uniform float u_intensity;
uniform float u_density;
uniform float u_speed;

out vec4 fragColor;

void main(){
  vec2 uv = gl_FragCoord.xy / u_res;
  vec3 col = scene(uv, u_time);
  float lines = 0.5 + 0.5 * sin(gl_FragCoord.y / max(1.0, 900.0 / u_density) * 3.14159);
  float roll = smoothstep(0.0, 0.08, abs(fract(uv.y - u_time * (u_speed / 100.0) * 0.12) - 0.5));
  col *= mix(1.0, 0.72 + 0.4 * lines, u_intensity / 100.0);
  col *= mix(1.0, roll, (u_intensity / 100.0) * 0.6);
  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`,
  },
  {
    id: 'edge-sharpen',
    name: 'Edge Sharpen',
    author: 'LYNX',
    category: 'clarity',
    description:
      'Unsharp-mask style edge emphasis. Uses a small procedural kernel; useful for comparing clarity without colour.',
    compatibility: 'WebGL2 preview',
    params: [
      { key: 'intensity', label: 'Amount', min: 0, max: 100, step: 1, default: 45 },
      { key: 'radius', label: 'Radius', min: 1, max: 6, step: 1, default: 2 },
      { key: 'threshold', label: 'Threshold', min: 0, max: 100, step: 1, default: 12 },
    ],
    source: `${SCENE}
uniform vec2 u_res;
uniform float u_time;
uniform float u_intensity;
uniform float u_radius;
uniform float u_threshold;

out vec4 fragColor;

void main(){
  vec2 uv = gl_FragCoord.xy / u_res;
  vec3 col = scene(uv, u_time);
  float px = u_radius / u_res.y;
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  float n = dot(scene(uv + vec2(0.0, px), u_time), vec3(0.2126, 0.7152, 0.0722));
  float s = dot(scene(uv - vec2(0.0, px), u_time), vec3(0.2126, 0.7152, 0.0722));
  float e = dot(scene(uv + vec2(px, 0.0), u_time), vec3(0.2126, 0.7152, 0.0722));
  float w = dot(scene(uv - vec2(px, 0.0), u_time), vec3(0.2126, 0.7152, 0.0722));
  float edge = clamp((4.0 * luma - n - s - e - w), 0.0, 1.0);
  edge = smoothstep(u_threshold / 100.0, 1.0, edge);
  col += edge * (u_intensity / 100.0) * 0.9;
  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`,
  },
];

const MAX_SOURCE = 20000;

class Shaders {
  constructor({ activity }) {
    this.activity = activity;
    this.store = new JsonStore(path.join(app.getPath('userData'), 'shaders.json'), {
      custom: [],
      active: { 'mono-grade': true },
      params: {},
    });
  }

  list() {
    const state = this.store.get();
    const custom = state.custom.map((pack) => ({ ...pack, custom: true }));
    const all = [...SHADERS.map((pack) => ({ ...pack, custom: false })), ...custom];
    return {
      previewNote: PREVIEW_NOTE,
      packs: all.map((pack) => ({
        ...pack,
        active: Boolean(state.active[pack.id]),
        values: {
          ...Object.fromEntries(pack.params.map((p) => [p.key, p.default])),
          ...(state.params[pack.id] || {}),
        },
      })),
    };
  }

  setActive(id, active) {
    const exists = this.list().packs.some((pack) => pack.id === id);
    if (!exists) throw new Error('Shader pack not found');
    this.store.update((state) => {
      state.active[id] = Boolean(active);
      return state;
    });
    this.activity.add('shader', `${active ? 'Enabled' : 'Disabled'} shader preview "${id}".`);
    return this.list();
  }

  setParam(id, key, value) {
    const state = this.store.get();
    const custom = state.custom.find((pack) => pack.id === id);
    const pack = [...SHADERS, ...(custom ? [custom] : [])].find((candidate) => candidate.id === id);
    if (!pack) throw new Error('Shader pack not found');
    const definition = pack.params.find((param) => param.key === key);
    if (!definition) throw new Error('Unknown shader parameter');
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) throw new Error('Shader parameter must be numeric');
    const clamped = Math.min(definition.max, Math.max(definition.min, numeric));
    this.store.update((current) => {
      current.params[id] = { ...(current.params[id] || {}), [key]: clamped };
      return current;
    });
    return { id, key, value: clamped };
  }

  importPayload(payload) {
    if (!payload || payload.format !== 'lynx.shaders/1' || !Array.isArray(payload.packs)) {
      throw new Error('Not a LYNX shader pack document');
    }
    const imported = [];
    this.store.update((state) => {
      for (const raw of payload.packs.slice(0, 20)) {
        const id = String(raw?.id || '').toLowerCase();
        if (!/^[a-z0-9-]{2,40}$/.test(id)) continue;
        if (SHADERS.some((pack) => pack.id === id)) continue;
        const source = String(raw?.source || '');
        if (source.length > MAX_SOURCE || !source.includes('void main')) continue;
        if (state.custom.some((pack) => pack.id === id)) continue;
        state.custom.push({
          id,
          name: String(raw?.name || id).slice(0, 60),
          author: String(raw?.author || 'Imported').slice(0, 60),
          category: 'imported',
          description: String(raw?.description || '').slice(0, 400),
          compatibility: 'WebGL2 preview',
          params: [],
          source,
        });
        imported.push(id);
      }
      return state;
    });
    if (!imported.length) throw new Error('No valid shader packs were imported');
    this.activity.add('shader', `Imported ${imported.length} shader preview pack(s).`);
    return { imported };
  }

  exportPayload() {
    const state = this.store.get();
    return {
      format: 'lynx.shaders/1',
      exportedAt: new Date().toISOString(),
      packs: [...SHADERS, ...state.custom],
      state: { active: state.active, params: state.params },
    };
  }

  removeCustom(id) {
    this.store.update((state) => {
      state.custom = state.custom.filter((pack) => pack.id !== id);
      delete state.active[id];
      delete state.params[id];
      return state;
    });
    return { removed: id };
  }
}

module.exports = { Shaders, SHADERS };

import { el, ico, empty, toast, confirmDialog } from '../ui.js';

const VERTEX = `#version 300 es
in vec2 a_pos;
void main() {
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

const previews = new Set();
let rafId = null;
let lastFrame = 0;

function startLoop() {
  if (rafId != null) return;
  const tick = (now) => {
    rafId = requestAnimationFrame(tick);
    if (now - lastFrame < 33) return;
    lastFrame = now;
    for (const preview of previews) {
      if (!preview.canvas.isConnected) {
        previews.delete(preview);
        continue;
      }
      preview.draw(now / 1000);
    }
    if (!previews.size) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  };
  rafId = requestAnimationFrame(tick);
}

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(log || 'Shader failed to compile');
  }
  return shader;
}

function createPreview(pack) {
  const holder = el('div', { class: 'shader-preview' }, el('span', { class: 'badge badge-outline preview-badge', text: 'Preview' }));
  const canvas = document.createElement('canvas');
  holder.append(canvas);

  if (!pack.source) {
    holder.append(el('div', { class: 'preview-fallback', text: 'Preview source is only available in the desktop build.' }));
    return holder;
  }

  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'low-power' });
  if (!gl) {
    holder.append(el('div', { class: 'preview-fallback', text: 'WebGL2 is unavailable on this system, so the preview cannot run. The pack can still be enabled or exported.' }));
    return holder;
  }

  let program;
  try {
    program = gl.createProgram();
    gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, `#version 300 es\nprecision highp float;\n${pack.source}`));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) || 'Program failed to link');
    }
  } catch (error) {
    holder.append(el('div', { class: 'preview-fallback', text: `Shader error: ${error.message}` }));
    return holder;
  }

  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const attr = gl.getAttribLocation(program, 'a_pos');
  gl.enableVertexAttribArray(attr);
  gl.vertexAttribPointer(attr, 2, gl.FLOAT, false, 0, 0);
  gl.useProgram(program);

  const uniforms = { time: gl.getUniformLocation(program, 'u_time'), res: gl.getUniformLocation(program, 'u_res') };
  const paramUniforms = {};
  for (const param of pack.params || []) {
    paramUniforms[param.key] = gl.getUniformLocation(program, `u_${param.key}`);
  }

  const draw = (time) => {
    if (!canvas.isConnected) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const width = Math.max(1, Math.round(canvas.clientWidth * dpr));
    const height = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    gl.useProgram(program);
    gl.uniform2f(uniforms.res, width, height);
    gl.uniform1f(uniforms.time, pack.active ? time : 0.28);
    for (const [key, location] of Object.entries(paramUniforms)) {
      if (location) gl.uniform1f(location, Number(pack.values?.[key] ?? 0));
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const preview = { canvas, draw };
  previews.add(preview);
  // The canvas is not in the DOM yet when this runs; wait for layout before
  // committing the first frame so static previews get a real size.
  requestAnimationFrame(() => {
    if (canvas.isConnected) draw(0.28);
  });
  if (pack.active) startLoop();
  return holder;
}

export async function render(ctx) {
  const data = await ctx.api.shaders.list();
  const packs = data.packs;
  ctx.state.shaders = data;

  const importPacks = async () => {
    try {
      const result = await ctx.api.shaders.importPacks();
      if (!result.canceled) toast('Shader packs imported.', { detail: `${result.imported.length} pack(s) added` });
      await ctx.reload();
    } catch (error) {
      toast(error.message, { kind: 'error' });
    }
  };

  const exportPacks = async () => {
    try {
      const result = await ctx.api.shaders.exportPacks();
      if (!result.canceled) toast('Shader library exported.');
    } catch (error) {
      toast(error.message, { kind: 'error' });
    }
  };

  const card = (pack) => {
    const paramNodes = (pack.params || []).map((param) => {
      const value = Number(pack.values?.[param.key] ?? param.default);
      const readout = el('span', { class: 'value', text: String(value) });
      const slider = el('input', {
        type: 'range',
        min: String(param.min),
        max: String(param.max),
        step: String(param.step ?? 1),
        value: String(value),
        'aria-label': `${pack.name} ${param.label}`,
        oninput: (event) => {
          const next = Number(event.currentTarget.value);
          pack.values[param.key] = next;
          readout.textContent = String(next);
        },
        onchange: async (event) => {
          try {
            await ctx.api.shaders.setParam(pack.id, param.key, Number(event.currentTarget.value));
          } catch (error) {
            toast(error.message, { kind: 'error' });
          }
        },
      });
      return el(
        'div',
        { class: 'shader-param' },
        el('div', { class: 'slider-head' }, el('span', { class: 'dim', text: param.label }), readout),
        slider,
      );
    });

    return el(
      'section',
      { class: 'glass shader-card' },
      createPreview(pack),
      el(
        'div',
        { class: 'shader-body' },
        el(
          'div',
          { style: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '10px' } },
          el(
            'div',
            {},
            el('div', { class: 'shader-name', text: pack.name }),
            el('div', { class: 'ext-meta', text: `${pack.author} · ${pack.category}` }),
          ),
          el('button', {
            class: 'switch',
            role: 'switch',
            'aria-checked': String(Boolean(pack.active)),
            'aria-label': `Enable ${pack.name} preview`,
            onclick: async (event) => {
              const next = event.currentTarget.getAttribute('aria-checked') !== 'true';
              event.currentTarget.setAttribute('aria-checked', String(next));
              try {
                await ctx.api.shaders.setActive(pack.id, next);
                toast(`${pack.name} preview ${next ? 'enabled' : 'disabled'}.`);
                await ctx.reload();
              } catch (error) {
                event.currentTarget.setAttribute('aria-checked', String(!next));
                toast(error.message, { kind: 'error' });
              }
            },
          }),
        ),
        el('p', { class: 'shader-desc', text: pack.description }),
        paramNodes.length ? el('div', { class: 'shader-params' }, paramNodes) : null,
        el(
          'div',
          { class: 'shader-foot' },
          el('span', { class: 'badge badge-dim', text: pack.compatibility }),
          pack.custom
            ? el(
                'button',
                {
                  class: 'btn btn-ghost btn-sm',
                  onclick: async () => {
                    const ok = await confirmDialog({
                      title: 'Remove shader pack?',
                      body: `"${pack.name}" will be removed from the local library. The built-in packs are not affected.`,
                      confirmLabel: 'Remove',
                      danger: true,
                    });
                    if (!ok) return;
                    try {
                      await ctx.api.shaders.remove(pack.id);
                      toast('Shader pack removed.');
                      await ctx.reload();
                    } catch (error) {
                      toast(error.message, { kind: 'error' });
                    }
                  },
                },
                ico('trash', 13),
                'Remove',
              )
            : el('span', { class: 'panel-note', text: pack.active ? 'Animating' : 'Idle' }),
        ),
      ),
    );
  };

  const head = el(
    'div',
    { class: 'page-head' },
    el(
      'div',
      {},
      el('div', { class: 'page-eyebrow', text: 'Visual studies' }),
      el('h1', { class: 'page-title', text: 'Shader library' }),
      el('p', { class: 'page-sub', text: 'Monochrome effects rendered by a real WebGL2 preview. Nothing here touches Roblox rendering.' }),
    ),
    el(
      'div',
      { class: 'page-actions' },
      el('button', { class: 'btn btn-secondary', onclick: importPacks }, ico('upload', 14), 'Import'),
      el('button', { class: 'btn btn-secondary', onclick: exportPacks }, ico('download', 14), 'Export'),
    ),
  );

  return el(
    'div',
    {},
    head,
    el(
      'div',
      { class: 'callout', style: { marginBottom: '16px' } },
      ico('info', 15),
      el(
        'div',
        {},
        el('strong', { text: 'Preview only. ' }),
        data.previewNote,
        ' Enabling a pack changes what this library previews — it does not change your game.',
      ),
    ),
    packs.length
      ? el('div', { class: 'shader-grid' }, packs.map(card))
      : empty('No shader packs', 'Import a pack document to add one.', 'sparkles'),
  );
}

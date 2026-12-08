import { el } from './ui.js';

const api = window.lynxLive;
const controlsNode = document.getElementById('controls');
const profileSelect = document.getElementById('profile');
const profileWrap = profileSelect.parentElement;
const statusNode = document.getElementById('status');
const statusText = document.getElementById('status-text');
const bar = document.getElementById('bar');

const state = { settings: null, status: null, shaders: null, extensions: [] };
let flashTimer = null;
let suppressUntil = 0;

const PROFILE_LABELS = {
  performance: 'Performance',
  balanced: 'Balanced',
  quality: 'Visual Quality',
  'low-resource': 'Low Resource',
  custom: 'Custom',
};

function flash(message, live = true) {
  clearTimeout(flashTimer);
  statusText.textContent = message;
  statusNode.classList.toggle('live', live);
  flashTimer = setTimeout(() => {
    renderStatus();
  }, 5200);
}

function renderStatus() {
  const status = state.status;
  if (!status) {
    statusText.textContent = 'Connecting…';
    statusNode.classList.remove('live');
    return;
  }
  const installed = Boolean(status.install);
  statusNode.classList.toggle('live', installed && Boolean(status.running));
  statusText.textContent = !installed
    ? 'No client detected'
    : status.running
      ? 'Roblox running'
      : 'Client detected';
  statusNode.title = status.settingsPath || 'No client configuration path';
}

function control(title, valueNode, body) {
  return el(
    'div',
    { class: 'control' },
    el('div', { class: 'control-head' }, el('span', { class: 'control-title', text: title }), valueNode),
    body,
  );
}

function applyFlag(key, value, label) {
  void (async () => {
    try {
      const result = await api.roblox.setFlag(key, value);
      flash(`${label} → ${value} · ${result.written} key written`, true);
      suppressUntil = Date.now() + 700;
      await refresh();
    } catch (error) {
      flash(error.message, false);
    }
  })();
}

export function buildControls() {
  const controls = state.settings?.livebar?.controls || {};
  const nodes = [];

  if (controls.profile) {
    profileWrap.classList.remove('hidden');
  } else {
    profileWrap.classList.add('hidden');
  }

  if (controls.fps) {
    const value = Number(state.status?.settings?.values?.DFIntTaskSchedulerTargetFps ?? 120);
    const readout = el('span', { class: 'control-value', text: `${value} fps` });
    const range = el('input', {
      class: 'bar-range',
      type: 'range',
      min: '30',
      max: '300',
      step: '5',
      value: String(value),
      'aria-label': 'Frame rate cap',
      oninput: (event) => {
        readout.textContent = `${event.currentTarget.value} fps`;
      },
      onchange: (event) => {
        applyFlag('DFIntTaskSchedulerTargetFps', Number(event.currentTarget.value), 'Frame cap');
      },
    });
    nodes.push(control('Frame cap', readout, range));
  }

  if (controls.quality) {
    const current = Number(state.status?.settings?.values?.DFIntDebugFRMQualityLevelOverride ?? 0);
    const seg = el(
      'div',
      { class: 'seg' },
      [1, 8, 15, 21].map((level) =>
        el(
          'button',
          {
            type: 'button',
            class: current === level ? 'on' : '',
            onclick: () => applyFlag('DFIntDebugFRMQualityLevelOverride', level, 'Quality level'),
          },
          String(level),
        ),
      ),
    );
    nodes.push(control('Quality', el('span', { class: 'control-value', text: current ? String(current) : 'auto' }), seg));
  }

  if (controls.shader) {
    const pack = state.shaders?.packs?.[0];
    nodes.push(
      control(
        'Shader',
        el('span', { class: 'control-value', text: pack ? (pack.active ? 'on' : 'off') : '—' }),
        el(
          'div',
          { class: 'chip-row' },
          pack
            ? el(
                'button',
                {
                  type: 'button',
                  class: `chip ${pack.active ? 'on' : ''}`,
                  title: `${pack.name} — preview only`,
                  onclick: async () => {
                    try {
                      if (pack.active) await api.shaders.setActive(pack.id, false);
                      else await api.shaders.setActive(pack.id, true);
                      flash(`${pack.name} preview toggled`);
                    } catch (error) {
                      flash(error.message, false);
                    }
                  },
                },
                pack.name,
              )
            : el('span', { class: 'bar-note', text: 'No packs' }),
        ),
      ),
    );
  }

  if (controls.extensions) {
    const enabled = state.extensions.filter((entry) => entry.enabled);
    const actions = [];
    for (const entry of enabled) {
      for (const action of entry.manifest.actions) {
        if (actions.length >= 2) break;
        actions.push({ entry, action });
      }
    }
    nodes.push(
      el(
        'div',
        { class: 'control' },
        el('div', { class: 'control-head' }, el('span', { class: 'control-title', text: 'Extensions' }), el('span', { class: 'control-value', text: String(enabled.length) })),
        el(
          'div',
          { class: 'chip-row' },
          actions.length
            ? actions.map(({ entry, action }) =>
                el(
                  'button',
                  {
                    type: 'button',
                    class: 'chip',
                    title: `${entry.manifest.name} · ${action.label}`,
                    onclick: async () => {
                      try {
                        await api.extensions.run(entry.manifest.id, action.id);
                        flash(`${action.label} ran`);
                      } catch (error) {
                        flash(error.message, false);
                      }
                    },
                  },
                  action.label,
                ),
              )
            : el('span', { class: 'bar-note', text: 'None enabled' }),
        ),
      ),
    );
  }

  if (controls.appearance) {
    const opacity = state.settings?.livebar?.opacity ?? 84;
    const readout = el('span', { class: 'control-value', text: `${opacity}%` });
    nodes.push(
      el(
        'div',
        { class: 'control narrow', style: { width: '118px', flex: '0 0 118px' } },
        el('div', { class: 'control-head' }, el('span', { class: 'control-title', text: 'Glass' }), readout),
        el('input', {
          class: 'bar-range',
          type: 'range',
          min: '30',
          max: '100',
          step: '2',
          value: String(opacity),
          'aria-label': 'Control bar opacity',
          oninput: (event) => {
            const next = Number(event.currentTarget.value);
            readout.textContent = `${next}%`;
            bar.style.setProperty('--bar-opacity', String(next / 100));
          },
          onchange: async (event) => {
            try {
              const next = Number(event.currentTarget.value);
              const settings = { ...state.settings, livebar: { ...state.settings.livebar, opacity: next } };
              state.settings = await api.settings.set(settings);
              suppressUntil = Date.now() + 600;
              bar.style.setProperty('--bar-opacity', String(next / 100));
            } catch (error) {
              flash(error.message, false);
            }
          },
        }),
      ),
    );
  }

  if (controls.status) {
    const running = Boolean(state.status?.running);
    nodes.push(
      control(
        'Client',
        el('span', { class: 'control-value', text: state.status?.install ? 'detected' : 'missing' }),
        el(
          'div',
          { class: 'chip-row' },
          el('span', { class: running ? 'chip on' : 'chip ghost' }, running ? 'Running' : 'Not running'),
        ),
      ),
    );
  }

  controlsNode.replaceChildren(...nodes);
}

function buildProfileSelect() {
  const current = state.settings?.profile || 'balanced';
  profileSelect.replaceChildren(
    ...Object.entries(PROFILE_LABELS).map(([id, label]) =>
      el('option', { value: id, text: label, selected: id === current }),
    ),
  );
}

async function applyProfile(id) {
  if (id === 'custom') {
    try {
      state.settings = await api.settings.set({ ...state.settings, profile: 'custom' });
      suppressUntil = Date.now() + 700;
      flash('Custom profile selected', true);
      await refresh();
    } catch (error) {
      flash(error.message, false);
      buildProfileSelect();
    }
    return;
  }
  try {
    const result = await api.roblox.preset(id);
    flash(`Wrote ${result.written} keys · backup ${result.backup}`);
    suppressUntil = Date.now() + 700;
    await refresh();
  } catch (error) {
    flash(error.message, false);
    buildProfileSelect();
  }
}

let refreshTimer = null;
async function refresh() {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(async () => {
    try {
      const [settings, status, shaders, extensions] = await Promise.all([
        api.settings.get(),
        api.roblox.status(),
        api.shaders.list(),
        api.extensions.list(),
      ]);
      state.settings = settings;
      state.status = status;
      state.shaders = shaders;
      state.extensions = extensions.extensions;
      bar.style.setProperty('--bar-opacity', String(settings.livebar.opacity / 100));
      buildProfileSelect();
      renderStatus();
      buildControls();
    } catch (error) {
      flash(error.message, false);
    }
  }, 120);
}

profileSelect.addEventListener('change', (event) => applyProfile(event.currentTarget.value));
document.getElementById('hide').addEventListener('click', () => api.hide());
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') api.hide();
});

api.settings.onChanged(() => {
  if (Date.now() > suppressUntil) refresh();
});
api.roblox.onChanged(() => refresh());
api.shaders.onChanged(() => refresh());
api.extensions.onChanged(() => refresh());

void refresh();

import { api, isDesktop } from './bridge.js';
import { el, ico, toast } from './ui.js';
import * as dashboardView from './views/dashboard.js';
import * as flagsView from './views/flags.js';
import * as shadersView from './views/shaders.js';
import * as gpuView from './views/gpu.js';
import * as extensionsView from './views/extensions.js';
import * as appearanceView from './views/appearance.js';

const ROUTES = {
  dashboard: { label: 'Dashboard', eyebrow: 'Overview', icon: 'grid', render: dashboardView.render },
  flags: { label: 'FFlag Manager', eyebrow: 'Configuration', icon: 'flag', render: flagsView.render },
  shaders: { label: 'Shaders', eyebrow: 'Visual studies', icon: 'sparkles', render: shadersView.render },
  gpu: { label: 'NVIDIA Inspector', eyebrow: 'Graphics', icon: 'chip', render: gpuView.render },
  extensions: { label: 'Extensions', eyebrow: 'Ecosystem', icon: 'puzzle', render: extensionsView.render },
  appearance: { label: 'Appearance', eyebrow: 'Personalisation', icon: 'palette', render: appearanceView.render },
};

const NAV = [
  { section: 'Workspace', items: ['dashboard', 'flags', 'shaders', 'gpu', 'extensions'] },
  { section: 'System', items: ['appearance'] },
];

const state = {
  settings: null,
  info: null,
  roblox: null,
  shaders: null,
  extensions: null,
  nvidia: null,
  activity: [],
  livebar: null,
};

const dom = {
  nav: document.getElementById('nav'),
  view: document.getElementById('view'),
  crumbs: document.getElementById('crumbs'),
  version: document.getElementById('version'),
  runtime: document.getElementById('runtime'),
  banner: document.getElementById('bridge-banner'),
};

let current = 'dashboard';
let externalTimer = null;
let suppressEventsUntil = 0;

function currentRoute() {
  const id = (location.hash || '').replace(/^#\/?/, '');
  return ROUTES[id] ? id : 'dashboard';
}

function applyAppearance(settings) {
  const root = document.documentElement;
  const appearance = settings.appearance;
  root.style.setProperty('--glass', String(appearance.glass / 100));
  root.style.setProperty('--glass-blur', `${appearance.blur}px`);
  root.style.setProperty('--radius', `${appearance.radius}px`);
  root.style.setProperty('--speed', String(Math.max(0, appearance.motion)));
  document.body.classList.toggle('no-grain', !appearance.grain);
}

function buildNav() {
  dom.nav.replaceChildren();
  for (const group of NAV) {
    dom.nav.append(el('div', { class: 'nav-section', text: group.section }));
    for (const id of group.items) {
      const route = ROUTES[id];
      dom.nav.append(
        el(
          'button',
          {
            class: 'nav-item',
            type: 'button',
            dataset: { route: id },
            onclick: () => navigate(id),
          },
          ico(route.icon, 15),
          el('span', { class: 'nav-label', text: route.label }),
        ),
      );
    }
  }
  updateNav();
}

function updateNav() {
  for (const node of dom.nav.querySelectorAll('.nav-item')) {
    if (node.dataset.route === current) node.setAttribute('aria-current', 'page');
    else node.removeAttribute('aria-current');
  }
}

function navigate(id) {
  if (!ROUTES[id]) id = 'dashboard';
  if (currentRoute() === id) {
    void renderView(true);
    return;
  }
  location.hash = `#/${id}`;
}

function errorPanel(error) {
  return el(
    'div',
    { class: 'glass panel' },
    el('div', { class: 'panel-title' }, ico('alert', 14), 'This section failed to render'),
    el('p', { class: 'panel-note', style: { marginTop: '8px' }, text: error?.message || String(error) }),
    el('button', { class: 'btn btn-secondary', style: { marginTop: '14px' }, onclick: () => renderView() }, 'Try again'),
  );
}

async function renderView(resetScroll = false) {
  current = currentRoute();
  const route = ROUTES[current];
  dom.crumbs.textContent = route.label;
  updateNav();
  document.title = `LYNX — ${route.label}`;

  const ctx = makeContext();
  try {
    const node = await route.render(ctx);
    dom.view.replaceChildren(node);
  } catch (error) {
    console.error(error);
    dom.view.replaceChildren(errorPanel(error));
  }
  if (resetScroll) document.getElementById('main')?.scrollTo({ top: 0 });
}

function makeContext() {
  return {
    api,
    state,
    navigate,
    toast,
    el,
    ico,
    applyAppearance,
    suppressEvents(ms = 700) {
      suppressEventsUntil = Date.now() + ms;
    },
    async setSettings(patch) {
      const next = await api.settings.set(patch);
      state.settings = next;
      applyAppearance(next);
      document.dispatchEvent(new CustomEvent('lynx:settings', { detail: next }));
      return next;
    },
    async setSettingsSilent(patch) {
      suppressEventsUntil = Date.now() + 800;
      const next = await api.settings.set(patch);
      state.settings = next;
      applyAppearance(next);
      return next;
    },
    async refreshRoblox() {
      state.roblox = await api.roblox.status();
      return state.roblox;
    },
    async reload() {
      scheduleRefresh(true);
    },
  };
}

function scheduleRefresh(force = false) {
  clearTimeout(externalTimer);
  externalTimer = setTimeout(async () => {
    if (!force && Date.now() < suppressEventsUntil) return;
    const active = document.activeElement;
    if (!force && active && ['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName)) return;
    await renderView();
  }, 220);
}

function refreshShell() {
  if (state.settings) applyAppearance(state.settings);
}

async function boot() {
  if (!isDesktop) {
    dom.banner.hidden = false;
    buildNav();
    dom.view.replaceChildren(
      el(
        'div',
        { class: 'glass panel', style: { maxWidth: '620px', margin: '12vh auto 0' } },
        el('div', { class: 'panel-title' }, ico('alert', 14), 'Desktop bridge not available'),
        el('p', {
          class: 'panel-note',
          style: { marginTop: '10px' },
          text: 'LYNX reads Roblox and GPU state through a preload bridge that only exists inside Electron. Launch it with `npm start` from the project folder.',
        }),
      ),
    );
    return;
  }

  state.info = await api.system.info();
  state.settings = await api.settings.get();
  applyAppearance(state.settings);

  dom.version.textContent = `v${state.info.appVersion}`;
  dom.runtime.textContent = `Electron ${state.info.versions.electron}`;

  buildNav();
  await renderView(true);

  api.settings.onChanged((settings) => {
    state.settings = settings;
    refreshShell();
    scheduleRefresh();
  });
  api.roblox.onChanged(() => {
    scheduleRefresh();
  });
  api.shaders.onChanged(() => scheduleRefresh());
  api.extensions.onChanged(() => scheduleRefresh());
  api.nvidia.onChanged(() => scheduleRefresh());
  api.activity.onNew((event) => {
    if (event) state.activity.unshift(event);
    if (current === 'dashboard') scheduleRefresh();
  });
  api.livebar.onVisible((visible) => {
    state.livebar = { ...(state.livebar || {}), visible };
  });

  window.addEventListener('hashchange', () => renderView(true));

  document.getElementById('win-min').addEventListener('click', () => api.window.minimize());
  document.getElementById('win-max').addEventListener('click', () => api.window.maximize());
  document.getElementById('win-close').addEventListener('click', () => api.window.close());

  const openBar = async () => {
    try {
      await api.livebar.toggle();
    } catch (error) {
      toast(error.message, { kind: 'error' });
    }
  };
  document.getElementById('sidebar-livebar').addEventListener('click', openBar);
  document.getElementById('titlebar-livebar').addEventListener('click', openBar);

  document.addEventListener('keydown', (event) => {
    if (event.ctrlKey && event.altKey && event.key.toLowerCase() === 'l') {
      event.preventDefault();
      void openBar();
      return;
    }
    if (event.ctrlKey && !event.altKey && !event.shiftKey && /^[1-6]$/.test(event.key)) {
      const id = Object.keys(ROUTES)[Number(event.key) - 1];
      if (id) {
        event.preventDefault();
        navigate(id);
      }
    }
  });
}

boot().catch((error) => {
  console.error(error);
  dom.view.replaceChildren(errorPanel(error));
});

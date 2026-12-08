import { el, ico, toast, confirmDialog } from '../ui.js';

const PALETTE = [
  ['Pure black', '#000000'],
  ['Deep black', '#080808'],
  ['Main background', '#101010'],
  ['Secondary background', '#181818'],
  ['Dark grey', '#202020'],
  ['Medium grey', '#303030'],
  ['Light grey', '#808080'],
  ['Soft white', '#DADADA'],
  ['Pure white', '#FFFFFF'],
];

const PANEL_LABELS = {
  status: 'Client status',
  profile: 'Performance profile',
  gpu: 'GPU',
  graphics: 'Graphics configuration',
  extensions: 'Extensions',
  activity: 'Recent activity',
};

const LIVE_LABELS = {
  profile: 'Profile selector',
  fps: 'Frame cap',
  quality: 'Quality',
  shader: 'Shader toggle',
  extensions: 'Extension actions',
  appearance: 'Bar opacity',
  status: 'Client status',
};

function slider({ label, value, min, max, step = 1, unit = '', onPreview, onCommit }) {
  const readout = el('span', { class: 'value', text: `${value}${unit}` });
  const input = el('input', {
    type: 'range',
    min: String(min),
    max: String(max),
    step: String(step),
    value: String(value),
    'aria-label': label,
    oninput: (event) => {
      const next = Number(event.currentTarget.value);
      readout.textContent = `${next}${unit}`;
      onPreview?.(next);
    },
    onchange: (event) => {
      void onCommit(Number(event.currentTarget.value));
    },
  });
  return el(
    'div',
    { class: 'slider-row' },
    el('div', { class: 'slider-head' }, el('span', { class: 'muted', text: label }), readout),
    input,
  );
}

function checkRow(label, pressed, onToggle) {
  return el(
    'button',
    {
      class: 'check-row',
      type: 'button',
      'aria-pressed': String(Boolean(pressed)),
      onclick: () => onToggle(),
    },
    el('span', { class: 'check-box' }, ico('check', 10)),
    el('span', { text: label }),
  );
}

export async function render(ctx) {
  const settings = ctx.state.settings;
  const info = ctx.state.info || (await ctx.api.system.info());
  ctx.state.info = info;

  const appearance = settings.appearance;
  const panelSettings = settings.dashboard.panels;
  const live = settings.livebar;

  const previewAppearance = (patch) => {
    const next = { ...ctx.state.settings, appearance: { ...ctx.state.settings.appearance, ...patch } };
    ctx.applyAppearance(next);
  };

  const saveAppearance = async (patch) => {
    try {
      const next = await ctx.api.settings.set({
        ...ctx.state.settings,
        appearance: { ...ctx.state.settings.appearance, ...patch },
      });
      ctx.state.settings = next;
      ctx.applyAppearance(next);
      ctx.suppressEvents();
      toast('Appearance updated.');
    } catch (error) {
      toast(error.message, { kind: 'error' });
    }
  };

  const appearancePanel = el(
    'section',
    { class: 'glass panel span-7' },
    el(
      'div',
      { class: 'panel-head' },
      el('div', {}, el('div', { class: 'panel-title' }, ico('palette', 13), 'Surface'), el('p', { class: 'panel-note', style: { marginTop: '4px' }, text: 'Glass weight, depth and motion. All values clamp to a monochrome-safe range.' })),
    ),
    el(
      'div',
      { style: { display: 'grid', gap: '18px' } },
      slider({
        label: 'Glass opacity',
        value: appearance.glass,
        min: 20,
        max: 100,
        unit: '%',
        onPreview: (glass) => previewAppearance({ glass }),
        onCommit: (glass) => saveAppearance({ glass }),
      }),
      slider({
        label: 'Background blur',
        value: appearance.blur,
        min: 0,
        max: 40,
        unit: 'px',
        onPreview: (blur) => previewAppearance({ blur }),
        onCommit: (blur) => saveAppearance({ blur }),
      }),
      slider({
        label: 'Corner radius',
        value: appearance.radius,
        min: 0,
        max: 28,
        unit: 'px',
        onPreview: (radius) => previewAppearance({ radius }),
        onCommit: (radius) => saveAppearance({ radius }),
      }),
      slider({
        label: 'Motion speed',
        value: appearance.motion,
        min: 0,
        max: 2,
        step: 0.05,
        unit: '×',
        onPreview: (motion) => previewAppearance({ motion }),
        onCommit: (motion) => saveAppearance({ motion }),
      }),
      el(
        'div',
        { class: 'switch-row', style: { borderBottom: 0, paddingBottom: 0 } },
        el(
          'div',
          { class: 'switch-row-main' },
          el('span', { class: 'switch-row-title', text: 'Film grain' }),
          el('span', { class: 'switch-row-desc', text: 'Static 2.8% grain across the interface. Disabled automatically in reduced-motion environments.' }),
        ),
        el('button', {
          class: 'switch',
          role: 'switch',
          'aria-checked': String(appearance.grain),
          'aria-label': 'Film grain',
          onclick: async (event) => {
            const next = event.currentTarget.getAttribute('aria-checked') !== 'true';
            event.currentTarget.setAttribute('aria-checked', String(next));
            await saveAppearance({ grain: next });
          },
        }),
      ),
    ),
    el(
      'div',
      { class: 'setting-block' },
      el('div', { class: 'field-label', style: { marginBottom: '8px' }, text: 'Fixed palette' }),
      el(
        'div',
        { class: 'swatch-row' },
        PALETTE.map(([name, hex]) =>
          el(
            'div',
            { style: { flex: 1, display: 'grid', gap: '4px' }, title: `${name} — ${hex}` },
            el('div', { class: 'swatch', style: { background: hex } }),
            el('div', { style: { fontSize: '9px', color: 'var(--text-4)', textAlign: 'center' }, class: 'mono', text: hex.replace('#', '') }),
          ),
        ),
      ),
      el('p', { class: 'panel-note', style: { marginTop: '8px' }, text: 'No accent colour is exposed anywhere in the system by design.' }),
    ),
  );

  const layoutPanel = el(
    'section',
    { class: 'glass panel span-5' },
    el('div', { class: 'panel-head' }, el('div', {}, el('div', { class: 'panel-title' }, ico('grid', 13), 'Dashboard'), el('p', { class: 'panel-note', style: { marginTop: '4px' }, text: 'Layout and visible panels.' }))),
    el(
      'div',
      { class: 'segmented', style: { marginBottom: '14px' } },
      ['grid', 'list'].map((layout) =>
        el(
          'button',
          {
            'aria-pressed': String(settings.dashboard.layout === layout),
            onclick: async () => {
              try {
                const next = await ctx.setSettingsSilent({
                  ...ctx.state.settings,
                  dashboard: { ...ctx.state.settings.dashboard, layout },
                });
                ctx.state.settings = next;
                toast(`Dashboard set to ${layout} layout.`);
                await ctx.reload();
              } catch (error) {
                toast(error.message, { kind: 'error' });
              }
            },
          },
          layout === 'grid' ? 'Grid' : 'Single column',
        ),
      ),
    ),
    el(
      'div',
      { class: 'panel-visibility' },
      Object.keys(PANEL_LABELS).map((key) =>
        checkRow(PANEL_LABELS[key], panelSettings[key], async () => {
          try {
            const nextPanels = { ...ctx.state.settings.dashboard.panels, [key]: !ctx.state.settings.dashboard.panels[key] };
            await ctx.setSettingsSilent({
              ...ctx.state.settings,
              dashboard: { ...ctx.state.settings.dashboard, panels: nextPanels },
            });
            ctx.state.settings = { ...ctx.state.settings, dashboard: { ...ctx.state.settings.dashboard, panels: nextPanels } };
            await ctx.reload();
          } catch (error) {
            toast(error.message, { kind: 'error' });
          }
        }),
      ),
    ),
    el(
      'p',
      { class: 'panel-note', style: { marginTop: '12px' } },
      'Quick controls and the page header stay visible so the dashboard always has at least one working surface.',
    ),
  );

  const livePanel = el(
    'section',
    { class: 'glass panel span-7' },
    el(
      'div',
      { class: 'panel-head' },
      el('div', {}, el('div', { class: 'panel-title' }, ico('sliders', 13), 'Live control bar'), el('p', { class: 'panel-note', style: { marginTop: '4px' }, text: 'A second frameless window, always on top, toggled by a real global shortcut.' })),
      el(
        'button',
        {
          class: 'btn btn-secondary btn-sm',
          onclick: async () => {
            try {
              const result = await ctx.api.livebar.toggle();
              toast(result.visible ? 'Control bar shown.' : 'Control bar hidden.');
            } catch (error) {
              toast(error.message, { kind: 'error' });
            }
          },
        },
        ico('play', 12),
        'Toggle bar',
      ),
    ),
    el(
      'div',
      { class: 'stat-line' },
      el('span', { text: 'Shortcut' }),
      el('span', {}, el('span', { class: 'kbd', text: 'Ctrl' }), ' ', el('span', { class: 'kbd', text: 'Alt' }), ' ', el('span', { class: 'kbd', text: 'L' })),
    ),
    el(
      'div',
      { class: 'stat-line' },
      el('span', { text: 'Registration' }),
      el('span', { style: { color: info.shortcut?.registered ? 'var(--text)' : 'var(--text-2)' }, text: info.shortcut?.registered ? 'Registered with Windows' : 'Not registered' }),
    ),
    !info.shortcut?.registered
      ? el('p', { class: 'inline-note', style: { margin: '10px 0 4px' } }, ico('alert', 13), info.shortcut?.notes || 'The shortcut could not be registered.')
      : null,
    el(
      'div',
      { class: 'setting-block' },
      slider({
        label: 'Bar opacity',
        value: live.opacity,
        min: 30,
        max: 100,
        unit: '%',
        onCommit: async (opacity) => {
          try {
            const next = await ctx.api.settings.set({
              ...ctx.state.settings,
              livebar: { ...ctx.state.settings.livebar, opacity },
            });
            ctx.state.settings = next;
            ctx.suppressEvents();
          } catch (error) {
            toast(error.message, { kind: 'error' });
          }
        },
      }),
      el('div', { class: 'field-label', style: { margin: '14px 0 8px' }, text: 'Visible controls' }),
      el(
        'div',
        { class: 'panel-visibility' },
        Object.keys(LIVE_LABELS).map((key) =>
          checkRow(LIVE_LABELS[key], live.controls[key], async () => {
            try {
              const controls = { ...ctx.state.settings.livebar.controls, [key]: !ctx.state.settings.livebar.controls[key] };
              const next = await ctx.api.settings.set({
                ...ctx.state.settings,
                livebar: { ...ctx.state.settings.livebar, controls },
              });
              ctx.state.settings = next;
              ctx.suppressEvents();
              await ctx.reload();
            } catch (error) {
              toast(error.message, { kind: 'error' });
            }
          }),
        ),
      ),
    ),
  );

  const systemPanel = el(
    'section',
    { class: 'glass panel span-5' },
    el('div', { class: 'panel-head' }, el('div', {}, el('div', { class: 'panel-title' }, ico('info', 13), 'System'))),
    el(
      'div',
      {},
      el('div', { class: 'stat-line' }, el('span', { text: 'LYNX' }), el('span', { text: `v${info.appVersion}` })),
      el('div', { class: 'stat-line' }, el('span', { text: 'Electron' }), el('span', { text: info.versions.electron })),
      el('div', { class: 'stat-line' }, el('span', { text: 'Chromium' }), el('span', { text: info.versions.chrome })),
      el('div', { class: 'stat-line' }, el('span', { text: 'Platform' }), el('span', { text: `${info.platform} · ${info.arch}` })),
    ),
    el(
      'div',
      { class: 'field', style: { marginTop: '14px' } },
      el('span', { class: 'field-label', text: 'Local data folder' }),
      el('code', { class: 'code-block', style: { maxHeight: '64px' }, text: info.dataDir }),
    ),
    el(
      'div',
      { class: 'btn-row', style: { marginTop: '14px' } },
      el(
        'button',
        {
          class: 'btn btn-secondary',
          onclick: async () => {
            try {
              await ctx.api.window.openExternal('https://github.com/arvinokavindrasubagus-svg/Lynx');
            } catch (error) {
              toast(error.message, { kind: 'error' });
            }
          },
        },
        ico('external', 13),
        'Repository',
      ),
      el(
        'button',
        {
          class: 'btn btn-danger',
          onclick: async () => {
            const ok = await confirmDialog({
              title: 'Reset appearance?',
              body: 'Glass, blur, radius, motion, panel visibility and live bar layout return to defaults. Roblox configuration files are not touched.',
              confirmLabel: 'Reset',
              danger: true,
            });
            if (!ok) return;
            try {
              const next = await ctx.api.settings.reset();
              ctx.state.settings = next;
              ctx.applyAppearance(next);
              toast('Appearance reset.');
              await ctx.reload();
            } catch (error) {
              toast(error.message, { kind: 'error' });
            }
          },
        },
        'Reset defaults',
      ),
    ),
  );

  const head = el(
    'div',
    { class: 'page-head' },
    el(
      'div',
      {},
      el('div', { class: 'page-eyebrow', text: 'Personalisation' }),
      el('h1', { class: 'page-title', text: 'Appearance' }),
      el('p', { class: 'page-sub', text: 'Customise depth, motion and layout while staying inside the black, white and grey palette.' }),
    ),
  );

  return el(
    'div',
    {},
    head,
    el('div', { class: 'settings-grid' }, appearancePanel, layoutPanel, livePanel, systemPanel),
  );
}

import {
  el,
  ico,
  empty,
  badge,
  formatTime,
  relative,
  confirmDialog,
  toast,
  memoryMB,
} from '../ui.js';

const PROFILE_LABELS = {
  performance: 'Performance',
  balanced: 'Balanced',
  quality: 'Visual Quality',
  'low-resource': 'Low Resource Usage',
  custom: 'Custom',
};

function panel(ctx, { span, title, icon, action, note }, ...content) {
  return el(
    'section',
    { class: `glass panel span-${span}` },
    el(
      'div',
      { class: 'panel-head' },
      el('div', {}, el('h2', { class: 'panel-title' }, ico(icon, 13), title), note ? el('p', { class: 'panel-note', style: { marginTop: '5px' }, text: note }) : null),
      action || null,
    ),
    ...content,
  );
}

function meta(label, value, mono = false) {
  return el(
    'div',
    { class: 'meta' },
    el('dt', { text: label }),
    el('dd', { class: mono ? 'mono' : '', title: value || '', text: value || '—' }),
  );
}

function statusPanel(ctx, status) {
  const installed = Boolean(status.install);
  const accessible = status.settings?.accessible;
  const label = !status.supported
    ? 'Unsupported platform'
    : !installed
      ? 'Client not found'
      : accessible
        ? 'Client detected'
        : 'Configuration unreadable';

  const sub = !status.supported
    ? 'LYNX writes Roblox client configuration on Windows only. The rest of the application still works as a local profile manager.'
    : !installed
      ? 'No player installation was found under %LOCALAPPDATA%\\Roblox\\Versions. Profiles can still be inspected, but nothing can be written until a client exists.'
      : status.running
        ? 'Roblox is running. Flags written now take effect the next time the client launches.'
        : 'Roblox is not running. Flags are read from ClientAppSettings.json at launch.';

  return panel(
    ctx,
    {
      span: 7,
      title: 'Client status',
      icon: 'monitor',
      action: el(
        'button',
        {
          class: 'btn btn-secondary btn-sm',
          onclick: async (event) => {
            const button = event.currentTarget;
            button.disabled = true;
            try {
              ctx.state.roblox = await ctx.api.roblox.status();
              ctx.toast('Client status rescanned.');
              await ctx.reload();
            } catch (error) {
              toast(error.message, { kind: 'error' });
            } finally {
              button.disabled = false;
            }
          },
        },
        ico('refresh', 13),
        'Rescan',
      ),
    },
    el(
      'div',
      { class: 'status-hero' },
      el('div', { class: `status-orb ${installed && accessible ? 'on' : ''}` }, ico(installed ? 'power' : 'info', 18)),
      el(
        'div',
        {},
        el('div', { class: 'status-label', text: label }),
        el('p', { class: 'status-sub', text: sub }),
        installed
          ? el(
              'div',
              { class: 'pill-row', style: { marginTop: '9px' } },
              status.running ? badge('Running', 'badge-live') : badge('Not running', 'badge-dim'),
              accessible ? badge('Config readable', 'badge-outline') : badge('Config blocked', 'badge-solid'),
              badge(status.settings?.exists ? 'ClientAppSettings present' : 'No settings file yet', 'badge-dim'),
            )
          : null,
      ),
    ),
    el(
      'dl',
      { class: 'meta-grid' },
      meta('Client version', status.install?.version || 'Not installed'),
      meta('Config file', status.settingsPath || 'Not available', true),
      meta('Settings modified', status.settings?.modified ? relative(status.settings.modified) : '—'),
      meta('Tracked keys on disk', String(Object.keys(status.settings?.values || {}).length)),
    ),
  );
}

function profilePanel(ctx, status, settings, presets) {
  const canWrite = Boolean(status.install) && status.settings?.accessible;

  const apply = async (id) => {
    if (id === 'custom') {
      try {
        const next = await ctx.api.settings.set({ ...ctx.state.settings, profile: 'custom' });
        ctx.state.settings = next;
        toast('Custom profile selected.', { detail: 'Hand-edited flags now map to Custom.' });
        await ctx.reload();
      } catch (error) {
        toast(error.message, { kind: 'error' });
      }
      return;
    }
    if (!canWrite) {
      toast('No writable Roblox configuration was found.', { kind: 'error' });
      return;
    }
    const preset = presets.find((entry) => entry.id === id);
    const ok = await confirmDialog({
      title: `Apply ${preset?.name || id}?`,
      body: el(
        'div',
        {},
        el('p', {
          text: `This writes ${Object.keys(preset?.values || {}).length} flags to ClientAppSettings.json and creates a timestamped backup first.`,
        }),
        el('p', {
          class: 'callout',
          style: { marginTop: '12px' },
          text: 'Roblox reads this file at launch. LYNX cannot verify that individual flags produce the effect their descriptions suggest.',
        }),
      ),
      confirmLabel: 'Write configuration',
    });
    if (!ok) return;
    try {
      const result = await ctx.api.roblox.preset(id);
      toast(`Applied ${preset?.name || id}.`, { detail: `${result.written} keys written · backup ${result.backup}` });
      ctx.state.roblox = await ctx.api.roblox.status();
      await ctx.reload();
    } catch (error) {
      toast(error.message, { kind: 'error' });
    }
  };

  return panel(
    ctx,
    {
      span: 5,
      title: 'Performance profile',
      icon: 'layers',
      note: 'One active profile at a time. Applying writes its flag set.',
    },
    el(
      'div',
      { class: 'profile-list' },
      Object.keys(PROFILE_LABELS).map((id) =>
        el(
          'button',
          {
            class: 'profile-row',
            type: 'button',
            'aria-pressed': String(settings.profile === id),
            onclick: () => apply(id),
          },
          el('span', { class: 'profile-radio' }),
          el(
            'span',
            {},
            el('span', { class: 'profile-name', text: PROFILE_LABELS[id] }),
            el('span', { class: 'profile-desc', style: { display: 'block' }, text: presetDescription(presets, id) }),
          ),
        ),
      ),
    ),
    canWrite
      ? null
      : el('p', { class: 'inline-note', style: { marginTop: '10px' } }, ico('info', 13), 'Writes are disabled until a Roblox client installation is detected.'),
  );
}

function presetDescription(presets, id) {
  if (id === 'custom') return 'Marker for hand-edited values.';
  return presets.find((entry) => entry.id === id)?.description || '';
}

function gpuPanel(ctx, nvidia) {
  const gpu = nvidia.gpus?.[0];
  const sourceLabel =
    nvidia.source === 'nvidia-smi'
      ? 'nvidia-smi · live'
      : nvidia.source === 'wmi'
        ? 'Windows WMI · live'
        : 'Not available';

  return panel(
    ctx,
    {
      span: 4,
      title: 'GPU',
      icon: 'chip',
      action: el('button', { class: 'btn btn-ghost btn-sm', onclick: () => ctx.navigate('gpu') }, 'Inspect', ico('chevron', 12)),
      note: sourceLabel,
    },
    gpu
      ? el(
          'div',
          {},
          el('div', { class: 'gpu-name', text: gpu.name || 'Unknown adapter' }),
          el('div', { class: 'gpu-sub', text: gpu.driver ? `Driver ${gpu.driver}` : 'Driver version unavailable' }),
          el(
            'div',
            { style: { marginTop: '12px' } },
            el(
              'div',
              { class: 'stat-line' },
              el('span', { text: 'VRAM' }),
              el('span', {
                text:
                  gpu.memoryTotalMB != null
                    ? `${memoryMB(gpu.memoryTotalMB)}${gpu.memoryUsedMB != null ? ` · ${memoryMB(gpu.memoryUsedMB)} used` : ''}`
                    : 'Not reported',
              }),
            ),
            el(
              'div',
              { class: 'stat-line' },
              el('span', { text: 'Temperature' }),
              el('span', { text: gpu.temperatureC != null ? `${gpu.temperatureC} °C` : 'Not reported' }),
            ),
            el(
              'div',
              { class: 'stat-line' },
              el('span', { text: 'Utilisation' }),
              el('span', { text: gpu.utilizationPct != null ? `${gpu.utilizationPct}%` : 'Not reported' }),
            ),
          ),
          gpu.utilizationPct != null
            ? el('div', { class: 'meter', style: { marginTop: '10px' } }, el('span', { style: { width: `${Math.min(100, gpu.utilizationPct)}%` } }))
            : null,
        )
      : empty('No GPU reported', 'nvidia-smi and WMI both returned nothing.', 'chip'),
  );
}

function graphicsPanel(ctx, status, catalog) {
  const values = status.settings?.values || {};
  const rows = [
    ['Frame cap', 'DFIntTaskSchedulerTargetFps', ' fps'],
    ['Quality level', 'DFIntDebugFRMQualityLevelOverride', ''],
    ['Post FX', 'FFlagDisablePostFx', ''],
    ['Grass max', 'FIntFRMMaxGrassDistance', ' studs'],
  ];

  return panel(
    ctx,
    {
      span: 4,
      title: 'Graphics configuration',
      icon: 'sliders',
      action: el('button', { class: 'btn btn-ghost btn-sm', onclick: () => ctx.navigate('flags') }, 'Manage', ico('chevron', 12)),
    },
    el(
      'div',
      {},
      rows.map(([label, key, suffix]) => {
        const value = values[key];
        let display = 'Not set';
        if (value === true) display = 'Disabled (true)';
        else if (value === false) display = 'Enabled (false)';
        else if (typeof value === 'number') display = `${value}${suffix}`;
        else if (typeof value === 'string') display = value;
        return el(
          'div',
          { class: 'stat-line' },
          el('span', { text: label }),
          el('span', { text: display, title: key }),
        );
      }),
    ),
    el(
      'p',
      { class: 'inline-note', style: { marginTop: '10px' } },
      ico('info', 13),
      catalog.length ? `${catalog.length} documented keys are managed by LYNX. ClientAppSettings may contain others.` : '',
    ),
  );
}

function extensionsPanel(ctx, extensions) {
  const enabled = extensions.filter((entry) => entry.enabled);
  const list = enabled.slice(0, 3);

  return panel(
    ctx,
    {
      span: 4,
      title: 'Extensions',
      icon: 'puzzle',
      action: el('button', { class: 'btn btn-ghost btn-sm', onclick: () => ctx.navigate('extensions') }, 'Browse', ico('chevron', 12)),
      note: `${enabled.length} of ${extensions.length} enabled`,
    },
    list.length
      ? el(
          'div',
          {},
          list.map((entry) =>
            el(
              'div',
              { class: 'stat-line' },
              el('span', { text: entry.manifest.name }),
              el('span', { class: 'mono', text: `v${entry.manifest.version}` }),
            ),
          ),
        )
      : empty('No active extensions', 'Enable or install one to see it here.', 'puzzle'),
    extensions.some((entry) => entry.status === 'tampered')
      ? el('p', { class: 'inline-note' }, ico('alert', 13), 'One or more extensions failed their integrity check and cannot run.')
      : null,
  );
}

function quickPanel(ctx, status, catalog, settings) {
  const canWrite = Boolean(status.install) && status.settings?.accessible;
  const values = status.settings?.values || {};
  const fpsFlag = catalog.find((flag) => flag.key === 'DFIntTaskSchedulerTargetFps');
  const currentFps = typeof values.DFIntTaskSchedulerTargetFps === 'number' ? values.DFIntTaskSchedulerTargetFps : 120;
  const quality = values.DFIntDebugFRMQualityLevelOverride;

  const fpsValue = el('span', { text: String(currentFps) });
  const applyFlag = async (key, value, label) => {
    if (!canWrite) {
      toast('No writable Roblox configuration was found.', { kind: 'error' });
      return;
    }
    try {
      const result = await ctx.api.roblox.setFlag(key, value);
      toast(`${label} written.`, { detail: `1 key → ClientAppSettings.json · backup ${result.backup}` });
      ctx.state.roblox = await ctx.api.roblox.status();
      await ctx.reload();
    } catch (error) {
      toast(error.message, { kind: 'error' });
    }
  };

  const slider = el('input', {
    type: 'range',
    class: 'bar-range',
    min: String(fpsFlag?.min ?? 15),
    max: String(fpsFlag?.max ?? 360),
    step: '5',
    value: String(currentFps),
    disabled: !canWrite,
    'aria-label': 'Frame rate cap',
    oninput: (event) => {
      fpsValue.textContent = event.currentTarget.value;
    },
    onchange: (event) => applyFlag('DFIntTaskSchedulerTargetFps', Number(event.currentTarget.value), 'Frame cap'),
  });

  const qualityButtons = [1, 8, 15, 21].map((level) =>
    el(
      'button',
      {
        class: '',
        'aria-pressed': String(quality === level),
        onclick: async (event) => {
          if (!canWrite) {
            toast('No writable Roblox configuration was found.', { kind: 'error' });
            return;
          }
          await applyFlag('DFIntDebugFRMQualityLevelOverride', level, `Quality level ${level}`);
          event.currentTarget.parentElement
            ?.querySelectorAll('button')
            .forEach((node) => node.setAttribute('aria-pressed', String(node === event.currentTarget)));
        },
      },
      String(level),
    ),
  );

  const postFxDisabled = values.FFlagDisablePostFx === true;
  const postFxSwitch = el('button', {
    class: 'switch',
    role: 'switch',
    'aria-checked': String(postFxDisabled),
    'aria-label': 'Disable post-processing',
    disabled: !canWrite,
    onclick: async () => {
      const next = postFxSwitch.getAttribute('aria-checked') !== 'true';
      await applyFlag('FFlagDisablePostFx', next, 'Post-processing setting');
    },
  });

  return panel(
    ctx,
    { span: 7, title: 'Quick controls', icon: 'sliders', note: canWrite ? 'Writes immediately, with a backup each time.' : 'Read-only until a client is detected.' },
    el(
      'div',
      { class: 'quick-grid' },
      el(
        'div',
        { class: 'quick-tile' },
        el('div', { class: 'quick-tile-head' }, el('span', { text: 'Frame cap' }), el('span', { class: 'mono', text: `${fpsFlag?.min ?? 15}–${fpsFlag?.max ?? 360}` })),
        el('div', { class: 'quick-value' }, fpsValue, el('small', { text: 'fps' })),
        slider,
      ),
      el(
        'div',
        { class: 'quick-tile' },
        el('div', { class: 'quick-tile-head' }, el('span', { text: 'Quality override' }), el('span', { class: 'mono', text: '1–21' })),
        el('div', { class: 'segmented', style: { width: 'fit-content' } }, qualityButtons),
        el('p', { class: 'panel-note', text: 'FRM quality level. Visual result varies by experience.' }),
      ),
      el(
        'div',
        { class: 'quick-tile' },
        el('div', { class: 'quick-tile-head' }, el('span', { text: 'Post-processing' }),),
        el('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' } },
          el('div', { style: { display: 'grid' } },
            el('span', { style: { fontSize: '12px' } }, 'Disable post FX'),
            el('span', { style: { fontSize: '11px', color: 'var(--text-3)' } }, 'Flag marked unverified.'),
          ),
          postFxSwitch,
        ),
      ),
      el(
        'div',
        { class: 'quick-tile' },
        el('div', { class: 'quick-tile-head' }, el('span', { text: 'Profile' })),
        el('div', { class: 'quick-value', style: { fontSize: '15px' }, text: PROFILE_LABELS[settings.profile] || settings.profile }),
        el(
          'button',
          { class: 'btn btn-secondary btn-sm', onclick: () => ctx.navigate('flags') },
          'Open flag manager',
        ),
      ),
    ),
  );
}

function activityPanel(ctx, activity) {
  return panel(
    ctx,
    {
      span: 5,
      title: 'Recent activity',
      icon: 'clock',
      action: el(
        'button',
        {
          class: 'btn btn-ghost btn-sm',
          onclick: async () => {
            const ok = await confirmDialog({
              title: 'Clear activity log?',
              body: 'This only removes the local history shown here. Configuration files are untouched.',
              confirmLabel: 'Clear log',
            });
            if (!ok) return;
            try {
              await ctx.api.activity.clear();
              await ctx.reload();
            } catch (error) {
              toast(error.message, { kind: 'error' });
            }
          },
        },
        'Clear',
      ),
    },
    activity.length
      ? el(
          'div',
          { class: 'activity-list' },
          activity.slice(0, 24).map((event) =>
            el(
              'div',
              { class: 'activity-item' },
              el('span', { class: 'activity-time', text: formatTime(event.at) }),
              el('span', { class: 'activity-text', text: event.text }),
            ),
          ),
        )
      : empty('Nothing yet', 'Applied flags, installed extensions and profile switches appear here.', 'clock'),
  );
}

export async function render(ctx) {
  const [status, nvidia, shaderData, extensionData, activity, catalog] = await Promise.all([
    ctx.api.roblox.status(),
    ctx.api.nvidia.status(),
    ctx.api.shaders.list(),
    ctx.api.extensions.list(),
    ctx.api.activity.list(20),
    ctx.api.roblox.catalog(),
  ]);

  ctx.state.roblox = status;
  ctx.state.nvidia = nvidia;
  ctx.state.shaders = shaderData;
  ctx.state.extensions = extensionData.extensions;
  ctx.state.activity = activity;
  ctx.state.catalog = catalog;

  const settings = ctx.state.settings;
  const enabledPanels = settings.dashboard.panels;
  const layout = settings.dashboard.layout === 'list' ? 'list' : '';
  const presets = catalog.presets;

  const nodes = [];
  if (enabledPanels.status) nodes.push(statusPanel(ctx, status));
  if (enabledPanels.profile) nodes.push(profilePanel(ctx, status, settings, presets));
  if (enabledPanels.gpu) nodes.push(gpuPanel(ctx, nvidia));
  if (enabledPanels.graphics) nodes.push(graphicsPanel(ctx, status, catalog.flags));
  if (enabledPanels.extensions) nodes.push(extensionsPanel(ctx, extensionData.extensions));
  nodes.push(quickPanel(ctx, status, catalog.flags, settings));
  if (enabledPanels.activity) nodes.push(activityPanel(ctx, activity));

  const head = el(
    'div',
    { class: 'page-head' },
    el(
      'div',
      {},
      el('div', { class: 'page-eyebrow', text: 'Overview' }),
      el('h1', { class: 'page-title', text: 'Command deck' }),
      el('p', {
        class: 'page-sub',
        text: 'Client state, performance profile and local configuration in one place. Every write names its destination.',
      }),
    ),
    el(
      'div',
      { class: 'page-actions' },
      el('button', { class: 'btn btn-secondary', onclick: () => ctx.navigate('appearance') }, ico('palette', 14), 'Customize'),
      el('button', { class: 'btn btn-primary', onclick: () => ctx.navigate('flags') }, ico('flag', 14), 'Open flag manager'),
    ),
  );

  return el(
    'div',
    {},
    head,
    nodes.length
      ? el('div', { class: `dash-grid ${layout}` }, nodes)
      : empty('All panels hidden', 'Re-enable dashboard panels in Appearance.', 'grid'),
  );
}

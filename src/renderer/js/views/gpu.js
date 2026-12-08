import {
  el,
  ico,
  badge,
  empty,
  toast,
  confirmDialog,
  scrim,
  formatDate,
  relative,
  memoryMB,
  bytes,
} from '../ui.js';

function gpuMeta(label, value) {
  return el(
    'div',
    { class: 'meta' },
    el('dt', { text: label }),
    el('dd', { text: value }),
  );
}

function sourceLabel(status) {
  if (status.source === 'nvapi') return 'NVAPI · live';
  return 'Not available';
}

function isWritable(status) {
  return Boolean(status.available && status.driverWriteSupported && !status.profileError);
}

function changeList(changes) {
  if (!changes.length) return el('p', { text: 'No changes selected.' });
  return el(
    'div',
    { style: { display: 'grid', gap: '7px' } },
    changes.map((change) =>
      el(
        'div',
        { class: 'stat-line' },
        el('span', { style: { color: 'var(--text)' }, text: change.key }),
        el(
          'span',
          { style: { fontFamily: 'var(--mono)', fontSize: '12px' } },
          `${change.from} → ${change.to}`,
        ),
      ),
    ),
  );
}

async function confirmDriverWrite(ctx, { title, intro, changes }) {
  if (!changes.length) {
    toast('No changes to apply.', { kind: 'error' });
    return false;
  }
  return confirmDialog({
    title,
    body: el(
      'div',
      { style: { display: 'grid', gap: '12px' } },
      el('p', { text: intro }),
      changeList(changes),
      el('p', {
        class: 'inline-note',
        text: 'LYNX backs up the current values first and reads every setting back from the driver afterwards.',
      }),
    ),
    confirmLabel: 'Write to driver',
    danger: true,
  });
}

function openProfileForm(ctx, status) {
  const usable = status.settings.filter((setting) => !setting.error);
  const defaults = Object.fromEntries(usable.map((setting) => [setting.key, setting.value]));

  const nameInput = el('input', { class: 'input', placeholder: 'e.g. Competitive — 240 Hz', maxlength: '60' });
  const noteInput = el('input', { class: 'input', placeholder: 'Optional note', maxlength: '200' });
  const selects = usable.map((setting) =>
    el(
      'label',
      { class: 'field' },
      el('span', { class: 'field-label', text: `${setting.group} · ${setting.key}` }),
      el(
        'select',
        {
          class: 'select',
          onchange: (event) => {
            defaults[setting.key] = event.currentTarget.value;
          },
        },
        setting.options.map((value) =>
          el('option', { value, text: value, selected: value === setting.value }),
        ),
      ),
    ),
  );

  const body = el(
    'div',
    { style: { display: 'grid', gap: '11px' } },
    el('div', { class: 'field' }, el('span', { class: 'field-label', text: 'Profile name' }), nameInput),
    selects,
    el('div', { class: 'field' }, el('span', { class: 'field-label', text: 'Note' }), noteInput),
    el('p', {
      class: 'inline-note',
      text: 'Stored as a local document. Nothing is written to the driver until you apply it.',
    }),
  );

  const submit = el('button', { class: 'btn btn-primary', text: 'Save local profile' });
  const modal = el(
    'div',
    { class: 'modal glass', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'New NVIDIA profile' },
    el('div', { class: 'modal-head' }, el('h2', { class: 'page-title', style: { fontSize: '18px' }, text: 'New local profile' })),
    el('div', { class: 'modal-body' }, body),
    el(
      'div',
      { class: 'modal-foot' },
      el('button', { class: 'btn btn-secondary', onclick: () => handle.close(), text: 'Cancel' }),
      submit,
    ),
  );
  const handle = scrim(modal);

  submit.addEventListener('click', async () => {
    try {
      submit.disabled = true;
      await ctx.api.nvidia.save({ name: nameInput.value, notes: noteInput.value, entries: { ...defaults } });
      handle.close();
      toast('Local profile saved.', { detail: 'Apply it to the driver when you are ready.' });
      await ctx.reload();
    } catch (error) {
      toast(error.message, { kind: 'error' });
    } finally {
      submit.disabled = false;
    }
  });

  nameInput.focus();
}

function openCompare(ctx, profiles) {
  const options = profiles.map((profile) => el('option', { value: profile.id, text: profile.name }));
  const left = el('select', { class: 'select' }, options.map((option) => option.cloneNode(true)));
  const right = el('select', { class: 'select' }, options.map((option) => option.cloneNode(true)));
  if (right.options.length > 1) right.selectedIndex = 1;

  const result = el('div', { style: { marginTop: '14px' } });
  const run = el(
    'button',
    {
      class: 'btn btn-primary btn-sm',
      text: 'Compare',
      onclick: async () => {
        try {
          const data = await ctx.api.nvidia.compare(left.value, right.value);
          result.replaceChildren(
            el(
              'table',
              { class: 'table' },
              el('thead', {}, el('tr', {}, el('th', { text: 'Setting' }), el('th', { text: data.left.name }), el('th', { text: data.right.name }))),
              el(
                'tbody',
                {},
                data.rows.map((row) =>
                  el(
                    'tr',
                    {},
                    el('td', { class: 'cell-key', text: row.key }),
                    el('td', { class: row.same ? 'diff-same' : 'diff-change', text: row.left ?? '—' }),
                    el('td', { class: row.same ? 'diff-same' : 'diff-change', text: row.right ?? '—' }),
                  ),
                ),
              ),
            ),
          );
        } catch (error) {
          toast(error.message, { kind: 'error' });
        }
      },
    },
  );

  const modal = el(
    'div',
    { class: 'modal glass', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Compare profiles' },
    el('div', { class: 'modal-head' }, el('h2', { class: 'page-title', style: { fontSize: '18px' }, text: 'Compare profiles' })),
    el(
      'div',
      { class: 'modal-body' },
      el(
        'div',
        { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' } },
        el('div', { class: 'field' }, el('span', { class: 'field-label', text: 'Left' }), left),
        el('div', { class: 'field' }, el('span', { class: 'field-label', text: 'Right' }), right),
      ),
      el('div', { style: { marginTop: '12px' } }, run),
      result,
    ),
    el('div', { class: 'modal-foot' }, el('button', { class: 'btn btn-secondary', onclick: () => handle.close(), text: 'Close' })),
  );
  const handle = scrim(modal);
  run.click();
}

async function applyEntries(ctx, entries, sourceLabelText) {
  const profile = await ctx.api.nvidia.driver();
  const current = new Map(profile.settings.map((setting) => [setting.key, setting.value]));
  const changes = Object.entries(entries)
    .filter(([key, value]) => current.get(key) !== value)
    .map(([key, value]) => ({ key, from: current.get(key) ?? 'Not present', to: value }));

  const confirmed = await confirmDriverWrite(ctx, {
    title: 'Write to the NVIDIA driver?',
    intro: `This writes ${sourceLabelText} to the NVIDIA base profile. It applies to every application that does not have its own profile, not just Roblox.`,
    changes,
  });
  if (!confirmed) return;

  try {
    const result = await ctx.api.nvidia.applyDriver(Object.fromEntries(changes.map((c) => [c.key, c.to])), true);
    toast('Driver settings written and verified.', {
      detail: `${result.applied.length} setting${result.applied.length === 1 ? '' : 's'} · backup ${result.backup.id}`,
    });
    await ctx.reload();
  } catch (error) {
    toast(error.message, { kind: 'error' });
  }
}

function driverPanel(ctx, status) {
  const writable = isWritable(status);
  const pending = new Map(status.settings.map((setting) => [setting.key, setting.value]));

  const rows = status.settings.map((setting) =>
    el(
      'div',
      { class: 'stat-line' },
      el(
        'span',
        {},
        el('span', { style: { color: 'var(--text)' }, text: `${setting.group} · ${setting.key}` }),
        el('span', {
          style: { display: 'block', fontSize: '11px', color: 'var(--text-3)' },
          text: `${setting.present ? 'Set in base profile' : 'Driver default'} · ${setting.id}`,
        }),
      ),
      el(
        'div',
        { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
        setting.error ? badge(setting.error, 'badge-dim') : null,
        el(
          'select',
          {
            class: 'select',
            style: { width: '220px' },
            disabled: !writable || Boolean(setting.error),
            onchange: (event) => {
              pending.set(setting.key, event.currentTarget.value);
            },
          },
          setting.options.map((value) =>
            el('option', { value, text: value, selected: value === setting.value }),
          ),
        ),
      ),
    ),
  );

  const apply = el(
    'button',
    {
      class: 'btn btn-primary btn-sm',
      disabled: !writable,
      onclick: async () => {
        const entries = {};
        for (const [key, value] of pending) {
          const original = status.settings.find((setting) => setting.key === key);
          if (original && original.value !== value) entries[key] = value;
        }
        await applyEntries(ctx, entries, 'the selected values');
      },
    },
    ico('check', 13),
    'Apply changes',
  );

  const reset = el(
    'button',
    {
      class: 'btn btn-secondary btn-sm',
      disabled: !writable,
      onclick: async () => {
        const confirmed = await confirmDialog({
          title: 'Reset managed driver settings?',
          body: 'This restores the five settings LYNX manages to their NVIDIA driver defaults. The current values are backed up first, then every change is read back.',
          confirmLabel: 'Reset to defaults',
          danger: true,
        });
        if (!confirmed) return;
        try {
          const result = await ctx.api.nvidia.resetDriver(true);
          toast('Driver settings reset.', { detail: `Backup ${result.backup.id}` });
          await ctx.reload();
        } catch (error) {
          toast(error.message, { kind: 'error' });
        }
      },
    },
    ico('refresh', 13),
    'Reset to defaults',
  );

  return el(
    'section',
    { class: 'glass panel span-12' },
    el(
      'div',
      { class: 'panel-head' },
      el(
        'div',
        {},
        el('div', { class: 'panel-title' }, ico('sliders', 13), 'Driver base profile'),
        el('p', {
          class: 'panel-note',
          style: { marginTop: '4px' },
          text: status.profile ? `${status.profile.name} · ${status.profile.numSettings} settings present` : 'Base profile unavailable',
        }),
      ),
      el('div', { class: 'btn-row' }, reset, apply),
    ),
    rows,
    el(
      'p',
      { class: 'inline-note', style: { marginTop: '12px' } },
      ico('info', 13),
      'Writes go through NVAPI to the base profile, are backed up first, and are verified by reading them back from the driver.',
    ),
  );
}

function backupPanel(ctx, status) {
  if (!status.backups.length) {
    return el(
      'section',
      { class: 'glass panel span-12' },
      el(
        'div',
        { class: 'panel-head' },
        el('div', { class: 'panel-title' }, ico('clock', 13), 'Driver backups'),
      ),
      el('p', { class: 'panel-note', text: 'No driver backups yet. LYNX creates one before every write or restore.' }),
    );
  }

  return el(
    'section',
    { class: 'glass panel span-12' },
    el(
      'div',
      { class: 'panel-head' },
      el(
        'div',
        {},
        el('div', { class: 'panel-title' }, ico('clock', 13), 'Driver backups'),
        el('p', { class: 'panel-note', style: { marginTop: '4px' }, text: 'A snapshot is taken before each write, reset or restore.' }),
      ),
      badge(`${status.backups.length} saved`, 'badge-dim'),
    ),
    status.backups.slice(0, 8).map((backup) =>
      el(
        'div',
        { class: 'stat-line' },
        el(
          'span',
          {},
          el('span', { style: { color: 'var(--text)' }, text: backup.id }),
          el('span', {
            style: { display: 'block', fontSize: '11px', color: 'var(--text-3)' },
            text: `${backup.settings} settings · ${bytes(backup.bytes)} · ${relative(backup.createdAt)}`,
          }),
        ),
        el(
          'button',
          {
            class: 'btn btn-ghost btn-sm',
            disabled: !isWritable(status),
            onclick: async () => {
              const confirmed = await confirmDialog({
                title: 'Restore this driver backup?',
                body: `Every managed setting in ${backup.id} is written back to the base profile, then read back. The current values are backed up first.`,
                confirmLabel: 'Restore backup',
                danger: true,
              });
              if (!confirmed) return;
              try {
                const result = await ctx.api.nvidia.restoreDriverBackup(backup.id, true);
                toast('Driver backup restored.', { detail: `Previous state saved as ${result.backupBeforeRestore}` });
                await ctx.reload();
              } catch (error) {
                toast(error.message, { kind: 'error' });
              }
            },
          },
          ico('clock', 12),
          'Restore',
        ),
      ),
    ),
  );
}

function localProfilesPanel(ctx, status) {
  const applyProfile = async (profile) => {
    try {
      await applyEntries(ctx, profile.entries, `the local profile "${profile.name}"`);
    } catch (error) {
      toast(error.message, { kind: 'error' });
    }
  };

  const rows = status.profiles.length
    ? status.profiles.map((profile) =>
        el(
          'div',
          { class: 'stat-line' },
          el(
            'span',
            {},
            el('span', { style: { color: 'var(--text)' }, text: profile.name }),
            el('span', {
              style: { display: 'block', fontSize: '11px', color: 'var(--text-3)' },
              text: `${Object.keys(profile.entries).length} settings · saved ${relative(profile.createdAt)}`,
            }),
          ),
          el(
            'span',
            { style: { display: 'inline-flex', gap: '4px' } },
            el(
              'button',
              {
                class: 'btn btn-secondary btn-sm',
                disabled: !isWritable(status) || !Object.keys(profile.entries).length,
                onclick: () => applyProfile(profile),
              },
              ico('check', 12),
              'Apply',
            ),
            el(
              'button',
              {
                class: 'btn btn-ghost btn-sm',
                onclick: async () => {
                  const confirmed = await confirmDialog({
                    title: `Remove "${profile.name}"?`,
                    body: 'This deletes the local profile document. Driver settings are not touched.',
                    confirmLabel: 'Remove',
                    danger: true,
                  });
                  if (!confirmed) return;
                  try {
                    await ctx.api.nvidia.remove(profile.id);
                    toast('Profile removed.');
                    await ctx.reload();
                  } catch (error) {
                    toast(error.message, { kind: 'error' });
                  }
                },
              },
              ico('trash', 12),
            ),
          ),
        ),
      )
    : [el('p', { class: 'panel-note', text: 'No local profiles yet. Create one from the current driver values or import a set.' })];

  return el(
    'section',
    { class: 'glass panel span-12' },
    el(
      'div',
      { class: 'panel-head' },
      el(
        'div',
        {},
        el('div', { class: 'panel-title' }, ico('layers', 13), 'Local profiles'),
        el('p', { class: 'panel-note', style: { marginTop: '4px' }, text: 'Reusable snapshots. Nothing is sent to the driver until you press Apply.' }),
      ),
      el(
        'div',
        { class: 'btn-row' },
        el(
          'button',
          {
            class: 'btn btn-secondary btn-sm',
            onclick: async () => {
              try {
                const result = await ctx.api.nvidia.importProfiles();
                if (!result.canceled) {
                  const detail = result.skipped
                    ? `${result.imported} added · ${result.skipped} skipped`
                    : `${result.imported} added`;
                  toast('Profiles imported.', { detail });
                }
                await ctx.reload();
              } catch (error) {
                toast(error.message, { kind: 'error' });
              }
            },
          },
          ico('upload', 13),
          'Import',
        ),
        el(
          'button',
          {
            class: 'btn btn-secondary btn-sm',
            onclick: async () => {
              try {
                const result = await ctx.api.nvidia.exportProfiles();
                if (!result.canceled) toast('Profiles exported.');
              } catch (error) {
                toast(error.message, { kind: 'error' });
              }
            },
          },
          ico('download', 13),
          'Export',
        ),
      ),
    ),
    rows,
  );
}

export async function render(ctx) {
  const status = await ctx.api.nvidia.status();
  ctx.state.nvidia = status;

  const gpuCards = status.gpus.length
    ? status.gpus.map((gpu) =>
        el(
          'section',
          { class: 'glass panel span-12' },
          el(
            'div',
            { class: 'panel-head' },
            el(
              'div',
              {},
              el('div', { class: 'gpu-name', text: gpu.name || 'Unknown adapter' }),
              el('div', { class: 'gpu-sub', text: gpu.driver ? `Driver ${gpu.driver}` : 'Driver unavailable' }),
            ),
            el(
              'div',
              { class: 'pill-row' },
              badge('NVAPI', 'badge-outline'),
              badge(status.driver?.branch || 'Driver branch unavailable', 'badge-dim'),
            ),
          ),
          el(
            'dl',
            { class: 'meta-grid meta-4' },
            gpuMeta('VRAM total', memoryMB(gpu.memoryTotalMB)),
            gpuMeta('VRAM used', memoryMB(gpu.memoryUsedMB)),
            gpuMeta('Temperature', gpu.temperatureC != null ? `${gpu.temperatureC} °C` : 'Not reported'),
            gpuMeta('Utilisation', gpu.utilizationPct != null ? `${gpu.utilizationPct}%` : 'Not reported'),
          ),
          gpu.utilizationPct != null
            ? el('div', { class: 'meter', style: { marginTop: '12px' } }, el('span', { style: { width: `${Math.min(100, gpu.utilizationPct)}%` } }))
            : null,
        ),
      )
    : [el('div', { class: 'span-12' }, empty('NVAPI unavailable', status.nvapi?.error || 'No NVIDIA adapter was reported.', 'chip'))];

  const unavailable = !isWritable(status)
    ? el(
        'div',
        { class: 'callout', style: { marginBottom: '16px' } },
        ico('alert', 15),
        el(
          'div',
          {},
          el('strong', { text: 'Driver writes are unavailable. ' }),
          status.nvapi?.ready === false
            ? status.nvapi.error
            : status.profileError || 'The base profile could not be read. Reopen LYNX as administrator if this persists.',
          ' Telemetry and local profiles still work.',
        ),
      )
    : null;

  const head = el(
    'div',
    { class: 'page-head' },
    el(
      'div',
      {},
      el('div', { class: 'page-eyebrow', text: 'Graphics' }),
      el('h1', { class: 'page-title', text: 'NVIDIA inspector' }),
      el('p', {
        class: 'page-sub',
        text: 'Real NVAPI telemetry and base-profile control, with backups before every write and read-back verification.',
      }),
    ),
    el(
      'div',
      { class: 'page-actions' },
      el(
        'button',
        {
          class: 'btn btn-secondary',
          onclick: async (event) => {
            const button = event.currentTarget;
            button.disabled = true;
            try {
              await ctx.reload();
            } finally {
              button.disabled = false;
            }
          },
        },
        ico('refresh', 14),
        'Refresh',
      ),
      el('button', { class: 'btn btn-secondary', onclick: () => openCompare(ctx, status.profiles), disabled: status.profiles.length < 2 }, ico('layers', 14), 'Compare'),
      el('button', { class: 'btn btn-primary', onclick: () => openProfileForm(ctx, status) }, ico('plus', 14), 'New profile'),
    ),
  );

  return el(
    'div',
    {},
    head,
    unavailable,
    el(
      'div',
      { class: 'callout', style: { marginBottom: '16px' } },
      ico('info', 15),
      el(
        'div',
        {},
        el('strong', { text: 'Base profile writes. ' }),
        'Settings apply to every application without its own profile. LYNX backs up the current values, writes through NVAPI, and reads each change back from the driver. ',
        status.nvapi?.error || '',
      ),
    ),
    el(
      'div',
      { class: 'dash-grid', style: { marginBottom: '14px' } },
      gpuCards,
      el(
        'div',
        { class: 'glass panel span-12' },
        el(
          'div',
          { class: 'panel-head' },
          el('div', { class: 'panel-title' }, ico('monitor', 13), 'Driver'),
          badge(sourceLabel(status), status.source === 'nvapi' ? 'badge-outline' : 'badge-dim'),
        ),
        el(
          'div',
          { class: 'meta-grid' },
          el('div', { class: 'meta' }, el('dt', { text: 'Driver version' }), el('dd', { text: status.driver?.version || 'unknown' })),
          el('div', { class: 'meta' }, el('dt', { text: 'Branch' }), el('dd', { text: status.driver?.branch || 'unknown' })),
          el('div', { class: 'meta' }, el('dt', { text: 'Driver write support' }), el('dd', { text: status.driverWriteSupported ? 'NVAPI · enabled' : 'Unavailable' })),
          el('div', { class: 'meta' }, el('dt', { text: 'Backups stored' }), el('dd', { text: String(status.backups.length) })),
        ),
      ),
    ),
    el('div', { class: 'dash-grid', style: { marginBottom: '14px' } }, driverPanel(ctx, status)),
    el('div', { class: 'dash-grid', style: { marginBottom: '14px' } }, backupPanel(ctx, status)),
    el('div', { class: 'dash-grid', style: { marginBottom: '14px' } }, localProfilesPanel(ctx, status)),
    status.profiles.length
      ? el(
          'div',
          { class: 'panel-note', style: { marginTop: '12px' } },
          `Latest local profile: ${status.profiles[0].name} · ${formatDate(status.profiles[0].createdAt)}`,
        )
      : null,
  );
}

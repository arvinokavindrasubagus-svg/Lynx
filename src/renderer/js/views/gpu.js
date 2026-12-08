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
} from '../ui.js';

function gpuMeta(label, value) {
  return el(
    'div',
    { class: 'meta' },
    el('dt', { text: label }),
    el('dd', { text: value }),
  );
}

function openProfileForm(ctx, status) {
  const defaults = Object.fromEntries(status.settings.map((setting) => [setting.key, setting.values[0]]));

  const nameInput = el('input', { class: 'input', placeholder: 'e.g. Competitive — 240 Hz', maxlength: '60' });
  const noteInput = el('input', { class: 'input', placeholder: 'Optional note', maxlength: '200' });
  const selects = status.settings.map((setting) =>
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
        setting.values.map((value) => el('option', { value, text: value })),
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
      text: 'Stored as a local JSON document. LYNX has no NVAPI access, so nothing is sent to the driver.',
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
      toast('Local profile saved.', { detail: 'Not applied to the driver.' });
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
              /nvidia/i.test(gpu.name || '') ? badge('NVIDIA', 'badge-outline') : badge('Other adapter', 'badge-dim'),
              badge(
                status.source === 'nvidia-smi'
                  ? 'nvidia-smi'
                  : status.source === 'wmi'
                    ? 'Windows WMI'
                    : 'No source',
                'badge-dim',
              ),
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
    : [el('div', { class: 'span-12' }, empty('No adapters reported', 'nvidia-smi and WMI both returned no data.', 'chip'))];

  const profileRows = status.profiles.length
    ? status.profiles.map((profile) =>
        el(
          'div',
          { class: 'stat-line' },
          el(
            'span',
            {},
            el('span', { style: { color: 'var(--text)' }, text: profile.name }),
            el('span', { style: { display: 'block', fontSize: '11px', color: 'var(--text-3)' }, text: `${Object.keys(profile.entries).length} settings · saved ${relative(profile.createdAt)}` }),
          ),
          el(
            'span',
            { style: { display: 'inline-flex', gap: '4px' } },
            el(
              'button',
              {
                class: 'btn btn-ghost btn-sm',
                onclick: async () => {
                  const ok = await confirmDialog({
                    title: `Remove "${profile.name}"?`,
                    body: 'This deletes the local profile document. It has no effect on your driver.',
                    confirmLabel: 'Remove',
                    danger: true,
                  });
                  if (!ok) return;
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
    : [el('p', { class: 'panel-note', text: 'No local profiles yet. Create one to inspect or compare values.' })];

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
        text: 'Live adapter and driver details from the operating system. Profile management is a clearly labelled prototype.',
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
    el(
      'div',
      { class: 'callout', style: { marginBottom: '16px' } },
      ico('alert', 15),
      el(
        'div',
        {},
        el('strong', { text: 'Prototype, not a driver tool. ' }),
        status.limitNote,
        status.source === 'wmi'
          ? ' nvidia-smi was not found, so utilisation and temperature are unavailable. Driver version comes from Windows.'
          : '',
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
          el('span', { class: 'badge badge-dim', text: status.source === 'none' ? 'Unavailable' : `${status.source} · read-only` }),
        ),
        el(
          'div',
          { class: 'meta-grid' },
          el('div', { class: 'meta' }, el('dt', { text: 'Adapter count' }), el('dd', { text: String(status.gpus.length) })),
          el('div', { class: 'meta' }, el('dt', { text: 'Driver write support' }), el('dd', { text: status.driverWriteSupported ? 'Enabled' : 'Not implemented' })),
          el('div', { class: 'meta' }, el('dt', { text: 'nvidia-smi' }), el('dd', { text: status.nvidiaSmi ? 'Available' : 'Not found' })),
          el('div', { class: 'meta' }, el('dt', { text: 'Profiles stored' }), el('dd', { text: String(status.profiles.length) })),
        ),
      ),
    ),
    el(
      'section',
      { class: 'glass panel' },
      el(
        'div',
        { class: 'panel-head' },
        el(
          'div',
          {},
          el('div', { class: 'panel-title' }, ico('sliders', 13), 'Local profiles'),
          el('p', { class: 'panel-note', style: { marginTop: '4px' }, text: 'Inspect, compare and export NVIDIA-style settings without claiming they are applied.' }),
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
                  if (!result.canceled) toast('Profiles imported.', { detail: `${result.imported} added` });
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
      profileRows,
      el(
        'p',
        { class: 'inline-note', style: { marginTop: '12px' } },
        ico('info', 13),
        'Anything created here is a local document for comparison. No driver setting changes, and no profile is applied.',
      ),
    ),
    status.profiles.length
      ? el(
          'div',
          { class: 'panel-note', style: { marginTop: '12px' } },
          `Latest profile: ${status.profiles[0].name} · ${formatDate(status.profiles[0].createdAt)}`,
        )
      : null,
  );
}

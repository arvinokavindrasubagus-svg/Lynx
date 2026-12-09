import {
  el,
  ico,
  badge,
  statusBadge,
  empty,
  toast,
  confirmDialog,
  scrim,
  formatDate,
  relative,
} from '../ui.js';

// Module-scoped so a re-render after a write keeps the user's filters.
const filters = { query: '', category: 'all', status: 'all', changed: false };
let templateFocus = 'all';

const TEMPLATE_FOCUS = [
  ['all', 'All templates'],
  ['frame-cap', 'Frame cap'],
  ['low-resource', 'Low resource'],
  ['backend', 'Backend'],
  ['visuals-cost', 'Visual cost'],
  ['hybrid', 'Hybrid'],
  ['interface', 'Interface'],
];

const STATUS_LEGEND = [
  ['documented', 'Key appears in public flag lists. Effect not verified.'],
  ['unverified', 'LYNX could not confirm this key against a current client.'],
  ['deprecated', 'Believed removed upstream.'],
  ['unsupported', 'Not exposed on this platform.'],
];

function openCustomFlag(ctx) {
  const keyInput = el('input', { class: 'input input-mono', placeholder: 'DFIntExample', spellcheck: 'false' });
  const typeSelect = el(
    'select',
    { class: 'select' },
    ['bool', 'int', 'float', 'string'].map((type) => el('option', { value: type, text: type })),
  );
  const valueInput = el('input', { class: 'input input-mono', placeholder: 'true / 120 / 0.5 / text' });

  const body = el(
    'div',
    { style: { display: 'grid', gap: '12px' } },
    el('div', { class: 'field' }, el('label', { class: 'field-label', text: 'Flag key' }), keyInput),
    el('div', { class: 'field' }, el('label', { class: 'field-label', text: 'Value type' }), typeSelect),
    el('div', { class: 'field' }, el('label', { class: 'field-label', text: 'Value' }), valueInput),
    el('p', {
      class: 'inline-note',
      text: 'Custom keys are written verbatim. LYNX cannot verify that Roblox recognises them, so they are always treated as unverified.',
    }),
  );

  const submit = el('button', { class: 'btn btn-primary', text: 'Write value' });
  const modal = el(
    'div',
    { class: 'modal glass', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Add custom flag' },
    el('div', { class: 'modal-head' }, el('h2', { class: 'page-title', style: { fontSize: '18px' }, text: 'Custom flag' })),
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
    const key = keyInput.value.trim();
    const type = typeSelect.value;
    let value = valueInput.value.trim();
    try {
      if (type === 'bool') value = value === 'true' || value === '1';
      else if (type === 'int' || type === 'float') {
        value = Number(value);
        if (!Number.isFinite(value)) throw new Error('Enter a numeric value');
        if (type === 'int' && !Number.isInteger(value)) throw new Error('Integer values cannot have decimals');
      }
      if (!key) throw new Error('A flag key is required');
      submit.disabled = true;
      await ctx.api.roblox.setFlag(key, value);
      handle.close();
      toast('Custom flag written.', { detail: `${key} → ClientAppSettings.json` });
      await ctx.reload();
    } catch (error) {
      toast(error.message, { kind: 'error' });
    } finally {
      submit.disabled = false;
    }
  });

  keyInput.focus();
}

function openBackups(ctx) {
  const list = el('div', { style: { display: 'grid', gap: '6px' } }, el('p', { class: 'panel-note', text: 'Loading backups…' }));
  const modal = el(
    'div',
    { class: 'modal glass', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Configuration backups' },
    el('div', { class: 'modal-head' }, el('h2', { class: 'page-title', style: { fontSize: '18px' }, text: 'Backups' })),
    el('div', { class: 'modal-body', style: { maxHeight: '52vh' } }, list),
    el('div', { class: 'modal-foot' }, el('button', { class: 'btn btn-secondary', onclick: () => handle.close(), text: 'Close' })),
  );
  const handle = scrim(modal);

  void (async () => {
    try {
      const backups = await ctx.api.roblox.backups();
      if (!backups.length) {
        list.replaceChildren(el('p', { class: 'panel-note', text: 'No backups yet. One is created the first time LYNX writes a configuration.' }));
        return;
      }
      list.replaceChildren(
        ...backups.map((backup) =>
          el(
            'div',
            { class: 'stat-line' },
            el(
              'span',
              {},
              el('span', { class: 'mono', text: backup.id.slice(0, 19) }),
              el('span', { style: { display: 'block', fontSize: '11px', color: 'var(--text-3)' }, text: `${backup.keys} keys · ${relative(backup.createdAt)}` }),
            ),
            el(
              'button',
              {
                class: 'btn btn-secondary btn-sm',
                onclick: async () => {
                  const ok = await confirmDialog({
                    title: 'Restore this backup?',
                    body: 'The current ClientAppSettings.json is snapshotted as a new backup, then overwritten with this one. The restore itself is reversible.',
                    confirmLabel: 'Restore',
                  });
                  if (!ok) return;
                  try {
                    const result = await ctx.api.roblox.restore(backup.id);
                    toast('Backup restored.', {
                      detail: result.backupBeforeRestore
                        ? `Previous file saved as ${result.backupBeforeRestore}`
                        : undefined,
                    });
                    handle.close();
                    await ctx.reload();
                  } catch (error) {
                    toast(error.message, { kind: 'error' });
                  }
                },
              },
              'Restore',
            ),
          ),
        ),
      );
    } catch (error) {
      list.replaceChildren(el('p', { class: 'panel-note', text: error.message }));
    }
  })();
}

function rowControl(ctx, flag, current, canWrite) {
  if (flag.type === 'bool') {
    const checked = current === true;
    return el('button', {
      class: 'switch',
      role: 'switch',
      'aria-label': `Set ${flag.key}`,
      'aria-checked': String(checked),
      disabled: !canWrite,
      onclick: async (event) => {
        const next = event.currentTarget.getAttribute('aria-checked') !== 'true';
        event.currentTarget.setAttribute('aria-checked', String(next));
        try {
          await ctx.api.roblox.setFlag(flag.key, next);
          toast(`${flag.key} written.`, { detail: 'A timestamped backup was created first.' });
          await ctx.reload();
        } catch (error) {
          event.currentTarget.setAttribute('aria-checked', String(!next));
          toast(error.message, { kind: 'error' });
        }
      },
    });
  }

  const input = el('input', {
    class: 'input input-mono',
    type: 'number',
    value: current !== undefined ? String(current) : '',
    min: flag.min != null ? String(flag.min) : undefined,
    max: flag.max != null ? String(flag.max) : undefined,
    placeholder: 'unset',
    disabled: !canWrite,
    'aria-label': `Value for ${flag.key}`,
  });

  const commit = async () => {
    const raw = input.value.trim();
    if (!raw) return;
    const value = Number(raw);
    try {
      if (!Number.isFinite(value)) throw new Error('Enter a number');
      if (!Number.isInteger(value)) throw new Error('This flag expects an integer');
      await ctx.api.roblox.setFlag(flag.key, value);
      toast(`${flag.key} written.`, { detail: `${value} → ClientAppSettings.json` });
      await ctx.reload();
    } catch (error) {
      toast(error.message, { kind: 'error' });
      input.value = current !== undefined ? String(current) : '';
    }
  };

  input.addEventListener('change', commit);
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') commit();
  });

  return el('div', { class: 'flag-control' }, input, flag.unit ? el('span', { class: 'dim mono', style: { fontSize: '10.5px' }, text: flag.unit }) : null);
}

function flagRow(ctx, flag, current, canWrite) {
  const changed = current !== undefined;
  return el(
    'div',
    { class: 'flag-row' },
    el(
      'div',
      {},
      el(
        'div',
        { class: 'flag-name' },
        el('span', { text: flag.name }),
        statusBadge(flag.status),
        changed ? badge('On disk', 'badge-outline') : null,
      ),
      el('span', { class: 'flag-desc', text: flag.description }),
      el('span', { class: 'flag-key', text: flag.key }),
      flag.conflicts?.length
        ? el('span', { class: 'flag-key', text: `Mutually exclusive with ${flag.conflicts.join(', ')}` })
        : null,
    ),
    rowControl(ctx, flag, current, canWrite),
  );
}

export async function render(ctx) {
  const [status, catalog] = await Promise.all([ctx.api.roblox.status(), ctx.api.roblox.catalog()]);
  ctx.state.roblox = status;
  const values = status.settings?.values || {};
  const canWrite = Boolean(status.install) && status.settings?.accessible;

  const flags = catalog.flags;

  const searchInput = el('input', {
    class: 'input',
    placeholder: 'Search flags, keys, descriptions',
    value: filters.query,
    oninput: (event) => {
      filters.query = event.currentTarget.value;
      renderList();
    },
  });

  const categorySelect = el(
    'select',
    {
      class: 'select',
      style: { width: 'auto' },
      onchange: (event) => {
        filters.category = event.currentTarget.value;
        renderList();
      },
    },
    el('option', { value: 'all', text: 'All categories' }),
    ['performance', 'rendering', 'interface', 'experimental'].map((category) =>
      el('option', { value: category, text: category, selected: filters.category === category }),
    ),
  );

  const statusSelect = el(
    'select',
    {
      class: 'select',
      style: { width: 'auto' },
      onchange: (event) => {
        filters.status = event.currentTarget.value;
        renderList();
      },
    },
    el('option', { value: 'all', text: 'Any status' }),
    ['documented', 'unverified', 'deprecated', 'unsupported'].map((statusName) =>
      el('option', { value: statusName, text: statusName, selected: filters.status === statusName }),
    ),
  );

  const changedToggle = el(
    'button',
    {
      class: 'btn btn-secondary btn-sm',
      'aria-pressed': String(filters.changed),
      onclick: (event) => {
        filters.changed = !filters.changed;
        event.currentTarget.setAttribute('aria-pressed', String(filters.changed));
        renderList();
      },
    },
    filters.changed ? ico('check', 12) : ico('dot', 12),
    'On disk only',
  );

  const listNode = el('div', {});
  const countNode = el('span', { class: 'panel-note' });

  const renderList = () => {
    const items = flags.filter((flag) => {
      const query = filters.query.trim().toLowerCase();
      if (query && !`${flag.name} ${flag.key} ${flag.description}`.toLowerCase().includes(query)) return false;
      if (filters.category !== 'all' && flag.category !== filters.category) return false;
      if (filters.status !== 'all' && flag.status !== filters.status) return false;
      if (filters.changed && values[flag.key] === undefined) return false;
      return true;
    });
    countNode.textContent = `${items.length} of ${flags.length} keys`;
    listNode.replaceChildren(
      items.length
        ? el(
            'div',
            {},
            items.map((flag) => flagRow(ctx, flag, values[flag.key], canWrite)),
          )
        : empty('No matching flags', 'Adjust the search or filters.', 'search'),
    );
  };
  renderList();

  const applyPreset = async (preset) => {
    if (preset.id === 'custom') {
      try {
        const next = await ctx.api.settings.set({ ...ctx.state.settings, profile: 'custom' });
        ctx.state.settings = next;
        toast('Custom profile selected.', { detail: 'Hand-edited flag values are now tagged Custom.' });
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
    const ok = await confirmDialog({
      title: `Apply ${preset.name}?`,
      body: el(
        'div',
        {},
        el('p', { text: `${Object.keys(preset.values).length} flags will be written. A timestamped backup is created first.` }),
        el('pre', { class: 'code-block', style: { marginTop: '12px' }, text: JSON.stringify(preset.values, null, 2) }),
      ),
      confirmLabel: 'Write configuration',
    });
    if (!ok) return;
    try {
      const result = await ctx.api.roblox.preset(preset.id);
      toast(`${preset.name} applied.`, { detail: `${result.written} keys written` });
      await ctx.reload();
    } catch (error) {
      toast(error.message, { kind: 'error' });
    }
  };

  const head = el(
    'div',
    { class: 'page-head' },
    el(
      'div',
      {},
      el('div', { class: 'page-eyebrow', text: 'Configuration' }),
      el('h1', { class: 'page-title', text: 'FFlag manager' }),
      el('p', {
        class: 'page-sub',
        text: 'Every key is written to ClientAppSettings.json. Roblox does not document fast flags, so status describes the key name — not a verified effect.',
      }),
    ),
    el(
      'div',
      { class: 'page-actions' },
      el('button', { class: 'btn btn-secondary', onclick: () => openBackups(ctx) }, ico('clock', 14), 'Backups'),
      el(
        'button',
        {
          class: 'btn btn-secondary',
          onclick: async () => {
            try {
              const result = await ctx.api.roblox.importConfig();
              if (!result.canceled) toast('Configuration imported.', { detail: `${result.written} keys written` });
              await ctx.reload();
            } catch (error) {
              toast(error.message, { kind: 'error' });
            }
          },
        },
        ico('upload', 14),
        'Import',
      ),
      el(
        'button',
        {
          class: 'btn btn-secondary',
          onclick: async () => {
            try {
              const result = await ctx.api.roblox.exportConfig();
              if (!result.canceled) toast('Configuration exported.');
            } catch (error) {
              toast(error.message, { kind: 'error' });
            }
          },
        },
        ico('download', 14),
        'Export',
      ),
      el('button', { class: 'btn btn-primary', onclick: () => openCustomFlag(ctx) }, ico('plus', 14), 'Custom flag'),
    ),
  );

  const targetLine = status.settingsPath
    ? el('p', { class: 'inline-note', style: { marginTop: '12px' } }, ico('info', 13), `Target: ${status.settingsPath}`)
    : el('p', { class: 'inline-note', style: { marginTop: '12px' } }, ico('alert', 13), 'No Roblox client installation was detected, so writes are disabled.');

  const templates = catalog.presets.filter((preset) => preset.group === 'performance');
  const templateGrid = el('div', { class: 'template-grid' });
  const focusButtons = TEMPLATE_FOCUS.map(([id, label]) =>
    el(
      'button',
      {
        class: 'btn btn-ghost btn-sm',
        'aria-pressed': String(templateFocus === id),
        onclick: (event) => {
          templateFocus = id;
          for (const button of focusButtons) {
            button.setAttribute('aria-pressed', String(button === event.currentTarget));
          }
          renderTemplates();
        },
      },
      label,
    ),
  );

  const renderTemplates = () => {
    const items = templates.filter((preset) => templateFocus === 'all' || preset.focus === templateFocus);
    templateGrid.replaceChildren(
      ...items.map((preset) => {
        const keys = Object.entries(preset.values);
        const preview = keys
          .slice(0, 4)
          .map(([key, value]) => `${key} = ${JSON.stringify(value)}`)
          .join('\n');
        const hidden = keys.length - 4;
        const focusLabel = TEMPLATE_FOCUS.find(([id]) => id === preset.focus)?.[1] || preset.focus || 'template';
        return el(
          'article',
          { class: 'glass template-card' },
          el(
            'div',
            { class: 'template-card-head' },
            el(
              'div',
              {},
              el('div', { class: 'template-name', text: preset.name }),
              el('div', { class: 'template-focus', text: focusLabel }),
            ),
            badge(`${keys.length} keys`, 'badge-outline'),
          ),
          el('p', { class: 'template-desc', text: preset.description }),
          el('pre', {
            class: 'template-values',
            text: hidden > 0 ? `${preview}\n+ ${hidden} more` : preview,
          }),
          el(
            'div',
            { class: 'template-actions' },
            el(
              'button',
              {
                class: 'btn btn-secondary btn-sm',
                disabled: !canWrite,
                title: preset.description,
                onclick: () => applyPreset(preset),
              },
              ico('check', 12),
              'Apply template',
            ),
          ),
        );
      }),
    );
  };
  renderTemplates();

  return el(
    'div',
    {},
    head,
    el(
      'div',
      { class: 'glass panel', style: { marginBottom: '14px' } },
      el(
        'div',
        { class: 'panel-head', style: { marginBottom: '12px' } },
        el('div', { class: 'panel-title' }, ico('layers', 13), 'Core profiles'),
        el('span', { class: 'panel-note', text: 'The five profiles shown on the dashboard and live bar.' }),
      ),
      el(
        'div',
        { class: 'btn-row' },
        catalog.presets
          .filter((preset) => preset.group !== 'performance')
          .map((preset) =>
            el(
              'button',
              {
                class: preset.id === 'custom' ? 'btn btn-ghost btn-sm' : 'btn btn-secondary btn-sm',
                onclick: () => applyPreset(preset),
                title: preset.description,
              },
              preset.name,
            ),
          ),
      ),
    ),
    el(
      'div',
      { class: 'glass panel', style: { marginBottom: '14px' } },
      el(
        'div',
        { class: 'panel-head', style: { marginBottom: '12px' } },
        el(
          'div',
          {},
          el('div', { class: 'panel-title' }, ico('sparkles', 13), 'Performance templates'),
          el('div', { class: 'panel-note', style: { marginTop: '4px' } }, `${templates.length} fixed flag sets grouped by focus. Effects are not verified; applying one marks the active profile as Custom.`),
        ),
        badge(`${templates.length} templates`, 'badge-outline'),
      ),
      el('div', { class: 'pill-row', style: { marginBottom: '12px' } }, focusButtons),
      templateGrid,
      targetLine,
    ),
    el(
      'div',
      { class: 'glass panel' },
      el(
        'div',
        { class: 'panel-head' },
        el('div', {}, el('div', { class: 'panel-title' }, ico('flag', 13), 'Keys'), el('div', { class: 'panel-note', style: { marginTop: '4px' } }, countNode)),
        el('div', { class: 'pill-row' }, changedToggle),
      ),
      el(
        'div',
        { class: 'toolbar' },
        el('div', { class: 'search' }, ico('search', 14), searchInput),
        categorySelect,
        statusSelect,
      ),
      el(
        'div',
        { class: 'callout', style: { marginBottom: '4px' } },
        ico('shield', 14),
        el(
          'div',
          {},
          el('strong', { text: 'No flag effect is claimed here. ' }),
          'Status labels describe how well a key name is established: ',
          STATUS_LEGEND.map(([name, text]) => `${name} — ${text}`).join(' '),
        ),
      ),
      el('div', { style: { marginTop: '6px' } }, listNode),
      el(
        'div',
        { class: 'panel-note', style: { marginTop: '14px', paddingTop: '12px', borderTop: '1px solid var(--line-faint)' } },
        status.settings?.modified ? `Configuration last modified ${formatDate(status.settings.modified)}.` : 'No configuration file has been written yet.',
      ),
    ),
  );
}

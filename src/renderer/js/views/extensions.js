import {
  el,
  ico,
  badge,
  statusBadge,
  empty,
  toast,
  confirmDialog,
  scrim,
  relative,
} from '../ui.js';

const filters = { query: '', category: 'all', enabledOnly: false };

function permissionLabel(permissions, id) {
  return permissions.find((permission) => permission.id === id)?.label || id;
}

function openPermissions(ctx, entry, catalog) {
  const granted = new Set(entry.granted);
  const boxes = entry.manifest.permissions.map((permission) =>
    el(
      'button',
      {
        class: 'check-row',
        type: 'button',
        'aria-pressed': String(granted.has(permission)),
        onclick: (event) => {
          const next = event.currentTarget.getAttribute('aria-pressed') !== 'true';
          event.currentTarget.setAttribute('aria-pressed', String(next));
          if (next) granted.add(permission);
          else granted.delete(permission);
        },
      },
      el('span', { class: 'check-box' }, ico('check', 10)),
      el(
        'span',
        {},
        el('span', { style: { display: 'block' }, text: permissionLabel(catalog, permission) }),
        el('span', { style: { display: 'block', fontSize: '10.5px', color: 'var(--text-3)' }, text: permission }),
      ),
    ),
  );

  const save = el('button', { class: 'btn btn-primary', text: 'Save permissions' });
  const modal = el(
    'div',
    { class: 'modal glass', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Extension permissions' },
    el('div', { class: 'modal-head' }, el('h2', { class: 'page-title', style: { fontSize: '18px' }, text: `${entry.manifest.name} permissions` })),
    el(
      'div',
      { class: 'modal-body' },
      el('p', { class: 'panel-note', style: { marginBottom: '12px' }, text: 'An extension can only receive permissions it declares in its manifest. Revoking every write permission also disables it.' }),
      el('div', { style: { display: 'grid', gap: '6px' } }, boxes.length ? boxes : el('p', { class: 'panel-note', text: 'This extension declares no permissions.' })),
    ),
    el(
      'div',
      { class: 'modal-foot' },
      el('button', { class: 'btn btn-secondary', onclick: () => handle.close(), text: 'Cancel' }),
      save,
    ),
  );
  const handle = scrim(modal);

  save.addEventListener('click', async () => {
    try {
      save.disabled = true;
      await ctx.api.extensions.setPermissions(entry.manifest.id, [...granted]);
      handle.close();
      toast('Permissions updated.');
      await ctx.reload();
    } catch (error) {
      toast(error.message, { kind: 'error' });
    } finally {
      save.disabled = false;
    }
  });
}

function starRating(ctx, entry) {
  const stars = [1, 2, 3, 4, 5].map((value) =>
    el(
      'button',
      {
        class: entry.rating >= value ? 'on' : '',
        type: 'button',
        'aria-label': `Rate ${value} of 5 (local only)`,
        title: 'Stored locally',
        onclick: async () => {
          try {
            await ctx.api.extensions.rate(entry.manifest.id, value === entry.rating ? 0 : value);
            await ctx.reload();
          } catch (error) {
            toast(error.message, { kind: 'error' });
          }
        },
      },
      ico('star', 13),
    ),
  );
  return el('div', { class: 'rating', title: 'Local rating — LYNX has no registry' }, stars);
}

function extensionCard(ctx, entry, catalog) {
  const manifest = entry.manifest;
  const granted = new Set(entry.granted);
  const missing = manifest.permissions.filter((permission) => !granted.has(permission));
  const integrityOk = entry.integrityOk;

  const runAction = async (action) => {
    try {
      if (action.type === 'open-external') {
        const ok = await confirmDialog({
          title: 'Open external link?',
          body: action.params.url,
          confirmLabel: 'Open in browser',
        });
        if (!ok) return;
      }
      const result = await ctx.api.extensions.run(manifest.id, action.id);
      const detail =
        result && typeof result === 'object'
          ? result.written
            ? `${result.written} key(s) written`
            : result.opened
              ? `Opened ${result.opened}`
              : 'Done'
          : 'Done';
      toast(`"${action.label}" ran.`, { detail });
      await ctx.reload();
    } catch (error) {
      toast(error.message, { kind: 'error' });
    }
  };

  const enableSwitch = el('button', {
    class: 'switch',
    role: 'switch',
    'aria-checked': String(entry.enabled),
    'aria-label': `Enable ${manifest.name}`,
    disabled: !integrityOk,
    onclick: async (event) => {
      const next = event.currentTarget.getAttribute('aria-checked') !== 'true';
      if (next && missing.length) {
        const ok = await confirmDialog({
          title: `Grant ${missing.length} permission${missing.length === 1 ? '' : 's'}?`,
          body: el(
            'div',
            {},
            el('p', { text: `${manifest.name} declares permissions it has not been granted yet:` }),
            el(
              'ul',
              { style: { margin: '10px 0 0', paddingLeft: '18px' } },
              missing.map((permission) => el('li', { text: permissionLabel(catalog, permission) })),
            ),
          ),
          confirmLabel: 'Grant and enable',
        });
        if (!ok) return;
        try {
          await ctx.api.extensions.setPermissions(manifest.id, [...manifest.permissions]);
          await ctx.api.extensions.setEnabled(manifest.id, true);
          toast(`${manifest.name} enabled.`);
          await ctx.reload();
        } catch (error) {
          toast(error.message, { kind: 'error' });
        }
        return;
      }
      try {
        await ctx.api.extensions.setEnabled(manifest.id, next);
        toast(`${manifest.name} ${next ? 'enabled' : 'disabled'}.`);
        await ctx.reload();
      } catch (error) {
        toast(error.message, { kind: 'error' });
      }
    },
  });

  return el(
    'section',
    { class: 'glass ext-card' },
    el(
      'div',
      { class: 'ext-head' },
      el('div', { class: 'ext-avatar', text: manifest.name.slice(0, 1).toUpperCase() }),
      el(
        'div',
        { style: { flex: 1, minWidth: 0 } },
        el(
          'div',
          { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' } },
          el('span', { class: 'ext-name', text: manifest.name }),
          badge(`v${manifest.version}`, 'badge-dim'),
        ),
        el('div', { class: 'ext-meta', text: `${manifest.publisher} · ${manifest.category}` }),
      ),
      enableSwitch,
    ),
    el(
      'div',
      { class: 'pill-row' },
      integrityOk ? statusBadge('verified') : statusBadge('tampered'),
      entry.bundled ? badge('Bundled sample', 'badge-dim') : null,
      entry.updatedAt ? badge(`Updated ${relative(entry.updatedAt)}`, 'badge-outline') : null,
    ),
    el('p', { class: 'ext-desc', text: manifest.description || 'No description provided.' }),
    el(
      'div',
      { class: 'pill-row' },
      manifest.permissions.map((permission) =>
        badge(granted.has(permission) ? permission : `${permission} · not granted`, granted.has(permission) ? 'badge-outline' : 'badge-dim'),
      ),
    ),
    el(
      'div',
      { style: { display: 'grid', gap: '5px' } },
      manifest.actions.length
        ? manifest.actions.slice(0, 5).map((action) =>
            el(
              'div',
              { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' } },
              el(
                'div',
                { style: { minWidth: 0 } },
                el('div', { style: { fontSize: '12px' }, text: action.label }),
                el('div', { style: { fontSize: '10.5px', color: 'var(--text-3)' }, text: action.type }),
              ),
              el(
                'button',
                {
                  class: 'btn btn-secondary btn-sm',
                  disabled: !entry.enabled || !granted.has(permissionFor(action.type)),
                  title: !entry.enabled
                    ? 'Enable the extension first'
                    : !granted.has(permissionFor(action.type))
                      ? 'Permission not granted'
                      : 'Run this declared action',
                  onclick: () => runAction(action),
                },
                ico('play', 11),
                'Run',
              ),
            ),
          )
        : el('p', { class: 'panel-note', text: 'No actions declared. This extension is metadata only.' }),
    ),
    el(
      'div',
      { class: 'ext-foot' },
      el('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } }, starRating(ctx, entry), el('span', { class: 'panel-note', text: 'local' })),
      el(
        'div',
        { style: { display: 'flex', gap: '4px' } },
        el(
          'button',
          { class: 'btn btn-ghost btn-sm', onclick: () => openPermissions(ctx, entry, catalog) },
          'Permissions',
        ),
        el(
          'button',
          {
            class: 'btn btn-ghost btn-sm',
            onclick: async () => {
              const ok = await confirmDialog({
                title: `Remove "${manifest.name}"?`,
                body: 'The extension is deleted from this machine. No files outside the LYNX data folder are touched.',
                confirmLabel: 'Remove',
                danger: true,
              });
              if (!ok) return;
              try {
                await ctx.api.extensions.remove(manifest.id);
                toast('Extension removed.');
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
  );
}

function permissionFor(actionType) {
  return {
    'set-fflag': 'fflags:write',
    'set-setting': 'settings:write',
    'toggle-shader': 'shaders:toggle',
    'open-external': 'shell:open',
  }[actionType];
}

export async function render(ctx) {
  const data = await ctx.api.extensions.list();
  const catalog = data.permissions;
  const all = data.extensions;
  ctx.state.extensions = all;

  const listNode = el('div', { class: 'card-grid' });
  const countNode = el('span', { class: 'panel-note' });

  const applyFilters = () => {
    const items = all.filter((entry) => {
      const query = filters.query.trim().toLowerCase();
      const haystack = `${entry.manifest.name} ${entry.manifest.publisher} ${entry.manifest.description}`.toLowerCase();
      if (query && !haystack.includes(query)) return false;
      if (filters.category !== 'all' && entry.manifest.category !== filters.category) return false;
      if (filters.enabledOnly && !entry.enabled) return false;
      return true;
    });
    countNode.textContent = `${items.length} of ${all.length} extensions`;
    listNode.replaceChildren(...(items.length ? items.map((entry) => extensionCard(ctx, entry, catalog)) : [empty('No matching extensions', 'Adjust the search or install a manifest.', 'puzzle')]));
  };

  const search = el('input', {
    class: 'input',
    placeholder: 'Search installed extensions',
    value: filters.query,
    oninput: (event) => {
      filters.query = event.currentTarget.value;
      applyFilters();
    },
  });

  const category = el(
    'select',
    {
      class: 'select',
      style: { width: 'auto' },
      onchange: (event) => {
        filters.category = event.currentTarget.value;
        applyFilters();
      },
    },
    el('option', { value: 'all', text: 'All categories' }),
    ['performance', 'interface', 'visuals', 'utility'].map((name) =>
      el('option', { value: name, text: name, selected: filters.category === name }),
    ),
  );

  const enabledBtn = el(
    'button',
    {
      class: 'btn btn-secondary btn-sm',
      'aria-pressed': String(filters.enabledOnly),
      onclick: (event) => {
        filters.enabledOnly = !filters.enabledOnly;
        event.currentTarget.setAttribute('aria-pressed', String(filters.enabledOnly));
        applyFilters();
      },
    },
    ico('check', 12),
    'Enabled only',
  );

  applyFilters();

  const head = el(
    'div',
    { class: 'page-head' },
    el(
      'div',
      {},
      el('div', { class: 'page-eyebrow', text: 'Ecosystem' }),
      el('h1', { class: 'page-title', text: 'Extensions' }),
      el('p', {
        class: 'page-sub',
        text: 'Declarative extensions with declared permissions, integrity checks and a fixed action vocabulary. No remote code runs.',
      }),
    ),
    el(
      'div',
      { class: 'page-actions' },
      el(
        'button',
        {
          class: 'btn btn-primary',
          onclick: async () => {
            try {
              const result = await ctx.api.extensions.install();
              if (!result.canceled) toast('Extension manifest installed.', { detail: 'Disabled until you grant permissions and enable it.' });
              await ctx.reload();
            } catch (error) {
              toast(error.message, { kind: 'error' });
            }
          },
        },
        ico('plus', 14),
        'Install manifest',
      ),
    ),
  );

  return el(
    'div',
    {},
    head,
    el(
      'div',
      { class: 'callout', style: { marginBottom: '14px' } },
      ico('shield', 15),
      el(
        'div',
        {},
        el('strong', { text: 'No marketplace backend is configured. ' }),
        'Extensions are installed from a local JSON manifest you choose. Browsing, ratings and update checks are therefore local only — there are no remote listings or publishers to verify.',
      ),
    ),
    el(
      'div',
      { class: 'glass panel' },
      el(
        'div',
        { class: 'panel-head' },
        el('div', {}, el('div', { class: 'panel-title' }, ico('puzzle', 13), 'Installed'), el('div', { class: 'panel-note', style: { marginTop: '4px' } }, countNode)),
        el('div', { class: 'pill-row' }, enabledBtn),
      ),
      el('div', { class: 'toolbar' }, el('div', { class: 'search' }, ico('search', 14), search), category),
      listNode,
      el(
        'p',
        { class: 'inline-note', style: { marginTop: '14px' } },
        ico('lock', 13),
        'Integrity is a SHA-256 hash of the manifest recorded at install time. If the stored manifest changes, the extension is marked tampered and its actions are blocked.',
      ),
    ),
  );
}

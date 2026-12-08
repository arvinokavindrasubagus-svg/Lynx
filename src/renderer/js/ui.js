import { icon } from './icons.js';

export function ico(name, size = 16) {
  const wrap = document.createElement('span');
  wrap.className = 'ico';
  wrap.style.display = 'inline-flex';
  wrap.innerHTML = icon(name, size);
  return wrap;
}

export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);

  for (const [key, value] of Object.entries(props || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class' || key === 'className') {
      node.className = value;
    } else if (key === 'text') {
      node.textContent = String(value);
    } else if (key === 'html') {
      node.innerHTML = value;
    } else if (key === 'dataset') {
      Object.assign(node.dataset, value);
    } else if (key === 'style' && typeof value === 'object') {
      Object.assign(node.style, value);
    } else if (key.startsWith('on') && typeof value === 'function') {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (value === true) {
      node.setAttribute(key, '');
    } else {
      node.setAttribute(key, String(value));
    }
  }

  for (const child of children.flat(Infinity)) {
    if (child === undefined || child === null || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }

  return node;
}

const toastStack = () => {
  let stack = document.querySelector('.toast-stack');
  if (!stack) {
    stack = el('div', { class: 'toast-stack', role: 'status', 'aria-live': 'polite' });
    document.body.append(stack);
  }
  return stack;
};

export function toast(message, { kind = 'ok', detail = '' } = {}) {
  const node = el(
    'div',
    { class: `toast ${kind === 'error' ? 'error' : ''}` },
    el('span', { class: 'toast-mark' }),
    el('div', {}, el('div', { text: message }), detail ? el('small', { text: detail }) : null),
  );
  toastStack().append(node);
  const remove = () => {
    node.classList.add('leaving');
    setTimeout(() => node.remove(), 200);
  };
  setTimeout(remove, kind === 'error' ? 6200 : 4200);
  node.addEventListener('click', remove);
  return node;
}

export function scrim(content, { onClose } = {}) {
  const node = el('div', { class: 'scrim', role: 'presentation' }, content);
  const close = () => {
    node.remove();
    document.removeEventListener('keydown', onKey);
    onClose?.();
  };
  const onKey = (event) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      close();
    }
  };
  node.addEventListener('mousedown', (event) => {
    if (event.target === node) close();
  });
  document.addEventListener('keydown', onKey);
  document.body.append(node);
  return { node, close };
}

export function confirmDialog({
  title,
  body,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = false,
}) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value, close) => {
      if (settled) return;
      settled = true;
      resolve(value);
      close();
    };

    const modal = el(
      'div',
      { class: 'modal glass', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      el('div', { class: 'modal-head' }, el('h2', { class: 'page-title', style: { fontSize: '18px' }, text: title })),
      el('div', { class: 'modal-body' }, typeof body === 'string' ? el('p', { text: body }) : body),
      el(
        'div',
        { class: 'modal-foot' },
        el(
          'button',
          { class: 'btn btn-secondary', onclick: () => finish(false, handle.close) },
          cancelLabel,
        ),
        el(
          'button',
          { class: `btn ${danger ? 'btn-danger' : 'btn-primary'}`, onclick: () => finish(true, handle.close) },
          confirmLabel,
        ),
      ),
    );

    const handle = scrim(modal, { onClose: () => finish(false, () => {}) });
    modal.querySelector('button:last-child')?.focus();
  });
}

export function formatTime(iso) {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function formatDate(iso) {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString([], { year: 'numeric', month: 'short', day: '2-digit' });
}

export function relative(iso) {
  if (!iso) return 'never';
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return 'never';
  const seconds = Math.round((Date.now() - then) / 1000);
  if (seconds < 45) return 'just now';
  if (seconds < 90) return 'a minute ago';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`;
  return formatDate(iso);
}

export function bytes(size) {
  if (!Number.isFinite(size)) return '—';
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}

export function memoryMB(value) {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'Not reported';
  if (value < 1024) return `${Math.round(value)} MB`;
  return `${(value / 1024).toFixed(1)} GB`;
}

export function debounce(fn, delay = 180) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}

export function badge(text, cls = '') {
  return el('span', { class: `badge ${cls}`.trim(), text });
}

export function statusBadge(status) {
  const map = {
    documented: ['Documented', 'badge-outline'],
    unverified: ['Unverified', 'badge-outline'],
    deprecated: ['Deprecated', 'badge-dim'],
    unsupported: ['Unsupported', 'badge-dim'],
    verified: ['Integrity verified', 'badge-outline'],
    tampered: ['Integrity failed', 'badge-solid'],
  };
  const [label, cls] = map[status] || [status, 'badge-dim'];
  return el('span', { class: `badge ${cls}` }, el('span', { class: 'badge-dot' }), label);
}

export function empty(title, description, iconName = 'info') {
  return el(
    'div',
    { class: 'empty' },
    ico(iconName, 22),
    el('div', { class: 'empty-title', text: title }),
    el('div', { text: description }),
  );
}

export async function withBusy(button, fn) {
  const label = button.textContent;
  const disabled = button.disabled;
  button.disabled = true;
  button.replaceChildren(el('span', { class: 'spinner' }), document.createTextNode(label));
  try {
    return await fn();
  } finally {
    button.disabled = disabled;
    button.textContent = label;
  }
}

export function toggleSwitch(checked, onChange, label) {
  const node = el('button', {
    class: 'switch',
    role: 'switch',
    'aria-checked': String(Boolean(checked)),
    'aria-label': label || 'Toggle',
    onclick: async () => {
      const next = node.getAttribute('aria-checked') !== 'true';
      node.setAttribute('aria-checked', String(next));
      try {
        await onChange(next);
      } catch (error) {
        node.setAttribute('aria-checked', String(!next));
        toast(error.message, { kind: 'error' });
      }
    },
  });
  return node;
}

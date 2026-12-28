// Builds elements. Text always goes in as text, so food names from the internet can't inject anything.
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') Object.entries(v).forEach(([p, x]) => el.style.setProperty(p, x));
    else if (k === 'value' || k === 'checked' || k === 'selected') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(Infinity).filter(x => x != null && x !== false));
  return el;
}
export function svg(tag, attrs = {}, ...kids) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...kids.flat(Infinity).filter(Boolean));
  return el;
}
export const fmt = (n, digits = 0) => new Intl.NumberFormat(undefined, { maximumFractionDigits: digits }).format(n);
export const parse = text => {
  const t = String(text).trim().replace(',', '.');
  return /^\d*\.?\d+$|^\d+\.$/.test(t) ? Number(t) : NaN;
};
export const uid = () => crypto.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2);

let toastTimer;
export function toast(text, action) {
  const el = document.getElementById('toast');
  // Open sheets sit above the page, so the message has to live inside the top one.
  const host = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body;
  host.append(el);
  el.replaceChildren(h('span', {}, text), action ? h('button', { type: 'button', onclick: () => { el.classList.remove('on'); action.run(); } }, action.label) : '');
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), action ? 6000 : 2800);
}

// A panel that slides up from the bottom. Resolves the page underneath untouched when closed.
export function sheet(title, build, { full = false, onclose } = {}) {
  const dlg = h('dialog', { class: full ? 'sheet full' : 'sheet', 'aria-label': title });
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    const t = document.getElementById('toast');
    if (dlg.contains(t)) document.body.append(t);
    onclose?.();
    dlg.remove();
  };
  const close = () => { if (dlg.open) dlg.close(); finish(); };
  const body = h('div', { class: 'sheet-body' });
  dlg.append(h('header', { class: 'sheet-head' }, h('h2', {}, title), h('button', { type: 'button', class: 'quiet', onclick: close }, 'Close')), body);
  dlg.addEventListener('click', e => { if (e.target === dlg) close(); });
  dlg.addEventListener('close', finish); // Escape and system gestures
  document.body.append(dlg);
  const api = { close, body, dlg, isOpen: () => dlg.open, setTitle: t => { dlg.querySelector('h2').textContent = t; dlg.setAttribute('aria-label', t); } };
  build(body, api);
  dlg.showModal();
  return api;
}

export function field(label, props = {}, suffix) {
  const input = h('input', { type: 'text', autocomplete: 'off', ...props });
  const error = h('span', { class: 'error' });
  const el = h('label', { class: 'field' }, h('span', {}, label), h('span', { class: 'box' }, input, suffix ? h('span', { class: 'suffix' }, suffix) : null), error);
  return { el, input, fail(msg) { error.textContent = msg ?? ''; input.setAttribute('aria-invalid', msg ? 'true' : 'false'); if (msg) input.focus(); return false; } };
}
export const numberField = (label, value, suffix, props = {}) =>
  field(label, { inputmode: 'decimal', value: value ?? '', ...props }, suffix);

export function choice(label, options, value, onchange) {
  const name = uid();
  return h('fieldset', { class: 'choice' }, h('legend', {}, label), h('div', {}, options.map(([v, text]) =>
    h('label', {}, h('input', { type: 'radio', name, value: v, checked: v === value, onchange: () => onchange(v) }), h('span', {}, text)))));
}
export const select = (label, options, value, onchange) => h('label', { class: 'field' }, h('span', {}, label),
  h('span', { class: 'box' }, h('select', { onchange: e => onchange?.(e.target.value) }, options.map(([v, text]) => h('option', { value: v, selected: String(v) === String(value) }, text)))));

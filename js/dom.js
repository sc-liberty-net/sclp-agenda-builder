// Tiny DOM helpers: h() builds elements; field helpers keep the views short.
export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = Boolean(v);
    else if (k === 'k') el.dataset.k = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid === null || kid === undefined || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

// While `quiet` is true, app.update saves without redrawing (see app.js).
// While `drawing` is true the page is being rebuilt: a box losing focus then is not
// the person leaving it, so blur handlers should ignore it.
export const live = { quiet: false, drawing: false };
export function quietly(fn) {
  live.quiet = true;
  try { fn(); } finally { live.quiet = false; }
}

let uid = 0;
const nextId = () => `f${++uid}`;

// A labelled input. `k` is a stable key so focus survives re-render.
export function field(label, value, onInput, opts = {}) {
  const id = nextId();
  const input = h(opts.multiline ? 'textarea' : 'input', {
    id, k: opts.k, type: opts.multiline ? null : (opts.type || 'text'),
    value: value ?? '', placeholder: opts.placeholder, autocomplete: opts.autocomplete || 'off',
    inputmode: opts.inputmode, min: opts.min, rows: opts.rows,
    // Text boxes save quietly as you type and redraw when you leave them. A date picker
    // closes on one click, so it redraws at once. A time picker stays open across the
    // hour, minute and AM/PM picks, and a redraw would destroy it mid-pick, so time
    // saves quietly and redraws only when you leave the box.
    oninput: e => (e.target.type === 'date' ? onInput(e.target.value) : quietly(() => onInput(e.target.value))),
    onchange: e => { if (!/^(date|time)$/.test(e.target.type)) onInput(e.target.value); },
    onblur: e => { if (e.target.type === 'time' && !live.drawing) onInput(e.target.value); },
  });
  return h('div', { class: 'field' + (opts.wide ? ' wide' : '') }, h('label', { for: id, text: label }), input,
    opts.hint ? h('small', { class: 'hint', text: opts.hint }) : null);
}

export function checkbox(label, checked, onChange, opts = {}) {
  const id = nextId();
  return h('label', { class: 'check', for: id },
    h('input', { id, type: 'checkbox', k: opts.k, checked, onchange: e => onChange(e.target.checked) }),
    h('span', {}, label));
}

// Pick one person (or none) from a list of attendees.
export function personSelect(label, value, people, onChange, opts = {}) {
  const id = nextId();
  return h('div', { class: 'field' },
    h('label', { for: id, text: label }),
    h('select', { id, k: opts.k, onchange: e => onChange(e.target.value || null) },
      h('option', { value: '', text: opts.none || '— Choose —' }),
      people.map(p => h('option', { value: p.id, text: p.name || '(No Name Yet)', selected: p.id === value }))));
}

export function badge(kind, text) {
  return h('span', { class: `badge ${kind}`, text });
}

// Save text as a file on the device.
export function download(filename, text, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = h('a', { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const nowHHMM = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

export const button =(text, onClick, cls = '', attrs = {}) => h('button', { type: 'button', class: `btn ${cls}`, onclick: onClick, ...attrs }, text);
export const linkButton = (text, href, cls = '') => h('a', { class: `btn ${cls}`, href, target: '_blank', rel: 'noopener' }, text);

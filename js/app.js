// Boot: load the saved meeting, draw the active tab, save after every change.
import { load, save, exportJson, newState, KEY } from './store.js';
import { h, live, download } from './dom.js';
import { prettyDate } from './agenda.js';
import * as plan from './views/plan.js';
import * as notice from './views/notice.js';
import * as meeting from './views/live.js';
import * as minutes from './views/minutes.js';

const VIEWS = { plan, notice, live: meeting, minutes };
const TABS = [['plan', 'Agenda'], ['notice', 'Notice'], ['live', 'Meeting'], ['minutes', 'Minutes']];

let state = load(localStorage);

export const getState = () => state;
export const replaceState = next => { state = next; save(localStorage, state); render(); };

// Typing saves at once but does not redraw (live.quiet), so phone keyboards are never
// interrupted mid-word. A redraw asked for while a finger is down waits for the tap to end.
// Redraws also wait for the current event to finish: leaving a text box saves it, and a
// redraw in the middle of focus moving would drop the cursor from the box tapped next.
let pointerDown = false, dirty = false, scheduled = false;
function requestRender() {
  if (pointerDown) { dirty = true; return; }
  if (scheduled) return;
  scheduled = true;
  setTimeout(() => { scheduled = false; dirty = false; render(); }, 0);
}
function flush() { pointerDown = false; if (dirty) requestRender(); }
document.addEventListener('pointerdown', () => { pointerDown = true; }, true);
document.addEventListener('click', () => setTimeout(flush, 0));
document.addEventListener('pointerup', () => setTimeout(flush, 120));
document.addEventListener('pointercancel', () => setTimeout(flush, 0));

export function update(fn) {
  fn(state);
  save(localStorage, state);
  if (!live.quiet) requestRender();
}

// Save and redraw at once, for a key press whose next keystroke must land in the new
// page (Enter in a bullet point), where waiting even a few milliseconds loses letters.
export function updateNow(fn) {
  fn(state);
  save(localStorage, state);
  render();
}

export function go(tab) {
  update(s => { s.tab = tab; });
  window.scrollTo(0, 0);
}

const afterQueue = [];
// Run once the next redraw has happened (e.g. focus a box that redraw creates).
export const afterRender = fn => { afterQueue.push(fn); requestRender(); };
function runAfter() { while (afterQueue.length) afterQueue.shift()(); }

const api = { update, updateNow, go, getState, replaceState, afterRender };

// Another tab changed the saved meeting: take its version so two copies never collide.
window.addEventListener('storage', e => {
  if (e.key !== KEY && e.key !== null) return;
  state = load(localStorage);
  requestRender();
});

function renderHeader() {
  const m = state.meeting;
  document.getElementById('event').replaceChildren(
    m.title || 'Meeting Agenda',
    m.county ? h('b', {}, `${m.county} County${m.date ? ' · ' + prettyDate(m.date, false) : ''}`) : '');
  document.getElementById('tabs').replaceChildren(...TABS.map(([key, label]) => h('button', {
    type: 'button', class: state.tab === key ? 'on' : '', 'aria-current': state.tab === key ? 'page' : null,
    onclick: () => go(key),
  }, label)));
}

function errorPanel(root, err) {
  root.replaceChildren(h('div', { class: 'page narrow' }, h('section', { class: 'panel' },
    h('h1', { text: 'Something Went Wrong Drawing This Screen' }),
    h('p', {}, 'Your meeting is still saved on this device. Download a backup first, then try another tab.'),
    h('p', { class: 'hint', text: String(err?.message || err) }),
    h('div', { class: 'row' },
      h('button', { type: 'button', class: 'btn primary', onclick: () => download(`sclp-agenda-backup-${Date.now()}.json`, exportJson(state)) }, 'Download Backup File'),
      h('button', { type: 'button', class: 'btn', onclick: () => go('plan') }, 'Go To Agenda'),
      h('button', { type: 'button', class: 'btn', onclick: () => {
        if (confirm('Clear everything on this device? Download a backup first.')) replaceState(newState());
      } }, 'Start Over')))));
}

const FOCUSABLE = 'button, a[href], summary, label[tabindex], input, select, textarea';
const labelOf = el => el.getAttribute('aria-label') || el.textContent.trim();
const sameControl = (el, m) => el.tagName === m.tag && labelOf(el) === m.label;
function controlMark(el) {
  const m = { tag: el.tagName, label: labelOf(el) };
  m.n = [...document.getElementById('view').querySelectorAll(FOCUSABLE)].filter(x => sameControl(x, m)).indexOf(el);
  return m.n >= 0 ? m : null;
}

export function render() {
  const active = document.activeElement;
  const k = active?.dataset?.k;
  const caret = k && 'selectionStart' in active ? [active.selectionStart, active.selectionEnd] : null;
  // A control without data-k (a ✕, a button) is found again by what it says and which
  // one of those it was, so Tab after an edit carries on from there, not from the top.
  const mark = !k && active && active !== document.body && document.getElementById('view')?.contains(active) ? controlMark(active) : null;
  const root = document.getElementById('view');
  try {
    renderHeader();
    live.drawing = true;
    try { root.replaceChildren(); } finally { live.drawing = false; }
    (VIEWS[state.tab] || plan).render(root, state, api);
  } catch (err) {
    console.error(err);
    errorPanel(root, err);
    return;
  }
  if (afterQueue.length) { runAfter(); return; }
  if (mark) {
    const el = [...root.querySelectorAll(FOCUSABLE)].filter(x => sameControl(x, mark))[mark.n];
    el?.focus({ preventScroll: true });
  }
  if (k) {
    const el = document.querySelector(`[data-k="${CSS.escape(k)}"]`);
    if (el) {
      el.focus({ preventScroll: true });
      if (caret && el.setSelectionRange && /^(text|search|tel|email|textarea|url|)$/.test(el.type || '')) {
        try { el.setSelectionRange(caret[0], caret[1]); } catch { /* not a text field */ }
      }
    }
  }
}

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(() => {
    const note = document.getElementById('offline');
    if (note) note.textContent = 'Ready to work offline ✓';
  }).catch(() => {});
}

render();

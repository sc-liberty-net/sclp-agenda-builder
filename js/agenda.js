// The agenda's arithmetic and text: item times, the clock schedule, the 24-hour notice,
// quorum, carrying an agenda forward, and the minutes draft. No DOM in here.
import { emptyLive } from './store.js';
import { point, item, newId } from './templates.js';

const UNTAGGED_MINUTES = 5;

// Bullet points with words in them; a blank one adds no time and never prints.
export const filled = it => (it.points || []).filter(p => (p.text || '').trim());
export const titleOf = it => (it?.title || '').trim() || '(Untitled)';

// No item runs longer than ten hours: a mistyped 2000 can't wreck the whole plan.
export const MAX_MINUTES = 600;

// An item's time is kept in minutes; the box can show it in minutes or in hours.
export const showIn = (mins, unit) => mins == null || mins === '' ? '' :
  unit === 'h' ? String(Math.round(mins / 60 * 100) / 100) : String(mins);
export const readIn = (value, unit) => String(value).trim() === '' ? null :
  Math.min(MAX_MINUTES, Math.max(0, Math.round(Number(value) * (unit === 'h' ? 60 : 1))));

export function itemMinutes(it, tags) {
  if (Number.isFinite(it.mins) && it.mins >= 0) return Math.min(MAX_MINUTES, Math.round(it.mins));
  const t = tags.find(x => x.id === it.tag);
  if (!t) return UNTAGGED_MINUTES;
  return Math.min(MAX_MINUTES, Math.round(Number(t.base || 0) + Number(t.perPoint || 0) * filled(it).length));
}

// Where a new item with this tag belongs: a committee report goes after the last
// report; anything else after the last item with its tag, or before the next meeting.
export function insertAt(items, tags, tagId) {
  const isReport = id => Boolean(tags.find(t => t.id === id)?.report);
  const lastWhere = pred => items.reduce((at, it, i) => (pred(it) ? i : at), -1);
  if (isReport(tagId)) {
    const at = lastWhere(it => isReport(it.tag));
    if (at >= 0) return at + 1;
  }
  const same = lastWhere(it => it.tag === tagId && tagId);
  if (same >= 0) return same + 1;
  const close = items.findIndex(it => it.role === 'next' || it.role === 'close');
  return close < 0 ? items.length : close;
}

// A copy of the list with the item at `from` moved to `to`; a move off either end does nothing.
export function moveItem(items, from, to) {
  const out = items.slice();
  if (from < 0 || from >= out.length || to < 0 || to >= out.length) return out;
  out.splice(to, 0, ...out.splice(from, 1));
  return out;
}

// Which item the live meeting is on. It is found by the item's id, so adding or moving
// items on the Agenda tab mid-meeting doesn't move the meeting; the stored position is
// the fallback for meetings saved before ids were kept, or if the item was removed.
export function liveIndex(s) {
  const L = s.live, byId = L.currentId ? s.items.findIndex(it => it.id === L.currentId) : -1;
  return byId >= 0 ? byId : Math.max(0, Math.min(L.current || 0, s.items.length - 1));
}

export function setLive(st, i) {
  st.live.current = i;
  st.live.currentId = st.items[i]?.id || '';
}

const toMins = hhmm => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };

export function addMinutes(hhmm, mins) {
  const [h, m] = hhmm.split(':').map(Number);
  const t = ((h * 60 + m + Math.round(mins)) % 1440 + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

export function clock12(hhmm) {
  if (!hhmm) return '';
  const [h, m] = hhmm.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

export function schedule(items, tags, start) {
  let at = start || '', total = 0;
  const rows = items.map(it => {
    const mins = itemMinutes(it, tags);
    const row = { id: it.id, start: at, mins };
    if (at) at = addMinutes(at, mins);
    total += mins;
    return row;
  });
  // Flag a plan whose end wraps past midnight, so the screen can warn about it.
  return { rows, end: at, total, pastMidnight: Boolean(start) && toMins(start) + total >= 1440 };
}

const parseDate = d => { const [y, m, day] = d.split('-').map(Number); return new Date(y, m - 1, day); };

export function prettyDate(d, withDay = true) {
  if (!d) return '';
  return parseDate(d).toLocaleDateString('en-US', withDay
    ? { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }
    : { month: 'long', day: 'numeric', year: 'numeric' });
}

export const when = (date, time) => [prettyDate(date), clock12(time)].filter(Boolean).join(' · ');

// Rule 3 §4(g): every committee member gets 24 hours' written notice; email counts (Rule 2 §4).
export function noticeStatus(meeting, now = new Date()) {
  if (!meeting.date || !meeting.time) return { state: 'unset' };
  const at = parseDate(meeting.date);
  const [h, m] = meeting.time.split(':').map(Number);
  at.setHours(h, m, 0, 0);
  const sendBy = new Date(at.getTime() - 24 * 3600 * 1000);
  const hoursLeft = (sendBy - now) / 3600000;
  const state = now < sendBy ? 'ok' : now < at ? 'late' : 'past';
  return { state, sendBy, meetingAt: at, hoursLeft };
}

// Rule 10(b): one-third of the voting members. Rule 10(c): after two properly noticed
// meetings without a quorum, the members present.
export function quorumNeeded(members, reduced) {
  if (reduced) return 1;
  if (!members || members < 1) return null;
  return Math.ceil(members / 3);
}

export const people = text => (text || '').split(/[,\n]/).map(s => s.trim()).filter(Boolean);

export function orgName(m) {
  return m.county ? `Libertarian Party of ${m.county} County` : 'South Carolina Libertarian Party';
}

export function nextLine(m) {
  const n = m.next || {};
  if (!n.date) return '';
  return [when(n.date, n.time), n.place].filter(Boolean).join(' — ');
}

export function agendaText(state) {
  const m = state.meeting;
  const sch = schedule(state.items, state.tags, m.time);
  const out = [orgName(m), m.title || 'Meeting Agenda', when(m.date, m.time)];
  if (m.place) out.push(m.place);
  if (m.link) out.push(`Join online: ${m.link}`);
  out.push('');
  const pad = sch.rows.some(r => r.start) ? 10 : 0;
  state.items.forEach((it, i) => {
    const r = sch.rows[i];
    const time = r.start ? clock12(r.start).padStart(8) + '  ' : '';
    out.push(`${time}${i + 1}. ${it.title || '(Untitled)'} (${r.mins} min)`);
    const ind = ' '.repeat(pad + 4);
    for (const p of filled(it)) out.push(`${ind}• ${p.text}`);
    if (it.role === 'next' && nextLine(m)) out.push(`${ind}• ${nextLine(m)}`);
  });
  out.push('');
  if (sch.end) out.push(`Planned end: ${clock12(sch.end)} (${sch.total} min)`);
  return out.join('\n');
}

// Build the next meeting's agenda from this one. The meeting passed in is not changed.
export function rollover(state) {
  const s = structuredClone(state);
  const groupOf = it => s.tags.find(t => t.id === it.tag)?.group || 'other';
  const carried = [];
  for (const it of s.items) {
    const g = groupOf(it);
    it.points = filled(it);
    if (g === 'new') { carried.push(...it.points.filter(p => !p.done)); it.points = []; }
    else if (g === 'old') it.points = it.points.filter(p => !p.done);
    else if (g === 'announce') it.points = [];
    it.points = it.points.map(p => ({ ...p, done: false }));
  }
  if (carried.length) {
    let old = s.items.find(it => groupOf(it) === 'old');
    if (!old) {
      old = item('Old Business', 'old');
      const at = s.items.findIndex(it => groupOf(it) === 'new');
      s.items.splice(at < 0 ? s.items.length : at, 0, old);
    }
    old.points.push(...carried.map(p => ({ ...p, id: newId('p'), done: false })));
  }
  const mins = s.items.find(it => it.role === 'minutes');
  // With no date to name, an older "Minutes Of …" point would name the wrong meeting.
  if (mins) mins.points = [point(state.meeting.date ? `Minutes Of ${prettyDate(state.meeting.date, false)}` : 'Minutes Of The Last Meeting')];

  const n = s.meeting.next || {};
  s.meeting.date = n.date || '';
  s.meeting.time = n.time || s.meeting.time;
  s.meeting.place = n.place || s.meeting.place;
  s.meeting.next = { date: '', time: '', place: '' };
  s.live = emptyLive();
  s.minutesOverride = null;
  s.tab = 'plan';
  return s;
}

const RESULTS = { passed: 'Passed', failed: 'Failed', tabled: 'Tabled', withdrawn: 'Withdrawn' };

export function motionLine(mo) {
  const text = (mo.text || '').trim().replace(/[.\s]+$/, '');
  return `Motion by ${mo.by || '—'}, seconded by ${mo.second || '—'}: ${text || '(no wording recorded)'}. ${RESULTS[mo.result] || 'Result not recorded'}.`;
}

export function minutesText(state) {
  const m = state.meeting, L = state.live;
  const out = ['MINUTES — DRAFT', orgName(m), m.title || 'Meeting'];
  if (m.date) out.push(prettyDate(m.date));
  if (m.place) out.push(m.place);
  out.push('');
  out.push(L.startedAt
    ? `The meeting was called to order at ${clock12(L.startedAt)} by ${m.chair || 'the chair'}.`
    : 'The meeting has not been called to order yet.');
  const present = people(L.present);
  if (present.length) out.push(`Present (${present.length}): ${present.join(', ')}`);
  const need = quorumNeeded(Number(L.members), L.reduced);
  if (L.reduced) out.push(`Quorum: those present (${present.length}), under Rule 10(c)`);
  else if (need) out.push(`Quorum (${need} of ${L.members}): ${present.length >= need ? 'present' : 'NOT present'}`);
  out.push('');
  for (const it of state.items) {
    const at = L.stamps[it.id];
    const title = titleOf(it);
    out.push(at ? `${clock12(at)} — ${title}` : `${title}${L.startedAt ? ' (not reached)' : ''}`);
    for (const p of filled(it)) out.push(`   • ${p.text}${p.done ? ' (done)' : ''}`);
    if (it.role === 'next' && nextLine(m)) out.push(`   • Next meeting: ${nextLine(m)}`);
    const note = (L.notes[it.id] || '').trim();
    if (note) out.push(...note.split('\n').map(l => `   ${l}`));
    for (const mo of L.motions[it.id] || []) out.push(`   ${motionLine(mo)}`);
    out.push('');
  }
  if (L.endedAt) out.push(`The meeting was adjourned at ${clock12(L.endedAt)}.`);
  out.push('', `Respectfully submitted, ${m.secretary || '________________'}, Secretary`);
  return out.join('\n');
}

// Meeting tab: run the meeting on the night. Each item is stamped with the clock time
// it starts; notes, finished points and motions go straight into the minutes.
import { h, field, checkbox, quietly, button, nowHHMM } from '../dom.js';
import { schedule, clock12, itemMinutes, quorumNeeded, people, motionLine, filled, liveIndex, setLive, titleOf } from '../agenda.js';

const minsSince = hhmm => {
  const [h_, m] = hhmm.split(':').map(Number);
  const now = new Date();
  return ((now.getHours() * 60 + now.getMinutes()) - (h_ * 60 + m) + 1440) % 1440;
};

// Keep the running clock fresh without redrawing (a redraw would interrupt typing).
function tick() {
  for (const el of document.querySelectorAll('[data-since]')) {
    const used = minsSince(el.dataset.since), of = Number(el.dataset.of);
    el.textContent = `${used} of ${of} min`;
    el.classList.toggle('over', used > of);
  }
}
setInterval(tick, 15000);

export function render(root, s, app) {
  const L = s.live;
  if (!s.items.length) {
    root.append(h('div', { class: 'page narrow' }, h('section', { class: 'panel' },
      h('h1', { text: 'No Agenda Yet' }), h('p', {}, 'Build the agenda first.'),
      button('Go To Agenda', () => app.go('plan'), 'primary'))));
    return;
  }
  const wrap = h('div', { class: 'wrap' }, rail(s, app), h('main', { class: 'step' },
    L.startedAt ? current(s, app) : opening(s, app)));
  root.append(wrap);
  setTimeout(tick, 0);
}

function rail(s, { update }) {
  const L = s.live, sch = schedule(s.items, s.tags, s.meeting.time);
  const open = h('aside', { class: 'rail' });
  const bar = h('button', { type: 'button', class: 'railbar', 'aria-expanded': 'false', onclick: e => e.currentTarget.setAttribute('aria-expanded', String(open.classList.toggle('open'))) },
    h('span', { text: L.startedAt ? `${liveIndex(s) + 1}. ${titleOf(s.items[liveIndex(s)])}` : 'Agenda' }), h('span', { text: 'All Items ▼' }));
  open.append(bar, h('ol', {}, s.items.map((it, i) => {
    const cls = L.startedAt && i === liveIndex(s) ? 'now' : L.stamps[it.id] ? 'done' : '';
    return h('li', { class: cls }, h('button', { type: 'button',
      onclick: () => update(st => { if (!st.live.startedAt) return; jump(st, i); }) },
      h('span', { class: 'n', text: i + 1 }),
      h('span', { text: titleOf(it) }),
      h('small', { text: L.stamps[it.id] ? clock12(L.stamps[it.id]) : sch.rows[i].start ? clock12(sch.rows[i].start) : '' })));
  })));
  return open;
}

function jump(st, i) {
  setLive(st, i);
  const id = st.items[i].id;
  if (!st.live.stamps[id]) st.live.stamps[id] = nowHHMM();
  // Reaching Adjournment adjourns the meeting, even if items were placed after it.
  if (st.items[i].role === 'close' && !st.live.endedAt) st.live.endedAt = st.live.stamps[id];
}

function attendance(s, update) {
  const L = s.live;
  const need = quorumNeeded(Number(L.members), L.reduced);
  const here = people(L.present).length;
  return h('div', { class: 'card' },
    h('h3', { text: 'Attendance & Quorum' }),
    h('div', { class: 'grid' },
      field('Voting Members On The Committee', L.members || '', v => update(x => { x.live.members = Math.max(0, Number(v) || 0); }),
        { k: 'members', type: 'number', min: 0, inputmode: 'numeric', hint: 'Officers, State Committeeman, and any elected or appointed members (Rule 3 §4(a)).' }),
      field('Who\'s Here', L.present, v => update(x => { x.live.present = v; }),
        { k: 'present', multiline: true, rows: 3, wide: true, placeholder: 'Names, separated by commas or new lines' })),
    h('div', { 'data-titlecase': 'off' }, checkbox('Two properly noticed meetings in a row had no quorum, so those present are a quorum (Rule 10(c))', L.reduced,
      v => update(x => { x.live.reduced = v; }), { k: 'reduced' })),
    h('p', { class: 'result' }, need
      ? (L.reduced ? `Under Rule 10(c), those present are a quorum. ${here} here${here ? ': quorum present ✓' : ': enter who\'s here'}.`
        : `Quorum is ${need} (one-third of ${L.members}). ${here} here: ${here >= need ? 'quorum present ✓' : 'no quorum yet: no votes can be taken'}.`)
      : 'Enter the number of voting members to check quorum: one-third of them (Rule 10(b)).'));
}

function opening(s, { update }) {
  return [
    h('div', { class: 'kicker', text: 'Before You Start' }),
    h('h1', { text: 'Take Attendance, Then Call To Order' }),
    attendance(s, update),
    h('div', { class: 'actions' }, h('span'),
      button('Call To Order Now', () => update(st => {
        const t = nowHHMM();
        st.live.startedAt = t; setLive(st, 0); st.live.stamps[st.items[0].id] = t;
        window.scrollTo(0, 0);
      }), 'primary')),
  ];
}

function current(s, { update, go }) {
  const L = s.live, i = liveIndex(s), it = s.items[i];
  const last = i === s.items.length - 1;
  const edit = fn => update(st => fn(st.items[i], st));
  const motions = L.motions[it.id] || [];
  const setMotion = (mi, k, v, quiet) => {
    const fn = () => update(st => { st.live.motions[it.id][mi][k] = v; });
    quiet ? quietly(fn) : fn();
  };

  return [
    h('div', { class: 'kicker' }, `Item ${i + 1} Of ${s.items.length}`,
      L.endedAt ? ` · Adjourned ${clock12(L.endedAt)}` : ''),
    h('h1', { text: titleOf(it) }),
    // The times are stamped by a tap, so they can be corrected or cleared here: a wrong tap
    // on the item list mustn't leave a false time in the minutes.
    h('div', { class: 'clockline' },
      field('Started At', L.stamps[it.id] || '', v => update(st => { if (v) st.live.stamps[it.id] = v; else delete st.live.stamps[it.id]; }),
        { k: `st-${it.id}`, type: 'time' }),
      L.endedAt ? field('Adjourned At', L.endedAt, v => update(st => { st.live.endedAt = v; }), { k: 'ended', type: 'time' }) : null,
      L.stamps[it.id] ? h('span', { class: 'used', 'data-since': L.stamps[it.id], 'data-of': itemMinutes(it, s.tags) }) : null),
    filled(it).length ? h('div', { class: 'card', 'data-titlecase': 'off' },
      h('h3', { text: 'Points' }),
      filled(it).map(p => checkbox(p.text, p.done, v => edit(x => { const q = x.points.find(y => y.id === p.id); if (q) q.done = v; }), { k: `d-${p.id}` })),
      it.tag === 'new' || it.tag === 'old'
        ? h('p', { class: 'hint', text: 'Tick what\'s finished. Anything left unticked carries to the next agenda as Old Business.' }) : null) : null,
    it.role === 'open' ? attendance(s, update) : null,
    field('Notes For The Minutes', L.notes[it.id] || '', v => update(st => { st.live.notes[it.id] = v; }),
      { k: `n-${it.id}`, multiline: true, rows: 4, wide: true, placeholder: 'What was said or decided' }),
    h('div', { class: 'card' },
      h('h3', { text: 'Motions' }),
      motions.map((mo, mi) => h('div', { class: 'motion' },
        h('div', { class: 'grid' },
          field('Motion', mo.text, v => setMotion(mi, 'text', v), { k: `mt-${it.id}-${mi}`, wide: true, placeholder: 'To …' }),
          field('Moved By', mo.by, v => setMotion(mi, 'by', v), { k: `mb-${it.id}-${mi}` }),
          field('Seconded By', mo.second, v => setMotion(mi, 'second', v), { k: `ms-${it.id}-${mi}` })),
        h('div', { class: 'seg', role: 'group', 'aria-label': 'Result' }, [['passed', 'Passed'], ['failed', 'Failed'], ['tabled', 'Tabled'], ['withdrawn', 'Withdrawn']].map(([v, l]) =>
          h('button', { type: 'button', class: mo.result === v ? 'on' : '', 'aria-pressed': String(mo.result === v), onclick: () => setMotion(mi, 'result', mo.result === v ? '' : v) }, l))),
        h('div', { class: 'row' },
          h('small', { class: 'hint', text: motionLine(mo) }),
          button('Remove Motion', () => update(st => { st.live.motions[it.id].splice(mi, 1); }), 'small ghost')))),
      button('+ Add Motion', () => update(st => { (st.live.motions[it.id] ||= []).push({ text: '', by: '', second: '', result: '' }); }), 'small')),
    h('div', { class: 'actions' },
      button('◀ Previous', () => update(st => setLive(st, Math.max(0, i - 1))), 'ghost', { disabled: i === 0 }),
      last
        ? button(L.endedAt ? 'Go To Minutes ▶' : 'Adjourn Now', () => {
          if (!L.endedAt) update(st => { st.live.endedAt = nowHHMM(); });
          go('minutes');
        }, 'primary')
        : button('Next Item ▶', () => { update(st => jump(st, i + 1)); window.scrollTo(0, 0); }, 'primary')),
  ];
}

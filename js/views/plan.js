// Agenda tab: the meeting's details, the timed items, the next meeting, tags, and files.
import { h, field, quietly, button, download, live } from '../dom.js';
import { COUNTIES } from '../data/counties.js';
import { TEMPLATES, fromTemplate, item, point, newId } from '../templates.js';
import { schedule, itemMinutes, clock12, rollover, prettyDate, insertAt, moveItem } from '../agenda.js';
import { exportJson, importJson, newState } from '../store.js';

// Drag an item by its handle. The card moves in the page as you drag and the numbers
// follow; the agenda is saved and redrawn once, when you let go. A mouse grabs at once.
// A finger must rest on the handle a moment first, so a stray touch never grabs a card.
function startDrag(e, from, commit) {
  if (e.button > 0) return;
  const grip = e.currentTarget, li = grip.closest('.item'), list = li.parentElement;
  const startY = e.clientY, home = li.nextElementSibling;
  let started = false, timer = null, lastY = startY;
  const renumber = () => [...list.children].forEach((x, n) => { const el = x.querySelector('.num'); if (el) el.textContent = `${n + 1}.`; });
  // The browser's own scroll anchoring would chase the moving card, so it is off while dragging.
  const begin = () => { started = true; li.classList.add('dragging'); document.documentElement.style.overflowAnchor = 'none'; navigator.vibrate?.(15); };
  const mine = ev => ev.pointerId === e.pointerId;
  const move = ev => {
    if (!mine(ev)) return;
    if (!started) { if (Math.abs(ev.clientY - startY) > 8) stop(); return; }
    ev.preventDefault();
    // Near the top or bottom edge, scroll the page the way the card is heading.
    if (ev.clientY < 70 && ev.clientY < lastY) window.scrollBy(0, -14);
    else if (ev.clientY > window.innerHeight - 70 && ev.clientY > lastY) window.scrollBy(0, 14);
    lastY = ev.clientY;
    const before = [...list.children].find(x => x !== li && ev.clientY < x.getBoundingClientRect().top + x.offsetHeight / 2);
    if (before) { if (li.nextElementSibling !== before) list.insertBefore(li, before); }
    else if (list.lastElementChild !== li) list.append(li);
    renumber();
  };
  const stop = () => {
    clearTimeout(timer);
    document.removeEventListener('pointermove', move);
    document.removeEventListener('pointerup', done);
    document.removeEventListener('pointercancel', cancel);
  };
  const done = ev => {
    if (!mine(ev)) return;
    stop();
    if (!started) return;
    li.classList.remove('dragging'); document.documentElement.style.overflowAnchor = '';
    const to = [...list.children].indexOf(li);
    if (to !== from) commit(to);
  };
  const cancel = ev => {
    if (!mine(ev)) return;
    stop();
    if (!started) return;
    li.classList.remove('dragging'); document.documentElement.style.overflowAnchor = '';
    list.insertBefore(li, home);
    renumber();
  };
  document.addEventListener('pointermove', move);
  document.addEventListener('pointerup', done);
  document.addEventListener('pointercancel', cancel);
  if (e.pointerType === 'mouse') { e.preventDefault(); begin(); } else timer = setTimeout(begin, 250);
}

const GROUPS = [['other', 'Stays As Is'], ['new', 'New Business'], ['old', 'Old Business'], ['announce', 'Cleared Each Meeting']];

export function render(root, s, app) {
  const { update } = app;
  const page = h('div', { class: 'page' });
  root.append(page);

  if (!s.items.length) { page.append(chooser(s, app)); return; }

  page.append(details(s, update), agenda(s, app), nextMeeting(s, update), tagsPanel(s, update), files(s, app));
}

function chooser(s, { update }) {
  return h('section', { class: 'panel' },
    h('div', { class: 'kicker', text: 'New Agenda' }),
    h('h1', { text: 'Start From A Standard Layout' }),
    h('p', { class: 'lead' }, 'Pick one. Every item gets a time from its tag, and you can change, add, move or remove anything after.'),
    h('div', { class: 'choices' }, Object.entries(TEMPLATES).map(([key, t]) =>
      h('button', { type: 'button', class: 'choice', 'data-titlecase': 'off', onclick: () => update(st => fromTemplate(st, key)) },
        h('b', { text: t.label }), h('span', { text: t.note }),
        h('small', { text: t.items().map(i => i.title).join(' · ') })))));
}

function details(s, update) {
  const m = s.meeting;
  const set = k => v => update(st => { st.meeting[k] = v; });
  const county = h('div', { class: 'field' },
    h('label', { for: 'county', text: 'County' }),
    h('select', { id: 'county', k: 'county', onchange: e => set('county')(e.target.value) },
      h('option', { value: '', text: '— Choose —' }),
      COUNTIES.map(c => h('option', { value: c.name, text: c.name, selected: c.name === m.county }))));
  return h('section', { class: 'panel' },
    h('h2', { text: 'The Meeting' }),
    h('div', { class: 'grid' },
      county,
      field('Meeting Name', m.title, set('title'), { k: 'title', placeholder: 'County Committee Meeting' }),
      field('Date', m.date, set('date'), { k: 'date', type: 'date' }),
      field('Start Time', m.time, set('time'), { k: 'time', type: 'time' }),
      field('Place', m.place, set('place'), { k: 'place', placeholder: 'Venue name & address', wide: true }),
      field('Online Link (Optional)', m.link, set('link'), { k: 'link', type: 'url', placeholder: 'https://meet.google.com/…', wide: true }),
      field('Chair', m.chair, set('chair'), { k: 'chair', placeholder: 'Who runs the meeting' }),
      field('Secretary', m.secretary, set('secretary'), { k: 'secretary', placeholder: 'Who takes the minutes' })));
}

function agenda(s, app) {
  const { update } = app;
  const sch = schedule(s.items, s.tags, s.meeting.time);
  const tagOptions = sel => [h('option', { value: '', text: 'No Tag (5 Min)' }),
    ...s.tags.map(t => h('option', { value: t.id, text: t.name, selected: t.id === sel }))];
  const edit = (id, fn) => update(st => { const it = st.items.find(x => x.id === id); if (it) fn(it, st); });
  const moveTo = (from, to) => update(st => { st.items = moveItem(st.items, from, to); });

  const cards = s.items.map((it, i) => {
    const r = sch.rows[i];
    const auto = itemMinutes({ ...it, mins: null }, s.tags);
    return h('li', { class: 'item' },
      // Left: the handle, then number, clock time and minutes. Right: everything else.
      h('button', { type: 'button', class: 'grip', k: `h-${it.id}`, title: 'Drag to move',
        'aria-label': `Move ${it.title || `item ${i + 1}`}: drag, or press the up and down arrow keys`,
        onpointerdown: e => startDrag(e, i, to => moveTo(i, to)),
        onkeydown: e => {
          const d = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
          if (d) { e.preventDefault(); moveTo(i, i + d); }
        } }, '⠿'),
      h('div', { class: 'when' },
        h('div', { class: 'when-top' },
          h('span', { class: 'num', text: `${i + 1}.` }),
          h('span', { class: 'clock', text: r.start ? clock12(r.start) : '' })),
        h('label', { class: 'mins' },
          h('input', { type: 'number', min: 0, inputmode: 'numeric', k: `m-${it.id}`, value: Number.isFinite(it.mins) ? it.mins : '', placeholder: String(auto),
            'aria-label': `Item ${i + 1} minutes (blank = ${auto} from tag)`,
            onchange: e => edit(it.id, x => { x.mins = e.target.value === '' ? null : Math.max(0, Number(e.target.value)); }) }),
          h('span', { text: 'Min' }))),
      h('div', { class: 'item-body' }, h('div', { class: 'item-head' },
        h('input', { type: 'text', class: 'title-in', k: `t-${it.id}`, value: it.title, 'aria-label': `Item ${i + 1} title`,
          oninput: e => quietly(() => edit(it.id, x => { x.title = e.target.value; })),
          onchange: e => edit(it.id, x => { x.title = e.target.value; }) }),
        h('select', { class: 'tag-in', k: `g-${it.id}`, 'aria-label': `Item ${i + 1} tag`, onchange: e => edit(it.id, x => { x.tag = e.target.value; }) }, tagOptions(it.tag)),
        button('✕', () => { if (!it.points.length || confirm(`Remove "${it.title}" and its points?`)) update(st => { st.items = st.items.filter(x => x.id !== it.id); }); },
          'small ghost remove', { 'aria-label': `Remove ${it.title}` })),
      Number.isFinite(it.mins) ? h('small', { class: 'hint override', 'data-titlecase': 'off' }, `Set by hand. The tag would give ${auto} min. `,
        h('button', { type: 'button', class: 'linkish', onclick: () => edit(it.id, x => { x.mins = null; }) }, 'Use The Tag Time')) : null,
      h('ul', { class: 'points' }, it.points.map((p, pi) => h('li', {},
        h('span', { class: 'dot', 'aria-hidden': 'true', text: '•' }),
        h('input', { type: 'text', k: `p-${p.id}`, value: p.text, 'aria-label': `Point ${pi + 1} under ${it.title}`,
          // Points are found by id, never by position, so a redraw can't send text to the wrong one.
          // Saves as you type; redraws only when you leave the point (no 'change' handler:
          // Enter fires one too, and a second redraw then would steal the cursor).
          oninput: e => quietly(() => setPoint(edit, it.id, p.id, e.target.value)),
          onkeydown: e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); addPoint(app, it.id, p.id, e.target.value); } },
          // A point left blank is tidied away when you move on from it.
          onblur: e => {
            if (live.drawing) return;
            const blank = !e.target.value.trim();
            edit(it.id, x => { if (blank) x.points = x.points.filter(q => q.id !== p.id); });
          } }),
        button('✕', () => edit(it.id, x => { x.points = x.points.filter(q => q.id !== p.id); }), 'small ghost', { 'aria-label': `Remove point ${pi + 1}` })))),
      it.role === 'next' ? h('small', { class: 'hint', 'data-titlecase': 'off' }, 'The next meeting\'s date fills in here from Next Meeting below.') : null,
      h('div', { class: 'row' }, button('+ Add Point', () => addPoint(app, it.id), 'small ghost'))));
  });

  const addTag = h('select', { 'aria-label': 'Tag for the new item', k: 'newtag' }, tagOptions('new'));
  return h('section', { class: 'panel' },
    h('div', { class: 'allot' },
      h('span', { class: 'big', text: `${sch.total}` }),
      h('div', {}, h('b', { text: 'Minutes In All' }), h('div', { class: 'muted' },
        sch.end ? `${clock12(s.meeting.time)} to about ${clock12(sch.end)}` : 'Set a start time to see each item\'s clock time.'))),
    h('h2', { text: 'Agenda' }),
    h('ol', { class: 'items' }, cards),
    h('div', { class: 'row add-item' },
      addTag,
      button('+ Add Item', () => {
        const tag = addTag.value;
        const name = s.tags.find(t => t.id === tag)?.name || 'New Item';
        const created = item(name, tag);
        update(st => { st.items.splice(insertAt(st.items, st.tags, tag), 0, created); });
        app.afterRender(() => document.querySelector(`[data-k="t-${created.id}"]`)?.select());
      })),
    h('p', { class: 'hint', text: 'A committee item goes in after the other reports; anything else after items with the same tag, or before Call Of Next Meeting. Drag ⠿ to move an item, or select ⠿ and use the arrow keys. Press Enter in a point to start the next one.' }));
}

function setPoint(edit, itemId, pointId, text) {
  edit(itemId, x => { const q = x.points.find(y => y.id === pointId); if (q) q.text = text; });
}

// Add a blank point and put the cursor in it: after the point Enter was pressed in
// (saving that point's text in the same redraw), or at the end.
function addPoint({ updateNow }, itemId, afterId, typed) {
  const p = point('');
  updateNow(st => {
    const it = st.items.find(x => x.id === itemId);
    if (!it) return;
    const at = it.points.findIndex(q => q.id === afterId);
    if (at >= 0 && typed !== undefined) it.points[at].text = typed;
    it.points.splice(at >= 0 ? at + 1 : it.points.length, 0, p);
  });
  document.querySelector(`[data-k="p-${p.id}"]`)?.focus();
}

function nextMeeting(s, update) {
  const n = s.meeting.next;
  const set = k => v => update(st => { st.meeting.next[k] = v; });
  return h('section', { class: 'panel' },
    h('h2', { text: 'Next Meeting' }),
    h('p', { class: 'muted' }, 'The chair can call the next regular meeting by announcing it at the end of this one (Rule 3 §4(g)). Fill it in here and it appears under Call Of Next Meeting.'),
    h('div', { class: 'grid' },
      field('Date', n.date, set('date'), { k: 'n-date', type: 'date' }),
      field('Time', n.time, set('time'), { k: 'n-time', type: 'time' }),
      field('Place (If Different)', n.place, set('place'), { k: 'n-place', wide: true })));
}

function tagsPanel(s, update) {
  const set = (id, k, v) => update(st => { const t = st.tags.find(x => x.id === id); if (t) t[k] = v; });
  return h('details', { class: 'panel tags' },
    h('summary', {}, h('h2', { text: 'Tags & Times' })),
    h('p', { class: 'muted' }, 'An item\'s time = the tag\'s base minutes + minutes for each bullet point. Change the numbers to suit your county; every item using the tag updates.'),
    h('table', { class: 'people tagtable' },
      h('thead', {}, h('tr', {}, ['Tag', 'Base Min', 'Per Point', 'At Next Meeting', ''].map(t => h('th', { text: t })))),
      h('tbody', {}, s.tags.map(t => h('tr', {},
        h('td', {}, h('input', { type: 'text', value: t.name, k: `tn-${t.id}`, 'aria-label': 'Tag name', onchange: e => set(t.id, 'name', e.target.value) })),
        h('td', { 'data-label': 'Base Min' }, h('input', { type: 'number', min: 0, value: t.base, k: `tb-${t.id}`, 'aria-label': `${t.name} base minutes`, onchange: e => set(t.id, 'base', Math.max(0, Number(e.target.value) || 0)) })),
        h('td', { 'data-label': 'Per Point' }, h('input', { type: 'number', min: 0, value: t.perPoint, k: `tp-${t.id}`, 'aria-label': `${t.name} minutes per point`, onchange: e => set(t.id, 'perPoint', Math.max(0, Number(e.target.value) || 0)) })),
        h('td', { 'data-label': 'At Next Meeting' }, h('select', { k: `tg-${t.id}`, 'aria-label': `${t.name}: what happens at the next meeting`, onchange: e => set(t.id, 'group', e.target.value) },
          GROUPS.map(([v, l]) => h('option', { value: v, text: l, selected: v === t.group })))),
        h('td', {}, s.items.some(i => i.tag === t.id) ? null :
          button('✕', () => update(st => { st.tags = st.tags.filter(x => x.id !== t.id); }), 'small ghost', { 'aria-label': `Remove tag ${t.name}` })))))),
    h('div', { class: 'row' }, button('+ Add Tag', () => update(st => { st.tags.push({ id: newId('t'), name: 'New Committee', base: 3, perPoint: 2, group: 'other', report: true }); }), 'small')),
    h('p', { class: 'hint', text: 'A tag in use can\'t be removed; change those items\' tags first.' }));
}

function files(s, { update, replaceState }) {
  const fname = (s.meeting.county ? s.meeting.county.toLowerCase() + '-' : '') + (s.meeting.date || 'agenda');
  const picker = h('input', { type: 'file', accept: '.json,application/json', class: 'visually-hidden', id: 'open-file',
    onchange: async e => {
      const f = e.target.files[0];
      if (!f) return;
      try { replaceState(importJson(await f.text())); } catch (err) { alert(err.message); }
    } });
  return h('section', { class: 'panel' },
    h('h2', { text: 'Save, Reuse & Start Again' }),
    h('p', { class: 'muted' }, 'Your agenda saves on this device as you type. Download the file to keep a copy, share it with another officer, or open it on another device.'),
    h('div', { class: 'row' },
      button('Download Agenda File', () => download(`sclp-agenda-${fname}.json`, exportJson(s))),
      h('label', { class: 'btn', for: 'open-file', tabindex: 0, onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') picker.click(); } }, 'Open An Agenda File'),
      picker),
    h('h3', { text: 'Next Meeting\'s Agenda' }),
    h('p', { class: 'muted' }, 'Copies this agenda for the next meeting: unfinished New Business moves to Old Business, finished business and announcements drop off, and Approval Of Minutes names this meeting. Download this meeting\'s minutes first.'),
    h('div', { class: 'row' },
      button('Make Next Meeting\'s Agenda ▶', () => {
        if (!s.meeting.next.date && !confirm('No next meeting date is set. Make the next agenda anyway?')) return;
        if (confirm(`Replace ${prettyDate(s.meeting.date, false) || 'this meeting'}'s agenda, notes and minutes with the next meeting's agenda? Download the file and minutes first if you need them.`)) replaceState(rollover(s));
      }),
      button('Change Layout', () => { if (confirm('Replace every item with a fresh standard layout? Meeting details stay.')) update(st => { st.items = []; }); }, 'ghost'),
      button('Start Over', () => { if (confirm('Clear everything on this device? Download the file first if you need it.')) replaceState(newState()); }, 'ghost')));
}

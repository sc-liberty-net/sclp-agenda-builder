// Agenda tab: the meeting's details, the timed items, the next meeting, tags, and files.
import { h, field, quietly, button, download, live } from '../dom.js';
import { COUNTIES } from '../data/counties.js';
import { TEMPLATES, fromTemplate, item, point, newId } from '../templates.js';
import { schedule, itemMinutes, clock12, rollover, prettyDate, insertAt, moveItem, filled, MAX_MINUTES, showIn, readIn } from '../agenda.js';
import { exportJson, importJson, newState } from '../store.js';
import { startDrag, snapshot, slideFrom } from '../reorder.js';
import { agendaBlocks, fileName } from '../docmodel.js';
import { savePdf, saveDocx } from '../downloads.js';

const GROUPS = [['other', 'Stays As Is'], ['new', 'New Business'], ['old', 'Old Business'], ['announce', 'Cleared Each Meeting']];

export function render(root, s, app) {
  const { update } = app;
  const page = h('div', { class: 'page' });
  root.append(page);

  if (!s.items.length) { page.append(chooser(s, app)); return; }

  page.append(details(s, update), agenda(s, app), nextMeeting(s, update), tagsPanel(s, update), files(s, app));
}

function chooser(s, { update, replaceState }) {
  return h('section', { class: 'panel' },
    h('div', { class: 'kicker', text: 'New Agenda' }),
    h('h1', { text: 'Start From A Standard Layout' }),
    h('p', { class: 'lead' }, 'Pick one. Every item gets a time from its tag, and you can change, add, move or remove anything after.'),
    h('div', { class: 'choices' }, Object.entries(TEMPLATES).map(([key, t]) =>
      h('button', { type: 'button', class: 'choice', 'data-titlecase': 'off', onclick: () => update(st => fromTemplate(st, key)) },
        h('b', { text: t.label }), h('span', { text: t.note }),
        h('small', { text: t.items().map(i => i.title).join(' · ') })))),
    h('p', { class: 'muted' }, 'Or open an agenda file (JSON) another officer sent you, or one you saved before.'),
    h('div', { class: 'row' }, openFile(replaceState)));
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
  const movePoint = (id, from, to) => edit(id, x => { x.points = moveItem(x.points, from, to); });
  const flip = id =>edit(id, x => { if (x.unit === 'h') delete x.unit; else x.unit = 'h'; });

  const cards = s.items.map((it, i) => {
    const r = sch.rows[i];
    const auto = itemMinutes({ ...it, mins: null }, s.tags);
    const unit = it.unit === 'h' ? 'h' : 'min', hrs = unit === 'h';
    return h('li', { class: 'item' },
      // Left: the handle, then number, clock time and minutes. Right: everything else.
      h('button', { type: 'button', class: 'grip', k: `h-${it.id}`, title: 'Drag to move',
        'aria-label': `Move ${it.title || `item ${i + 1}`}: drag, or press the up and down arrow keys`,
        onpointerdown: e => startDrag(e, i, to => moveTo(i, to)),
        onkeydown: e => {
          const d = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
          if (!d) return;
          e.preventDefault();
          if (i + d < 0 || i + d >= s.items.length) return;
          // Slide the cards to their new places, and keep the handle selected for the next press.
          const before = snapshot(e.target.closest('.items'));
          const k = e.target.dataset.k;
          moveTo(i, i + d);
          app.afterRender(() => {
            slideFrom(before, document.querySelector('.items'));
            const g = document.querySelector(`[data-k="${k}"]`);
            g?.focus({ preventScroll: true });
            g?.scrollIntoView({ block: 'nearest' });
            const say = document.getElementById('say');
            if (say) say.textContent = `${it.title || 'Item'} moved to number ${i + d + 1} of ${s.items.length}.`;
          });
        } }, '⠿'),
      h('div', { class: 'when-top' },
        h('span', { class: 'num', text: `${i + 1}.` }),
        h('span', { class: 'clock', text: r.start ? clock12(r.start) : '' })),
      // The time box sits under the handle; its unit flips between minutes and hours.
      h('div', { class: 'mins' },
        h('input', { type: 'number', min: 0, step: hrs ? 0.25 : 1, inputmode: hrs ? 'decimal' : 'numeric', k: `m-${it.id}`,
          value: showIn(Number.isFinite(it.mins) ? it.mins : null, unit), placeholder: showIn(auto, unit),
          'aria-label': `Item ${i + 1} ${hrs ? 'hours' : 'minutes'} (blank = ${auto} min from tag)`,
          onchange: e => edit(it.id, x => { x.mins = readIn(e.target.value, unit); }) }),
        h('button', { type: 'button', class: 'unit', k: `u-${it.id}`, title: 'Switch between minutes and hours',
          'aria-label': `Item ${i + 1} time in ${hrs ? 'hours' : 'minutes'}: press to switch`,
          onclick: () => flip(it.id),
          onkeydown: e => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); flip(it.id); } } },
          h('span', { text: hrs ? 'Hours' : 'Min' }), h('span', { class: 'arrows', 'aria-hidden': 'true', text: '▲▼' }))),
      Number.isFinite(it.mins) ? h('small', { class: 'hint override', 'data-titlecase': 'off' }, `Set by hand. The tag would give ${auto} min. `,
        h('button', { type: 'button', class: 'linkish tap', onclick: () => edit(it.id, x => { x.mins = null; }) }, 'Use The Tag Time')) : null,
      h('div', { class: 'item-body' }, h('div', { class: 'item-head' },
        h('input', { type: 'text', class: 'title-in', k: `t-${it.id}`, value: it.title, 'aria-label': `Item ${i + 1} title`,
          oninput: e => quietly(() => edit(it.id, x => { x.title = e.target.value; })),
          onchange: e => edit(it.id, x => { x.title = e.target.value; }) }),
        h('select', { class: 'tag-in', k: `g-${it.id}`, 'aria-label': `Item ${i + 1} tag`, onchange: e => edit(it.id, x => { x.tag = e.target.value; }) }, tagOptions(it.tag)),
        button('✕', () => { if ((!(it.title || '').trim() && !filled(it).length) || confirm(filled(it).length ? `Remove "${it.title || `item ${i + 1}`}" and its points?` : `Remove "${it.title}"?`)) update(st => { st.items = st.items.filter(x => x.id !== it.id); }); },
          'small ghost remove', { 'aria-label': `Remove ${(it.title || '').trim() || `item ${i + 1}`}` })),
      h('ul', { class: 'points' }, it.points.map((p, pi) => h('li', {},
        // A point moves only within its own item, by its handle or the arrow keys.
        h('button', { type: 'button', class: 'grip', k: `pg-${p.id}`, title: 'Drag to move',
          'aria-label': `Move point ${pi + 1} under ${it.title || `item ${i + 1}`}: drag, or press the up and down arrow keys`,
          onpointerdown: e => startDrag(e, pi, to => movePoint(it.id, pi, to)),
          onkeydown: e => {
            const d = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
            if (!d) return;
            e.preventDefault();
            if (pi + d < 0 || pi + d >= it.points.length) return;
            const before = snapshot(e.target.closest('.points'));
            const k = e.target.dataset.k;
            movePoint(it.id, pi, pi + d);
            app.afterRender(() => {
              const g = document.querySelector(`[data-k="${k}"]`);
              slideFrom(before, g?.closest('.points'));
              g?.focus({ preventScroll: true });
              g?.scrollIntoView({ block: 'nearest' });
              const say = document.getElementById('say');
              if (say) say.textContent = `Point moved to number ${pi + d + 1} of ${it.points.length}.`;
            });
          } }, '⠿'),
        h('span', { class: 'dot', 'aria-hidden': 'true', text: '•' }),
        h('input', { type: 'text', k: `p-${p.id}`, value: p.text, 'aria-label': `Point ${pi + 1} under ${it.title}`,
          // Points are found by id, never by position, so a redraw can't send text to the wrong one.
          // Saves as you type; redraws only when you leave the point (no 'change' handler:
          // Enter fires one too, and a second redraw then would steal the cursor).
          oninput: e => quietly(() => setPoint(edit, it.id, p.id, e.target.value)),
          onkeydown: e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); addPoint(app, it.id, p.id, e.target.value); } },
          // Leaving a point redraws, so the item's time catches up. A blank point stays
          // until you remove it with ✕; it adds no time and never prints.
          onblur: () => { if (!live.drawing) edit(it.id, () => {}); } }),
        button('⌫', () => {
          edit(it.id, x => { const q = x.points.find(y => y.id === p.id); if (q) q.text = ''; });
          app.afterRender(() => document.querySelector(`[data-k="p-${p.id}"]`)?.focus());
        }, 'small ghost clear', { 'aria-label': `Clear point ${pi + 1}`, title: 'Clear' }),
        button('✕', () => edit(it.id, x => { x.points = x.points.filter(q => q.id !== p.id); }), 'small ghost', { 'aria-label': `Remove point ${pi + 1}` })))),
      it.role === 'next' ? h('small', { class: 'hint', 'data-titlecase': 'off' }, 'The next meeting\'s date fills in here from Next Meeting below.') : null,
      h('div', { class: 'row add-point' }, button('+ Add Point', () => addPoint(app, it.id), 'small ghost'))));
  });

  const addTag = h('select', { 'aria-label': 'Tag for the new item', k: 'newtag' }, tagOptions('new'));
  return h('section', { class: 'panel' },
    h('div', { class: 'allot' },
      h('span', { class: 'big', text: `${sch.total}` }),
      h('div', {}, h('b', { text: 'Minutes In All' }), h('div', { class: 'muted' },
        sch.end ? `${clock12(s.meeting.time)} to about ${clock12(sch.end)}` : 'Set a start time to see each item\'s clock time.'),
        sch.pastMidnight ? h('div', { class: 'warn-text', role: 'status', text: 'This plan runs past midnight. Check the minutes on each item.' }) : null)),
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
    h('p', { class: 'hint', text: 'A committee item goes in after the other reports; anything else after items with the same tag, or before Call Of Next Meeting. Drag ⠿ to move an item, or a point within its item, or select ⠿ and use the arrow keys. Press Enter in a point to start the next one.' }));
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

// Tags & Times stays open across the redraw after each edit, until it's closed.
let tagsOpen = false;

function tagsPanel(s, update) {
  const set = (id, k, v) => update(st => { const t = st.tags.find(x => x.id === id); if (t) t[k] = v; });
  return h('details', { class: 'panel tags', open: tagsOpen, ontoggle: e => { tagsOpen = e.target.open; } },
    h('summary', {}, h('h2', { text: 'Tags & Times' })),
    h('p', { class: 'muted' }, 'An item\'s time = the tag\'s base minutes + minutes for each bullet point. Change the numbers to suit your county; every item using the tag updates.'),
    h('table', { class: 'people tagtable' },
      h('thead', {}, h('tr', {}, ['Tag', 'Base Min', 'Per Point', 'At Next Meeting', ''].map(t => h('th', { text: t })))),
      h('tbody', {}, s.tags.map(t => h('tr', {},
        h('td', {}, h('input', { type: 'text', value: t.name, k: `tn-${t.id}`, 'aria-label': 'Tag name', onchange: e => set(t.id, 'name', e.target.value) })),
        h('td', { 'data-label': 'Base Min' }, h('input', { type: 'number', min: 0, value: t.base, k: `tb-${t.id}`, 'aria-label': `${t.name} base minutes`, onchange: e => set(t.id, 'base', Math.min(MAX_MINUTES, Math.max(0, Math.round(Number(e.target.value) || 0)))) })),
        h('td', { 'data-label': 'Per Point' }, h('input', { type: 'number', min: 0, value: t.perPoint, k: `tp-${t.id}`, 'aria-label': `${t.name} minutes per point`, onchange: e => set(t.id, 'perPoint', Math.min(MAX_MINUTES, Math.max(0, Math.round(Number(e.target.value) || 0)))) })),
        h('td', { 'data-label': 'At Next Meeting' }, h('select', { k: `tg-${t.id}`, 'aria-label': `${t.name}: what happens at the next meeting`, onchange: e => set(t.id, 'group', e.target.value) },
          GROUPS.map(([v, l]) => h('option', { value: v, text: l, selected: v === t.group })))),
        h('td', {}, s.items.some(i => i.tag === t.id) ? null :
          button('✕', () => update(st => { st.tags = st.tags.filter(x => x.id !== t.id); }), 'small ghost', { 'aria-label': `Remove tag ${t.name}` })))))),
    h('div', { class: 'row' }, button('+ Add Tag', () => update(st => { st.tags.push({ id: newId('t'), name: 'New Committee', base: 3, perPoint: 2, group: 'other', report: true }); }), 'small')),
    h('p', { class: 'hint', text: 'A tag in use can\'t be removed; change those items\' tags first.' }));
}

// A real button (so screen readers call it one) that opens a hidden file picker.
function openFile(replaceState) {
  const picker = h('input', { type: 'file', accept: '.json,application/json', class: 'visually-hidden', tabindex: -1, 'aria-hidden': 'true',
    onchange: async e => {
      const f = e.target.files[0];
      if (!f) return;
      try { replaceState(importJson(await f.text())); } catch (err) { alert(err.message); }
    } });
  return [button('Open An Agenda File (JSON)', () => picker.click()), picker];
}

function files(s, { update, replaceState }) {
  const fname = (s.meeting.county ? s.meeting.county.toLowerCase() + '-' : '') + (s.meeting.date || 'agenda');
  return h('section', { class: 'panel' },
    h('h2', { text: 'Save, Reuse & Start Again' }),
    h('p', { class: 'muted' }, 'Your agenda saves on this device as you type. To share it with members, download it as a PDF, or as a Word file to edit in Google Docs or Word.'),
    h('div', { class: 'row' },
      button('Download Agenda (PDF)', e => savePdf(agendaBlocks(s), fileName('agenda', s.meeting, 'pdf'), e.currentTarget)),
      button('Download Agenda (Word)', () => saveDocx(agendaBlocks(s), fileName('agenda', s.meeting, 'docx')))),
    h('p', { class: 'muted' }, 'The agenda file (JSON) opens only here, in the Agenda Builder. Save it to keep a copy, to hand the agenda to another officer, or to open it on another device.'),
    h('div', { class: 'row' },
      button('Save Agenda File (JSON)', () => download(`sclp-agenda-${fname}.json`, exportJson(s))),
      openFile(replaceState)),
    h('h3', { text: 'Next Meeting\'s Agenda' }),
    h('p', { class: 'muted' }, 'Copies this agenda for the next meeting: unfinished New Business moves to Old Business, finished business and announcements drop off, and Approval Of Minutes names this meeting. Download this meeting\'s minutes first.'),
    h('div', { class: 'row' },
      button('Make Next Meeting\'s Agenda ▶', () => {
        if (!s.meeting.next.date && !confirm('No next meeting date is set. Make the next agenda anyway?')) return;
        if (confirm(`Replace ${prettyDate(s.meeting.date, false) || 'this meeting'}'s agenda, notes and minutes with the next meeting's agenda? Save the agenda file and download the minutes first if you need them.`)) replaceState(rollover(s));
      }),
      button('Change Layout', () => { if (confirm('Replace every item with a fresh standard layout? Meeting details stay.')) update(st => { st.items = []; }); }, 'ghost'),
      button('Start Over', () => { if (confirm('Clear everything on this device? Save the agenda file (JSON) first if you need it.')) replaceState(newState()); }, 'ghost')));
}

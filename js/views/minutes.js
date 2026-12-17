// Minutes tab: the draft written from the meeting, editable, saved off the device twice.
import { h, button, download, quietly } from '../dom.js';
import { minutesText } from '../agenda.js';
import { copyText } from './notice.js';
import { minutesBlocks, fileName } from '../docmodel.js';
import { savePdf, saveDocx } from '../downloads.js';

export function render(root, s, { update, go }) {
  const generated = minutesText(s);
  const text = s.minutesOverride ?? generated;
  const edited = s.minutesOverride !== null && s.minutesOverride !== generated;
  const fname = `minutes-${s.meeting.county ? s.meeting.county.toLowerCase() + '-' : ''}${s.meeting.date || 'meeting'}.txt`;
  // What's in the box right now: a click can land before the redraw that saves the last edit.
  const current = () => document.getElementById('minutes')?.value ?? text;
  const mailtoFor = body => `mailto:?subject=${encodeURIComponent('Minutes: ' + (s.meeting.title || 'Meeting') + (s.meeting.date ? ' ' + s.meeting.date : ''))}&body=${encodeURIComponent(body)}`;
  // The printed copy follows the box as you type, so Print never misses the last edit.
  const printCopy = h('div', { class: 'print-only', text });

  root.append(h('div', { class: 'page narrow' },
    h('section', { class: 'panel minutes-panel' },
      h('div', { class: 'kicker', text: s.live.endedAt ? 'Draft From Tonight' : 'Draft So Far' }),
      h('h1', { text: 'Minutes' }),
      h('p', { class: 'say' }, h('span', { text: 'DON\'T LOSE THEM' }),
        'Download the minutes before you leave, and email a copy to the chair. Rule 3 §4(f) asks for the record in duplicate: one copy for the Chair, one for the Secretary.'),
      h('div', { class: 'row' },
        button('Download Minutes (PDF)', e => savePdf(minutesBlocks(current()), fileName('minutes', s.meeting, 'pdf'), e.currentTarget), 'primary'),
        button('Download Minutes (Word)', () => saveDocx(minutesBlocks(current()), fileName('minutes', s.meeting, 'docx'))),
        button('Download Minutes (Text)', () => download(fname, current(), 'text/plain')),
        h('a', { class: 'btn', target: '_blank', rel: 'noopener',
          href: mailtoFor(text), onclick: e => { e.currentTarget.href = mailtoFor(current()); } }, 'Email A Copy ↗'),
        button('Copy', e => copyText(current(), e.currentTarget)),
        button('Print', () => window.print())),
      h('label', { for: 'minutes', class: 'visually-hidden', text: 'Minutes Text' }),
      h('textarea', { id: 'minutes', k: 'minutes', value: text, spellcheck: 'true',
        oninput: e => { printCopy.textContent = e.target.value; quietly(() => update(st => { st.minutesOverride = e.target.value; })); },
        onchange: e => update(st => { st.minutesOverride = e.target.value; }) }),
      printCopy,
      edited ? h('div', { class: 'row' },
        h('small', { class: 'hint', text: 'You\'ve edited this draft, so changes made on the Meeting tab no longer flow in.' }),
        button('Rebuild From The Meeting', () => { if (confirm('Throw away your edits and rebuild the minutes from the meeting record?')) update(st => { st.minutesOverride = null; }); }, 'small ghost')) : null),
    h('div', { class: 'actions' },
      button('◀ Back To Meeting', () => go('live'), 'ghost'),
      button('Next Meeting\'s Agenda ▶', () => go('plan'), 'ghost'))));
}

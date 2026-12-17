// Notice tab: the 24-hour deadline, the email to the committee, and the printable agenda.
import { h, field, button, badge } from '../dom.js';
import { agendaText, noticeStatus, when, orgName, schedule, clock12, people, filled } from '../agenda.js';
import { agendaBlocks, fileName } from '../docmodel.js';
import { savePdf, saveDocx } from '../downloads.js';

const fmt = d => d.toLocaleString('en-US', { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export function noticeBody(s) {
  return `${orgName(s.meeting)} — ${s.meeting.title || 'Meeting'}\n\n`
    + 'This is the written notice of our meeting, sent at least 24 hours ahead as SCLP Rule 3 §4(g) requires. The agenda is below; reply with any item you want added.\n\n'
    + agendaText(s);
}

export async function copyText(text, btn) {
  const was = btn.textContent;
  try { await navigator.clipboard.writeText(text); btn.textContent = 'Copied ✓'; }
  catch { btn.textContent = 'Select The Text Below To Copy'; }
  setTimeout(() => { btn.textContent = was; }, 2000);
}

const MAX_LINK = 1800;
const PASTE_NOTE = '[The agenda is copied: paste it here, replacing this line.]';

export function render(root, s, { update, go }) {
  const m = s.meeting, st = noticeStatus(m);
  const subject = `${m.county ? m.county + ' County: ' : ''}${m.title || 'Meeting'} — ${when(m.date, m.time)}`;
  const to = people(m.recipients).join(',');
  // Some mail apps cut off a link longer than about 2,000 characters. A longer agenda is
  // put on the clipboard instead, and the email asks to paste it in.
  const mailtoFor = list => {
    const link = body => `mailto:?bcc=${encodeURIComponent(list)}&subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    const full = link(noticeBody(s));
    return full.length <= MAX_LINK ? { href: full, long: false } : { href: link(PASTE_NOTE), long: true };
  };
  const mailto = mailtoFor(to).href;
  const tooLong = h('p', { class: 'warn-text', role: 'status', hidden: true });
  // Addresses typed and then clicked straight away aren't saved into the page yet,
  // so the link is rebuilt from the box at the moment of the click.
  const freshMailto = e => {
    const box = document.querySelector('[data-k="recipients"]');
    const { href, long } = mailtoFor(box ? people(box.value).join(',') : to);
    e.currentTarget.href = href;
    if (long) {
      navigator.clipboard?.writeText(noticeBody(s)).catch(() => {});
      tooLong.hidden = false;
      tooLong.textContent = 'This agenda is too long to fit in an email link, so it has been copied. Paste it into the email where it says to.';
    }
  };

  const status = {
    unset: [badge('warn', 'No Date Yet'), 'Set the date and start time on the Agenda tab to see the notice deadline.'],
    ok: [badge('ok', 'On Time'), `Send the notice by ${st.sendBy ? fmt(st.sendBy) : ''}: 24 hours before the meeting, to every committee member.`],
    late: [badge('warn', 'Under 24 Hours'), 'It is less than 24 hours before the meeting. Rule 3 §4(g) says no meeting is held without 24 hours\' written notice to each member: move the meeting, or treat it as an informal gathering and take no votes.'],
    past: [badge('plain', 'Meeting Time Has Passed'), 'Use the Minutes tab, or make the next meeting\'s agenda from the Agenda tab.'],
  }[st.state];

  root.append(h('div', { class: 'page narrow' },
    h('section', { class: 'panel' },
      h('div', { class: 'kicker', text: 'Written Notice' }),
      h('h1', { text: 'Send The Agenda With The Notice' }),
      h('div', { class: `notice-status ${st.state}` }, status[0], h('span', { text: status[1] })),
      field('Committee Members\' E-Mail Addresses', m.recipients, v => update(x => { x.meeting.recipients = v; }),
        { k: 'recipients', multiline: true, rows: 3, wide: true, placeholder: 'chair@example.com, secretary@example.com, …',
          hint: 'Separate with commas or new lines. They go in Bcc so members don\'t see each other\'s addresses. Email counts as written notice (Rule 2 §4).' }),
      h('div', { class: 'row' },
        h('a', { class: 'btn primary', href: mailto, target: '_blank', rel: 'noopener', onclick: freshMailto }, 'Email The Notice ↗'),
        button('Copy Agenda Text', e => copyText(noticeBody(s), e.currentTarget)),
        button('Print Agenda', () => window.print())),
      tooLong,
      h('div', { class: 'row' },
        button('Download Agenda (PDF)', e => savePdf(agendaBlocks(s), fileName('agenda', m, 'pdf'), e.currentTarget)),
        button('Download Agenda (Word)', () => saveDocx(agendaBlocks(s), fileName('agenda', m, 'docx')))),
      h('p', { class: 'hint', text: 'Email opens in your mail app with the agenda already in it. The PDF is for sharing as it is; the Word file opens in Google Docs or Word for editing. Bring printed copies too: Approval Of Agenda is the first vote.' })),
    agendaDoc(s),
    h('div', { class: 'actions' },
      button('◀ Back To Agenda', () => go('plan'), 'ghost'),
      button('Run The Meeting ▶', () => go('live'), 'primary'))));
}

// The agenda as it prints: a clean page with clock times down the left.
export function agendaDoc(s) {
  const m = s.meeting, sch = schedule(s.items, s.tags, m.time);
  const n = m.next;
  return h('section', { class: 'panel agenda-doc' },
    h('header', {},
      h('div', { class: 'org', text: orgName(m) }),
      h('h1', { text: m.title || 'Meeting Agenda' }),
      h('div', { text: when(m.date, m.time) }),
      m.place ? h('div', { text: m.place }) : null,
      m.link ? h('div', { text: `Join online: ${m.link}` }) : null),
    h('ol', {}, s.items.map((it, i) => h('li', {},
      h('span', { class: 'at', text: sch.rows[i].start ? clock12(sch.rows[i].start) : '' }),
      h('div', {},
        h('b', { text: it.title }), h('span', { class: 'len', text: ` ${sch.rows[i].mins} min` }),
        filled(it).length || (it.role === 'next' && n.date) ? h('ul', {},
          filled(it).map(p => h('li', { text: p.text })),
          it.role === 'next' && n.date ? h('li', { text: [when(n.date, n.time), n.place].filter(Boolean).join(' — ') }) : null) : null)))),
    sch.end ? h('p', { class: 'muted end', text: `Planned end ${clock12(sch.end)} · ${sch.total} minutes` }) : null);
}

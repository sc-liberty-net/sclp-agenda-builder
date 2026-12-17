// The agenda and the minutes as plain blocks of text, for the PDF and Word downloads.
// Both builders (pdf.js, docx.js) draw the same blocks, so the two files always match.
//   kicker  small capitals over the heading       org    the party name
//   title   the meeting's name, large            center a centered line (date, place, link)
//   rule    a line under the heading               item   one agenda item: time, label, minutes, points
//   para    a paragraph, maybe indented or a bullet   gap    a blank line
//   end     a short right-aligned closing line
import { schedule, clock12, orgName, when, filled, nextLine } from './agenda.js';

export function agendaBlocks(s) {
  const m = s.meeting, sch = schedule(s.items, s.tags, m.time);
  const blocks = [
    { t: 'org', text: orgName(m) },
    { t: 'title', text: m.title || 'Meeting Agenda' },
  ];
  const date = when(m.date, m.time);
  if (date) blocks.push({ t: 'center', text: date });
  if (m.place) blocks.push({ t: 'center', text: m.place });
  if (m.link) blocks.push({ t: 'center', text: `Join online: ${m.link}` });
  blocks.push({ t: 'rule' });
  s.items.forEach((it, i) => {
    const r = sch.rows[i];
    const points = filled(it).map(p => p.text.trim());
    if (it.role === 'next' && nextLine(m)) points.push(nextLine(m));
    blocks.push({ t: 'item', time: r.start ? clock12(r.start) : '', label: `${i + 1}. ${it.title || '(Untitled)'}`, mins: `${r.mins} min`, points });
  });
  if (sch.end) blocks.push({ t: 'end', text: `Planned end ${clock12(sch.end)} · ${sch.total} minutes` });
  return blocks;
}

// The minutes are free text the secretary may have edited, so they are read line by line:
// the opening lines (up to the first blank one) are the heading, a line starting "•" is a
// bullet, and leading spaces indent a line.
export function minutesBlocks(text) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];
  let i = 0;
  const head = [];
  while (i < lines.length && lines[i].trim()) head.push(lines[i++].trim());
  head.forEach((line, n) => {
    if (n === 0 && /^MINUTES\b/i.test(line)) blocks.push({ t: 'kicker', text: line });
    else if (n <= 1 && !blocks.some(b => b.t === 'org')) blocks.push({ t: 'org', text: line });
    else if (!blocks.some(b => b.t === 'title')) blocks.push({ t: 'title', text: line });
    else blocks.push({ t: 'center', text: line });
  });
  if (head.length) blocks.push({ t: 'rule' });
  for (; i < lines.length; i++) {
    const raw = lines[i];
    if (!raw.trim()) { if (blocks.length && blocks.at(-1).t !== 'gap' && blocks.at(-1).t !== 'rule') blocks.push({ t: 'gap' }); continue; }
    const indent = raw.match(/^\s*/)[0].length >= 2 ? 1 : 0;
    const body = raw.trim();
    const bullet = /^[•\-*]\s+/.test(body);
    // An item's heading: "7:01 PM — Call To Order", "Public Comment (not reached)", or a
    // line with indented notes under it.
    const strong = !indent && !bullet && (/^\d{1,2}:\d{2} [AP]M — /.test(body) || /\(not reached\)$/.test(body)
      || /^\s{2,}/.test(lines[i + 1] || ''));
    blocks.push({ t: 'para', text: bullet ? body.replace(/^[•\-*]\s+/, '') : body, indent, bullet, ...(strong ? { strong } : {}) });
  }
  while (blocks.length && blocks.at(-1).t === 'gap') blocks.pop();
  return blocks;
}

// A file name with the county and date in it, e.g. "agenda-richland-2027-01-14.pdf".
export function fileName(kind, m, ext) {
  const parts = [kind, m.county && m.county.toLowerCase().replace(/\s+/g, '-'), m.date || 'meeting'].filter(Boolean);
  return `${parts.join('-')}.${ext}`;
}

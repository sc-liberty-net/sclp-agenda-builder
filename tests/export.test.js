// The PDF and Word downloads: built from the agenda or the minutes, readable by other programs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inflateRawSync, crc32 } from 'node:zlib';
import { agendaBlocks, minutesBlocks } from '../js/docmodel.js';
import { buildPdf } from '../js/pdf.js';
import { buildDocx } from '../js/docx.js';
import { fromTemplate } from '../js/templates.js';
import { newState } from '../js/store.js';
import { minutesText } from '../js/agenda.js';

const fonts = {
  Regular: new Uint8Array(readFileSync(new URL('../assets/fonts/Outfit-Regular.ttf', import.meta.url))),
  SemiBold: new Uint8Array(readFileSync(new URL('../assets/fonts/Outfit-SemiBold.ttf', import.meta.url))),
};

function planned() {
  const s = fromTemplate(newState(), 'committee');
  Object.assign(s.meeting, { county: 'Richland', date: '2027-01-14', time: '19:00', place: 'Main Library — Room 2' });
  s.items[0].points[0].text = 'Attendance & Quorum';
  return s;
}

const latin1 = bytes => Buffer.from(bytes).toString('latin1');

// Read the files out of a zip, checking each one's CRC.
function unzip(bytes) {
  const buf = Buffer.from(bytes), files = {};
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  assert.ok(end > 0, 'zip has an end record');
  const count = buf.readUInt16LE(end + 10);
  let at = buf.readUInt32LE(end + 16);
  for (let i = 0; i < count; i++) {
    assert.equal(buf.readUInt32LE(at), 0x02014b50, 'central directory entry');
    const method = buf.readUInt16LE(at + 10), crc = buf.readUInt32LE(at + 16), size = buf.readUInt32LE(at + 20);
    const nlen = buf.readUInt16LE(at + 28), xlen = buf.readUInt16LE(at + 30), clen = buf.readUInt16LE(at + 32);
    const local = buf.readUInt32LE(at + 42);
    const name = buf.toString('utf8', at + 46, at + 46 + nlen);
    const lstart = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(lstart, lstart + size);
    const data = method === 8 ? inflateRawSync(raw) : raw;
    assert.equal(crc32(data) >>> 0, crc, `${name} CRC matches`);
    files[name] = data.toString('utf8');
    at += 46 + nlen + xlen + clen;
  }
  return files;
}

test('the agenda document lists every item with its number, clock time, minutes and points', () => {
  const s = planned();
  const blocks = agendaBlocks(s);
  assert.ok(blocks.some(b => b.t === 'title' && b.text === 'County Committee Meeting'));
  assert.ok(blocks.some(b => b.t === 'org' && b.text === 'Libertarian Party of Richland County'));
  const items = blocks.filter(b => b.t === 'item');
  assert.equal(items.length, s.items.length);
  assert.deepEqual([items[0].time, items[0].label], ['7:00 PM', '1. Call To Order']);
  assert.match(items[0].mins, /^\d+ min$/);
  assert.ok(items[0].points.includes('Attendance & Quorum'));
  assert.ok(blocks.some(b => b.t === 'end' && /Planned end/.test(b.text)));
});

test('the minutes document keeps the text as written, with points as bullets', () => {
  const s = planned();
  const text = minutesText(s);
  const blocks = minutesBlocks(text);
  assert.ok(blocks.some(b => b.t === 'kicker' && b.text === 'MINUTES — DRAFT'));
  assert.ok(blocks.some(b => b.t === 'para' && b.bullet && b.text === 'Attendance & Quorum'));
  assert.ok(blocks.some(b => b.t === 'para' && /Respectfully submitted/.test(b.text)));
});

test('the PDF is a complete file with the Outfit font inside and a correct index', () => {
  const pdf = buildPdf(agendaBlocks(planned()), fonts);
  const s = latin1(pdf);
  assert.ok(s.startsWith('%PDF-1.'));
  assert.ok(s.trimEnd().endsWith('%%EOF'));
  assert.equal((s.match(/\/FontFile2/g) || []).length, 2, 'both weights embedded');
  assert.match(s, /\/BaseFont \/\w{6}\+Outfit-SemiBold/);
  // Every object the index points at really starts there.
  const xref = Number(s.match(/startxref\s+(\d+)/)[1]);
  assert.ok(s.startsWith('xref', xref));
  const rows = s.slice(xref).split('\n').slice(3).filter(l => / n\s*$/.test(l));
  assert.ok(rows.length > 5);
  rows.forEach((r, i) => assert.ok(s.startsWith(`${i + 1} 0 obj`, Number(r.slice(0, 10))), `object ${i + 1}`));
  assert.match(s, /\(Call To Order\)|Call To Order/);
});

test('letter spacing on the small headings never carries into the text after them', () => {
  const pdf = latin1(buildPdf(minutesBlocks(minutesText(planned())), fonts));
  const texts = pdf.match(/BT [^]*?ET/g);
  assert.ok(texts.length > 10);
  texts.forEach(t => assert.match(t, / Tc /, t));
});

test('minutes item headings are bold; ordinary sentences are not', () => {
  const blocks = minutesBlocks('MINUTES — DRAFT\nOrg\nTitle\n\nThe meeting was called to order at 7:00 PM.\n\n7:01 PM — Call To Order\n   • Quorum\n\nPublic Comment (not reached)\n\nThe meeting was adjourned at 8:00 PM.');
  const strong = blocks.filter(b => b.strong).map(b => b.text);
  assert.deepEqual(strong, ['7:01 PM — Call To Order', 'Public Comment (not reached)']);
});

test('a long agenda runs onto more pages, each numbered', () => {
  const s = planned();
  s.items[3].points = Array.from({ length: 80 }, (_, i) => ({ id: `p${i}`, text: `Report line ${i + 1}`, done: false }));
  const pdf = latin1(buildPdf(agendaBlocks(s), fonts));
  const pages = Number(pdf.match(/\/Type \/Pages \/Kids \[[^\]]*\] \/Count (\d+)/)[1]);
  assert.ok(pages >= 2);
  assert.match(pdf, new RegExp(`Page ${pages} of ${pages}`));
});

test('characters outside the PDF font set never break the file', () => {
  const s = planned();
  s.items[1].points = [{ id: 'x', text: 'Café — “quotes” • ☃ 中文', done: false }];
  const pdf = latin1(buildPdf(agendaBlocks(s), fonts));
  assert.ok(pdf.trimEnd().endsWith('%%EOF'));
});

test('the Word file is a valid package that Google Docs and Word can open', () => {
  const files = unzip(buildDocx(agendaBlocks(planned())));
  for (const name of ['[Content_Types].xml', '_rels/.rels', 'word/document.xml', 'word/styles.xml']) assert.ok(files[name], name);
  const doc = files['word/document.xml'];
  assert.match(doc, /1\. Call To Order/);
  assert.match(doc, /Attendance &amp; Quorum/);
  assert.match(doc, /Main Library — Room 2/);
  assert.match(files['word/styles.xml'], /Outfit/);
});

test('no line of a PDF starts left of the margin, however long the heading lines are', () => {
  const long = 'Minutes of the Executive Committee of the Libertarian Party of Richland County, Special Session';
  const s = planned();
  s.meeting.title = long;
  s.meeting.place = long;
  for (const pdf of [buildPdf(minutesBlocks(`${long}\n${long}\n${long}\n\nBody.`), fonts), buildPdf(agendaBlocks(s), fonts)]) {
    const xs = [...latin1(pdf).matchAll(/Tc ([\d.-]+) [\d.-]+ Td/g)].map(m => Number(m[1]));
    assert.ok(xs.length > 3);
    xs.forEach(x => assert.ok(x >= 53.5, `text starts at x=${x}`));
  }
});

test('hidden control characters pasted into text never reach the Word file', () => {
  const s = planned();
  s.items[1].title = 'Budget\u000b Report\u000c\u0001';
  const doc = unzip(buildDocx(agendaBlocks(s)))['word/document.xml'];
  assert.doesNotMatch(doc, /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/);
  assert.match(doc, /Budget Report/);
});

test('a heading line starting "Minutes" in any case is read as the small heading', () => {
  assert.equal(minutesBlocks('Minutes — Draft\nOrg\nTitle\n\nBody.')[0].t, 'kicker');
});

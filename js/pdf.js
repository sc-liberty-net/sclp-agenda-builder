// A small PDF writer for the agenda and minutes downloads: US Letter pages, the Outfit font
// embedded (assets/fonts, made by tools/build_fonts.py), navy text on white, and a page
// number on every page. It draws the blocks from docmodel.js. Text is kept to the
// Windows-1252 characters a PDF's standard encoding can show; anything else prints as "?".
import { OUTFIT, WIN_ANSI } from './data/outfit-metrics.js';

const PAGE_W = 612, PAGE_H = 792, MARGIN = 54, BOTTOM = 66;
const RIGHT = PAGE_W - MARGIN, WIDTH = RIGHT - MARGIN;
const NAVY = '0 0.149 0.243', MUTED = '0.329 0.337 0.353', RULE = '0.757 0.773 0.784';
const FONT = { R: 'Regular', B: 'SemiBold' };
const TIME_W = 74;

function codesOf(text) {
  const out = [];
  for (const ch of String(text)) {
    const c = ch.codePointAt(0);
    if (c >= 32 && c <= 126) out.push(c);
    else if (WIN_ANSI[ch]) out.push(WIN_ANSI[ch]);
    else if (c === 9) out.push(32);
    else out.push(63);
  }
  return out;
}

function widthOf(text, font, size, spacing = 0) {
  const w = OUTFIT[FONT[font]].widths;
  const cs = codesOf(text);
  return cs.reduce((n, c) => n + w[c - 32], 0) * size / 1000 + spacing * Math.max(0, cs.length - 1);
}

function pdfString(text) {
  let s = '(';
  for (const c of codesOf(text)) {
    if (c === 40 || c === 41 || c === 92) s += '\\' + String.fromCharCode(c);
    else if (c > 126) s += '\\' + c.toString(8).padStart(3, '0');
    else s += String.fromCharCode(c);
  }
  return s + ')';
}

// Split text into lines no wider than `max`, breaking at spaces (or inside a word too long to fit).
function wrap(text, font, size, max, spacing = 0) {
  const lines = [];
  let line = '';
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    const tryLine = line ? `${line} ${word}` : word;
    if (widthOf(tryLine, font, size, spacing) <= max) { line = tryLine; continue; }
    if (line) lines.push(line);
    line = '';
    let rest = word;
    while (widthOf(rest, font, size, spacing) > max) {
      let n = rest.length - 1;
      while (n > 1 && widthOf(rest.slice(0, n), font, size, spacing) > max) n--;
      lines.push(rest.slice(0, n));
      rest = rest.slice(n);
    }
    line = rest;
  }
  if (line || !lines.length) lines.push(line);
  return lines;
}

// Lay the blocks out on pages; each page is a list of drawing commands.
function layout(blocks) {
  const pages = [];
  let ops, y;
  const newPage = () => { ops = []; pages.push(ops); y = PAGE_H - MARGIN; };
  const room = h => { if (y - h < BOTTOM) newPage(); };
  const text = (x, baseline, str, font, size, color, spacing = 0) => ops.push(
    `BT /F${font === 'B' ? 2 : 1} ${size} Tf ${color} rg ${spacing} Tc ${x.toFixed(2)} ${baseline.toFixed(2)} Td ${pdfString(str)} Tj ET`);
  const rule = (x1, x2, at, color, w) => ops.push(`${color} RG ${w} w ${x1} ${at.toFixed(2)} m ${x2} ${at.toFixed(2)} l S`);
  // One line of text whose top is at y; moves y down by the line height.
  const line = (str, { x = MARGIN, font = 'R', size = 10.5, color = NAVY, lh = size * 1.4, align = 'left', spacing = 0 } = {}) => {
    room(lh);
    const w = widthOf(str, font, size, spacing);
    const at = align === 'center' ? (PAGE_W - w) / 2 : align === 'right' ? RIGHT - w : x;
    text(at, y - size * 0.95, str, font, size, color, spacing);
    y -= lh;
  };
  newPage();
  let items = 0;
  for (const b of blocks) {
    if (b.t === 'kicker') for (const l of wrap(b.text.toUpperCase(), 'R', 9, WIDTH, 1.2)) line(l, { size: 9, color: MUTED, align: 'center', spacing: 1.2, lh: 16 });
    else if (b.t === 'org') for (const l of wrap(b.text.toUpperCase(), 'B', 9.5, WIDTH, 1.1)) line(l, { font: 'B', size: 9.5, color: MUTED, align: 'center', spacing: 1.1, lh: 18 });
    else if (b.t === 'title') { y -= 2; for (const l of wrap(b.text, 'B', 22, WIDTH)) line(l, { font: 'B', size: 22, align: 'center', lh: 28 }); y -= 2; }
    else if (b.t === 'center') for (const l of wrap(b.text, 'R', 11, WIDTH)) line(l, { size: 11, align: 'center', lh: 15.5 });
    else if (b.t === 'rule') { y -= 8; room(4); rule(MARGIN, RIGHT, y, NAVY, 1.5); y -= 12; }
    else if (b.t === 'item') {
      const labelX = MARGIN + TIME_W, minsW = widthOf(b.mins, 'R', 10) + 12;
      const labelLines = wrap(b.label, 'B', 12, RIGHT - labelX - minsW);
      const pointX = labelX + 12, points = b.points.map(p => wrap(p, 'R', 10.5, RIGHT - pointX));
      room(9 + 17 + (points[0] ? 14.5 : 0));
      if (items++) { rule(MARGIN, RIGHT, y - 1, RULE, 0.6); }
      y -= 8;
      const top = y;
      if (b.time) text(MARGIN, top - 11 * 0.95, b.time, 'B', 11, MUTED);
      text(RIGHT - widthOf(b.mins, 'R', 10), top - 12 * 0.95, b.mins, 'R', 10, MUTED);
      labelLines.forEach(l => line(l, { x: labelX, font: 'B', size: 12, lh: 17 }));
      points.forEach(lines => lines.forEach((l, n) => {
        room(14.5);
        if (n === 0) text(labelX, y - 10.5 * 0.95, '•', 'R', 10.5, MUTED);
        line(l, { x: pointX, size: 10.5, lh: 14.5 });
      }));
      y -= 4;
    } else if (b.t === 'para') {
      const x = MARGIN + 18 * (b.indent || 0), tx = b.bullet ? x + 12 : x, font = b.strong ? 'B' : 'R', size = b.strong ? 11 : 10.5;
      wrap(b.text, font, size, RIGHT - tx).forEach((l, n) => {
        room(15);
        if (b.bullet && n === 0) text(x, y - 10.5 * 0.95, '•', 'R', 10.5, MUTED);
        line(l, { x: tx, font, size, lh: 15 });
      });
    } else if (b.t === 'gap') y -= 8;
    else if (b.t === 'end') { y -= 10; for (const l of wrap(b.text, 'R', 10, WIDTH)) line(l, { size: 10, color: MUTED, align: 'right', lh: 14 }); }
  }
  pages.forEach((p, i) => {
    const label = `Page ${i + 1} of ${pages.length}`;
    p.push(`BT /F1 8.5 Tf ${MUTED} rg 0 Tc ${((PAGE_W - widthOf(label, 'R', 8.5)) / 2).toFixed(2)} 34 Td ${pdfString(label)} Tj ET`);
  });
  return pages;
}

const latin1 = s => Uint8Array.from(s, c => c.charCodeAt(0) & 255);

// Build the PDF. `fonts` holds the bytes of the two font files: { Regular, SemiBold }.
export function buildPdf(blocks, fonts) {
  const pages = layout(blocks);
  const objs = []; // each entry: an array of byte chunks
  const add = (...chunks) => { objs.push(chunks.map(c => (typeof c === 'string' ? latin1(c) : c))); return objs.length; };

  add('<< /Type /Catalog /Pages 2 0 R >>');
  add(''); // the page list, filled in once the pages exist
  const fontRef = {};
  [['Regular', 'SCLPAA'], ['SemiBold', 'SCLPAB']].forEach(([name, tag]) => {
    const m = OUTFIT[name], bytes = fonts[name], base = `${tag}+Outfit-${name}`;
    const file = add(`<< /Length ${bytes.length} /Length1 ${bytes.length} >>\nstream\n`, bytes, '\nendstream');
    const desc = add(`<< /Type /FontDescriptor /FontName /${base} /Flags 32 /FontBBox [${m.bbox.join(' ')}] /ItalicAngle 0 /Ascent ${m.ascent} /Descent ${m.descent} /CapHeight ${m.capHeight} /StemV ${name === 'Regular' ? 80 : 120} /FontFile2 ${file} 0 R >>`);
    fontRef[name] = add(`<< /Type /Font /Subtype /TrueType /BaseFont /${base} /FirstChar 32 /LastChar 255 /Widths [${m.widths.join(' ')}] /Encoding /WinAnsiEncoding /FontDescriptor ${desc} 0 R >>`);
  });
  const kids = pages.map(ops => {
    const body = ops.join('\n');
    const content = add(`<< /Length ${body.length} >>\nstream\n${body}\nendstream`);
    return add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 ${fontRef.Regular} 0 R /F2 ${fontRef.SemiBold} 0 R >> >> /Contents ${content} 0 R >>`);
  });
  objs[1] = [latin1(`<< /Type /Pages /Kids [${kids.map(k => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`)];

  const out = [latin1('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n')];
  let size = out[0].length;
  const offsets = objs.map((chunks, i) => {
    const at = size;
    const parts = [latin1(`${i + 1} 0 obj\n`), ...chunks, latin1('\nendobj\n')];
    parts.forEach(p => { out.push(p); size += p.length; });
    return at;
  });
  const xref = size;
  out.push(latin1(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map(o => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`
    + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`));
  const all = new Uint8Array(out.reduce((n, p) => n + p.length, 0));
  let at = 0;
  out.forEach(p => { all.set(p, at); at += p.length; });
  return all;
}

// A small Word (.docx) writer for the agenda and minutes downloads. A .docx is a zip of a
// few XML files; Google Docs and Word both open it as an ordinary, editable document.
// It draws the same blocks as pdf.js (from docmodel.js), set in Outfit, navy on white.

const NAVY = '00263E', MUTED = '54565A', RULE = 'C1C5C8';
const TEXT_W = 10080; // US Letter, 0.75 inch margins, in twentieths of a point
const TIME_TAB = 1560;

// Control characters (from a paste) aren't allowed in XML and would make Word refuse the file.
const esc = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function run(text, { b = false, sz = 21, color = NAVY, caps = false, spacing = 0 } = {}) {
  const props = `${b ? '<w:b/>' : ''}${caps ? '<w:caps/>' : ''}<w:color w:val="${color}"/>${spacing ? `<w:spacing w:val="${spacing}"/>` : ''}<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>`;
  return String(text).split('\t').map((part, i) => `${i ? '<w:r><w:tab/></w:r>' : ''}<w:r><w:rPr>${props}</w:rPr><w:t xml:space="preserve">${esc(part)}</w:t></w:r>`).join('');
}

const para = (runs, pPr = '') => `<w:p><w:pPr>${pPr}</w:pPr>${runs}</w:p>`;
const spacing = (before = 0, after = 60) => `<w:spacing w:before="${before}" w:after="${after}"/>`;

function body(blocks) {
  let items = 0;
  return blocks.map(b => {
    switch (b.t) {
      case 'kicker': return para(run(b.text, { sz: 18, color: MUTED, caps: true, spacing: 24 }), `${spacing(0, 40)}<w:jc w:val="center"/>`);
      case 'org': return para(run(b.text, { b: true, sz: 19, color: MUTED, caps: true, spacing: 22 }), `${spacing(0, 60)}<w:jc w:val="center"/>`);
      case 'title': return para(run(b.text, { b: true, sz: 44 }), `${spacing(40, 80)}<w:jc w:val="center"/>`);
      case 'center': return para(run(b.text, { sz: 22 }), `${spacing(0, 40)}<w:jc w:val="center"/>`);
      case 'rule': return para('', `<w:pBdr><w:bottom w:val="single" w:sz="12" w:space="1" w:color="${NAVY}"/></w:pBdr>${spacing(0, 200)}`);
      case 'gap': return para('', spacing(0, 0));
      case 'end': return para(run(b.text, { sz: 20, color: MUTED }), `${spacing(240, 0)}<w:jc w:val="right"/>`);
      case 'item': {
        // Word joins identical borders on neighbouring paragraphs into one; alternating the gap
        // by a point keeps a divider above every item.
        const border = items++ ? `<w:pBdr><w:top w:val="single" w:sz="4" w:space="${items % 2 ? 6 : 7}" w:color="${RULE}"/></w:pBdr>` : '';
        const head = para(
          run(b.time || '', { b: true, sz: 22, color: MUTED }) + '<w:r><w:tab/></w:r>' + run(b.label, { b: true, sz: 24 }) + '<w:r><w:tab/></w:r>' + run(b.mins, { sz: 20, color: MUTED }),
          `<w:keepNext/>${border}<w:tabs><w:tab w:val="left" w:pos="${TIME_TAB}"/><w:tab w:val="right" w:pos="${TEXT_W}"/></w:tabs>${spacing(120, 40)}<w:ind w:left="${TIME_TAB}" w:hanging="${TIME_TAB}"/>`);
        const points = b.points.map(p => para(run('•', { color: MUTED }) + '<w:r><w:tab/></w:r>' + run(p),
          `<w:tabs><w:tab w:val="left" w:pos="${TIME_TAB + 240}"/></w:tabs>${spacing(0, 30)}<w:ind w:left="${TIME_TAB + 240}" w:hanging="240"/>`));
        return head + points.join('');
      }
      case 'para': {
        const left = 360 * (b.indent || 0) + (b.bullet ? 240 : 0);
        const runs = b.bullet ? run('•', { color: MUTED }) + '<w:r><w:tab/></w:r>' + run(b.text) : run(b.text, { b: Boolean(b.strong), sz: b.strong ? 22 : 21 });
        return para(runs, `${b.bullet ? `<w:tabs><w:tab w:val="left" w:pos="${left}"/></w:tabs>` : ''}${spacing(0, 60)}${left ? `<w:ind w:left="${left}"${b.bullet ? ' w:hanging="240"' : ''}/>` : ''}`);
      }
      default: return '';
    }
  }).join('');
}

const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

function parts(blocks) {
  return {
    '[Content_Types].xml': `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/fontTable.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.fontTable+xml"/></Types>`,
    '_rels/.rels': `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    'word/_rels/document.xml.rels': `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/fontTable" Target="fontTable.xml"/></Relationships>`,
    // Tells Word that Outfit is a plain sans-serif, so a computer without it shows a similar font.
    'word/fontTable.xml': `${HEAD}<w:fonts ${NS}><w:font w:name="Outfit"><w:panose1 w:val="00000500000000000000"/><w:charset w:val="00"/><w:family w:val="swiss"/><w:pitch w:val="variable"/></w:font></w:fonts>`,
    'word/styles.xml':`${HEAD}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Outfit" w:hAnsi="Outfit" w:cs="Outfit" w:eastAsia="Outfit"/><w:color w:val="${NAVY}"/><w:sz w:val="21"/><w:szCs w:val="21"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="60" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style></w:styles>`,
    'word/document.xml': `${HEAD}<w:document ${NS}><w:body>${body(blocks)}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`,
  };
}

// --- A zip file with its contents stored uncompressed (every zip reader opens these). ---
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(bytes) {
  let c = 0xFFFFFFFF;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

function zip(files) {
  const enc = new TextEncoder(), chunks = [], central = [];
  let offset = 0;
  const DOS_DATE = (2026 - 1980) << 9 | 1 << 5 | 1; // a fixed date, so the same agenda gives the same file
  for (const [name, text] of Object.entries(files)) {
    const nameB = enc.encode(name), data = enc.encode(text), crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    [[0, 0x04034b50, 4], [4, 20, 2], [6, 0x0800, 2], [8, 0, 2], [10, 0, 2], [12, DOS_DATE, 2], [14, crc, 4], [18, data.length, 4], [22, data.length, 4], [26, nameB.length, 2], [28, 0, 2]]
      .forEach(([at, v, n]) => (n === 4 ? local.setUint32(at, v, true) : local.setUint16(at, v, true)));
    const dir = new DataView(new ArrayBuffer(46));
    [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [8, 0x0800, 2], [10, 0, 2], [12, 0, 2], [14, DOS_DATE, 2], [16, crc, 4], [20, data.length, 4], [24, data.length, 4], [28, nameB.length, 2], [30, 0, 2], [32, 0, 2], [34, 0, 2], [36, 0, 2], [38, 0, 4], [42, offset, 4]]
      .forEach(([at, v, n]) => (n === 4 ? dir.setUint32(at, v, true) : dir.setUint16(at, v, true)));
    chunks.push(new Uint8Array(local.buffer), nameB, data);
    central.push(new Uint8Array(dir.buffer), nameB);
    offset += 30 + nameB.length + data.length;
  }
  const dirSize = central.reduce((n, c) => n + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  const count = Object.keys(files).length;
  [[0, 0x06054b50, 4], [4, 0, 2], [6, 0, 2], [8, count, 2], [10, count, 2], [12, dirSize, 4], [16, offset, 4], [20, 0, 2]]
    .forEach(([at, v, n]) => (n === 4 ? end.setUint32(at, v, true) : end.setUint16(at, v, true)));
  const all = [...chunks, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((n, c) => n + c.length, 0));
  let at = 0;
  all.forEach(c => { out.set(c, at); at += c.length; });
  return out;
}

export function buildDocx(blocks) {
  return zip(parts(blocks));
}

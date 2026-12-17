// The PDF and Word download buttons. The files are made here on the device, so they work
// with no signal once the site has been opened (the fonts are kept by sw.js).
import { buildPdf } from './pdf.js';
import { buildDocx } from './docx.js';
import { download } from './dom.js';

let fonts = null;
async function loadFonts() {
  if (fonts) return fonts;
  const get = async name => {
    const r = await fetch(`assets/fonts/Outfit-${name}.ttf`);
    if (!r.ok) throw new Error(`the ${name} font did not load`);
    return new Uint8Array(await r.arrayBuffer());
  };
  fonts = { Regular: await get('Regular'), SemiBold: await get('SemiBold') };
  return fonts;
}

export async function savePdf(blocks, name, btn) {
  const was = btn?.textContent;
  if (btn) { btn.disabled = true; btn.textContent = 'Making The PDF…'; }
  try {
    download(name, buildPdf(blocks, await loadFonts()), 'application/pdf');
  } catch (err) {
    fonts = null;
    alert(`The PDF couldn't be made: ${err.message}. Try again, or use Print and choose "Save as PDF".`);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = was; }
  }
}

export function saveDocx(blocks, name) {
  download(name, buildDocx(blocks), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
}

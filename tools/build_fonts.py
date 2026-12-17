"""Make the Outfit font files the PDF downloads use, from the variable font in tools/fonts-src.

Writes assets/fonts/Outfit-Regular.ttf (400) and Outfit-SemiBold.ttf (600), each cut down to
the Windows-1252 characters a PDF's standard text encoding can show, and js/data/outfit-metrics.js
with each character's width so the PDF builder can wrap lines. Run from the project folder:
    python -I tools/build_fonts.py
"""
import json
import pathlib
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools import subset

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / 'tools' / 'fonts-src' / 'Outfit-VF.ttf'
WEIGHTS = {'Regular': 400, 'SemiBold': 600}

# Character code (32-255) -> Unicode, as PDF's WinAnsiEncoding defines it (Windows-1252).
CODES = {}
for c in range(32, 256):
    try:
        CODES[c] = ord(bytes([c]).decode('cp1252'))
    except UnicodeDecodeError:
        pass

metrics = {}
for name, wght in WEIGHTS.items():
    font = instantiateVariableFont(TTFont(SRC), {'wght': wght})
    opts = subset.Options()
    opts.layout_features = []
    opts.name_IDs = ['*']
    opts.notdef_outline = True
    opts.glyph_names = False
    sub = subset.Subsetter(opts)
    sub.populate(unicodes=list(CODES.values()))
    sub.subset(font)
    out = ROOT / 'assets' / 'fonts' / f'Outfit-{name}.ttf'
    font.save(out)

    font = TTFont(out)
    upem = font['head'].unitsPerEm
    cmap = font.getBestCmap()
    hmtx = font['hmtx']
    widths = [round(hmtx[cmap[u]][0] * 1000 / upem) if u in cmap else 0 for c, u in sorted(CODES.items())]
    full = [0] * 224
    for (c, u), w in zip(sorted(CODES.items()), widths):
        full[c - 32] = w
    hhea, os2 = font['hhea'], font['OS/2']
    metrics[name] = {
        'widths': full,  # widths of codes 32..255, per 1000 units of font size
        'ascent': round(hhea.ascent * 1000 / upem),
        'descent': round(hhea.descent * 1000 / upem),
        'capHeight': round(getattr(os2, 'sCapHeight', 700) * 1000 / upem),
        'bbox': [round(v * 1000 / upem) for v in (font['head'].xMin, font['head'].yMin, font['head'].xMax, font['head'].yMax)],
    }
    print(f'{out.name}: {out.stat().st_size} bytes')

js = ('// Made by tools/build_fonts.py from the Outfit font: do not edit by hand.\n'
      '// Character widths (codes 32-255, Windows-1252) per 1000 units of font size.\n'
      f'export const OUTFIT = {json.dumps(metrics, separators=(",", ":"))};\n'
      f'export const WIN_ANSI = {json.dumps({chr(u): c for c, u in CODES.items() if c >= 128}, ensure_ascii=False, separators=(",", ":"))};\n')
(ROOT / 'js' / 'data' / 'outfit-metrics.js').write_text(js, encoding='utf-8')
print('js/data/outfit-metrics.js written')

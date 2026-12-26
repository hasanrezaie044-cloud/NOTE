import type { Note } from '../types';
import { safeFileName } from './utils';

/**
 * Real PDF generation, fully offline:
 * the note is rendered to page images with Canvas (the browser shapes
 * Persian/Arabic text correctly), each page is JPEG-encoded, and the
 * JPEGs are embedded as image XObjects in a hand-assembled PDF file.
 * No external fonts/libraries needed at runtime.
 */

export interface PdfPageImage {
  jpeg: Uint8Array<ArrayBuffer>;
  width: number;
  height: number;
}

const PAGE_W = 1240; // A4 portrait at ~150dpi
const PAGE_H = 1754;
const MARGIN = 96;
const TITLE_FONT = '700 46px Vazirmatn, Tahoma, sans-serif';
const BODY_FONT = '400 34px Vazirmatn, Tahoma, sans-serif';
const FOOTER_FONT = '400 24px Vazirmatn, Tahoma, sans-serif';
const TITLE_LH = 70;
const BODY_LH = 66;
const INK = '#1d1b16';
const FAINT = '#8a877c';

export function pdfFileName(note: Note): string {
  return `${safeFileName(note.title)}.pdf`;
}

/** Assemble a valid PDF (A4 pages) embedding the given JPEG page images. */
export function assemblePdf(pages: PdfPageImage[]): Uint8Array<ArrayBuffer> {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  let len = 0;
  const push = (d: string | Uint8Array) => {
    const b = typeof d === 'string' ? enc.encode(d) : d;
    chunks.push(b);
    len += b.length;
  };

  const PAGE_W_PT = 595.28; // A4 in points
  const PAGE_H_PT = 841.89;

  const pageObj = (i: number) => 3 + i * 3;
  const contentsObj = (i: number) => 4 + i * 3;
  const imageObj = (i: number) => 5 + i * 3;
  const totalObjs = 2 + pages.length * 3;

  const offsets: number[] = [];
  const addObj = (num: number, body: (string | Uint8Array)[]) => {
    offsets[num] = len;
    push(`${num} 0 obj\n`);
    for (const part of body) push(part);
    push('\nendobj\n');
  };

  push('%PDF-1.4\n');
  push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a])); // binary marker

  addObj(1, ['<< /Type /Catalog /Pages 2 0 R >>']);
  addObj(2, [
    `<< /Type /Pages /Kids [${pages.map((_, i) => `${pageObj(i)} 0 R`).join(' ')}] /Count ${pages.length} >>`,
  ]);

  pages.forEach((pg, i) => {
    addObj(pageObj(i), [
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W_PT} ${PAGE_H_PT}] ` +
        `/Resources << /XObject << /Im${i} ${imageObj(i)} 0 R >> >> /Contents ${contentsObj(i)} 0 R >>`,
    ]);
    const cm = `q ${PAGE_W_PT} 0 0 ${PAGE_H_PT} 0 0 cm /Im${i} Do Q`;
    addObj(contentsObj(i), [`<< /Length ${cm.length} >>\nstream\n${cm}\nendstream`]);
    addObj(imageObj(i), [
      `<< /Type /XObject /Subtype /Image /Width ${pg.width} /Height ${pg.height} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${pg.jpeg.length} >>\nstream\n`,
      pg.jpeg,
      '\nendstream',
    ]);
  });

  const xrefStart = len;
  push(`xref\n0 ${totalObjs + 1}\n`);
  push('0000000000 65535 f \n');
  for (let num = 1; num <= totalObjs; num++) {
    push(`${String(offsets[num]).padStart(10, '0')} 00000 n \n`);
  }
  push(`trailer\n<< /Size ${totalObjs + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`);

  const out = new Uint8Array(len);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

/** Word-wrap a paragraph to maxWidth, hard-breaking tokens that are too long. */
function wrapParagraph(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const out: string[] = [];
  for (const raw of text.split('\n')) {
    if (!raw.trim()) {
      out.push('');
      continue;
    }
    let current = '';
    const flush = () => {
      if (current) out.push(current);
      current = '';
    };
    for (const word of raw.split(/\s+/).filter(Boolean)) {
      let w = word;
      while (w) {
        const trial = current ? `${current} ${w}` : w;
        if (ctx.measureText(trial).width <= maxWidth) {
          current = trial;
          w = '';
        } else if (!current) {
          // Single token wider than the line: hard-break at fitting chars.
          let fit = '';
          for (const ch of w) {
            if (ctx.measureText(fit + ch).width <= maxWidth) fit += ch;
            else break;
          }
          if (!fit) fit = w.slice(0, 1);
          out.push(fit);
          w = w.slice(fit.length);
        } else {
          flush();
        }
      }
    }
    flush();
  }
  return out;
}

interface PlacedLine {
  text: string;
  font: string;
  lh: number;
  gapBefore: number;
}

/** Render the note to JPEG page images (A4), shaping Persian text via Canvas. */
async function renderNotePages(note: Note): Promise<PdfPageImage[]> {
  try {
    await document.fonts.load('700 46px Vazirmatn');
    await document.fonts.load('400 34px Vazirmatn');
    await document.fonts.ready;
  } catch {
    /* fonts are best-effort; system fallback still shapes text correctly */
  }

  const measure = document.createElement('canvas').getContext('2d')!;
  const maxW = PAGE_W - MARGIN * 2;
  const lines: PlacedLine[] = [];

  const title = note.title.trim();
  if (title) {
    measure.font = TITLE_FONT;
    for (const t of wrapParagraph(measure, title, maxW)) {
      lines.push({ text: t, font: TITLE_FONT, lh: TITLE_LH, gapBefore: 0 });
    }
  }
  if (note.body.trim()) {
    measure.font = BODY_FONT;
    const bodyLines = wrapParagraph(measure, note.body, maxW);
    bodyLines.forEach((t, idx) => {
      lines.push({
        text: t,
        font: BODY_FONT,
        lh: BODY_LH,
        gapBefore: idx === 0 && title ? 34 : 0,
      });
    });
  }

  // Paginate.
  const availH = PAGE_H - MARGIN * 2;
  const pages: PlacedLine[][] = [[]];
  const pageYs: number[][] = [[]];
  let y = 0;
  lines.forEach((ln) => {
    const need = ln.gapBefore + ln.lh;
    if (y > 0 && y + need > availH) {
      pages.push([]);
      pageYs.push([]);
      y = 0;
    }
    pages[pages.length - 1].push(ln);
    pageYs[pageYs.length - 1].push(y + ln.gapBefore);
    y += need;
  });

  const result: PdfPageImage[] = [];
  for (let p = 0; p < pages.length; p++) {
    const canvas = document.createElement('canvas');
    canvas.width = PAGE_W;
    canvas.height = PAGE_H;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillStyle = INK;
    pages[p].forEach((ln, i) => {
      if (!ln.text) return;
      ctx.font = ln.font;
      ctx.fillText(ln.text, PAGE_W - MARGIN, MARGIN + pageYs[p][i]);
    });
    // Footer page number.
    ctx.font = FOOTER_FONT;
    ctx.fillStyle = FAINT;
    ctx.textAlign = 'center';
    ctx.direction = 'ltr';
    ctx.fillText(`${p + 1} / ${pages.length}`, PAGE_W / 2, PAGE_H - MARGIN + 16);
    ctx.direction = 'rtl';

    const blob = await new Promise<Blob | null>((res) =>
      canvas.toBlob(res, 'image/jpeg', 0.88),
    );
    if (!blob) throw new Error('canvas-to-blob-failed');
    result.push({
      jpeg: new Uint8Array(await blob.arrayBuffer()),
      width: PAGE_W,
      height: PAGE_H,
    });
  }
  return result;
}

/** Build the complete PDF file bytes for a note. */
export async function buildNotePdf(note: Note): Promise<Uint8Array<ArrayBuffer>> {
  const pages = await renderNotePages(note);
  return assemblePdf(pages);
}

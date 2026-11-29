import { readFileSync } from 'fs';
import { join } from 'path';
import sharp from 'sharp';
import { normalizeAsciiDashes } from '../common/ascii-dashes';

const FRAME_FILE = 'Futuristic DevBriefAI Tech Frame.png';
/** Final still size for Instagram text cards. */
const OUTPUT = 1080;
/** Dark fill behind any remaining transparent pixels. */
const CANVAS_BG = { r: 5, g: 12, b: 24, alpha: 1 };
/** Hero + text pages; Instagram allows up to 10 media items. */
const MAX_TEXT_PAGES = 8;
/** Comfortable body size — pagination absorbs overflow instead of shrinking forever. */
const FONT_SIZE = 30;
const LINE_HEIGHT = Math.round(FONT_SIZE * 1.28);

/**
 * Safe text well inside the tech frame (fractions of the framed canvas).
 * Insets keep lines clear of the metal bevel / logo plate.
 */
const CONTENT = {
  left: 0.16,
  right: 0.84,
  top: 0.28,
  bottom: 0.8,
};

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** Strip URLs/hashtags so the frame shows the news body only (full caption, no hard truncate). */
export function frameBodyFromPostContent(content: string): string {
  let text = normalizeAsciiDashes(content || '')
    .replace(/\r\n/g, '\n')
    .trim();
  text = text.replace(/https?:\/\/\S+/gi, '').trim();
  text = text
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => {
      if (!line) return false;
      if (/^#\w+(\s+#\w+)*$/.test(line)) return false;
      return true;
    })
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return text || 'Dev news update';
}

function measureMaxChars(boxW: number, fontSize: number): number {
  const avgChar = fontSize * 0.56;
  return Math.max(16, Math.floor(boxW / avgChar));
}

/** Wrap the entire body into lines — never drop leftover text. */
function wrapAllLines(text: string, maxChars: number): string[] {
  const paragraphs = text.split(/\n/).map((p) => p.trimEnd());
  const lines: string[] = [];
  for (const para of paragraphs) {
    if (!para.trim()) {
      if (lines.length) lines.push('');
      continue;
    }
    const words = para.split(/\s+/).filter(Boolean);
    let current = '';
    for (const word of words) {
      const next = current ? `${current} ${word}` : word;
      if (next.length <= maxChars) {
        current = next;
        continue;
      }
      if (current) lines.push(current);
      if (word.length > maxChars) {
        let rest = word;
        while (rest.length > maxChars) {
          lines.push(rest.slice(0, maxChars));
          rest = rest.slice(maxChars);
        }
        current = rest;
      } else {
        current = word;
      }
    }
    if (current) lines.push(current);
  }
  while (lines.length && !lines[lines.length - 1]) lines.pop();
  return lines.length ? lines : ['Dev news update'];
}

function paginateLines(lines: string[], maxLinesPerPage: number): string[][] {
  const pages: string[][] = [];
  for (let i = 0; i < lines.length; i += maxLinesPerPage) {
    const chunk = lines.slice(i, i + maxLinesPerPage);
    while (chunk.length && !chunk[chunk.length - 1]) chunk.pop();
    if (chunk.length) pages.push(chunk);
  }
  return pages.length ? pages.slice(0, MAX_TEXT_PAGES) : [['Dev news update']];
}

function buildTextSvg(
  width: number,
  height: number,
  lines: string[],
  box: { x: number; y: number; w: number; h: number },
  fontSize: number,
  pageLabel?: string,
): Buffer {
  const lineHeight = Math.round(fontSize * 1.28);
  let y = box.y + fontSize;
  const rows = lines
    .map((line) => {
      const row = `<text x="${box.x}" y="${Math.round(y)}" fill="#E8FBFF" font-family="DejaVu Sans, Noto Sans, Arial, Helvetica, sans-serif" font-size="${fontSize}" font-weight="600" text-anchor="start">${escapeXml(line || ' ')}</text>`;
      y += lineHeight;
      return row;
    })
    .join('\n  ');

  const footer = pageLabel
    ? `<text x="${Math.round(box.x + box.w)}" y="${Math.round(OUTPUT * 0.835)}" fill="#7ED7E8" font-family="DejaVu Sans, Noto Sans, Arial, Helvetica, sans-serif" font-size="20" font-weight="600" text-anchor="end">${escapeXml(pageLabel)}</text>`
    : '';

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
  ${rows}
  ${footer}
</svg>`;
  return Buffer.from(svg);
}

async function frameFilledCanvas(): Promise<Buffer> {
  const framePath = join(process.cwd(), 'assets', 'frames', FRAME_FILE);
  const frameRaw = readFileSync(framePath);
  return sharp(frameRaw)
    .resize(OUTPUT, OUTPUT, { fit: 'fill' })
    .ensureAlpha()
    .png()
    .toBuffer();
}

async function compositeFramePage(lines: string[], pageLabel?: string): Promise<Buffer> {
  const frame = await frameFilledCanvas();
  const box = {
    x: Math.round(OUTPUT * CONTENT.left),
    y: Math.round(OUTPUT * CONTENT.top),
    w: Math.round(OUTPUT * (CONTENT.right - CONTENT.left)),
    h: Math.round(OUTPUT * (CONTENT.bottom - CONTENT.top)),
  };
  const textLayer = await sharp(
    buildTextSvg(OUTPUT, OUTPUT, lines, box, FONT_SIZE, pageLabel),
  )
    .png()
    .toBuffer();

  return sharp({
    create: {
      width: OUTPUT,
      height: OUTPUT,
      channels: 4,
      background: CANVAS_BG,
    },
  })
    .composite([
      { input: frame, top: 0, left: 0 },
      { input: textLayer, top: 0, left: 0 },
    ])
    .png()
    .toBuffer();
}

/**
 * Render Instagram text-frame page(s). Overflow continues on extra framed slides
 * so the full post body always fits (never clipped mid-sentence on one card).
 */
export async function renderStillTextFrames(postContent: string): Promise<Buffer[]> {
  const boxW = Math.round(OUTPUT * (CONTENT.right - CONTENT.left));
  const boxH = Math.round(OUTPUT * (CONTENT.bottom - CONTENT.top));
  const maxChars = measureMaxChars(boxW, FONT_SIZE);
  const maxLines = Math.max(5, Math.floor(boxH / LINE_HEIGHT));
  const body = frameBodyFromPostContent(postContent);
  const allLines = wrapAllLines(body, maxChars);
  const pages = paginateLines(allLines, maxLines);
  const multi = pages.length > 1;

  const buffers: Buffer[] = [];
  for (let i = 0; i < pages.length; i++) {
    const label = multi ? `${i + 1}/${pages.length}` : undefined;
    buffers.push(await compositeFramePage(pages[i], label));
  }
  return buffers;
}

/** @deprecated Prefer renderStillTextFrames — kept for single-page callers. */
export async function renderStillTextFrame(postContent: string): Promise<Buffer> {
  const pages = await renderStillTextFrames(postContent);
  return pages[0];
}

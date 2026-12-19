import { join } from 'node:path';
import sharp, { type OverlayOptions } from 'sharp';
import { normalizeAsciiDashes } from '../common/ascii-dashes';
import { DEVBRIEF_MASCOT_FILES } from './mascot-composite';
import { brandMarks } from './cover-brands';
import type { FrameImage } from './article-image-selection';

const WIDTH = 1080;
const INSET = 72;
const INNER = WIDTH - INSET * 2;
type Palette = {
  paper: string; wash: string; ink: string; night: string;
  deep: string; bright: string; fold: string; flare: string;
};

const palettes: Palette[] = [
  { paper: '#FFF9ED', wash: '#F5E6DD', ink: '#241D39', night: '#10132C',
    deep: '#5A389A', bright: '#FFBD84', fold: '#9475ED', flare: '#FF835B' },
  { paper: '#F6FBEF', wash: '#D9F1E5', ink: '#103635', night: '#071F29',
    deep: '#006961', bright: '#E1F68A', fold: '#2BB8A2', flare: '#F5AE51' },
  { paper: '#F7F6FF', wash: '#E1E9FF', ink: '#192D50', night: '#0F182F',
    deep: '#284FB2', bright: '#94E7FC', fold: '#678EFF', flare: '#FF807A' },
];

// Keep a story's colors stable when the caption or cover is edited.
export function carouselPalette(title: string) {
  let hash = 0;
  for (const char of title) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0;
  return palettes[hash % palettes.length];
}

// Zero is the cover. The closing card follows the same rhythm as the story.
export function slideColors(p: Palette, index: number) {
  return index % 2 === 0
    ? { start: p.paper, end: p.wash, text: p.ink, accent: p.deep, muted: '#515766' }
    : { start: p.ink, end: p.night, text: p.paper, accent: p.bright, muted: '#BDC9DA' };
}

type Colors = ReturnType<typeof slideColors>;
// The publisher sends at most ten items including the cover and closing card.
const MAX_IDEAS = 8;

function compact(text: string, limit: number) {
  const chars = Array.from(text.trim().replace(/\s+/g, ' '));
  if (chars.length <= limit) return chars.join('');
  const prefix = chars.slice(0, limit - 1).join('');
  const space = prefix.lastIndexOf(' ');
  return (space > limit * 0.7 ? prefix.slice(0, space) : prefix) + '…';
}

/** Generated captions use one titled bullet per idea. Older free-form captions remain editable. */
export function slideParagraphs(content: string): string[] {
  const lines = normalizeAsciiDashes(content)
    .replace(/https?:\/\/\S+/gi, '')
    .split(/\r?\n/).map(line => line.trim())
    .filter(line => line && !/^(?:#\S+\s*)+$|^(?:full story|link in bio|read more at)\b/i.test(line));
  const bullet = /^(?:[•*-]|\d+[.)])\s+/;
  if (lines.length > 1 && !bullet.test(lines[0]) && bullet.test(lines[1])) lines.shift();
  const ideas = lines.map(line => line.replace(bullet, '').trim()).filter(Boolean);
  return ideas.slice(0, MAX_IDEAS);
}

export function splitIdea(text: string) {
  const titled = text.match(/^(.{2,60}?)\s+-\s+(.+)$/);
  const sentence = text.match(/^(.{5,60}?[.!?])\s+(.+)$/);
  const parts = titled ?? sentence;
  return parts ? { title: parts[1], body: compact(parts[2], 250) } :
    { title: '', body: compact(text, 250) };
}

function escapeXml(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function svg(children: string) {
  return Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350">' +
    '<g font-family="DejaVu Sans, Arial, sans-serif">' + children + '</g></svg>');
}

async function textBlock(value: string, size: number, color: string, maxHeight: number,
  width = INNER, bold = false) {
  const text = '<span foreground="' + color + '">' + escapeXml(value) + '</span>';
  // Re-wrap at smaller sizes before scaling. This also handles long product names.
  for (;;) {
    const layer = sharp({
      text: {
        text, font: 'Arial ' + (bold ? 'Bold ' : '') + size,
        rgba: true, width, wrap: 'word-char', spacing: Math.round(size * 0.15),
      },
    });
    const { height } = await layer.metadata();
    if (height <= maxHeight || size <= 30) {
      return layer.resize(width, maxHeight, { fit: 'inside', withoutEnlargement: true })
        .png().toBuffer({ resolveWithObject: true });
    }
    size = Math.max(30, size - 4);
  }
}

function brand({ text, accent }: Colors) {
  return `<g transform="translate(72 1272)">
    <path d="M12 -12L0 0L12 12 M35 -12L47 0L35 12 M28 -15L19 15" stroke="${accent}"
      stroke-width="5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
    <text x="62" y="11" font-size="32" font-weight="700" fill="${text}">DevBrief<tspan fill="${accent}">AI</tspan></text>
  </g>`;
}

function background(colors: Colors, art: string) {
  return svg(`<defs>
    <linearGradient id="wash" x1="0%" y1="0%" x2="75%" y2="100%">
      <stop stop-color="${colors.start}"/><stop offset="1" stop-color="${colors.end}"/>
    </linearGradient>
  </defs>
  <rect width="1080" height="1350" fill="url(#wash)"/>
  ${art}
  ${brand(colors)}`);
}

// A folded ribbon leads from the cover to the active page, then to the paper plane.
function progress(p: Palette, colors: Colors, index: number, total: number) {
  const marks = Array.from({ length: total }, (_, i) =>
    `<path d="M${1008 - (total - i) * 47} 67h36l-6 12h-36Z" fill="${i === index ? p.flare : colors.text}"
      opacity="${i === index ? 1 : i < index ? 0.55 : 0.16}"/>`);
  return `<path d="M72 84L100 58H155L127 84Z" fill="${p.fold}"/>
    <path d="M100 58H155L169 72H114Z" fill="${p.flare}"/>${marks.join('')}`;
}

function encode(background: Buffer, layers: OverlayOptions[]) {
  return sharp(background).composite(layers)
    .jpeg({ quality: 94, chromaSubsampling: '4:4:4' }).toBuffer();
}

export async function renderInstagramCover(headline: string, brands: string[], p: Palette, total: number) {
  const colors = slideColors(p, 0);
  const title = await textBlock(compact(headline, 96) || 'Developer news', 98, colors.text, 278, INNER, true);
  const marks = brandMarks(brands);
  const center = marks ? 686 : 540;
  const robot = await sharp(join(process.cwd(), 'assets', 'mascots', DEVBRIEF_MASCOT_FILES[0]))
    .trim().resize(marks ? 640 : 790, 752, { fit: 'inside' }).png().toBuffer({ resolveWithObject: true });
  const bg = background(colors, `
    ${progress(p, colors, 0, total)}
    <circle cx="${center}" cy="820" r="342" fill="${p.flare}" opacity=".33"/>
    <path d="M-40 1035C276 1244 568 474 1150 566" fill="none" stroke="${p.fold}" stroke-width="138"/>
    <path d="M-40 1130C295 1325 568 560 1150 662" fill="none" stroke="${p.flare}" stroke-width="14"/>
    <ellipse cx="${center}" cy="1159" rx="260" ry="24" fill="${p.ink}" opacity=".1"/>
    ${marks}
    <text x="951" y="1282" text-anchor="end" fill="${colors.accent}" font-size="30">Save for later</text>
    <path d="M973 1254H1001V1290L987 1280L973 1290Z" fill="${colors.accent}"/>`);
  return encode(bg, [
    { input: title.data, top: 135, left: INSET },
    { input: robot.data, top: Math.round(811 - robot.info.height / 2), left: Math.round(center - robot.info.width / 2) },
  ]);
}

// Axis labels and legends often sit outside an opaque plot on transparent pixels.
// Sample the ink touching transparency so a large white plot cannot outweigh its labels.
export function illustrationBackdrop(rgba: Buffer, width: number) {
  const stride = width * 4;
  let transparent = false;
  let dark = 0, light = 0;
  for (let i = 3; i < rgba.length; i += 4) {
    if (rgba[i] < 64) {
      transparent = true;
      continue;
    }
    const x = i % stride;
    if ((x >= 4 && rgba[i - 4] < 64) || (x + 4 < stride && rgba[i + 4] < 64) ||
        (i >= stride && rgba[i - stride] < 64) || (i + stride < rgba.length && rgba[i + stride] < 64)) {
      const luma = 0.2126 * rgba[i - 3] + 0.7152 * rgba[i - 2] + 0.0722 * rgba[i - 1];
      if (luma < 128) dark++;
      else light++;
    }
  }
  if (!transparent) return null;
  return light > dark ? '#101625' : '#FFFFFF';
}

export async function ideaArtwork(text: string, png: Buffer, colors = slideColors(palettes[0], 1)) {
  const { title, body } = splitIdea(text);
  const layers: OverlayOptions[] = [];
  const heading = title ? await textBlock(title, 58, colors.accent, 146, INNER, true) : null;
  const description = await textBlock(body, 46, colors.text, 350);
  const textHeight = (heading ? heading.info.height + 34 : 0) + description.info.height;
  const available = 1040 - textHeight;
  const shot = await sharp(png).resize(INNER, available - 55, { fit: 'inside' })
    .toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
  let top = Math.round((1300 - textHeight - shot.info.height - 55) / 2);
  const box = { left: Math.round((WIDTH - shot.info.width) / 2), top, width: shot.info.width, height: shot.info.height };
  const { width, height, channels } = shot.info;
  const fill = channels === 4 && illustrationBackdrop(shot.data, width);
  if (fill) {
    // Keep the artwork at its original scale and the motion bounds inside the padding.
    const pad = 16;
    layers.push({ input: svg(`<rect x="${box.left - pad}" y="${top - pad}" width="${width + 2 * pad}"
      height="${height + 2 * pad}" rx="18" fill="${fill}"/>`) });
  }
  layers.push({ input: shot.data, raw: { width, height, channels }, left: box.left, top });
  top += shot.info.height + 55;
  if (heading) {
    layers.push({ input: heading.data, left: INSET, top });
    top += heading.info.height + 34;
  }
  layers.push({ input: description.data, left: INSET, top });
  return { box, layers };
}

export async function renderIdea(text: string, image: FrameImage, source: string,
  index: number, count: number, p: Palette) {
  const colors = slideColors(p, index + 1);
  const { box, layers } = await ideaArtwork(text, image.png, colors);
  if (source.trim()) {
    const credit = await textBlock('via ' + compact(source, 40), 25, colors.muted, 35, 456);
    layers.push({ input: credit.data, left: Math.round(597 - credit.info.width / 2), top: Math.round(1272 - credit.info.height / 2) });
  }
  const number = (n: number) => String(n).padStart(2, '0');
  const jpeg = await encode(background(colors, `
    ${progress(p, colors, index + 1, count + 2)}
    <path d="M72 1200H1008" stroke="${colors.text}" stroke-opacity=".18" stroke-width="2"/>
    <text x="1008" y="1283" text-anchor="end" font-size="30" font-weight="700" fill="${colors.accent}">${number(index + 2)}<tspan fill="${colors.muted}"> / ${number(count + 2)}</tspan></text>`), layers);
  return { jpeg, box };
}

export function telegramHandle() {
  const value = (process.env.TELEGRAM_PUBLIC_URL || process.env.TELEGRAM_CHAT_ID || '').trim();
  const handle = value.match(/^(?:@|https?:\/\/t\.me\/)([a-z][a-z0-9_]{4,31})\/?$/i)?.[1];
  return handle && handle.toLowerCase() !== 'your_channel' ? handle : null;
}

export async function renderClosingCard(count: number, p: Palette) {
  const colors = slideColors(p, count + 1);
  const handle = telegramHandle();
  const heading = handle ? 't.me/' + handle : 'Save this brief';
  // Lay out the handle on one line even at Telegram's maximum username length.
  const title = await sharp({
    text: { text: `<span foreground="${colors.text}">${heading}</span>`, font: 'Arial Bold 112', rgba: true },
  }).resize(INNER, 138, { fit: 'inside', withoutEnlargement: true }).png().toBuffer({ resolveWithObject: true });
  const line = await textBlock(handle
    ? 'Get the next developer brief on Telegram.'
    : 'Share it with a teammate or follow DevBriefAI for the next story.', 46, colors.muted, 182, 820);
  const symbol = handle ? `
    <path d="M348 396L924 170L798 630L592 484Z" fill="${p.fold}"/>
    <path d="M348 396L924 170L536 452Z" fill="${colors.accent}"/>
    <path d="M536 452L924 170L604 508L563 627Z" fill="${p.deep}"/>
    <path d="M563 627L604 508L667 552Z" fill="${p.flare}"/>
    <path d="M604 508L924 170L798 630Z" fill="${p.bright}"/>
    <path d="M604 508L924 170L798 630Z" fill="${p.fold}" opacity=".18"/>` : `
    <g transform="rotate(14 649 410)">
      <path d="M499 194H799V647L649 543L499 647Z" fill="${p.fold}"/>
      <path d="M499 194H799L499 420Z" fill="${colors.accent}"/>
      <path d="M499 420L799 194V286Z" fill="${p.flare}"/>
    </g>`;
  const bg = background(colors, `
    ${progress(p, colors, count + 1, count + 2)}
    <circle cx="644" cy="423" r="262" fill="${p.fold}" opacity=".15"/>
    <g fill="none" stroke-linecap="round">
      <path d="M-54 312C402 306 402 735 168 649C-6 585 218 386 519 565" stroke="${p.flare}" stroke-width="23"/>
      <path d="M-54 346C367 332 359 682 183 620C63 578 235 427 496 592" stroke="${p.fold}" stroke-width="7"/>
    </g>
    ${symbol}
    <text x="72" y="800" font-size="30" font-weight="700" letter-spacing="5" fill="${colors.accent}">${handle ? 'TELEGRAM' : 'KEEP FOR LATER'}</text>`);
  return encode(bg, [
    { input: title.data, left: INSET, top: Math.round(901 - title.info.height / 2) },
    { input: line.data, left: INSET, top: 1010 },
  ]);
}

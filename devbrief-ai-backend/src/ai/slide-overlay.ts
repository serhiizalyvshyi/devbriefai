import sharp from 'sharp';

const WIDTH = 1080;
const HEIGHT = 1920; // TikTok 9:16

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wrapLines(text: string, maxChars: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length <= maxChars) {
      current = next;
      continue;
    }
    if (current) lines.push(current);
    current = word;
    if (lines.length >= maxLines) break;
  }
  if (current && lines.length < maxLines) lines.push(current);
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) {
    const last = lines[maxLines - 1];
    lines[maxLines - 1] = `${last.replace(/\s+\S*$/, '').trimEnd()}…`;
  }
  return lines;
}

function buildOverlaySvg(headline: string, subtext?: string): Buffer {
  const headlineLines = wrapLines(headline, 22, 4);
  const subLines = subtext ? wrapLines(subtext, 36, 3) : [];
  const headlineStartY = 640;
  const lineHeight = 92;
  const subStartY = headlineStartY + headlineLines.length * lineHeight + 48;

  const headlineTspans = headlineLines
    .map((line, i) => {
      const y = headlineStartY + i * lineHeight;
      return `<tspan x="540" y="${y}">${escapeXml(line)}</tspan>`;
    })
    .join('');

  const subTspans = subLines
    .map((line, i) => {
      const y = subStartY + i * 52;
      return `<tspan x="540" y="${y}">${escapeXml(line)}</tspan>`;
    })
    .join('');

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="veil" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#000" stop-opacity="0.35"/>
      <stop offset="40%" stop-color="#000" stop-opacity="0.55"/>
      <stop offset="100%" stop-color="#000" stop-opacity="0.72"/>
    </linearGradient>
  </defs>
  <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#veil)"/>
  <text
    fill="#ffffff"
    font-family="DejaVu Sans, Noto Sans, Arial, Helvetica, sans-serif"
    font-size="78"
    font-weight="700"
    text-anchor="middle"
    letter-spacing="-0.5"
  >${headlineTspans}</text>
  ${
    subTspans
      ? `<text
    fill="#f3f4f6"
    font-family="DejaVu Sans, Noto Sans, Arial, Helvetica, sans-serif"
    font-size="40"
    font-weight="500"
    text-anchor="middle"
  >${subTspans}</text>`
      : ''
  }
</svg>`;

  return Buffer.from(svg);
}

/** Fit background to 9:16 and burn sharp overlay text onto it. */
export async function renderTikTokSlide(
  background: Buffer,
  headline: string,
  subtext?: string,
): Promise<Buffer> {
  const base = await sharp(background)
    .rotate()
    .resize(WIDTH, HEIGHT, { fit: 'cover', position: 'centre' })
    .png()
    .toBuffer();

  const overlay = await sharp(buildOverlaySvg(headline, subtext)).png().toBuffer();

  return sharp(base)
    .composite([{ input: overlay, top: 0, left: 0 }])
    .jpeg({ quality: 90, mozjpeg: true })
    .toBuffer();
}

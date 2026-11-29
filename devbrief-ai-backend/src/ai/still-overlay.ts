import { readFileSync } from 'fs';
import { join } from 'path';
import opentype, { type Font } from 'opentype.js';
import sharp from 'sharp';
import { normalizeAsciiDashes } from '../common/ascii-dashes';

/**
 * Still HUD typography rules (computer-game style — always):
 * 1. Pixel font only: Press Start 2P (paths via opentype — sharp cannot load TTF in SVG)
 * 2. Brand line: large mascot cyan + hard black letter outline (no plate)
 * 3. Topic line: large cream + hard black letter outline (no plate), UPPERCASE
 * 4. No publication chips; no underlay/plate behind either line
 *
 * Palette sampled from approved DevBrief mascots (cyan + orange accents).
 */
const HUD_CYAN = '#3BC1D6';
const HUD_CREAM = '#F7FBFD';
const HUD_SHADOW = '#000000';

let cachedPixelFont: Font | null = null;

function loadPixelFont(): Font {
  if (cachedPixelFont) return cachedPixelFont;
  const fontPath = join(process.cwd(), 'assets', 'fonts', 'PressStart2P-Regular.ttf');
  const file = readFileSync(fontPath);
  const font = opentype.parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
  cachedPixelFont = font;
  return font;
}

function pixelTextPath(text: string, centerX: number, baselineY: number, fontSize: number): string {
  const font = loadPixelFont();
  const width = font.getAdvanceWidth(text, fontSize);
  const startX = Math.round(centerX - width / 2);
  return font.getPath(text, startX, Math.round(baselineY), fontSize).toPathData(1);
}

/** Thick black border on every letter — no plate, readable on any background. */
function outlinedPixelText(
  text: string,
  centerX: number,
  baselineY: number,
  fontSize: number,
  fill: string,
): string {
  const o = Math.max(4, Math.round(fontSize * 0.16));
  const offsets: Array<[number, number]> = [
    [-o, 0],
    [o, 0],
    [0, -o],
    [0, o],
    [-o, -o],
    [o, -o],
    [-o, o],
    [o, o],
    [-o * 2, 0],
    [o * 2, 0],
    [0, -o * 2],
    [0, o * 2],
    [-o * 2, -o],
    [o * 2, -o],
    [-o * 2, o],
    [o * 2, o],
    [-o, -o * 2],
    [o, -o * 2],
    [-o, o * 2],
    [o, o * 2],
  ];
  const outline = offsets
    .map(
      ([dx, dy]) =>
        `<path d="${pixelTextPath(text, centerX + dx, baselineY + dy, fontSize)}" fill="${HUD_SHADOW}"/>`,
    )
    .join('\n  ');
  return `${outline}
  <path d="${pixelTextPath(text, centerX, baselineY, fontSize)}" fill="${fill}"/>`;
}

/** Longest-first so multi-word brands match before shorter aliases. */
const TECH_BRANDS = [
  'Hugging Face',
  'Amazon Web Services',
  'Google Cloud',
  'GitHub Copilot',
  'Visual Studio',
  'Stack Overflow',
  'Intel Corporation',
  'Apple Silicon',
  'React Native',
  'Tailwind CSS',
  'TypeScript',
  'JavaScript',
  'Cloudflare',
  'Chromium',
  'Chrome',
  'Netflix',
  'Microsoft',
  'Kubernetes',
  'PostgreSQL',
  'MongoDB',
  'DeepMind',
  'Anthropic',
  'Stability',
  'Midjourney',
  'Perplexity',
  'Databricks',
  'Snowflake',
  'HashiCorp',
  'JetBrains',
  'PyTorch',
  'TensorFlow',
  'Next.js',
  'Node.js',
  'Vue.js',
  'Nuxt.js',
  'OpenAI',
  'ChatGPT',
  'Claude',
  'Gemini',
  'Copilot',
  'GitHub',
  'GitLab',
  'Bitbucket',
  'Vercel',
  'Netlify',
  'Heroku',
  'Docker',
  'Nvidia',
  'NVIDIA',
  'Intel',
  'AMD',
  'Apple',
  'Google',
  'Amazon',
  'AWS',
  'Azure',
  'Meta',
  'Stripe',
  'Shopify',
  'Salesforce',
  'Oracle',
  'IBM',
  'Samsung',
  'Sony',
  'Ubuntu',
  'Linux',
  'Windows',
  'Android',
  'iOS',
  'macOS',
  'Swift',
  'Kotlin',
  'Rust',
  'Python',
  'Django',
  'Laravel',
  'Rails',
  'Spring',
  'Redis',
  'Kafka',
  'Grafana',
  'Sentry',
  'Figma',
  'Twilio',
  'Supabase',
  'Firebase',
  'Prisma',
  'GraphQL',
  'Webpack',
  'Vite',
  'Deno',
  'Bun',
  'React',
  'Angular',
  'Svelte',
  'Astro',
  'Remix',
  'Electron',
  'Unity',
  'Unreal',
  'Devin',
  'Cursor',
  'HTML',
  'CSS',
].sort((a, b) => b.length - a.length);

const BRAND_PATTERN = new RegExp(
  `\\b(?:${TECH_BRANDS.map((b) => b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`,
  'gi',
);

const WEAK_HEADLINE =
  /^(news|update|updates|breaking|today|dev news|tech news|tech update|latest|headline)$/i;

type HeadlineSpan = { text: string; brand: boolean };

/** Split a line into brand / non-brand spans for accent coloring. */
export function splitHeadlineBrandSpans(line: string): HeadlineSpan[] {
  if (!line) return [];
  const spans: HeadlineSpan[] = [];
  let last = 0;
  const re = new RegExp(BRAND_PATTERN.source, 'gi');
  let match: RegExpExecArray | null;
  while ((match = re.exec(line)) !== null) {
    if (match.index > last) {
      spans.push({ text: line.slice(last, match.index), brand: false });
    }
    spans.push({ text: match[0], brand: true });
    last = match.index + match[0].length;
  }
  if (last < line.length) spans.push({ text: line.slice(last), brand: false });
  return spans.length ? spans : [{ text: line, brand: false }];
}

export function extractFirstBrand(...parts: Array<string | null | undefined>): string | null {
  const corpus = parts.filter(Boolean).join(' ');
  if (!corpus.trim()) return null;
  const re = new RegExp(BRAND_PATTERN.source, 'gi');
  const match = re.exec(corpus);
  if (!match?.[0]) return null;
  const raw = match[0];
  // Prefer canonical casing from the list when possible.
  const canonical = TECH_BRANDS.find((b) => b.toLowerCase() === raw.toLowerCase());
  return canonical || raw;
}

function headlineHasBrand(text: string): boolean {
  return splitHeadlineBrandSpans(text).some((span) => span.brand);
}

function isWeakHeadline(text: string): boolean {
  const t = text.trim();
  if (!t) return true;
  if (WEAK_HEADLINE.test(t)) return true;
  const words = t.split(/\s+/).filter(Boolean);
  return words.length < 2;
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
  if (lines.length === maxLines) {
    const used = lines.join(' ');
    const full = words.join(' ');
    if (full.length > used.length) {
      const last = lines[maxLines - 1];
      lines[maxLines - 1] = `${last.replace(/\s+\S*$/, '').trimEnd() || last.slice(0, Math.max(1, last.length - 1))}…`;
    }
  }
  return lines.filter(Boolean);
}

/** Short 3-6 word hook from raw text (title or LLM headline). */
export function formatTopicHeadline(title: string): string {
  const cleaned = normalizeAsciiDashes(title || '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'Dev news';

  // Prefer the lead clause (before dash / colon tails), keep brand-bearing start.
  const withoutTrail = cleaned
    .replace(/\s*[-|:]\s*.*$/, '')
    .replace(/\s*\(.*?\)\s*$/g, '')
    .trim();
  const base = withoutTrail.length >= 8 ? withoutTrail : cleaned;
  const words = base.split(/\s+/).filter(Boolean).slice(0, 6);
  let line = words.join(' ');
  if (line.length > 42) {
    line = `${line.slice(0, 41).replace(/\s+\S*$/, '').trimEnd()}…`;
  }
  return line || 'Dev news';
}

/**
 * Pick a crisp on-image headline that includes the article's main brand when present.
 * Prefers LLM hook only when it is specific and already names the brand (or article has none).
 */
export function resolveStillHeadline(opts: {
  imageHeadline?: string | null;
  articleTitle?: string | null;
  articleSummary?: string | null;
}): string {
  const title = (opts.articleTitle || '').trim();
  const summary = (opts.articleSummary || '').trim();
  const fromTitle = formatTopicHeadline(title || 'Dev news');
  const brand = extractFirstBrand(title, summary, opts.imageHeadline);

  let candidate = formatTopicHeadline((opts.imageHeadline || '').trim());
  if (isWeakHeadline(candidate) || (brand && !headlineHasBrand(candidate) && headlineHasBrand(fromTitle))) {
    candidate = fromTitle;
  }

  if (brand && !headlineHasBrand(candidate)) {
    const rest = candidate
      .replace(new RegExp(`^${brand}\\b[\\s:-]*`, 'i'), '')
      .trim();
    candidate = formatTopicHeadline(rest ? `${brand} ${rest}` : `${brand} update`);
  }

  return normalizeAsciiDashes(candidate);
}

function splitHudLines(topicHeadline: string): { brandLine: string | null; topicLine: string } {
  const headline = normalizeAsciiDashes(topicHeadline);
  const brand = extractFirstBrand(headline);
  if (!brand) {
    return { brandLine: null, topicLine: headline.trim().toUpperCase() };
  }
  const escaped = brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const rest = headline.replace(new RegExp(`^${escaped}\\b[\\s:-]*`, 'i'), '').trim();
  const topic = (rest || headline).replace(new RegExp(escaped, 'ig'), '').replace(/\s+/g, ' ').trim();
  return {
    brandLine: `${brand.toUpperCase()}:`,
    topicLine: (topic || rest || 'UPDATE').toUpperCase(),
  };
}

function buildStillOverlaySvg(width: number, height: number, topicHeadline: string): Buffer {
  let { brandLine, topicLine } = splitHudLines(topicHeadline);
  // No known brand: still use the large cyan line so HUD never collapses to tiny plain text.
  if (!brandLine && topicLine) {
    const words = topicLine.split(/\s+/).filter(Boolean);
    if (words.length <= 2) {
      brandLine = words.join(' ');
      topicLine = '';
    } else {
      brandLine = `${words[0]}:`;
      topicLine = words.slice(1).join(' ');
    }
  }

  // Large pixel HUD — no plates; readability comes from letter outlines.
  const brandSize = width >= 1200 ? 72 : width >= 900 ? 60 : 48;
  const topicSize = width >= 1200 ? 42 : width >= 900 ? 36 : 30;
  // Pixel fonts are wide — keep topic short enough to fit at this size.
  const topicWrapped = topicLine
    ? wrapLines(topicLine, width >= 1200 ? 16 : width >= 900 ? 14 : 11, 2)
    : [];
  const gap = Math.round(brandSize * 0.55);
  const topicLineHeight = Math.round(topicSize * 1.55);
  const cx = width / 2;
  const topY = Math.round(height * 0.06);
  const brandBaseline = topY + brandSize;
  const topicFirstBaseline = brandBaseline + gap + topicSize;

  const brandBlock = brandLine
    ? outlinedPixelText(brandLine, cx, brandBaseline, brandSize, HUD_CYAN)
    : '';

  const topicSvg = topicWrapped
    .map((line, i) => {
      const y = topicFirstBaseline + i * topicLineHeight;
      return outlinedPixelText(line, cx, y, topicSize, HUD_CREAM);
    })
    .join('\n  ');

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
  ${brandBlock}
  ${topicSvg}
</svg>`;

  return Buffer.from(svg);
}

/** Burn crisp topic headline onto a still (IG/Threads/Telegram). No source chip. */
export async function renderStillWithSourceBadge(
  image: Buffer,
  _sourceName: string,
  _articleUrl?: string | null,
  topicHeadline?: string | null,
  articleTitle?: string | null,
  articleSummary?: string | null,
): Promise<Buffer> {
  const headline = resolveStillHeadline({
    imageHeadline: topicHeadline,
    articleTitle: articleTitle || topicHeadline,
    articleSummary,
  });
  const meta = await sharp(image).rotate().metadata();
  const width = meta.width || 1024;
  const height = meta.height || 1024;

  const base = await sharp(image).rotate().png().toBuffer();
  // Render HUD at 2x then nearest-neighbor downscale for cleaner pixel edges.
  const overlayHi = await sharp(buildStillOverlaySvg(width * 2, height * 2, headline))
    .png()
    .toBuffer();
  const overlay = await sharp(overlayHi)
    .resize(width, height, { kernel: sharp.kernel.nearest })
    .png()
    .toBuffer();

  return sharp(base)
    .composite([{ input: overlay, top: 0, left: 0 }])
    .png()
    .toBuffer();
}

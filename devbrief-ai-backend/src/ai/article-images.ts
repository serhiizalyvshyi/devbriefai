import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import axios from 'axios';
import { DomUtils, parseDocument } from 'htmlparser2';
import ipaddr from 'ipaddr.js';
import sharp from 'sharp';
import { detectBrands } from './cover-brands';
import { MAX_ARTICLE_SLIDES, MAX_IMAGE_CANDIDATES } from './instagram-limits';

type Candidate = { url: string; description: string; context?: string; articleBrands?: string[] };
export type ArticleImage = Candidate & { png: Buffer };
export const MIN_ARTICLE_IMAGES = 2;

export function publicAddress(address: string) {
  const ip = ipaddr.parse(address);
  // IPv6 global unicast addresses are in 2000::/3.
  return ip.range() === 'unicast' && (ip.kind() === 'ipv4' || (ip.toByteArray()[0] & 0xe0) === 0x20);
}

// Resolve inside the socket lookup so a second DNS answer cannot bypass the check.
export async function publicLookup(host: string) {
  const addresses = await lookup(host, { all: true });
  const match = addresses.find(({ address }) => publicAddress(address));
  if (!match) throw new Error('No public address');
  return { address: match.address, family: match.family as 4 | 6 };
}

function publicUrl(raw: string, base?: string) {
  const url = new URL(raw, base);
  if (!['http:', 'https:'].includes(url.protocol) || url.port || url.username || url.password ||
      isIP(url.hostname.replace(/^\[|\]$/g, ''))) {
    throw new Error('Unsupported article URL');
  }
  url.hash = '';
  return url;
}

async function download(raw: string, image: boolean, deadline: AbortSignal) {
  let url = publicUrl(raw);
  const signal = AbortSignal.any([deadline, AbortSignal.timeout(5000)]);
  for (let hop = 0; hop <= 3; hop++) {
    const response = await axios.get<Buffer>(url.href, {
      responseType: 'arraybuffer',
      headers: {
        'User-Agent': 'DevBrief-AI/1.0',
        Accept: image ? 'image/avif,image/webp,image/png,image/jpeg,image/gif' : 'text/html',
      },
      signal,
      lookup: publicLookup,
      proxy: false,
      httpAgent: false,
      httpsAgent: false,
      maxRedirects: 0,
      maxContentLength: (image ? 6 : 2) * 1024 * 1024,
      validateStatus: status => status === 200 || [301, 302, 303, 307, 308].includes(status),
    });
    if (response.status === 200) {
      const mime = String(response.headers['content-type']).split(';')[0].toLowerCase();
      // Some figure CDNs serve binary data. prepareArticleImage verifies the signature and decoded type.
      if (image ? !/^(?:image\/(png|jpeg|webp|gif|avif)|application\/octet-stream)$/.test(mime) : mime !== 'text/html') {
        throw new Error('Unexpected media type');
      }
      return { data: response.data, url: url.href };
    }
    if (!response.headers.location) break;
    url = publicUrl(response.headers.location, url.href);
  }
  throw new Error('Invalid redirect');
}

const DECORATION = /(?:^|[\W_])(avatar|author|logo|icon|emoji|advert|ads?|sponsor|pixel|tracking|social|related|recommendations|newsletter|placeholder|comments?|cover|headshot|blogfeatured|thumbnail)(?:$|[\W_])/i;

function bestSrcset(value = '') {
  if (value.startsWith('data:')) return;
  return value.split(/(?<=\d[wx]),\s*|,\s+/).map(item => {
    const [url, size] = item.trim().split(/\s+/);
    return { url, size: parseFloat(size) || 1 };
  }).sort((a, b) => b.size - a.size)[0]?.url;
}

export function extractCandidates(html: string, base: string): Candidate[] {
  const doc = parseDocument(html);
  // Some blogs use <article> for sidebar cards and a separate div for the story itself.
  const root = DomUtils.findOne(el => ['div', 'section'].includes(el.name) &&
      /(?:^|\s)(?:blog-content|post-content|entry-content)(?:\s|$)/.test(el.attribs.class || ''), doc) ??
    DomUtils.findOne(el => el.name === 'article', doc) ??
    DomUtils.findOne(el => el.name === 'main', doc) ?? doc;
  const candidates = new Map<string, Candidate>();
  function add(raw: string | undefined, description: string, context: string) {
    if (!raw || raw.startsWith('data:')) return;
    try {
      const url = publicUrl(raw, base);
      if (DECORATION.test(url.pathname) || /\.svg$/i.test(url.pathname)) return;
      if (!candidates.has(url.href)) {
        candidates.set(url.href, {
          url: url.href,
          description: description.trim().replace(/\s+/g, ' ').slice(0, 300),
          context,
        });
      }
    } catch { /* Skip malformed image links. */ }
  }

  const passages: string[] = [];
  let context = '';
  for (const img of DomUtils.findAll(el => ['img', 'h1', 'h2', 'h3', 'p', 'li', 'figcaption'].includes(el.name), root)) {
    const isImage = img.name === 'img';
    const a = img.attribs;
    if (isImage && (candidates.size >= MAX_IMAGE_CANDIDATES || +a.width < 250 || +a.height < 140 || a['aria-hidden'] === 'true')) continue;
    let caption = '';
    let skip = false;
    for (let el = img; el; ) {
      const classes = (el.attribs.class || '').replace(/\b(?:has-post-thumbnail|object-cover)\b/g, '')
        .split(/\s+/).filter(name => !name.includes('[')).join(' ');
      if (['nav', 'aside', 'footer', 'noscript'].includes(el.name) || (isImage && el.name === 'header') ||
          /(?:^|[\W_])(banner|hero|featured-image|more-posts|sidebar|read-next|promo|byline|post-card|post-list|recirculation|preferred-source-badge|rounded-full)(?:$|[\W_])/i.test(classes) ||
          (el.name === 'a' && el.attribs.href && DomUtils.textContent(el).trim().length > 20) ||
          (el !== root && DECORATION.test([classes, el.attribs.id].join(' ')))) {
        skip = true;
        break;
      }
      if (isImage && el.name === 'figure') {
        const label = DomUtils.findOne(node => node.name === 'figcaption', el);
        if (label) caption = DomUtils.textContent(label);
      }
      if (el === root || el.parent?.type !== 'tag') break;
      el = el.parent;
    }
    if (skip) continue;
    if (!isImage) {
      const passage = DomUtils.textContent(img).trim().replace(/\s+/g, ' ');
      if (passage) {
        passages.push(passage);
        if (img.name !== 'figcaption') context = passage.slice(0, 400);
      }
      continue;
    }
    if (DECORATION.test(a.alt || '') ||
        /\b(?:mascot|quote card|text card reading|quote from|portrait of)\b/i.test(a.alt || '')) continue;
    const picture = img.parent?.type === 'tag' && img.parent.name === 'picture' ? img.parent : null;
    const source = picture && DomUtils.findOne(el => el.name === 'source', picture);
    const src = bestSrcset(a['data-srcset'] || a.srcset || source?.attribs.srcset) ||
      a['data-src'] || a['data-original'] || a.src;
    if (/(?:^|[\W_])(?:hero|section|banner|rocket-android)(?:$|[\W_])/i.test(src || '')) continue;
    add(src, [...new Set([a.alt, a.title, caption].filter(Boolean))].join(' '), context);
  }
  const articleBrands = detectBrands(passages.join('\n'), ...[...candidates.values()].map(item => item.description));
  return [...candidates.values()].map(candidate => ({ ...candidate, articleBrands }));
}

async function decodeArticleImage(data: Buffer) {
  // Only decode raster formats. Restrict the decoded area as well as the wire size.
  const signature = data.toString('latin1', 0, 12);
  if (!/^(\x89PNG\r\n\x1a\n|\xff\xd8\xff|GIF8[79]a|RIFF.{4}WEBP|.{4}ftypavi[fs])/s.test(signature)) return;
  const image = sharp(data, { limitInputPixels: 20_000_000 });
  const { width, height, format } = await image.metadata();
  if (!['png', 'jpeg', 'webp', 'gif', 'heif'].includes(format) ||
      width < 480 || height < 240 || width / height > 4 || height / width > 2) return;
  return image.rotate().resize(1000, 890, { fit: 'inside', withoutEnlargement: true }).png().toBuffer();
}

// Downloads can overlap, but decoding several 20-megapixel inputs can exhaust the instance.
let decodeQueue: Promise<unknown> = Promise.resolve();

export function prepareArticleImage(data: Buffer, deadline?: AbortSignal) {
  const decoded = decodeQueue.then(() => {
    deadline?.throwIfAborted();
    return decodeArticleImage(data);
  });
  decodeQueue = decoded.catch(() => {});
  return decoded;
}

async function fetchArticleImages(articleUrl: string): Promise<ArticleImage[]> {
  const deadline = AbortSignal.timeout(10000);
  const page = await download(articleUrl, false, deadline);
  const candidates = extractCandidates(page.data.toString('utf8'), page.url);
  const images: ArticleImage[] = [];
  for (let i = 0; i < candidates.length && !deadline.aborted && images.length < MAX_ARTICLE_SLIDES; i += 3) {
    const batch = await Promise.allSettled(candidates.slice(i, i + 3).map(async candidate => {
      const { data } = await download(candidate.url, true, deadline);
      const png = await prepareArticleImage(data, deadline);
      return png && { ...candidate, png };
    }));
    for (const result of batch) {
      if (result.status !== 'fulfilled' || !result.value) continue;
      const image = result.value;
      if (!images.some(other => other.png.equals(image.png))) images.push(image);
    }
  }
  return images.slice(0, MAX_ARTICLE_SLIDES);
}

// Reuse the exact images checked in the queue during generation. Limit both memory and age.
const cache = new Map<string, { images: ArticleImage[]; expires: number; bytes: number }>();
const pending = new Map<string, Promise<ArticleImage[]>>();
let cacheBytes = 0;
export async function loadArticleImages(url: string): Promise<ArticleImage[]> {
  const hit = cache.get(url);
  if (hit && hit.expires > Date.now()) return hit.images;
  const request = pending.get(url);
  if (request) return request;
  const fetch = cacheArticleImages(url).finally(() => pending.delete(url));
  pending.set(url, fetch);
  return fetch;
}

async function cacheArticleImages(url: string) {
  const images = await fetchArticleImages(url);
  const bytes = images.reduce((size, image) => size + image.png.length, 0);
  const previous = cache.get(url);
  if (previous) cacheBytes -= previous.bytes;
  cache.delete(url);
  cache.set(url, { images, bytes, expires: Date.now() + 15 * 60_000 });
  cacheBytes += bytes;
  for (const [key, entry] of cache) {
    if (cacheBytes <= 24 * 1024 * 1024 && cache.size <= 80) break;
    cache.delete(key);
    cacheBytes -= entry.bytes;
  }
  return images;
}

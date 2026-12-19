import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { UnprocessableEntityException } from '@nestjs/common';
import { loadArticleImages, MIN_ARTICLE_IMAGES, type ArticleImage } from './article-images';
import { bestParagraph, matchArticleImages, type FrameImage } from './article-image-selection';
import type { StillDuo, StillDuoSlide } from './still-duo';
import { detectBrands } from './cover-brands';
import { carouselPalette, renderInstagramCover, renderIdea, renderClosingCard, slideParagraphs } from './still-text-frame';

const directory = join(process.cwd(), 'uploads', 'generated');

export class NoArticleVisuals extends UnprocessableEntityException {
  constructor() {
    super('Instagram needs at least two distinct article illustrations matching different points. Choose another article or generate for other platforms.');
  }
}

export async function requireArticleImages(url: string) {
  const images = await loadArticleImages(url).catch(() => []);
  if (images.length < MIN_ARTICLE_IMAGES) throw new NoArticleVisuals();
  return images;
}

async function restoreImages(duo: StillDuo | null, paragraphs: string[]) {
  const images: FrameImage[] = [];
  const used = new Set<number>();
  // Reserve unchanged paragraphs first, even if the editor reordered the caption.
  const illustrations = (duo?.slides ?? []).flatMap(slide => slide.illustration ?? [])
    .sort((a, b) => Number(paragraphs.includes(b.anchor)) - Number(paragraphs.includes(a.anchor)));
  for (const illustration of illustrations) {
    const { file, description, anchor } = illustration;
    // Only read normalized PNGs created by this renderer, never remote URLs on save.
    if (!/^article-[a-f0-9]{64}\.png$/.test(file)) continue;
    const png = await readFile(join(directory, file)).catch(() => null);
    if (!png) continue;
    const exact = paragraphs[illustration.paragraph] === anchor ?
      illustration.paragraph : paragraphs.indexOf(anchor);
    const paragraph = exact >= 0 && !used.has(exact) ? exact :
      bestParagraph(anchor + ' ' + description, paragraphs, used);
    if (paragraph < 0) continue;
    used.add(paragraph);
    images.push({ png, description, paragraph, motion: illustration.motion });
  }
  return images;
}

export async function createInstagramCarousel(options: {
  id: string;
  content: string;
  headline: string;
  articleTitle?: string;
  summary?: string | null;
  source: string;
  articleUrl?: string;
  candidates?: ArticleImage[];
  existing?: StillDuo | null;
}): Promise<StillDuo> {
  const { id, content, headline, source, articleUrl, existing } = options;
  const paragraphs = slideParagraphs(content);
  if (!paragraphs.length) paragraphs.push(headline || 'Developer news');
  const candidates = articleUrl ? options.candidates ?? await requireArticleImages(articleUrl) : undefined;
  const matches = candidates
    ? await matchArticleImages(candidates, paragraphs)
    : await restoreImages(existing ?? null, paragraphs);
  const images = matches.filter((image, i) => matches.findIndex(other => other.png.equals(image.png)) === i)
    .sort((a, b) => a.paragraph - b.paragraph);
  if (images.length < MIN_ARTICLE_IMAGES) throw new NoArticleVisuals();

  await mkdir(directory, { recursive: true });
  const port = process.env.API_PORT || '4000';
  const base = (process.env.PUBLIC_API_URL || 'http://localhost:' + port).replace(/\/$/, '');
  const version = Date.now();
  async function save(key: string, buffer: Buffer) {
    const name = `${id}-${key}-${version}.jpg`;
    await writeFile(join(directory, name), buffer);
    return `${base}/uploads/generated/${name}`;
  }

  const palette = carouselPalette(options.articleTitle || headline);
  const articleBrands = candidates ? candidates[0]?.articleBrands ?? [] : existing?.articleBrands ?? [];
  const brands = [
    ...detectBrands(headline, options.articleTitle ?? '', options.summary ?? '', ...paragraphs),
    ...articleBrands, ...detectBrands(source),
  ];
  const cover = await renderInstagramCover(headline || paragraphs[0], brands, palette, images.length + 2);
  const hero = await save('cover', cover);
  const slides: StillDuo['slides'] = [{ role: 'hero', imageUrl: hero }];
  for (const [i, image] of images.entries()) {
    const { png, description, paragraph } = image;
    const frame = await renderIdea(paragraphs[paragraph], image, source, i, images.length, palette);
    const slide: StillDuoSlide = {
      role: 'textFrame', imageUrl: await save(`frame-${i + 1}`, frame.jpeg), page: i + 1,
    };
    const file = 'article-' + createHash('sha256').update(png).digest('hex') + '.png';
    if (articleUrl) await writeFile(join(directory, file), png);
    slide.illustration = {
      file, paragraph, description, anchor: paragraphs[paragraph], box: frame.box,
      ...(image.motion ? { motion: image.motion } : {}),
    };
    slides.push(slide);
  }
  const closing = await renderClosingCard(images.length, palette);
  slides.push({ role: 'cta', imageUrl: await save('follow', closing) });
  return { kind: 'STILL_DUO', slides, articleBrands };
}

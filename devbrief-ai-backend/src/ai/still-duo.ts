import type { IllustrationMotion } from './slide-motion';
import { storedAudio, type ReelAudio } from '../publishers/instagram/instagram-audio';

export type InstagramFormat = 'photos' | 'videos' | 'reel';
export type ArtworkBox = { left: number; top: number; width: number; height: number };

/** A cached illustration and the passage it was paired with before caption edits. */
export type SavedIllustration = {
  file: string;
  description: string;
  anchor: string;
  paragraph: number;
  box?: ArtworkBox;
  motion?: IllustrationMotion;
};

export type StillDuoSlide = {
  role: 'hero' | 'textFrame' | 'cta';
  imageUrl: string;
  videoUrl?: string;
  /** 1-based page index for textFrame slides when paginated. */
  page?: number;
  illustration?: SavedIllustration;
};

export type StillDuo = {
  kind: 'STILL_DUO';
  slides: StillDuoSlide[];
  format?: InstagramFormat;
  reelUrl?: string;
  reelAudio?: ReelAudio;
  /** Mentions from the article body, retained when editing offline. */
  articleBrands?: string[];
};

export function parseStillDuo(value: unknown): StillDuo | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  if (String(row.kind || '') !== 'STILL_DUO') return null;
  if (!Array.isArray(row.slides) || row.slides.length < 2) return null;

  const slides: StillDuoSlide[] = [];
  for (const slide of row.slides) {
    if (!slide || typeof slide !== 'object') continue;
    const item = slide as Record<string, unknown>;
    const role = String(item.role || '');
    const imageUrl = String(item.imageUrl || '').trim();
    if ((role !== 'hero' && role !== 'textFrame' && role !== 'cta') || !imageUrl) continue;
    const page = Number(item.page);
    const illustration = item.illustration as Partial<SavedIllustration> | undefined;
    slides.push({
      role,
      imageUrl,
      ...(typeof item.videoUrl === 'string' ? { videoUrl: item.videoUrl } : {}),
      ...(role === 'textFrame' && Number.isFinite(page) && page > 0 ? { page } : {}),
      ...(role === 'textFrame' && typeof illustration?.file === 'string' &&
        /^article-[a-f0-9]{64}\.png$/.test(illustration.file) &&
        typeof illustration.anchor === 'string' && typeof illustration.description === 'string' &&
        Number.isInteger(illustration.paragraph)
        ? { illustration: illustration as SavedIllustration } : {}),
    });
  }
  if (!slides.some((s) => s.role === 'hero') || !slides.some((s) => s.role === 'textFrame')) {
    return null;
  }
  const reelAudio = storedAudio(row.reelAudio);
  return {
    kind: 'STILL_DUO', slides,
    ...(reelAudio ? { reelAudio } : {}),
    ...(row.format === 'videos' || row.format === 'reel' || row.format === 'photos' ? { format: row.format } : {}),
    ...(typeof row.reelUrl === 'string' ? { reelUrl: row.reelUrl } : {}),
    ...(Array.isArray(row.articleBrands) ? {
      articleBrands: row.articleBrands.filter((id): id is string => typeof id === 'string'),
    } : {}),
  };
}

export function stillDuoImageUrls(duo: StillDuo | null | undefined): string[] {
  if (!duo?.slides?.length) return [];
  const hero = duo.slides.find((s) => s.role === 'hero')?.imageUrl;
  const frames = duo.slides
    .filter((s) => s.role === 'textFrame')
    .sort((a, b) => (a.page || 0) - (b.page || 0))
    .map((s) => s.imageUrl);
  const closing = duo.slides.find(s => s.role === 'cta')?.imageUrl;
  return [hero, ...frames, closing].filter((url): url is string => Boolean(url));
}

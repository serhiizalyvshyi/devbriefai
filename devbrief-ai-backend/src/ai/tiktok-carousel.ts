export const TIKTOK_SLIDE_COUNT = 5;

export type TikTokSlide = {
  headline: string;
  subtext?: string;
  imagePrompt: string;
  imageUrl?: string;
};

export type TikTokCarousel = {
  slides: TikTokSlide[];
};

export function parseTikTokCarousel(value: unknown): TikTokCarousel | null {
  if (!value || typeof value !== 'object') return null;
  const slides = (value as { slides?: unknown }).slides;
  if (!Array.isArray(slides) || !slides.length) return null;

  const normalized: TikTokSlide[] = [];
  for (const slide of slides) {
    if (!slide || typeof slide !== 'object') continue;
    const row = slide as Record<string, unknown>;
    const headline = String(row.headline || '').trim();
    if (!headline) continue;
    const item: TikTokSlide = {
      headline,
      imagePrompt: String(row.imagePrompt || '').trim(),
    };
    const subtext = String(row.subtext || '').trim();
    if (subtext) item.subtext = subtext;
    const imageUrl = String(row.imageUrl || '').trim();
    if (imageUrl) item.imageUrl = imageUrl;
    normalized.push(item);
  }

  return normalized.length ? { slides: normalized } : null;
}

export function carouselImageUrls(carousel: TikTokCarousel | null | undefined): string[] {
  if (!carousel?.slides?.length) return [];
  return carousel.slides.map((s) => s.imageUrl).filter((url): url is string => Boolean(url));
}

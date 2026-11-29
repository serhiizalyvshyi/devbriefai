/** Instagram stills: hero scene + one or more tech-frame text cards. */

export type StillDuoSlide = {
  role: 'hero' | 'textFrame';
  imageUrl: string;
  /** 1-based page index for textFrame slides when paginated. */
  page?: number;
};

export type StillDuo = {
  kind: 'STILL_DUO';
  slides: StillDuoSlide[];
};

export function parseStillDuo(value: unknown): StillDuo | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as { kind?: unknown; slides?: unknown };
  if (String(row.kind || '') !== 'STILL_DUO') return null;
  if (!Array.isArray(row.slides) || row.slides.length < 2) return null;

  const slides: StillDuoSlide[] = [];
  for (const slide of row.slides) {
    if (!slide || typeof slide !== 'object') continue;
    const item = slide as Record<string, unknown>;
    const role = String(item.role || '');
    const imageUrl = String(item.imageUrl || '').trim();
    if ((role !== 'hero' && role !== 'textFrame') || !imageUrl) continue;
    const page = Number(item.page);
    slides.push({
      role,
      imageUrl,
      ...(role === 'textFrame' && Number.isFinite(page) && page > 0 ? { page } : {}),
    });
  }
  if (!slides.some((s) => s.role === 'hero') || !slides.some((s) => s.role === 'textFrame')) {
    return null;
  }
  return { kind: 'STILL_DUO', slides };
}

export function stillDuoImageUrls(duo: StillDuo | null | undefined): string[] {
  if (!duo?.slides?.length) return [];
  const hero = duo.slides.find((s) => s.role === 'hero')?.imageUrl;
  const frames = duo.slides
    .filter((s) => s.role === 'textFrame')
    .sort((a, b) => (a.page || 0) - (b.page || 0))
    .map((s) => s.imageUrl);
  return [hero, ...frames].filter((url): url is string => Boolean(url));
}

export function buildStillDuo(heroUrl: string, textFrameUrls: string | string[]): StillDuo {
  const urls = (Array.isArray(textFrameUrls) ? textFrameUrls : [textFrameUrls]).filter(Boolean);
  const slides: StillDuoSlide[] = [{ role: 'hero', imageUrl: heroUrl }];
  urls.forEach((imageUrl, index) => {
    slides.push({
      role: 'textFrame',
      imageUrl,
      page: index + 1,
    });
  });
  return { kind: 'STILL_DUO', slides };
}

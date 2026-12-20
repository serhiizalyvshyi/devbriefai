import type { PostPlatform } from '@/lib/types';

export const PLATFORM_PREFS_KEY = 'devbrief-selected-platforms';

const ALL: PostPlatform[] = ['TELEGRAM', 'THREADS', 'INSTAGRAM', 'TIKTOK'];
const DEFAULT_SELECTED: PostPlatform[] = ['TELEGRAM', 'THREADS', 'INSTAGRAM'];

export function readSelectedPlatforms(fallback: PostPlatform[] = DEFAULT_SELECTED): PostPlatform[] {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(PLATFORM_PREFS_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return fallback;
    const selected = parsed.filter((value): value is PostPlatform => ALL.includes(value as PostPlatform));
    return selected.length ? selected : fallback;
  } catch {
    return fallback;
  }
}

export function writeSelectedPlatforms(platforms: PostPlatform[]) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(
    PLATFORM_PREFS_KEY,
    JSON.stringify(platforms),
  );
}

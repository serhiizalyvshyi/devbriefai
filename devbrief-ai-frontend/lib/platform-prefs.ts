import type { PostPlatform } from '@/lib/types';

export const PLATFORM_PREFS_KEY = 'devbrief-selected-platforms';

const ALL: PostPlatform[] = ['TELEGRAM', 'THREADS', 'INSTAGRAM', 'TIKTOK'];
/** TikTok stays in the UI but cannot be selected for now. */
export const DISABLED_PLATFORMS: PostPlatform[] = ['TIKTOK'];
const DEFAULT_SELECTED: PostPlatform[] = ['TELEGRAM', 'THREADS', 'INSTAGRAM'];

function withoutDisabled(platforms: PostPlatform[]): PostPlatform[] {
  return platforms.filter((p) => !DISABLED_PLATFORMS.includes(p));
}

export function readSelectedPlatforms(fallback: PostPlatform[] = DEFAULT_SELECTED): PostPlatform[] {
  if (typeof window === 'undefined') return withoutDisabled(fallback);
  try {
    const raw = window.localStorage.getItem(PLATFORM_PREFS_KEY);
    if (!raw) return withoutDisabled(fallback);
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return withoutDisabled(fallback);
    const selected = withoutDisabled(
      parsed.filter((value): value is PostPlatform => ALL.includes(value as PostPlatform)),
    );
    return selected.length ? selected : withoutDisabled(fallback);
  } catch {
    return withoutDisabled(fallback);
  }
}

export function writeSelectedPlatforms(platforms: PostPlatform[]) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(
    PLATFORM_PREFS_KEY,
    JSON.stringify(withoutDisabled(platforms)),
  );
}

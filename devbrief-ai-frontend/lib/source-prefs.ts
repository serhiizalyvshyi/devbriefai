export const SOURCE_PREFS_KEY = 'devbrief-visual-source-ids-v1';

/** Start with the visual shortlist once, then respect manual choices including Clear. */
export function readSelectedSourceIds(defaultIds: string[]): string[] {
  if (typeof window === 'undefined') return defaultIds;
  try {
    const raw = window.localStorage.getItem(SOURCE_PREFS_KEY);
    if (!raw) return defaultIds;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return defaultIds;
    return parsed.filter((value): value is string => typeof value === 'string' && Boolean(value));
  } catch {
    return defaultIds;
  }
}

export function writeSelectedSourceIds(ids: string[]) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(SOURCE_PREFS_KEY, JSON.stringify(Array.from(new Set(ids))));
}

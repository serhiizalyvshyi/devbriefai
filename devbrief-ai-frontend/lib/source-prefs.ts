export const SOURCE_PREFS_KEY = 'devbrief-selected-source-ids';

/** Default: nothing selected — operator must tick sources. */
export function readSelectedSourceIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SOURCE_PREFS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((value): value is string => typeof value === 'string' && Boolean(value));
  } catch {
    return [];
  }
}

export function writeSelectedSourceIds(ids: string[]) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(SOURCE_PREFS_KEY, JSON.stringify(Array.from(new Set(ids))));
}

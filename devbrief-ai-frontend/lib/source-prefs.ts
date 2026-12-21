const PREVIOUS_KEY = 'devbrief-visual-source-ids-v1';
export const SOURCE_PREFS_KEY = 'devbrief-visual-source-ids-v2';

/** Start with the visual shortlist once, then respect manual choices including Clear. */
export function readSelectedSourceIds(defaultIds: string[], previousDefaults: string[] = []): string[] {
  if (typeof window === 'undefined') return defaultIds;
  try {
    const current = window.localStorage.getItem(SOURCE_PREFS_KEY);
    const raw = current ?? window.localStorage.getItem(PREVIOUS_KEY);
    if (!raw) return defaultIds;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return defaultIds;
    const selected = parsed.filter((value): value is string => typeof value === 'string' && Boolean(value));
    // Expand the original shortlist once. Keep custom selections, including an empty list.
    if (current === null && previousDefaults.length > 0 && selected.length === previousDefaults.length &&
        previousDefaults.every(id => selected.includes(id))) return defaultIds;
    return selected;
  } catch {
    return defaultIds;
  }
}

export function writeSelectedSourceIds(ids: string[]) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(SOURCE_PREFS_KEY, JSON.stringify(Array.from(new Set(ids))));
}

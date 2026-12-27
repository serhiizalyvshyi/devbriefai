const PREVIOUS_KEYS = ['devbrief-visual-source-ids-v2', 'devbrief-visual-source-ids-v1'];
export const SOURCE_PREFS_KEY = 'devbrief-visual-source-ids-v3';

/** Start with the visual shortlist once, then respect manual choices including Clear. */
export function readSelectedSourceIds(defaultIds: string[], validIds: Set<string>): string[] {
  if (typeof window === 'undefined') return defaultIds;
  try {
    const current = window.localStorage.getItem(SOURCE_PREFS_KEY);
    const raw = current ?? PREVIOUS_KEYS.map(key => window.localStorage.getItem(key)).find(value => value !== null);
    if (!raw) return defaultIds;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return defaultIds;
    const selected = parsed.filter((value): value is string => typeof value === 'string' && validIds.has(value));
    if (current === null && parsed.length) return [...new Set([...defaultIds, ...selected])];
    return selected;
  } catch {
    return defaultIds;
  }
}

export function writeSelectedSourceIds(ids: string[]) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(SOURCE_PREFS_KEY, JSON.stringify(Array.from(new Set(ids))));
}

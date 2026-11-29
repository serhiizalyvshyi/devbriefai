/** Replace em/en dashes with ASCII hyphen-minus. Never use — or – in published copy. */
export function normalizeAsciiDashes(text: string): string {
  return (text || '').replace(/[\u2013\u2014\u2015]/g, '-');
}

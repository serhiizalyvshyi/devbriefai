/**
 * Coerce LLM JSON fields that should be plain strings.
 * Models often return { caption, hashtags } or arrays; String(obj) becomes "[object Object]".
 */
export function coerceAiText(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) {
    return value.map(coerceAiText).filter(Boolean).join('\n');
  }
  if (typeof value === 'object') {
    const rec = value as Record<string, unknown>;
    for (const key of ['caption', 'text', 'content', 'body', 'message', 'post']) {
      const nested = rec[key];
      if (typeof nested === 'string' && nested.trim()) return nested;
    }
    const parts = Object.values(rec).map(coerceAiText).filter(Boolean);
    if (parts.length) return parts.join('\n');
  }
  return '';
}

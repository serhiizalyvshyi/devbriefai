import { normalizeAsciiDashes } from './ascii-dashes';

/** Threads API hard limit. Keep drafts and publishes under this. */
export const THREADS_MAX_CHARS = 500;

/** Prefer short feed-friendly posts (body + URL). */
export const THREADS_TARGET_CHARS = 360;

/** Threads API rejects text longer than 500 characters. Keep trailing URL when possible. */
export function clampThreadsText(content: string, max = THREADS_MAX_CHARS): string {
  const text = normalizeAsciiDashes(content).trim();
  if (text.length <= max) return text;

  const lines = text.split(/\r?\n/);
  const lastLine = lines[lines.length - 1]?.trim() || '';
  const looksLikeUrl = /^https?:\/\/\S+$/i.test(lastLine);

  if (looksLikeUrl && lastLine.length < max - 20) {
    const bodyBudget = max - lastLine.length - 1;
    let body = lines.slice(0, -1).join('\n').trim();
    if (body.length > bodyBudget) {
      body = body
        .slice(0, Math.max(0, bodyBudget - 1))
        .trimEnd()
        .replace(/\s+\S*$/, '')
        .trimEnd();
      if (body.length > bodyBudget) body = body.slice(0, bodyBudget).trimEnd();
      body = `${body}…`;
    }
    return `${body}\n${lastLine}`.slice(0, max);
  }

  return `${text.slice(0, max - 1).trimEnd()}…`;
}

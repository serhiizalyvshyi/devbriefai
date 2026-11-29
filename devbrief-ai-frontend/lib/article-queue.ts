export const ARTICLE_QUEUE_KEY = 'devbrief-article-queue-ids';

export function readArticleQueueIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(ARTICLE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function writeArticleQueueIds(ids: string[]) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(ARTICLE_QUEUE_KEY, JSON.stringify(ids.slice(0, 5)));
}

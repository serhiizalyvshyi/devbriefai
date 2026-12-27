import type { Prisma } from '@prisma/client';

export const ARTICLE_MAX_AGE_DAYS = 7;

export function publicationWindow(now = new Date()) {
  return {
    gte: new Date(now.getTime() - ARTICLE_MAX_AGE_DAYS * 24 * 60 * 60 * 1000),
    lte: now,
  };
}

export const newestArticles: Prisma.ArticleOrderByWithRelationInput[] = [
  { publishedAt: { sort: 'desc', nulls: 'last' } },
  { fetchedAt: 'desc' },
  { id: 'asc' },
];

import { Injectable } from '@nestjs/common';
import axios from 'axios';
import { XMLParser } from 'fast-xml-parser';
import { DomUtils, parseDocument } from 'htmlparser2';
import { loadArticleImages, MIN_ARTICLE_IMAGES } from '../ai/article-images';
import { LONG_CAROUSEL_IMAGES } from '../ai/instagram-limits';
import { PrismaService } from '../config/prisma.service';
import { searchableSource } from '../sources/default-sources';
import { ARTICLE_MAX_AGE_DAYS, newestArticles, publicationWindow } from './article-freshness';

const NON_EDITORIAL_TITLE = /\b(?:sponsored post|partner content|deals of the day|weekly roundup|monthly newsletter)\b/i;

async function visualStories<T extends { url: string }>(stories: T[], limit: number, longOnly = false) {
  const selected: (T & { imageCount: number })[] = [];
  const minimum = longOnly ? LONG_CAROUSEL_IMAGES : MIN_ARTICLE_IMAGES;
  for (let i = 0; i < stories.length && selected.length < limit; i += 3) {
    const batch = await Promise.all(stories.slice(i, i + 3).map(async article => {
      const images = await loadArticleImages(article.url).catch(() => []);
      return { ...article, imageCount: images.length };
    }));
    selected.push(...batch.filter(article => article.imageCount >= minimum));
  }
  return selected.slice(0, limit);
}

@Injectable()
export class NewsService {
  // RSS bodies can contain thousands of encoded HTML tags. Decode text only after parsing XML.
  private parser = new XMLParser({ ignoreAttributes: false, processEntities: false });

  constructor(private prisma: PrismaService) {}

  async ingest(sourceIds: string[] = []) {
    const sources = await this.prisma.source.findMany({
      where: {
        ...searchableSource,
        rssUrl: { not: null },
        ...(sourceIds.length ? { id: { in: sourceIds } } : { enabled: true }),
      },
      orderBy: { priority: 'desc' },
    });

    if (!sources.length) {
      return {
        created: 0,
        articles: [],
        message: sourceIds.length
          ? 'No selected sources with RSS URL'
          : 'No enabled sources with RSS URL',
      };
    }

    const newIds: string[] = [];
    const maxPerSource = Number(process.env.MAX_ARTICLES_PER_RUN || 20);
    const { gte: oldest, lte: newest } = publicationWindow();

    const ingestFeed = async (source: typeof sources[number]) => {
      if (!source.rssUrl) return;
      try {
        const { data } = await axios.get<string>(source.rssUrl, {
          responseType: 'text',
          timeout: 10000,
          maxContentLength: 12 * 1024 * 1024,
          headers: { 'User-Agent': 'DevBrief-AI/1.0' },
        });
        const parsed = this.parser.parse(data);
        const rawItems = parsed?.rss?.channel?.item ?? parsed?.feed?.entry ?? [];
        const items = Array.isArray(rawItems) ? rawItems : [rawItems];

        const rows = [];
        for (const item of items) {
          const title = this.text(item.title);
          const url = this.link(item.link);
          if (!title || NON_EDITORIAL_TITLE.test(title) || !/^https?:\/\//i.test(url)) continue;

          const timestamp = Date.parse(this.text(item.pubDate || item.published || item['dc:date']));
          if (!Number.isFinite(timestamp) || timestamp < oldest.getTime() || timestamp > newest.getTime()) continue;

          const summary = this.text(item.description || item.summary || item.content);
          // Prefer full RSS body when present so IG thesis bullets have more source material.
          const longBody = this.text(
            item['content:encoded'] || item.content?.encoded || item.content,
          );
          const content =
            longBody && longBody.length > (summary?.length || 0)
              ? longBody.slice(0, 20000)
              : null;
          rows.push({
            sourceId: source.id, title, url, summary: summary?.slice(0, 12000) || null,
            content, publishedAt: new Date(timestamp),
          });
        }
        if (rows.length) {
          const inserted = await this.prisma.article.createManyAndReturn({
            data: rows.sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime()).slice(0, maxPerSource),
            skipDuplicates: true,
            select: { id: true },
          });
          newIds.push(...inserted.map(row => row.id));
        }
      } catch (error) {
        console.error(`Failed source ${source.name}`, error instanceof Error ? error.message : error);
      }
    };
    for (let i = 0; i < sources.length; i += 4) {
      await Promise.all(sources.slice(i, i + 4).map(ingestFeed));
    }

    const articles = newIds.length
      ? await this.prisma.article.findMany({
          where: { id: { in: newIds } },
          orderBy: newestArticles,
          include: { source: true },
        })
      : [];

    return { created: newIds.length, articles };
  }

  async list(limit = 50) {
    return this.prisma.article.findMany({
      take: limit,
      orderBy: newestArticles,
      include: { source: true },
    });
  }

  async listByIds(ids: string[], visual = false) {
    if (!ids.length) return [];
    const articles = await this.prisma.article.findMany({
      where: {
        id: { in: ids },
        source: searchableSource,
        publishedAt: publicationWindow(),
        posts: { none: {} },
        status: { not: 'REJECTED' },
      },
      orderBy: newestArticles,
      include: { source: true },
    });
    return visual ? visualStories(articles, 5) : articles;
  }

  async listAvailable(limit = 5, excludeIds: string[] = [], sourceIds: string[] = [], visual = false, longOnly = false) {
    const baseWhere = {
      posts: { none: {} },
      status: { not: 'REJECTED' as const },
      source: searchableSource,
      publishedAt: publicationWindow(),
      ...(sourceIds.length ? { sourceId: { in: sourceIds } } : {}),
    };

    const articles = await this.prisma.article.findMany({
      where: {
        ...baseWhere,
        ...(excludeIds.length ? { id: { notIn: excludeIds } } : {}),
      },
      take: visual ? 120 : limit,
      orderBy: newestArticles,
      include: { source: true },
    });

    if (visual) {
      const pool = articles.filter(article => !NON_EDITORIAL_TITLE.test(article.title)).slice(0, 24);
      return visualStories(pool, limit, longOnly);
    }
    if (!articles.length && excludeIds.length) {
      return this.prisma.article.findMany({
        where: baseWhere,
        take: limit,
        orderBy: newestArticles,
        include: { source: true },
      });
    }

    return articles;
  }

  async reloadQueue(limit = 5, excludeIds: string[] = [], sourceIds: string[] = [], visual = false, longOnly = false) {
    if (!sourceIds.length) {
      return { articles: [], count: 0, message: 'Select at least one source' };
    }
    const ingestResult = await this.ingest(sourceIds);
    if (ingestResult.message) {
      return { articles: [], count: 0, message: ingestResult.message };
    }
    const articles = await this.listAvailable(limit, excludeIds, sourceIds, visual, longOnly);
    if (!articles.length) {
      const imageRequirement = visual ? (longOnly ? ' with 6+ usable images' : ' with at least two usable images') : '';
      return { articles, count: 0,
        message: `No unused stories from the last ${ARTICLE_MAX_AGE_DAYS} days${imageRequirement} in the selected sources.` };
    }
    return { articles, count: articles.length };
  }

  async remove(id: string) {
    await this.prisma.post.deleteMany({ where: { articleId: id } });
    await this.prisma.article.delete({ where: { id } });
    return { ok: true };
  }

  async removeMany(ids: string[]) {
    const unique = Array.from(new Set(ids.filter(Boolean)));
    if (!unique.length) return { ok: true, deleted: 0 };
    await this.prisma.post.deleteMany({ where: { articleId: { in: unique } } });
    const result = await this.prisma.article.deleteMany({ where: { id: { in: unique } } });
    return { ok: true, deleted: result.count };
  }

  private text(value: unknown): string {
    if (!value) return '';
    if (typeof value === 'string') {
      const html = value.replace(/&lt;/g, '<').replace(/&gt;/g, '>');
      return DomUtils.textContent(parseDocument(html.replace(/<[^>]+>/g, ' '))).replace(/\s+/g, ' ').trim();
    }
    if (typeof value === 'object' && value !== null) {
      const record = value as Record<string, unknown>;
      return this.text(record['#text'] ?? record._ ?? record.__cdata);
    }
    return String(value);
  }

  private link(value: unknown): string {
    if (typeof value === 'string') return value.trim().replace(/&amp;/g, '&');
    if (Array.isArray(value)) {
      return this.link(value.find(item => item?.['@_rel'] === 'alternate') ??
        value.find(item => !item?.['@_rel']));
    }
    if (typeof value === 'object' && value !== null) {
      const record = value as Record<string, unknown>;
      return this.link(String(record['@_href'] ?? record.href ?? ''));
    }
    return '';
  }
}

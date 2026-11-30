import { Injectable } from '@nestjs/common';
import axios from 'axios';
import { XMLParser } from 'fast-xml-parser';
import { PrismaService } from '../config/prisma.service';

@Injectable()
export class NewsService {
  private parser = new XMLParser({ ignoreAttributes: false });

  constructor(private prisma: PrismaService) {}

  async ingest(sourceIds: string[] = []) {
    const sources = await this.prisma.source.findMany({
      where: {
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

    let created = 0;
    const newIds: string[] = [];
    const maxPerSource = Number(process.env.MAX_ARTICLES_PER_RUN || 20);

    for (const source of sources) {
      if (!source.rssUrl) continue;
      try {
        const { data } = await axios.get(source.rssUrl, {
          timeout: 15000,
          headers: { 'User-Agent': 'DevBrief-AI/1.0' },
        });
        const parsed = this.parser.parse(data);
        const rawItems = parsed?.rss?.channel?.item ?? parsed?.feed?.entry ?? [];
        const items = Array.isArray(rawItems) ? rawItems : [rawItems];

        for (const item of items.slice(0, maxPerSource)) {
          const title = this.text(item.title);
          const url = this.link(item.link);
          if (!title || !url) continue;

          const summary = this.text(item.description || item.summary || item.content);
          // Prefer full RSS body when present so IG thesis bullets have more source material.
          const longBody = this.text(
            item['content:encoded'] || item.content?.encoded || item.content,
          );
          const content =
            longBody && longBody.length > (summary?.length || 0)
              ? longBody.slice(0, 20000)
              : null;
          const publishedAt = item.pubDate || item.published || item.updated;
          const existing = await this.prisma.article.findUnique({ where: { url } });
          if (existing) continue;

          const article = await this.prisma.article.create({
            data: {
              sourceId: source.id,
              title,
              url,
              summary: summary?.slice(0, 12000) || null,
              content,
              publishedAt: publishedAt ? new Date(publishedAt) : null,
            },
          });
          created++;
          newIds.push(article.id);
        }
      } catch (error) {
        console.error(`Failed source ${source.name}`, error instanceof Error ? error.message : error);
      }
    }

    const articles = newIds.length
      ? await this.prisma.article.findMany({
          where: { id: { in: newIds } },
          orderBy: { fetchedAt: 'desc' },
          include: { source: true },
        })
      : [];

    return { created, articles };
  }

  async list(limit = 50) {
    return this.prisma.article.findMany({
      take: limit,
      orderBy: [{ publishedAt: 'desc' }, { fetchedAt: 'desc' }],
      include: { source: true },
    });
  }

  async listByIds(ids: string[]) {
    if (!ids.length) return [];
    const articles = await this.prisma.article.findMany({
      where: {
        id: { in: ids },
        posts: { none: {} },
        status: { not: 'REJECTED' },
      },
      include: { source: true },
    });
    const order = new Map(ids.map((id, index) => [id, index]));
    return articles.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  }

  async listAvailable(limit = 5, excludeIds: string[] = [], sourceIds: string[] = []) {
    const baseWhere = {
      posts: { none: {} },
      status: { not: 'REJECTED' as const },
      ...(sourceIds.length ? { sourceId: { in: sourceIds } } : {}),
    };

    let articles = await this.prisma.article.findMany({
      where: {
        ...baseWhere,
        ...(excludeIds.length ? { id: { notIn: excludeIds } } : {}),
      },
      take: limit,
      orderBy: [{ publishedAt: 'desc' }, { fetchedAt: 'desc' }],
      include: { source: true },
    });

    if (!articles.length && excludeIds.length) {
      articles = await this.prisma.article.findMany({
        where: baseWhere,
        take: limit,
        orderBy: [{ publishedAt: 'desc' }, { fetchedAt: 'desc' }],
        include: { source: true },
      });
    }

    return articles;
  }

  async reloadQueue(limit = 5, excludeIds: string[] = [], sourceIds: string[] = []) {
    if (!sourceIds.length) {
      return { articles: [], count: 0, message: 'Select at least one source' };
    }
    const ingestResult = await this.ingest(sourceIds);
    if (ingestResult.message) {
      return { articles: [], count: 0, message: ingestResult.message };
    }
    const articles = await this.listAvailable(limit, excludeIds, sourceIds);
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
      return value.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    }
    if (typeof value === 'object' && value !== null) {
      const record = value as Record<string, unknown>;
      return this.text(record['#text'] ?? record._ ?? record.__cdata);
    }
    return String(value);
  }

  private link(value: unknown): string {
    if (typeof value === 'string') return value;
    if (Array.isArray(value)) return this.link(value[0]);
    if (typeof value === 'object' && value !== null) {
      const record = value as Record<string, unknown>;
      return String(record['@_href'] ?? record.href ?? '');
    }
    return '';
  }
}

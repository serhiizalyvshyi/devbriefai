import { Injectable } from '@nestjs/common';
import { normalizeAsciiDashes } from '../common/ascii-dashes';
import { PrismaService } from '../config/prisma.service';
import { carouselImageUrls, parseTikTokCarousel } from '../ai/tiktok-carousel';
import { parseStillDuo, stillDuoImageUrls } from '../ai/still-duo';
import { TelegramPublisher } from './telegram/telegram.publisher';
import { ThreadsPublisher } from './threads/threads.publisher';
import { InstagramPublisher } from './instagram/instagram.publisher';
import { TikTokPublisher } from './tiktok/tiktok.publisher';
import type { Publisher } from './publisher.interface';

@Injectable()
export class PublishersService {
  constructor(
    private prisma: PrismaService,
    private telegram: TelegramPublisher,
    private threads: ThreadsPublisher,
    private instagram: InstagramPublisher,
    private tiktok: TikTokPublisher,
  ) {}

  async publishApproved() {
    const posts = await this.prisma.post.findMany({
      where: { status: 'APPROVED' },
      include: { article: true },
      take: 20,
    });
    const results = [] as any[];
    for (const post of posts) {
      try {
        const publisher = this.resolvePublisher(post.platform);
        let imageUrl = post.imageUrl ?? undefined;
        let carouselJson = post.carouselJson;
        if (!imageUrl && post.platform !== 'TIKTOK') {
          const sibling = await this.prisma.post.findFirst({
            where: {
              articleId: post.articleId,
              platform: { not: 'TIKTOK' },
              imageUrl: { not: null },
            },
            select: { imageUrl: true, carouselJson: true },
          });
          imageUrl = sibling?.imageUrl ?? undefined;
          // Only Instagram may inherit a still-duo carousel from a sibling.
          if (post.platform === 'INSTAGRAM' && !carouselJson && sibling?.carouselJson) {
            carouselJson = sibling.carouselJson;
          }
        }

        let imageUrls: string[] | undefined;
        if (post.platform === 'TIKTOK') {
          imageUrls = carouselImageUrls(parseTikTokCarousel(carouselJson)).map((url) =>
            this.toPublicUploadUrl(url),
          );
        } else if (post.platform === 'INSTAGRAM') {
          const duo = stillDuoImageUrls(parseStillDuo(carouselJson)).map((url) =>
            this.toPublicUploadUrl(url),
          );
          imageUrls = duo.length >= 2 ? duo : undefined;
        }

        const result = await publisher.publish(
          normalizeAsciiDashes(post.content),
          post.article.url,
          imageUrl,
          {
            imageUrls,
          },
        );
        await this.prisma.post.update({
          where: { id: post.id },
          data: {
            status: 'PUBLISHED',
            publishedAt: new Date(),
            externalId: result.externalId,
            error: null,
          },
        });
        results.push({ id: post.id, ok: true });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        await this.prisma.post.update({
          where: { id: post.id },
          data: { status: 'FAILED', error: message },
        });
        results.push({ id: post.id, ok: false, error: message });
      }
    }
    return results;
  }

  private resolvePublisher(platform: string): Publisher {
    if (platform === 'TELEGRAM') return this.telegram;
    if (platform === 'THREADS') return this.threads;
    if (platform === 'TIKTOK') return this.tiktok;
    return this.instagram;
  }

  /** Rewrite localhost /uploads URLs to PUBLIC_API_URL when available. */
  private toPublicUploadUrl(url: string): string {
    try {
      const parsed = new URL(url);
      if (!parsed.pathname.startsWith('/uploads/')) return url;
      const publicBase = (process.env.PUBLIC_API_URL || '').replace(/\/$/, '');
      if (!publicBase.startsWith('https://')) return url;
      return `${publicBase}${parsed.pathname}`;
    } catch {
      return url;
    }
  }
}

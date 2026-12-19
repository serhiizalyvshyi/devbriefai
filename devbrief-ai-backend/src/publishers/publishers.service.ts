import { Injectable } from '@nestjs/common';
import { normalizeAsciiDashes } from '../common/ascii-dashes';
import { PrismaService } from '../config/prisma.service';
import { carouselImageUrls, parseTikTokCarousel } from '../ai/tiktok-carousel';
import { parseStillDuo, stillDuoImageUrls } from '../ai/still-duo';
import { TelegramPublisher } from './telegram/telegram.publisher';
import { ThreadsPublisher } from './threads/threads.publisher';
import { InstagramPublisher } from './instagram/instagram.publisher';
import { TikTokPublisher } from './tiktok/tiktok.publisher';
import type { Publisher, PublishOptions } from './publisher.interface';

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
        const carouselJson = post.carouselJson;
        if (!imageUrl && (post.platform === 'THREADS' || post.platform === 'TELEGRAM')) {
          const sibling = await this.prisma.post.findFirst({
            where: {
              articleId: post.articleId,
              platform: { in: ['THREADS', 'TELEGRAM'] },
              imageUrl: { not: null },
            },
            select: { imageUrl: true },
          });
          imageUrl = sibling?.imageUrl ?? undefined;
        }

        const options: PublishOptions = {};
        if (post.platform === 'TIKTOK') {
          options.imageUrls = carouselImageUrls(parseTikTokCarousel(carouselJson)).map((url) =>
            this.toPublicUploadUrl(url),
          );
        } else if (post.platform === 'INSTAGRAM') {
          const duo = parseStillDuo(carouselJson);
          if (duo?.format === 'reel') {
            if (!duo.reelUrl) throw new Error('Render the Reel before publishing.');
            if (carouselJson && typeof carouselJson === 'object' && 'reelAudio' in carouselJson &&
                carouselJson.reelAudio != null && !duo.reelAudio) throw new Error('Choose a valid soundtrack before publishing.');
            if (duo.reelAudio) options.reelAudio = { id: duo.reelAudio.id, volume: duo.reelAudio.volume };
            options.reelUrl = this.toPublicUploadUrl(duo.reelUrl);
          } else if (duo?.format === 'videos') {
            options.videoUrls = duo.slides.map(slide => {
              if (!slide.videoUrl) throw new Error('Render all video slides before publishing.');
              return this.toPublicUploadUrl(slide.videoUrl);
            });
          } else {
            const images = stillDuoImageUrls(duo).map(url => this.toPublicUploadUrl(url));
            options.imageUrls = images.length >= 2 ? images : undefined;
          }
        }

        const result = await publisher.publish(
          normalizeAsciiDashes(post.content),
          post.article.url,
          imageUrl,
          options,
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

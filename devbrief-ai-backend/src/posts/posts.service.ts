import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { normalizeAsciiDashes } from '../common/ascii-dashes';
import { parseStillDuo, type InstagramFormat, type StillDuo } from '../ai/still-duo';
import { setInstagramFormat } from '../ai/instagram-video';
import { createInstagramCarousel } from '../ai/instagram-frames';
import { resolveAudio, type AudioChoice } from '../publishers/instagram/instagram-audio';
import { PrismaService } from '../config/prisma.service';

@Injectable()
export class PostsService {
  constructor(private prisma: PrismaService) {}
  list() {
    return this.prisma.post.findMany({
      orderBy: { createdAt: 'desc' },
      include: { article: { include: { source: true } } },
    });
  }
  async remove(id: string) {
    await this.prisma.post.delete({ where: { id, status: { not: 'PUBLISHING' } } });
    return { ok: true };
  }

  async removeMany(ids: string[]) {
    const unique = Array.from(new Set(ids.filter(Boolean)));
    if (!unique.length) return { ok: true, deleted: 0 };
    const result = await this.prisma.post.deleteMany({ where: { id: { in: unique }, status: { not: 'PUBLISHING' } } });
    return { ok: true, deleted: result.count };
  }
  approve(id: string) {
    return this.prisma.post.update({ where: { id, status: { in: ['DRAFT', 'FAILED'] } }, data: { status: 'APPROVED', error: null, externalId: null } });
  }
  reject(id: string) {
    return this.prisma.post.update({ where: { id, status: 'APPROVED' }, data: { status: 'DRAFT' } });
  }
  async update(id: string, data: {
    content?: string; imagePrompt?: string; imageHeadline?: string;
    instagramFormat?: InstagramFormat; reelAudio?: AudioChoice | null;
  }) {
    const existing = await this.prisma.post.findUnique({
      where: { id },
      include: { article: { select: { title: true, summary: true, source: { select: { name: true } } } } },
    });
    if (!existing) throw new Error('Post not found');
    if (existing.platform === 'TIKTOK' && !['DRAFT', 'FAILED'].includes(existing.status)) {
      throw new ConflictException('Unapprove the TikTok post before editing it.');
    }
    if (data.instagramFormat !== undefined && (existing.platform !== 'INSTAGRAM' ||
        !['photos', 'videos', 'reel'].includes(data.instagramFormat))) {
      throw new BadRequestException('Invalid Instagram format.');
    }

    const content =
      data.content !== undefined ? normalizeAsciiDashes(data.content) : undefined;
    const headline = data.imageHeadline === undefined ? existing.imageHeadline :
      normalizeAsciiDashes(data.imageHeadline);
    let nextCarousel: StillDuo | undefined;
    const saved = existing.platform === 'INSTAGRAM' ? parseStillDuo(existing.carouselJson) : null;
    const format = data.instagramFormat ?? saved?.format;
    if (data.reelAudio !== undefined && format !== 'reel') {
      throw new BadRequestException('Instagram music is available for Reels only.');
    }
    if ((data.instagramFormat !== undefined || format) && !['DRAFT', 'FAILED'].includes(existing.status)) {
      throw new ConflictException('Return the post to drafts before changing the video.');
    }

    const reelAudio = data.reelAudio === undefined ? saved?.reelAudio :
      data.reelAudio === null ? undefined : await resolveAudio(data.reelAudio, saved?.reelAudio);
    // Reflow edited captions using the original local illustrations.
    if (existing.platform === 'INSTAGRAM' && existing.imageUrl &&
        ((content !== undefined && content !== existing.content) || headline !== existing.imageHeadline)) {
      nextCarousel = await createInstagramCarousel({
        id,
        content: content ?? existing.content,
        headline: headline?.trim() || existing.article.title,
        articleTitle: existing.article.title, summary: existing.article.summary,
        source: existing.article.source.name,
        existing: saved,
      });
    }
    if (format) {
      const slides = nextCarousel ?? saved;
      if (!slides) throw new BadRequestException('Create a carousel first.');
      nextCarousel = await setInstagramFormat(slides, format);
      if (reelAudio) nextCarousel.reelAudio = reelAudio;
      else delete nextCarousel.reelAudio;
    }

    return this.prisma.post.update({
      where: { id, updatedAt: existing.updatedAt },
      data: {
        ...(content !== undefined ? { content } : {}),
        ...(data.imagePrompt !== undefined ? { imagePrompt: data.imagePrompt } : {}),
        ...(data.imageHeadline !== undefined
          ? { imageHeadline: headline }
          : {}),
        ...(nextCarousel ? {
          imageUrl: nextCarousel.slides[0].imageUrl,
          carouselJson: nextCarousel as object,
        } : {}),
      },
      include: { article: { include: { source: true } } },
    });
  }
}

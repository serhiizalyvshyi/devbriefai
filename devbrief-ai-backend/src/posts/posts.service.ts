import { Injectable } from '@nestjs/common';
import { mkdir, writeFile } from 'fs/promises';
import { join } from 'path';
import { normalizeAsciiDashes } from '../common/ascii-dashes';
import { buildStillDuo, parseStillDuo } from '../ai/still-duo';
import { renderStillTextFrames } from '../ai/still-text-frame';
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
    await this.prisma.post.delete({ where: { id } });
    return { ok: true };
  }

  async removeMany(ids: string[]) {
    const unique = Array.from(new Set(ids.filter(Boolean)));
    if (!unique.length) return { ok: true, deleted: 0 };
    const result = await this.prisma.post.deleteMany({ where: { id: { in: unique } } });
    return { ok: true, deleted: result.count };
  }
  approve(id: string) {
    return this.prisma.post.update({ where: { id }, data: { status: 'APPROVED' } });
  }
  reject(id: string) {
    return this.prisma.post.update({ where: { id }, data: { status: 'DRAFT' } });
  }
  async update(id: string, data: { content?: string; imagePrompt?: string; imageHeadline?: string }) {
    const existing = await this.prisma.post.findUnique({ where: { id } });
    if (!existing) throw new Error('Post not found');

    const content =
      data.content !== undefined ? normalizeAsciiDashes(data.content) : undefined;
    let nextCarousel: object | undefined;

    // Instagram only: refresh tech-frame text card(s) when caption changes (no Flux spend).
    if (content !== undefined && existing.platform === 'INSTAGRAM' && existing.imageUrl) {
      const duo = parseStillDuo(existing.carouselJson);
      const heroUrl =
        duo?.slides.find((s) => s.role === 'hero')?.imageUrl || existing.imageUrl;
      const frameBufs = await renderStillTextFrames(content);
      const frameUrls: string[] = [];
      for (let i = 0; i < frameBufs.length; i++) {
        frameUrls.push(await this.saveGeneratedBuffer(frameBufs[i], `${id}-frame-${i + 1}`));
      }
      nextCarousel = buildStillDuo(heroUrl, frameUrls);
    }

    return this.prisma.post.update({
      where: { id },
      data: {
        ...(content !== undefined ? { content } : {}),
        ...(data.imagePrompt !== undefined ? { imagePrompt: data.imagePrompt } : {}),
        ...(data.imageHeadline !== undefined
          ? { imageHeadline: normalizeAsciiDashes(data.imageHeadline) }
          : {}),
        ...(nextCarousel ? { carouselJson: nextCarousel } : {}),
      },
      include: { article: { include: { source: true } } },
    });
  }

  private async saveGeneratedBuffer(buffer: Buffer, key: string) {
    const dir = join(process.cwd(), 'uploads', 'generated');
    await mkdir(dir, { recursive: true });
    const filename = `${key}-${Date.now()}.png`;
    await writeFile(join(dir, filename), buffer);
    const port = process.env.API_PORT || '4000';
    const publicBase = (process.env.PUBLIC_API_URL || `http://localhost:${port}`).replace(/\/$/, '');
    return `${publicBase}/uploads/generated/${filename}`;
  }
}

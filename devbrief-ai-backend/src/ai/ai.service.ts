import { HttpException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { mkdir, writeFile } from 'fs/promises';
import { join } from 'path';
import axios from 'axios';
import { PrismaService } from '../config/prisma.service';
import {
  SCORE_SYSTEM,
  postPrompt,
  postSystemPrompt,
  scorePrompt,
  type PostPlatform,
} from './prompts';
import { normalizeAsciiDashes } from '../common/ascii-dashes';
import { coerceAiText } from '../common/coerce-ai-text';
import { clampThreadsText } from '../common/threads-text';
import { applyStillBrandStyle, stripStillBrandStyle } from './brand-image-style';
import { compositeRandomMascot } from './mascot-composite';
import { generateImage } from './providers/image';
import {
  describeAiProviders,
  saveAiProviderSettings,
  type ImageProvider,
  type TextProvider,
} from './providers/settings';
import { completeJson } from './providers/text';
import { renderTikTokSlide } from './slide-overlay';
import { resolveStillHeadline, renderStillWithSourceBadge } from './still-overlay';
import { enrichSceneWithTopicMotif } from './topic-scene-motifs';
import { buildStillDuo } from './still-duo';
import { renderStillTextFrames } from './still-text-frame';
import {
  TIKTOK_SLIDE_COUNT,
  parseTikTokCarousel,
  type TikTokCarousel,
  type TikTokSlide,
} from './tiktok-carousel';
import { findDuplicateTopic, type TopicArticle } from './topic-dedupe';

const ALL_PLATFORMS: PostPlatform[] = ['THREADS', 'INSTAGRAM', 'TELEGRAM', 'TIKTOK'];
/** Used when caller omits platforms (e.g. cron). TikTok is opt-in only. */
const DEFAULT_GENERATE_PLATFORMS: PostPlatform[] = ['THREADS', 'INSTAGRAM', 'TELEGRAM'];

function normalizePlatforms(input?: string[]): PostPlatform[] {
  const allowed = new Set<string>(ALL_PLATFORMS);
  const selected = (input || []).filter((value): value is PostPlatform => allowed.has(value));
  return selected.length ? Array.from(new Set(selected)) : [...DEFAULT_GENERATE_PLATFORMS];
}

function mapAiError(error: unknown): never {
  if (error instanceof HttpException) throw error;
  const status =
    typeof error === 'object' && error && 'status' in error
      ? Number((error as { status?: number }).status)
      : undefined;
  const providerMessage =
    error instanceof Error && error.message.trim() ? error.message.trim() : '';
  if (status === 429) {
    throw new HttpException('AI rate limit reached. Wait a minute and try again.', 429);
  }
  if (status === 503) {
    throw new HttpException('AI provider is temporarily unavailable. Try again shortly.', 503);
  }
  if (providerMessage) {
    const httpStatus = status && status >= 400 && status < 600 ? status : 502;
    throw new HttpException(providerMessage, httpStatus);
  }
  throw error;
}

@Injectable()
export class AiService {
  constructor(private prisma: PrismaService) {}

  getProviders() {
    return describeAiProviders();
  }

  setProviders(patch: { textProvider?: TextProvider; imageProvider?: ImageProvider }) {
    saveAiProviderSettings(patch);
    return describeAiProviders();
  }

  private publicBaseUrl() {
    const port = process.env.API_PORT || '4000';
    return (process.env.PUBLIC_API_URL || `http://localhost:${port}`).replace(/\/$/, '');
  }

  private async saveGeneratedImage(b64: string, postId: string) {
    const dir = join(process.cwd(), 'uploads', 'generated');
    await mkdir(dir, { recursive: true });
    const filename = `${postId}-${Date.now()}.png`;
    await writeFile(join(dir, filename), Buffer.from(b64, 'base64'));
    return `${this.publicBaseUrl()}/uploads/generated/${filename}`;
  }

  private async saveRemoteImage(url: string, postId: string) {
    const { data } = await axios.get<ArrayBuffer>(url, { responseType: 'arraybuffer', timeout: 60000 });
    const b64 = Buffer.from(data).toString('base64');
    return this.saveGeneratedImage(b64, postId);
  }

  /** Articles already covered by APPROVED or PUBLISHED posts — do not repeat these topics. */
  private async listCoveredTopics(excludeArticleId?: string): Promise<TopicArticle[]> {
    const rows = await this.prisma.article.findMany({
      where: {
        ...(excludeArticleId ? { id: { not: excludeArticleId } } : {}),
        posts: { some: { status: { in: ['APPROVED', 'PUBLISHED'] } } },
      },
      select: { id: true, title: true, summary: true },
      orderBy: { fetchedAt: 'desc' },
      take: 250,
    });
    return rows;
  }

  private async rejectIfDuplicateTopic(
    article: TopicArticle & { id: string },
  ): Promise<{ duplicate: TopicArticle | null }> {
    const covered = await this.listCoveredTopics(article.id);
    const duplicate = findDuplicateTopic(article, covered);
    return { duplicate };
  }

  async scoreNew() {
    const articles = await this.prisma.article.findMany({
      where: { status: 'NEW' },
      take: 30,
      include: { source: true },
    });
    const covered = await this.listCoveredTopics();
    const min = Number(process.env.MIN_RELEVANCE_SCORE || 80);
    let selected = 0;
    let duplicates = 0;
    for (const article of articles) {
      const dup = findDuplicateTopic(article, covered);
      if (dup) {
        await this.prisma.article.update({
          where: { id: article.id },
          data: {
            relevanceScore: 0,
            noveltyScore: 0,
            confidence: 100,
            aiReason: `Duplicate topic of already approved/published: "${dup.title}"`,
            status: 'REJECTED',
          },
        });
        duplicates++;
        continue;
      }

      let result: Record<string, unknown>;
      try {
        result = await completeJson(SCORE_SYSTEM, scorePrompt(article));
      } catch (error) {
        mapAiError(error);
      }
      const relevance = Math.max(0, Math.min(100, Number(result.relevance || 0)));
      const novelty = Math.max(0, Math.min(100, Number(result.novelty || 0)));
      const confidence = Math.max(0, Math.min(100, Number(result.confidence || 0)));
      let status: 'SELECTED' | 'REJECTED' =
        relevance >= min && confidence >= 70 ? 'SELECTED' : 'REJECTED';
      let aiReason = String(result.reason || '');

      if (status === 'SELECTED') {
        const afterScoreDup = findDuplicateTopic(article, covered);
        if (afterScoreDup) {
          status = 'REJECTED';
          aiReason = `Duplicate topic of already approved/published: "${afterScoreDup.title}"`;
          duplicates++;
        }
      }

      await this.prisma.article.update({
        where: { id: article.id },
        data: {
          relevanceScore: relevance,
          noveltyScore: novelty,
          confidence,
          aiReason,
          status,
        },
      });
      if (status === 'SELECTED') {
        selected++;
        covered.push({ id: article.id, title: article.title, summary: article.summary });
      }
    }
    return { processed: articles.length, selected, duplicates };
  }

  async scoreOne(articleId: string) {
    const article = await this.prisma.article.findUnique({
      where: { id: articleId },
      include: { source: true },
    });
    if (!article) throw new NotFoundException('Article not found');

    const { duplicate } = await this.rejectIfDuplicateTopic(article);
    if (duplicate) {
      return this.prisma.article.update({
        where: { id: article.id },
        data: {
          relevanceScore: 0,
          noveltyScore: 0,
          confidence: 100,
          aiReason: `Duplicate topic of already approved/published: "${duplicate.title}"`,
          status: 'REJECTED',
        },
        include: { source: true },
      });
    }

    const min = Number(process.env.MIN_RELEVANCE_SCORE || 80);
    let result: Record<string, unknown>;
    try {
      result = await completeJson(SCORE_SYSTEM, scorePrompt(article));
    } catch (error) {
      mapAiError(error);
    }
    const relevance = Math.max(0, Math.min(100, Number(result.relevance || 0)));
    const novelty = Math.max(0, Math.min(100, Number(result.novelty || 0)));
    const confidence = Math.max(0, Math.min(100, Number(result.confidence || 0)));
    let status: 'SELECTED' | 'REJECTED' =
      relevance >= min && confidence >= 70 ? 'SELECTED' : 'REJECTED';
    let aiReason = String(result.reason || '');

    if (status === 'SELECTED') {
      const again = await this.rejectIfDuplicateTopic(article);
      if (again.duplicate) {
        status = 'REJECTED';
        aiReason = `Duplicate topic of already approved/published: "${again.duplicate.title}"`;
      }
    }

    return this.prisma.article.update({
      where: { id: article.id },
      data: {
        relevanceScore: relevance,
        noveltyScore: novelty,
        confidence,
        aiReason,
        status,
      },
      include: { source: true },
    });
  }

  async generateDrafts() {
    const articles = await this.prisma.article.findMany({
      where: { status: 'SELECTED', posts: { none: {} } },
      take: 10,
      include: { source: true },
    });
    const covered = await this.listCoveredTopics();
    let generated = 0;
    let skippedDuplicates = 0;
    for (const article of articles) {
      const dup = findDuplicateTopic(article, covered);
      if (dup) {
        await this.prisma.article.update({
          where: { id: article.id },
          data: {
            status: 'REJECTED',
            aiReason: `Duplicate topic of already approved/published: "${dup.title}"`,
          },
        });
        skippedDuplicates++;
        continue;
      }
      await this.generateForArticle(article.id);
      covered.push({ id: article.id, title: article.title, summary: article.summary });
      generated++;
    }
    return { generated, skippedDuplicates };
  }

  async generateForArticle(articleId: string, editorNotes?: string, platformsInput?: string[]) {
    const platforms = normalizePlatforms(platformsInput);
    const article = await this.prisma.article.findUnique({
      where: { id: articleId },
      include: { source: true },
    });
    if (!article) throw new NotFoundException('Article not found');

    const { duplicate } = await this.rejectIfDuplicateTopic(article);
    if (duplicate) {
      await this.prisma.article.update({
        where: { id: article.id },
        data: {
          status: 'REJECTED',
          aiReason: `Duplicate topic of already approved/published: "${duplicate.title}"`,
        },
      });
      throw new HttpException(
        `Topic already covered by an approved/published post: "${duplicate.title}". Pick another article.`,
        409,
      );
    }

    const published = await this.prisma.post.findMany({
      where: { articleId, platform: { in: platforms }, status: 'PUBLISHED' },
      select: { platform: true },
    });
    const publishedSet = new Set(published.map((post) => post.platform));
    const platformsToWrite = platforms.filter((platform) => !publishedSet.has(platform));
    if (!platformsToWrite.length) {
      throw new HttpException(
        'Selected platforms are already published for this article. Unpublish or pick other platforms.',
        400,
      );
    }

    let result: Record<string, unknown>;
    try {
      result = await completeJson(
        postSystemPrompt(platformsToWrite),
        postPrompt(article, editorNotes, platformsToWrite),
      );
    } catch (error) {
      mapAiError(error);
    }

    const imageHeadline = resolveStillHeadline({
      imageHeadline: coerceAiText(result.imageHeadline).trim(),
      articleTitle: article.title,
      articleSummary: article.summary,
    });
    const imagePrompt = enrichSceneWithTopicMotif(
      coerceAiText(result.imagePrompt).trim(),
      [imageHeadline, article.title, article.summary],
    );
    const contentByPlatform: Record<PostPlatform, string> = {
      THREADS: clampThreadsText(coerceAiText(result.threads)),
      INSTAGRAM: normalizeAsciiDashes(coerceAiText(result.instagram)),
      TELEGRAM: normalizeAsciiDashes(coerceAiText(result.telegram)),
      TIKTOK: normalizeAsciiDashes(coerceAiText(result.tiktok)),
    };
    const tiktokCarousel = platformsToWrite.includes('TIKTOK')
      ? this.normalizeTikTokSlides(result.tiktokSlides, article.title)
      : null;

    const posts = await this.prisma.$transaction(async (tx) => {
      await tx.post.deleteMany({
        where: {
          articleId,
          platform: { in: platformsToWrite },
          status: { in: ['DRAFT', 'FAILED', 'APPROVED'] },
        },
      });

      return Promise.all(
        platformsToWrite.map((platform) =>
          tx.post.create({
            data: {
              articleId,
              platform,
              content: contentByPlatform[platform],
              imagePrompt: platform === 'TIKTOK' ? 'TikTok 5-slide carousel (text overlay)' : imagePrompt,
              ...(platform !== 'TIKTOK' ? { imageHeadline } : {}),
              ...(platform === 'TIKTOK' && tiktokCarousel
                ? { carouselJson: tiktokCarousel as object }
                : {}),
            },
          }),
        ),
      );
    });

    await this.prisma.article.update({ where: { id: articleId }, data: { status: 'SELECTED' } });

    const stillImageTarget =
      posts.find((p) => p.platform === 'INSTAGRAM') ||
      posts.find((p) => p.platform === 'TELEGRAM') ||
      posts.find((p) => p.platform === 'THREADS');
    if (stillImageTarget && platformsToWrite.some((p) => p !== 'TIKTOK')) {
      try {
        await this.generatePostImage(stillImageTarget.id, imagePrompt);
      } catch (error) {
        console.error('Image generation failed', error instanceof Error ? error.message : error);
      }
    }

    const tiktokPost = posts.find((p) => p.platform === 'TIKTOK');
    if (tiktokPost) {
      try {
        await this.generateTikTokCarousel(tiktokPost.id);
      } catch (error) {
        console.error('TikTok carousel generation failed', error instanceof Error ? error.message : error);
      }
    }

    return this.prisma.post.findMany({
      where: { articleId },
      orderBy: { platform: 'asc' },
      include: { article: { include: { source: true } } },
    });
  }

  async generatePostImage(postId: string, promptOverride?: string) {
    const post = await this.prisma.post.findUnique({
      where: { id: postId },
      include: { article: { include: { source: true } } },
    });
    if (!post) throw new NotFoundException('Post not found');

    if (post.platform === 'TIKTOK') {
      return this.generateTikTokCarousel(postId);
    }

    const topicParts = [
      post.imageHeadline,
      post.article?.title,
      post.article?.summary,
      promptOverride,
      post.imagePrompt,
    ];
    const basePrompt = enrichSceneWithTopicMotif(
      stripStillBrandStyle(
        promptOverride ||
          post.imagePrompt ||
          'Soft-3D tech news set with concrete topic props, empty lower-center floor for a mascot',
      ),
      topicParts,
    );
    const prompt = applyStillBrandStyle(basePrompt, topicParts);
    const generated = await generateImage(prompt);

    let raw: Buffer | null = null;
    if (generated.b64) {
      raw = Buffer.from(generated.b64, 'base64');
    } else if (generated.url?.startsWith('http')) {
      const { data } = await axios.get<ArrayBuffer>(generated.url, {
        responseType: 'arraybuffer',
        timeout: 60000,
      });
      raw = Buffer.from(data);
    }

    if (!raw) throw new Error('Image generation returned no URL');

    const withMascot = await compositeRandomMascot(raw);
    const topicHeadline = resolveStillHeadline({
      imageHeadline: post.imageHeadline,
      articleTitle: post.article?.title,
      articleSummary: post.article?.summary,
    });
    const composited = await renderStillWithSourceBadge(
      withMascot.image,
      post.article?.source?.name || '',
      post.article?.url,
      topicHeadline,
      post.article?.title,
      post.article?.summary,
    );
    const imageUrl = await this.saveGeneratedBuffer(composited, postId);

    // Text-frame second image is Instagram-only. Threads/Telegram keep a single hero still.
    const stillPosts = await this.prisma.post.findMany({
      where: {
        articleId: post.articleId,
        platform: { in: ['THREADS', 'INSTAGRAM', 'TELEGRAM'] },
        status: { in: ['DRAFT', 'FAILED', 'APPROVED'] },
      },
      select: { id: true, content: true, platform: true },
    });

    const igPost = stillPosts.find((p) => p.platform === 'INSTAGRAM');
    let igDuo: object | null = null;
    if (igPost) {
      const frameBufs = await renderStillTextFrames(igPost.content || post.content);
      const frameUrls: string[] = [];
      for (let i = 0; i < frameBufs.length; i++) {
        frameUrls.push(
          await this.saveGeneratedBuffer(frameBufs[i], `${igPost.id}-frame-${i + 1}`),
        );
      }
      igDuo = buildStillDuo(imageUrl, frameUrls);
    }

    await Promise.all(
      stillPosts.map((still) =>
        this.prisma.post.update({
          where: { id: still.id },
          data: {
            imageUrl,
            imagePrompt: basePrompt,
            imageHeadline: topicHeadline,
            carouselJson:
              still.platform === 'INSTAGRAM' && igDuo ? igDuo : Prisma.DbNull,
          },
        }),
      ),
    );

    return this.prisma.post.findUnique({
      where: { id: postId },
      include: { article: { include: { source: true } } },
    });
  }

  async generateTikTokCarousel(postId: string) {
    const post = await this.prisma.post.findUnique({ where: { id: postId } });
    if (!post) throw new NotFoundException('Post not found');
    if (post.platform !== 'TIKTOK') {
      throw new HttpException('Carousel generation is only for TikTok posts', 400);
    }

    const existing = parseTikTokCarousel(post.carouselJson);
    const slides = existing?.slides?.length
      ? existing.slides.slice(0, TIKTOK_SLIDE_COUNT)
      : this.normalizeTikTokSlides(undefined, 'Dev news').slides;

    while (slides.length < TIKTOK_SLIDE_COUNT) {
      slides.push({
        headline: `Slide ${slides.length + 1}`,
        subtext: 'Developer news',
        imagePrompt:
          'Vertical 9:16 photorealistic tech workspace, dramatic light, no text, no letters, no logos',
      });
    }

    const rendered: TikTokSlide[] = [];
    for (let i = 0; i < TIKTOK_SLIDE_COUNT; i++) {
      const slide = slides[i];
      const prompt = (
        slide.imagePrompt ||
        'Vertical 9:16 cinematic tech scene, no text, no letters, no logos, editorial lighting'
      ).slice(0, 32000);
      const generated = await generateImage(
        `${prompt}. Vertical 9:16 composition. Absolutely no text, letters, watermarks, or logos.`,
      );

      let background: Buffer;
      if (generated.b64) {
        background = Buffer.from(generated.b64, 'base64');
      } else if (generated.url?.startsWith('http')) {
        const { data } = await axios.get<ArrayBuffer>(generated.url, {
          responseType: 'arraybuffer',
          timeout: 60000,
        });
        background = Buffer.from(data);
      } else {
        throw new Error(`TikTok slide ${i + 1}: image generation returned no data`);
      }

      const composited = await renderTikTokSlide(background, slide.headline, slide.subtext);
      const imageUrl = await this.saveGeneratedBuffer(composited, `${postId}-slide-${i + 1}`);
      rendered.push({ ...slide, imagePrompt: prompt, imageUrl });
    }

    const carousel: TikTokCarousel = { slides: rendered };
    await this.prisma.post.update({
      where: { id: postId },
      data: {
        carouselJson: carousel as object,
        imageUrl: rendered[0]?.imageUrl || null,
        imagePrompt: 'TikTok 5-slide carousel (text overlay)',
      },
    });

    return this.prisma.post.findUnique({
      where: { id: postId },
      include: { article: { include: { source: true } } },
    });
  }

  private async saveGeneratedBuffer(buffer: Buffer, key: string) {
    const dir = join(process.cwd(), 'uploads', 'generated');
    await mkdir(dir, { recursive: true });
    const filename = `${key}-${Date.now()}.png`;
    await writeFile(join(dir, filename), buffer);
    return `${this.publicBaseUrl()}/uploads/generated/${filename}`;
  }

  private normalizeTikTokSlides(raw: unknown, fallbackTitle: string): TikTokCarousel {
    const fromAi = Array.isArray(raw) ? raw : [];
    const slides: TikTokSlide[] = [];
    for (let i = 0; i < TIKTOK_SLIDE_COUNT; i++) {
      const item = fromAi[i];
      const row = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
      const headline =
        normalizeAsciiDashes(String(row.headline || '').trim()) ||
        this.defaultSlideHeadline(i, fallbackTitle);
      const subtext =
        normalizeAsciiDashes(String(row.subtext || '').trim()) || this.defaultSlideSubtext(i);
      const imagePrompt =
        String(row.imagePrompt || '').trim() ||
        `Vertical 9:16 photorealistic editorial scene about "${fallbackTitle}", beat ${i + 1}, no text, no letters, no logos`;
      slides.push({ headline, subtext, imagePrompt });
    }
    return { slides };
  }

  private defaultSlideHeadline(index: number, title: string): string {
    const short = title.slice(0, 48);
    const defaults = [
      short || 'Big developer news',
      'What just happened',
      'Why it matters',
      'What to do next',
      'Read the full story',
    ];
    return defaults[index] || short;
  }

  private defaultSlideSubtext(index: number): string {
    const defaults = [
      'Swipe for the breakdown',
      'The key update in plain English',
      'Impact for builders',
      'A practical takeaway',
      'Link in caption',
    ];
    return defaults[index] || '';
  }
}

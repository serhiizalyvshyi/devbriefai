import { HttpException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { access, mkdir, writeFile } from 'fs/promises';
import { join } from 'path';
import axios from 'axios';
import { PrismaService } from '../config/prisma.service';
import { ARTICLE_MAX_AGE_DAYS, newestArticles, publicationWindow } from '../news/article-freshness';
import { RETIRED_SOURCE_NAMES, searchableSource } from '../sources/default-sources';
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
import { createInstagramCarousel, NoArticleVisuals, requireArticleImages } from './instagram-frames';
import { setInstagramFormat } from './instagram-video';
import { parseStillDuo, type StillDuo } from './still-duo';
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

type GenerationProgress = {
  text?: Record<string, unknown>;
  instagram?: StillDuo;
  saveText: (text: Record<string, unknown>) => Promise<void>;
  saveInstagram: (carousel: StillDuo) => Promise<void>;
  saveDraftIds: (tx: Prisma.TransactionClient, ids: string[]) => Promise<void>;
};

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
  private readonly logger = new Logger(AiService.name);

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
        posts: { some: { status: { in: ['APPROVED', 'PUBLISHING', 'PUBLISHED'] } } },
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
      where: {
        status: 'NEW',
        source: { ...searchableSource, enabled: true },
        publishedAt: publicationWindow(),
      },
      orderBy: newestArticles,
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
      where: {
        status: 'SELECTED',
        source: { ...searchableSource, enabled: true },
        publishedAt: publicationWindow(),
        posts: { none: {} },
      },
      orderBy: newestArticles,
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
      try {
        await this.generateForArticle(article.id);
      } catch (error) {
        if (!(error instanceof NoArticleVisuals)) throw error;
        // Keep the article available for manual selection on other platforms.
        await this.prisma.article.update({
          where: { id: article.id }, data: { status: 'SCORED', aiReason: error.message },
        });
        continue;
      }
      covered.push({ id: article.id, title: article.title, summary: article.summary });
      generated++;
    }
    return { generated, skippedDuplicates };
  }

  async generateForArticle(
    articleId: string, editorNotes?: string, platformsInput?: string[], progress?: GenerationProgress,
  ) {
    const platforms = normalizePlatforms(platformsInput);
    const article = await this.prisma.article.findUnique({
      where: { id: articleId },
      include: { source: true },
    });
    if (!article) throw new NotFoundException('Article not found');

    const existing = await this.prisma.post.findMany({
      where: { articleId, platform: { in: platforms } },
      select: { platform: true, status: true, carouselJson: true },
    });
    if (!existing.length && !progress?.text && !progress?.instagram) {
      const { gte, lte } = publicationWindow();
      if (!article.publishedAt || article.publishedAt < gte || article.publishedAt > lte ||
          RETIRED_SOURCE_NAMES.includes(article.source.name)) {
        throw new HttpException(
          `Reload articles and choose a story published in the last ${ARTICLE_MAX_AGE_DAYS} days from an active source.`, 409,
        );
      }
    }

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

    const publishedSet = new Set(existing.filter(post => post.status === 'PUBLISHED' || post.status === 'PUBLISHING').map(post => post.platform));
    const platformsToWrite = platforms.filter((platform) => !publishedSet.has(platform));
    if (!platformsToWrite.length) {
      throw new HttpException(
        'Selected platforms are already published for this article. Unpublish or pick other platforms.',
        400,
      );
    }

    const wantsInstagram = platformsToWrite.includes('INSTAGRAM');
    const checkpoint = wantsInstagram ? progress?.instagram : undefined;
    const files = await Promise.all(checkpoint?.slides.map(slide => this.generatedFileExists(slide.imageUrl)) ?? []);
    const preparedSlides = files.length && files.every(Boolean) ? checkpoint : undefined;
    this.logger.log(`Loading article material for ${articleId}`);
    const candidates = wantsInstagram && !preparedSlides
      ? await requireArticleImages(article.url) : undefined;
    const figures = candidates?.map(({ description, context }) => ({ description, context }));
    let result: Record<string, unknown>;
    try {
      result = progress?.text ?? await completeJson(
        postSystemPrompt(platformsToWrite),
        postPrompt(article, editorNotes, platformsToWrite, figures),
      );
    } catch (error) {
      mapAiError(error);
    }
    if (progress && !progress.text) await progress.saveText(result);

    const coverHeadline = normalizeAsciiDashes(coerceAiText(result.imageHeadline).trim());
    const imageHeadline = resolveStillHeadline({
      imageHeadline: coverHeadline,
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

    // Verify and render before replacing any drafts. A rejected story leaves existing work intact.
    let carousel: StillDuo | undefined;
    if (candidates || preparedSlides) {
      this.logger.log(`Preparing Instagram slides for article ${articleId}`);
      const saved = parseStillDuo(existing.find(post => post.platform === 'INSTAGRAM')?.carouselJson);
      const slides = preparedSlides ?? await createInstagramCarousel({
        id: randomUUID(), content: contentByPlatform.INSTAGRAM, headline: coverHeadline || article.title,
        articleTitle: article.title, summary: article.summary,
        source: article.source.name, articleUrl: article.url, candidates,
      });
      const format = checkpoint?.format ?? saved?.format ?? 'reel';
      this.logger.log(`Rendering Instagram ${format} for article ${articleId} (${slides.slides.length} slides)`);
      await progress?.saveInstagram({ ...slides, format });
      carousel = await setInstagramFormat(slides, format, progress?.saveInstagram);
      if (saved?.reelAudio) carousel.reelAudio = saved.reelAudio;
    }

    const posts = await this.prisma.$transaction(async (tx) => {
      await tx.post.deleteMany({
        where: {
          articleId,
          platform: { in: platformsToWrite },
          status: { in: ['DRAFT', 'FAILED', 'APPROVED'] },
        },
      });

      const created = await Promise.all(
        platformsToWrite.map((platform) =>
          tx.post.create({
            data: {
              articleId,
              platform,
              content: contentByPlatform[platform],
              ...(platform === 'INSTAGRAM' && carousel ? {
                imageUrl: carousel.slides[0].imageUrl,
                carouselJson: carousel as object,
              } : {}),
              imagePrompt: platform === 'TIKTOK' ? 'TikTok 5-slide carousel (text overlay)' :
                platform === 'INSTAGRAM' ? null : imagePrompt,
              ...(platform !== 'TIKTOK' ? {
                imageHeadline: platform === 'INSTAGRAM' ? coverHeadline || article.title : imageHeadline,
              } : {}),
              ...(platform === 'TIKTOK' && tiktokCarousel
                ? { carouselJson: tiktokCarousel as object }
                : {}),
            },
          }),
        ),
      );
      await progress?.saveDraftIds(tx, created.map(post => post.id));
      return created;
    });

    return this.finishDraftGeneration(articleId, posts);
  }

  async resumeDraftGeneration(articleId: string, ids: string[]) {
    const drafts = await this.prisma.post.findMany({ where: { id: { in: ids }, status: 'DRAFT' } });
    const instagram = drafts.find(post => post.platform === 'INSTAGRAM');
    const carousel = parseStillDuo(instagram?.carouselJson);
    if (instagram && carousel) {
      const urls = carousel.slides.flatMap(slide => [slide.imageUrl, slide.videoUrl]);
      urls.push(carousel.reelUrl);
      const files = await Promise.all(urls.filter(Boolean).map(url => this.generatedFileExists(url)));
      if (files.includes(false)) await this.generatePostImage(instagram.id);
    }
    return this.finishDraftGeneration(articleId, drafts);
  }

  private async generatedFileExists(url?: string) {
    const path = new URL(url ?? '/', 'http://localhost').pathname;
    const name = path.match(/^\/uploads\/generated\/([\w-]+\.(?:jpg|png|mp4))$/)?.[1];
    return !!name && await access(join(process.cwd(), 'uploads', 'generated', name)).then(() => true, () => false);
  }

  private async finishDraftGeneration(
    articleId: string,
    posts: { id: string; platform: string; imageUrl: string | null; imagePrompt: string | null }[],
  ) {
    await this.prisma.article.update({ where: { id: articleId }, data: { status: 'SELECTED' } });

    const sharedStill = posts.find(p => p.platform === 'TELEGRAM' || p.platform === 'THREADS');
    if (sharedStill && (!sharedStill.imageUrl || !await this.generatedFileExists(sharedStill.imageUrl))) {
      try {
        await this.generatePostImage(sharedStill.id, sharedStill.imagePrompt ?? undefined);
      } catch (error) {
        console.error('Image generation failed', error instanceof Error ? error.message : error);
      }
    }

    const tiktokPost = posts.find((p) => p.platform === 'TIKTOK');
    if (tiktokPost && (!tiktokPost.imageUrl || !await this.generatedFileExists(tiktokPost.imageUrl))) {
      try {
        await this.generateTikTokCarousel(tiktokPost.id);
      } catch {
        await this.prisma.post.updateMany({
          where: { id: tiktokPost.id, status: 'DRAFT' },
          data: { status: 'FAILED', error: 'Unable to generate all five TikTok slides. Check the image provider and use New carousel to retry.' },
        });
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
    if (post.platform === 'INSTAGRAM') {
      const saved = parseStillDuo(post.carouselJson);
      const format = saved?.format;
      const slides = await createInstagramCarousel({
        id: post.id,
        content: post.content,
        headline: post.imageHeadline?.trim() || post.article.title,
        articleTitle: post.article.title, summary: post.article.summary,
        source: post.article.source.name,
        articleUrl: post.article.url,
      });
      const carousel = format ? await setInstagramFormat(slides, format) : slides;
      if (saved?.reelAudio) carousel.reelAudio = saved.reelAudio;
      return this.prisma.post.update({
        where: { id: post.id, updatedAt: post.updatedAt },
        data: {
          imageUrl: carousel.slides[0].imageUrl,
          carouselJson: carousel as object,
          imagePrompt: null,
        },
        include: { article: { include: { source: true } } },
      });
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

    const stillPosts = await this.prisma.post.findMany({
      where: {
        articleId: post.articleId,
        platform: { in: ['THREADS', 'TELEGRAM'] },
        status: { in: ['DRAFT', 'FAILED', 'APPROVED'] },
      },
      select: { id: true },
    });

    await Promise.all(
      stillPosts.map((still) =>
        this.prisma.post.update({
          where: { id: still.id },
          data: {
            imageUrl,
            imagePrompt: basePrompt,
            imageHeadline: topicHeadline,
            carouselJson: Prisma.DbNull,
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
    if (!['DRAFT', 'FAILED'].includes(post.status)) {
      throw new HttpException('Unapprove the TikTok post before changing its slides.', 409);
    }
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
      const imageUrl = await this.saveGeneratedBuffer(composited, `${postId}-slide-${i + 1}`, 'jpg');
      rendered.push({ ...slide, imagePrompt: prompt, imageUrl });
    }

    const carousel: TikTokCarousel = { slides: rendered };
    await this.prisma.post.update({
      where: { id: postId, status: { in: ['DRAFT', 'FAILED'] } },
      data: {
        carouselJson: carousel as object,
        imageUrl: rendered[0]?.imageUrl || null,
        imagePrompt: 'TikTok 5-slide carousel (text overlay)',
        status: 'DRAFT', error: null,
      },
    });

    return this.prisma.post.findUnique({
      where: { id: postId },
      include: { article: { include: { source: true } } },
    });
  }

  private async saveGeneratedBuffer(buffer: Buffer, key: string, extension = 'png') {
    const dir = join(process.cwd(), 'uploads', 'generated');
    await mkdir(dir, { recursive: true });
    const filename = `${key}-${Date.now()}.${extension}`;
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

import { BadGatewayException, BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { isIP } from 'node:net';
import axios from 'axios';
import { PrismaService } from '../../config/prisma.service';
import { publicLookup } from '../../ai/article-images';
import { carouselImageUrls, parseTikTokCarousel, TIKTOK_SLIDE_COUNT } from '../../ai/tiktok-carousel';
import { SITE, TikTokService } from '../../tiktok/tiktok.service';

type Creator = {
  creator_nickname: string; creator_username: string; privacy_level_options: string[]; comment_disabled: boolean;
};

export type DirectPost = {
  id: string; revision: string; openId: string; privacy: string; comments: boolean;
  confirmed: boolean; ownBrand: boolean; branded: boolean; title: string;
};

const mediaError = () => new BadRequestException(
  'TikTok needs five public HTTPS JPEGs. Check the verified site URL, media route and stored slides. Use New carousel for older PNG drafts.',
);

export function photoUrls(json: unknown) {
  const carousel = parseTikTokCarousel(json);
  const urls = carouselImageUrls(carousel);
  if (carousel?.slides.length !== TIKTOK_SLIDE_COUNT || urls.length !== TIKTOK_SLIDE_COUNT) throw mediaError();
  return urls.map(raw => {
    try {
      const original = new URL(raw);
      const name = original.pathname.match(/^\/uploads\/generated\/([a-zA-Z0-9_-]+-slide-[1-5]-\d+\.jpg)$/)?.[1];
      const url = new URL(name ? SITE() + '/tiktok-media/' + name : raw);
      const host = url.hostname;
      if (url.protocol !== 'https:' || url.port || url.username || url.password || !host.includes('.') ||
          isIP(host) || host.endsWith('.local') || host.endsWith('.localhost') ||
          !/\.jpe?g$/i.test(url.pathname)) throw mediaError();
      return url.href;
    } catch { throw mediaError(); }
  });
}

async function checkPhotos(urls: string[]) {
  await Promise.all(urls.map(async url => {
    const response = await axios.head(url, {
      timeout: 12000, maxRedirects: 0, proxy: false, httpsAgent: false, lookup: publicLookup,
    }).catch(() => { throw mediaError(); });
    if (response.status !== 200 || !/^image\/jpeg\b/i.test(String(response.headers['content-type'])) ||
        Number(response.headers['content-length']) === 0) throw mediaError();
  }));
}

@Injectable()
export class TikTokPublisher {
  constructor(private prisma: PrismaService, private tiktok: TikTokService) {}

  private async draft(id: string) {
    if (typeof id !== 'string' || !id) throw new BadRequestException('Select a TikTok draft.');
    const post = await this.prisma.post.findUnique({ where: { id } });
    if (post?.platform !== 'TIKTOK' || post.status !== 'APPROVED') {
      throw new ConflictException('Approve this TikTok draft before posting.');
    }
    if (!post.content.trim() || post.content.length > 4000) {
      throw new BadRequestException('Edit the caption to contain 1–4000 characters, then approve again.');
    }
    return post;
  }

  private async creator(session: string) {
    const { openId, displayName, result } = await this.tiktok.posting<Creator>(session, 'creator_info/query', {});
    const privateOnly = process.env.TIKTOK_PRIVACY_LEVEL?.trim() !== 'CREATOR_OPTIONS';
    const options = result.privacy_level_options;
    if (!options?.length || (privateOnly && !options.includes('SELF_ONLY'))) {
      throw new BadRequestException('No eligible visibility options. Check your TikTok account privacy and try later.');
    }
    return { openId, displayName: result.creator_nickname || displayName, username: result.creator_username,
      options, privateOnly, commentsDisabled: result.comment_disabled !== false };
  }

  async review(session: string, id: string) {
    const post = await this.draft(id);
    const creator = await this.creator(session);
    const slides = photoUrls(post.carouselJson);
    return { ...creator, slides, caption: post.content, revision: post.updatedAt.toISOString() };
  }

  async publish(session: string, input: DirectPost) {
    if (input?.confirmed !== true || typeof input.comments !== 'boolean' || typeof input.ownBrand !== 'boolean' ||
        typeof input.branded !== 'boolean' || typeof input.title !== 'string' || input.title.length > 90) {
      throw new BadRequestException('Review the post and explicitly confirm sharing to TikTok.');
    }
    const post = await this.draft(input.id);
    const creator = await this.creator(session);
    if (input.revision !== post.updatedAt.toISOString() || input.openId !== creator.openId ||
        !creator.options.includes(input.privacy) || (creator.privateOnly && input.privacy !== 'SELF_ONLY') ||
        (input.comments && creator.commentsDisabled) ||
        (input.branded && input.privacy === 'SELF_ONLY')) {
      throw new ConflictException('The draft, account or available settings changed. Review the post again.');
    }
    const images = photoUrls(post.carouselJson);
    await checkPhotos(images);
    const claim = await this.prisma.post.updateMany({
      where: { id: post.id, status: 'APPROVED', updatedAt: post.updatedAt, platform: 'TIKTOK' },
      data: { status: 'PUBLISHING', externalId: null, error: null },
    });
    if (!claim.count) throw new ConflictException('This post changed or is already being sent.');
    let publishId: string;
    try {
      const { result } = await this.tiktok.posting<{ publish_id: string }>(session, 'content/init', {
        media_type: 'PHOTO', post_mode: 'DIRECT_POST', is_aigc: true,
        post_info: {
          title: input.title.trim(), description: post.content, privacy_level: input.privacy,
          disable_comment: !input.comments, auto_add_music: false,
          brand_content_toggle: input.branded, brand_organic_toggle: input.ownBrand,
        },
        source_info: { source: 'PULL_FROM_URL', photo_cover_index: 0, photo_images: images },
      }, creator.openId);
      if (!result.publish_id) throw new BadGatewayException('TikTok did not return a publish ID. Check TikTok before retrying.');
      publishId = result.publish_id;
    } catch (err) {
      await this.prisma.post.update({ where: { id: post.id }, data: { status: 'APPROVED' } });
      throw err;
    }
    await this.prisma.post.update({ where: { id: post.id }, data: { externalId: publishId } });
    return { publish_id: publishId };
  }

  async status(session: string, id: string) {
    if (!id || typeof id !== 'string') throw new BadRequestException('Select a TikTok post.');
    const post = await this.prisma.post.findUnique({ where: { id } });
    if (post?.platform !== 'TIKTOK' || !post.externalId) throw new BadRequestException('Missing TikTok publish ID.');
    if (post.status !== 'PUBLISHING') return { status: post.status, error: post.error };
    const { result } = await this.tiktok.posting<{ status: string; fail_reason?: string }>(
      session, 'status/fetch', { publish_id: post.externalId },
    );
    const complete = result.status === 'PUBLISH_COMPLETE';
    if (!complete && result.status !== 'FAILED') return { status: 'PUBLISHING' };
    const status = complete ? 'PUBLISHED' : 'FAILED';
    const error = complete ? null : 'TikTok could not publish this post (' + (result.fail_reason || 'unknown') + ').';
    await this.prisma.post.updateMany({
      where: { id, status: 'PUBLISHING', externalId: post.externalId },
      data: { status, error, publishedAt: complete ? new Date() : null },
    });
    return { status, error };
  }
}

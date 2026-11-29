import { Injectable } from '@nestjs/common';
import axios, { AxiosError } from 'axios';
import { Publisher } from '../publisher.interface';

@Injectable()
export class TikTokPublisher implements Publisher {
  async publish(
    content: string,
    articleUrl?: string,
    _imageUrl?: string,
    options?: { imageUrls?: string[] },
  ) {
    const token = await this.resolveAccessToken();
    const images = (options?.imageUrls || []).filter((url) => this.isPublicHttps(url));
    if (!images.length) {
      throw new Error(
        'TikTok needs public HTTPS slide URLs. Set PUBLIC_API_URL to a reachable HTTPS base (e.g. ngrok) and regenerate the TikTok carousel.',
      );
    }

    const privacy =
      process.env.TIKTOK_PRIVACY_LEVEL ||
      (await this.queryDefaultPrivacy(token)) ||
      'SELF_ONLY';

    const description = this.buildDescription(content, articleUrl);
    const title = this.buildTitle(content);

    try {
      const { data } = await axios.post(
        'https://open.tiktokapis.com/v2/post/publish/content/init/',
        {
          media_type: 'PHOTO',
          post_mode: 'DIRECT_POST',
          post_info: {
            title,
            description,
            privacy_level: privacy,
            disable_comment: false,
            auto_add_music: true,
            brand_content_toggle: false,
            brand_organic_toggle: false,
          },
          source_info: {
            source: 'PULL_FROM_URL',
            photo_cover_index: 0,
            photo_images: images,
          },
          is_aigc: true,
        },
        {
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json; charset=UTF-8',
          },
          timeout: 60000,
        },
      );

      if (data?.error?.code && data.error.code !== 'ok') {
        throw new Error(data.error.message || data.error.code);
      }

      return {
        externalId: String(data?.data?.publish_id || ''),
        raw: data,
      };
    } catch (error) {
      throw new Error(formatTikTokError(error));
    }
  }

  private buildTitle(content: string): string {
    const first = content.trim().split(/\n+/)[0] || 'DevBrief AI';
    return first.slice(0, 90);
  }

  private buildDescription(content: string, articleUrl?: string): string {
    const body = content.trim();
    const url = (articleUrl || '').trim();
    const withLink =
      url && !body.includes(url) ? `${body}\n\nSource: ${url}` : body;
    return withLink.slice(0, 4000);
  }

  private async resolveAccessToken(): Promise<string> {
    const token = process.env.TIKTOK_ACCESS_TOKEN?.trim();
    if (!token) throw new Error('TIKTOK_ACCESS_TOKEN missing');

    const refresh = process.env.TIKTOK_REFRESH_TOKEN?.trim();
    const clientKey = process.env.TIKTOK_CLIENT_KEY?.trim();
    const clientSecret = process.env.TIKTOK_CLIENT_SECRET?.trim();
    if (!refresh || !clientKey || !clientSecret) return token;

    try {
      const body = new URLSearchParams({
        client_key: clientKey,
        client_secret: clientSecret,
        grant_type: 'refresh_token',
        refresh_token: refresh,
      });
      const { data } = await axios.post(
        'https://open.tiktokapis.com/v2/oauth/token/',
        body.toString(),
        { headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, timeout: 20000 },
      );
      if (data?.access_token) {
        process.env.TIKTOK_ACCESS_TOKEN = data.access_token;
        if (data.refresh_token) process.env.TIKTOK_REFRESH_TOKEN = data.refresh_token;
        return data.access_token as string;
      }
    } catch {
      // Fall back to the configured access token.
    }
    return token;
  }

  private async queryDefaultPrivacy(token: string): Promise<string | undefined> {
    try {
      const { data } = await axios.post(
        'https://open.tiktokapis.com/v2/post/publish/creator_info/query/',
        {},
        {
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json; charset=UTF-8',
          },
          timeout: 20000,
        },
      );
      const options = data?.data?.privacy_level_options as string[] | undefined;
      if (!options?.length) return undefined;
      if (options.includes('PUBLIC_TO_EVERYONE')) return 'PUBLIC_TO_EVERYONE';
      return options[0];
    } catch {
      return undefined;
    }
  }

  private isPublicHttps(url: string): boolean {
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:') return false;
      const host = parsed.hostname.toLowerCase();
      if (host === 'localhost' || host === '127.0.0.1' || host.endsWith('.local')) return false;
      return true;
    } catch {
      return false;
    }
  }
}

function formatTikTokError(error: unknown): string {
  if (error instanceof AxiosError) {
    const data = error.response?.data as
      | { error?: { message?: string; code?: string }; message?: string }
      | undefined;
    const msg = data?.error?.message || data?.message || error.message;
    const code = data?.error?.code;
    return `TikTok: ${msg}${code ? ` (${code})` : ''}`;
  }
  return error instanceof Error ? `TikTok: ${error.message}` : `TikTok: ${String(error)}`;
}

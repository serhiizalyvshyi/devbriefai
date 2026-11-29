import { Injectable } from '@nestjs/common';
import axios, { AxiosError } from 'axios';
import { Publisher, type PublishOptions } from '../publisher.interface';

@Injectable()
export class InstagramPublisher implements Publisher {
  async publish(
    content: string,
    articleUrl?: string,
    imageUrlOverride?: string,
    options?: PublishOptions,
  ) {
    const token = process.env.INSTAGRAM_ACCESS_TOKEN;
    const userId = process.env.INSTAGRAM_USER_ID;
    const fallback = process.env.INSTAGRAM_DEFAULT_IMAGE_URL;
    const version = process.env.META_GRAPH_VERSION || 'v23.0';
    if (!token || !userId) throw new Error('Instagram credentials missing');

    const duo = (options?.imageUrls || [])
      .map((url) => this.resolvePublicImageUrl(url))
      .filter((url): url is string => Boolean(url));
    const single = this.resolvePublicImageUrl(imageUrlOverride, fallback);
    const images = duo.length >= 2 ? duo.slice(0, 10) : single ? [single] : [];

    if (!images.length) {
      throw new Error(
        'No public image for Instagram. Set PUBLIC_API_URL to a public HTTPS URL (e.g. ngrok → :4000) so /uploads can be fetched, or set INSTAGRAM_DEFAULT_IMAGE_URL.',
      );
    }

    const base = `https://graph.facebook.com/${version}/${userId}`;
    try {
      let creationId: string | undefined;

      if (images.length === 1) {
        const container = await axios.post(`${base}/media`, null, {
          params: { image_url: images[0], caption: content, access_token: token },
        });
        creationId = container.data?.id as string | undefined;
      } else {
        const childIds: string[] = [];
        for (const imageUrl of images) {
          const child = await axios.post(`${base}/media`, null, {
            params: {
              image_url: imageUrl,
              is_carousel_item: true,
              access_token: token,
            },
          });
          const childId = child.data?.id as string | undefined;
          if (!childId) throw new Error('Instagram carousel item creation failed');
          await this.waitUntilContainerReady(childId, token, version);
          childIds.push(childId);
        }
        const album = await axios.post(`${base}/media`, null, {
          params: {
            media_type: 'CAROUSEL',
            children: childIds.join(','),
            caption: content,
            access_token: token,
          },
        });
        creationId = album.data?.id as string | undefined;
      }

      if (!creationId) throw new Error('Instagram media container creation failed');
      await this.waitUntilContainerReady(creationId, token, version);

      const publish = await axios.post(`${base}/media_publish`, null, {
        params: { creation_id: creationId, access_token: token },
      });
      const externalId = String(publish.data?.id || '');

      const link = (articleUrl || extractUrl(content) || '').trim();
      if (externalId && link) {
        try {
          await axios.post(`https://graph.facebook.com/${version}/${externalId}/comments`, null, {
            params: { message: `Source: ${link}`, access_token: token },
          });
        } catch (commentError) {
          console.warn(
            `[Instagram] First-comment skipped (need instagram_manage_comments): ${formatMetaError('Instagram', commentError)}`,
          );
        }
      }

      return { externalId, raw: publish.data };
    } catch (error) {
      throw new Error(formatMetaError('Instagram', error));
    }
  }

  private resolvePublicImageUrl(override?: string, fallback?: string): string | undefined {
    for (const candidate of [override, fallback]) {
      if (!candidate) continue;
      const rewritten = this.rewriteLocalUploadUrl(candidate);
      if (rewritten && this.isPublicHttpUrl(rewritten)) return rewritten;
      if (this.isPublicHttpUrl(candidate)) return candidate;
    }
    return undefined;
  }

  private rewriteLocalUploadUrl(url: string): string | undefined {
    try {
      const parsed = new URL(url);
      if (!parsed.pathname.startsWith('/uploads/')) return undefined;
      const publicBase = (process.env.PUBLIC_API_URL || '').replace(/\/$/, '');
      if (!publicBase || !this.isPublicHttpUrl(publicBase)) return undefined;
      return `${publicBase}${parsed.pathname}`;
    } catch {
      return undefined;
    }
  }

  private isPublicHttpUrl(url: string): boolean {
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:') return false;
      const host = parsed.hostname.toLowerCase();
      if (host === 'localhost' || host === '127.0.0.1' || host.endsWith('.local')) return false;
      if (host === 'ibb.co') return false;
      return true;
    } catch {
      return false;
    }
  }

  private async waitUntilContainerReady(creationId: string, token: string, version: string) {
    const statusUrl = `https://graph.facebook.com/${version}/${creationId}`;
    for (let attempt = 0; attempt < 12; attempt++) {
      const { data } = await axios.get(statusUrl, {
        params: { fields: 'status_code,status', access_token: token },
      });
      const code = String(data?.status_code || '');
      if (code === 'FINISHED') return;
      if (code === 'ERROR' || code === 'EXPIRED') {
        throw new Error(`Instagram media container ${code}: ${data?.status || 'unknown'}`);
      }
      await new Promise((r) => setTimeout(r, 2000));
    }
    throw new Error('Instagram media container not ready (timeout). Try again in a few seconds.');
  }
}

function extractUrl(text: string): string | undefined {
  const match = text.match(/https?:\/\/\S+/i);
  return match?.[0]?.replace(/[),.;]+$/, '');
}

function formatMetaError(platform: string, error: unknown): string {
  if (error instanceof AxiosError) {
    const data = error.response?.data as
      | { error?: { message?: string; code?: number; error_subcode?: number } }
      | undefined;
    const meta = data?.error;
    if (meta?.message) {
      return `${platform}: ${meta.message}${meta.code != null ? ` (code ${meta.code})` : ''}`;
    }
    return `${platform}: ${error.message}`;
  }
  return error instanceof Error ? error.message : String(error);
}

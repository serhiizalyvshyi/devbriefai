import { Injectable } from '@nestjs/common';
import axios, { AxiosError } from 'axios';
import { createReadStream } from 'node:fs';
import { lstat } from 'node:fs/promises';
import { join } from 'node:path';
import { isStablePublicImageUrl, toMetaFetchableImageUrl } from '../../common/meta-public-image';
import { Publisher, type PublishOptions } from '../publisher.interface';
import { audioGraphVersion, isAudioChoice } from './instagram-audio';

type VideoSource = { url: string } | { path: string; size: number };

async function resolveVideo(url: string): Promise<VideoSource> {
  if (isStablePublicImageUrl(url)) return { url };
  const name = new URL(url, 'http://localhost').pathname.match(/^\/uploads\/generated\/([a-zA-Z0-9_-]+\.mp4)$/)?.[1];
  if (!name) throw new Error('Use a generated Instagram video or a public HTTPS MP4 URL.');
  const path = join(process.cwd(), 'uploads', 'generated', name);
  const file = await lstat(path).catch(() => null);
  if (!file?.isFile() || !file.size) {
    throw new Error(`Instagram video ${name} is missing or empty. Render it again or use a public HTTPS MP4 URL.`);
  }
  return { path, size: file.size };
}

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
    const audio = options?.reelAudio;
    if (audio && (!options?.reelUrl || !isAudioChoice(audio))) throw new Error('Invalid Instagram Reel audio.');
    const version = audio ? audioGraphVersion() : process.env.META_GRAPH_VERSION || 'v23.0';
    if (!token || !userId) throw new Error('Instagram credentials missing');

    const rawDuo = (options?.imageUrls || []).filter(Boolean);
    const images: string[] = [];
    const videos = options?.videoUrls;
    const reel = options?.reelUrl;
    if (videos || reel) {
      if (videos && (videos.length < 2 || videos.length > 10 || reel)) {
        throw new Error('Expected 2–10 videos for an Instagram carousel.');
      }
    } else if (rawDuo.length >= 2) {
      for (const url of rawDuo.slice(0, 10)) {
        const hosted = await toMetaFetchableImageUrl(url);
        if (hosted) images.push(hosted);
      }
    } else {
      const single = await toMetaFetchableImageUrl(imageUrlOverride, fallback);
      if (single) images.push(single);
    }

    if (!images.length && !videos && !reel) {
      throw new Error(
        'No Meta-fetchable image for Instagram. Local /uploads files are re-hosted automatically; ensure the PNG exists under uploads/, or set INSTAGRAM_DEFAULT_IMAGE_URL to a direct HTTPS image (not ngrok-free / ibb.co landing pages).',
      );
    }

    const base = `https://graph.facebook.com/${version}/${userId}`;
    // Check every local clip before opening any upload sessions.
    const sources = await Promise.all((videos ?? (reel ? [reel] : [])).map(resolveVideo));
    const createVideo = async (source: VideoSource, fields: Record<string, unknown>) => {
      const { data } = await axios.post(`${base}/media`, null, {
        params: {
          ...fields, thumb_offset: 3000, access_token: token,
          ...('url' in source ? { video_url: source.url } : { upload_type: 'resumable' }),
        },
      });
      if (!data?.id) throw new Error('Instagram video container creation failed');
      if ('path' in source) {
        // Only send credentials and bytes to Meta's upload host.
        if (!/^\d+$/.test(data.id)) throw new Error('Invalid Instagram upload container ID');
        const endpoint = `https://rupload.facebook.com/ig-api-upload/${version}/${data.id}`;
        const stream = createReadStream(source.path);
        try {
          const upload = await axios.post(endpoint, stream, {
            headers: {
              Authorization: `OAuth ${token}`, offset: '0', file_size: String(source.size),
              'Content-Length': String(source.size), 'Content-Type': 'application/octet-stream',
            },
            maxRedirects: 0, maxBodyLength: Infinity, timeout: 120_000,
          });
          if (upload.data?.success !== true) {
            throw new Error(`Instagram video upload failed: ${upload.data?.message || 'No confirmation from Meta'}`);
          }
        } finally {
          stream.destroy();
        }
      }
      return String(data.id);
    };
    try {
      let creationId: string | undefined;

      if (reel) {
        creationId = await createVideo(sources[0], {
          media_type: 'REELS', caption: content,
          ...(audio ? { audio_configuration: JSON.stringify({ audio_id: audio.id, audio_volume: audio.volume }) } : {}),
        });
      } else if (images.length === 1) {
        const container = await axios.post(`${base}/media`, null, {
          params: { image_url: images[0], caption: content, access_token: token },
        });
        creationId = container.data?.id as string | undefined;
      } else {
        const childIds: string[] = [];
        for (const [index, url] of (videos ?? images).entries()) {
          const childId = videos
            ? await createVideo(sources[index], { media_type: 'VIDEO', is_carousel_item: true })
            : (await axios.post(`${base}/media`, null, {
                params: { image_url: url, is_carousel_item: true, access_token: token },
              })).data?.id;
          if (!childId) throw new Error('Instagram carousel item creation failed');
          await this.waitUntilContainerReady(childId, token, version, Boolean(videos));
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
      await this.waitUntilContainerReady(creationId, token, version, Boolean(reel || videos));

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

  private async waitUntilContainerReady(creationId: string, token: string, version: string, video = false) {
    const statusUrl = `https://graph.facebook.com/${version}/${creationId}`;
    for (let attempt = 0; attempt < (video ? 30 : 12); attempt++) {
      const { data } = await axios.get(statusUrl, {
        params: { fields: 'status_code,status', access_token: token },
      });
      const code = String(data?.status_code || '');
      if (code === 'FINISHED') return;
      if (code === 'ERROR' || code === 'EXPIRED') {
        throw new Error(`Instagram media container ${code}: ${data?.status || 'unknown'}`);
      }
      await new Promise((r) => setTimeout(r, video ? 5000 : 2000));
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
      | {
          error?: {
            message?: string;
            code?: number;
            error_subcode?: number;
            error_user_msg?: string;
          };
        }
      | undefined;
    const meta = data?.error;
    if (meta?.message) {
      const parts = [
        meta.message,
        meta.code != null ? `(code ${meta.code})` : '',
        meta.error_subcode != null ? `subcode ${meta.error_subcode}` : '',
        meta.error_user_msg ? `- ${meta.error_user_msg}` : '',
      ].filter(Boolean);
      return `${platform}: ${parts.join(' ')}`;
    }
    return `${platform}: ${error.message}`;
  }
  return error instanceof Error ? error.message : String(error);
}

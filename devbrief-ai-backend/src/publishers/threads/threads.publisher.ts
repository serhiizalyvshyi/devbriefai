import { Injectable } from '@nestjs/common';
import axios, { AxiosError } from 'axios';
import { toMetaFetchableImageUrl } from '../../common/meta-public-image';
import { clampThreadsText } from '../../common/threads-text';
import { Publisher, type PublishOptions } from '../publisher.interface';

@Injectable()
export class ThreadsPublisher implements Publisher {
  async publish(
    content: string,
    _articleUrl?: string,
    imageUrlOverride?: string,
    options?: PublishOptions,
  ) {
    const token = process.env.THREADS_ACCESS_TOKEN;
    const userId = process.env.THREADS_USER_ID;
    const version = process.env.THREADS_GRAPH_VERSION || 'v1.0';
    if (!token || !userId) throw new Error('Threads credentials missing');

    const rawDuo = (options?.imageUrls || []).filter(Boolean);
    const images: string[] = [];
    if (rawDuo.length >= 2) {
      for (const url of rawDuo.slice(0, 10)) {
        const hosted = await toMetaFetchableImageUrl(url);
        if (hosted) images.push(hosted);
      }
    } else {
      const single = await toMetaFetchableImageUrl(
        imageUrlOverride,
        process.env.INSTAGRAM_DEFAULT_IMAGE_URL,
      );
      if (single) images.push(single);
    }

    const base = `https://graph.threads.net/${version}/${userId}`;
    const text = clampThreadsText(content);

    try {
      let creationId: string | undefined;

      if (images.length >= 2) {
        const childIds: string[] = [];
        for (const imageUrl of images) {
          const child = await axios.post(`${base}/threads`, null, {
            params: {
              media_type: 'IMAGE',
              image_url: imageUrl,
              is_carousel_item: true,
              access_token: token,
            },
          });
          const childId = child.data?.id as string | undefined;
          if (!childId) throw new Error('Threads carousel item creation failed');
          await this.waitUntilContainerReady(childId, token, version);
          childIds.push(childId);
        }
        const album = await axios.post(`${base}/threads`, null, {
          params: {
            media_type: 'CAROUSEL',
            children: childIds.join(','),
            text,
            access_token: token,
          },
        });
        creationId = album.data?.id as string | undefined;
      } else {
        const createParams: Record<string, string> = {
          text,
          access_token: token,
        };
        if (images[0]) {
          createParams.media_type = 'IMAGE';
          createParams.image_url = images[0];
        } else {
          createParams.media_type = 'TEXT';
        }
        const create = await axios.post(`${base}/threads`, null, { params: createParams });
        creationId = create.data?.id as string | undefined;
        if (images[0] && creationId) {
          await this.waitUntilContainerReady(creationId, token, version);
        }
      }

      if (!creationId) throw new Error('Threads container creation failed');
      if (images.length >= 2) {
        await this.waitUntilContainerReady(creationId, token, version);
      }

      const publish = await axios.post(`${base}/threads_publish`, null, {
        params: { creation_id: creationId, access_token: token },
      });
      return { externalId: String(publish.data?.id || ''), raw: publish.data };
    } catch (error) {
      throw new Error(formatMetaError('Threads', error));
    }
  }

  private async waitUntilContainerReady(creationId: string, token: string, version: string) {
    const statusUrl = `https://graph.threads.net/${version}/${creationId}`;
    for (let attempt = 0; attempt < 12; attempt++) {
      const { data } = await axios.get(statusUrl, {
        params: { fields: 'status,error_message', access_token: token },
      });
      const status = String(data?.status || '');
      if (status === 'FINISHED') return;
      if (status === 'ERROR' || status === 'EXPIRED') {
        throw new Error(`Threads media container ${status}: ${data?.error_message || 'unknown'}`);
      }
      await new Promise((r) => setTimeout(r, 2000));
    }
    throw new Error('Threads media container not ready (timeout). Try again in a few seconds.');
  }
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

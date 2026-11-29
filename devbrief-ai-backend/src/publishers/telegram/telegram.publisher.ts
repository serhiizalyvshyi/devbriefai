import { Injectable } from '@nestjs/common';
import axios from 'axios';
import { readFileSync, existsSync } from 'fs';
import { basename, join } from 'path';
import { Publisher, type PublishOptions } from '../publisher.interface';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const FormData = require('form-data') as typeof import('form-data');

/** Telegram sendPhoto / media group caption hard limit */
const CAPTION_LIMIT = 1024;

@Injectable()
export class TelegramPublisher implements Publisher {
  async publish(
    content: string,
    articleUrl?: string,
    imageUrl?: string,
    options?: PublishOptions,
  ) {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    const chatId = process.env.TELEGRAM_CHAT_ID;
    if (!token || !chatId) throw new Error('Telegram credentials missing');

    const base = `https://api.telegram.org/bot${token}`;
    const text = toTelegramHtml(content, articleUrl);
    const images = (options?.imageUrls?.length ? options.imageUrls : imageUrl ? [imageUrl] : []).filter(
      Boolean,
    );

    if (images.length >= 2) {
      return this.sendMediaGroup(base, chatId, images, text);
    }

    if (images[0]) {
      const caption = text.slice(0, CAPTION_LIMIT);
      const localPath = this.resolveLocalUpload(images[0]);
      let photoData: any;

      if (localPath) {
        const form = new FormData();
        form.append('chat_id', chatId);
        form.append('caption', caption);
        form.append('parse_mode', 'HTML');
        form.append('photo', readFileSync(localPath), {
          filename: basename(localPath),
          contentType: 'image/png',
        });
        ({ data: photoData } = await axios.post(`${base}/sendPhoto`, form, {
          headers: form.getHeaders(),
          maxBodyLength: Infinity,
        }));
      } else {
        ({ data: photoData } = await axios.post(`${base}/sendPhoto`, {
          chat_id: chatId,
          photo: images[0],
          caption,
          parse_mode: 'HTML',
        }));
      }

      return {
        externalId: String(photoData?.result?.message_id || ''),
        raw: photoData,
      };
    }

    const { data } = await axios.post(`${base}/sendMessage`, {
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
    });
    return { externalId: String(data?.result?.message_id || ''), raw: data };
  }

  private async sendMediaGroup(base: string, chatId: string, images: string[], htmlCaption: string) {
    const caption = htmlCaption.slice(0, CAPTION_LIMIT);
    const form = new FormData();
    form.append('chat_id', chatId);

    const media: Array<Record<string, string>> = [];
    images.slice(0, 10).forEach((url, index) => {
      const localPath = this.resolveLocalUpload(url);
      const attachName = `photo${index}`;
      if (localPath) {
        form.append(attachName, readFileSync(localPath), {
          filename: basename(localPath),
          contentType: 'image/png',
        });
        media.push({
          type: 'photo',
          media: `attach://${attachName}`,
          ...(index === 0 ? { caption, parse_mode: 'HTML' } : {}),
        });
      } else {
        media.push({
          type: 'photo',
          media: url,
          ...(index === 0 ? { caption, parse_mode: 'HTML' } : {}),
        });
      }
    });

    form.append('media', JSON.stringify(media));
    const { data } = await axios.post(`${base}/sendMediaGroup`, form, {
      headers: form.getHeaders(),
      maxBodyLength: Infinity,
    });
    const firstId = Array.isArray(data?.result) ? data.result[0]?.message_id : undefined;
    return { externalId: String(firstId || ''), raw: data };
  }

  private resolveLocalUpload(imageUrl: string): string | null {
    try {
      const url = new URL(imageUrl);
      if (!url.pathname.startsWith('/uploads/')) return null;
      const relative = decodeURIComponent(url.pathname.replace(/^\/uploads\//, ''));
      const fullPath = join(process.cwd(), 'uploads', relative);
      return existsSync(fullPath) ? fullPath : null;
    } catch {
      return null;
    }
  }
}

/** Replace a trailing bare URL with an HTML "Read the article" link. */
function toTelegramHtml(content: string, articleUrl?: string): string {
  const trimmed = content.trim();
  const extracted = extractTrailingUrl(trimmed);
  const href = (articleUrl || extracted?.url || '').trim();
  const body = extracted ? extracted.body : trimmed;
  const escaped = escapeHtml(body).trimEnd();
  if (!href || !isHttpUrl(href)) return escaped;
  return `${escaped}\n\n<a href="${escapeHtmlAttr(href)}">Read the article</a>`;
}

function extractTrailingUrl(text: string): { body: string; url: string } | undefined {
  const match = text.match(/\n?(https?:\/\/\S+)\s*$/i);
  if (!match) return undefined;
  const url = match[1].replace(/[),.;]+$/, '');
  const body = text.slice(0, match.index).trimEnd();
  return { body, url };
}

function isHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeHtmlAttr(text: string): string {
  return escapeHtml(text).replace(/"/g, '&quot;');
}

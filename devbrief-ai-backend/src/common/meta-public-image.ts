import { existsSync } from 'fs';
import { readFile } from 'fs/promises';
import { join } from 'path';
import sharp from 'sharp';

/**
 * Meta (Instagram/Threads) fetches image_url from their servers.
 * Localhost and ngrok-free interstitial/HTML responses cause IG 9004 / Threads code 1.
 * Prefer uploading a JPEG copy of a local /uploads file to a short-lived public host.
 */

function resolveLocalUploadPath(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (!parsed.pathname.startsWith('/uploads/')) return null;
    const relative = decodeURIComponent(parsed.pathname.replace(/^\/uploads\//, ''));
    const fullPath = join(process.cwd(), 'uploads', relative);
    return existsSync(fullPath) ? fullPath : null;
  } catch {
    return null;
  }
}

function isFragileMetaFetchHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (host === 'localhost' || host === '127.0.0.1' || host.endsWith('.local')) return true;
  if (host.includes('ngrok-free') || host.endsWith('.ngrok.io') || host.includes('ngrok.app')) {
    return true;
  }
  // Landing pages, not direct image bytes.
  if (host === 'ibb.co') return true;
  return false;
}

export function isStablePublicImageUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return false;
    if (isFragileMetaFetchHost(parsed.hostname)) return false;
    return true;
  } catch {
    return false;
  }
}

async function uploadLitterbox(jpeg: Buffer): Promise<string> {
  const form = new FormData();
  form.append('reqtype', 'fileupload');
  form.append('time', '24h');
  form.append('fileToUpload', new Blob([new Uint8Array(jpeg)], { type: 'image/jpeg' }), 'still.jpg');
  const res = await fetch('https://litterbox.catbox.moe/resources/internals/api.php', {
    method: 'POST',
    body: form,
  });
  const text = (await res.text()).trim();
  if (!res.ok || !/^https:\/\//i.test(text)) {
    throw new Error(`litterbox upload failed: ${text.slice(0, 180) || res.statusText}`);
  }
  return text;
}

async function uploadZeroXZero(jpeg: Buffer): Promise<string> {
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(jpeg)], { type: 'image/jpeg' }), 'still.jpg');
  const res = await fetch('https://0x0.st', { method: 'POST', body: form });
  const text = (await res.text()).trim();
  if (!res.ok || !/^https:\/\//i.test(text)) {
    throw new Error(`0x0.st upload failed: ${text.slice(0, 180) || res.statusText}`);
  }
  return text;
}

async function uploadTempPublicJpeg(jpeg: Buffer): Promise<string> {
  try {
    return await uploadLitterbox(jpeg);
  } catch (first) {
    try {
      return await uploadZeroXZero(jpeg);
    } catch (second) {
      const a = first instanceof Error ? first.message : String(first);
      const b = second instanceof Error ? second.message : String(second);
      throw new Error(`Could not host image for Meta fetch. ${a}; ${b}`);
    }
  }
}

const rehostCache = new Map<string, string>();

/**
 * Return an HTTPS URL Meta can fetch. Local /uploads files are JPEG-rehosted.
 * Already-stable HTTPS URLs (not ngrok-free / localhost) are returned as-is.
 */
export async function toMetaFetchableImageUrl(
  candidate?: string,
  fallback?: string,
): Promise<string | undefined> {
  for (const url of [candidate, fallback]) {
    if (!url?.trim()) continue;
    const trimmed = url.trim();
    const cached = rehostCache.get(trimmed);
    if (cached) return cached;

    const localPath = resolveLocalUploadPath(trimmed);
    if (localPath) {
      const raw = await readFile(localPath);
      const jpeg = await sharp(raw)
        .jpeg({ quality: 90, mozjpeg: true, force: true })
        .toBuffer();
      const hosted = await uploadTempPublicJpeg(jpeg);
      rehostCache.set(trimmed, hosted);
      return hosted;
    }

    if (isStablePublicImageUrl(trimmed)) {
      rehostCache.set(trimmed, trimmed);
      return trimmed;
    }
  }
  return undefined;
}

import { existsSync } from 'fs';
import { readFile } from 'fs/promises';
import { join } from 'path';
import sharp from 'sharp';

/**
 * Meta (Instagram/Threads) fetches image_url from their servers.
 *
 * Prefer a stable PUBLIC_API_URL (/uploads on Railway/Render).
 * Only re-host when PUBLIC_API_URL is missing/fragile (localhost, ngrok-free).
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

/** Rewrite /uploads/... to PUBLIC_API_URL when that base is Meta-safe HTTPS. */
function rewriteWithPublicBase(url: string): string | undefined {
  try {
    const parsed = new URL(url);
    if (!parsed.pathname.startsWith('/uploads/')) return undefined;
    const publicBase = (process.env.PUBLIC_API_URL || '').replace(/\/$/, '');
    if (!publicBase || !isStablePublicImageUrl(publicBase)) return undefined;
    return `${publicBase}${parsed.pathname}${parsed.search}`;
  } catch {
    return undefined;
  }
}

async function uploadCatbox(jpeg: Buffer): Promise<string> {
  const form = new FormData();
  form.append('reqtype', 'fileupload');
  form.append('fileToUpload', new Blob([new Uint8Array(jpeg)], { type: 'image/jpeg' }), 'still.jpg');
  const res = await fetch('https://catbox.moe/user/api.php', { method: 'POST', body: form });
  const text = (await res.text()).trim();
  if (!res.ok || !/^https:\/\//i.test(text)) {
    throw new Error(`catbox upload failed: ${text.slice(0, 180) || res.statusText}`);
  }
  return text;
}

async function uploadImgbb(jpeg: Buffer): Promise<string> {
  const key = (process.env.IMGBB_API_KEY || '').trim();
  if (!key) throw new Error('IMGBB_API_KEY not set');
  const form = new FormData();
  form.append('key', key);
  form.append('image', jpeg.toString('base64'));
  const res = await fetch('https://api.imgbb.com/1/upload', { method: 'POST', body: form });
  const json = (await res.json()) as {
    success?: boolean;
    data?: { url?: string; display_url?: string; image?: { url?: string } };
    error?: { message?: string };
  };
  const hosted =
    json?.data?.image?.url || json?.data?.display_url || json?.data?.url || '';
  if (!res.ok || !json?.success || !/^https:\/\//i.test(hosted)) {
    throw new Error(`imgbb upload failed: ${json?.error?.message || res.statusText}`);
  }
  return hosted;
}

async function uploadTempPublicJpeg(jpeg: Buffer): Promise<string> {
  const errors: string[] = [];
  if ((process.env.IMGBB_API_KEY || '').trim()) {
    try {
      return await uploadImgbb(jpeg);
    } catch (e) {
      errors.push(e instanceof Error ? e.message : String(e));
    }
  }
  try {
    return await uploadCatbox(jpeg);
  } catch (e) {
    errors.push(e instanceof Error ? e.message : String(e));
  }
  throw new Error(
    `Could not host image for Meta fetch (${errors.join('; ') || 'no host'}). ` +
      `On production set PUBLIC_API_URL to your HTTPS API origin (Railway/Render) so /uploads are fetched directly. ` +
      `For local/ngrok, set IMGBB_API_KEY or ensure catbox.moe is reachable.`,
  );
}

const resolveCache = new Map<string, string>();

/**
 * Return an HTTPS URL Meta can fetch.
 * 1) Stable PUBLIC_API_URL + /uploads (prod)
 * 2) Already-stable HTTPS URL
 * 3) Local file re-hosted as JPEG (local/ngrok only)
 */
export async function toMetaFetchableImageUrl(
  candidate?: string,
  fallback?: string,
): Promise<string | undefined> {
  for (const url of [candidate, fallback]) {
    if (!url?.trim()) continue;
    const trimmed = url.trim();
    const cached = resolveCache.get(trimmed);
    if (cached) return cached;

    const viaPublic = rewriteWithPublicBase(trimmed);
    if (viaPublic) {
      resolveCache.set(trimmed, viaPublic);
      return viaPublic;
    }

    if (isStablePublicImageUrl(trimmed)) {
      resolveCache.set(trimmed, trimmed);
      return trimmed;
    }

    const localPath = resolveLocalUploadPath(trimmed);
    if (localPath) {
      const raw = await readFile(localPath);
      const jpeg = await sharp(raw)
        .jpeg({ quality: 90, mozjpeg: true, force: true })
        .toBuffer();
      const hosted = await uploadTempPublicJpeg(jpeg);
      resolveCache.set(trimmed, hosted);
      return hosted;
    }
  }
  return undefined;
}

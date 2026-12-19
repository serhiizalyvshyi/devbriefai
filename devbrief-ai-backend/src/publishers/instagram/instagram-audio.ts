import { BadGatewayException, BadRequestException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import type { ServerResponse } from 'node:http';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import axios from 'axios';

export type AudioTrack = {
  id: string;
  title: string;
  artist: string;
  durationMs: number;
  type: 'music' | 'original_sound';
};
export type ReelAudio = AudioTrack & { volume: number };
export type AudioChoice = Pick<ReelAudio, 'id' | 'volume'>;

export function audioGraphVersion() {
  return process.env.INSTAGRAM_AUDIO_GRAPH_VERSION || 'v27.0';
}

function validId(value: unknown): value is string {
  return typeof value === 'string' && /^\d{1,32}$/.test(value);
}

export function isAudioChoice(value: unknown): value is AudioChoice {
  const item = value as AudioChoice | null;
  return validId(item?.id) && Number.isInteger(item.volume) && item.volume >= 1 && item.volume <= 100;
}

export function storedAudio(value: unknown): ReelAudio | undefined {
  if (!isAudioChoice(value)) return;
  const { id, volume, title, artist, durationMs, type } = value as ReelAudio;
  if (typeof title !== 'string' || typeof artist !== 'string' || !Number.isFinite(durationMs) ||
      (type !== 'music' && type !== 'original_sound')) return;
  return { id, volume, title, artist, durationMs, type };
}

async function graph(path: string, params: Record<string, string> = {}) {
  const token = process.env.INSTAGRAM_ACCESS_TOKEN;
  const userId = process.env.INSTAGRAM_USER_ID;
  if (!userId || !token) throw new ServiceUnavailableException('Connect Instagram through Facebook Login to use music.');
  try {
    const { data } = await axios.get('https://graph.facebook.com/' + audioGraphVersion() + '/' + path, {
      params: { ...params, user_id: userId },
      headers: { Authorization: 'Bearer ' + token },
      timeout: 12000,
      maxRedirects: 0,
    });
    return data;
  } catch (error) {
    const code = axios.isAxiosError(error) ? error.response?.data?.error?.code : undefined;
    if (code === 190 || code === 10 || code === 200) {
      throw new ServiceUnavailableException('Check the Instagram access token and Facebook Login publishing permissions.');
    }
    throw new BadGatewayException('Instagram audio is unavailable. Try again or choose another track.');
  }
}

function track(row: Record<string, unknown>, fallback: AudioTrack['type'] = 'music'): AudioTrack | undefined {
  if (!validId(row?.audio_id)) return;
  const original = String(row.audio_type || fallback).toLowerCase() === 'original_sound' || !!row.ig_username;
  return {
    id: row.audio_id,
    title: String(row.title || 'Original audio'),
    artist: String(row.display_artist || row.ig_username || ''),
    durationMs: Math.max(0, Number(row.duration_in_ms) || 0),
    type: original ? 'original_sound' : 'music',
  };
}

function mediaLink(row: Record<string, unknown>) {
  const url = row.download_url;
  const cdn = typeof url === 'string' && URL.canParse(url) ? new URL(url) : null;
  return cdn?.protocol === 'https:' && !cdn.username && !cdn.password && !cdn.port &&
    /\.(fbcdn\.net|cdninstagram\.com)$/.test(cdn.hostname) ? cdn.href : null;
}

// Cache only verified media links, briefly, to reuse them across browser range requests.
const previews = new Map<string, { url: string; expires: number }>();
function rememberPreview(id: string, url: string) {
  previews.delete(id);
  if (previews.size >= 150) previews.delete(previews.keys().next().value!);
  previews.set(id, { url, expires: Date.now() + 5 * 60_000 });
}

export async function searchInstagramAudio(type = 'music', query = '') {
  if (type !== 'music' || typeof query !== 'string' || query.length > 120) {
    throw new BadRequestException('Choose music and a search up to 120 characters.');
  }
  // Unfiltered trends can be entirely Instagram-only, with no playable media link.
  const data = await graph('ig_audio', {
    audio_type: 'music',
    search_query: query.trim() || 'minimal electronic',
  });
  const rows: unknown[] = data?.audio ?? data?.data;
  if (!Array.isArray(rows)) throw new BadGatewayException('Instagram did not return an audio list.');
  return rows.flatMap(row => {
    const data = row as Record<string, unknown>;
    const item = track(data);
    // Meta can return creator audio in music searches, even with audio_type=music.
    if (!item || item.type !== 'music') return [];
    const previewUrl = mediaLink(data);
    if (!previewUrl) return [];
    rememberPreview(item.id, previewUrl);
    return [item];
  });
}

export async function getInstagramAudio(id: string) {
  if (!validId(id)) throw new BadRequestException('Invalid Instagram audio ID.');
  const data = await graph(id);
  const item = track(data);
  if (!item || item.id !== id) throw new BadGatewayException('This track is unavailable. Choose another one.');
  const previewUrl = mediaLink(data);
  if (previewUrl) rememberPreview(id, previewUrl);
  return { ...item, previewUrl };
}

// Keep signed URLs server-side. Relay byte ranges so the player can seek without
// downloading or storing a second copy of the song in the generated media folder.
export async function streamInstagramAudio(id: string, range: string | undefined, res: ServerResponse) {
  if (range && !/^bytes=(?:\d+-\d*|-\d+)$/.test(range)) throw new BadRequestException('Invalid audio range.');
  const cached = previews.get(id);
  const previewUrl = cached && cached.expires > Date.now() ? cached.url : (await getInstagramAudio(id)).previewUrl;
  if (!previewUrl) throw new NotFoundException('No preview available for this track.');
  const abort = new AbortController();
  res.once('close', () => abort.abort());
  try {
    const response = await axios.get<Readable>(previewUrl, {
      responseType: 'stream', maxRedirects: 0, timeout: 15000, signal: abort.signal,
      headers: range ? { Range: range } : {},
      validateStatus: () => true,
    });
    const type = String(response.headers['content-type'] || '').split(';')[0];
    if (![200, 206].includes(response.status) || !/^(audio\/(mpeg|mp4|aac|x-m4a)|video\/mp4)$/.test(type)) {
      response.data.destroy();
      throw new Error('Invalid media response');
    }
    res.statusCode = response.status;
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Type', type === 'video/mp4' ? 'audio/mp4' : type);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    for (const key of ['content-range', 'content-length', 'accept-ranges']) {
      const value = response.headers[key];
      if (typeof value === 'string') res.setHeader(key, value);
    }
    await pipeline(response.data, res);
  } catch {
    if (res.destroyed) return;
    previews.delete(id);
    if (res.headersSent) res.destroy();
    else throw new BadGatewayException('Instagram could not play this preview.');
  }
}

export async function resolveAudio(choice: unknown, saved?: ReelAudio): Promise<ReelAudio> {
  if (!isAudioChoice(choice)) throw new BadRequestException('Choose a track and set the volume from 1 to 100.');
  if (choice.id === saved?.id && saved.type === 'music') return { ...saved, volume: choice.volume };
  const { previewUrl, ...item } = await getInstagramAudio(choice.id);
  if (item.type !== 'music' || (!previewUrl && (previews.get(item.id)?.expires ?? 0) <= Date.now())) {
    throw new BadRequestException('Choose a music track with an available preview.');
  }
  return { ...item, volume: choice.volume };
}

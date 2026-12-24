import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFile, stat, unlink, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { finished } from 'node:stream/promises';
import { ConflictException, ServiceUnavailableException, UnprocessableEntityException } from '@nestjs/common';
import sharp from 'sharp';
import { HEIGHT, WIDTH, illustrationMotion, isIllustrationMotion, motionFrame, type Motion } from './slide-motion';
import { ideaArtwork } from './still-text-frame';
import type { ArtworkBox, InstagramFormat, StillDuo, StillDuoSlide } from './still-duo';

const directory = join(process.cwd(), 'uploads', 'generated');
const FPS = 24;
const SECONDS = 5;
const encoding = ['-c:v', 'libx264', '-threads', '1', '-preset', 'veryfast', '-crf', '17',
  '-x264-params', 'rc-lookahead=4:sync-lookahead=0',
  '-pix_fmt', 'yuv420p', '-r', String(FPS), '-g', String(FPS * 2), '-movflags', '+faststart', '-an'];

const pause = () => new Promise<void>(resolve => setImmediate(resolve));

function localFile(url: string, type: 'jpg' | 'mp4') {
  const path = new URL(url, 'http://localhost').pathname;
  const name = path.match(/^\/uploads\/generated\/([a-zA-Z0-9_-]+\.(?:mp4|jpg))$/)?.[1];
  if (!name?.endsWith('.' + type)) throw new UnprocessableEntityException('Choose New carousel to refresh the local slides.');
  return join(directory, name);
}

type WriteFrame = (frame: Buffer) => Promise<void>;

async function encode(args: string[], frames?: (write: WriteFrame) => Promise<void>) {
  const child = spawn(process.env.FFMPEG_PATH || 'ffmpeg', ['-hide_banner', '-loglevel', 'error', '-n',
    '-filter_threads', '1', '-filter_complex_threads', '1', ...args], {
    windowsHide: true, timeout: 180_000, stdio: ['pipe', 'ignore', 'pipe'],
  });
  let detail = '';
  child.stderr.on('data', chunk => { detail = (detail + chunk).slice(-800); });
  const exit = new Promise<void>((resolve, reject) => {
    child.once('error', reject);
    child.once('close', (code, signal) => code === 0
      ? resolve()
      : reject(new Error(detail || `Video encoder stopped (${signal ?? code})`)));
  });
  const stdin = finished(child.stdin, { cleanup: true });
  const write: WriteFrame = frame => new Promise((resolve, reject) => {
    child.stdin.write(frame, error => error ? reject(error) : resolve());
  });
  const sendFrames = async () => {
    await frames?.(write);
    child.stdin.end();
  };
  try {
    await Promise.all([exit, stdin, sendFrames()]);
  } catch (err) {
    child.kill();
    const [encoder] = await Promise.allSettled([exit]);
    const cause = encoder.status === 'rejected' ? encoder.reason : err;
    if ((cause as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new ServiceUnavailableException('Install FFmpeg or configure FFMPEG_PATH to animate slides.');
    }
    console.error('Instagram video encoding failed', detail || cause);
    throw new ServiceUnavailableException('Unable to encode the Instagram video. Check FFmpeg and available disk space.');
  }
}

async function renderClip(slide: StillDuoSlide, output: string) {
  const rgb = await sharp(localFile(slide.imageUrl, 'jpg')).removeAlpha().toColourspace('srgb')
    .raw().toBuffer({ resolveWithObject: true });
  if (rgb.info.width !== WIDTH || rgb.info.height !== HEIGHT) {
    throw new UnprocessableEntityException('Choose New carousel before animating older square slides.');
  }
  // FFmpeg holds the last supplied frame for the rest of the five-second clip.
  const writeClip = (frames: (write: WriteFrame) => Promise<void>, count: number) =>
    encode(['-f', 'rawvideo', '-pixel_format', 'rgb24', '-video_size', WIDTH + 'x' + HEIGHT,
      '-framerate', String(FPS), '-i', 'pipe:0', '-vf', 'tpad=stop_mode=clone:stop=' + (FPS * SECONDS - count),
      ...encoding, output], frames);
  if (slide.role === 'hero') return writeClip(write => write(rgb.data), 1);

  let motion: Motion;
  let box: ArtworkBox;
  if (slide.role === 'textFrame' && slide.illustration) {
    const art = slide.illustration;
    motion = isIllustrationMotion(art.motion) ? art.motion : illustrationMotion(art.description, art.anchor);
    // Drafts created before the motion feature stored the source file but no bounds.
    box = art.box ?? (await ideaArtwork(art.anchor, await readFile(join(directory, art.file)))).box;
  } else if (slide.role === 'cta') {
    motion = 'closing';
    box = { left: 0, top: 115, width: WIDTH, height: 620 };
  } else {
    throw new UnprocessableEntityException('Choose New carousel to match article images before animation.');
  }
  const frame = motionFrame(rgb.data, motion, box);
  const steps = motion === 'closing' ? 36 : 60;
  await writeClip(async write => {
    const output = Buffer.allocUnsafe(rgb.data.length);
    for (let n = 0; n <= steps; n++) {
      // Reuse the buffer only after FFmpeg's stdin has finished using it.
      await write(frame(n / steps, output));
      // Keep the HTTP server responsive while each 1080x1350 frame is painted.
      await pause();
    }
  }, steps + 1);
}

async function renderReel(slides: StillDuoSlide[], output: string) {
  const manifest = output + '.ffconcat';
  // The clips share the same codec and dimensions. Open one decoder at a time.
  const files = slides.map(slide => `file '${basename(localFile(slide.videoUrl!, 'mp4'))}'`);
  await writeFile(manifest, files.join('\n') + '\n', { flag: 'wx' });
  try {
    await encode(['-f', 'concat', '-safe', '1', '-threads', '1', '-i', manifest,
      '-vf', 'pad=1080:1920:0:240,fillborders=top=240:bottom=330:mode=smear',
      '-map', '0:v:0', ...encoding, output]);
  } finally {
    await unlink(manifest).catch(() => {});
  }
}

async function cached(url?: string) {
  if (!url) return false;
  return stat(localFile(url, 'mp4')).then(s => s.isFile() && s.size > 0, () => false);
}

let rendering = false;

export async function setInstagramFormat(
  duo: StillDuo, format: InstagramFormat, saveProgress?: (carousel: StillDuo) => Promise<void>,
) {
  if (format === 'photos') return { ...duo, format };
  if (rendering) throw new ConflictException('A video is already rendering. Try again when it finishes.');
  if (duo.slides.length > 10 || duo.slides[0].role !== 'hero' || duo.slides.at(-1)?.role !== 'cta' ||
      duo.slides.filter(s => s.illustration).length < 2) {
    throw new UnprocessableEntityException('Choose New carousel to prepare illustrated portrait slides.');
  }
  rendering = true;
  const created: string[] = [];
  try {
    const result = { ...duo, format, slides: duo.slides.map(slide => ({ ...slide })) };
    const base = (process.env.PUBLIC_API_URL || 'http://localhost:' + (process.env.API_PORT || '4000')).replace(/\/$/, '');
    const prefix = base + '/uploads/generated/' + randomUUID();
    for (const [i, slide] of result.slides.entries()) {
      // Older exports animated the cover. Reuse only static covers and their derived Reels.
      const cover = slide.role === 'hero';
      if ((!cover || slide.videoUrl?.endsWith('-static-cover.mp4')) && await cached(slide.videoUrl)) continue;
      delete result.reelUrl;
      slide.videoUrl = prefix + (cover ? '-static-cover.mp4' : '-clip-' + (i + 1) + '.mp4');
      const file = localFile(slide.videoUrl, 'mp4');
      created.push(file);
      await renderClip(slide, file);
      await saveProgress?.(result);
    }
    if (format === 'reel' && !await cached(result.reelUrl)) {
      result.reelUrl = prefix + '-reel.mp4';
      const file = localFile(result.reelUrl, 'mp4');
      created.push(file);
      await renderReel(result.slides, file);
      await saveProgress?.(result);
    }
    return result;
  } catch (error) {
    await Promise.allSettled(created.map(file => unlink(file)));
    if ((error as NodeJS.ErrnoException).code === 'ENOENT' || /Input file is missing/i.test(String(error))) {
      throw new UnprocessableEntityException('Local slide missing. Choose New carousel to refresh the files.');
    }
    throw error;
  } finally {
    rendering = false;
  }
}

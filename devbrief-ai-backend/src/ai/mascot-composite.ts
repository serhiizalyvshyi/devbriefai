import { readdirSync } from 'fs';
import { join } from 'path';
import sharp from 'sharp';

const MASCOT_DIR = join(process.cwd(), 'assets', 'mascots');

/** Canonical DevBrief mascot set — only these may appear on stills. */
export const DEVBRIEF_MASCOT_FILES = [
  'Friendly AI Robot Mascot with Tablet-2.png',
  'Cheerful AI Robot Mascot with Glowing Chip-6.png',
  'Friendly DevBriefAI Robot Mascot-3.png',
  'Thumbs-Up DevBriefAI Robot-1.png',
  'DevBriefAI Robot Mascot-5.png',
  'Neon Robot Tech News Mascot-4.png',
] as const;

function listAvailableMascots(): string[] {
  let onDisk: Set<string>;
  try {
    onDisk = new Set(readdirSync(MASCOT_DIR));
  } catch {
    throw new Error(`Mascot folder missing: ${MASCOT_DIR}`);
  }
  const available = DEVBRIEF_MASCOT_FILES.filter((name) => onDisk.has(name));
  if (!available.length) {
    throw new Error(`No DevBrief mascot PNGs found in ${MASCOT_DIR}`);
  }
  return [...available];
}

export function pickRandomMascotFile(): string {
  const files = listAvailableMascots();
  return files[Math.floor(Math.random() * files.length)];
}

/**
 * Place a random approved mascot onto a generated environment scene.
 * Leaves top headroom for the HUD overlay; mascot sits lower-center.
 */
export async function compositeRandomMascot(scene: Buffer): Promise<{ image: Buffer; mascotFile: string }> {
  const mascotFile = pickRandomMascotFile();
  const mascotPath = join(MASCOT_DIR, mascotFile);

  const baseMeta = await sharp(scene).rotate().metadata();
  const width = baseMeta.width || 1024;
  const height = baseMeta.height || 1024;
  const base = await sharp(scene).rotate().png().toBuffer();

  // Slightly shorter than before so upper logo zones stay clearer of the figure.
  const targetHeight = Math.round(height * 0.58);
  const mascotBuf = await sharp(mascotPath)
    .ensureAlpha()
    .resize({
      height: targetHeight,
      fit: 'inside',
      withoutEnlargement: false,
    })
    .png()
    .toBuffer();

  const mMeta = await sharp(mascotBuf).metadata();
  const mW = mMeta.width || Math.round(width * 0.5);
  const mH = mMeta.height || targetHeight;
  const left = Math.max(0, Math.round((width - mW) / 2));
  const bottomPad = Math.round(height * 0.03);
  // Keep HUD + upper logo band (~top 28%) clear of the mascot head when possible.
  const top = Math.max(Math.round(height * 0.28), height - mH - bottomPad);

  const image = await sharp(base)
    .composite([{ input: mascotBuf, left, top }])
    .png()
    .toBuffer();

  return { image, mascotFile };
}

import type { ArtworkBox } from './still-duo';

const illustrationTypes = ['chart', 'bars', 'diagram', 'code', 'screen'] as const;
export type IllustrationMotion = typeof illustrationTypes[number];
export type Motion = IllustrationMotion | 'closing';
export function isIllustrationMotion(value: unknown): value is IllustrationMotion {
  return illustrationTypes.some(kind => kind === value);
}
export const WIDTH = 1080;
export const HEIGHT = 1350;

export function illustrationMotion(description: string, anchor: string): IllustrationMotion {
  for (const value of [description, anchor]) {
    if (/\b(bar |column |stacked )(chart|graph|plot)|histogram|столбчат|гистограмм/i.test(value)) return 'bars';
    if (/\b(charts?|graphs?|plots?|benchmarks?|throughput|latency|performance comparison|accuracy|speedup)\b|график|производительност/i.test(value)) return 'chart';
    if (/\b(diagrams?|architecture|pipeline|workflow|flowchart|topology|data flow|system design)\b|схем|архитектур/i.test(value)) return 'diagram';
    if (/\b(code|snippet|terminal|source file|command line|editor|function|diff|syntax|IDE)\b|фрагмент кода|редактор/i.test(value)) return 'code';
    if (/\b(screenshot|dashboard|interface|settings|window)\b|скриншот/i.test(value)) return 'screen';
  }
  return 'screen';
}

function ease(t: number) {
  const v = Math.max(0, Math.min(1, t));
  return v * v * (3 - 2 * v);
}

// Estimate the paper color from the most frequent quantized RGB triplet.
// Saturated data marks can then appear without hiding neutral axes and labels.
function paper(rgb: Buffer, box: ArtworkBox) {
  const counts = new Uint32Array(4096);
  let best = 0, offset = 0;
  for (let y = box.top; y < box.top + box.height; y += 3) {
    for (let x = box.left; x < box.left + box.width; x += 3) {
      const i = (y * WIDTH + x) * 3;
      const key = (rgb[i] >> 4) * 256 + (rgb[i + 1] >> 4) * 16 + (rgb[i + 2] >> 4);
      if (++counts[key] > best) {
        best = counts[key];
        offset = i;
      }
    }
  }
  return [rgb[offset], rgb[offset + 1], rgb[offset + 2]];
}

// A small center crop eases back to the complete, uncropped screenshot.
// Bilinear sampling avoids judder in fine UI details and leaves the caption fixed.
function camera(rgb: Buffer, box: ArtworkBox, t: number, out: Buffer) {
  const scale = 1 - 0.048 * (1 - ease(t));
  const { left, top, width, height } = box;
  for (let y = 0; y < height; y++) {
    const sy = (height - 1) / 2 + (y - (height - 1) / 2) * scale;
    const v = sy - Math.floor(sy);
    const line = ((top + Math.floor(sy)) * WIDTH + left) * 3;
    let dest = ((top + y) * WIDTH + left) * 3;
    for (let x = 0; x < width; x++) {
      const sx = (width - 1) / 2 + (x - (width - 1) / 2) * scale;
      const u = sx - Math.floor(sx);
      const a = line + Math.floor(sx) * 3;
      const b = a + WIDTH * 3;
      for (let c = 0; c < 3; c++) {
        out[dest++] = Math.round((rgb[a + c] * (1 - u) + rgb[a + 3 + c] * u) * (1 - v)
          + (rgb[b + c] * (1 - u) + rgb[b + 3 + c] * u) * v);
      }
    }
  }
  return out;
}

// Find whitespace between actual rows of code. Fall back to regular bands for
// editors that fill the gutters with line numbers or a minimap.
function codeRows(rgb: Buffer, box: ArtworkBox, background: number[]) {
  const rows: number[] = [];
  let lastInk = -10, row = -1;
  for (let y = 0; y < box.height; y++) {
    let ink = 0;
    for (let x = 0; x < box.width; x += 2) {
      const i = ((box.top + y) * WIDTH + box.left + x) * 3;
      if (Math.abs(rgb[i] - background[0]) + Math.abs(rgb[i + 1] - background[1]) +
          Math.abs(rgb[i + 2] - background[2]) > 130) ink++;
    }
    if (ink > box.width * 0.012) {
      if (y - lastInk > 3) row++;
      lastInk = y;
    }
    rows.push(Math.max(0, row));
  }
  if (row >= 2 && row < 45) return { rows, count: row + 1 };
  const count = Math.min(23, Math.max(5, Math.round(box.height / 31)));
  return { rows: rows.map((_, y) => Math.floor(y / box.height * count)), count };
}

export function motionFrame(rgb: Buffer, motion: Motion, area: ArtworkBox) {
  const { left, top, width, height } = area;
  if (rgb.length !== WIDTH * HEIGHT * 3 || ![left, top, width, height].every(Number.isInteger) ||
      width < 2 || height < 2 || left < 0 || top < 0 || left + width > WIDTH || top + height > HEIGHT) {
    throw new Error('Invalid slide dimensions');
  }
  function copyFrame(output?: Buffer) {
    const out = output ?? Buffer.allocUnsafe(rgb.length);
    rgb.copy(out);
    return out;
  }
  if (motion === 'screen') {
    return (t: number, output?: Buffer) => t >= 1 ? rgb : camera(rgb, area, t, copyFrame(output));
  }

  const base = paper(rgb, area);
  const code = motion === 'code' ? codeRows(rgb, area, base) : null;
  const timing = new Float32Array(width * height);
  const strength = new Float32Array(width * height);
  const shine = motion === 'closing';
  const bg = shine ? [255, 255, 255] : base;

  // Precompute a reveal mask once. Never synthesize intermediate data values.
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const j = y * width + x;
      const i = ((y + top) * WIDTH + x + left) * 3;
      const u = x / width, v = y / height;
      const r = rgb[i], g = rgb[i + 1], b = rgb[i + 2];
      if (shine) {
        timing[j] = 0.75 * u + 0.25 * (1 - v);
        strength[j] = 0.32 * Math.sin(Math.PI * v) * Math.sin(Math.PI * u);
      } else if (code) {
        timing[j] = (code.rows[y] + u) / code.count * 0.9;
        strength[j] = 0.86;
      } else if (motion === 'diagram') {
        // Stagger focus across the diagram with a soft edge between reading zones.
        timing[j] = 0.32 * (ease((u - 0.26) * 7) + ease((u - 0.6) * 7)) + v * 0.05;
        strength[j] = 0.58;
      } else {
        const saturation = Math.max(r, g, b) - Math.min(r, g, b);
        const vertical = motion === 'bars';
        timing[j] = vertical ? 0.64 * (1 - v) + 0.16 * u : 0.81 * u;
        strength[j] = 0.24 + 0.73 * ease(saturation / 65);
      }
    }
  }
  const fade = motion === 'code' ? 0.085 : motion === 'diagram' ? 0.30 : 0.17;
  return (t: number, output?: Buffer) => {
    if (t >= 1) return rgb;
    const out = copyFrame(output);
    for (let y = 0, j = 0; y < height; y++) {
      let i = ((y + top) * WIDTH + left) * 3;
      for (let x = 0; x < width; x++, j++, i += 3) {
        if (!strength[j]) continue;
        const dt = t - timing[j];
        const amount = strength[j] * (shine
          ? ease(1 - Math.abs(1.36 * t - 0.18 - timing[j]) / 0.18)
          : 1 - ease(dt / fade));
        if (!amount) continue;
        for (let c = 0; c < 3; c++) out[i + c] = Math.round(rgb[i + c] + amount * (bg[c] - rgb[i + c]));
      }
    }
    return out;
  };
}

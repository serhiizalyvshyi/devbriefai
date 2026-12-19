import axios from 'axios';
import OpenAI from 'openai';
import { resolveFluxModel } from './flux-model';
import { resolveOpenAiImageModel } from './openai-image-model';
import { getAiProviderSettings } from './settings';

function parseSize(size = process.env.OPENAI_IMAGE_SIZE || '1024x1024') {
  const [w, h] = size.split('x').map(Number);
  return {
    width: Number.isFinite(w) && w > 0 ? w : 1024,
    height: Number.isFinite(h) && h > 0 ? h : 1024,
  };
}

async function generateOpenAiImage(prompt: string): Promise<{ b64?: string; url?: string }> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error('OPENAI_API_KEY is not configured');

  const client = new OpenAI({ apiKey });
  const model = resolveOpenAiImageModel();
  const quality = (process.env.OPENAI_IMAGE_QUALITY || 'medium') as
    | 'low'
    | 'medium'
    | 'high'
    | 'xhigh'
    | 'max';
  const size = (process.env.OPENAI_IMAGE_SIZE || '1024x1024') as
    | '1024x1024'
    | '1024x1536'
    | '1536x1024';

  const image = await client.images.generate({
    model,
    prompt,
    size,
    quality,
    n: 1,
  } as OpenAI.Images.ImageGenerateParams);

  return { b64: image.data?.[0]?.b64_json, url: image.data?.[0]?.url };
}

function decodeDataUri(uri: string): string | undefined {
  const match = uri.match(/^data:[^;]+;base64,(.+)$/i);
  return match?.[1];
}

async function generateFluxImage(prompt: string): Promise<{ b64?: string; url?: string }> {
  const apiKey = (process.env.FAL_KEY || '').trim();
  if (!apiKey) throw new Error('FAL_KEY is not configured (needed for Flux on fal.ai)');

  const safePrompt = (prompt || '').trim().slice(0, 3000);
  if (safePrompt.length < 2) {
    throw new Error('Image prompt is empty (Flux requires 2–3000 characters)');
  }

  const model = resolveFluxModel();
  const { width, height } = parseSize(process.env.FLUX_SIZE || process.env.OPENAI_IMAGE_SIZE || '1024x1024');
  const steps = Math.min(12, Math.max(1, Number(process.env.FLUX_STEPS || 4) || 4));

  const { data, status } = await axios.post(
    `https://fal.run/${model}`,
    {
      prompt: safePrompt,
      image_size: { width, height },
      num_inference_steps: steps,
      num_images: 1,
      output_format: 'png',
      sync_mode: true,
    },
    {
      headers: {
        Authorization: `Key ${apiKey}`,
        'Content-Type': 'application/json',
      },
      timeout: 120000,
      validateStatus: () => true,
    },
  );

  if (status >= 400) {
    const msg = data?.detail || data?.error || data?.message || `fal image API failed (${status})`;
    throw new Error(typeof msg === 'string' ? msg : JSON.stringify(msg));
  }

  const image = data?.images?.[0];
  const rawUrl = typeof image?.url === 'string' ? image.url : '';
  if (!rawUrl) throw new Error('fal Flux returned no image');

  const fromData = decodeDataUri(rawUrl);
  if (fromData) return { b64: fromData };
  return { url: rawUrl };
}

export async function generateImage(prompt: string): Promise<{ b64?: string; url?: string }> {
  const { imageProvider } = getAiProviderSettings();
  if (imageProvider === 'flux') return generateFluxImage(prompt);
  return generateOpenAiImage(prompt);
}

import axios from 'axios';
import OpenAI from 'openai';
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
  const model = process.env.OPENAI_IMAGE_MODEL || 'gpt-image-1-mini';
  const quality = (process.env.OPENAI_IMAGE_QUALITY || 'medium') as 'low' | 'medium' | 'high';
  const size = (process.env.OPENAI_IMAGE_SIZE || '1024x1024') as '1024x1024' | '1024x1536' | '1536x1024';

  if (model.startsWith('dall-e')) {
    const image = await client.images.generate({
      model: model as 'dall-e-2' | 'dall-e-3',
      prompt: prompt.slice(0, 4000),
      size: model === 'dall-e-3' ? '1024x1792' : '1024x1024',
      n: 1,
      quality: model === 'dall-e-3' ? 'hd' : 'standard',
    });
    return { url: image.data?.[0]?.url };
  }

  const image = await client.images.generate({
    model,
    prompt,
    size,
    quality,
    n: 1,
  } as OpenAI.Images.ImageGenerateParams);

  return { b64: image.data?.[0]?.b64_json };
}

const TOGETHER_IMAGE_FALLBACKS = [
  'Rundiffusion/Juggernaut-Lightning-Flux',
  'Qwen/Qwen-Image',
  'RunDiffusion/Juggernaut-pro-flux',
];

async function requestTogetherImage(
  apiKey: string,
  model: string,
  prompt: string,
  width: number,
  height: number,
  steps: number,
) {
  const { data, status } = await axios.post(
    'https://api.together.xyz/v1/images/generations',
    {
      model,
      prompt,
      width,
      height,
      steps,
      n: 1,
      response_format: 'base64',
      output_format: 'png',
    },
    {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      timeout: 120000,
      validateStatus: () => true,
    },
  );

  return { data, status, model };
}

async function generateFluxImage(prompt: string): Promise<{ b64?: string; url?: string }> {
  const apiKey = process.env.TOGETHER_API_KEY;
  if (!apiKey) throw new Error('TOGETHER_API_KEY is not configured (needed for Flux)');

  // Together/Flux: prompt must be 2–3000 chars.
  const safePrompt = (prompt || '').trim().slice(0, 3000);
  if (safePrompt.length < 2) {
    throw new Error('Image prompt is empty (Flux requires 2–3000 characters)');
  }

  // Prefer a Together-hosted Flux-family model. FLUX.1-schnell / FLUX.2-dev are often blocked.
  const preferred = process.env.FLUX_MODEL || 'Rundiffusion/Juggernaut-Lightning-Flux';
  const { width, height } = parseSize(process.env.FLUX_SIZE || process.env.OPENAI_IMAGE_SIZE || '1024x1024');
  const steps = Number(process.env.FLUX_STEPS || 4);

  const models = [preferred, ...TOGETHER_IMAGE_FALLBACKS.filter((m) => m !== preferred)];
  let lastError = '';

  for (const model of models) {
    const { data, status } = await requestTogetherImage(apiKey, model, safePrompt, width, height, steps);
    if (status < 400 && !data?.error) {
      const item = data?.data?.[0];
      if (item?.b64_json) return { b64: item.b64_json };
      if (item?.url) return { url: item.url };
      lastError = `Together model ${model} returned no image data`;
      continue;
    }

    const msg = data?.error?.message || data?.error || `Together image API failed (${status}) for ${model}`;
    lastError = typeof msg === 'string' ? msg : JSON.stringify(msg);
    // Try next fallback when third-party sharing blocks a specific model.
    if (data?.error?.code === 'third_party_data_sharing_blocked' || data?.error?.code === 'model_not_available') {
      continue;
    }
    throw new Error(lastError);
  }

  throw new Error(lastError || 'Together image generation failed for all models');
}

export async function generateImage(prompt: string): Promise<{ b64?: string; url?: string }> {
  const { imageProvider } = getAiProviderSettings();
  if (imageProvider === 'flux') return generateFluxImage(prompt);
  return generateOpenAiImage(prompt);
}

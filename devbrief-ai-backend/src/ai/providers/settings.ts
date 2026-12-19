import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'fs';
import { dirname, join } from 'path';
import { resolveFluxModel } from './flux-model';
import { resolveOpenAiImageModel } from './openai-image-model';
import { resolveOpenAiTextModel } from './openai-text-model';

export type TextProvider = 'gemini' | 'deepseek' | 'openai';
export type ImageProvider = 'openai' | 'flux';

export type AiProviderSettings = {
  textProvider: TextProvider;
  imageProvider: ImageProvider;
};

const SETTINGS_PATH = join(process.cwd(), 'data', 'ai-providers.json');

function normalizeText(value?: string | null): TextProvider {
  if (value === 'gemini') return 'gemini';
  if (value === 'deepseek') return 'deepseek';
  // Product default: OpenAI text.
  return 'openai';
}

function normalizeImage(value?: string | null): ImageProvider {
  if (value === 'openai') return 'openai';
  // Product default: Flux images.
  return 'flux';
}

function envDefaults(): AiProviderSettings {
  return {
    textProvider: normalizeText(process.env.TEXT_PROVIDER || 'openai'),
    imageProvider: normalizeImage(process.env.IMAGE_PROVIDER || 'flux'),
  };
}

function readOverrides(): Partial<AiProviderSettings> {
  try {
    if (!existsSync(SETTINGS_PATH)) return {};
    const raw = JSON.parse(readFileSync(SETTINGS_PATH, 'utf8')) as Partial<AiProviderSettings>;
    return {
      ...(raw.textProvider ? { textProvider: normalizeText(raw.textProvider) } : {}),
      ...(raw.imageProvider ? { imageProvider: normalizeImage(raw.imageProvider) } : {}),
    };
  } catch {
    return {};
  }
}

export function getAiProviderSettings(): AiProviderSettings {
  return { ...envDefaults(), ...readOverrides() };
}

export function saveAiProviderSettings(patch: Partial<AiProviderSettings>): AiProviderSettings {
  const next: AiProviderSettings = {
    ...getAiProviderSettings(),
    ...(patch.textProvider ? { textProvider: normalizeText(patch.textProvider) } : {}),
    ...(patch.imageProvider ? { imageProvider: normalizeImage(patch.imageProvider) } : {}),
  };
  mkdirSync(dirname(SETTINGS_PATH), { recursive: true });
  writeFileSync(SETTINGS_PATH, JSON.stringify(next, null, 2), 'utf8');
  return next;
}

export function describeAiProviders() {
  const settings = getAiProviderSettings();
  let textModel = process.env.GEMINI_MODEL || 'gemini-3.5-flash';
  if (settings.textProvider === 'deepseek') {
    textModel = process.env.DEEPSEEK_MODEL || 'deepseek-chat';
  } else if (settings.textProvider === 'openai') {
    textModel = resolveOpenAiTextModel();
  }

  return {
    ...settings,
    textModel,
    imageModel:
      settings.imageProvider === 'flux' ? resolveFluxModel() : resolveOpenAiImageModel(),
    keys: {
      gemini: Boolean(process.env.GEMINI_API_KEY),
      openai: Boolean(process.env.OPENAI_API_KEY),
      deepseek: Boolean(process.env.DEEPSEEK_API_KEY),
      fal: Boolean(process.env.FAL_KEY),
    },
  };
}

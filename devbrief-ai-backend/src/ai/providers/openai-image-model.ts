/** OpenAI image models that have shut down; keep stale env values working. */
const SHUTDOWN_OPENAI_IMAGE_MODELS: Record<string, string> = {
  'gpt-image-1-mini': 'gpt-image-2.6-flare',
  'gpt-image-1': 'gpt-image-2.6-flare',
  'gpt-image-1.5': 'gpt-image-2.6-flare',
  'dall-e-2': 'gpt-image-2.6-flare',
  'dall-e-3': 'gpt-image-2.6-flare',
};

export const DEFAULT_OPENAI_IMAGE_MODEL = 'gpt-image-2.6-flare';

export function resolveOpenAiImageModel(configured?: string | null): string {
  const requested = (configured || process.env.OPENAI_IMAGE_MODEL || DEFAULT_OPENAI_IMAGE_MODEL).trim();
  const replacement = SHUTDOWN_OPENAI_IMAGE_MODELS[requested];
  if (replacement) {
    console.warn(
      `[ai] OpenAI image model "${requested}" is shut down; using "${replacement}" instead. Set OPENAI_IMAGE_MODEL=${replacement}.`,
    );
    return replacement;
  }
  return requested || DEFAULT_OPENAI_IMAGE_MODEL;
}

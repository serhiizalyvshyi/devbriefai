/** OpenAI text models shut down on 2026-12-11; keep stale env values working. */
const SHUTDOWN_OPENAI_TEXT_MODELS: Record<string, string> = {
  'gpt-5-mini': 'gpt-6-luna',
  'gpt-5-mini-2025-08-07': 'gpt-6-luna',
  'gpt-5': 'gpt-6.2-sol',
  'gpt-5-2025-08-07': 'gpt-6.2-sol',
  'gpt-5-nano': 'gpt-6-luna',
  'gpt-5-nano-2025-08-07': 'gpt-6-luna',
};

export const DEFAULT_OPENAI_TEXT_MODEL = 'gpt-6-luna';

export function resolveOpenAiTextModel(configured?: string | null): string {
  const requested = (configured || process.env.OPENAI_MODEL || DEFAULT_OPENAI_TEXT_MODEL).trim();
  const replacement = SHUTDOWN_OPENAI_TEXT_MODELS[requested];
  if (replacement) {
    console.warn(
      `[ai] OpenAI model "${requested}" shut down on 2026-12-11; using "${replacement}" instead. Set OPENAI_MODEL=${replacement}.`,
    );
    return replacement;
  }
  return requested || DEFAULT_OPENAI_TEXT_MODEL;
}

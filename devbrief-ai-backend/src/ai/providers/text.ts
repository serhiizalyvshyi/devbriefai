import OpenAI from 'openai';
import { resolveOpenAiTextModel } from './openai-text-model';
import { getAiProviderSettings, type TextProvider } from './settings';

function createClient(provider: TextProvider): OpenAI {
  if (provider === 'gemini') {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) throw new Error('GEMINI_API_KEY is not configured (get one free at aistudio.google.com)');
    return new OpenAI({
      apiKey,
      baseURL: process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta/openai/',
    });
  }

  if (provider === 'deepseek') {
    const apiKey = process.env.DEEPSEEK_API_KEY;
    if (!apiKey) throw new Error('DEEPSEEK_API_KEY is not configured');
    return new OpenAI({
      apiKey,
      baseURL: process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com',
    });
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error('OPENAI_API_KEY is not configured');
  return new OpenAI({ apiKey });
}

function modelFor(provider: TextProvider) {
  if (provider === 'gemini') return process.env.GEMINI_MODEL || 'gemini-3.5-flash';
  if (provider === 'deepseek') return process.env.DEEPSEEK_MODEL || 'deepseek-chat';
  return resolveOpenAiTextModel();
}

export async function completeJson(system: string, user: string, previews?: string[]) {
  const { textProvider } = getAiProviderSettings();
  const client = createClient(textProvider);
  const res = await client.chat.completions.create({
    model: modelFor(textProvider),
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: system },
      {
        role: 'user',
        content: previews?.length ? [
          { type: 'text', text: user },
          ...previews.map(url => ({ type: 'image_url' as const, image_url: { url } })),
        ] : user,
      },
    ],
  }, previews ? { timeout: 15000, maxRetries: 0 } : undefined);
  return JSON.parse(res.choices[0]?.message?.content || '{}');
}

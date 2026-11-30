import { DEVBRIEF_STILL_IMAGE_BRIEF } from './brand-image-style';

export const SCORE_SYSTEM = `You are an editor for an English-language developer media account. Score factual, useful, recent tech/developer news. Prefer releases, security notices, tooling, open source, infrastructure, AI-assisted engineering, and meaningful ecosystem changes. Pure celebrity obituaries, politics, or non-tech lifestyle pieces score low. Never invent facts.`;

export type PostPlatform = 'THREADS' | 'INSTAGRAM' | 'TELEGRAM' | 'TIKTOK';

const PLATFORM_INSTRUCTIONS: Record<PostPlatform, string> = {
  THREADS:
    'THREADS: SHORT posts only. Hard limit 500 characters TOTAL including spaces and the source URL - but target ~280-360 chars so the feed does not truncate mid-sentence. Format: (1) one punchy hook line, (2) one short sentence of context, (3) optional one short question, (4) source URL alone on the last line. No "Why it matters:" labels, no bullets, no multi-paragraph essays. Cut fluff. If unsure, write less.',
  INSTAGRAM:
    'INSTAGRAM: carousel-first deep brief - the caption is also painted onto text-frame slides, so write enough thesis content that readers swipe through 2-3 text pages. Structure: (1) punchy hook line, (2) 2-3 short sentences on what shipped / what changed and why builders care, (3) 6-10 concrete thesis bullets distilled from the article (versions, limits, APIs, numbers, tradeoffs, what to validate on real hardware) - one actionable fact per bullet, no fluff labels like "Why it matters", (4) optional 2-4 "watch / validate" bullets if the source has caveats, (5) CTA "Full story - link in bio (SourceName)", (6) exact source URL alone, (7) max 5 niche hashtags. Target ~900-1600 characters of body before the URL/hashtags. Prefer denser useful theses over short intrigue. Never invent facts not in the source. IMPORTANT: Instagram does NOT make URLs clickable in captions - do NOT rely on a raw URL as the main CTA; still append the URL for copy/paste / first comment.',
  TELEGRAM:
    'TELEGRAM: native channel post used as a photo caption, max 1000 characters. ~100-180 words. Start with a punchy first line (no "Summary:" label). Then 2 short paragraphs: what happened + why developers should care. Then 2-4 bullet points for impact or practical checks. Optional one-line closer or question. Always finish with the exact source URL alone on the last line (the publisher turns it into a "Read the article" link). No section headers like "Why it matters" / "What to do next". No corporate disclaimer padding.',
  TIKTOK:
    'TIKTOK: short photo-carousel caption for a 5-slide vertical post. Hook in the first line, then 1-2 short spoken-style sentences, then 3-6 niche hashtags. Max ~300 characters. Mention the source name. Append the exact source URL on its own last line. Do NOT put long slide copy in the caption - slides are separate.',
};

const PLATFORM_JSON_KEYS: Record<PostPlatform, string> = {
  THREADS: 'threads',
  INSTAGRAM: 'instagram',
  TELEGRAM: 'telegram',
  TIKTOK: 'tiktok',
};

export function postSystemPrompt(platforms: PostPlatform[]) {
  const keys = [...platforms.map((p) => PLATFORM_JSON_KEYS[p])];
  if (platforms.includes('TIKTOK')) keys.push('tiktokSlides');
  if (platforms.some((p) => p !== 'TIKTOK')) keys.push('imagePrompt', 'imageHeadline');
  return `You are a senior developer-editor. Create platform-native English posts from the supplied verified article only. Do not invent facts. Keep technical accuracy. Avoid fake hype like "changes everything" unless directly justified. Mention uncertainty explicitly. Match each platform's length rules strictly - Threads must stay short; Instagram must be thesis-dense so carousel readers get real takeaways. TYPOGRAPHY: never use em dash (—) or en dash (–); use only the short ASCII hyphen (-). For Instagram/Telegram, pack concrete detail a busy developer can act on. Always include the exact article URL from the input (prefer the raw URL on its own line) for Threads and Telegram where links work. For Instagram, prioritize a "link in bio" CTA because caption URLs are not clickable, and still include the URL for copy/paste. For still images also return imageHeadline: a 3-6 word punchy topic hook that MUST start with the main company/product from the article (e.g. Nvidia, OpenAI) - never a publication name like TechCrunch, never vague words like "News" alone, no hashtags. For TikTok, also return tiktokSlides: an array of exactly 5 objects {headline, subtext, imagePrompt}. Headlines are punchy (max ~8 words), subtext is one short supporting line, imagePrompt is a BACKGROUND-ONLY visual (vertical 9:16, photorealistic or bold editorial) with ZERO text/letters/logos/watermarks in the scene - text will be overlaid by code. Slide story arc: 1 hook, 2 what happened, 3 why it matters, 4 practical takeaway, 5 CTA/source tease. You may credit the source name once. Do not invent other links. For Telegram: write like a sharp channel editor, not a corporate brief - no labeled sections such as "Summary", "Why it matters", or "What to do next". Return strict JSON with keys ${keys.join(', ')}. Each of threads, instagram, telegram, tiktok, imageHeadline, and imagePrompt MUST be a single plain string - never an object or array.`;
}

export const POST_SYSTEM = postSystemPrompt(['THREADS', 'INSTAGRAM', 'TELEGRAM', 'TIKTOK']);

export function scorePrompt(article: any) {
  return `Score this article from 0-100 for relevance and novelty for software/web developers. AI tooling is a plus but not required. Return strict JSON: {"relevance":number,"novelty":number,"confidence":number,"reason":"..."}.\nTITLE: ${article.title}\nSOURCE: ${article.source.name}\nSUMMARY: ${article.summary || ''}\nURL: ${article.url}`;
}

/** Cap long RSS/HTML bodies so the LLM still sees enough substance for thesis bullets. */
const ARTICLE_BODY_MAX = 8000;

export function postPrompt(
  article: {
    title: string;
    summary?: string | null;
    content?: string | null;
    url: string;
    source: { name: string };
  },
  editorNotes?: string,
  platforms: PostPlatform[] = ['THREADS', 'INSTAGRAM', 'TELEGRAM', 'TIKTOK'],
) {
  const notes = editorNotes?.trim() ? `\nEDITOR NOTES (apply to tone/layout): ${editorNotes.trim()}` : '';
  const platformBlock = platforms.map((p) => PLATFORM_INSTRUCTIONS[p]).join('\n');
  const needsStillImage = platforms.some((p) => p !== 'TIKTOK');
  const imageBlock = needsStillImage ? `\n${DEVBRIEF_STILL_IMAGE_BRIEF}` : '';
  const tiktokBlock = platforms.includes('TIKTOK')
    ? `\nTIKTOK SLIDES: return tiktokSlides with exactly 5 items. Each imagePrompt must say "vertical 9:16, no text, no letters, no logos" and describe a distinct background for that beat.`
    : '';
  const summary = (article.summary || '').trim();
  const body = (article.content || '').trim();
  // Prefer distinct body; if content duplicates summary, keep one block.
  const extraBody =
    body && body !== summary
      ? `\nARTICLE EXCERPT (extract theses from this; do not invent beyond it):\n${body.slice(0, ARTICLE_BODY_MAX)}`
      : '';
  const summaryBlock = summary
    ? `\nSUMMARY:\n${summary.slice(0, ARTICLE_BODY_MAX)}`
    : '\nSUMMARY: (none - use title and any excerpt only)';
  const densityHint = platforms.includes('INSTAGRAM')
    ? '\nFor Instagram: mine the summary/excerpt for as many concrete technical theses as the source supports; prefer more specific bullets over short teaser copy.'
    : '';
  return `Create engaging posts about this verified source. Include the source URL in every platform text.\nTITLE: ${article.title}\nSOURCE: ${article.source.name}${summaryBlock}${extraBody}\nURL: ${article.url}${notes}${densityHint}\n\n${platformBlock}${imageBlock}${tiktokBlock}`;
}

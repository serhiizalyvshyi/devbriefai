import { enrichSceneWithTopicMotif } from './topic-scene-motifs';

/** Fixed visual DNA appended to every Instagram/Threads/Telegram still. */
export const DEVBRIEF_STILL_STYLE_LOCK = [
  'DevBrief brand style lock:',
  'EMPTY ENVIRONMENT / SET ONLY - zero characters of any kind.',
  'FORBIDDEN in the render: robots, androids, humanoids, mascots, creatures, people, hands, faces, cartoon characters,',
  'or any figure that could be mistaken for a character. Props and furniture only.',
  'The ONLY DevBrief robot is composited later from approved brand PNGs - never invent one in this scene.',
  'Create a crisp soft-3D product-illustration tech news SET that matches THIS article topic with recognizable topic props',
  '(brand-colored badges without letters, chips, browser frames, neural orbs, devices) and an empty lower-center stage',
  'where a standing mascot will be placed later - leave that stage completely empty.',
  'Do NOT default to a generic office desk with keyboard/monitor unless the article is literally about desks.',
  'CRISP SHARP DETAILS: clean edges on props and materials, high micro-detail,',
  'no mushy blur, no soft focus on foreground props, no low-res artifacts,',
  'clean studio lighting, controlled soft shadows, shallow depth only in far background,',
  'cohesive cool tech neutrals (slate, soft white, muted blue) with one topic-matching accent color,',
  'leave clear empty headroom in the top ~20% for a retro game-HUD text overlay,',
  'and leave open floor/space in the lower-center for the mascot overlay,',
  'no photoreal humans, no robots, no stock-photo realism, no clipart mess,',
  'DO include the article brand logo / official mark as a large soft-3D hero prop (Chrome logo, Netflix mark, Nvidia badge, etc.).',
  'LOGO PLACEMENT (critical): put the brand logo fully in the UPPER-LEFT or UPPER-RIGHT third of the frame',
  '(roughly between 18%-42% from the top), never centered mid-frame, never behind the lower-center mascot stage.',
  'The full logo silhouette must stay visible with empty air between it and the future mascot - no overlap, no logo clipped by the figure zone.',
  'FORBIDDEN: giant logo centered on the back wall behind where a standing character would stand.',
  'Unrelated brand marks and watermarks are forbidden.',
  'ABSOLUTELY NO caption/HUD text in the scene: no news headlines, no "News/Update/Breaking" signs,',
  'no speech bubbles, comic callouts, sticky notes with writing, fake code, or random labels on papers/screens',
  '(blank/abstract screens OK; on-image headline typography is composited later in code).',
  'The one exception: letters that are part of the official brand logo mark itself are allowed.',
].join(' ');

/** Instructions for the text LLM when writing still `imagePrompt` + `imageHeadline`. */
export const DEVBRIEF_STILL_IMAGE_BRIEF = [
  'IMAGE PROMPT: write a concrete Instagram visual brief (aspect 4:5) for an ENVIRONMENT SET ONLY.',
  'Do NOT describe any robot, android, humanoid, mascot, person, or character - those are FORBIDDEN in the scene.',
  'The DevBrief mascot is composited later from fixed brand assets; the generated image must be empty of figures.',
  'TOPIC-TRUE PROPS (required): the set MUST visually scream the article brand/topic.',
  'ALWAYS include a large soft-3D official brand logo / mark as a hero background prop for the main company in the article',
  '(e.g. Chrome logo on the wall, Netflix-branded crates, Nvidia badge, OpenAI logo).',
  'Place that logo UPPER-LEFT or UPPER-RIGHT so it stays fully visible after a standing mascot is composited lower-center - never hide the logo behind the mascot.',
  'Also add matching topic props: Chrome -> browser frames; Nvidia -> GPUs/chips; OpenAI -> neural orbs; AWS -> containers.',
  'FORBIDDEN default: plain developer desk / drafting table / keyboard + monitor with no brand logo.',
  'Leave empty lower-center floor space for a standing mascot and empty top ~20% for HUD text.',
  'Style cues: soft-3D product illustration, clean studio light, premium editorial quality, crisp sharp props.',
  'No caption/HUD text, speech bubbles, fake code, or random writing - only the brand logo mark itself may include logo letters.',
  'Avoid: robots, humans, characters, watermarks, dense fake UI, cartoon clutter, mushy blur.',
  '2-4 concrete sentences.',
  'IMAGE HEADLINE: also return imageHeadline - a punchy on-image topic hook, 3-6 words.',
  'MUST lead with the main company/product named in the article (e.g. Nvidia, OpenAI, Next.js).',
  'Never use publication names (TechCrunch, The Verge, etc). No hashtags. No vague words like "News" or "Update" alone.',
  'Use only short ASCII hyphen (-) - never em dash or en dash.',
  'Good: "Nvidia pauses SEA chip shipments". Bad: "Server shipment pause" or "News".',
].join(' ');

/** Together/Flux rejects prompts outside 2-3000 characters. */
export const FLUX_MAX_PROMPT_LENGTH = 3000;
const LOCK_MARKER = 'DevBrief brand style lock:';

/** Strip robot/character cues the text LLM sometimes sneaks into scene prompts. */
const SCENE_CHARACTER_NOISE =
  /\b(?:cute|friendly|cheerful|neon|waving|smiling|standing|small|large|tiny|giant)\s+(?:robot|android|humanoid|mascot|creature|character|person|human|figure)s?\b/gi;
const SCENE_CHARACTER_WORDS =
  /\b(?:robots?|androids?|humanoids?|mascots?|creatures?|characters?)\b/gi;

export function scrubSceneCharacters(prompt: string): string {
  return (prompt || '')
    .replace(SCENE_CHARACTER_NOISE, ' ')
    .replace(SCENE_CHARACTER_WORDS, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([,.])/g, '$1')
    .trim();
}

/** Remove a previously appended brand lock so regenerations do not stack. */
export function stripStillBrandStyle(prompt: string): string {
  const raw = (prompt || '').trim();
  if (!raw) return '';
  const idx = raw.indexOf(LOCK_MARKER);
  if (idx < 0) return raw;
  return raw.slice(0, idx).replace(/[.\s]+$/g, '').trim();
}

export function applyStillBrandStyle(
  prompt: string,
  topicParts: Array<string | null | undefined> = [],
): string {
  const fallback =
    'Soft-3D tech news set with concrete topic props matching the article, empty lower-center floor for a mascot, crisp studio light';
  const scrubbed = scrubSceneCharacters(stripStillBrandStyle(prompt));
  const scene = enrichSceneWithTopicMotif(scrubbed || fallback, topicParts);
  const lockBudget = FLUX_MAX_PROMPT_LENGTH - DEVBRIEF_STILL_STYLE_LOCK.length - 2;
  const maxScene = Math.max(80, lockBudget);
  const trimmedScene = scene.length > maxScene ? `${scene.slice(0, maxScene - 1).trimEnd()}…` : scene;
  return `${trimmedScene}. ${DEVBRIEF_STILL_STYLE_LOCK}`.slice(0, FLUX_MAX_PROMPT_LENGTH);
}

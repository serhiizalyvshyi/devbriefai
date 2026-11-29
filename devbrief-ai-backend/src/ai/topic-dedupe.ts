const STOPWORDS = new Set(
  `
  a an the and or but if in on at to for of from with without about into over after before
  is are was were be been being it this that these those as by not no yes just than then
  new more most other such own same so too very can will would could should may might must
  how what when where why who which while during via per vs versus
  says said announce announces announced announcing report reports reported
  `.split(/\s+/).filter(Boolean),
);

export type TopicArticle = {
  id?: string;
  title: string;
  summary?: string | null;
};

/** Normalize for token comparison. */
export function normalizeTopicText(text: string): string {
  return (text || '')
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[^a-z0-9.+#\s-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function topicTokens(text: string): Set<string> {
  const norm = normalizeTopicText(text);
  const out = new Set<string>();
  for (const raw of norm.split(' ')) {
    if (!raw || raw.length < 3) continue;
    if (STOPWORDS.has(raw)) continue;
    out.add(raw);
  }
  return out;
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter++;
  const union = a.size + b.size - inter;
  return union ? inter / union : 0;
}

function corpus(article: TopicArticle): string {
  return `${article.title || ''} ${article.summary || ''}`.trim();
}

/** 0–1 topic similarity from title+summary tokens. */
export function topicSimilarity(a: TopicArticle, b: TopicArticle): number {
  return jaccard(topicTokens(corpus(a)), topicTokens(corpus(b)));
}

/**
 * Same story if token overlap is high, or both share a strong brand+keyphrase hit.
 * Threshold ~0.42 catches rewritten headlines of the same announcement.
 */
export function isSameTopic(
  candidate: TopicArticle,
  covered: TopicArticle,
  threshold = 0.42,
): boolean {
  const score = topicSimilarity(candidate, covered);
  if (score >= threshold) return true;

  // Extra gate: high containment of the shorter token set inside the longer one.
  const a = topicTokens(corpus(candidate));
  const b = topicTokens(corpus(covered));
  if (!a.size || !b.size) return false;
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  let hit = 0;
  for (const t of small) if (large.has(t)) hit++;
  const containment = hit / small.size;
  return small.size >= 4 && containment >= 0.72;
}

export function findDuplicateTopic(
  candidate: TopicArticle,
  covered: TopicArticle[],
  threshold = 0.42,
): TopicArticle | null {
  for (const item of covered) {
    if (candidate.id && item.id && candidate.id === item.id) continue;
    if (isSameTopic(candidate, item, threshold)) return item;
  }
  return null;
}

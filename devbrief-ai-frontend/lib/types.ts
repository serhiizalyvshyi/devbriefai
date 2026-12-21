export type NewsSource = {
  id: string;
  name: string;
  url: string;
  rssUrl: string | null;
  enabled: boolean;
  topic?: string | null;
  focus?: string | null;
  priority: number;
  createdAt: string;
  updatedAt: string;
};

export type ArticleSource = {
  name: string;
};

export type Article = {
  imageCount?: number;
  publishedAt?: string | null;
  id: string;
  title: string;
  url: string;
  summary?: string | null;
  status: string;
  relevanceScore?: number | null;
  aiReason?: string | null;
  source: ArticleSource;
};

export type TikTokSlide = {
  headline: string;
  subtext?: string;
  imagePrompt: string;
  imageUrl?: string;
};

export type TikTokCarousel = {
  slides: TikTokSlide[];
};

export type InstagramFormat = 'photos' | 'videos' | 'reel';

export type AudioTrack = {
  id: string;
  title: string;
  artist: string;
  durationMs: number;
  type: 'music' | 'original_sound';
};
export type AudioChoice = { id: string; volume: number };
export type ReelAudio = AudioTrack & AudioChoice;

export type StillDuoSlide = {
  role: "hero" | "textFrame" | "cta";
  imageUrl: string;
  videoUrl?: string;
  page?: number;
  illustration?: { description: string };
};

export type StillDuo = {
  kind: "STILL_DUO";
  format?: InstagramFormat;
  reelUrl?: string;
  reelAudio?: ReelAudio;
  slides: StillDuoSlide[];
};

export type Post = {
  hasLocalEdits?: boolean;
  externalId?: string | null;
  id: string;
  platform: string;
  content: string;
  status: string;
  error?: string | null;
  imagePrompt?: string | null;
  imageHeadline?: string | null;
  imageUrl?: string | null;
  carouselJson?: TikTokCarousel | StillDuo | null;
  articleId: string;
  article: {
    title: string;
    url: string;
    relevanceScore?: number | null;
    source: ArticleSource;
  };
};

export type IngestResponse = {
  created: number;
  articles?: Article[];
  message?: string;
};

export type ReloadResponse = {
  articles: Article[];
  count: number;
  message?: string;
};

export type CreateSourceInput = {
  name: string;
  url: string;
  rssUrl?: string | null;
  enabled?: boolean;
  priority?: number;
};

export type UpdateSourceInput = Partial<CreateSourceInput>;

export type PostPlatform = "THREADS" | "INSTAGRAM" | "TELEGRAM" | "TIKTOK";

export type TextProvider = "gemini" | "deepseek" | "openai";
export type ImageProvider = "openai" | "flux";

export type AiProviders = {
  textProvider: TextProvider;
  imageProvider: ImageProvider;
  textModel: string;
  imageModel: string;
  keys: {
    gemini: boolean;
    openai: boolean;
    deepseek: boolean;
    fal: boolean;
  };
};

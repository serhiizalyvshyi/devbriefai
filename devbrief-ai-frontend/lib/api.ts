import type {
  AiProviders,
  Article,
  AudioChoice,
  AudioTrack,
  CreateSourceInput,
  ImageProvider,
  InstagramFormat,
  IngestResponse,
  NewsSource,
  Post,
  ReloadResponse,
  TextProvider,
  UpdateSourceInput,
} from '@/lib/types';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API}${path}`, {
      ...init,
      headers: {
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...init?.headers,
      },
      cache: 'no-store',
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/failed to fetch|networkerror|load failed/i.test(message)) {
      throw new ApiError('The API stopped responding. Wait for the server to come back, then try again.', 0);
    }
    throw error;
  }

  if (!response.ok) {
    let message = `Request failed: ${response.status}`;
    const text = await response.text();
    try {
      const payload = JSON.parse(text);
      if (typeof payload?.message === 'string') message = payload.message;
      else if (Array.isArray(payload?.message)) message = payload.message.join(', ');
    } catch {
      if (text && response.headers.get('content-type')?.includes('text/plain')) message = text;
    }
    if (response.status === 429 && message.startsWith('Request failed')) {
      message = 'AI rate limit reached. Wait a minute and try again.';
    }
    throw new ApiError(message, response.status);
  }

  return response.json() as Promise<T>;
}

type GenerationStatus =
  | { status: 'running' }
  | { status: 'complete'; posts: Post[] }
  | { status: 'failed'; message: string };

async function waitForGeneration(id: string) {
  const deadline = Date.now() + 25 * 60_000;
  let unavailableSince: number | undefined;
  while (Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, unavailableSince === undefined ? 2500 : 5000));
    let job: GenerationStatus;
    try {
      job = await request<GenerationStatus>(`/ai/generation/${id}`, { signal: AbortSignal.timeout(10000) });
      unavailableSince = undefined;
    } catch (error) {
      const temporary = error instanceof ApiError ? [0, 500, 502, 503, 504].includes(error.status) :
        error instanceof Error && error.name === 'TimeoutError';
      if (!temporary) throw error;
      unavailableSince ??= Date.now();
      if (Date.now() - unavailableSince < 3 * 60_000) continue;
      throw new Error('Could not check generation status. Check Drafts before starting again.');
    }
    if (job.status === 'complete') return job.posts;
    if (job.status === 'failed') throw new Error(job.message);
  }
  throw new Error('Generation is taking longer than expected. Check Drafts before starting again.');
}

export const api = {
  listSources: () => request<NewsSource[]>('/sources'),
  createSource: (data: CreateSourceInput) =>
    request<NewsSource>('/sources', { method: 'POST', body: JSON.stringify(data) }),
  updateSource: (id: string, data: UpdateSourceInput) =>
    request<NewsSource>(`/sources/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteSource: (id: string) => request<{ ok: boolean }>(`/sources/${id}`, { method: 'DELETE' }),
  deleteSources: (ids: string[]) =>
    request<{ ok: boolean; deleted: number }>('/sources/delete', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    }),

  listArticlesByIds: (ids: string[], visual = false) =>
    request<Article[]>(`/news?ids=${encodeURIComponent(ids.join(','))}&visual=${visual}`),
  deleteArticle: (id: string) => request<{ ok: boolean }>(`/news/${id}`, { method: 'DELETE' }),
  deleteArticles: (ids: string[]) =>
    request<{ ok: boolean; deleted: number }>('/news/delete', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    }),
  ingestNews: (sourceIds: string[] = []) =>
    request<IngestResponse>('/news/ingest', {
      method: 'POST',
      body: JSON.stringify({ sourceIds }),
    }),
  reloadArticles: (limit = 5, excludeIds: string[] = [], sourceIds: string[] = [], visual = false, longOnly = false) =>
    request<ReloadResponse>(`/news/reload?limit=${limit}`, {
      method: 'POST',
      body: JSON.stringify({ excludeIds, sourceIds, visual, longOnly }),
    }),
  listPosts: () => request<Post[]>('/posts'),
  deletePost: (id: string) => request<{ ok: boolean }>(`/posts/${id}`, { method: 'DELETE' }),
  deletePosts: (ids: string[]) =>
    request<{ ok: boolean; deleted: number }>('/posts/delete', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    }),
  scoreArticle: (id: string) => request<Article>(`/ai/score/${id}`, { method: 'POST' }),
  generateForArticle: async (id: string, notes?: string, platforms?: string[]) => {
    const job = await request<{ id: string }>(`/ai/generation/${id}`, {
      method: 'POST',
      body: JSON.stringify({ notes, platforms }),
    });
    return waitForGeneration(job.id);
  },
  searchAudio: (q: string, signal?: AbortSignal) =>
    request<AudioTrack[]>('/publish/instagram/audio?' + new URLSearchParams({ type: 'music', q }), { signal }),
  previewAudio: (id: string) => API + '/publish/instagram/audio/' + encodeURIComponent(id) + '/preview',
  savePost: (id: string, data: {
    content?: string; imagePrompt?: string; imageHeadline?: string;
    instagramFormat?: InstagramFormat; reelAudio?: AudioChoice | null;
  }) =>
    request<Post>(`/posts/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  regenerateImage: (postId: string, prompt?: string) =>
    request<Post>(`/ai/posts/${postId}/image`, {
      method: 'POST',
      body: JSON.stringify({ prompt }),
    }),
  approvePost: (id: string) => request<Post>(`/posts/${id}/approve`, { method: 'POST' }),
  rejectPost: (id: string) => request<Post>(`/posts/${id}/reject`, { method: 'POST' }),
  publishApproved: () => request<{ id: string; ok: boolean; error?: string }[]>('/publish/approved', { method: 'POST' }),
  getAiProviders: () => request<AiProviders>('/ai/providers'),
  setAiProviders: (data: { textProvider?: TextProvider; imageProvider?: ImageProvider }) =>
    request<AiProviders>('/ai/providers', {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
};

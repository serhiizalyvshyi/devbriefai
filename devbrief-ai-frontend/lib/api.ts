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
      throw new Error('The API stopped responding. Wait for the server to come back, then try again.');
    }
    throw error;
  }

  if (!response.ok) {
    let message = `Request failed: ${response.status}`;
    try {
      const payload = await response.json();
      if (typeof payload?.message === 'string') message = payload.message;
      else if (Array.isArray(payload?.message)) message = payload.message.join(', ');
    } catch {
      const text = await response.text();
      if (text) message = text;
    }
    if (response.status === 429 && message.startsWith('Request failed')) {
      message = 'AI rate limit reached. Wait a minute and try again.';
    }
    throw new Error(message);
  }

  return response.json() as Promise<T>;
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
  generateForArticle: (id: string, notes?: string, platforms?: string[]) =>
    request<Post[]>(`/ai/generate/${id}`, {
      method: 'POST',
      body: JSON.stringify({ notes, platforms }),
    }),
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

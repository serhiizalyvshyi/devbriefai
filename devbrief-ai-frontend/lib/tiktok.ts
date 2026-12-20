export const connectUrl = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000').replace(/\/$/, '') + '/tiktok/connect';

export type TikTokAccountInfo = { connected: boolean; displayName?: string; openId?: string };
export type Review = {
  openId: string; displayName: string; username: string; options: string[]; privateOnly: boolean;
  commentsDisabled: boolean; slides: string[]; caption: string; revision: string;
};

export async function tiktok<T>(action: 'account' | 'claim' | 'review' | 'disconnect' | 'publish' | 'status', data: object = {}): Promise<T> {
  const response = await fetch('/api/tiktok/' + action, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
    cache: 'no-store',
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.message || 'TikTok request failed. Please try again.');
  return result;
}

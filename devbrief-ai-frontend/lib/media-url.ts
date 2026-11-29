const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

/** Point /uploads/* at the local API so drafts preview works even if PUBLIC_API_URL differs. */
export function mediaUrl(url: string | null | undefined): string {
  if (!url) return '';
  try {
    const parsed = new URL(url);
    if (parsed.pathname.startsWith('/uploads/')) {
      return `${API.replace(/\/$/, '')}${parsed.pathname}${parsed.search}`;
    }
  } catch {
    if (url.startsWith('/uploads/')) {
      return `${API.replace(/\/$/, '')}${url}`;
    }
  }
  return url;
}

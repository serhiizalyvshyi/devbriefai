import { NextRequest } from 'next/server';

const api = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000').replace(/\/$/, '');

// Serve only generated TikTok JPEGs directly on the verified website prefix.
export async function GET(req: NextRequest, context: { params: Promise<{ file: string }> }) {
  const { file } = await context.params;
  if (!/^[a-zA-Z0-9_-]+-slide-[1-5]-\d+\.jpg$/.test(file)) return new Response(null, { status: 404 });
  const image = await fetch(api + '/uploads/generated/' + file, {
    method: req.method, cache: 'no-store', redirect: 'manual',
  });
  if (image.status !== 200 || image.headers.get('content-type') !== 'image/jpeg') return new Response(null, { status: 404 });
  const headers = new Headers({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400' });
  const length = image.headers.get('content-length');
  if (length) headers.set('Content-Length', length);
  return new Response(image.body, { headers });
}

export const HEAD = GET;

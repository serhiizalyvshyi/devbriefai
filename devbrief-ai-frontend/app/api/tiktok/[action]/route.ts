import { randomBytes } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';

const actions = ['account', 'claim', 'disconnect', 'review', 'publish', 'status'];
const api = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000').replace(/\/$/, '');
const cookie = 'devbrief-tt';

// Vercel and Render are different sites. Only an opaque, first-party session cookie
// is needed in the browser. TikTok credentials stay on the Nest server.
export async function POST(req: NextRequest, context: { params: Promise<{ action: string }> }) {
  const { action } = await context.params;
  if (!actions.includes(action) || req.headers.get('origin') !== req.nextUrl.origin ||
      !req.headers.get('content-type')?.startsWith('application/json')) {
    return NextResponse.json({ message: 'Invalid request.' }, { status: 403 });
  }
  const session = action === 'claim' ? randomBytes(32).toString('hex') : req.cookies.get(cookie)?.value;
  if (!session) {
    return action === 'account' ? NextResponse.json({ connected: false }) :
      NextResponse.json({ message: 'Connect TikTok in Settings first.' }, { status: 401 });
  }
  try {
    const upstream = await fetch(api + '/tiktok/' + action, {
      method: 'POST', body: await req.text(), cache: 'no-store', redirect: 'error',
      headers: { 'Content-Type': 'application/json', 'X-TikTok-Session': session },
    });
    const response = NextResponse.json(await upstream.json(), {
      status: upstream.status, headers: { 'Cache-Control': 'no-store' },
    });
    if (upstream.ok && action === 'claim') {
      response.cookies.set(cookie, session, { httpOnly: true, sameSite: 'lax', secure: req.nextUrl.protocol === 'https:',
        path: '/api/tiktok', maxAge: 60 * 60 * 24 * 365 });
    }
    if (upstream.ok && action === 'disconnect') response.cookies.set(cookie, '', { path: '/api/tiktok', maxAge: 0 });
    return response;
  } catch {
    return NextResponse.json({ message: 'TikTok service is unavailable. Refresh before retrying.' }, { status: 502 });
  }
}

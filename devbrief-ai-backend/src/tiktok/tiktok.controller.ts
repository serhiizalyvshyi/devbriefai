import { Controller, Get, Header, Query } from '@nestjs/common';

@Controller('tiktok')
export class TikTokController {
  @Get('callback')
  @Header('Content-Type', 'text/html; charset=utf-8')
  callback(
    @Query('code') code?: string,
    @Query('error') error?: string,
    @Query('error_description') errorDescription?: string,
  ) {
    const failed = Boolean(error) || !code;
    const title = failed ? 'TikTok authorization failed' : 'TikTok authorization received';
    const detail = failed
      ? (errorDescription || error || 'TikTok did not return an authorization code.')
      : 'You can close this window and return to DevBrief AI.';

    return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(title)} · DevBrief AI</title>
  </head>
  <body style="font-family:Segoe UI,Helvetica Neue,Arial,sans-serif;background:#f7f5f0;color:#1a1f2c;margin:0;padding:48px 20px;">
    <main style="max-width:560px;margin:0 auto;background:#fff;border:1px solid #ddd8ce;border-radius:16px;padding:28px;">
      <p style="margin:0 0 8px;color:#0f6e56;font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;">DevBrief AI</p>
      <h1 style="margin:0 0 12px;font-size:28px;">${escapeHtml(title)}</h1>
      <p style="margin:0;color:#5c6478;line-height:1.5;">${escapeHtml(detail)}</p>
    </main>
  </body>
</html>`;
  }
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

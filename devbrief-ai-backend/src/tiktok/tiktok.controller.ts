import { Body, Controller, Get, Header, Headers, Post, Query, Res, UnauthorizedException } from '@nestjs/common';
import type { ServerResponse } from 'node:http';
import { TikTokPublisher, type DirectPost } from '../publishers/tiktok/tiktok.publisher';
import { nonce, SITE, TikTokService } from './tiktok.service';

function redirect(res: ServerResponse, url: string) {
  res.writeHead(302, { Location: url, 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store' });
  res.end();
}

function session(value: string) {
  if (!/^[a-f0-9]{64}$/.test(value)) throw new UnauthorizedException('Connect TikTok in Settings.');
  return value;
}

@Controller('tiktok')
export class TikTokController {
  constructor(private service: TikTokService, private publisher: TikTokPublisher) {}

  @Get('connect')
  connect(@Res() res: ServerResponse) {
    const state = nonce() + '.' + Date.now();
    try {
      const url = this.service.authorizeUrl(state);
      res.setHeader('Set-Cookie', '__Host-tt-state=' + state + '; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=600');
      redirect(res, url);
    } catch {
      redirect(res, SITE() + '/settings?tiktok=config');
    }
  }

  @Get('callback')
  async callback(@Res() res: ServerResponse, @Headers('cookie') cookie = '',
    @Query('state') state?: string, @Query('code') code?: string, @Query('error') error?: string) {
    const back = SITE() + '/settings';
    res.setHeader('Set-Cookie', '__Host-tt-state=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0');
    const saved = cookie.split(/;\s*/).find(c => c.startsWith('__Host-tt-state='))?.split('=')[1];
    if (!code && !state && !error) {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end('TikTok authorization failed. No authorization code was provided. Open Settings in DevBrief AI and choose Connect TikTok.');
    }
    if (!code || typeof code !== 'string' || error) return redirect(res, back + '?tiktok=' + (error ? 'denied' : 'missing'));
    if (!state || state !== saved || !/^[a-f0-9]{64}\.\d{13}$/.test(state) ||
        Math.abs(Date.now() - Number(state.split('.')[1])) > 600000) {
      return redirect(res, back + '?tiktok=state');
    }
    try {
      // The short-lived, single-use handoff stays out of request URLs and referrer logs.
      const ticket = await this.service.connect(code);
      redirect(res, back + '#tiktok=' + ticket);
    } catch {
      redirect(res, back + '?tiktok=failed');
    }
  }

  @Post('claim')
  claim(@Headers('x-tiktok-session') key: string, @Body('ticket') ticket: string) {
    return this.service.claim(session(key), ticket);
  }

  @Post('account')
  @Header('Cache-Control', 'no-store')
  account(@Headers('x-tiktok-session') key: string) {
    return this.service.profile(session(key));
  }

  @Post('disconnect')
  disconnect(@Headers('x-tiktok-session') key: string) {
    return this.service.disconnect(session(key));
  }

  @Post('review')
  review(@Headers('x-tiktok-session') key: string, @Body('id') id: string) {
    return this.publisher.review(session(key), id);
  }

  @Post('publish')
  publish(@Headers('x-tiktok-session') key: string, @Body() body: DirectPost) {
    return this.publisher.publish(session(key), body);
  }

  @Post('status')
  status(@Headers('x-tiktok-session') key: string, @Body('id') id: string) {
    return this.publisher.status(session(key), id);
  }
}

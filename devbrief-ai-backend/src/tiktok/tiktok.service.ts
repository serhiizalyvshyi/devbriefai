import { BadGatewayException, BadRequestException, Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { createHash, createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import axios from 'axios';
import { PrismaService } from '../config/prisma.service';

export const SITE = () => (process.env.TIKTOK_SITE_URL?.trim() || 'https://devbriefai-gamma.vercel.app').replace(/\/$/, '');
export const nonce = () => randomBytes(32).toString('hex');
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
const scopes = ['user.info.basic', 'video.publish'];
const api = 'https://open.tiktokapis.com/v2/';
const reconnect = () => new UnauthorizedException('Connect TikTok in Settings, then try again.');

function settings() {
  const client_key = process.env.TIKTOK_CLIENT_KEY?.trim();
  const client_secret = process.env.TIKTOK_CLIENT_SECRET?.trim();
  const redirect_uri = process.env.TIKTOK_REDIRECT_URI?.trim();
  if (!client_key || !client_secret || !redirect_uri || !/^https:\/\/[^?#\s]+$/.test(redirect_uri)) {
    throw new ServiceUnavailableException('Configure TikTok Login Kit and the registered HTTPS redirect URI on the backend.');
  }
  return { client_key, client_secret, redirect_uri };
}

// Bind each stored token to the account and token type. Reconnect after rotating the app secret.
function vault(openId: string, kind: string, value: string, decrypt = false) {
  const key = createHash('sha256').update('devbrief/tiktok/v1\0').update(settings().client_secret).digest();
  const aad = Buffer.from(openId + ':' + kind);
  if (decrypt) {
    const bytes = Buffer.from(value, 'base64');
    const cipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
    cipher.setAAD(aad);
    cipher.setAuthTag(bytes.subarray(12, 28));
    return Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString();
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(aad);
  const payload = Buffer.concat([cipher.update(value), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), payload]).toString('base64');
}

type Tokens = {
  access_token: string; refresh_token: string; open_id: string; scope: string;
  expires_in: number; refresh_expires_in: number;
};

function credentials(t: Tokens) {
  if (!t?.access_token || !t.refresh_token || !t.open_id ||
      !(t.expires_in > 0 && t.refresh_expires_in > 0) ||
      !scopes.every(scope => t.scope?.split(/[,\s]+/).includes(scope))) throw reconnect();
  return {
    accessToken: vault(t.open_id, 'access', t.access_token),
    refreshToken: vault(t.open_id, 'refresh', t.refresh_token),
    expiresAt: new Date(Date.now() + t.expires_in * 1000),
    refreshExpiresAt: new Date(Date.now() + t.refresh_expires_in * 1000),
  };
}

async function oauth(action: 'token' | 'revoke', params: Record<string, string>) {
  const { client_key, client_secret } = settings();
  const body = new URLSearchParams({ client_key, client_secret, ...params });
  try {
    const response = await axios.post(api + 'oauth/' + action + '/', body.toString(), {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, timeout: 15000, maxRedirects: 0,
    });
    if (response.data?.error) throw reconnect();
    return response.data as Tokens;
  } catch {
    // Never surface an Axios request, form body, or provider-supplied OAuth error.
    throw new BadGatewayException('TikTok authorization failed. Check app credentials and reconnect in Settings.');
  }
}

function apiError(code: unknown) {
  if (code === 'access_token_invalid') return reconnect();
  if (code === 'url_ownership_unverified') return new BadRequestException('Verify the HTTPS slide URL prefix in TikTok Developer Portal.');
  const safe = typeof code === 'string' && /^[a-z_]{2,80}$/.test(code) ? ' (' + code + ')' : '';
  return new BadGatewayException('TikTok could not complete this request' + safe + '. Check permissions or try again later.');
}

async function call<T>(path: string, token: string, body?: object): Promise<T> {
  const { data } = await axios.request({
    method: body ? 'POST' : 'GET', url: api + path, data: body,
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json; charset=UTF-8' },
    timeout: 20000, maxRedirects: 0,
  }).catch(error => { throw apiError(error.response?.data?.error?.code); });
  if (!data?.data || data.error?.code !== 'ok') throw apiError(data?.error?.code);
  return data.data;
}

@Injectable()
export class TikTokService {
  constructor(private prisma: PrismaService) {}

  authorizeUrl(state: string) {
    const { client_key, redirect_uri } = settings();
    return 'https://www.tiktok.com/v2/auth/authorize/?' + new URLSearchParams({
      client_key, redirect_uri, response_type: 'code', scope: scopes.join(','), state,
    });
  }

  async connect(code: string) {
    const t = await oauth('token', { grant_type: 'authorization_code', code, redirect_uri: settings().redirect_uri });
    const tokens = credentials(t);
    const { user } = await call<{ user: { open_id: string; display_name: string } }>(
      'user/info/?fields=open_id,display_name', t.access_token,
    );
    if (!user?.display_name || user.open_id !== t.open_id) throw reconnect();
    const ticket = nonce();
    const data = {
      ...tokens, displayName: user.display_name, sessionHash: null,
      ticketHash: hash(ticket), ticketExpiresAt: new Date(Date.now() + 120000),
    };
    await this.prisma.tikTokConnection.upsert({
      where: { openId: user.open_id }, create: { openId: user.open_id, ...data }, update: data,
    });
    return ticket;
  }

  async claim(session: string, ticket: string) {
    if (typeof ticket !== 'string' || !/^[a-f0-9]{64}$/.test(ticket)) throw reconnect();
    const result = await this.prisma.tikTokConnection.updateMany({
      where: { ticketHash: hash(ticket), ticketExpiresAt: { gt: new Date() } },
      data: { sessionHash: hash(session), ticketHash: null, ticketExpiresAt: null },
    });
    if (result.count !== 1) throw reconnect();
    return this.profile(session);
  }

  async profile(session: string) {
    const row = await this.prisma.tikTokConnection.findUnique({
      where: { sessionHash: hash(session) }, select: { openId: true, displayName: true, refreshExpiresAt: true },
    });
    return row && row.refreshExpiresAt > new Date()
      ? { connected: true, displayName: row.displayName, openId: row.openId } : { connected: false };
  }

  private async access(session: string) {
    const sessionHash = hash(session);
    const row = await this.prisma.tikTokConnection.findUnique({ where: { sessionHash } });
    if (!row || row.refreshExpiresAt <= new Date()) throw reconnect();
    const { openId, displayName } = row;
    if (row.expiresAt.getTime() > Date.now() + 120000) {
      return { openId, displayName, token: vault(openId, 'access', row.accessToken, true) };
    }
    // Lock the row before refresh. A second worker must reuse the rotated credentials.
    return this.prisma.$transaction(async tx => {
      await tx.$queryRaw<unknown[]>`SELECT 1 FROM "TikTokConnection" WHERE "sessionHash" = ${sessionHash} FOR UPDATE`;
      const current = await tx.tikTokConnection.findUnique({ where: { sessionHash } });
      if (!current || current.openId !== openId) throw reconnect();
      if (current.expiresAt.getTime() > Date.now() + 120000) {
        return { openId, displayName, token: vault(openId, 'access', current.accessToken, true) };
      }
      const t = await oauth('token', {
        grant_type: 'refresh_token', refresh_token: vault(openId, 'refresh', current.refreshToken, true),
      });
      if (t.open_id !== openId) throw reconnect();
      await tx.tikTokConnection.update({ where: { sessionHash }, data: credentials(t) });
      return { openId, displayName, token: t.access_token };
    }, { timeout: 22000 });
  }

  async disconnect(session: string) {
    let revoked = false;
    try {
      const { token } = await this.access(session);
      await oauth('revoke', { token });
      revoked = true;
    } catch {
      // Local disconnect must still remove credentials if TikTok is unavailable.
    } finally {
      await this.prisma.tikTokConnection.deleteMany({ where: { sessionHash: hash(session) } });
    }
    return { revoked };
  }

  async posting<T>(session: string, path: string, body: object, expectedId?: string) {
    const { openId, displayName, token } = await this.access(session);
    if (expectedId && expectedId !== openId) throw reconnect();
    const result = await call<T>('post/publish/' + path + '/', token, body);
    return { openId, displayName, result };
  }
}

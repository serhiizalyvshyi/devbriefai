const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { TikTokService, nonce } = require('../src/tiktok/tiktok.service');
const { TikTokController } = require('../src/tiktok/tiktok.controller');
const { TikTokPublisher, photoUrls } = require('../src/publishers/tiktok/tiktok.publisher');
const { PublishersService } = require('../src/publishers/publishers.service');
const { postSystemPrompt, postPrompt } = require('../src/ai/prompts');

test('TikTok slide generation is opt-in', () => {
  const article = { title: 'Story', source: { name: 'Source' }, url: 'https://example.org' };
  assert.doesNotMatch(postSystemPrompt(['INSTAGRAM', 'TELEGRAM', 'THREADS']), /tiktokSlides/);
  assert.doesNotMatch(postPrompt(article), /tiktokSlides/);
  assert.match(postSystemPrompt(['TIKTOK']), /tiktokSlides/);
  assert.match(postPrompt(article, '', ['TIKTOK']), /tiktokSlides/);
});

test('Login Kit requests only the two web permissions and preserves the exact redirect URI', t => {
  const original = process.env;
  const redirect = 'https://api.example.com/tiktok/callback/';
  process.env = { ...original, TIKTOK_CLIENT_KEY: nonce(), TIKTOK_CLIENT_SECRET: nonce(), TIKTOK_REDIRECT_URI: redirect };
  t.after(() => { process.env = original; });
  const service = new TikTokService();
  const state = nonce();
  const url = new URL(service.authorizeUrl(state));
  assert.equal(url.origin + url.pathname, 'https://www.tiktok.com/v2/auth/authorize/');
  assert.equal(url.searchParams.get('scope'), 'user.info.basic,video.publish');
  assert.equal(url.searchParams.get('redirect_uri'), redirect);
  assert.equal(url.searchParams.get('state'), state);
  assert.equal(url.searchParams.get('response_type'), 'code');
  assert.equal(url.searchParams.has('client_secret'), false);
});

test('callback rejects missing, mismatched and expired state before any token exchange', async () => {
  const controller = new TikTokController({ connect: assert.fail });
  let status, headers, message;
  const res = { setHeader() {}, writeHead(n, h) { status = n; headers = h; }, end(text) { message = text; } };
  await controller.callback(res);
  assert.equal(status, 400);
  assert.match(message, /No authorization code/);
  const stale = nonce() + '.' + (Date.now() - 700000);
  const fresh = nonce() + '.' + Date.now();
  for (const [cookie, state] of [['', fresh], ['__Host-tt-state=' + stale, fresh], ['__Host-tt-state=' + stale, stale]]) {
    await controller.callback(res, cookie, state, randomBytes(16).toString('hex'));
    assert.match(headers.Location, /settings\?tiktok=state$/);
  }
});

test('TikTok never enters the automatic or bulk publisher', async () => {
  let where;
  const publishers = new PublishersService({ post: { findMany: async args => { where = args.where; return []; } } });
  assert.deepEqual(await publishers.publishApproved(), []);
  assert.deepEqual(where, { status: 'APPROVED', platform: { not: 'TIKTOK' } });
  assert.throws(() => publishers.resolvePublisher('TIKTOK'), /manual review/);
});

test('manual submission requires explicit consent and an approved TikTok draft', async () => {
  const service = new TikTokPublisher({ post: { findUnique: async () => ({ platform: 'TIKTOK', status: 'DRAFT' }) } });
  await assert.rejects(service.publish(nonce(), { id: 'post' }), /confirm/);
  await assert.rejects(service.review(nonce(), 'post'), /Approve/);
  await assert.rejects(service.publish(nonce(), {
    id: 'post', confirmed: true, ownBrand: false, branded: false, comments: false, title: '',
  }), /Approve/);
});

test('five ordered JPEGs use the verified website and invalid media fails as a set', t => {
  const before = process.env;
  process.env = { ...before, TIKTOK_SITE_URL: 'https://devbriefai-gamma.vercel.app' };
  t.after(() => { process.env = before; });
  const slides = Array.from({ length: 5 }, (_, i) => ({
    headline: 'Slide', imageUrl: 'https://devbriefai.onrender.com/uploads/generated/a-slide-' + (i + 1) + '-123.jpg',
  }));
  assert.deepEqual(photoUrls({ slides }), slides.map(s => s.imageUrl.replace(
    'devbriefai.onrender.com/uploads/generated/', 'devbriefai-gamma.vercel.app/tiktok-media/')));
  assert.throws(() => photoUrls({ slides: slides.slice(1) }), /HTTPS/);
  for (const url of ['http://example.org/test.jpg', 'https://127.0.0.1/test.jpg', 'https://localhost/test.jpg', '']) {
    slides[0].imageUrl = url;
    assert.throws(() => photoUrls({ slides }), /HTTPS/);
  }
});

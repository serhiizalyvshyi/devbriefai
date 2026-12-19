const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { Readable } = require('node:stream');
const axios = require('axios');
const { InstagramPublisher } = require('../src/publishers/instagram/instagram.publisher');
const { TelegramPublisher } = require('../src/publishers/telegram/telegram.publisher');

test.beforeEach(t => {
  const env = process.env;
  process.env = { ...env, TELEGRAM_CHAT_ID: 'stub', TELEGRAM_BOT_TOKEN: 'stub',
    INSTAGRAM_ACCESS_TOKEN: 'stub', INSTAGRAM_USER_ID: 'stub', META_GRAPH_VERSION: 'v23.0' };
  t.after(() => { process.env = env; });
});

test('publishing Telegram photos preserves long links and escaped text within the visible limit', async t => {
  const photo = 'https://example.org/photo.png';
  const article = 'https://example.org/' + 'path/'.repeat(30) + '?a=1&b=2';
  const body = 'News & insights <AI> ' + 'x'.repeat(960);
  const expected = 'News &amp; insights &lt;AI&gt; ' + 'x'.repeat(960) +
    '\n\n<a href="' + article.replace('&', '&amp;') + '">Read the article</a>';
  const requests = [];
  t.mock.method(axios, 'post', async (url, data) => {
    if (url.endsWith('sendMediaGroup')) {
      const media = data.getBuffer().toString().split('\r\n').find(line => line.startsWith('[{'));
      requests.push(JSON.parse(media)[0].caption);
    } else {
      requests.push(data.caption);
    }
    return { data: { result: {} } };
  });
  const publisher = new TelegramPublisher();
  await publisher.publish(body + '\n\n' + article, article, photo);
  await publisher.publish(body, article, undefined, { imageUrls: [photo, photo] });
  assert.deepEqual(requests, [expected, expected]);
});

test('publishing Telegram clips text before HTML formatting and reports API errors', async t => {
  const publisher = new TelegramPublisher();
  const photo = 'https://example.org/photo.png';
  const payloads = [];
  t.mock.method(axios, 'post', async (url, data) => {
    if (payloads.length === 2) {
      throw new axios.AxiosError('Request failed', 'ERR_BAD_REQUEST', undefined, undefined,
        { status: 400, data: { description: 'Bad Request: chat not found' } });
    }
    payloads.push(data);
    return { data: { result: {} } };
  });
  await publisher.publish('😀'.repeat(600), 'https://example.org', photo);
  assert.equal(payloads[0].caption, '😀'.repeat(502) + '…\n\n<a href="https://example.org">Read the article</a>');
  await publisher.publish('&'.repeat(4200));
  assert.equal(payloads[1].text, '&amp;'.repeat(4095) + '…');
  await assert.rejects(publisher.publish('hello', '', photo), /Telegram sendPhoto \(400\): Bad Request: chat not found/);
});

test('publishing Instagram uploads local carousel clips and Reels in order, stopping on failure', async t => {
  const publisher = new InstagramPublisher();
  const local = 'http://localhost:4000/uploads/generated/cover.mp4';
  const ngrok = 'https://example.ngrok-free.dev/uploads/generated/clip-2.mp4';
  const requests = [];
  const uploads = [];
  let success = true, published = 0;
  t.mock.method(fs.promises, 'lstat', async file => ({ size: 3, isFile: () => !file.endsWith('missing.mp4') }));
  t.mock.method(fs, 'createReadStream', file => Readable.from([Buffer.from(file.endsWith('cover.mp4') ? 'one' : 'two')]));
  t.mock.method(axios, 'get', async () => ({ data: { status_code: 'FINISHED' } }));
  t.mock.method(axios, 'post', async (url, body, config) => {
    if (url.endsWith('/media')) {
      requests.push(config.params);
      return { data: { id: String(requests.length) } };
    }
    if (url.endsWith('/media_publish')) {
      published++;
      return { data: { id: 'published' } };
    }
    assert.equal(url, 'https://rupload.facebook.com/ig-api-upload/v23.0/' + requests.length);
    assert.equal(config.maxRedirects, 0);
    assert.equal(config.headers.Authorization, 'OAuth stub');
    assert.equal(config.headers.offset, '0');
    assert.equal(config.headers.file_size, '3');
    for await (const chunk of body) uploads.push(chunk.toString());
    return { data: { success } };
  });
  const post = options => publisher.publish('story', undefined, undefined, options);
  await assert.rejects(post({ videoUrls: [local, ngrok.replace('clip-2', 'missing')] }), /missing or empty/);
  assert.equal(requests.length, 0);
  await post({ videoUrls: [local, ngrok] });
  await post({ reelUrl: local });
  assert.deepEqual(uploads, ['one', 'two', 'one']);
  assert.deepEqual(requests.map(r => r.media_type), ['VIDEO', 'VIDEO', 'CAROUSEL', 'REELS']);
  assert.ok(requests.slice(0, 2).every(r => r.is_carousel_item));
  assert.equal(requests[2].children, '1,2');
  assert.ok([0, 1, 3].every(i => requests[i].upload_type === 'resumable' && !requests[i].video_url));
  success = false;
  await assert.rejects(post({ videoUrls: [local, ngrok] }), /upload failed/);
  assert.equal(published, 2);
  assert.equal(requests.length, 5);
});

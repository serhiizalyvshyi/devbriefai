const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const axios = require('axios');
const sharp = require('sharp');
const { extractCandidates, publicAddress, prepareArticleImage, loadArticleImages } = require('../src/ai/article-images');
const { selectMatches } = require('../src/ai/article-image-selection');
const { slideParagraphs, splitIdea, telegramHandle, carouselPalette, slideColors } = require('../src/ai/still-text-frame');
const { brandIds, brandPositions, detectBrands } = require('../src/ai/cover-brands');
const { createInstagramCarousel } = require('../src/ai/instagram-frames');
const { parseStillDuo, stillDuoImageUrls } = require('../src/ai/still-duo');
const provider = require('../src/ai/providers/text');
const settings = require('../src/ai/providers/settings');

const articleUrl = 'https://example.org/news/story';
const heroUrl = 'https://example.org/hero.png';

test('Instagram mix reaches seven carousels and three Reels per ten even for uneven topics', () => {
  const { chooseInstagramFormat } = require('../src/ai/instagram-format');
  const slides = { slides: [] };
  for (const sequence of [['explainer'], ['announcement'], ['other'], ['announcement', 'explainer', 'other']]) {
    const mix = { videos: 0, reels: 0 };
    for (let i = 0; i < 100; i++) {
      const choice = chooseInstagramFormat(mix, sequence[i % sequence.length], 'Story', slides);
      mix[choice === 'videos' ? 'videos' : 'reels']++;
      if ((i + 1) % 10 === 0) assert.equal(mix.reels, 3 * (i + 1) / 10);
    }
  }
  assert.equal(chooseInstagramFormat({ videos: 0, reels: 0 }, 'announcement', 'New model', slides), 'reel');
  assert.equal(chooseInstagramFormat({ videos: 0, reels: 0 }, 'explainer', 'Code', slides), 'videos');
  assert.equal(chooseInstagramFormat({ videos: 0, reels: 0 }, undefined, 'Introducing Nova', slides), 'reel');
  const technical = { slides: [{ illustration: { motion: 'code' } }, { illustration: { motion: 'chart' } }] };
  assert.equal(chooseInstagramFormat({ videos: 2, reels: 0 }, undefined, 'Performance', technical), 'videos');
  assert.equal(chooseInstagramFormat({ videos: 2, reels: 5 }, 'announcement', 'Launch', slides), 'videos');
  assert.equal(chooseInstagramFormat({ videos: 7, reels: 0 }, 'explainer', 'Code', slides), 'reel');
});

test('Instagram mix renders before saving, counts Instagram videos only and retains manual choices on regeneration', async t => {
  const { AiService } = require('../src/ai/ai.service');
  const frames = require('../src/ai/instagram-frames');
  const video = require('../src/ai/instagram-video');
  const articles = new Map();
  const posts = new Map();
  const formats = [];
  let story = 'explainer';
  let fail = false;
  t.mock.method(provider, 'completeJson', async (system, user) => {
    assert.match(system, /instagramStoryType/);
    assert.match(user, /"announcement"/);
    return { instagram: 'Draft', instagramStoryType: story };
  });
  t.mock.method(frames, 'requireArticleImages', async () => []);
  t.mock.method(frames, 'createInstagramCarousel', async () => ({
    kind: 'STILL_DUO', slides: [{ role: 'hero', imageUrl: heroUrl }, { role: 'textFrame', imageUrl: heroUrl }],
  }));
  t.mock.method(video, 'setInstagramFormat', async (duo, format) => {
    if (fail) throw new Error('Encoding failed');
    formats.push(format);
    return { ...duo, format, slides: duo.slides.map(s => ({ ...s, videoUrl: 'clip.mp4' })),
      ...(format === 'reel' ? { reelUrl: 'reel.mp4' } : {}) };
  });
  const db = {
    article: {
      findUnique: async ({ where }) => articles.get(where.id), findMany: async () => [], update: async () => {},
    },
    post: {
      findMany: async ({ where }) => posts.has(where.articleId) ? [posts.get(where.articleId)] : [],
      count: async ({ where }) => {
        assert.equal(where.platform, 'INSTAGRAM');
        assert.deepEqual(where.carouselJson.path, ['format']);
        return [...posts.values()].filter(p => p.carouselJson.format === where.carouselJson.equals).length;
      },
      deleteMany: async ({ where }) => posts.delete(where.articleId),
      create: async ({ data }) => { posts.set(data.articleId, data); return data; },
    },
    $transaction: async fn => fn(db),
  };
  const service = new AiService(db);
  const generate = id => service.generateForArticle(id, '', ['INSTAGRAM']);
  for (let i = 0; i < 10; i++) {
    const id = String(i);
    articles.set(id, { id, title: 'Story ' + i, source: { name: 'Example' }, url: articleUrl });
    story = [1, 4, 7].includes(i) ? 'announcement' : 'explainer';
    const [post] = await generate(id);
    assert.equal(post.carouselJson.format, story === 'announcement' ? 'reel' : 'videos');
    assert.ok(post.carouselJson.slides.every(s => s.videoUrl));
  }
  assert.equal(formats.filter(f => f === 'reel').length, 3);
  const audio = { id: '54321', title: 'Flow', artist: 'Artist', type: 'music', durationMs: 90000, volume: 32 };
  posts.get('1').carouselJson.reelAudio = audio;
  const [updated] = await generate('1');
  assert.equal(updated.carouselJson.format, 'reel');
  assert.deepEqual(updated.carouselJson.reelAudio, audio);
  posts.get('0').carouselJson.format = 'photos';
  assert.equal((await generate('0'))[0].carouselJson.format, 'photos');
  fail = true;
  await assert.rejects(generate('1'), /Encoding failed/);
  assert.equal(posts.get('1'), updated);
});

test('transparent chart labels determine the backdrop independently of the opaque plot', () => {
  const { illustrationBackdrop } = require('../src/ai/still-text-frame');
  const clear = [0, 0, 0, 0];
  const ink = [12, 12, 12, 255];
  const white = [255, 255, 255, 255];
  const row = [clear, ink, clear, ink, clear, white, white, white, white, white, white];
  assert.equal(illustrationBackdrop(Buffer.from(row.flat()), row.length), '#FFFFFF');
  assert.equal(illustrationBackdrop(Buffer.from([...clear, ...white, ...clear]), 3), '#101625');
  assert.equal(illustrationBackdrop(Buffer.from([...white, ...ink, ...white]), 3), null);
});

test('audio preview relays byte ranges only from a verified Meta CDN without credentials', async t => {
  const { streamInstagramAudio } = require('../src/publishers/instagram/instagram-audio');
  const { Readable, Writable } = require('node:stream');
  const env = process.env;
  process.env = { ...env, INSTAGRAM_ACCESS_TOKEN: 'test-private-token', INSTAGRAM_USER_ID: '42' };
  t.after(() => { process.env = env; });
  let link = 'https://scontent.fbcdn.net/preview';
  const get = t.mock.method(axios, 'get', async (url, options) => {
    if (url.startsWith('https://graph.facebook.com/')) return { data: { audio_id: url.split('/').pop(), download_url: link } };
    assert.equal(url, link);
    assert.deepEqual(options.headers, { Range: 'bytes=0-3' });
    assert.equal(options.maxRedirects, 0);
    return { status: 206, data: Readable.from([Buffer.from('abcd')]),
      headers: { 'content-type': 'video/mp4', 'content-range': 'bytes 0-3/1024', 'content-length': '4' } };
  });
  const chunks = [];
  const response = new Writable({ write(chunk, _, done) { chunks.push(chunk); done(); } });
  const headers = {};
  response.setHeader = (k, v) => { headers[k.toLowerCase()] = v; };
  await streamInstagramAudio('1234', 'bytes=0-3', response);
  assert.equal(response.statusCode, 206);
  assert.equal(headers['content-type'], 'audio/mp4');
  assert.equal(headers['content-range'], 'bytes 0-3/1024');
  assert.equal(Buffer.concat(chunks).toString(), 'abcd');
  link = 'https://scontent.fbcdn.net.example.org/audio';
  await assert.rejects(streamInstagramAudio('5678', undefined, response), /No preview/);
  await assert.rejects(streamInstagramAudio('1234', 'invalid', response), /Invalid audio range/);
  assert.equal(get.mock.callCount(), 3);
});

test('audio search offers only previewable music and keeps credentials and preview URLs out of drafts', async t => {
  const { searchInstagramAudio, getInstagramAudio, resolveAudio } = require('../src/publishers/instagram/instagram-audio');
  const env = process.env;
  process.env = { ...env, INSTAGRAM_ACCESS_TOKEN: 'test-private-token', INSTAGRAM_USER_ID: '42' };
  t.after(() => { process.env = env; });
  const music = { audio_id: '987654321098765432', duration_in_ms: 120000, audio_type: 'MUSIC',
    title: 'Bright', display_artist: 'Sample', download_url: 'https://scontent.fbcdn.net/temporary' };
  const get = t.mock.method(axios, 'get', async (url, config) => {
    assert.equal(config.headers.Authorization, 'Bearer test-private-token');
    assert.equal(config.params.user_id, '42');
    if (url.endsWith('/ig_audio')) {
      return { data: { audio: [
        { ...music, audio_id: '22', audio_type: 'original_sound', ig_username: 'creator' },
        { ...music, audio_id: '23', download_url: null, on_platform_audio_preview_link: 'https://www.instagram.com/reels/audio/23/' },
        { ...music, audio_id: '24', download_url: 'https://example.org/untrusted' },
        music,
      ], paging: { next: 'test-private-token' } } };
    }
    return { data: music };
  });
  const results = await searchInstagramAudio();
  assert.deepEqual(results.map(item => item.id), [music.audio_id]);
  assert.equal(get.mock.calls[0].arguments[1].params.search_query, 'minimal electronic');
  assert.ok(!JSON.stringify(results).includes('test-private-token'));
  assert.ok(!JSON.stringify(results).includes(music.download_url));
  await assert.rejects(searchInstagramAudio('original_sound'), /Choose music/);
  await searchInstagramAudio('music', '  piano  ');
  assert.equal(get.mock.calls[1].arguments[1].params.search_query, 'piano');
  assert.equal(get.mock.calls[1].arguments[1].params.audio_type, 'music');
  assert.equal((await getInstagramAudio(music.audio_id)).previewUrl, music.download_url);
  const saved = await resolveAudio({ id: music.audio_id, volume: 45, title: 'untrusted' });
  assert.deepEqual(saved, { ...results[0], volume: 45 });
  assert.equal('previewUrl' in saved, false);
  await assert.rejects(getInstagramAudio('../me'), /Invalid/);
  await assert.rejects(searchInstagramAudio('videos'), /Choose music/);
  for (const volume of [-1, 0, 101, 0.5, '50']) {
    await assert.rejects(resolveAudio({ id: music.audio_id, volume }), /volume/);
  }
  assert.equal(get.mock.callCount(), 4);
});

test('audio edits persist on Reels, survive format changes and can be removed before approval', async t => {
  const { PostsService } = require('../src/posts/posts.service');
  const env = process.env;
  process.env = { ...env, INSTAGRAM_ACCESS_TOKEN: 'test-private-token', INSTAGRAM_USER_ID: '42' };
  t.after(() => { process.env = env; });
  const get = t.mock.method(axios, 'get', async () => ({ data: {
    audio_id: '1234', audio_type: 'music', display_artist: 'artist', title: 'Flow', duration_in_ms: 115000,
    download_url: 'https://scontent.fbcdn.net/flow',
  } }));
  t.mock.method(fs, 'stat', async () => ({ isFile: () => true, size: 42 }));
  const slides = ['hero', 'textFrame', 'textFrame', 'cta'].map((role, index) => ({
    role, imageUrl: heroUrl, videoUrl: '/uploads/generated/' + (index ? index : 'static-static-cover') + '.mp4',
    ...(role === 'textFrame' ? { illustration: { file: 'article-' + '1'.repeat(64) + '.png', paragraph: index, anchor: 'test', description: '' } } : {}),
  }));
  let post = { id: 'ig', platform: 'INSTAGRAM', status: 'DRAFT', article: { title: 'A' },
    carouselJson: { kind: 'STILL_DUO', format: 'reel', slides, reelUrl: '/uploads/generated/reel.mp4' } };
  const svc = new PostsService({ post: { findUnique: async () => post,
    update: async ({ data }) => post = { ...post, ...data } } });
  const edit = data => svc.update(post.id, data);
  await edit({ reelAudio: { id: '1234', volume: 50 } });
  assert.equal(post.carouselJson.reelAudio.artist, 'artist');
  await edit({ reelAudio: { id: '1234', volume: 30 } });
  assert.equal(post.carouselJson.reelAudio.volume, 30);
  assert.equal(get.mock.callCount(), 1);
  await edit({ instagramFormat: 'photos' });
  await assert.rejects(edit({ reelAudio: { id: '1234', volume: 40 } }), /Reels only/);
  await edit({ instagramFormat: 'reel' });
  assert.equal(post.carouselJson.reelAudio.volume, 30);
  post.status = 'APPROVED';
  await assert.rejects(edit({ reelAudio: null }), /Return the post/);
  post.status = 'DRAFT';
  await edit({ reelAudio: null });
  assert.equal(post.carouselJson.reelAudio, undefined);
});

test('video motion uses the image classification with descriptive fallbacks', () => {
  const { illustrationMotion } = require('../src/ai/slide-motion');
  const picked = selectMatches([{ description: 'Performance' }], ['Comparison'], [{ image: 1, paragraph: 1, kind: 'bars' }]);
  assert.equal(picked[0].motion, 'bars');
  assert.equal(illustrationMotion('bar chart', ''), 'bars');
  assert.equal(illustrationMotion('Architecture diagram', ''), 'diagram');
  assert.equal(illustrationMotion('Source code', ''), 'code');
  assert.equal(illustrationMotion('', 'Latency chart'), 'chart');
  assert.equal(illustrationMotion('', ''), 'screen');
});

test('video reveals stay inside the artwork and settle on the original pixels', () => {
  const { motionFrame, WIDTH, HEIGHT } = require('../src/ai/slide-motion');
  const rgb = Buffer.alloc(WIDTH * HEIGHT * 3, 245);
  const box = { left: 80, top: 210, width: 164, height: 112 };
  const offset = (x, y) => ((box.top + y) * WIDTH + box.left + x) * 3;
  for (const y of [12, 45, 78]) {
    for (let x = 12; x < 152; x++) rgb[offset(x, y)] = 8;
  }
  for (const kind of ['chart', 'bars', 'diagram', 'screen', 'code', 'closing']) {
    const frame = motionFrame(rgb, kind, box);
    const middle = frame(0.45);
    assert.equal(middle.equals(rgb), false, kind);
    assert.ok(middle.subarray(offset(0, 112)).equals(rgb.subarray(offset(0, 112))));
    assert.equal(frame(1), rgb);
  }
  const chart = motionFrame(rgb, 'chart', box)(0.5);
  assert.equal(chart[offset(14, 45)], 8);
  assert.ok(chart[offset(150, 45)] > 160);
  const bars = motionFrame(rgb, 'bars', box)(0.45);
  assert.ok(bars[offset(80, 12)] > bars[offset(80, 78)]);
});

test('video formats preserve photos, reject invalid requests and protect approved posts', async () => {
  const { PostsService } = require('../src/posts/posts.service');
  const post = { id: 'ig', platform: 'INSTAGRAM', status: 'DRAFT', article: { title: 'Story', source: { name: 'News' } },
    carouselJson: { kind: 'STILL_DUO', format: 'reel', reelUrl: 'https://cdn.example.org/a.mp4', slides: [
      { role: 'hero', imageUrl: heroUrl }, { role: 'textFrame', imageUrl: 'https://example.org/frame.jpg' },
    ] } };
  const svc = new PostsService({ post: { findUnique: async () => post,
    update: async ({ data }) => ({ ...post, ...data }) } });
  const photos = await svc.update(post.id, { instagramFormat: 'photos' });
  assert.equal(photos.carouselJson.format, 'photos');
  assert.equal(photos.carouselJson.reelUrl, post.carouselJson.reelUrl);
  assert.equal(photos.imageUrl, heroUrl);
  await assert.rejects(svc.update(post.id, { instagramFormat: 'invalid' }), /Invalid Instagram/);
  post.status = 'APPROVED';
  await assert.rejects(svc.update(post.id, { instagramFormat: 'videos' }), /Return the post/);
});

test('video publishing uses ordered VIDEO children or one REELS container without sending stills', async t => {
  const { InstagramPublisher } = require('../src/publishers/instagram/instagram.publisher');
  const { PublishersService } = require('../src/publishers/publishers.service');
  const env = process.env;
  process.env = { ...env, INSTAGRAM_ACCESS_TOKEN: 'mock', INSTAGRAM_USER_ID: 'mock', PUBLIC_API_URL: 'https://cdn.example.org' };
  t.after(() => { process.env = env; });
  const requests = [];
  t.mock.method(axios, 'post', async (url, body, { params }) => {
    if (url.endsWith('/media')) requests.push(params);
    return { data: { id: String(requests.length) } };
  });
  t.mock.method(axios, 'get', async () => ({ data: { status_code: 'FINISHED' } }));
  const publisher = new InstagramPublisher();
  const slides = ['hero', 'textFrame', 'textFrame', 'cta'].map((role, i) => ({
    role, imageUrl: heroUrl, videoUrl: 'http://localhost:4000/uploads/generated/' + i + '.mp4',
  }));
  const duo = { kind: 'STILL_DUO', format: 'videos', slides, reelUrl: 'http://localhost:4000/uploads/generated/reel.mp4',
    reelAudio: { id: '1234', type: 'music', artist: 'Artist', title: 'Music', durationMs: 90000, volume: 32 } };
  const post = { id: 'ig', platform: 'INSTAGRAM', content: 'Story', article: { url: '' }, carouselJson: duo };
  const service = new PublishersService({ post: { findMany: async () => [post], update: async () => {} } },
    null, null, publisher, null);
  assert.equal((await service.publishApproved())[0].ok, true);
  assert.deepEqual(requests.map(p => p.media_type), ['VIDEO', 'VIDEO', 'VIDEO', 'VIDEO', 'CAROUSEL']);
  assert.equal(requests[4].children, '1,2,3,4');
  assert.ok(requests.every(p => !p.audio_configuration));
  assert.ok(requests.slice(0, 4).every((p, i) => p.is_carousel_item &&
    p.video_url === 'https://cdn.example.org/uploads/generated/' + i + '.mp4' && !p.image_url));
  duo.format = 'reel';
  assert.equal((await service.publishApproved())[0].ok, true);
  assert.equal(requests[5].media_type, 'REELS');
  assert.deepEqual(JSON.parse(requests[5].audio_configuration), { audio_id: '1234', audio_volume: 32 });
  assert.equal(requests[5].video_url, 'https://cdn.example.org/uploads/generated/reel.mp4');
  duo.format = 'videos';
  delete slides[1].videoUrl;
  assert.equal((await service.publishApproved())[0].ok, false);
  await assert.rejects(publisher.publish('story', '', heroUrl, { reelUrl: duo.reelUrl }), /public HTTPS/);
  assert.equal(requests.length, 6);
});

test('brand aliases use local icons and distinguish multiple mentions from multiple brands', () => {
  const { icons } = require('@iconify-json/logos');
  for (const id of brandIds) assert.ok(icons.icons[id]?.body, id);
  assert.deepEqual(detectBrands('Google, GOOGLE Cloud + GCP, Microsoft, NVIDIA, OpenAI', 'ChatGPT & CUDA'),
    ['google-icon', 'microsoft-icon', 'nvidia', 'openai-icon']);
  assert.deepEqual(detectBrands('Visual Studio Code vs VSCode and GitHub'), ['visual-studio-code', 'github-icon']);
  assert.deepEqual(detectBrands('react to a cursor in metadata, JavaScript, https://github.com/test'), ['javascript']);
});

test('brand detection reads beyond the image cutoff and ignores unrelated site links', () => {
  const html = '<article><nav><p>Apple</p></nav><p>Compare Google and Anthropic.</p>' +
    Array.from({ length: 20 }, (_, i) => `<img src="/chart${i}.png">`).join('') +
    '<p>Also on AWS.</p><aside><p>Microsoft</p></aside><footer><p>Facebook</p></footer></article>';
  const images = extractCandidates(html, articleUrl);
  assert.equal(images.length, 16);
  assert.deepEqual(images[0].articleBrands, ['google-icon', 'anthropic-icon', 'aws']);
  const slides = [{ role: 'hero', imageUrl: heroUrl }, { role: 'textFrame', imageUrl: heroUrl }];
  const draft = parseStillDuo({ kind: 'STILL_DUO', slides, articleBrands: images[0].articleBrands });
  assert.deepEqual(draft.articleBrands, images[0].articleBrands);
});

test('brand positions stay clear of the headline, mascot and footer at every supported count', () => {
  for (let n = 0; n <= brandIds.size; n++) {
    const marks = brandPositions(n);
    assert.equal(marks.length, n);
    for (const [i, { x, y, size }] of marks.entries()) {
      assert.ok(x >= 72 && x + size < 366 && y >= 440 && y + size + 6 < 1200);
      for (const other of marks.slice(0, i)) {
        assert.ok(Math.abs(other.x - x) >= size || Math.abs(other.y - y) >= size);
      }
    }
  }
});

test('carousel colors alternate through the closing card with readable text on both gradient ends', () => {
  function luminance(hex) {
    return hex.match(/\w\w/g).reduce((sum, byte, i) => {
      const c = parseInt(byte, 16) / 255;
      return sum + [0.2126, 0.7152, 0.0722][i] * (c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
    }, 0);
  }
  const schemes = new Set(['A', 'B', 'C'].map(carouselPalette));
  assert.equal(schemes.size, 3);
  for (const scheme of schemes) {
    for (let i = 0; i < 10; i++) {
      const colors = slideColors(scheme, i);
      for (const background of [colors.start, colors.end]) {
        const bg = luminance(background);
        assert.equal(bg > .5, i % 2 === 0);
        for (const ink of [colors.text, colors.accent, colors.muted]) {
          const fg = luminance(ink);
          assert.ok((Math.max(bg, fg) + .05) / (Math.min(bg, fg) + .05) >= 4.5);
        }
      }
    }
  }
});

test('fresh catalogs enable the selected feeds across all three topics', async () => {
  const { SourcesService } = require('../src/sources/sources.service');
  const rows = [];
  const sources = new SourcesService({ source: {
    findUnique: async ({ where }) => rows.find(s => s.name === where.name),
    create: async ({ data }) => rows.push(data),
    findMany: async () => rows,
  } });
  await sources.ensureDefaultSources();
  const selected = (await sources.list()).filter(s => s.enabled);
  assert.equal(selected.length, 27);
  assert.equal(selected.filter(s => s.focus).length, 15);
  assert.ok(selected.some(s => s.name === "It's FOSS Apps" && s.topic === 'Coding' &&
    s.rssUrl === 'https://itsfoss.com/tag/apps/rss/'));
  assert.equal(new Set(selected.map(s => s.rssUrl)).size, selected.length);
  await sources.ensureDefaultSources();
  assert.equal((await sources.list()).filter(s => s.enabled).length, selected.length);
  for (const topic of ['AI', 'Coding', 'Tech news']) {
    assert.equal(selected.filter(s => s.topic === topic && !s.focus).length, 4);
    assert.ok(selected.some(s => s.topic === topic && s.focus));
  }
});

test('ingestion handles long encoded RSS bodies and ignores future Atom entries', async t => {
  const { NewsService } = require('../src/news/news.service');
  const rows = [];
  const news = new NewsService({
    source: { findMany: async () => [{ id: 'one', rssUrl: 'one' }, { id: 'two', rssUrl: 'two' }] },
    article: { createManyAndReturn: async ({ data }) => { rows.push(...data); return []; } },
  });
  const body = '&lt;p&gt;Example &amp; test&lt;/p&gt;'.repeat(1200);
  t.mock.method(axios, 'get', async url => ({ data: url === 'one'
    ? '<rss><channel><item><title>A &amp; B</title><link>https://a.test/</link><description>' + body + '</description></item></channel></rss>'
    : '<feed><entry><title>Future</title><published>2099-01-01</published><link href="https://future.test/"/></entry><entry><title>Now</title><link rel="self" href="https://b.test/feed"/><link rel="alternate" href="https://b.test/post"/></entry></feed>',
  }));
  await news.ingest();
  assert.equal(rows.length, 2);
  assert.ok(rows.find(row => row.title === 'A & B').summary.startsWith('Example & test'));
  assert.ok(rows.find(row => row.url === 'https://b.test/post'));
});

test('visual queue rotates sources, skips unavailable articles and keeps non-Instagram search independent', async t => {
  const { NewsService } = require('../src/news/news.service');
  const stories = ['a1', 'a2', 'a3', 'b1', 'c1', 'd1'].map(url => ({ url, sourceId: url[0] }));
  const news = new NewsService({ article: { findMany: async () => stories } });
  const calls = t.mock.method(require('../src/ai/article-images'), 'loadArticleImages', async url => {
    if (url === 'c1') throw Error('unavailable');
    return Array(url === 'a1' ? 1 : 3).fill(null);
  });
  assert.equal((await news.listAvailable(6)).length, 6);
  assert.equal(calls.mock.callCount(), 0);
  const result = await news.listAvailable(3, [], [], true);
  assert.deepEqual(result.map(row => row.url), ['b1', 'd1', 'a2']);
  assert.ok(result.every(row => row.imageCount === 3));
});

test('visual queue looks past short posts, prioritizes recent long stories and supports strict filtering', async t => {
  const { NewsService } = require('../src/news/news.service');
  const rows = [2, 4, 6, 8, 7].map((count, i) => ({
    url: String(count), sourceId: String(i), publishedAt: new Date(Date.now() - (i === 4 ? 40 : 1) * 86400000),
  }));
  const news = new NewsService({ article: { findMany: async () => rows } });
  t.mock.method(require('../src/ai/article-images'), 'loadArticleImages', async url => Array(Number(url)).fill(null));
  assert.deepEqual((await news.listAvailable(2, [], [], true)).map(a => a.imageCount), [6, 8]);
  assert.deepEqual((await news.listAvailable(4, [], [], true)).map(a => a.imageCount), [6, 8, 2, 4]);
  assert.deepEqual((await news.listAvailable(5, [], [], true, true)).map(a => a.imageCount), [6, 8, 7]);
});

test('extracts article figures from blog bodies instead of sidebar articles and utility CSS', () => {
  for (const name of ['post-content', 'blog-content', 'entry-content']) {
    const html = '<article><img src="/wrong.png"></article><div class="' + name + '">' +
      '<img class="rounded-full" src="/profile.jpg"><img src="/card.jpg" alt="A quote card reading: great!">' +
      '<div class="[&amp;_img]:object-cover">' +
      '<figure><img class="object-cover" src="/chart.png" alt="Chart"><figcaption>Chart</figcaption></figure>' +
      '<img class="google-preferred-source-badge-dark" src="/promo.jpg"></div></div>';
    const figures = extractCandidates(html, articleUrl);
    assert.deepEqual(figures.map(f => [f.url, f.description]), [['https://example.org/chart.png', 'Chart']]);
  }
});

test('only uses eight distinct illustrations and leaves room for both end cards', () => {
  const { postPrompt } = require('../src/ai/prompts');
  const images = Array.from({ length: 10 }, (_, index) => ({ description: 'Figure ' + index }));
  const content = images.map(img => '• ' + img.description).join('\n');
  const selected = selectMatches(images, images.map(img => img.description),
    images.map((_, i) => ({ image: i + 1, paragraph: i + 1 })));
  assert.equal(selected.length, 8);
  assert.equal(slideParagraphs(content).length, 8);
  const slides = ['hero', ...selected.map(() => 'textFrame'), 'cta'].map((role, i) => ({ role, imageUrl: heroUrl + i }));
  assert.equal(stillDuoImageUrls({ kind: 'STILL_DUO', slides }).length, 10);
  const article = { source: { name: 'Source' }, title: 'Story', url: articleUrl };
  assert.match(postPrompt(article, '', ['INSTAGRAM'], images), /6–8 points/);
  assert.doesNotMatch(postPrompt(article, '', ['INSTAGRAM'], images.slice(0, 3)), /6–8 points/);
});

test('a rejected story cannot erase existing drafts or trigger paid generation', async t => {
  const { AiService } = require('../src/ai/ai.service');
  const ai = t.mock.method(provider, 'completeJson', async () => ({}));
  t.mock.method(require('../src/ai/article-images'), 'loadArticleImages', async () => [{}]);
  const service = new AiService({
    article: { findUnique: async () => ({ id: 'existing', title: 'Story', url: articleUrl }), findMany: async () => [] },
    post: { findMany: async () => [] },
    $transaction: async () => assert.fail('Unexpected draft replacement'),
  });
  await assert.rejects(service.generateForArticle('existing', '', ['INSTAGRAM']), /at least two/);
  assert.equal(ai.mock.callCount(), 0);
});

test('extracts article figures and lazy images, excluding social previews and unrelated graphics', () => {
  const html = [
    '<meta property="og:image" content="//cdn.example.org/cover.jpg">',
    '<img src="/unrelated.jpg"><article><aside><img src="/other.png"></aside>',
    '<img src="/avatar.jpg"><img width="1" src="/tracker.png">',
    '<div class="related-posts"><img src="/other-story.jpg"></div><img src="/hero.jpg">',
    '<p>The editor now displays folders.</p>',
    '<figure><img alt="Editor" srcset="low.png 300w, full.png 900w">',
    '<figcaption>Files &amp; folders</figcaption></figure>',
    '<img src="full.png"><img data-src="/graph.jpg" src="placeholder.png">',
    '<img src="file:///secret"><img src="http://127.0.0.1/a.jpg"></article>',
  ].join('');
  const images = extractCandidates(html, articleUrl);
  assert.deepEqual(images.map(i => i.url), [
    'https://example.org/news/full.png', 'https://example.org/graph.jpg',
  ]);
  assert.equal(images[0].description, 'Editor Files & folders');
  assert.equal(images[0].context, 'The editor now displays folders.');
});

test('blocks private destinations and checks each redirect before fetching', async t => {
  for (const ip of ['127.0.0.1', '10.0.0.1', '169.254.169.254', '::1', '::ffff:192.168.1.1', 'fc00::1']) {
    assert.equal(publicAddress(ip), false);
  }
  assert.equal(publicAddress('8.8.8.8'), true);
  assert.equal(publicAddress('2606:4700:4700::1111'), true);
  const get = t.mock.method(axios, 'get', async () => ({
    status: 302, headers: { location: 'http://[::1]/' },
  }));
  await assert.rejects(loadArticleImages(articleUrl), /Unsupported/);
  assert.equal(get.mock.callCount(), 1);
});

test('rejects tiny images and SVGs disguised as raster images', async () => {
  const png = await sharp({ create: { width: 40, height: 40, channels: 3, background: 'white' } }).png().toBuffer();
  assert.equal(await prepareArticleImage(png), undefined);
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"/>');
  assert.equal(await prepareArticleImage(svg), undefined);
});

test('only uses unique valid matches and respects an explicit AI skip', () => {
  const images = [{ description: 'Latency measurements' }, { description: 'Editor' }];
  const paragraphs = ['Editor commands', 'Latency effects'];
  const matches = [{ image: 1, paragraph: 2 }, { image: 1, paragraph: 1 },
    { image: 2, paragraph: 2 }, { image: 3, paragraph: 1 }];
  assert.deepEqual(selectMatches(images, paragraphs, matches).map(i => i.paragraph), [1]);
  assert.deepEqual(selectMatches(images, paragraphs, []), []);
  assert.deepEqual(selectMatches(images, paragraphs), []);
  assert.deepEqual(selectMatches(images, ['Unrelated material']), []);
});

test('one idea per card, excluding cover hook, link and hashtags', () => {
  const lines = slideParagraphs('Release\n• Search - Find files.\n• Review - See changes.\nFull story - link in bio (Source)\nhttps://example.org\n#news #dev');
  assert.deepEqual(lines, ['Search - Find files.', 'Review - See changes.']);
  assert.deepEqual(splitIdea(lines[0]), { title: 'Search', body: 'Find files.' });
  assert.equal(slideParagraphs('• Point\n'.repeat(15)).length, 8);
});

test('closing slide uses the public handle and never a numeric chat ID', t => {
  const old = process.env;
  process.env = { ...old };
  t.after(() => { process.env = old; });
  delete process.env.TELEGRAM_PUBLIC_URL;
  process.env.TELEGRAM_CHAT_ID = '-1001234567890';
  assert.equal(telegramHandle(), null);
  process.env.TELEGRAM_CHAT_ID = '@your_channel';
  assert.equal(telegramHandle(), null);
  process.env.TELEGRAM_CHAT_ID = '@devbrief_ai';
  assert.equal(telegramHandle(), 'devbrief_ai');
  process.env.TELEGRAM_PUBLIC_URL = 'https://t.me/example_channel';
  assert.equal(telegramHandle(), 'example_channel');
});

test('previous square drafts can still publish in order', () => {
  const old = { kind: 'STILL_DUO', slides: [
    { role: 'hero', imageUrl: heroUrl }, { role: 'textFrame', imageUrl: 'old.png' },
  ] };
  assert.deepEqual(stillDuoImageUrls(parseStillDuo(old)), [heroUrl, 'old.png']);
});

test('renders original pixels, preserves them on edits offline and only publishes finished slides', async t => {
  const saved = new Map();
  t.mock.method(fs, 'mkdir', async () => {});
  t.mock.method(fs, 'writeFile', async (file, bytes) => saved.set(path.basename(file), bytes));
  t.mock.method(fs, 'readFile', async file => saved.get(path.basename(file)));
  const png = await sharp({ create: { width: 900, height: 480, channels: 3, background: '#f20da1' } }).png().toBuffer();
  const graph = await sharp(png).negate().png().toBuffer();
  const get = t.mock.method(axios, 'get', async url => url === articleUrl
    ? { status: 200, headers: { 'content-type': 'text/html' }, data: Buffer.from('<article><img src="/chart.png" alt="Latency"><img src="/editor.png" alt="Release"></article>') }
    : { status: 200, headers: { 'content-type': 'image/png' }, data: url.endsWith('chart.png') ? png : graph });
  t.mock.method(settings, 'getAiProviderSettings', () => ({ textProvider: 'openai' }));
  const ai = t.mock.method(provider, 'completeJson', async () => ({ matches: [{ image: 1, paragraph: 2 }, { image: 2, paragraph: 1 }] }));
  const opts = { id: 'example', headline: 'Example release', source: 'Example', content: 'New release\nLatency dropped\nNo illustration' };
  const first = parseStillDuo(await createInstagramCarousel({ ...opts, articleUrl }));
  assert.equal(first.slides[2].illustration.anchor, 'Latency dropped');
  assert.match(ai.mock.calls[0].arguments[2][0], /^data:image\/jpeg;base64,/);
  const edited = await createInstagramCarousel({ ...opts, existing: first, content: 'Latency dropped\nNew release' });
  assert.equal(edited.slides[1].illustration.file, first.slides[2].illustration.file);
  assert.equal(edited.slides[1].illustration.paragraph, 0);
  assert.equal(ai.mock.callCount(), 1);
  assert.equal(get.mock.callCount(), 3);
  const urls = stillDuoImageUrls(edited);
  assert.deepEqual(edited.slides.map(s => s.role), ['hero', 'textFrame', 'textFrame', 'cta']);
  assert.deepEqual(urls, edited.slides.map(s => s.imageUrl));
  for (const url of urls) {
    const { width, height, format } = await sharp(saved.get(path.basename(url))).metadata();
    assert.deepEqual([width, height, format], [1080, 1350, 'jpeg']);
  }
  const card = sharp(saved.get(path.basename(urls[1])));
  for (const left of [80, 540, 1000]) {
    const pixel = await card.clone().extract({ left, top: 420, width: 1, height: 1 }).removeAlpha().raw().toBuffer();
    assert.ok([242, 13, 161].every((value, i) => Math.abs(value - pixel[i]) < 5));
  }
  saved.delete(first.slides[2].illustration.file);
  await assert.rejects(createInstagramCarousel({ ...opts, existing: first }), /at least two/);
});

test('Instagram regeneration and headline edits keep the portrait cover isolated from sibling drafts', async t => {
  const { AiService } = require('../src/ai/ai.service');
  const { PostsService } = require('../src/posts/posts.service');
  const original = process.env;
  process.env = { ...original, TELEGRAM_CHAT_ID: '@devbrief_ai' };
  t.after(() => { process.env = original; });
  const generate = t.mock.method(require('../src/ai/providers/image'), 'generateImage', async () => {
    throw new Error('Unexpected image provider call');
  });
  t.mock.method(fs, 'mkdir', async () => {});
  const saved = new Map();
  t.mock.method(fs, 'writeFile', async (file, bytes) => saved.set(file, bytes));
  t.mock.method(fs, 'readFile', async file => saved.get(file));
  const png = await sharp({ create: { width: 600, height: 400, channels: 3, background: 'blue' } }).png().toBuffer();
  const load = t.mock.method(require('../src/ai/article-images'), 'loadArticleImages', async () => [
    { png, description: 'Editor' }, { png: await sharp(png).negate().png().toBuffer(), description: 'Review' },
  ]);
  t.mock.method(provider, 'completeJson', async () => ({ matches: [{ image: 1, paragraph: 1 }, { image: 2, paragraph: 2 }] }));
  let post = {
    id: 'ig', platform: 'INSTAGRAM', content: 'A release\n• Editor - Select files.\n• Review - Check the diff.',
    article: { title: 'An update', url: articleUrl, source: { name: 'Example' } },
  };
  const prisma = { post: {
    findUnique: async () => post,
    update: async ({ where, data }) => {
      assert.equal(where.id, post.id);
      post = { ...post, ...data };
      return post;
    },
  } };
  const first = await new AiService(prisma).generatePostImage('ig');
  assert.equal(first.imageUrl, first.carouselJson.slides[0].imageUrl);
  assert.equal(first.carouselJson.slides.length, 4);
  const next = await new PostsService(prisma).update('ig', { imageHeadline: 'New cover' });
  assert.notEqual(next.imageUrl, first.imageUrl);
  assert.equal(next.imageUrl, next.carouselJson.slides[0].imageUrl);
  assert.equal(generate.mock.callCount(), 0);
  load.mock.mockImplementation(async () => []);
  await assert.rejects(new AiService(prisma).generatePostImage('ig'), /at least two/);
  assert.equal(post.imageUrl, next.imageUrl);
});

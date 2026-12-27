const test = require('node:test');
const assert = require('node:assert/strict');
const axios = require('axios');
const { NewsService } = require('../src/news/news.service');

const DAY = 24 * 60 * 60 * 1000;

test('RSS ingestion skips stale, undated and future articles before applying the per-feed limit', async t => {
  const now = Date.now();
  const date = daysAgo => new Date(now - daysAgo * DAY).toISOString();
  const entry = (title, published) => `<entry><title>${title}</title>
    <link href="https://example.org/${title}"/>${published ? `<published>${published}</published>` : ''}
    <updated>${date(0.5)}</updated></entry>`;
  t.mock.method(axios, 'get', async () => ({
    data: `<feed>${entry('stale', date(8))}${entry('edited')}${entry('recent', date(3))}
      ${entry('future', date(-1))}${entry('newest', date(1))}</feed>`,
  }));
  const previousLimit = process.env.MAX_ARTICLES_PER_RUN;
  process.env.MAX_ARTICLES_PER_RUN = '1';
  t.after(() => {
    if (previousLimit === undefined) delete process.env.MAX_ARTICLES_PER_RUN;
    else process.env.MAX_ARTICLES_PER_RUN = previousLimit;
  });
  const news = new NewsService({
    source: { findMany: async ({ where }) => {
      assert.ok(where.name.notIn.includes('Windows Latest'));
      return [{ id: 'source', rssUrl: 'https://example.org/feed' }];
    } },
    article: {
      createManyAndReturn: async ({ data }) => {
        assert.deepEqual(data.map(row => row.title), ['newest']);
        return [{ id: 'newest' }];
      },
      findMany: async ({ orderBy }) => {
        assert.deepEqual(orderBy[0], { publishedAt: { sort: 'desc', nulls: 'last' } });
        return [{ id: 'newest' }];
      },
    },
  });
  assert.equal((await news.ingest(['source'])).created, 1);
});


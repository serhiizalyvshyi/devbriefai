const assert = require('node:assert/strict');
const { fork } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
const { test } = require('node:test');
const { PrismaClient } = require('@prisma/client');
const { GenerationJobs } = require('../src/ai/generation-jobs');

const databaseUrl = process.env.TEST_GENERATION_DATABASE_URL;
const text = { telegram: 'Saved caption', instagram: 'Saved Instagram caption' };

function connect() {
  return new PrismaClient({ datasourceUrl: databaseUrl });
}

async function checkpointWorker(stage, articleId) {
  const db = connect();
  const ai = {
    async generateForArticle(id, notes, platforms, progress) {
      assert.equal(id, articleId);
      assert.equal(notes, 'Keep the technical details.');
      assert.deepEqual(platforms, ['TELEGRAM', 'THREADS', 'INSTAGRAM']);
      await progress.saveText(text);
      if (stage === 'drafts') {
        await db.$transaction(async tx => {
          const post = await tx.post.create({ data: { articleId, platform: 'TELEGRAM', content: text.telegram } });
          await progress.saveDraftIds(tx, [post.id]);
        });
      }
      process.send('checkpoint');
      return new Promise(() => {});
    },
  };
  const jobs = new GenerationJobs(ai, db);
  await jobs.start(articleId, 'Keep the technical details.', ['TELEGRAM', 'THREADS', 'INSTAGRAM']);
}

if (process.argv[2] === 'checkpoint-worker') {
  checkpointWorker(process.argv[3], process.argv[4]).catch(error => {
    console.error(error);
    process.exit(1);
  });
} else {
  test('a worker restart recovers the same generation job before and after committing drafts', {
    skip: !databaseUrl, timeout: 60_000,
  }, async t => {
    const db = connect();
    const name = 'generation-test-' + randomUUID();
    const source = await db.source.create({ data: { name, url: 'https://example.com/' + name } });
    const articleIds = [];
    t.after(async () => {
      await db.runLog.deleteMany({
        where: { type: 'manual-generation', OR: articleIds.map(articleId => ({ details: { path: ['articleId'], equals: articleId } })) },
      });
      await db.source.delete({ where: { id: source.id } });
      await db.$disconnect();
    });

    for (const stage of ['text', 'drafts']) {
      const article = await db.article.create({
        data: { sourceId: source.id, title: stage, url: 'https://example.com/' + name + '/' + stage },
      });
      articleIds.push(article.id);
      const worker = fork(__filename, ['checkpoint-worker', stage, article.id]);
      try {
        await Promise.race([
          once(worker, 'message').then(([value]) => assert.equal(value, 'checkpoint')),
          once(worker, 'exit').then(([code]) => assert.fail('Worker exited before saving the checkpoint: ' + code)),
        ]);
      } finally {
        if (worker.exitCode === null && worker.signalCode === null) {
          const exited = once(worker, 'exit');
          worker.kill();
          await exited;
        }
      }

      const job = await db.runLog.findFirstOrThrow({
        where: { type: 'manual-generation', details: { path: ['articleId'], equals: article.id } },
      });
      const existingIds = job.details.draftIds;
      const ai = {
        async generateForArticle(id, notes, platforms, progress) {
          assert.equal(stage, 'text');
          assert.equal(id, article.id);
          assert.equal(notes, 'Keep the technical details.');
          assert.deepEqual(platforms, ['TELEGRAM', 'THREADS', 'INSTAGRAM']);
          assert.deepEqual(progress.text, text);
          return db.$transaction(async tx => {
            const post = await tx.post.create({ data: { articleId: id, platform: 'TELEGRAM', content: text.telegram } });
            await progress.saveDraftIds(tx, [post.id]);
            return [post];
          });
        },
        async resumeDraftGeneration(id, ids) {
          assert.equal(stage, 'drafts');
          assert.equal(id, article.id);
          assert.deepEqual(ids, existingIds);
          return db.post.findMany({ where: { id: { in: ids } } });
        },
      };
      const restarted = new GenerationJobs(ai, db);
      assert.deepEqual(await restarted.status(job.id), { status: 'running' });
      await db.runLog.update({
        where: { id: job.id },
        data: { details: { ...job.details, heartbeat: Date.now() - 91_000 } },
      });
      assert.deepEqual(await restarted.status(job.id), { status: 'running' });
      await Promise.all([restarted.runPending(), new GenerationJobs(ai, db).runPending()]);
      let result = await restarted.status(job.id);
      for (let i = 0; i < 20 && result.status === 'running'; i++) {
        await delay(50);
        result = await restarted.status(job.id);
      }
      assert.equal(result.status, 'complete', result.message);
      assert.equal(result.posts.length, 1);
      assert.equal(result.posts[0].content, text.telegram);
      assert.equal(await db.post.count({ where: { articleId: article.id } }), 1);
      if (existingIds) assert.equal(result.posts[0].id, existingIds[0]);
    }
  });
}

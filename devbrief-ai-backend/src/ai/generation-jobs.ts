import { ConflictException, HttpException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import type { Prisma, RunLog } from '@prisma/client';
import { PrismaService } from '../config/prisma.service';
import { AiService } from './ai.service';
import type { StillDuo } from './still-duo';

const jobType = 'manual-generation';
const heartbeatInterval = 15_000;
const heartbeatTimeout = 90_000;
const maxAttempts = 3;
const retention = 24 * 60 * 60_000;
const legacyInterruption = 'Generation was interrupted. Check Drafts, then start generation again.';

type JobDetails = {
  articleId: string;
  heartbeat: number;
  request?: { notes?: string; platforms?: string[] };
  attempt?: number;
  text?: Record<string, unknown>;
  instagram?: StillDuo;
  draftIds?: string[];
  postIds?: string[];
  message?: string;
};

@Injectable()
export class GenerationJobs {
  private readonly logger = new Logger(GenerationJobs.name);
  private working = false;

  constructor(private readonly ai: AiService, private readonly prisma: PrismaService) {}

  async start(articleId: string, notes?: string, platforms?: string[]) {
    const job = await this.prisma.$transaction(async tx => {
      await this.lock(tx);
      const current = await this.runningJob(tx);
      if (current) {
        const details = current.details as JobDetails;
        if (!await this.expireUnrecoverableJob(tx, current, details)) {
          if (details.articleId === articleId) return { id: current.id };
          throw new ConflictException('Another draft is generating. Wait until it finishes.');
        }
      }

      await tx.runLog.deleteMany({
        where: { type: jobType, endedAt: { lt: new Date(Date.now() - retention) } },
      });
      return tx.runLog.create({
        data: {
          type: jobType, status: 'running',
          details: { articleId, heartbeat: 0, attempt: 0, request: {
            ...(notes === undefined ? {} : { notes }),
            ...(platforms === undefined ? {} : { platforms }),
          } },
        },
        select: { id: true },
      });
    });

    setImmediate(() => void this.runPending());
    return job;
  }

  async status(id: string) {
    const job = await this.prisma.runLog.findFirst({ where: { id, type: jobType } });
    if (!job) throw new NotFoundException('Generation status expired. Check Drafts before trying again.');
    const details = job.details as JobDetails;
    if (job.status === 'complete') {
      const posts = await this.prisma.post.findMany({
        where: { id: { in: details.postIds ?? [] } },
        orderBy: { platform: 'asc' },
        include: { article: { include: { source: true } } },
      });
      return { status: 'complete', posts };
    }
    if (job.status === 'failed' || (!details.request && this.leaseExpired(details))) {
      return { status: 'failed', message: details.message ?? legacyInterruption };
    }
    return { status: 'running' };
  }

  @Interval(5000)
  async runPending() {
    if (this.working) return;
    this.working = true;
    try {
      const candidate = await this.runningJob(this.prisma);
      if (!candidate || !this.leaseExpired(candidate.details as JobDetails)) return;
      const claim = await this.prisma.$transaction(async tx => {
        await this.lock(tx);
        const current = await this.runningJob(tx);
        if (!current) return;
        const details = current.details as JobDetails;
        if (!this.leaseExpired(details) || await this.expireUnrecoverableJob(tx, current, details)) return;

        const attempt = (details.attempt ?? 0) + 1;
        const claimed = await tx.runLog.updateMany({
          where: { id: current.id, status: 'running', details: { path: ['heartbeat'], equals: details.heartbeat } },
          data: { details: { ...(current.details as Prisma.JsonObject), attempt, heartbeat: Date.now() } },
        });
        if (claimed.count) return { id: current.id, details, attempt };
      });
      if (claim) await this.generate(claim.id, claim.details, claim.attempt);
    } catch (error) {
      this.logger.error('Could not process the generation queue', error);
    } finally {
      this.working = false;
    }
  }

  private lock(tx: Prisma.TransactionClient) {
    return tx.$executeRaw`SELECT pg_advisory_xact_lock(703514092)`;
  }

  private runningJob(tx: Prisma.TransactionClient) {
    return tx.runLog.findFirst({ where: { type: jobType, status: 'running' } });
  }

  private leaseExpired(details: JobDetails) {
    return Date.now() - details.heartbeat >= heartbeatTimeout;
  }

  private async expireUnrecoverableJob(tx: Prisma.TransactionClient, job: RunLog, details: JobDetails) {
    if (!this.leaseExpired(details) || (details.request && (details.attempt ?? 0) < maxAttempts)) return false;
    const message = !details.request ? legacyInterruption : details.draftIds
      ? 'Drafts were saved, but their media could not be finished after repeated API restarts. Open Drafts to review them.'
      : 'The API repeatedly stopped during generation. Please try again when the service is stable.';
    const expired = await tx.runLog.updateMany({
      where: { id: job.id, status: 'running', details: { path: ['heartbeat'], equals: details.heartbeat } },
      data: { status: 'failed', endedAt: new Date(), details: { ...(job.details as Prisma.JsonObject), message } },
    });
    return expired.count > 0;
  }

  private async saveProgress(tx: Prisma.TransactionClient, id: string, attempt: number, patch: Partial<JobDetails>) {
    // Merge checkpoints without overwriting a heartbeat from another query.
    const changed = await tx.$executeRaw`
      UPDATE "RunLog"
      SET "details" = "details" || ${JSON.stringify(patch)}::jsonb
      WHERE "id" = ${id} AND "status" = 'running' AND "details"->>'attempt' = ${String(attempt)}
    `;
    if (!changed) throw new ConflictException('Generation has resumed on another worker.');
  }

  private async generate(id: string, details: JobDetails, attempt: number) {
    const { articleId, request, draftIds, text, instagram } = details;
    this.logger.log(`Starting generation ${id} for article ${articleId} (attempt ${attempt}/${maxAttempts})`);
    let heartbeat: Promise<void> | undefined;
    const timer = setInterval(() => {
      if (heartbeat) return;
      heartbeat = this.saveProgress(this.prisma, id, attempt, { heartbeat: Date.now() })
        .catch(error => this.logger.error(`Could not renew generation ${id}`, error))
        .finally(() => { heartbeat = undefined; });
    }, heartbeatInterval);

    let result: { status: 'complete'; postIds: string[] } | { status: 'failed'; message: string };
    try {
      const posts = draftIds
        ? await this.ai.resumeDraftGeneration(articleId, draftIds)
        : await this.ai.generateForArticle(articleId, request?.notes, request?.platforms, {
            text, instagram,
            saveText: text => this.saveProgress(this.prisma, id, attempt, { text }),
            saveInstagram: instagram => this.saveProgress(this.prisma, id, attempt, { instagram }),
            saveDraftIds: (tx, draftIds) => this.saveProgress(tx, id, attempt, { draftIds }),
          });
      result = { status: 'complete', postIds: posts.map(post => post.id) };
    } catch (error) {
      const message = error instanceof HttpException ? error.message : 'Draft generation failed. Check the API logs.';
      this.logger.error(`Generation ${id} failed on attempt ${attempt}`, error);
      result = { status: 'failed', message };
    } finally {
      clearInterval(timer);
    }

    const { status, ...outcome } = result;
    const stored = await this.prisma.runLog.updateMany({
      where: { id, status: 'running', details: { path: ['attempt'], equals: attempt } },
      data: { status, endedAt: new Date(), details: { articleId, heartbeat: Date.now(), ...outcome } },
    });
    if (stored.count && status === 'complete') this.logger.log(`Completed generation ${id}`);
  }
}

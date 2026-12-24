import { ConflictException, HttpException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { type Prisma } from '@prisma/client';
import { PrismaService } from '../config/prisma.service';
import { AiService } from './ai.service';

const jobType = 'manual-generation';
const heartbeatInterval = 15_000;
const heartbeatTimeout = 90_000;
const retention = 24 * 60 * 60_000;
const interrupted = 'The API stopped during generation. Check Drafts before starting again.';

type JobDetails = { articleId: string; heartbeat: number; postIds?: string[]; message?: string };

@Injectable()
export class GenerationJobs {
  private readonly logger = new Logger(GenerationJobs.name);
  private active?: { articleId: string; id: string };

  constructor(private readonly ai: AiService, private readonly prisma: PrismaService) {}

  async start(articleId: string, notes?: string, platforms?: string[]) {
    if (this.active?.articleId === articleId) return { id: this.active.id };
    if (this.active) throw new ConflictException('Another draft is generating. Wait until it finishes.');

    const job = await this.prisma.$transaction(async tx => {
      // Serialize manual starts across workers. The lock is held only during admission.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(703514092)`;
      const current = await tx.runLog.findFirst({ where: { type: jobType, status: 'running' } });
      const now = Date.now();
      if (current) {
        const details = current.details as JobDetails;
        if (now - details.heartbeat >= heartbeatTimeout) {
          const expired = await tx.runLog.updateMany({
            where: { id: current.id, status: 'running', details: { path: ['heartbeat'], equals: details.heartbeat } },
            data: { status: 'failed', endedAt: new Date(now), details: { ...details, message: interrupted } },
          });
          if (expired.count) {
            return this.createJob(tx, articleId, now);
          }
        }
        if (details.articleId === articleId) return { id: current.id, created: false };
        throw new ConflictException('Another draft is generating. Wait until it finishes.');
      }
      return this.createJob(tx, articleId, now);
    });

    if (job.created) {
      this.active = { articleId, id: job.id };
      setImmediate(() => void this.generate(job.id, articleId, notes, platforms));
    }
    return { id: job.id };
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
    if (job.status === 'failed' || Date.now() - details.heartbeat >= heartbeatTimeout) {
      return { status: 'failed', message: details.message ?? interrupted };
    }
    return { status: 'running' };
  }

  private async createJob(tx: Prisma.TransactionClient, articleId: string, now: number) {
    await tx.runLog.deleteMany({
      where: { type: jobType, endedAt: { lt: new Date(now - retention) } },
    });
    const { id } = await tx.runLog.create({
      data: { type: jobType, status: 'running', details: { articleId, heartbeat: now } },
      select: { id: true },
    });
    return { id, created: true };
  }

  private async generate(id: string, articleId: string, notes?: string, platforms?: string[]) {
    this.logger.log(`Starting generation ${id} for article ${articleId}`);
    let heartbeat: Promise<unknown> | undefined;
    const timer = setInterval(() => {
      if (heartbeat) return;
      heartbeat = this.prisma.runLog.updateMany({
        where: { id, status: 'running' },
        data: { details: { articleId, heartbeat: Date.now() } },
      }).catch(error => this.logger.error(`Could not update heartbeat for generation ${id}`, error))
        .finally(() => { heartbeat = undefined; });
    }, heartbeatInterval);

    let result: { status: 'complete'; postIds: string[] } | { status: 'failed'; message: string };
    try {
      const posts = await this.ai.generateForArticle(articleId, notes, platforms);
      result = { status: 'complete', postIds: posts.map(post => post.id) };
    } catch (error) {
      const message = error instanceof HttpException ? error.message : 'Draft generation failed. Check the API logs.';
      this.logger.error(`Generation ${id} failed`, error);
      result = { status: 'failed', message };
    }

    clearInterval(timer);
    try {
      const { status, ...details } = result;
      await this.prisma.runLog.updateMany({
        where: { id, status: 'running' },
        data: { status, endedAt: new Date(), details: { articleId, heartbeat: Date.now(), ...details } },
      });
      if (status === 'complete') this.logger.log(`Completed generation ${id}`);
    } catch (error) {
      this.logger.error(`Could not save result for generation ${id}`, error);
    } finally {
      this.active = undefined;
    }
  }
}

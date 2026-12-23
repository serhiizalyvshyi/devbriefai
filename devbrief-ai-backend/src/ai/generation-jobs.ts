import { ConflictException, HttpException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { AiService } from './ai.service';

type GenerationResult = Awaited<ReturnType<AiService['generateForArticle']>>;
type JobStatus =
  | { status: 'running' }
  | { status: 'complete'; posts: GenerationResult }
  | { status: 'failed'; message: string };

@Injectable()
export class GenerationJobs {
  private readonly logger = new Logger(GenerationJobs.name);
  private active?: { articleId: string; id: string };
  private readonly jobs = new Map<string, JobStatus>();

  constructor(private readonly ai: AiService) {}

  start(articleId: string, notes?: string, platforms?: string[]) {
    if (this.active?.articleId === articleId) return { id: this.active.id };
    if (this.active) throw new ConflictException('Another draft is generating. Wait until it finishes.');

    const id = randomUUID();
    this.active = { articleId, id };
    this.jobs.set(id, { status: 'running' });
    // Retain recent results for polling without keeping an unbounded set of drafts in memory.
    if (this.jobs.size > 16) this.jobs.delete(this.jobs.keys().next().value!);
    setImmediate(() => void this.generate(id, articleId, notes, platforms));
    return { id };
  }

  status(id: string) {
    const job = this.jobs.get(id);
    if (!job) throw new NotFoundException('Generation status expired or the server restarted. Check Drafts before trying again.');
    return job;
  }

  private async generate(id: string, articleId: string, notes?: string, platforms?: string[]) {
    this.logger.log(`Starting generation ${id} for article ${articleId}`);
    try {
      const posts = await this.ai.generateForArticle(articleId, notes, platforms);
      this.jobs.set(id, { status: 'complete', posts });
      this.logger.log(`Completed generation ${id}`);
    } catch (error) {
      const message = error instanceof HttpException ? error.message : 'Draft generation failed. Check the API logs.';
      this.jobs.set(id, { status: 'failed', message });
      this.logger.warn(`Generation ${id} failed (${error instanceof HttpException ? error.getStatus() : 'internal error'})`);
    } finally {
      this.active = undefined;
    }
  }
}

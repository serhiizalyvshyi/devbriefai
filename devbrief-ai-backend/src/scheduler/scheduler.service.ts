import { Injectable } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { NewsService } from '../news/news.service';
import { AiService } from '../ai/ai.service';
import { PublishersService } from '../publishers/publishers.service';

function envFlag(name: string) {
  return String(process.env[name] || '').toLowerCase() === 'true';
}

@Injectable()
export class SchedulerService {
  constructor(
    private news: NewsService,
    private ai: AiService,
    private publishers: PublishersService,
  ) {}

  @Cron(process.env.INGEST_CRON || '0 */3 * * *')
  async ingest() {
    // Manual-only by default: use Reload articles in the UI.
    if (!envFlag('AUTO_INGEST')) return;
    await this.news.ingest();
  }

  @Cron(process.env.GENERATE_CRON || '15 */3 * * *')
  async generate() {
    // Manual-only by default: use Generate posts / AI score in the UI.
    if (!envFlag('AUTO_GENERATE')) return;
    if (!process.env.OPENAI_API_KEY && !process.env.GEMINI_API_KEY && !process.env.DEEPSEEK_API_KEY) {
      return;
    }
    await this.ai.scoreNew();
    await this.ai.generateDrafts();
  }

  @Cron(process.env.PUBLISH_CRON || '*/10 * * * *')
  async publish() {
    // Manual-only by default: use Publish approved in the UI.
    if (!envFlag('AUTO_PUBLISH')) return;
    await this.publishers.publishApproved();
  }
}

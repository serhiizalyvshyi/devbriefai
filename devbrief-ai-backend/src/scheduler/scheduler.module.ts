import { Module } from '@nestjs/common';
import { SchedulerService } from './scheduler.service';
import { NewsModule } from '../news/news.module';
import { AiModule } from '../ai/ai.module';
import { PublishersModule } from '../publishers/publishers.module';
@Module({ imports: [NewsModule, AiModule, PublishersModule], providers: [SchedulerService] })
export class SchedulerModule {}

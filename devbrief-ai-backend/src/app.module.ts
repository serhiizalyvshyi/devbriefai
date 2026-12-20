import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { ConfigModule } from './config/config.module';
import { NewsModule } from './news/news.module';
import { SourcesModule } from './sources/sources.module';
import { AiModule } from './ai/ai.module';
import { PostsModule } from './posts/posts.module';
import { PublishersModule } from './publishers/publishers.module';
import { SchedulerModule } from './scheduler/scheduler.module';
import { HealthController } from './health/health.controller';
import { TikTokController } from './tiktok/tiktok.controller';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    ConfigModule,
    SourcesModule,
    NewsModule,
    AiModule,
    PostsModule,
    PublishersModule,
    SchedulerModule,
  ],
  controllers: [HealthController, TikTokController],
})
export class AppModule {}

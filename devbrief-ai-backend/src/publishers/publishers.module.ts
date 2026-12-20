import { Module } from '@nestjs/common';
import { TelegramPublisher } from './telegram/telegram.publisher';
import { ThreadsPublisher } from './threads/threads.publisher';
import { InstagramPublisher } from './instagram/instagram.publisher';
import { TikTokPublisher } from './tiktok/tiktok.publisher';
import { TikTokService } from '../tiktok/tiktok.service';
import { TikTokController } from '../tiktok/tiktok.controller';
import { PublishersService } from './publishers.service';
import { PublishersController } from './publishers.controller';

@Module({
  providers: [
    TelegramPublisher,
    ThreadsPublisher,
    InstagramPublisher,
    TikTokPublisher,
    TikTokService,
    PublishersService,
  ],
  controllers: [PublishersController, TikTokController],
  exports: [PublishersService],
})
export class PublishersModule {}

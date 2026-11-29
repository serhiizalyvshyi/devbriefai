import { Module } from '@nestjs/common';
import { TelegramPublisher } from './telegram/telegram.publisher';
import { ThreadsPublisher } from './threads/threads.publisher';
import { InstagramPublisher } from './instagram/instagram.publisher';
import { TikTokPublisher } from './tiktok/tiktok.publisher';
import { PublishersService } from './publishers.service';
import { PublishersController } from './publishers.controller';

@Module({
  providers: [
    TelegramPublisher,
    ThreadsPublisher,
    InstagramPublisher,
    TikTokPublisher,
    PublishersService,
  ],
  controllers: [PublishersController],
  exports: [PublishersService],
})
export class PublishersModule {}

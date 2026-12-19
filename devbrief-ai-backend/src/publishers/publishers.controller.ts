import { Controller, Get, Headers, Param, Post, Query, Res } from '@nestjs/common';
import type { ServerResponse } from 'node:http';
import { streamInstagramAudio, searchInstagramAudio } from './instagram/instagram-audio';
import { PublishersService } from './publishers.service';
@Controller('publish')
export class PublishersController {
  constructor(private publishers: PublishersService) {}
  @Post('approved') publish() { return this.publishers.publishApproved(); }
  @Get('instagram/audio')
  searchAudio(@Query('type') type?: string, @Query('q') query?: string) {
    return searchInstagramAudio(type, query);
  }
  @Get('instagram/audio/:id/preview')
  previewAudio(@Param('id') id: string, @Headers('range') range: string | undefined, @Res() res: ServerResponse) {
    return streamInstagramAudio(id, range, res);
  }
}

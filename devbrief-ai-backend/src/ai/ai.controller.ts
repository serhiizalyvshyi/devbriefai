import { Body, Controller, Get, Header, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { AiService } from './ai.service';
import { GenerationJobs } from './generation-jobs';
import type { ImageProvider, TextProvider } from './providers/settings';

@Controller('ai')
export class AiController {
  constructor(private ai: AiService, private jobs: GenerationJobs) {}

  @Get('providers')
  providers() {
    return this.ai.getProviders();
  }

  @Patch('providers')
  setProviders(
    @Body() body: { textProvider?: TextProvider; imageProvider?: ImageProvider },
  ) {
    return this.ai.setProviders(body || {});
  }

  @Post('score')
  score() {
    return this.ai.scoreNew();
  }

  @Post('score/:articleId')
  scoreOne(@Param('articleId') articleId: string) {
    return this.ai.scoreOne(articleId);
  }

  @Post('generate')
  generate() {
    return this.ai.generateDrafts();
  }

  @Post('generate/:articleId')
  generateOne(
    @Param('articleId') articleId: string,
    @Body() body: { notes?: string; platforms?: string[] },
  ) {
    return this.ai.generateForArticle(articleId, body?.notes, body?.platforms);
  }

  @Post('posts/:postId/image')
  generateImage(@Param('postId') postId: string, @Body() body: { prompt?: string }) {
    return this.ai.generatePostImage(postId, body?.prompt);
  }

  @Post('generation/:articleId')
  @HttpCode(202)
  startGeneration(@Param('articleId') articleId: string, @Body() body: { notes?: string; platforms?: string[] }) {
    return this.jobs.start(articleId, body?.notes, body?.platforms);
  }

  @Get('generation/:id')
  @Header('Cache-Control', 'no-store')
  generationStatus(@Param('id') id: string) {
    return this.jobs.status(id);
  }
}

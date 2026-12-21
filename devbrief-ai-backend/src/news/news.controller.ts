import { Body, Controller, Delete, Get, Param, Post, Query } from '@nestjs/common';
import { NewsService } from './news.service';

@Controller('news')
export class NewsController {
  constructor(private news: NewsService) {}

  @Post('delete')
  removeMany(@Body() body?: { ids?: string[] }) {
    return this.news.removeMany(body?.ids ?? []);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.news.remove(id);
  }

  @Post('ingest')
  ingest(@Body() body?: { sourceIds?: string[] }) {
    return this.news.ingest(body?.sourceIds ?? []);
  }

  @Post('reload')
  reload(
    @Query('limit') limit?: string,
    @Body() body?: { excludeIds?: string[]; sourceIds?: string[]; visual?: boolean; longOnly?: boolean },
  ) {
    return this.news.reloadQueue(
      Number(limit || 5),
      body?.excludeIds ?? [],
      body?.sourceIds ?? [],
      body?.visual === true,
      body?.longOnly === true,
    );
  }

  @Get()
  list(@Query('limit') limit?: string, @Query('ids') ids?: string, @Query('visual') visual?: string) {
    if (ids?.trim()) {
      return this.news.listByIds(ids.split(',').map((id) => id.trim()).filter(Boolean), visual === 'true');
    }
    return this.news.list(Number(limit || 50));
  }
}

import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { CreateSourceDto } from './dto/create-source.dto';
import { UpdateSourceDto } from './dto/update-source.dto';
import { SourcesService } from './sources.service';

@Controller('sources')
export class SourcesController {
  constructor(private sources: SourcesService) {}

  @Get()
  list() {
    return this.sources.list();
  }

  @Post()
  create(@Body() body: CreateSourceDto) {
    return this.sources.create(body);
  }

  @Post('delete')
  removeMany(@Body() body?: { ids?: string[] }) {
    return this.sources.removeMany(body?.ids ?? []);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() body: UpdateSourceDto) {
    return this.sources.update(id, body);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.sources.remove(id);
  }
}

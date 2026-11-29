import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { PostsService } from './posts.service';
@Controller('posts')
export class PostsController {
  constructor(private posts: PostsService) {}
  @Get() list() { return this.posts.list(); }
  @Post('delete') removeMany(@Body() body?: { ids?: string[] }) { return this.posts.removeMany(body?.ids ?? []); }
  @Delete(':id') remove(@Param('id') id: string) { return this.posts.remove(id); }
  @Post(':id/approve') approve(@Param('id') id: string) { return this.posts.approve(id); }
  @Post(':id/reject') reject(@Param('id') id: string) { return this.posts.reject(id); }
  @Patch(':id') update(@Param('id') id: string, @Body() body: { content?: string; imagePrompt?: string; imageHeadline?: string }) { return this.posts.update(id, body); }
}

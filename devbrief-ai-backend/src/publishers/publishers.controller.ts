import { Controller, Post } from '@nestjs/common';
import { PublishersService } from './publishers.service';
@Controller('publish')
export class PublishersController {
  constructor(private publishers: PublishersService) {}
  @Post('approved') publish() { return this.publishers.publishApproved(); }
}

import { Module } from '@nestjs/common';
import { AiService } from './ai.service';
import { AiController } from './ai.controller';
import { GenerationJobs } from './generation-jobs';
@Module({ providers: [AiService, GenerationJobs], controllers: [AiController], exports: [AiService] })
export class AiModule {}

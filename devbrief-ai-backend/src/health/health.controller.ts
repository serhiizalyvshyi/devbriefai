import { Controller, Get } from '@nestjs/common';

const startedAt = new Date().toISOString();

@Controller('health')
export class HealthController {
  @Get() getHealth() {
    return { ok: true, service: 'devbrief-ai-api', startedAt, time: new Date().toISOString() };
  }
}

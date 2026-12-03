import { Controller, Get, Header, ServiceUnavailableException } from '@nestjs/common';
import { Database } from './database/database';

@Controller('health')
export class HealthController {
  constructor(private db: Database) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  async check() {
    const ok = await this.db.ping();
    if (!ok) throw new ServiceUnavailableException({ ok: false, db: 'down' });
    return { ok: true, db: 'up', timestamp: Date.now() };
  }
}

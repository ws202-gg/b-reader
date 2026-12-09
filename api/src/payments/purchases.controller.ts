import { Controller, Get, Headers, Param, Post } from '@nestjs/common';
import { Sessions } from '../auth/sessions';
import { PurchasesService } from './purchases.service';

@Controller()
export class PurchasesController {
  constructor(
    private purchases: PurchasesService,
    private sessions: Sessions,
  ) {}
  @Post('books/:id/purchase') async start(@Headers('authorization') h: string, @Param('id') id: string) {
    return this.purchases.start(id, (await this.sessions.user(h))._id);
  }
  @Get('purchases/:id') async status(@Headers('authorization') h: string, @Param('id') id: string) {
    return this.purchases.status(id, (await this.sessions.user(h))._id);
  }
  @Get('purchases/:id/receipt') async receipt(@Headers('authorization') h: string, @Param('id') id: string) {
    return this.purchases.receipt(id, await this.sessions.user(h));
  }
}

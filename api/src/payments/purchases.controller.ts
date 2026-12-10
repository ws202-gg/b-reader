import { Body, Controller, Get, Headers, HttpCode, Param, Post, Query } from '@nestjs/common';
import { Sessions } from '../auth/sessions';
import { redact } from './qpay.provider';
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
  /**
   * QPay calls QPAY_CALLBACK_URL (?purchase=<id> is added by us). QPay's method and
   * payload are undocumented, so GET and POST both work and only the purchase id
   * is used; the payment itself is re-checked with QPay. Always answers 200.
   */
  @Get('payments/qpay/callback') async qpayCallbackGet(@Query('purchase') purchase: unknown) {
    await this.purchases.callback(purchase);
    return { ok: true };
  }
  @Post('payments/qpay/callback') @HttpCode(200) async qpayCallbackPost(
    @Query('purchase') purchase: unknown,
    @Body() body: unknown,
  ) {
    if (process.env.QPAY_DEBUG === 'true') console.log('[qpay] callback body', JSON.stringify(redact(body ?? null)).slice(0, 2000));
    await this.purchases.callback(purchase);
    return { ok: true };
  }
  @Get('purchases/:id/receipt') async receipt(@Headers('authorization') h: string, @Param('id') id: string) {
    return this.purchases.receipt(id, await this.sessions.user(h));
  }
  /** Body: { lang?: 'mn' | 'en' }. 503 when email is not configured, 429 within a minute of the last send. */
  @Post('purchases/:id/receipt/email') @HttpCode(200) async emailReceipt(
    @Headers('authorization') h: string,
    @Param('id') id: string,
    @Body('lang') lang: unknown,
  ) {
    return this.purchases.emailReceipt(id, await this.sessions.user(h), lang);
  }
}

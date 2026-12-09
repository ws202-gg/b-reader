import { AdminController, AdminGuard } from './admin/controller';
import { Global, Module } from '@nestjs/common';
import { Database } from './database/database';
import { HealthController } from './health';
import { Sessions, SessionsController } from './auth/sessions';
import { AccountsController } from './auth/accounts';
import { BooksService } from './books/books.service';
import { BooksController } from './books/books.controller';
import { PAYMENT_PROVIDER } from './payments/provider';
import { selectPaymentProvider } from './payments/select';
import { PurchasesService } from './payments/purchases.service';
import { PurchasesController } from './payments/purchases.controller';
import { EMAIL_PROVIDER } from './email/provider';
import { selectEmailProvider } from './email/select';
@Global()
@Module({ providers: [Database], exports: [Database] })
class DatabaseModule {}
@Module({
  providers: [Sessions],
  controllers: [SessionsController, AccountsController],
  exports: [Sessions],
})
class SessionsModule {}
@Module({
  imports: [SessionsModule],
  providers: [BooksService],
  controllers: [BooksController],
  exports: [BooksService],
})
class BooksModule {}
@Module({
  imports: [SessionsModule, BooksModule],
  providers: [
    { provide: PAYMENT_PROVIDER, useFactory: () => selectPaymentProvider() },
    { provide: EMAIL_PROVIDER, useFactory: () => selectEmailProvider() },
    PurchasesService,
  ],
  controllers: [PurchasesController],
})
class PurchasesModule {}
@Module({ imports: [DatabaseModule, SessionsModule, BooksModule, PurchasesModule], controllers: [AdminController, HealthController], providers: [AdminGuard] })
export class ReaderModule {}

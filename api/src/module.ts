import { AdminController, AdminGuard } from './admin/controller';
import { Global, Module } from '@nestjs/common';
import { Database } from './database/database';
import { HealthController } from './health';
import { Sessions, SessionsController } from './auth/sessions';
import { AccountsController } from './auth/accounts';
import { BooksService } from './books/books.service';
import { BooksController } from './books/books.controller';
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
@Module({ imports: [DatabaseModule, SessionsModule, BooksModule], controllers: [AdminController, HealthController], providers: [AdminGuard] })
export class ReaderModule {}

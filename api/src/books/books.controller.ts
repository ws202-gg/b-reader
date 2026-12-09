import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Headers,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { randomBytes } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { BooksService } from './books.service';
import { Sessions, digest } from '../auth/sessions';
import { Database } from '../database/database';

@Controller()
export class BooksController {
  constructor(
    private books: BooksService,
    private sessions: Sessions,
    private db: Database,
  ) {}
  @Get('me/library') async library(
    @Headers('authorization') h: string,
    @Query('offset') offset?: string,
    @Query('limit') limit?: string,
  ) {
    return this.books.library(
      (await this.sessions.user(h))._id,
      offset !== undefined ? Number(offset) : undefined,
      limit !== undefined ? Number(limit) : undefined,
    );
  }
  @Get('books') async search(
    @Headers('authorization') h: string,
    @Query('q') q = '',
    @Query('offset') offset = '0',
    @Query('limit') limit = '40',
    @Query('genre') genre?: string,
    @Query('language') language?: string,
    @Query('source') source?: string,
    @Query('minRating') minRating?: string,
    @Query('sort') sort?: string,
  ) {
    return this.books.search((await this.sessions.user(h))._id, {
      q,
      offset: Number(offset),
      limit: Number(limit),
      genre: genre as never,
      language: language as never,
      source: source as never,
      minRating: minRating !== undefined ? Number(minRating) : undefined,
      sort: sort as never,
    });
  }
  @Get('catalog/latest') async latest(@Headers('authorization') header: string) {
    return this.books.latest((await this.sessions.user(header))._id);
  }
  @Get('books/:id') async get(
    @Headers('authorization') h: string,
    @Param('id') id: string,
  ) {
    return this.books.detail(id, (await this.sessions.user(h))._id);
  }
  @Get('books/:id/reviews') async reviews(@Headers('authorization') h: string, @Param('id') id: string) {
    return this.books.reviews(id, (await this.sessions.user(h))._id);
  }
  @Put('books/:id/reviews') async rate(@Headers('authorization') h: string, @Param('id') id: string,
    @Body('stars') stars: unknown, @Body('text') text: unknown) {
    return this.books.rate(id, (await this.sessions.user(h))._id, stars, text);
  }
  @Post('books') async create(
    @Headers('authorization') h: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.books.create((await this.sessions.user(h))._id, body);
  }
  @Post('books/import')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 20 * 1024 * 1024, files: 1, fields: 5 },
    }),
  )
  async upload(
    @Headers('authorization') h: string,
    @Body() body: Record<string, unknown>,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    const user = await this.sessions.user(h);
    if (!file) throw new BadRequestException('File required');
    return this.books.create(user._id, body, file);
  }
  @Patch('books/:id/draft') async edit(
    @Headers('authorization') h: string,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.books.edit(id, (await this.sessions.user(h))._id, body);
  }
  @Post('books/:id/publish') async publish(
    @Headers('authorization') h: string,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.books.publish(id, (await this.sessions.user(h))._id, body);
  }
  @Post('books/:id/unpublish') async unpublish(
    @Headers('authorization') h: string,
    @Param('id') id: string,
  ) {
    return this.books.unpublish(id, (await this.sessions.user(h))._id);
  }
  @Delete('books/:id') async removeBook(
    @Headers('authorization') h: string,
    @Param('id') id: string,
  ) {
    return this.books.removeBook(id, (await this.sessions.user(h))._id);
  }
  @Put('me/library/:id') async save(
    @Headers('authorization') h: string,
    @Param('id') id: string,
  ) {
    return this.books.addEntry(id, (await this.sessions.user(h))._id);
  }
  @Delete('me/library/:id') async removeSaved(
    @Headers('authorization') h: string,
    @Param('id') id: string,
  ) {
    return this.books.removeEntry(id, (await this.sessions.user(h))._id);
  }
  @Put('me/library/:id/favorite') async favorite(
    @Headers('authorization') header: string,
    @Param('id') id: string,
    @Body('favorite') value: unknown,
  ) {
    if (typeof value !== 'boolean') throw new BadRequestException();
    return this.books.setFavorite(
      id,
      (await this.sessions.user(header))._id,
      value,
    );
  }
  @Put('me/library/:id/bookmark') async bookmark(
    @Headers('authorization') header: string,
    @Param('id') id: string,
    @Body('position') position: unknown,
  ) {
    return this.books.setBookmark(id, (await this.sessions.user(header))._id, position);
  }
  @Post('me/library/:id/bookmarks') async addBookmark(
    @Headers('authorization') header: string,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.books.addBookmark(id, (await this.sessions.user(header))._id, body);
  }
  @Delete('me/library/:id/bookmarks/:bookmarkId') async removeBookmark(
    @Headers('authorization') header: string,
    @Param('id') id: string,
    @Param('bookmarkId') bookmarkId: string,
  ) {
    return this.books.removeBookmark(id, (await this.sessions.user(header))._id, bookmarkId);
  }
  @Put('me/library/:id/progress') async progress(
    @Headers('authorization') h: string,
    @Param('id') id: string,
    @Body('progress') n: number,
  ) {
    if (n === undefined) throw new BadRequestException();
    return this.books.addEntry(id, (await this.sessions.user(h))._id, n);
  }
  @Post('books/:id/file-ticket') async ticket(
    @Headers('authorization') h: string,
    @Param('id') id: string,
  ) {
    const user = (await this.sessions.user(h))._id;
    const book = await this.books.visible(id, user);
    if (!book.fileKey && !book.fileId) throw new NotFoundException();
    if (await this.books.locked(book, user)) throw new ForbiddenException('Purchase required');
    const ticket = randomBytes(32).toString('hex');
    await this.db.tickets.insertOne({
      _id: digest(ticket),
      book: id,
      user,
      expires: new Date(Date.now() + 300000),
    });
    return { path: '/files/' + ticket };
  }
  @Get('files/:ticket') async file(
    @Param('ticket') ticket: string,
    @Res() response: Response,
  ) {
    const access = await this.db.tickets.findOne({
      _id: digest(ticket),
      expires: { $gt: new Date() },
    });
    if (!access) throw new NotFoundException();
    const reviewer = access.review ? await this.db.users.findOne({ _id: access.user, 'account.role': 'admin' }) : null;
    if (access.review && !reviewer) throw new NotFoundException();
    const book = access.review
      ? await this.db.books.findOne({ _id: access.book, $or: [{ approvalStatus: { $in: ['pending', 'approved', 'rejected'] } }, { published: true }] })
      : await this.books.visible(access.book, access.user);
    if (!book) throw new NotFoundException();
    if (!book.fileKey && !book.fileId) throw new NotFoundException();
    if (!access.review && (await this.books.locked(book, access.user))) throw new ForbiddenException('Purchase required');
    const webOrigins = (
      process.env.WEB_ORIGINS || 'http://localhost:8081,http://127.0.0.1:8081'
    ).split(',').map((origin) => origin.trim()).filter(Boolean).join(' ');
    response.set({
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy':
        book.source === 'pdf'
          ? `default-src 'none'; object-src 'self'; frame-ancestors 'self' ${webOrigins}`
          : 'sandbox',
      'Content-Disposition':
        (book.source === 'pdf' ? 'inline' : 'attachment') +
        '; filename="book.' +
        book.source +
        '"',
    });
    response.type(
      book.source === 'pdf' ? 'application/pdf' : 'application/epub+zip',
    );
    const id = await this.books.fileId(book);
    const file = await this.db.files.find({ _id: id }).next();
    if (!file) throw new NotFoundException();
    response.set('Accept-Ranges', 'bytes');
    const ranges = response.req.range(file.length);
    if (ranges === -1) {
      response.status(416).set('Content-Range', 'bytes */' + file.length).end();
      return;
    }
    const range = Array.isArray(ranges) && ranges.type === 'bytes' && ranges.length === 1 ? ranges[0] : null;
    if (range) response.status(206).set('Content-Range', 'bytes ' + range.start + '-' + range.end + '/' + file.length);
    response.set('Content-Length', String(range ? range.end - range.start + 1 : file.length));
    await pipeline(this.db.files.openDownloadStream(id, range ? { start: range.start, end: range.end + 1 } : {}), response);
  }
}

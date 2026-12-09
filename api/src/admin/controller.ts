import {
  BadRequestException, Body, CanActivate, ConflictException, Controller, ExecutionContext, Get, Header,
  Headers, Injectable, NotFoundException, Param, Post, Put, Query, UseGuards,
} from '@nestjs/common';
import type { Filter } from 'mongodb';
import type { Request } from 'express';
import { randomBytes } from 'node:crypto';
import { Sessions, digest } from '../auth/sessions';
import { realm } from '../auth/verification';
import { Database, type BookRow, type PurchaseRow } from '../database/database';
import { BooksService, publicBook, approvalState } from '../books/books.service';

@Injectable()
export class AdminGuard implements CanActivate {
  constructor(private sessions: Sessions) {}
  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<Request>();
    return (await this.sessions.user(request.headers.authorization)).account?.role === 'admin';
  }
}
const limit = 20;
const pending: Filter<BookRow> = { $or: [{ approvalStatus: 'pending' }, { approvalStatus: { $exists: false }, published: true }] };
const listed: Filter<BookRow> = { $or: [{ approvalStatus: { $in: ['pending', 'approved', 'rejected'] } }, { published: true }, { hiddenByAdmin: true }] };
function listQuery(offset: unknown, query: unknown) {
  if (typeof offset !== 'string' || !/^\d{1,7}$/.test(offset) || typeof query !== 'string' || query.length > 150) throw new BadRequestException();
  const escaped = query.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return { offset: Number(offset), pattern: escaped ? new RegExp(escaped, 'i') : undefined };
}
const reviewKey = (b: BookRow) => b.publicationRequest?.id ?? 'legacy:' + b.version;
@Controller('management')
@UseGuards(AdminGuard)
export class AdminController {
  constructor(private db: Database, private sessions: Sessions, private booksService: BooksService) {}
  @Get('overview') @Header('Cache-Control', 'no-store')
  async overview() {
    const [accounts, published, hidden, awaiting, rejected, refundPending] = await Promise.all([
      this.db.users.countDocuments({ 'account.realm': realm() }), this.db.books.countDocuments(publicBook),
      this.db.books.countDocuments({ hiddenByAdmin: true }), this.db.books.countDocuments(pending),
      this.db.books.countDocuments({ approvalStatus: 'rejected' }), this.db.purchases.countDocuments({ status: 'refund_pending' }),
    ]);
    return { accounts, published, hidden, pending: awaiting, rejected, refundPending };
  }
  @Get('books') @Header('Cache-Control', 'no-store')
  async books(@Query('offset') start = '0', @Query('q') q = '', @Query('status') status = 'all') {
    const { offset, pattern } = listQuery(start, q);
    if (!['all','pending','approved','rejected','hidden'].includes(status)) throw new BadRequestException();
    const state: Filter<BookRow> = status === 'pending' ? pending : status === 'hidden' ? { hiddenByAdmin: true }
      : status === 'all' ? listed : { approvalStatus: status as 'approved' | 'rejected' };
    const filter = pattern ? { $and: [state, { $or: ['title.mn','title.en','author.mn','author.en'].map(key => ({ [key]: pattern })) }] } : state;
    const rows = await this.db.books.find(filter, { projection: { draft: 0, fileId: 0, fileKey: 0, moderationHistory: 0 } })
      .sort({ 'publicationRequest.submittedAt': 1, _id: 1 }).skip(offset).limit(limit + 1).toArray();
    return { items: rows.slice(0, limit).map(b => ({ ...b, approvalStatus: approvalState(b), requestId: reviewKey(b) })), more: rows.length > limit };
  }
  @Get('books/:id') @Header('Cache-Control', 'no-store')
  async detail(@Param('id') id: string) {
    // Private drafts are excluded. Only submitted/previously public content is reviewable.
    const b = await this.db.books.findOne({ _id: id, ...listed });
    if (!b) throw new NotFoundException();
    const owner = await this.db.users.findOne({ _id: b.owner }, { projection: { 'account.email': 1 } });
    const chapter = b.draft ?? await this.db.chapters.findOne({ _id: id });
    return { id, title: b.title, author: b.author, source: b.source, version: b.version,
      approvalStatus: approvalState(b), hiddenByAdmin: !!b.hiddenByAdmin, requestId: reviewKey(b),
      ownerEmail: owner?.account?.email ?? null, rights: b.publicationRequest ?? null,
      history: b.moderationHistory ?? [], text: chapter?.text ?? null, hasFile: !!(b.fileId || b.fileKey) };
  }
  @Post('books/:id/file-ticket')
  async fileTicket(@Param('id') id: string, @Headers('authorization') h: string) {
    const book = await this.db.books.findOne({ _id: id, ...listed });
    if (!book || !(book.fileId || book.fileKey)) throw new NotFoundException();
    const user = await this.sessions.user(h), ticket = randomBytes(32).toString('hex');
    await this.db.tickets.insertOne({ _id: digest(ticket), book: id, user: user._id, review: true, expires: new Date(Date.now() + 300000) });
    return { path: '/files/' + ticket };
  }
  @Put('books/:id/decision')
  async decide(@Param('id') id: string, @Headers('authorization') h: string, @Body() body: Record<string, unknown>) {
    if (!['approve','reject'].includes(String(body.decision)) || typeof body.requestId !== 'string' ||
      typeof body.note !== 'string' || body.note.trim().length < 10 || body.note.length > 2000 ||
      (body.decision === 'approve' && body.rightsVerified !== true)) throw new BadRequestException();
    const admin = await this.sessions.user(h);
    const b = await this.db.books.findOne({ _id: id, ...pending });
    if (!b || reviewKey(b) !== body.requestId) throw new ConflictException('Review request changed');
    const approve = body.decision === 'approve', at = Date.now(), note = body.note.trim();
    const result = await this.db.books.updateOne({ _id: id, version: b.version, ...pending }, {
      $set: { approvalStatus: approve ? 'approved' : 'rejected', published: approve,
        ...(approve ? { publishedAt: at } : { rejectionReason: note }) },
      ...(approve ? { $unset: { rejectionReason: '' as const } } : {}),
      $inc: { version: 1 },
      $push: { moderationHistory: { action: approve ? 'approved' : 'rejected', actor: admin._id, at, note, requestId: body.requestId } },
    });
    if (!result.matchedCount) throw new ConflictException('Review request changed');
    return { ok: true };
  }
  @Get('accounts') @Header('Cache-Control', 'no-store')
  async accounts(@Query('offset') start = '0', @Query('q') q = '') {
    const { offset, pattern } = listQuery(start, q);
    const rows = await this.db.users.find({ 'account.realm': realm(), ...(pattern ? { 'account.email': pattern } : {}) },
      { projection: { _id: 0, 'account.email': 1, 'account.role': 1, 'account.createdAt': 1 } })
      .sort({ 'account.createdAt': -1, _id: 1 }).skip(offset).limit(limit + 1).toArray();
    return { items: rows.slice(0, limit).map(row => row.account), more: rows.length > limit };
  }
  /** Duplicate payments waiting for a refund (default), or already refunded ones. Search by receipt or payment id. */
  @Get('refunds') @Header('Cache-Control', 'no-store')
  async refunds(@Query('offset') start = '0', @Query('q') q = '', @Query('status') status = 'refund_pending') {
    const { offset, pattern } = listQuery(start, q);
    if (!['refund_pending', 'refunded'].includes(status)) throw new BadRequestException();
    const filter: Filter<PurchaseRow> = { status: status as PurchaseRow['status'],
      ...(pattern ? { $or: [{ receiptNo: pattern }, { providerTxn: pattern }] } : {}) };
    const rows = await this.db.purchases.find(filter, { projection: { qrText: 0, banks: 0 } })
      .sort({ paidAt: 1, _id: 1 }).skip(offset).limit(limit + 1).toArray();
    const page = rows.slice(0, limit);
    const [users, books] = await Promise.all([
      this.db.users.find({ _id: { $in: page.map(r => r.user) } }, { projection: { 'account.email': 1 } }).toArray(),
      this.db.books.find({ _id: { $in: page.map(r => r.book) } }, { projection: { title: 1 } }).toArray(),
    ]);
    const email = new Map(users.map(u => [u._id, u.account?.email ?? null])), title = new Map(books.map(b => [b._id, b.title]));
    return { items: page.map(r => ({ id: r._id, receiptNo: r.receiptNo, amount: r.amount, provider: r.provider,
      providerTxn: r.providerTxn ?? null, bank: r.bank ?? null, paidAt: r.paidAt?.getTime() ?? null,
      refundedAt: r.refundedAt?.getTime() ?? null, refundError: r.refundError ?? null, refundedBy: r.refundedBy ?? null,
      email: email.get(r.user) ?? null, title: title.get(r.book) ?? null })), more: rows.length > limit };
  }
  /** The admin returned the money outside the app (QPay portal, bank transfer). Only refund_pending rows can move. */
  @Put('refunds/:id')
  async markRefunded(@Param('id') id: string, @Headers('authorization') h: string, @Body('refunded') refunded: unknown) {
    if (refunded !== true) throw new BadRequestException();
    const admin = await this.sessions.user(h);
    const result = await this.db.purchases.updateOne({ _id: id, status: 'refund_pending' }, {
      $set: { status: 'refunded', refundedAt: new Date(), refundedBy: admin._id }, $unset: { refundError: '' },
    });
    if (!result.matchedCount) throw new ConflictException('Not waiting for a refund');
    return { ok: true };
  }
  @Put('books/:id/visibility')
  async moderate(@Param('id') id: string, @Headers('authorization') h: string, @Body('hidden') hidden: unknown) {
    if (typeof hidden !== 'boolean') throw new BadRequestException();
    const admin = await this.sessions.user(h);
    const result = await this.db.books.updateOne({ _id: id, approvalStatus: 'approved' }, {
      $set: { hiddenByAdmin: hidden },
      $push: { moderationHistory: { action: hidden ? 'hidden' : 'restored', actor: admin._id, at: Date.now(), note: '' } },
    });
    if (!result.matchedCount) throw new NotFoundException();
    return { ok: true };
  }
}

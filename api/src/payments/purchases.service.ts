import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { randomInt, randomUUID } from 'node:crypto';
import { MongoServerError } from 'mongodb';
import type { Purchase, Receipt } from '../../../shared/reader';
import { BooksService } from '../books/books.service';
import { Database, PurchaseRow } from '../database/database';
import { priceOf } from './price';
import { PAYMENT_PROVIDER, type PaymentProvider } from './provider';

/** How long a QR invoice stays payable. Matches the 05:00 countdown in the app. */
export const INVOICE_TTL_MS = 5 * 60_000;

const duplicateKey = (error: unknown) => error instanceof MongoServerError && error.code === 11000;

/** NU-YYYYMMDD-XXXX using the Ulaanbaatar (UTC+8) calendar date. */
function receiptNumber(now = Date.now()) {
  const day = new Date(now + 8 * 3600_000).toISOString().slice(0, 10).replaceAll('-', '');
  return `NU-${day}-${String(randomInt(10_000)).padStart(4, '0')}`;
}

function view(row: PurchaseRow): Purchase {
  return {
    id: row._id,
    book: row.book,
    amount: row.amount,
    status: row.status,
    provider: row.provider,
    qrText: row.qrText,
    receiptNo: row.receiptNo,
    ...(row.bank ? { bank: row.bank } : {}),
    ...(row.banks?.length && row.status === 'pending' ? { banks: row.banks } : {}),
    createdAt: row.createdAt.getTime(),
    expiresAt: row.expiresAt.getTime(),
    ...(row.paidAt ? { paidAt: row.paidAt.getTime() } : {}),
  };
}

@Injectable()
export class PurchasesService {
  constructor(
    private db: Database,
    private books: BooksService,
    @Inject(PAYMENT_PROVIDER) private provider: PaymentProvider,
  ) {}

  /** Creates a QR invoice, or returns the still-open one for this book. */
  async start(bookId: string, user: string): Promise<Purchase> {
    const book = await this.books.visible(bookId, user);
    if (book.owner === user) throw new ConflictException('You own this book');
    const amount = priceOf(book);
    if (amount === undefined) throw new BadRequestException('This book is free');
    if (await this.db.purchases.findOne({ user, book: bookId, status: 'paid' }))
      throw new ConflictException('Already purchased');

    const open = await this.db.purchases.findOne(
      { user, book: bookId, status: 'pending', expiresAt: { $gt: new Date() }, amount },
      { sort: { createdAt: -1 } },
    );
    if (open) return view(open);

    const id = randomUUID();
    const invoice = await this.provider.createInvoice({
      purchaseId: id,
      amount,
      description: `Nom Unsh: ${book.title.mn}`.slice(0, 120),
    });
    const createdAt = new Date();
    const row: PurchaseRow = {
      _id: id,
      user,
      book: bookId,
      amount,
      status: 'pending',
      provider: this.provider.name,
      providerRef: invoice.ref,
      qrText: invoice.qrText,
      ...(invoice.banks?.length ? { banks: invoice.banks } : {}),
      receiptNo: receiptNumber(createdAt.getTime()),
      createdAt,
      expiresAt: new Date(createdAt.getTime() + INVOICE_TTL_MS),
    };
    // Four random digits per day can collide; draw a new number and retry.
    for (let attempt = 0; ; attempt++) {
      try {
        await this.db.purchases.insertOne(row);
        return view(row);
      } catch (error) {
        if (!duplicateKey(error) || attempt >= 5) throw error;
        row.receiptNo = receiptNumber(createdAt.getTime());
      }
    }
  }

  /** Current state; while pending this asks the provider and settles paid/expired. */
  async status(id: string, user: string): Promise<Purchase> {
    const row = await this.db.purchases.findOne({ _id: id, user });
    if (!row) throw new NotFoundException();
    if (row.status !== 'pending') return view(row);
    return view(await this.settle(row));
  }

  /**
   * Asks the provider about one invoice and records the outcome. Safe to run
   * concurrently and repeatedly (polling + callbacks): the pending/expired -> paid
   * update matches on the old status, so only one caller wins, and the shelf
   * upsert only ever inserts.
   */
  private async settle(row: PurchaseRow): Promise<PurchaseRow> {
    const result = await this.provider.checkStatus({ ref: row.providerRef, createdAt: row.createdAt, amount: row.amount });
    if (result.status === 'paid') {
      try {
        await this.db.purchases.updateOne(
          // An invoice can still be paid after our countdown ran out; honour it.
          { _id: row._id, status: { $in: ['pending', 'expired'] } },
          { $set: { status: 'paid', paidAt: new Date(), providerTxn: result.txn, ...(result.bank ? { bank: result.bank } : {}) } },
        );
      } catch (error) {
        // Another invoice for the same book was already paid.
        if (duplicateKey(error)) throw new ConflictException('Already purchased');
        throw error;
      }
      // Put the bought book on the reader's shelf without touching existing progress.
      await this.db.entries.updateOne(
        { user: row.user, book: row.book },
        { $setOnInsert: { progress: 0, openedAt: 0 } },
        { upsert: true },
      );
    } else if (row.status === 'pending' && row.expiresAt.getTime() <= Date.now()) {
      await this.db.purchases.updateOne({ _id: row._id, status: 'pending' }, { $set: { status: 'expired' } });
    }
    return (await this.db.purchases.findOne({ _id: row._id }))!;
  }

  private lastCallback = new Map<string, number>();
  /**
   * Provider callback. The request itself is never trusted: it only names a
   * purchase, which is then re-checked with the provider. Repeats are cheap and
   * harmless; bursts for the same purchase are collapsed to one check per 2s.
   */
  async callback(purchaseId: unknown): Promise<void> {
    if (typeof purchaseId !== 'string' || purchaseId.length > 64) return;
    const now = Date.now();
    if (now - (this.lastCallback.get(purchaseId) ?? 0) < 2000) return;
    this.lastCallback.set(purchaseId, now);
    if (this.lastCallback.size > 10_000) this.lastCallback.clear();
    const row = await this.db.purchases.findOne({
      _id: purchaseId,
      provider: this.provider.name,
      status: { $in: ['pending', 'expired'] },
    });
    if (!row) return;
    try {
      await this.settle(row);
    } catch (error) {
      // A failed check is retried by the next callback or by the app's polling.
      if (!(error instanceof ConflictException)) console.error('[payments] callback check failed', (error as Error).message);
    }
  }

  async receipt(id: string, user: { _id: string; account?: { email: string } }): Promise<Receipt> {
    const row = await this.db.purchases.findOne({ _id: id, user: user._id, status: 'paid' });
    if (!row || !row.paidAt) throw new NotFoundException();
    // The receipt stays valid even if the book is later hidden, so no visibility filter here.
    const book = await this.db.books.findOne({ _id: row.book }, { projection: { title: 1, author: 1, source: 1 } });
    if (!book) throw new NotFoundException();
    const net = Math.round(row.amount / 1.1);
    return {
      receiptNo: row.receiptNo,
      paidAt: row.paidAt.getTime(),
      buyer: user.account?.email.split('@')[0] ?? null,
      provider: row.provider,
      ...(row.bank ? { bank: row.bank } : {}),
      ...(row.providerTxn ? { providerTxn: row.providerTxn } : {}),
      book: { id: book._id, title: book.title, author: book.author, source: book.source },
      quantity: 1,
      amount: row.amount,
      ...(process.env.SHOW_VAT === 'true' ? { vat: { net, tax: row.amount - net, rate: 0.1 as const } } : {}),
    };
  }
}

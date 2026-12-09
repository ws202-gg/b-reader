import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { randomInt, randomUUID } from 'node:crypto';
import { MongoServerError } from 'mongodb';
import type { Purchase, Receipt } from '../../../shared/reader';
import { BooksService } from '../books/books.service';
import { BookRow, Database, PurchaseRow } from '../database/database';
import { PAYMENT_PROVIDER, type PaymentProvider } from './provider';

/** How long a QR invoice stays payable. Matches the 05:00 countdown in the app. */
export const INVOICE_TTL_MS = 5 * 60_000;

/** A book's price when it is a valid positive whole number of tugrik, otherwise undefined (free). */
export function priceOf(book: Pick<BookRow, 'price'>): number | undefined {
  const { price } = book;
  return typeof price === 'number' && Number.isSafeInteger(price) && price > 0 ? price : undefined;
}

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

    const result = await this.provider.checkStatus({ ref: row.providerRef, createdAt: row.createdAt });
    if (result.status === 'paid') {
      const paidAt = new Date();
      try {
        await this.db.purchases.updateOne(
          { _id: id, status: 'pending' },
          { $set: { status: 'paid', paidAt, providerTxn: result.txn, ...(result.bank ? { bank: result.bank } : {}) } },
        );
      } catch (error) {
        // Another invoice for the same book was already paid.
        if (duplicateKey(error)) throw new ConflictException('Already purchased');
        throw error;
      }
      // Put the bought book on the reader's shelf without touching existing progress.
      await this.db.entries.updateOne(
        { user, book: row.book },
        { $setOnInsert: { progress: 0, openedAt: 0 } },
        { upsert: true },
      );
    } else if (row.expiresAt.getTime() <= Date.now()) {
      await this.db.purchases.updateOne({ _id: id, status: 'pending' }, { $set: { status: 'expired' } });
    }
    const current = await this.db.purchases.findOne({ _id: id, user });
    return view(current!);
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

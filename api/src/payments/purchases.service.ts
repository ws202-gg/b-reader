import {
  BadGatewayException, BadRequestException, ConflictException, HttpException, Inject, Injectable, NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomInt, randomUUID } from 'node:crypto';
import { MongoServerError } from 'mongodb';
import type { Purchase, Receipt } from '../../../shared/reader';
import { BooksService } from '../books/books.service';
import { Database, PurchaseRow } from '../database/database';
import { priceOf } from './price';
import { PAYMENT_PROVIDER, type PaymentProvider } from './provider';
import { EMAIL_PROVIDER, EmailSendError, type EmailProvider } from '../email/provider';
import { receiptHtml, receiptPdf, receiptSubject, receiptText } from './receipt.document';

/** One emailed receipt per purchase per minute. */
export const RECEIPT_EMAIL_INTERVAL_MS = 60_000;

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
    ...(row.refundedAt ? { refundedAt: row.refundedAt.getTime() } : {}),
  };
}

/** Shown in the admin list while a duplicate payment waits for a refund. */
export const REFUND_OFF = 'Automatic refunds are off (QPAY_REFUND_ENABLED=false)';
export const REFUND_UNCONFIRMED = 'Refund requested; no answer from the provider yet';

@Injectable()
export class PurchasesService {
  constructor(
    private db: Database,
    private books: BooksService,
    @Inject(PAYMENT_PROVIDER) private provider: PaymentProvider,
    @Inject(EMAIL_PROVIDER) private email: EmailProvider | null,
  ) {}

  /** Off by default: duplicates then only wait as refund_pending for an admin. */
  private refundsEnabled = process.env.QPAY_REFUND_ENABLED === 'true';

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
    // A duplicate whose refund never started (e.g. a restart in between) gets it now.
    if (row.status === 'duplicate') await this.refund(row._id);
    if (row.status !== 'pending') return view((await this.db.purchases.findOne({ _id: id }))!);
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
      const payment = { paidAt: new Date(), providerTxn: result.txn, ...(result.bank ? { bank: result.bank } : {}) };
      // An invoice can still be paid after our countdown ran out; honour it.
      const open = { _id: row._id, status: { $in: ['pending', 'expired'] as PurchaseRow['status'][] } };
      let won = false;
      try {
        won = (await this.db.purchases.updateOne(open, { $set: { status: 'paid', ...payment } })).modifiedCount === 1;
      } catch (error) {
        if (!duplicateKey(error)) throw error;
        // The unique (user, book, paid) index refused: the reader already owns this
        // book through another purchase. Record the money, never a second copy, and return it.
        await this.db.purchases.updateOne(open, { $set: { status: 'duplicate', ...payment } });
        await this.refund(row._id);
        return (await this.db.purchases.findOne({ _id: row._id }))!;
      }
      // Put the bought book on the reader's shelf without touching existing progress.
      await this.db.entries.updateOne(
        { user: row.user, book: row.book },
        { $setOnInsert: { progress: 0, openedAt: 0 } },
        { upsert: true },
      );
      if (won) await this.closeOthers(row);
    } else if (row.status === 'pending' && row.expiresAt.getTime() <= Date.now()) {
      await this.db.purchases.updateOne({ _id: row._id, status: 'pending' }, { $set: { status: 'expired' } });
    }
    return (await this.db.purchases.findOne({ _id: row._id }))!;
  }

  /**
   * After a purchase is paid, the reader's other open invoices for the same book
   * must not take money. Each is checked first (a payment that slipped in becomes a
   * duplicate and is refunded), then cancelled with the provider and expired here.
   * Our 'expired' only stops the countdown; the provider's invoice may still be
   * payable, so recently expired ones are cancelled too.
   */
  private async closeOthers(paid: PurchaseRow) {
    const others = await this.db.purchases
      .find({
        user: paid.user,
        book: paid.book,
        _id: { $ne: paid._id },
        provider: this.provider.name,
        status: { $in: ['pending', 'expired'] },
        createdAt: { $gt: new Date(Date.now() - 7 * 86400_000) },
      })
      .limit(20)
      .toArray();
    for (const other of others) {
      try {
        const now = await this.settle(other);
        if (now.status !== 'pending' && now.status !== 'expired') continue;
        await this.provider.cancelInvoice(other.providerRef);
        await this.db.purchases.updateOne({ _id: other._id, status: 'pending' }, { $set: { status: 'expired' } });
      } catch (error) {
        // Left as it is: still pending rows keep being checked by polling and callbacks.
        console.warn('[payments] could not close invoice', other._id, (error as Error).message);
      }
    }
  }

  /**
   * Returns a duplicate payment. Idempotent and never optimistic:
   * - the duplicate -> refund_pending update is the claim, so only one caller
   *   ever asks the provider, and a payment is never refunded twice;
   * - refunded is written only after the provider accepted the refund;
   * - an error or a lost answer leaves refund_pending with the reason, for an
   *   admin to check and finish by hand. There is no automatic retry.
   */
  private async refund(id: string) {
    if (!this.refundsEnabled) {
      await this.db.purchases.updateOne({ _id: id, status: 'duplicate' }, { $set: { status: 'refund_pending', refundError: REFUND_OFF } });
      return;
    }
    const claimed = await this.db.purchases.findOneAndUpdate(
      { _id: id, status: 'duplicate' },
      { $set: { status: 'refund_pending', refundError: REFUND_UNCONFIRMED } },
      { returnDocument: 'after' },
    );
    if (!claimed) return;
    try {
      if (!claimed.providerTxn) throw new Error('No payment id to refund');
      await this.provider.refund(claimed.providerTxn, `Nom Unsh duplicate payment ${claimed.receiptNo}`);
    } catch (error) {
      const reason = ((error as Error).message || 'Refund failed').slice(0, 300);
      console.warn('[payments] refund failed', id, reason);
      await this.db.purchases.updateOne({ _id: id, status: 'refund_pending' }, { $set: { refundError: reason } });
      return;
    }
    await this.db.purchases.updateOne(
      { _id: id, status: 'refund_pending' },
      { $set: { status: 'refunded', refundedAt: new Date() }, $unset: { refundError: '' } },
    );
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

  /**
   * Emails the receipt (HTML + PDF) to the account's registered address. Only the
   * owner, only paid purchases, at most once a minute per receipt. Touches nothing
   * but receiptEmailedAt, so a failed send never changes the purchase.
   */
  async emailReceipt(id: string, user: { _id: string; account?: { email: string } }, lang: unknown) {
    if (!this.email) throw new ServiceUnavailableException('Email is not configured');
    const receipt = await this.receipt(id, user);
    const to = user.account?.email;
    if (!to) throw new BadRequestException('This account has no email address');
    const now = new Date();
    // The stamp is the claim: concurrent taps cannot both pass the one-minute check.
    const before = await this.db.purchases.findOneAndUpdate(
      {
        _id: id,
        user: user._id,
        status: 'paid',
        $or: [
          { receiptEmailedAt: { $exists: false } },
          { receiptEmailedAt: { $lte: new Date(now.getTime() - RECEIPT_EMAIL_INTERVAL_MS) } },
        ],
      },
      { $set: { receiptEmailedAt: now } },
      { returnDocument: 'before' },
    );
    if (!before) throw new HttpException('Receipt was emailed less than a minute ago', 429);
    const l = lang === 'en' ? 'en' : 'mn';
    try {
      const pdf = await receiptPdf(receipt, l);
      await this.email.send({
        to,
        subject: receiptSubject(receipt, l),
        text: receiptText(receipt, l),
        html: receiptHtml(receipt, l),
        attachments: [{ filename: receipt.receiptNo + '.pdf', content: pdf, contentType: 'application/pdf' }],
      });
    } catch (error) {
      // Nothing was sent, so let the reader retry at once: put back the previous stamp (only if it is still ours).
      await this.db.purchases.updateOne(
        { _id: id, receiptEmailedAt: now },
        before.receiptEmailedAt ? { $set: { receiptEmailedAt: before.receiptEmailedAt } } : { $unset: { receiptEmailedAt: '' } },
      );
      // EmailSendError messages hold only codes; anything else is not printed, in case it carries settings.
      console.warn('[email] receipt', receipt.receiptNo, 'not sent:', error instanceof EmailSendError ? error.message : 'unexpected error');
      throw new BadGatewayException('The email could not be sent');
    }
    return { ok: true, to };
  }
}

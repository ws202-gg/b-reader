import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import type { Realm } from '../auth/verification';
import { GridFSBucket, MongoClient, ObjectId } from 'mongodb';
import type {
  ApprovalStatus,
  BankLink,
  BookmarkItem,
  Chapter,
  ChapterItem,
  Genre,
  Lang,
  Pair,
  PaymentProviderName,
  Preferences,
  PurchaseStatus,
  PublicationRights,
  Source,
} from '../../../shared/reader';

export interface BookRow {
  _id: string;
  owner: string;
  title: Pair;
  author: Pair;
  source: Source;
  art: number;
  published: boolean;
  approvalStatus?: ApprovalStatus;
  publicationRequest?: PublicationRights & { id: string; submittedAt: number; version: number };
  rejectionReason?: string;
  moderationHistory?: { action: string; actor: string; at: number; note: string; requestId?: string }[];
  draft?: Pick<Chapter, 'title' | 'text'> & { items?: ChapterItem[] };
  hiddenByAdmin?: boolean;
  starter?: boolean;
  publishedAt?: number;
  catalogOrder?: number;
  genre?: Genre;
  languages?: Lang[];
  extracted?: boolean;
  fileKey?: string;
  fileId?: ObjectId;
  pages?: number;
  demoReceipt?: { id: string };
  /** Price in MNT. Optional: books without it are free. */
  price?: number;
  version: number;
}
export interface PurchaseRow {
  _id: string;
  user: string;
  book: string;
  /** Price charged, copied from the book when the invoice was created. */
  amount: number;
  status: PurchaseStatus;
  provider: PaymentProviderName;
  /** The provider's invoice id. */
  providerRef: string;
  /** The provider's payment/transaction id, known once paid. */
  providerTxn?: string;
  qrText: string;
  bank?: string;
  /** Bank app deep links from the provider's invoice (QPay). */
  banks?: BankLink[];
  receiptNo: string;
  createdAt: Date;
  expiresAt: Date;
  paidAt?: Date;
  /** When a duplicate payment was returned (by the provider, or marked by an admin). */
  refundedAt?: Date;
  /** Why a refund is still pending: refunds off, the provider's error, or no answer. */
  refundError?: string;
  /** Admin user id that marked a manual refund. */
  refundedBy?: string;
  /** Last time the receipt was emailed; limits sending to once a minute. */
  receiptEmailedAt?: Date;
}
interface Entry {
  bookmark?: number;
  bookmarks?: BookmarkItem[];
  favorite?: boolean;
  user: string;
  book: string;
  progress: number;
  openedAt: number;
}
@Injectable()
export class Database implements OnModuleInit, OnModuleDestroy {
  private client = new MongoClient(
    process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017',
    { serverSelectionTimeoutMS: 5000 },
  );
  private db = this.client.db(process.env.MONGODB_DB || 'nom_unsh');
  files = new GridFSBucket(this.db, { bucketName: 'bookFiles' });
  books = this.db.collection<BookRow>('books');
  chapters = this.db.collection<Chapter & { _id: string; items?: ChapterItem[] }>('chapters');
  reviews = this.db.collection<{
    _id: string; book: string; user: string; name: string; stars: number; text: string; date: number;
  }>('bookReviews');
  entries = this.db.collection<Entry>('libraryEntries');
  purchases = this.db.collection<PurchaseRow>('purchases');
  users = this.db.collection<{
    _id: string;
    tokenHash: string;
    preferences?: Preferences;
    account?: {
      email: string;
      phone: string;
      realm: Realm;
      role?: 'admin';
      passwordHash: string;
      createdAt: Date;
    };
    sessions?: { hash: string; expires: Date }[];
  }>('users');
  registrations = this.db.collection<{
    _id: string;
    challenge: string;
    email: string;
    phone: string;
    realm: Realm;
    passwordHash: string;
    codeHash: string;
    expires: Date;
    attempts: number;
    ready: boolean;
  }>('registrations');
  passwordResets = this.db.collection<{
    _id: string;
    userId: string;
    challenge: string;
    realm: Realm;
    codeHash: string;
    expires: Date;
    attempts: number;
    ready: boolean;
  }>('passwordResets');
  authLimits = this.db.collection<{
    _id: string;
    count: number;
    expires: Date;
  }>('authLimits');
  tickets = this.db.collection<{
    _id: string;
    book: string;
    user: string;
    expires: Date;
    review?: boolean;
  }>('fileTickets');
  async ping(): Promise<boolean> {
    try {
      await this.db.command({ ping: 1 });
      return true;
    } catch {
      return false;
    }
  }
  async onModuleInit() {
    await this.client.connect();
    await Promise.all([
      this.users.createIndex(
        { 'account.realm': 1, 'account.email': 1 },
        {
          unique: true,
          partialFilterExpression: { 'account.email': { $type: 'string' } },
        },
      ),
      this.users.createIndex(
        { 'account.realm': 1, 'account.phone': 1 },
        {
          unique: true,
          partialFilterExpression: { 'account.phone': { $type: 'string' } },
        },
      ),
      this.users.createIndex({ 'sessions.hash': 1 }, { sparse: true }),
      this.registrations.createIndex({ expires: 1 }, { expireAfterSeconds: 0 }),
      this.passwordResets.createIndex({ expires: 1 }, { expireAfterSeconds: 0 }),
      this.authLimits.createIndex({ expires: 1 }, { expireAfterSeconds: 0 }),
      this.users.createIndex({ tokenHash: 1 }, { unique: true }),
      this.reviews.createIndex({ book: 1, date: -1 }),
      this.entries.createIndex({ user: 1, book: 1 }, { unique: true }),
      this.entries.createIndex({ user: 1, openedAt: -1 }),
      this.books.createIndex({ owner: 1 }),
      this.books.createIndex({ approvalStatus: 1, 'publicationRequest.submittedAt': 1 }),
      this.books.createIndex({ published: 1, publishedAt: -1, _id: 1 }),
      this.books.createIndex({ published: 1, approvalStatus: 1, hiddenByAdmin: 1, genre: 1, publishedAt: -1 }),
      this.books.createIndex({ published: 1, approvalStatus: 1, hiddenByAdmin: 1, source: 1, publishedAt: -1 }),
      this.books.createIndex({ published: 1, 'title.mn': 1 }),
      this.tickets.createIndex({ expires: 1 }, { expireAfterSeconds: 0 }),
      // A user owns a book at most once; pending/expired invoices may repeat.
      this.purchases.createIndex(
        { user: 1, book: 1 },
        { unique: true, partialFilterExpression: { status: 'paid' }, name: 'user_book_paid_unique' },
      ),
      this.purchases.createIndex({ user: 1, paidAt: -1 }),
      this.purchases.createIndex({ receiptNo: 1 }, { unique: true }),
    ]);
  }
  async onModuleDestroy() {
    await this.client.close();
  }
}

export type ApprovalStatus = 'draft' | 'pending' | 'approved' | 'rejected';
export interface PublicationRights { basis: 'author' | 'permission' | 'public-domain'; note: string; }
export type Lang = 'mn' | 'en';
export type Pair = Record<Lang, string>;
export type Source = 'manuscript' | 'pdf' | 'epub';
export type Genre = 'novel' | 'stories' | 'letters' | 'poetry' | 'essays';
export type BookSort = 'popular' | 'newest' | 'highest' | 'lowest' | 'sortAuthor';

export interface BookmarkItem {
  id: string;
  position: number;
  chapterId?: string;
  label?: string;
  createdAt: number;
}

export interface ChapterItem {
  id: string;
  title: Pair;
  text: Pair;
  order: number;
}

export interface BookSearchParams {
  q?: string;
  offset?: number;
  limit?: number;
  genre?: Genre | 'all';
  language?: 'all' | Lang;
  source?: 'all' | 'favorites' | Source;
  minRating?: number;
  sort?: BookSort;
}

export interface Book {
  pages?: number;
  languages?: Lang[];
  readers?: number;
  rating?: number;
  reviewCount?: number;
  publishedAt?: number;
  genre?: Genre;
  favorite?: boolean;
  bookmark?: number | null;
  bookmarks?: BookmarkItem[];
  id: string;
  title: Pair;
  author: Pair;
  art: number;
  source: Source;
  published: boolean;
  hiddenByAdmin?: boolean;
  approvalStatus?: ApprovalStatus;
  rejectionReason?: string;
  mine: boolean;
  saved: boolean;
  purchased?: boolean;
  /** Price in MNT (whole tugrik). Absent means the book is free. */
  price?: number;
  progress: number;
  openedAt: number;
}
export type PaymentProviderName = 'mock' | 'qpay';
/**
 * duplicate: paid for a book the reader already owns; refund_pending: that money is
 * waiting to go back (automatic refund off, failed, or unconfirmed); refunded: returned.
 */
export type PurchaseStatus = 'pending' | 'paid' | 'expired' | 'duplicate' | 'refund_pending' | 'refunded';
/** A bank app deep link returned with a QPay invoice. */
export interface BankLink {
  name: string;
  description?: string;
  logo?: string;
  link: string;
}
export interface Purchase {
  id: string;
  book: string;
  amount: number;
  status: PurchaseStatus;
  provider: PaymentProviderName;
  /** Payload to render as a QR code; the bank app scans it. */
  qrText: string;
  receiptNo: string;
  bank?: string;
  /** Bank app deep links (QPay only). Absent with the mock provider. */
  banks?: BankLink[];
  createdAt: number;
  expiresAt: number;
  paidAt?: number;
  refundedAt?: number;
}
export interface Receipt {
  receiptNo: string;
  paidAt: number;
  /** Account name of the buyer; null for guests. */
  buyer: string | null;
  provider: PaymentProviderName;
  bank?: string;
  providerTxn?: string;
  book: { id: string; title: Pair; author: Pair; source: Source };
  quantity: 1;
  amount: number;
  /** Present only when the server sets SHOW_VAT=true. Derived from amount, never stored. */
  vat?: { net: number; tax: number; rate: 0.1 };
}
export interface Chapter {
  title: Pair;
  text: Pair;
  version: number;
}
export interface Detail extends Book {
  chapter: Chapter;
  chapters?: ChapterItem[];
  extracted?: boolean;
  /** True when the book is paid and not yet bought: only the first chapter is served. */
  locked?: boolean;
}
export interface Preferences {
  theme: 'editorial';
  accentColor?: string;
  mode: 'light' | 'dark' | 'system';
  lang: Lang;
  size: number;
  spacing: number;
  pageTone?: 'auto' | 'white' | 'sepia' | 'black' | 'slate' | 'teal' | 'plum' | 'custom';
  pageColor?: string;
  font?: 'sans' | 'serif' | 'mono';
  align?: 'left' | 'center' | 'right' | 'justify';
  brightness?: number;
  searchHistory?: string[];
  textTone?: 'auto' | 'gray' | 'red';
}

export interface ReaderAccount {
  email: string;
  phone: string;
  preview: boolean;
}
export interface RegistrationChallenge {
  id: string;
  preview: boolean;
}

export interface BookReview {
  id: string;
  stars: number;
  text: string;
  date: number;
  mine: boolean;
  name: string;
}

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
  progress: number;
  openedAt: number;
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

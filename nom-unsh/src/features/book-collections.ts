import type { Book, Genre, Source } from '../../../shared/reader';

export type CollectionKey = Genre | Source;
export function collectionKey(book: Pick<Book, 'genre' | 'source'>): CollectionKey {
  return book.genre ?? book.source;
}
export function collectionKeys(books: Pick<Book, 'genre' | 'source'>[]): CollectionKey[] {
  return [...new Set(books.map(collectionKey))];
}

import type { BookRow } from '../database/database';

/** A book's price when it is a valid positive whole number of tugrik, otherwise undefined (free). */
export function priceOf(book: Pick<BookRow, 'price'>): number | undefined {
  const { price } = book;
  return typeof price === 'number' && Number.isSafeInteger(price) && price > 0 ? price : undefined;
}

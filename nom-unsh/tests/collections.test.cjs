const { test } = require('node:test');
const assert = require('node:assert/strict');
const { collectionKey, collectionKeys } = require('../src/features/book-collections.ts');

test('uncategorized imported books and drafts remain visible in collections', () => {
  const books = [
    { source: 'pdf' }, { source: 'manuscript' }, { source: 'epub' },
    { source: 'manuscript', genre: 'poetry' }, { source: 'pdf' },
  ];
  assert.deepEqual(collectionKeys(books), ['pdf', 'manuscript', 'epub', 'poetry']);
  assert.equal(books.filter(book => collectionKey(book) === 'pdf').length, 2);
  assert.deepEqual(collectionKeys([]), []);
});

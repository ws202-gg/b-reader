const { test } = require('node:test');
const assert = require('node:assert/strict');
const { importProblem, suggestedBookTitle, maxImportBytes } = require('../src/features/import-validation.ts');
test('PDF/EPUB selection rejects empty, oversized and unsupported files', () => {
  assert.equal(importProblem({ name: 'Миний ном.PDF', size: maxImportBytes }), null);
  assert.equal(importProblem({ name: 'Book.epub' }), null);
  assert.equal(importProblem({ name: 'empty.pdf', size: 0 }), 'emptyFile');
  assert.equal(importProblem({ name: 'big.pdf', size: maxImportBytes + 1 }), 'largeFile');
  assert.equal(importProblem({ name: 'book.pdf.exe', size: 1024 }), 'invalid');
});
test('filename suggestions preserve the title and meet the API length limit', () => {
  assert.equal(suggestedBookTitle('Миний_ном.v2.pdf'), 'Миний ном.v2');
  assert.equal(suggestedBookTitle('a'.repeat(250) + '.epub').length, 200);
});

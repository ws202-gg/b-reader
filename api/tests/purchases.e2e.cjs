// Uses a unique temporary database on a LOCAL MongoDB and drops it afterwards.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');
const { createServer } = require('node:net');
const { MongoClient } = require('mongodb');
const { resolve } = require('node:path');

const pair = (s) => ({ mn: s, en: s });

test('priced book: preview lock, mock QPay invoice, paid after 10s, receipt', { timeout: 90000 }, async () => {
  const uri = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017';
  // Never run against a shared/remote cluster such as Atlas.
  assert.match(uri, /^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/, 'purchase tests only run on a local MongoDB');
  const dbName = 'nom_unsh_purchases_test_' + randomUUID().replaceAll('-', '');
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 8000 });
  await client.connect();
  const db = client.db(dbName);
  await db.collection('books').insertMany([
    { _id: 'paid-book', owner: 'catalog', title: pair('Талын өглөө'), author: pair('Б. Тэмүүлэн'),
      source: 'manuscript', art: 1, published: true, approvalStatus: 'approved', publishedAt: 2, price: 9900, version: 0 },
    { _id: 'free-book', owner: 'catalog', title: pair('Free'), author: pair('A'),
      source: 'manuscript', art: 1, published: true, approvalStatus: 'approved', publishedAt: 1, version: 0 },
  ]);
  const items = [
    { id: 'c1', title: pair('Нэг'), text: pair('First chapter'), order: 0 },
    { id: 'c2', title: pair('Хоёр'), text: pair('Second chapter SECRET'), order: 1 },
  ];
  await db.collection('chapters').insertMany([
    { _id: 'paid-book', title: items[0].title, text: pair('First chapter\n\nSecond chapter SECRET'), items, version: 0 },
    { _id: 'free-book', title: items[0].title, text: items[0].text, items, version: 0 },
  ]);

  const socket = createServer();
  socket.listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const port = socket.address().port;
  await new Promise((done) => socket.close(done));
  const api = spawn(process.execPath, ['dist/src/main.js'], {
    cwd: resolve(__dirname, '..'),
    env: {
      ...process.env,
      NODE_ENV: 'test',
      AUTH_DELIVERY: 'terminal',
      PAYMENT_PROVIDER: 'mock',
      SHOW_VAT: 'true',
      MONGODB_DB: dbName,
      MONGODB_URI: uri,
      HOST: '127.0.0.1',
      PORT: String(port),
    },
    stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
  });
  const stopped = once(api, 'exit');
  let ready = false;
  api.on('message', (m) => { if (m?.type === 'api-ready') ready = true; });
  api.stderr.resume();
  async function request(path, method = 'GET', token, status = 200) {
    const answer = await fetch('http://127.0.0.1:' + port + path, {
      method,
      headers: token ? { Authorization: 'Bearer ' + token } : {},
    });
    assert.equal(answer.status, status, method + ' ' + path);
    return answer.json();
  }
  try {
    for (let i = 0; i < 160 && !ready; i++) await new Promise((d) => setTimeout(d, 75));
    assert.ok(ready, 'API started');
    const buyer = (await request('/sessions', 'POST', null, 201)).token;
    const stranger = (await request('/sessions', 'POST', null, 201)).token;

    // Before purchase: only the first chapter, and no file access.
    const preview = await request('/books/paid-book', 'GET', buyer);
    assert.equal(preview.locked, true);
    assert.equal(preview.price, 9900);
    assert.equal(preview.purchased, undefined);
    assert.deepEqual(preview.chapters.map((c) => c.id), ['c1']);
    assert.ok(!JSON.stringify(preview).includes('SECRET'), 'second chapter must not leak');
    const free = await request('/books/free-book', 'GET', buyer);
    assert.equal(free.locked, undefined);
    assert.equal(free.chapters.length, 2);
    await request('/books/free-book/purchase', 'POST', buyer, 400);

    // Invoice: pending, reused while open, invisible to others.
    const invoice = await request('/books/paid-book/purchase', 'POST', buyer, 201);
    assert.equal(invoice.status, 'pending');
    assert.equal(invoice.amount, 9900);
    assert.equal(invoice.provider, 'mock');
    assert.match(invoice.receiptNo, /^NU-\d{8}-\d{4}$/);
    assert.ok(invoice.qrText.length > 0);
    assert.ok(invoice.expiresAt - invoice.createdAt === 5 * 60_000);
    assert.equal((await request('/books/paid-book/purchase', 'POST', buyer, 201)).id, invoice.id);
    assert.equal((await request('/purchases/' + invoice.id, 'GET', buyer)).status, 'pending');
    await request('/purchases/' + invoice.id, 'GET', stranger, 404);
    await request('/purchases/' + invoice.id + '/receipt', 'GET', buyer, 404);

    // The mock settles 10 seconds after the invoice was created.
    await new Promise((d) => setTimeout(d, Math.max(0, invoice.createdAt + 10_500 - Date.now())));
    const paid = await request('/purchases/' + invoice.id, 'GET', buyer);
    assert.equal(paid.status, 'paid');
    assert.equal(paid.bank, 'Хаан банк');
    assert.ok(paid.paidAt >= invoice.createdAt);

    const full = await request('/books/paid-book', 'GET', buyer);
    assert.equal(full.locked, undefined);
    assert.equal(full.purchased, true);
    assert.equal(full.chapters.length, 2);
    assert.equal((await request('/books/paid-book', 'GET', stranger)).locked, true);
    const shelf = await request('/me/library', 'GET', buyer);
    assert.ok(shelf.some((b) => b.id === 'paid-book' && b.purchased));
    await request('/books/paid-book/purchase', 'POST', buyer, 409);
    await request('/purchases/' + invoice.id + '/receipt', 'GET', stranger, 404);

    const receipt = await request('/purchases/' + invoice.id + '/receipt', 'GET', buyer);
    assert.equal(receipt.receiptNo, invoice.receiptNo);
    assert.equal(receipt.amount, 9900);
    assert.equal(receipt.buyer, null);
    assert.match(receipt.providerTxn, /^QP-\d{8}$/);
    assert.deepEqual(receipt.vat, { net: 9000, tax: 900, rate: 0.1 });
    assert.equal(receipt.book.title.mn, 'Талын өглөө');

    // VAT is computed, never stored.
    const stored = await db.collection('purchases').findOne({ _id: invoice.id });
    assert.equal(stored.vat, undefined);
    assert.equal(stored.providerTxn, receipt.providerTxn);
    const indexes = (await db.collection('purchases').indexes()).map((i) => i.name);
    assert.ok(indexes.includes('user_book_paid_unique'));
  } finally {
    api.kill();
    await stopped;
    assert.match(dbName, /^nom_unsh_purchases_test_[a-f0-9]{32}$/);
    await client.db(dbName).dropDatabase();
    await client.close();
  }
});

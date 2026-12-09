// Duplicate payments and refunds. Never contacts the real QPay: a fake QPay runs on 127.0.0.1.
// Each test uses a unique temporary database on a LOCAL MongoDB and drops it afterwards.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { randomUUID, createHash } = require('node:crypto');
const http = require('node:http');
const { createServer } = require('node:net');
const { MongoClient } = require('mongodb');
const { resolve } = require('node:path');

const pair = (s) => ({ mn: s, en: s });
const USER = 'merchant-user', PASS = 'merchant-pass-SECRET';
const sleep = (ms) => new Promise((d) => setTimeout(d, ms));

async function freePort() {
  const s = createServer();
  s.listen(0, '127.0.0.1');
  await once(s, 'listening');
  const port = s.address().port;
  await new Promise((d) => s.close(d));
  return port;
}

/** Local Mongo + API process with the given env; returns helpers and a cleanup. */
async function setup(env) {
  const uri = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017';
  assert.match(uri, /^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/, 'Refund tests only run on a local MongoDB');
  const dbName = 'nom_unsh_refund_test_' + randomUUID().replaceAll('-', '');
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 8000 });
  await client.connect();
  const db = client.db(dbName);
  const book = (id) => ({ _id: id, owner: 'catalog', title: pair('Book ' + id), author: pair('A'), source: 'manuscript',
    art: 1, published: true, approvalStatus: 'approved', publishedAt: 1, price: 9900, version: 0 });
  await db.collection('books').insertMany(['one', 'two', 'three', 'four', 'five'].map(book));

  const port = await freePort();
  const api = spawn(process.execPath, ['dist/src/main.js'], {
    cwd: resolve(__dirname, '..'),
    env: { ...process.env, NODE_ENV: 'test', AUTH_DELIVERY: 'terminal', MONGODB_DB: dbName, MONGODB_URI: uri,
      HOST: '127.0.0.1', PORT: String(port), QPAY_REFUND_ENABLED: '', ...env },
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  });
  const stopped = once(api, 'exit');
  let ready = false, log = '';
  api.on('message', (m) => { if (m?.type === 'api-ready') ready = true; });
  api.stdout.on('data', (c) => (log += c));
  api.stderr.on('data', (c) => (log += c));
  for (let i = 0; i < 160 && !ready; i++) await sleep(75);
  assert.ok(ready, 'API started:\n' + log);

  const base = 'http://127.0.0.1:' + port;
  async function request(path, method = 'GET', token, status = 200, body) {
    const r = await fetch(base + path, { method,
      headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body && JSON.stringify(body) });
    assert.equal(r.status, status, method + ' ' + path);
    return r.json();
  }
  const guest = async () => (await request('/sessions', 'POST', null, 201)).token;
  async function admin() {
    const token = await guest(), hash = createHash('sha256').update(token).digest('hex');
    await db.collection('users').updateOne({ tokenHash: hash }, { $set: {
      account: { email: 'admin@example.test', phone: '+97688880002', realm: 'preview', role: 'admin', createdAt: new Date() },
      sessions: [{ hash, expires: new Date(Date.now() + 600000) }],
    } });
    return token;
  }
  /**
   * Two invoices for one book: the first one's countdown is run out so the app
   * would offer a new QR, but (like a real QPay invoice) it can still be paid.
   */
  async function twoInvoices(buyer, bookId, backdate = 0) {
    const first = await request(`/books/${bookId}/purchase`, 'POST', buyer, 201);
    await db.collection('purchases').updateOne({ _id: first.id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    const second = await request(`/books/${bookId}/purchase`, 'POST', buyer, 201);
    assert.notEqual(first.id, second.id);
    if (backdate) await db.collection('purchases').updateMany({ _id: { $in: [first.id, second.id] } },
      { $set: { createdAt: new Date(Date.now() - backdate) } });
    return [first, second];
  }
  async function close() {
    api.kill();
    await stopped;
    assert.match(dbName, /^nom_unsh_refund_test_[a-f0-9]{32}$/);
    await client.db(dbName).dropDatabase();
    await client.close();
  }
  return { db, request, guest, admin, twoInvoices, close, log: () => log };
}

test('mock: duplicate payment with refunds off waits for an admin; one book entry', { timeout: 60000 }, async () => {
  const t = await setup({ PAYMENT_PROVIDER: 'mock' });
  try {
    const buyer = await t.guest(), admin = await t.admin();
    // Mock invoices count as paid 10s after creation: backdate both so both are paid.
    const [first, second] = await t.twoInvoices(buyer, 'one', 20_000);
    assert.equal((await t.request('/purchases/' + first.id, 'GET', buyer)).status, 'paid');
    const dup = await t.request('/purchases/' + second.id, 'GET', buyer);
    assert.equal(dup.status, 'refund_pending');
    assert.equal(dup.refundedAt, undefined);
    const row = await t.db.collection('purchases').findOne({ _id: second.id });
    assert.match(row.refundError, /QPAY_REFUND_ENABLED=false/);
    assert.ok(row.providerTxn && row.paidAt, 'the duplicate payment itself is recorded');
    assert.equal(await t.db.collection('libraryEntries').countDocuments({ book: 'one' }), 1, 'book granted once');
    assert.equal(await t.db.collection('purchases').countDocuments({ book: 'one', status: 'paid' }), 1);
    await t.request('/books/one/purchase', 'POST', buyer, 409);
    // Receipts are only for the real purchase.
    await t.request('/purchases/' + second.id + '/receipt', 'GET', buyer, 404);

    // Admin: only admins see the list; marking is one-way and happens once.
    await t.request('/management/refunds', 'GET', buyer, 403);
    assert.equal((await t.request('/management/overview', 'GET', admin)).refundPending, 1);
    const list = await t.request('/management/refunds', 'GET', admin);
    assert.equal(list.items.length, 1);
    assert.equal(list.items[0].id, second.id);
    assert.equal(list.items[0].amount, 9900);
    assert.equal(list.items[0].title.mn, 'Book one');
    assert.equal(list.items[0].refundError, row.refundError);
    assert.equal((await t.request('/management/refunds?q=' + row.receiptNo, 'GET', admin)).items.length, 1);
    await t.request('/management/refunds/' + second.id, 'PUT', admin, 400, { refunded: 'yes' });
    await t.request('/management/refunds/' + first.id, 'PUT', admin, 409, { refunded: true }); // a real purchase
    await t.request('/management/refunds/' + second.id, 'PUT', admin, 200, { refunded: true });
    await t.request('/management/refunds/' + second.id, 'PUT', admin, 409, { refunded: true });
    const done = await t.db.collection('purchases').findOne({ _id: second.id });
    assert.equal(done.status, 'refunded');
    assert.ok(done.refundedAt);
    assert.ok(done.refundedBy);
    assert.equal(done.refundError, undefined);
    assert.equal((await t.request('/purchases/' + second.id, 'GET', buyer)).status, 'refunded');
    assert.equal((await t.request('/management/refunds', 'GET', admin)).items.length, 0);
    assert.equal((await t.request('/management/refunds?status=refunded', 'GET', admin)).items.length, 1);
    assert.equal((await t.request('/books/one', 'GET', buyer)).locked, undefined, 'still owns the book');
  } finally {
    await t.close();
  }
});

function fakeQpay() {
  const state = { issued: new Set(), invoices: {}, payments: {}, cancelled: [], refunds: [], refundMode: {}, refundBodies: [] };
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', async () => {
      const body = raw ? JSON.parse(raw) : {};
      const auth = req.headers.authorization || '';
      const send = (status, json) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(json)); };
      if (req.method === 'POST' && req.url === '/v2/auth/token') {
        if (auth !== 'Basic ' + Buffer.from(USER + ':' + PASS).toString('base64')) return send(401, { error: 'bad creds' });
        const access = 'acc-' + randomUUID(), now = Math.floor(Date.now() / 1000);
        state.issued.add(access);
        return send(200, { access_token: access, refresh_token: 'ref-' + randomUUID(), expires_in: now + 3600, refresh_expires_in: now + 86400 });
      }
      if (!state.issued.has(auth.replace('Bearer ', ''))) return send(401, { error: 'no token' });
      if (req.method === 'POST' && req.url === '/v2/invoice') {
        const id = 'inv-' + (Object.keys(state.invoices).length + 1);
        state.invoices[body.sender_invoice_no] = id;
        return send(200, { invoice_id: id, qr_text: 'QR-' + id, urls: [] });
      }
      if (req.method === 'POST' && req.url === '/v2/payment/check') {
        const rows = state.payments[body.object_id] || [];
        return send(200, { count: rows.length, rows });
      }
      let m;
      if (req.method === 'DELETE' && (m = /^\/v2\/invoice\/(.+)$/.exec(req.url))) {
        state.cancelled.push(m[1]);
        return send(200, { message: 'canceled' });
      }
      if (req.method === 'DELETE' && (m = /^\/v2\/payment\/refund\/(.+)$/.exec(req.url))) {
        const id = decodeURIComponent(m[1]);
        state.refunds.push(id);
        state.refundBodies.push(body);
        await sleep(150); // wide enough for concurrent callers to collide
        const mode = state.refundMode[id] || 'ok';
        if (mode === 'drop') return req.socket.destroy();
        if (mode === 'error') return send(400, { error: 'PAYMENT_NOT_REFUNDABLE', message: 'Payment cannot be refunded' });
        return send(200, {});
      }
      send(404, { error: 'unknown ' + req.url });
    });
  });
  return { server, state };
}

test('QPay: duplicate refunds succeed once, failures stay refund_pending, unpaid invoices are cancelled', { timeout: 90000 }, async () => {
  const { server, state } = fakeQpay();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const t = await setup({
    PAYMENT_PROVIDER: 'qpay', QPAY_BASE_URL: 'http://127.0.0.1:' + server.address().port,
    QPAY_USERNAME: USER, QPAY_PASSWORD: PASS, QPAY_INVOICE_CODE: 'NOMUNSH_INVOICE', QPAY_REFUND_ENABLED: 'true',
  });
  const pay = (purchase, paymentId) => {
    state.payments[state.invoices[purchase.id]] = [{ payment_id: paymentId, payment_status: 'PAID', payment_amount: 9900,
      payment_currency: 'MNT', p2p_transactions: [{ account_bank_name: 'Хаан банк' }] }];
  };
  const stored = (id) => t.db.collection('purchases').findOne({ _id: id });
  try {
    const buyer = await t.guest(), admin = await t.admin();

    // 1. Both invoices paid: the first wins, the second is refunded exactly once.
    let [first, second] = await t.twoInvoices(buyer, 'one');
    pay(first, 'PAY-1A');
    pay(second, 'PAY-1B');
    assert.equal((await t.request('/purchases/' + first.id, 'GET', buyer)).status, 'paid');
    // Closing the other invoices found the second payment and refunded it.
    let dup = await stored(second.id);
    assert.equal(dup.status, 'refunded');
    assert.equal(dup.providerTxn, 'PAY-1B');
    assert.ok(dup.refundedAt);
    assert.equal(dup.refundError, undefined);
    assert.deepEqual(state.refunds, ['PAY-1B']);
    assert.match(state.refundBodies[0].note, /duplicate payment NU-/);
    assert.ok(!state.cancelled.includes(state.invoices[second.id]), 'a paid invoice is refunded, not cancelled');
    // Polling and callbacks afterwards change nothing.
    assert.equal((await t.request('/purchases/' + second.id, 'GET', buyer)).status, 'refunded');
    await t.request('/payments/qpay/callback?purchase=' + second.id);
    assert.deepEqual(state.refunds, ['PAY-1B']);
    assert.equal(await t.db.collection('libraryEntries').countDocuments({ book: 'one' }), 1);

    // 2. Only the second invoice is paid: the unpaid first one is cancelled at QPay and expired.
    [first, second] = await t.twoInvoices(buyer, 'two');
    pay(second, 'PAY-2B');
    assert.equal((await t.request('/purchases/' + second.id, 'GET', buyer)).status, 'paid');
    assert.ok(state.cancelled.includes(state.invoices[first.id]));
    assert.equal((await stored(first.id)).status, 'expired');
    assert.equal(state.refunds.length, 1, 'nothing to refund');

    // 3. QPay rejects the refund: refund_pending with the reason, never "refunded", no automatic retry.
    [first, second] = await t.twoInvoices(buyer, 'three');
    pay(first, 'PAY-3A');
    pay(second, 'PAY-3B');
    state.refundMode['PAY-3B'] = 'error';
    await t.request('/purchases/' + first.id, 'GET', buyer);
    dup = await stored(second.id);
    assert.equal(dup.status, 'refund_pending');
    assert.match(dup.refundError, /PAYMENT_NOT_REFUNDABLE/);
    assert.equal(dup.refundedAt, undefined);
    assert.equal((await t.request('/purchases/' + second.id, 'GET', buyer)).status, 'refund_pending');
    await t.request('/payments/qpay/callback?purchase=' + second.id);
    assert.equal(state.refunds.filter((id) => id === 'PAY-3B').length, 1, 'a failed refund is not retried automatically');

    // 4. Connection lost mid-refund: the outcome is unknown, so it stays refund_pending.
    [first, second] = await t.twoInvoices(buyer, 'four');
    pay(first, 'PAY-4A');
    pay(second, 'PAY-4B');
    state.refundMode['PAY-4B'] = 'drop';
    await t.request('/purchases/' + first.id, 'GET', buyer);
    dup = await stored(second.id);
    assert.equal(dup.status, 'refund_pending');
    assert.match(dup.refundError, /unreachable/);
    const pending = (await t.request('/management/refunds', 'GET', admin)).items.map((i) => i.providerTxn).sort();
    assert.deepEqual(pending, ['PAY-3B', 'PAY-4B']);
    await t.request('/management/refunds/' + second.id, 'PUT', admin, 200, { refunded: true });
    assert.equal((await stored(second.id)).status, 'refunded');

    // 5. Many callers find the same unrefunded duplicate at once (e.g. after a restart):
    //    the atomic claim lets exactly one of them ask QPay.
    [first, second] = await t.twoInvoices(buyer, 'five');
    pay(first, 'PAY-5A');
    await t.request('/purchases/' + first.id, 'GET', buyer);
    await t.db.collection('purchases').updateOne({ _id: second.id },
      { $set: { status: 'duplicate', providerTxn: 'PAY-5B', paidAt: new Date() } });
    const answers = await Promise.all(Array.from({ length: 6 }, () => t.request('/purchases/' + second.id, 'GET', buyer)));
    assert.deepEqual(state.refunds.filter((id) => id === 'PAY-5B'), ['PAY-5B'], 'refunded exactly once');
    assert.ok(answers.every((a) => ['refund_pending', 'refunded'].includes(a.status)));
    assert.equal((await stored(second.id)).status, 'refunded');

    for (const b of ['one', 'two', 'three', 'four', 'five'])
      assert.equal(await t.db.collection('libraryEntries').countDocuments({ book: b }), 1, 'one entry for ' + b);
  } finally {
    await t.close();
    server.close();
  }
});

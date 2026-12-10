// QpayProvider against a fake QPay served on 127.0.0.1. Never contacts the real QPay.
// Uses a unique temporary database on a LOCAL MongoDB and drops it afterwards.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');
const http = require('node:http');
const { createServer } = require('node:net');
const { MongoClient } = require('mongodb');
const { resolve } = require('node:path');

const pair = (s) => ({ mn: s, en: s });
const USER = 'merchant-user', PASS = 'merchant-pass-SECRET';

function fakeQpay() {
  const state = {
    tokenCalls: 0, refreshCalls: 0, checkCalls: 0, invoices: [], ttl: 3600, fail401: 0,
    issued: new Set(), refreshTokens: new Set(), payments: {},
  };
  const issue = () => {
    const n = state.tokenCalls + state.refreshCalls;
    const access = 'acc-' + n + '-' + randomUUID(), refresh = 'ref-' + n + '-' + randomUUID();
    state.issued.add(access);
    state.refreshTokens.add(refresh);
    const now = Math.floor(Date.now() / 1000);
    // Docs: expires_in is an absolute Unix timestamp in seconds.
    return { token_type: 'bearer', access_token: access, refresh_token: refresh, expires_in: now + state.ttl, refresh_expires_in: now + 86400 };
  };
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      const body = raw ? JSON.parse(raw) : {};
      const auth = req.headers.authorization || '';
      const send = (status, json) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(json)); };
      if (req.method === 'POST' && req.url === '/v2/auth/token') {
        if (auth !== 'Basic ' + Buffer.from(USER + ':' + PASS).toString('base64')) return send(401, { error: 'bad creds' });
        state.tokenCalls++;
        return send(200, issue());
      }
      if (req.method === 'POST' && req.url === '/v2/auth/refresh') {
        if (!state.refreshTokens.has(auth.replace('Bearer ', ''))) return send(401, { error: 'bad refresh' });
        state.refreshCalls++;
        return send(200, issue());
      }
      if (!state.issued.has(auth.replace('Bearer ', ''))) return send(401, { error: 'no token' });
      if (state.fail401 > 0) { state.fail401--; return send(401, { error: 'expired' }); }
      if (req.method === 'POST' && req.url === '/v2/invoice') {
        state.invoices.push(body);
        const id = 'inv-' + state.invoices.length;
        return send(200, {
          invoice_id: id, qr_text: 'QPAYQR-' + id, qPay_shortUrl: 'https://s.qpay.mn/' + id,
          urls: [
            { name: 'Khan bank', description: 'Хаан банк', logo: 'https://qpay.mn/q/logo/khanbank.png', link: 'khanbank://q?qPay_QRcode=' + id },
            { name: 'Evil', description: 'x', logo: 'http://insecure/logo.png', link: 'javascript:alert(1)' },
          ],
        });
      }
      if (req.method === 'POST' && req.url === '/v2/payment/check') {
        state.checkCalls++;
        const rows = state.payments[body.object_id] || [];
        return send(200, rows.length ? { count: rows.length, paid_amount: rows[0].payment_amount, rows } : { count: 0 });
      }
      send(404, { error: 'unknown ' + req.url });
    });
  });
  return { server, state };
}

async function freePort() {
  const s = createServer();
  s.listen(0, '127.0.0.1');
  await once(s, 'listening');
  const port = s.address().port;
  await new Promise((d) => s.close(d));
  return port;
}

test('QPay: token cache/refresh, invoice, amount check, idempotent callback, redacted debug log', { timeout: 90000 }, async () => {
  const uri = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017';
  assert.match(uri, /^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/, 'QPay tests only run on a local MongoDB');
  const dbName = 'nom_unsh_qpay_test_' + randomUUID().replaceAll('-', '');
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 8000 });
  await client.connect();
  const db = client.db(dbName);
  const book = (id, price) => ({ _id: id, owner: 'catalog', title: pair(id), author: pair('A'), source: 'manuscript',
    art: 1, published: true, approvalStatus: 'approved', publishedAt: 1, price, version: 0 });
  await db.collection('books').insertMany([book('one', 9900), book('two', 12500)]);

  const { server, state } = fakeQpay();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const qpay = 'http://127.0.0.1:' + server.address().port;
  const port = await freePort();
  const api = spawn(process.execPath, ['dist/src/main.js'], {
    cwd: resolve(__dirname, '..'),
    env: {
      ...process.env, NODE_ENV: 'test', AUTH_DELIVERY: 'terminal', MONGODB_DB: dbName, MONGODB_URI: uri,
      HOST: '127.0.0.1', PORT: String(port),
      PAYMENT_PROVIDER: 'qpay', QPAY_BASE_URL: qpay, QPAY_USERNAME: USER, QPAY_PASSWORD: PASS,
      QPAY_INVOICE_CODE: 'NOMUNSH_INVOICE', QPAY_CALLBACK_URL: 'https://api.example.test/payments/qpay/callback',
      QPAY_DEBUG: 'true',
    },
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  });
  const stopped = once(api, 'exit');
  let ready = false, log = '';
  api.on('message', (m) => { if (m?.type === 'api-ready') ready = true; });
  api.stdout.on('data', (c) => (log += c));
  api.stderr.on('data', (c) => (log += c));
  const base = 'http://127.0.0.1:' + port;
  async function request(path, method = 'GET', token, status = 200) {
    const r = await fetch(base + path, { method, headers: token ? { Authorization: 'Bearer ' + token } : {} });
    assert.equal(r.status, status, method + ' ' + path);
    return r.json();
  }
  try {
    for (let i = 0; i < 160 && !ready; i++) await new Promise((d) => setTimeout(d, 75));
    assert.ok(ready, 'API started:\n' + log);
    const buyer = (await request('/sessions', 'POST', null, 201)).token;

    // Invoice: fields sent, deep links parsed and sanitised.
    const first = await request('/books/one/purchase', 'POST', buyer, 201);
    assert.equal(first.provider, 'qpay');
    assert.equal(first.qrText, 'QPAYQR-inv-1');
    assert.deepEqual(first.banks, [{ name: 'Khan bank', description: 'Хаан банк', logo: 'https://qpay.mn/q/logo/khanbank.png', link: 'khanbank://q?qPay_QRcode=inv-1' }]);
    const sent = state.invoices[0];
    assert.equal(sent.invoice_code, 'NOMUNSH_INVOICE');
    assert.equal(sent.sender_invoice_no, first.id);
    assert.equal(sent.invoice_receiver_code, 'terminal');
    assert.equal(sent.amount, 9900);
    assert.equal(sent.callback_url, 'https://api.example.test/payments/qpay/callback?purchase=' + first.id);
    assert.equal(state.tokenCalls, 1);

    // Token is cached across requests.
    const second = await request('/books/two/purchase', 'POST', buyer, 201);
    assert.equal(state.tokenCalls, 1);

    // Unpaid, then paid with the wrong amount: still pending.
    assert.equal((await request('/purchases/' + first.id, 'GET', buyer)).status, 'pending');
    state.payments['inv-1'] = [{ payment_id: 'PAY-1', payment_status: 'PAID', payment_amount: '9000.00', payment_currency: 'MNT', p2p_transactions: [] }];
    assert.equal((await request('/purchases/' + first.id, 'GET', buyer)).status, 'pending');

    // A 401 drops the token, logs in again and retries once.
    state.fail401 = 1;
    assert.equal((await request('/purchases/' + first.id, 'GET', buyer)).status, 'pending');
    assert.equal(state.tokenCalls, 2);

    // Correct payment arrives; callbacks repeat and race. Only one settles it.
    state.payments['inv-1'] = [{ payment_id: 'PAY-1', payment_status: 'PAID', payment_amount: '9900.00', payment_currency: 'MNT',
      p2p_transactions: [{ transaction_bank_code: '050000', account_bank_name: 'Хаан банк' }] }];
    const checksBefore = state.checkCalls;
    await Promise.all([
      request('/payments/qpay/callback?purchase=' + first.id),
      request('/payments/qpay/callback?purchase=' + first.id),
      request('/payments/qpay/callback?purchase=' + first.id, 'POST'),
      request('/payments/qpay/callback?purchase=' + first.id),
    ]);
    assert.equal(state.checkCalls - checksBefore, 1, 'burst of callbacks collapsed to one check');
    const paid = await request('/purchases/' + first.id, 'GET', buyer);
    assert.equal(paid.status, 'paid');
    assert.equal(paid.bank, 'Хаан банк');
    assert.equal(paid.banks, undefined, 'deep links are only offered while pending');
    const receipt = await request('/purchases/' + first.id + '/receipt', 'GET', buyer);
    assert.equal(receipt.providerTxn, 'PAY-1');
    const stored = await db.collection('purchases').findOne({ _id: first.id });
    const paidAt = stored.paidAt.getTime();
    await new Promise((d) => setTimeout(d, 2100));
    await request('/payments/qpay/callback?purchase=' + first.id);
    assert.equal((await db.collection('purchases').findOne({ _id: first.id })).paidAt.getTime(), paidAt, 'late callback changes nothing');
    assert.equal(await db.collection('libraryEntries').countDocuments({ book: 'one' }), 1);
    assert.equal((await request('/books/one', 'GET', buyer)).locked, undefined);

    // Untrusted callbacks: unknown ids and junk are ignored with 200.
    await request('/payments/qpay/callback?purchase=nope');
    await request('/payments/qpay/callback');

    // Refresh: a token expiring within the 60s margin is refreshed, not re-requested.
    state.ttl = 30;
    state.fail401 = 1;
    await request('/purchases/' + second.id, 'GET', buyer); // new short-lived token
    const logins = state.tokenCalls;
    await request('/purchases/' + second.id, 'GET', buyer); // must refresh
    assert.equal(state.tokenCalls, logins);
    assert.ok(state.refreshCalls >= 1, 'refresh endpoint used');

    // Debug log shows responses but never secrets.
    assert.match(log, /\[qpay\] POST \/v2\/invoice -> 200/);
    assert.match(log, /\[qpay\] POST \/v2\/auth\/token -> 200 .*"access_token":"\*\*\*"/);
    for (const secret of [PASS, ...state.issued, ...state.refreshTokens]) assert.ok(!log.includes(secret), 'secret leaked to log');
  } finally {
    api.kill();
    await stopped;
    server.close();
    assert.match(dbName, /^nom_unsh_qpay_test_[a-f0-9]{32}$/);
    await client.db(dbName).dropDatabase();
    await client.close();
  }
});

test('QPay: startup fails clearly when settings are missing', { timeout: 30000 }, async () => {
  const port = await freePort();
  const api = spawn(process.execPath, ['dist/src/main.js'], {
    cwd: resolve(__dirname, '..'),
    env: { ...process.env, NODE_ENV: 'test', PAYMENT_PROVIDER: 'qpay', QPAY_BASE_URL: '', QPAY_USERNAME: '', QPAY_PASSWORD: '',
      QPAY_INVOICE_CODE: '', MONGODB_URI: 'mongodb://127.0.0.1:27017', MONGODB_DB: 'nom_unsh_unused_' + randomUUID().slice(0, 8),
      HOST: '127.0.0.1', PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  api.stdout.on('data', (c) => (out += c));
  api.stderr.on('data', (c) => (out += c));
  const [code] = await once(api, 'exit');
  assert.notEqual(code, 0);
  assert.match(out, /PAYMENT_PROVIDER=qpay needs QPAY_BASE_URL, QPAY_USERNAME, QPAY_PASSWORD, QPAY_INVOICE_CODE/);
});

test('QPay: token expiry as Unix timestamp or seconds; long log strings shortened', () => {
  const { readToken } = require('../dist/src/payments/qpay.schema.js');
  const { redact } = require('../dist/src/payments/qpay.provider.js');
  const now = 1796860000_000;
  // Sandbox sends a Unix timestamp later than now.
  const abs = readToken({ access_token: 'a', expires_in: 1796921473, refresh_expires_in: 1796921473 }, now);
  assert.equal(abs.accessExpires, 1796921473_000);
  assert.equal(abs.refreshExpires, 1796921473_000);
  // A value smaller than now is a number of seconds.
  assert.equal(readToken({ access_token: 'a', expires_in: 3600 }, now).accessExpires, now + 3600_000);
  const logged = redact({ qr_image: 'x'.repeat(10000), qr_text: 'short', access_token: 't' });
  assert.match(logged.qr_image, /…\(10000 chars\)$/);
  assert.equal(logged.qr_text, 'short');
  assert.equal(logged.access_token, '***');
});

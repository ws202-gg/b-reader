// Emailed receipts against a fake SMTP server on 127.0.0.1. Never sends real mail.
// Uses unique temporary databases on a LOCAL MongoDB and drops them afterwards.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { randomUUID, createHash } = require('node:crypto');
const net = require('node:net');
const { MongoClient } = require('mongodb');
const { resolve } = require('node:path');

const pair = (s) => ({ mn: s, en: s });
const SENDER = 'sender@example.test', SMTP_PASS = 'SMTP-SECRET-PASS-123';
const sleep = (ms) => new Promise((d) => setTimeout(d, ms));

/** Minimal SMTP: EHLO, AUTH PLAIN/LOGIN, MAIL, RCPT, DATA. `fail` makes AUTH or DATA refuse. */
function fakeSmtp() {
  const state = { messages: [], fail: null, auths: [] };
  const server = net.createServer((socket) => {
    const reply = (line) => socket.write(line + '\r\n');
    let buffer = '', data = null, mail = {}, step = null;
    reply('220 fake.smtp.test ESMTP');
    socket.on('data', (chunk) => {
      buffer += chunk.toString('latin1');
      let i;
      while ((i = buffer.indexOf('\r\n')) >= 0) {
        const line = buffer.slice(0, i);
        buffer = buffer.slice(i + 2);
        if (data !== null) {
          if (line === '.') {
            if (state.fail === 'data') reply('554 5.7.0 Message rejected');
            else { state.messages.push({ ...mail, data: data.join('\r\n') }); reply('250 2.0.0 queued'); }
            data = null;
            mail = {};
          } else data.push(line.startsWith('..') ? line.slice(1) : line);
          continue;
        }
        const credentials = (user, pass) => {
          state.auths.push(user);
          if (state.fail === 'auth' || user !== SENDER || pass !== SMTP_PASS) reply('535 5.7.8 Username and Password not accepted');
          else reply('235 2.7.0 Accepted');
        };
        if (step === 'login-user') { step = { user: Buffer.from(line, 'base64').toString() }; reply('334 UGFzc3dvcmQ6'); continue; }
        if (step?.user) { credentials(step.user, Buffer.from(line, 'base64').toString()); step = null; continue; }
        const [verb] = line.split(' ');
        switch (verb.toUpperCase()) {
          case 'EHLO': reply('250-fake.smtp.test'); reply('250-AUTH PLAIN LOGIN'); reply('250 8BITMIME'); break;
          case 'AUTH': {
            const [, method, initial] = line.split(' ');
            if (method.toUpperCase() === 'PLAIN') {
              const [, user, pass] = Buffer.from(initial, 'base64').toString().split('\0');
              credentials(user, pass);
            } else { step = 'login-user'; reply('334 VXNlcm5hbWU6'); }
            break;
          }
          case 'MAIL': mail.from = /<(.*)>/.exec(line)[1]; reply('250 OK'); break;
          case 'RCPT': (mail.to ??= []).push(/<(.*)>/.exec(line)[1]); reply('250 OK'); break;
          case 'DATA': data = []; reply('354 Go ahead'); break;
          case 'QUIT': reply('221 Bye'); socket.end(); break;
          default: reply('250 OK');
        }
      }
    });
    socket.on('error', () => {});
  });
  return { server, state };
}

async function freePort() {
  const s = net.createServer();
  s.listen(0, '127.0.0.1');
  await once(s, 'listening');
  const port = s.address().port;
  await new Promise((d) => s.close(d));
  return port;
}

async function setup(env) {
  const uri = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017';
  assert.match(uri, /^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/, 'Email tests only run on a local MongoDB');
  const dbName = 'nom_unsh_email_test_' + randomUUID().replaceAll('-', '');
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 8000 });
  await client.connect();
  const db = client.db(dbName);
  const book = (id) => ({ _id: id, owner: 'catalog', title: pair('Өгөөмөр ' + id), author: pair('Л. Саран'), source: 'manuscript',
    art: 1, published: true, approvalStatus: 'approved', publishedAt: 1, price: 8500, version: 0 });
  await db.collection('books').insertMany(['one', 'two', 'three'].map(book));
  const port = await freePort();
  const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(EMAIL_PROVIDER|SMTP_|RESEND_|AUTH_FROM_EMAIL)/.test(k)));
  const api = spawn(process.execPath, ['dist/src/main.js'], {
    cwd: resolve(__dirname, '..'),
    env: { ...clean, NODE_ENV: 'test', AUTH_DELIVERY: 'terminal', MONGODB_DB: dbName, MONGODB_URI: uri,
      HOST: '127.0.0.1', PORT: String(port), PAYMENT_PROVIDER: 'mock', ...env },
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  });
  const stopped = once(api, 'exit');
  let ready = false, log = '';
  api.on('message', (m) => { if (m?.type === 'api-ready') ready = true; });
  api.stdout.on('data', (c) => (log += c));
  api.stderr.on('data', (c) => (log += c));
  for (let i = 0; i < 160 && !ready; i++) await sleep(75);
  assert.ok(ready, 'API started');
  const base = 'http://127.0.0.1:' + port;
  async function request(path, method = 'GET', token, status = 200, body) {
    const r = await fetch(base + path, { method,
      headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body && JSON.stringify(body) });
    assert.equal(r.status, status, method + ' ' + path);
    return r.json();
  }
  async function user(email) {
    const token = (await request('/sessions', 'POST', null, 201)).token;
    if (email) {
      const hash = createHash('sha256').update(token).digest('hex');
      await db.collection('users').updateOne({ tokenHash: hash }, { $set: {
        account: { email, phone: '+976' + Math.floor(10000000 + Math.random() * 8e7), realm: 'preview', createdAt: new Date() },
        sessions: [{ hash, expires: new Date(Date.now() + 600000) }],
      } });
    }
    return token;
  }
  /** A paid mock purchase: mock invoices count as paid 10s after creation. */
  async function bought(token, bookId) {
    const p = await request(`/books/${bookId}/purchase`, 'POST', token, 201);
    await db.collection('purchases').updateOne({ _id: p.id }, { $set: { createdAt: new Date(Date.now() - 20_000) } });
    assert.equal((await request('/purchases/' + p.id, 'GET', token)).status, 'paid');
    return p.id;
  }
  async function close() {
    api.kill();
    await stopped;
    assert.match(dbName, /^nom_unsh_email_test_[a-f0-9]{32}$/);
    await client.db(dbName).dropDatabase();
    await client.close();
  }
  return { db, base, request, user, bought, close, log: () => log };
}

/** Body of the MIME part with this content type, decoded. */
function part(data, type) {
  const at = data.indexOf('Content-Type: ' + type);
  assert.ok(at >= 0, 'has ' + type);
  const head = data.slice(at, data.indexOf('\r\n\r\n', at));
  const body = data.slice(data.indexOf('\r\n\r\n', at) + 4, data.indexOf('\r\n--', at));
  if (/base64/i.test(head)) return Buffer.from(body.replace(/\s/g, ''), 'base64');
  if (/quoted-printable/i.test(head))
    return Buffer.from(body.replace(/=\r\n/g, '').replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))), 'latin1');
  return Buffer.from(body, 'latin1');
}

test('receipt email: owner-only, paid-only, HTML + PDF, once a minute, failures change nothing, no secrets in logs', { timeout: 90000 }, async () => {
  const { server, state } = fakeSmtp();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const t = await setup({ EMAIL_PROVIDER: 'smtp', SMTP_HOST: '127.0.0.1', SMTP_PORT: String(server.address().port),
    SMTP_USER: SENDER, SMTP_PASS });
  try {
    const reader = await t.user('reader@example.test'), other = await t.user('other@example.test'), guest = await t.user();
    const id = await t.bought(reader, 'one');

    // Only the owner, only paid purchases, only accounts with an email.
    await t.request(`/purchases/${id}/receipt/email`, 'POST', other, 404);
    const pending = await t.request('/books/two/purchase', 'POST', reader, 201);
    await t.request(`/purchases/${pending.id}/receipt/email`, 'POST', reader, 404);
    const guestId = await t.bought(guest, 'three');
    await t.request(`/purchases/${guestId}/receipt/email`, 'POST', guest, 400);
    assert.equal(state.messages.length, 0);

    // Sent from SMTP_USER to the registered address, with the PDF attached.
    const sent = await t.request(`/purchases/${id}/receipt/email`, 'POST', reader, 200, { lang: 'mn' });
    assert.equal(sent.to, 'reader@example.test');
    assert.equal(state.messages.length, 1);
    const [mail] = state.messages;
    assert.equal(mail.from, SENDER);
    assert.deepEqual(mail.to, ['reader@example.test']);
    assert.match(mail.data, /^From: "?Nom Unsh"? <sender@example\.test>/m);
    const receiptNo = (await t.db.collection('purchases').findOne({ _id: id })).receiptNo;
    assert.match(mail.data, new RegExp(`filename="?${receiptNo}\\.pdf"?`));
    const html = part(mail.data, 'text/html').toString('utf8');
    assert.ok(html.includes('ТӨЛБӨРИЙН БАРИМТ') && html.includes('Өгөөмөр one') && html.includes('8,500₮'));
    assert.ok(part(mail.data, 'text/plain').toString('utf8').includes('Нийт төлсөн: 8,500₮'));
    const pdf = part(mail.data, 'application/pdf');
    assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
    assert.match(pdf.toString('latin1'), /\/BaseFont \/[A-Z]+\+Roboto-Regular/);

    // Once a minute per receipt.
    await t.request(`/purchases/${id}/receipt/email`, 'POST', reader, 429);
    assert.equal(state.messages.length, 1);
    await t.db.collection('purchases').updateOne({ _id: id }, { $set: { receiptEmailedAt: new Date(Date.now() - 61_000) } });
    await t.request(`/purchases/${id}/receipt/email`, 'POST', reader, 200, { lang: 'en' });
    assert.equal(state.messages.length, 2);
    assert.ok(part(state.messages[1].data, 'text/html').toString('utf8').includes('PAYMENT RECEIPT'));

    // The server refuses the message: 502, the purchase stays paid, and the reader may retry at once.
    const second = await t.bought(reader, 'two');
    state.fail = 'data';
    await t.request(`/purchases/${second}/receipt/email`, 'POST', reader, 502);
    let row = await t.db.collection('purchases').findOne({ _id: second });
    assert.equal(row.status, 'paid');
    assert.equal(row.receiptEmailedAt, undefined, 'failed send does not use up the minute');
    // Wrong password: same, and nothing secret is printed.
    state.fail = 'auth';
    await t.request(`/purchases/${second}/receipt/email`, 'POST', reader, 502);
    state.fail = null;
    await t.request(`/purchases/${second}/receipt/email`, 'POST', reader, 200);
    row = await t.db.collection('purchases').findOne({ _id: second });
    assert.equal(row.status, 'paid');
    assert.ok(row.receiptEmailedAt);

    const log = t.log();
    assert.match(log, /\[email\] receipt NU-\S+ not sent: SMTP send failed \(EMESSAGE 554\)/);
    assert.match(log, /\[email\] receipt NU-\S+ not sent: SMTP send failed \(EAUTH 535\)/);
    const plain = Buffer.from('\0' + SENDER + '\0' + SMTP_PASS).toString('base64');
    for (const secret of [SMTP_PASS, plain, Buffer.from(SMTP_PASS).toString('base64')])
      assert.ok(!log.includes(secret), 'SMTP password leaked to the log');
  } finally {
    await t.close();
    server.close();
  }
});

test('receipt email: three taps at the same moment send one email', { timeout: 60000 }, async () => {
  const { server, state } = fakeSmtp();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const t = await setup({ EMAIL_PROVIDER: 'smtp', SMTP_HOST: '127.0.0.1', SMTP_PORT: String(server.address().port),
    SMTP_USER: SENDER, SMTP_PASS });
  try {
    const reader = await t.user('reader@example.test');
    const id = await t.bought(reader, 'one');
    const statuses = await Promise.all([1, 2, 3].map(() =>
      fetch(`${t.base}/purchases/${id}/receipt/email`, { method: 'POST', headers: { Authorization: 'Bearer ' + reader } }).then((r) => r.status)));
    assert.deepEqual(statuses.sort(), [200, 429, 429]);
    assert.equal(state.messages.length, 1, 'exactly one email');
  } finally {
    await t.close();
    server.close();
  }
});

test('receipt email: without EMAIL_PROVIDER, or with it half set, the server runs and answers 503', { timeout: 60000 }, async () => {
  for (const env of [{}, { EMAIL_PROVIDER: 'smtp', SMTP_HOST: 'smtp.example.test', SMTP_PORT: '465', SMTP_USER: SENDER }]) {
    const t = await setup(env);
    try {
      const reader = await t.user('reader@example.test');
      const id = await t.bought(reader, 'one');
      await t.request(`/purchases/${id}/receipt/email`, 'POST', reader, 503);
      assert.equal((await t.request(`/purchases/${id}`, 'GET', reader)).status, 'paid');
      if (env.EMAIL_PROVIDER) assert.match(t.log(), /EMAIL_PROVIDER=smtp needs SMTP_PASS; emailed receipts are off/);
    } finally {
      await t.close();
    }
  }
});

test('SMTP port 465 is TLS from the start; receipt PDF maps Mongolian Cyrillic', async () => {
  const { selectEmailProvider } = require('../dist/src/email/select.js');
  const { receiptPdf, formatDateTime } = require('../dist/src/payments/receipt.document.js');
  const smtp = (port) => selectEmailProvider({ EMAIL_PROVIDER: 'smtp', SMTP_HOST: 'smtp.gmail.com', SMTP_PORT: port,
    SMTP_USER: SENDER, SMTP_PASS }, () => {});
  assert.equal(smtp('465').transport.options.secure, true);
  assert.equal(smtp('587').transport.options.secure, false);
  assert.equal(selectEmailProvider({}, () => {}), null);
  const warnings = [];
  assert.equal(selectEmailProvider({ EMAIL_PROVIDER: 'smtp', SMTP_HOST: 'h', SMTP_PORT: '465', SMTP_PASS }, (l) => warnings.push(l)), null);
  assert.ok(warnings.every((l) => !l.includes(SMTP_PASS)));

  // Uncompressed so the font's ToUnicode map is readable: every letter must map to a real glyph.
  const r = { receiptNo: 'NU-20261210-0001', paidAt: Date.UTC(2026, 11, 9, 6, 32), buyer: 'reader', provider: 'qpay', bank: 'Хаан банк',
    book: { id: 'b', title: { mn: 'Өгөөмөр үүрийн гэгээ', en: 'Dawn' }, author: { mn: 'Л. Саран', en: 'L. Saran' }, source: 'manuscript' },
    quantity: 1, amount: 8500, vat: { net: 7727, tax: 773, rate: 0.1 } };
  const text = (await receiptPdf(r, 'mn', { compress: false })).toString('latin1');
  const mapped = new Set([...text.matchAll(/<([0-9a-f]{4})>/g)].map((m) => String.fromCharCode(parseInt(m[1], 16))));
  for (const ch of 'ТӨЛБӨРИЙН БАРИМТ Өгөөмөр үүрийн НӨАТ-гүй дүн Нийт төлсөн ₮'.replace(/\s/g, ''))
    assert.ok(mapped.has(ch), 'PDF font maps ' + ch);
  assert.equal(formatDateTime(Date.UTC(2026, 11, 9, 6, 32)), '2026.12.09 14:32', 'Ulaanbaatar time');
});

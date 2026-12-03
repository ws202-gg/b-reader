// End-to-end checks always use a randomly named temporary database.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { randomUUID, createHash } = require('node:crypto');
const { createServer } = require('node:net');
const { MongoClient } = require('mongodb');
const { resolve } = require('node:path');

test('book lifecycle, private access, file import, preferences and occupied-port shutdown', { timeout: 120000 }, async () => {
  const dbName = 'nom_unsh_books_test_' + randomUUID().replaceAll('-', '');
  const uri = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017';
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 8000 });
  await client.connect();
  const socket = createServer();
  socket.listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const port = socket.address().port;
  await new Promise(done => socket.close(done));
  const env = { ...process.env, NODE_ENV: 'test', AUTH_DELIVERY: 'terminal',
    MONGODB_URI: uri, MONGODB_DB: dbName, HOST: '127.0.0.1', PORT: String(port) };
  const api = spawn(process.execPath, ['dist/src/main.js'], {
    cwd: resolve(__dirname, '..'), env, stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  });
  api.stdout.resume(); api.stderr.resume();
  const stopped = once(api, 'exit');
  const root = 'http://127.0.0.1:' + port;
  async function request(path, method = 'GET', body, token, expected = 200, raw = false, extra = {}) {
    const form = body instanceof FormData;
    const response = await fetch(root + path, { method, signal: AbortSignal.timeout(15000),
      headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...(body && !form ? { 'Content-Type': 'application/json' } : {}), ...extra },
      body: body === undefined ? undefined : form ? body : JSON.stringify(body),
    });
    assert.equal(response.status, expected, method + ' ' + path.replace(/\/files\/.*/, '/files/[ticket]'));
    return raw ? response : response.json();
  }
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Test API startup timeout')), 20000);
      api.on('message', msg => { if (msg?.type === 'api-ready') { clearTimeout(timer); resolve(); } });
      api.once('exit', () => { clearTimeout(timer); reject(new Error('Test API exited')); });
    });
    const owner = (await request('/sessions', 'POST', {}, null, 201)).token;
    const reader = (await request('/sessions', 'POST', {}, null, 201)).token;
    const db = client.db(dbName);
    const rights = { rights: true, basis: 'author', note: 'Original work created for this integration test.' };
    const admin = (await request('/sessions', 'POST', {}, null, 201)).token;
    async function verifyAccount(token, email, role) {
      const hash = createHash('sha256').update(token).digest('hex');
      await db.collection('users').updateOne({ tokenHash: hash }, { $set: {
        account: { email, phone: role ? '+97688880002' : '+97688880001', realm: 'preview', role, createdAt: new Date() },
        sessions: [{ hash, expires: new Date(Date.now() + 60000) }],
      } });
    }
    await verifyAccount(owner, 'author@example.test');
    await verifyAccount(admin, 'admin@example.test', 'admin');
    async function decision(id, decision = 'approve', expected = 200, overrides = {}) {
      const detail = await request('/management/books/' + id, 'GET', undefined, admin);
      return request('/management/books/' + id + '/decision', 'PUT', {
        requestId: detail.requestId, decision, rightsVerified: true, note: 'Verified original test content and sharing permission.', ...overrides,
      }, admin, expected);
    }
    const starterId = randomUUID();
    await db.collection('books').insertOne({
      _id: starterId, owner: 'catalog', starter: true, version: 0, source: 'manuscript', art: 1,
      title: { mn: 'Каталог', en: 'Catalog' }, author: { mn: 'Зохиогч', en: 'Author' }, published: true,
    });
    assert.deepEqual(await request('/catalog/latest', 'GET', undefined, reader), [], 'Legacy public books need explicit review');
    await decision(starterId);
    assert.deepEqual(await request('/me/library', 'GET', undefined, reader), []);
    const catalog = await request('/catalog/latest', 'GET', undefined, reader);
    assert.equal(catalog[0].saved, false, 'Catalog titles are not automatically saved');
    await request('/me/library/' + starterId, 'PUT', {}, reader);
    assert.equal((await request('/me/library', 'GET', undefined, reader)).length, 1);

    const draft = await request('/books', 'POST', { title: '', author: 'Test Author' }, owner, 201);
    await request('/books/' + draft.id, 'GET', undefined, reader, 404);
    const data = { title: 'Тест ном', author: 'Зохиогч', chapter: 'Оршил', text: 'Оршил.\n## Хоёрдугаар бүлэг\nТөгсгөл.', version: 0 };
    const edited = await request('/books/' + draft.id + '/draft', 'PATCH', data, owner);
    assert.equal(edited.chapter.version, 1);
    await request('/books/' + draft.id + '/draft', 'PATCH', data, owner, 409);
    await request('/books/' + draft.id + '/publish', 'POST', { rights: false }, owner, 400);
    const submitted = await request('/books/' + draft.id + '/publish', 'POST', rights, owner, 201);
    assert.equal(submitted.published, false); assert.equal(submitted.approvalStatus, 'pending');
    assert.deepEqual(await request('/books?q=' + encodeURIComponent('Тест'), 'GET', undefined, reader), []);
    await request('/books/' + draft.id, 'GET', undefined, reader, 404);
    await request('/books/' + draft.id + '/draft', 'PATCH', { ...data, version: submitted.chapter.version }, owner, 409);
    await request('/management/books/' + draft.id + '/decision', 'PUT', {}, reader, 403);
    await decision(draft.id, 'approve', 400, { rightsVerified: false });
    const staleRequest = await request('/management/books/' + draft.id, 'GET', undefined, admin);
    await decision(draft.id, 'reject');
    assert.equal((await request('/books/' + draft.id, 'GET', undefined, owner)).approvalStatus, 'rejected');
    await request('/books/' + draft.id + '/publish', 'POST', rights, owner, 201);
    await decision(draft.id, 'approve', 409, { requestId: staleRequest.requestId });
    await decision(draft.id);
    await decision(draft.id, 'approve', 409);
    assert.equal((await request('/books?q=' + encodeURIComponent('Тест'), 'GET', undefined, reader))[0].id, draft.id);
    await request('/books/' + draft.id + '/draft', 'PATCH', { ...data, version: 1 }, reader, 404);
    await request('/me/library/' + draft.id + '/favorite', 'PUT', { favorite: true }, reader);
    await request('/me/library/' + draft.id + '/progress', 'PUT', { progress: 50 }, reader);
    await request('/me/library/' + draft.id + '/bookmark', 'PUT', { position: 50 }, reader);
    await request('/me/library/' + draft.id + '/progress', 'PUT', { progress: 101 }, reader, 400);
    const reopened = await request('/books/' + draft.id, 'GET', undefined, reader);
    assert.equal(reopened.progress, 50); assert.equal(reopened.bookmark, 50); assert.equal(reopened.favorite, true);
    assert.equal((await request('/books/' + draft.id, 'GET', undefined, owner)).progress, 0);
    await request('/books/' + draft.id + '/reviews', 'PUT', { stars: 4, text: 'Уншиж шалгав.' }, reader);
    assert.equal((await request('/books/' + draft.id, 'GET', undefined, reader)).rating, 4);
    await request('/management/overview', 'GET', undefined, reader, 403);

    const preferences = { theme: 'editorial', mode: 'dark', lang: 'mn', size: 20, spacing: 1.6, accentColor: '#3979d6' };
    await request('/me/preferences', 'PUT', preferences, reader);
    const saved = (await request('/me/preferences', 'GET', undefined, reader)).preferences;
    assert.equal(saved.mode, 'dark'); assert.equal(saved.font, 'serif'); assert.equal(saved.accentColor, '#3979d6');
    await request('/me/preferences', 'PUT', { ...preferences, accentColor: 'broken' }, reader, 400);
    const { accentColor, ...defaults } = preferences;
    await request('/me/preferences', 'PUT', { ...defaults, mode: 'system' }, reader);
    assert.equal((await request('/me/preferences', 'GET', undefined, reader)).preferences.accentColor, undefined);

    const pdf = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\n%%EOF\n');
    const form = new FormData();
    form.append('title', 'Private PDF'); form.append('author', '');
    form.append('file', new Blob([pdf], { type: 'application/pdf' }), 'sample.pdf');
    const imported = await request('/books/import', 'POST', form, owner, 201);
    assert.equal(imported.source, 'pdf');
    assert.equal(await db.collection('bookFiles.files').countDocuments(), 1);
    await request('/books/' + imported.id + '/file-ticket', 'POST', {}, reader, 404);
    const privateTicket = await request('/books/' + imported.id + '/file-ticket', 'POST', {}, owner, 201);
    const file = await request(privateTicket.path, 'GET', undefined, null, 200, true);
    assert.deepEqual(Buffer.from(await file.arrayBuffer()), pdf);
    const range = await request(privateTicket.path, 'GET', undefined, null, 206, true, { Range: 'bytes=0-4' });
    assert.equal(await range.text(), '%PDF-');
    await request('/books/' + imported.id + '/publish', 'POST', rights, owner, 201);
    await request('/books/' + imported.id + '/file-ticket', 'POST', {}, reader, 404);
    const reviewTicket = await request('/management/books/' + imported.id + '/file-ticket', 'POST', {}, admin, 201);
    await request(reviewTicket.path, 'GET', undefined, null, 200, true);
    await decision(imported.id);
    await request('/management/books/' + imported.id + '/visibility', 'PUT', { hidden: true }, admin);
    await request('/books/' + imported.id + '/file-ticket', 'POST', {}, reader, 404);
    await request('/management/books/' + imported.id + '/visibility', 'PUT', { hidden: false }, admin);
    const publicTicket = await request('/books/' + imported.id + '/file-ticket', 'POST', {}, reader, 201);
    await request('/books/' + imported.id + '/unpublish', 'POST', {}, owner, 201);
    await request(publicTicket.path, 'GET', undefined, null, 404);
    await request(reviewTicket.path, 'GET', undefined, null, 404);
    const guestDraft = await request('/books', 'POST', { title: 'Guest', author: 'Guest' }, reader, 201);
    await request('/books/' + guestDraft.id + '/publish', 'POST', rights, reader, 403);
    await request('/management/books/' + guestDraft.id, 'GET', undefined, admin, 404);
    // Stable pagination and literal, case-insensitive title/author matching.
    await db.collection('books').insertMany(Array.from({ length: 45 }, (_, i) => ({
      _id: 'page-' + String(i).padStart(3, '0'), owner: 'catalog', version: 0, source: 'manuscript', art: 0,
      title: { mn: 'Page.' + i, en: 'Page.' + i }, author: { mn: 'Test', en: 'Test' }, published: true, approvalStatus: 'approved',
    })));
    const page1 = await request('/books?q=page.&offset=0', 'GET', undefined, reader);
    const page2 = await request('/books?q=page.&offset=40', 'GET', undefined, reader);
    assert.equal(page1.length, 40); assert.equal(page2.length, 5);
    assert.equal(new Set([...page1, ...page2].map(b => b.id)).size, 45);
    assert.deepEqual(await request('/books?q=Page.*', 'GET', undefined, reader), []);
    await request('/books?offset=-1', 'GET', undefined, reader, 400);
    const invalid = new FormData();
    invalid.append('title', 'Invalid'); invalid.append('file', new Blob(['not a pdf']), 'bad.pdf');
    await request('/books/import', 'POST', invalid, owner, 400);
    await request('/books/' + draft.id + '/unpublish', 'POST', {}, owner, 201);
    await request('/books/' + draft.id, 'GET', undefined, reader, 404);
    assert.ok(!(await request('/me/library', 'GET', undefined, reader)).some(b => b.id === draft.id));

    const duplicate = spawn(process.execPath, ['dist/src/main.js'], {
      cwd: resolve(__dirname, '..'), env, stdio: 'ignore',
    });
    let timer;
    try {
      const [code] = await Promise.race([
        once(duplicate, 'exit'),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Occupied API left a process running')), 20000); }),
      ]);
      assert.equal(code, 1);
    } finally { clearTimeout(timer); if (duplicate.exitCode === null) duplicate.kill(); }
  } finally {
    api.kill();
    await stopped;
    assert.match(dbName, /^nom_unsh_books_test_[a-f0-9]{32}$/);
    await client.db(dbName).dropDatabase();
    await client.close();
  }
});

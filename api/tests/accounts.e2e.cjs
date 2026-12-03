// Uses a unique temporary database. Preview codes never leave the child process.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');
const { createServer } = require('node:net');
const { MongoClient } = require('mongodb');
const { resolve } = require('node:path');

test(
  'register a legacy guest, verify both codes, log in on another device and revoke only that session',
  { timeout: 90000 },
  async () => {
    const dbName = 'nom_unsh_auth_test_' + randomUUID().replaceAll('-', '');
    const uri = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017';
    const client = new MongoClient(uri, { serverSelectionTimeoutMS: 8000 });
    await client.connect();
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
        MONGODB_DB: dbName,
        MONGODB_URI: uri,
        HOST: '127.0.0.1',
        PORT: String(port),
      },
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    });
    const stopped = once(api, 'exit');
    let log = '';
    let ready = false;
    api.on('message', message => { if (message?.type === 'api-ready') ready = true; });
    api.stdout.on('data', (chunk) => (log += chunk.toString()));
    api.stderr.resume();
    async function request(path, method = 'GET', body, token, status = 200) {
      const answer = await fetch('http://127.0.0.1:' + port + path, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: 'Bearer ' + token } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      assert.equal(answer.status, status, method + ' ' + path);
      return answer.json();
    }
    try {
      let started = false;
      for (let i = 0; i < 120; i++) {
        if (ready) {
          started = true;
          break;
        }
        await new Promise((done) => setTimeout(done, 75));
      }
      assert.ok(started, 'API started');
      const guest = (await request('/sessions', 'POST', {}, null, 201)).token;
      const draft = await request(
        '/books',
        'POST',
        { title: 'Private notebook', author: 'Reader' },
        guest,
        201,
      );
      const credentials = {
        email: 'Reader@Example.test',
        phone: '+976 8888 0001',
        password: 'Read2026',
      };
      // The minimum must work through registration AND subsequent login.
      await request('/auth/register', 'POST', { ...credentials, password: 'Read202' }, guest, 400);
      await request('/auth/register', 'POST', { ...credentials, password: 'x'.repeat(129) }, guest, 400);
      const challenge = await request(
        '/auth/register',
        'POST',
        credentials,
        guest,
        201,
      );
      assert.equal(challenge.preview, true);
      const result = log.match(
        new RegExp(challenge.id + ' \\| email (\\d{6}) \\| SMS (\\d{6})'),
      );
      assert.ok(result, 'Two preview codes delivered');
      const verify = {
        id: challenge.id,
        emailCode: result[1],
        smsCode: result[2],
      };
      await request(
        '/auth/confirm',
        'POST',
        { ...verify, smsCode: '000000' },
        guest,
        400,
      );
      const secondGuest = (await request('/sessions', 'POST', {}, null, 201))
        .token;
      await request('/auth/confirm', 'POST', verify, secondGuest, 400);
      const { token } = await request(
        '/auth/confirm',
        'POST',
        verify,
        guest,
        201,
      );
      await request('/auth/me', 'GET', undefined, guest, 401);
      assert.equal(
        (await request('/auth/me', 'GET', undefined, token)).account.email,
        'reader@example.test',
      );
      assert.equal(
        (await request('/books/' + draft.id, 'GET', undefined, token)).mine,
        true,
      );
      const duplicate = await request('/auth/register', 'POST', credentials, secondGuest, 201);
      assert.equal(typeof duplicate.id, 'string');
      assert.equal(duplicate.preview, true); // No account-existence disclosure.
      await request(
        '/auth/login',
        'POST',
        { identity: credentials.email, password: 'wrong password' },
        null,
        401,
      );
      const phone = (
        await request(
          '/auth/login',
          'POST',
          { identity: '+97688880001', password: credentials.password },
          null,
          201,
        )
      ).token;
      const email = (
        await request(
          '/auth/login',
          'POST',
          { identity: credentials.email, password: credentials.password },
          null,
          201,
        )
      ).token;
      assert.equal(
        (await request('/books/' + draft.id, 'GET', undefined, phone)).mine,
        true,
      );
      await request('/auth/logout', 'POST', {}, phone, 201);
      await request('/auth/me', 'GET', undefined, phone, 401);
      assert.ok((await request('/auth/me', 'GET', undefined, email)).account);
      await request('/books/' + draft.id, 'GET', undefined, secondGuest, 404);
      await request('/management/overview', 'GET', undefined, email, 403);
      await client.db(dbName).collection('users').updateOne(
        { 'account.email': 'reader@example.test' }, { $set: { 'account.role': 'admin' } },
      );
      const overview = await request('/management/overview', 'GET', undefined, email);
      assert.equal(overview.accounts, 1);

    } finally {
      api.kill();
      await stopped;
      assert.match(dbName, /^nom_unsh_auth_test_[a-f0-9]{32}$/);
      await client.db(dbName).dropDatabase();
      await client.close();
    }
  },
);

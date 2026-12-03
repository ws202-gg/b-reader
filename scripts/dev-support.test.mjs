import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { once, EventEmitter } from 'node:events';
import { checkPort, waitForReady } from './dev-support.mjs';

test('startup reports occupied ports and does not stop the existing server', async () => {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = server.address().port;
  try {
    await assert.rejects(checkPort(port, '127.0.0.1', 'API'), /previous npm start/);
    assert.equal(server.listening, true);
  } finally { await new Promise(resolve => server.close(resolve)); }
  await checkPort(port, '127.0.0.1', 'API');
  await assert.rejects(checkPort(0, '127.0.0.1', 'API'), /invalid port/);
});
test('Expo readiness waits for the API and handles failed startup', async () => {
  const child = new EventEmitter();
  const ready = waitForReady(child, 100);
  child.emit('message', { type: 'api-ready' });
  await ready;
  assert.equal(child.listenerCount('exit'), 0);
  const failed = waitForReady(child, 100);
  child.emit('exit', 1);
  await assert.rejects(failed, /stopped before/);
  await assert.rejects(waitForReady(child, 10), /timed out/);
});

import { createServer } from 'node:net';

export async function checkPort(port, host, label) {
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error(label + ': invalid port.');
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once('error', () => reject(new Error(
      label + ' port ' + port + ' is unavailable. Stop the previous npm start / npm run dev with Ctrl+C, then retry.',
    )));
    server.listen({ port, host, exclusive: true }, resolve);
  });
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
}

export function waitForReady(child, timeout = 20000) {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timer);
      child.off('message', ready);
      child.off('exit', exit);
      child.off('error', error);
    };
    const ready = message => {
      if (message?.type !== 'api-ready') return;
      cleanup();
      resolve();
    };
    const exit = () => { cleanup(); reject(new Error('API stopped before it was ready.')); };
    const error = error => { cleanup(); reject(error); };
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error('API startup timed out. Check MongoDB and API configuration.'));
    }, timeout);
    child.on('message', ready);
    child.once('exit', exit);
    child.once('error', error);
  });
}

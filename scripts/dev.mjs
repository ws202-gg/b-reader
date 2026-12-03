import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { once } from 'node:events';
import { checkPort, waitForReady } from './dev-support.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const phone = process.argv.includes('--phone');
const children = new Set();
let stopping = false;
function start(args, dir, env = {}, ipc = false) {
  const child = spawn(process.execPath, args, {
    cwd: resolve(root, dir),
    stdio: ipc ? ['inherit', 'inherit', 'inherit', 'ipc'] : 'inherit',
    env: { ...process.env, ...env },
  });
  children.add(child);
  child.once('close', () => children.delete(child));
  child.on('error', error => {
    console.error(error.message);
    stop(1);
  });
  return child;
}
function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) child.kill('SIGTERM');
}
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));

async function main() {
  let fileEnv = {};
  try { fileEnv = parseEnv(readFileSync(resolve(root, 'api/.env'), 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  const apiPort = Number(process.env.PORT || fileEnv.PORT || 4317);
  const host = phone ? '0.0.0.0' : process.env.HOST || fileEnv.HOST || '127.0.0.1';
  // Reserve no ports and kill no existing process. Fail before starting either server.
  await checkPort(apiPort, host, 'API');
  await checkPort(8081, '0.0.0.0', 'Expo');
  const build = start(['node_modules/typescript/bin/tsc'], 'api');
  const [code] = await once(build, 'close');
  if (code !== 0 || stopping) return stop(code ?? 1);
  const api = start(
    ['--env-file-if-exists=.env', 'dist/src/main.js', '--local-development'],
    'api', { HOST: host, PORT: String(apiPort) }, true,
  );
  api.once('exit', code => stop(code ?? 1));
  await waitForReady(api);
  if (stopping) return;
  const expo = start(
    ['node_modules/expo/bin/cli', 'start', '--port', '8081', ...(phone ? ['--lan'] : ['--web', '--localhost'])],
    'nom-unsh', { EXPO_PUBLIC_API_PORT: String(apiPort) },
  );
  expo.once('exit', code => stop(code ?? 0));
}
main().catch(error => {
  console.error(error.message);
  stop(1);
});

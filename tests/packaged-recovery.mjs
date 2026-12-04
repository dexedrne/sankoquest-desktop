import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, open, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const [executable, ...args] = process.argv.slice(2);
assert.ok(executable, 'Pass the path to the packaged desktop executable.');
const profile = await mkdtemp(join(tmpdir(), 'sanko-recovery-'));
const appProfile = /^wine(?:64)?$/.test(basename(executable))
  ? 'Z:' + profile.replaceAll('/', '\\') : profile;
const appLog = await open(join(profile, 'launch.log'), 'w+');
const child = spawn(executable, [...args, '--user-data-dir=' + appProfile, '--remote-debugging-port=0'],
  { stdio: ['ignore', 'ignore', appLog.fd] });
let launchError;
child.on('error', error => { launchError = error; });
let endpoint;

async function waitFor(description, timeout, check) {
  const deadline = Date.now() + timeout;
  let lastError;
  while (Date.now() < deadline) {
    if (launchError) throw launchError;
    if (child.exitCode !== null || child.signalCode !== null) {
      throw new Error('The packaged app exited while waiting for ' + description + ' (' + (child.signalCode ?? child.exitCode) + ')');
    }
    try {
      const result = await check();
      if (result) return result;
    } catch (error) { lastError = error; }
    await delay(400);
  }
  throw new Error('Timed out waiting for ' + description, { cause: lastError });
}

async function get(path) {
  const response = await fetch(endpoint + path, { signal: AbortSignal.timeout(3000) });
  if (!response.ok) throw new Error('DevTools returned HTTP ' + response.status);
  return response.json();
}

async function request(target, method, params = {}) {
  const socket = new WebSocket(target);
  const signal = AbortSignal.timeout(5000);
  try {
    return await new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      socket.addEventListener('error', () => reject(new Error('DevTools WebSocket failed')), { once: true });
      socket.addEventListener('close', () => reject(new Error('DevTools WebSocket closed')), { once: true });
      socket.addEventListener('open', () => socket.send(JSON.stringify({ id: 1, method, params })), { once: true });
      socket.addEventListener('message', event => {
        const message = JSON.parse(event.data);
        if (message.id !== 1) return;
        if (message.error) reject(new Error(message.error.message));
        else resolve(message.result);
      });
    });
  } finally { socket.close(); }
}

async function evaluate(url, expression) {
  const target = (await get('/json/list')).find(item => item.url === url);
  if (!target) return;
  const result = await request(target.webSocketDebuggerUrl, 'Runtime.evaluate', { expression, returnByValue: true });
  if (result.exceptionDetails) throw new Error('Could not evaluate the test expression');
  return result.result.value;
}

const panel = expression => evaluate('sanko-tools://app/index.html', expression);
const game = expression => evaluate('https://sigma.sankoquest.com/', expression);
const loginVisible = '[...document.querySelectorAll("button")].some(button => button.innerText.trim() === "Log In")';

try {
  endpoint = await waitFor('the local DevTools port', 60000, async () => {
    const port = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0];
    return /^\d+$/.test(port) && 'http://127.0.0.1:' + port;
  });
  await waitFor('the live game login screen', 240000, () => game(loginVisible));
  console.log('Live game login screen loaded.');
  await panel('document.querySelector("#collapse").click()');
  await waitFor('the collapsed sidebar', 15000, () => panel('document.body.classList.contains("collapsed")'));
  await game(`
    window.packagedFreezeMarker = true;
    setTimeout(() => {
      const end = performance.now() + 45000;
      while (performance.now() < end) {}
    }, 200);
  `);
  await waitFor('the game recovery screen', 20000, () =>
    panel('!document.querySelector("#game-recovery").hidden && !document.querySelector("#retry-game").disabled'));
  console.log('Recovery screen appeared. Retrying game.');
  await panel('document.querySelector("#retry-game").click()');
  await waitFor('a fresh game page', 240000, async () =>
    await game(`!window.packagedFreezeMarker && (${loginVisible})`) &&
    await panel('document.querySelector("#game-recovery").hidden'));
  console.log('Packaged app recovered a frozen live game with the sidebar collapsed.');
} catch (error) {
  const buffer = Buffer.alloc(4000);
  const { size } = await appLog.stat();
  const { bytesRead } = await appLog.read(buffer, 0, buffer.length, Math.max(0, size - buffer.length));
  if (bytesRead) console.error(buffer.toString('utf8', 0, bytesRead).trim());
  throw error;
} finally {
  if (endpoint) {
    try { await request((await get('/json/version')).webSocketDebuggerUrl, 'Browser.close'); } catch {}
  }
  if (child.exitCode === null) child.kill();
  await appLog.close();
  await rm(profile, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
}

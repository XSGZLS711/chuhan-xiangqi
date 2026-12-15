// npm run test:compat  (builds, then: node tests/compat.test.mjs)
// The production build (`vite preview`) in Chromium as the harder browsers and lines meet it.
// Old browsers: the functions newer than BROWSER_TARGETS in vite.config.ts are taken away
// before the page runs (WeakRef, which Base UI's dialogs use, among them), and the lobby's 建房,
// 我的's 对局规则 and the AI room's 开始对弈 must open without a page error. A slow line: on a
// first visit at 1.2 Mbps the AI room's engine must be ready before its 20 s run out, which it
// was not while the xiangqi network downloaded alongside it.
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { chromium } from 'playwright';

const failures = [];
let passed = 0;
function check(name, ok, detail = '') {
  if (ok) passed++;
  else failures.push(`${name}${detail ? `：${detail}` : ''}`);
  console.log(
    `${ok ? '✓' : '✗'} ${name}${!ok && detail ? `（${detail}）` : ''}`,
  );
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}
async function startPreview(port) {
  const server = spawn(
    'npx',
    ['vite', 'preview', '--port', String(port), '--strictPort'],
    { stdio: ['ignore', 'pipe', 'pipe'], detached: true },
  );
  let log = '';
  server.stdout.on('data', (chunk) => (log += chunk));
  server.stderr.on('data', (chunk) => (log += chunk));
  const base = `http://localhost:${port}`;
  const stop = () => {
    try {
      process.kill(-server.pid, 'SIGTERM');
    } catch {}
  };
  for (let tries = 0; tries < 240; tries++) {
    if (server.exitCode !== null) break;
    try {
      if ((await fetch(`${base}/api/me`)).ok) return { base, stop };
    } catch {}
    await sleep(250);
  }
  stop();
  throw new Error(`vite preview 没有启动：\n${log}`);
}

/** Runs before the page's own scripts: what Chrome 80 lacks, as far as it can be taken away.
 * The polyfills (web/polyfills.ts) must put back what the pages use. */
function oldBrowser() {
  const remove = [
    [window, 'WeakRef'],
    [window, 'FinalizationRegistry'],
    [window, 'structuredClone'],
    [window, 'AggregateError'],
    [Promise, 'any'],
    [Intl, 'Segmenter'],
    [Element.prototype, 'replaceChildren'],
    [Element.prototype, 'checkVisibility'],
    [Array.prototype, 'at'],
    [Array.prototype, 'findLast'],
    [Array.prototype, 'findLastIndex'],
    [String.prototype, 'at'],
    [String.prototype, 'replaceAll'],
    [Object, 'hasOwn'],
    [AbortSignal, 'timeout'],
    [Crypto.prototype, 'randomUUID'],
  ];
  for (const [owner, key] of remove)
    try {
      delete owner[key];
    } catch {}
}

const VIEWPORT = { width: 390, height: 844 };
const DIALOG = '[role="dialog"], [role="alertdialog"]';

let server, browser;
try {
  server = await startPreview(await freePort());
  const { base } = server;
  browser = await chromium.launch();

  // ── Old browsers: each dialog opens and the page stays ──
  for (const [name, path, open] of [
    [
      '大厅「好友对弈」打开建房',
      '/',
      (page) => page.locator('.lobby-mode-friend').click(),
    ],
    [
      '「我的」打开对局规则',
      '/?me',
      async (page) => {
        await page.locator('.profile-bar button').click();
        await page.locator('.club-settings .profile-row').click();
      },
    ],
    [
      '人机页「开始对弈」',
      '/ai/',
      async (page) => {
        const start = page
          .locator(DIALOG)
          .getByRole('button', { name: '开始对弈' });
        await start.waitFor({ timeout: 30000 });
        await start.click();
      },
    ],
  ]) {
    const context = await browser.newContext({
      viewport: VIEWPORT,
      locale: 'zh-CN',
    });
    const page = await context.newPage();
    await page.addInitScript(oldBrowser);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(base + path, { waitUntil: 'networkidle' });
    await open(page);
    await sleep(800);
    const text = (await page.locator('body').innerText()).trim().length;
    check(
      `老浏览器：${String(name)}，页面没出错也没变白`,
      !errors.length && text > 50,
      errors.join('；') || `页面只剩 ${text} 个字`,
    );
    await context.close();
  }

  // A stale tab can lose a lazily loaded asset when a new release takes over.
  {
    const context = await browser.newContext({
      viewport: VIEWPORT,
      locale: 'zh-CN',
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    const moduleUrl = '**/assets/growth-panel-*.js';
    await page.route(moduleUrl, (route) => route.fulfill({ status: 404 }));
    await page.goto(base + '/');
    await page.locator('.lobby-growth').click();
    const retry = page.locator('.growth-unavailable button');
    await retry.waitFor();
    check(
      '练习模块缺失时仍可通过导航进入个人页',
      await page.locator('.club-me').isVisible(),
    );
    await page.unroute(moduleUrl);
    await retry.click();
    await page.locator('.training-calendar').waitFor();
    check(
      '重试后能加载每日挑战',
      await page.locator('.training-calendar').isVisible(),
    );
    await context.close();
  }

  // A puzzle link also needs a lazy chunk. A failed import stays rejected
  // in this document, so the retry must open a new one at the same URL.
  {
    const context = await browser.newContext({
      viewport: VIEWPORT,
      locale: 'zh-CN',
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    const library = '**/assets/endgames-*.js';
    await page.route(library, (route) => route.fulfill({ status: 404 }));
    await page.goto(base + '/ai/?daily');
    const retry = page.locator('.puzzle-loading button');
    await retry.waitFor();
    await page.unroute(library);
    await retry.click();
    await page.locator('.daily-head').waitFor();
    check(
      '题库加载失败后可重试原来的每日题',
      await page.locator('.chess-board').isVisible(),
    );
    await context.close();
  }

  // ── A slow line: the engine is ready in time ──
  {
    // The service worker saves files on a first visit too; it is left out so the line carries
    // only what the page itself asks for.
    const context = await browser.newContext({
      viewport: VIEWPORT,
      locale: 'zh-CN',
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 150,
      downloadThroughput: (1200 * 1000) / 8,
      uploadThroughput: (750 * 1000) / 8,
    });
    const opened = Date.now();
    await page.goto(base + '/ai/', {
      waitUntil: 'domcontentloaded',
      timeout: 60000,
    });
    const start = page
      .locator(DIALOG)
      .getByRole('button', { name: '开始对弈' });
    const timedOut = page.getByText('引擎加载超时');
    let state = '';
    for (let tries = 0; tries < 60 && !state; tries++) {
      if (await timedOut.count()) state = 'timeout';
      else if (await start.count()) state = 'ready';
      else await sleep(500);
    }
    const seconds = Math.round((Date.now() - opened) / 1000);
    check(
      '1.2 Mbps 第一次打开人机页：棋手在 20 秒限时内准备好',
      state === 'ready',
      state === 'timeout'
        ? `第 ${seconds} 秒报「引擎加载超时」`
        : `${seconds} 秒还没准备好`,
    );
    await context.close();
  }
} finally {
  await browser?.close();
  server?.stop();
}

console.log(`\n${passed} 项通过，${failures.length} 项失败`);
if (failures.length) process.exit(1);

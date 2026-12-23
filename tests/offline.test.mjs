// npm run test:offline  (builds, then: node tests/offline.test.mjs)
// The installable app and its service worker (web/sw.js), in Chromium against the production
// build (`vite preview`). Online it opens /ai/ once, then a friend room and the lobby; then
// the server stops and the browser goes offline, and /ai/ must still load cross-origin
// isolated with a working engine, the lobby must open, and the friend room must say it
// cannot connect rather than show the game it saw, and the language must switch to ones it
// never downloaded online. No /api/ response may ever be saved. Before all that, each page
// must download only the dictionary of the language it opens in.
// Then two deploys, made by changing dist/client in place: the lobby opens from the saved
// copy first, so the first load after a deploy is the old page; the next load must be the
// new one, also when the new worker cannot install (it then comes from the network), and
// after the new worker takes over, a file only the old build had still loads.
// Last, the off switch as a browser that has the worker meets it: once /sw.js is the
// switched-off version, the next page load must remove the worker and its saved files. Only
// dist/client/sw.js is changed for that (the pages of a real off build also stop
// registering it). Every file changed is put back afterwards.
import { spawn } from 'node:child_process';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { chromium } from 'playwright';

const SW_FILE = 'dist/client/sw.js';
const LOBBY_FILE = 'dist/client/index.html';
/** A file of the next deploy, and one the next deploy no longer has: a hashed name changes
 * with its content. */
const NEXT_FILE = '/assets/next-deploy-check.css';
const MISSING_FILE = '/assets/missing-deploy-check.js';
const ENGINE = [
  '/ai/engine-host.js',
  '/ai/engine/stockfish.js',
  '/ai/engine/stockfish.wasm',
  '/ai/engine/stockfish.worker.js',
  '/ai/engine/xiangqi-c07e94a5c7cb.nnue.gz',
];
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
/** The production build on this machine, on `port` (the same port keeps the same origin, and
 * with it the service worker, across restarts). Placeholder Google values in this process's
 * environment let the server start a sign-in, as in tests/layout.test.mjs; they are written
 * nowhere, and Google itself is never reached. */
async function startPreview(port) {
  const server = spawn(
    'npx',
    ['vite', 'preview', '--port', String(port), '--strictPort'],
    {
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: true,
      env: {
        ...process.env,
        CLOUDFLARE_INCLUDE_PROCESS_ENV: 'true',
        GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID || 'offline-check',
        GOOGLE_CLIENT_SECRET:
          process.env.GOOGLE_CLIENT_SECRET || 'offline-check',
      },
    },
  );
  let log = '';
  server.stdout.on('data', (chunk) => (log += chunk));
  server.stderr.on('data', (chunk) => (log += chunk));
  const base = `http://localhost:${port}`;
  const stop = async () => {
    try {
      process.kill(-server.pid, 'SIGTERM');
    } catch {}
    for (let tries = 0; tries < 40; tries++) {
      try {
        await fetch(`${base}/api/me`);
      } catch {
        return;
      }
      await sleep(250);
    }
  };
  for (let tries = 0; tries < 240; tries++) {
    if (server.exitCode !== null) break;
    try {
      if ((await fetch(`${base}/api/me`)).ok) return { base, stop };
    } catch {}
    await sleep(250);
  }
  await stop();
  throw new Error(`vite preview 没有启动：\n${log}`);
}

/** A player talking to the room API directly, as tests/online.test.mjs does. */
function player(base) {
  let cookie = '';
  return async (method, path, body) => {
    const response = await fetch(base + path, {
      method,
      headers: {
        ...(cookie ? { cookie } : {}),
        Origin: base,
        'Sec-Fetch-Site': 'same-origin',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    for (const value of response.headers.getSetCookie()) {
      const pair = value.split(';')[0];
      if (pair.startsWith('chuhan_session=') && !cookie) cookie = pair;
    }
    const text = await response.text();
    if (!response.ok)
      throw new Error(`${method} ${path} → ${response.status} ${text}`);
    return text ? JSON.parse(text) : null;
  };
}

/** Runs in the page: every saved request, by cache, with the isolation headers it carries. */
function savedFiles() {
  return (async () => {
    const all = {};
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      all[name] = [];
      for (const request of await cache.keys()) {
        const response = await cache.match(request);
        all[name].push({
          path: new URL(request.url).pathname + new URL(request.url).search,
          coop: response.headers.get('cross-origin-opener-policy'),
          coep: response.headers.get('cross-origin-embedder-policy'),
        });
      }
    }
    return all;
  })();
}

/** Runs in the page: starts the engine the way lib/ai-engine.ts does, with the network, and
 * searches once. Answers the bestmove line once the engine said it evaluates with the network. */
function engineSearch() {
  return new Promise((resolve, reject) => {
    const worker = new Worker('/ai/engine-host.js');
    const timer = setTimeout(() => reject(new Error('引擎超时')), 30000);
    const done = (fn, value) => {
      clearTimeout(timer);
      worker.terminate();
      fn(value);
    };
    let net = null;
    let ready = false;
    let nnue = false;
    const go = () => {
      if (!net || !ready) return;
      [
        `setoption name EvalFile value ${net}`,
        'setoption name Use NNUE value true',
        'position startpos',
        'go depth 6',
      ].forEach((command) => worker.postMessage(command));
    };
    worker.postMessage({
      type: 'net',
      url: '/ai/engine/xiangqi-c07e94a5c7cb.nnue.gz',
    });
    worker.onerror = (event) => done(reject, new Error(event.message));
    worker.onmessage = ({ data }) => {
      if (data.type === 'error') done(reject, new Error(data.message));
      if (data.type === 'net-failed')
        done(reject, new Error(`网络文件：${data.message}`));
      if (data.type === 'net') {
        net = data.file;
        go();
      }
      if (data.type === 'loaded') worker.postMessage('uci');
      if (data.type !== 'line') return;
      if (data.line === 'uciok')
        [
          'setoption name UCI_Variant value xiangqi',
          'setoption name Use NNUE value false',
          'isready',
        ].forEach((command) => worker.postMessage(command));
      if (data.line === 'readyok') {
        ready = true;
        go();
      }
      if (data.line.startsWith('info string NNUE evaluation using'))
        nnue = true;
      if (data.line.startsWith('bestmove'))
        done(resolve, nnue ? data.line : `没用上网络：${data.line}`);
    };
  });
}

/** What keeps Chrome from offering to install the open page (empty: it can be installed). */
async function installErrors(context, page) {
  const cdp = await context.newCDPSession(page);
  const { installabilityErrors } = await cdp.send(
    'Page.getInstallabilityErrors',
  );
  await cdp.detach();
  return installabilityErrors.map((error) => error.errorId);
}

const apiSaved = (files) =>
  Object.values(files)
    .flat()
    .filter((file) => file.path.startsWith('/api/'))
    .map((file) => file.path);

/** Runs in the page: whether a shell cache holds a note of web/sw.js (`/sw-note/stale/`,
 * the lobby's copy is stale, or `/sw-note/kept`), by cache name. */
function notes(note) {
  return (async () => {
    const found = {};
    for (const name of await caches.keys())
      if (name.startsWith('chuhan-shell-'))
        found[name] = !!(await (await caches.open(name)).match(note));
    return found;
  })();
}

const original = await readFile(SW_FILE, 'utf8');
const originalLobby = await readFile(LOBBY_FILE, 'utf8');
const BUILD = JSON.parse(original.match(/^const BUILD = (\{.*\});$/m)[1]);
const OLD_CACHE = `chuhan-shell-${BUILD.version}`;
const aiPage = await readFile('dist/client/ai/index.html', 'utf8');
/** A lazy part of the app (in neither page's HTML) that the next deploy drops. */
const dropped = BUILD.shell.find(
  (path) =>
    path.startsWith('/assets/') &&
    path.endsWith('.js') &&
    !originalLobby.includes(path) &&
    !aiPage.includes(path),
);
let droppedMoved = false;
const port = await freePort();
let preview = await startPreview(port);
const { base } = preview;
const browser = await chromium.launch();
try {
  // ── The manifest and its icons ──
  const manifestResponse = await fetch(`${base}/manifest.webmanifest`);
  const manifest = await manifestResponse.json();
  check(
    'manifest 可读，类型是 application/manifest+json',
    manifestResponse.ok &&
      manifestResponse.headers
        .get('content-type')
        ?.startsWith('application/manifest+json'),
    manifestResponse.headers.get('content-type') ?? '',
  );
  check(
    'manifest 满足安装条件（名字、start_url、standalone、192 与 512 图标）',
    manifest.name &&
      manifest.short_name &&
      manifest.start_url === '/' &&
      manifest.display === 'standalone' &&
      ['192x192', '512x512'].every((size) =>
        manifest.icons.some((i) => i.sizes === size && !i.purpose),
      ) &&
      manifest.icons.some((i) => i.purpose === 'maskable'),
  );
  for (const icon of manifest.icons) {
    const response = await fetch(base + icon.src);
    const png = Buffer.from(await response.arrayBuffer());
    // The PNG header holds the width and height at bytes 16 and 20.
    const size = `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`;
    check(
      `图标 ${icon.src} 是 ${icon.sizes} 的 PNG`,
      response.ok &&
        response.headers.get('content-type') === 'image/png' &&
        size === icon.sizes,
      `${response.status} ${response.headers.get('content-type')} ${size}`,
    );
  }
  for (const path of ['/', '/ai/']) {
    const html = await (await fetch(base + path)).text();
    check(
      `${path} 的 <head> 引用 manifest`,
      html.includes('<link rel="manifest" href="/manifest.webmanifest"'),
    );
  }

  const buildOf = async (path) =>
    (await (await fetch(base + path)).text()).match(
      /<meta name="chuhan-build" content="(\w+)">/,
    )?.[1];
  const builds = await Promise.all(['/', ...BUILD.homes].map(buildOf));
  check(
    '各语言的大厅网址和 / 同一个版本名（都由存下的 / 回答）',
    builds.length === 4 && builds.every((name) => name === BUILD.pages['/']),
    builds.join(' '),
  );

  // ── Each page downloads only the dictionary it shows (lib/locale-loader.ts) ──
  for (const [locale, saved, expected] of [
    ['zh-CN', null, 'zh'],
    ['en-US', null, 'en'],
    ['vi-VN', null, 'vi'],
    ['fr-FR', null, 'en'],
    ['en-US', 'vi', 'vi'],
    ['vi-VN', 'zh', 'zh'],
  ]) {
    const context = await browser.newContext({
      locale,
      serviceWorkers: 'block',
    });
    if (saved)
      await context.addInitScript(
        (value) => localStorage.setItem('chuhan-locale', value),
        saved,
      );
    for (const path of ['/', '/ai/']) {
      const page = await context.newPage();
      const loaded = [];
      page.on('request', (request) => {
        const file = request.url().match(/\/assets\/(en|vi|legacy-polyfills)-/);
        if (file) loaded.push(file[1]);
      });
      await page.goto(base + path);
      await page
        .locator(path === '/' ? '.lobby-welcome' : '.ai-room')
        .waitFor();
      const lang = await page.evaluate(() => document.documentElement.lang);
      check(
        `${locale}${saved ? `（存过 ${saved}）` : ''} 打开 ${path}：显示 ${expected}，只下载这一种词典`,
        lang.startsWith(expected) &&
          loaded.join() === (expected === 'zh' ? '' : expected),
        `lang=${lang}，下载了 ${loaded.join(' ') || '无'}`,
      );
      await page.close();
    }
    await context.close();
  }

  // ── Online: a friend room with a move in it, both ready ──
  const red = player(base);
  const black = player(base);
  const made = await red('POST', '/api/game', {
    action: 'create',
    name: 'Offline Red',
    side: 'red',
  });
  let joined = await black('POST', '/api/game', {
    action: 'join',
    room: made.id,
    version: made.version,
    name: 'Offline Black',
  });
  for (const who of [red, black])
    joined = await who('POST', '/api/game', {
      action: 'ready',
      room: made.id,
      version: joined.version,
    });
  await red('POST', '/api/game', {
    action: 'move',
    room: made.id,
    version: joined.version,
    from: 64,
    to: 67,
  });

  const context = await browser.newContext({ locale: 'en-US' });
  const page = await context.newPage();
  // ── Online: /ai/ once, straight from the address bar ──
  await page.goto(`${base}/ai/`);
  const scope = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    return new URL(registration.scope).pathname;
  });
  check('/ai/ 注册了 service worker，范围是整个站', scope === '/', scope);
  // The first visit loads before the worker exists: it saves the engine during its install.
  let files = {};
  for (let tries = 0; tries < 120; tries++) {
    files = await page.evaluate(savedFiles);
    const saved = Object.values(files)
      .flat()
      .map((file) => file.path);
    if (ENGINE.every((path) => saved.includes(path))) break;
    await sleep(250);
  }
  const saved = Object.values(files)
    .flat()
    .map((file) => file.path);
  check(
    '第一次打开 /ai/ 后引擎文件已存到设备上',
    ENGINE.every((path) => saved.includes(path)),
    `已存：${saved.join(' ')}`,
  );
  check(
    '大厅与 /ai/ 两个页面在安装时已存',
    saved.includes('/') && saved.includes('/ai/'),
  );
  const unisolated = Object.values(files)
    .flat()
    .filter(
      (file) =>
        (file.path === '/' || file.path.startsWith('/ai/')) &&
        (file.coop !== 'same-origin' || file.coep !== 'require-corp'),
    )
    .map((file) => file.path);
  check(
    '存下的大厅、/ai/ 页面和引擎带着 COOP / COEP',
    !unisolated.length,
    unisolated.join(' '),
  );
  check(
    '页面已由 service worker 接管',
    await page.evaluate(() => !!navigator.serviceWorker.controller),
  );
  let errors = await installErrors(context, page);
  check('Chrome 认为 /ai/ 可以安装', !errors.length, errors.join(' '));

  // ── Online, controlled: the friend room and the lobby, and some /api/ requests ──
  await page.goto(`${base}/?room=${made.id}`);
  check(
    '联网时好友房间正常打开',
    await page
      .getByText('Offline Black')
      .first()
      .waitFor({ timeout: 15000 })
      .then(() => true)
      .catch(() => false),
  );
  await page.evaluate(async (room) => {
    await fetch('/api/me', { credentials: 'same-origin' });
    await fetch(`/api/game?room=${room}&wire=1`, {
      credentials: 'same-origin',
    });
  }, made.id);
  await page.goto(`${base}/`);
  await page.locator('.lobby-welcome').waitFor();
  errors = await installErrors(context, page);
  check('Chrome 认为大厅可以安装', !errors.length, errors.join(' '));
  // Signing in is a page load under /api/: it must pass through to the server and on to
  // Google (answered here by the test).
  await context.route('https://accounts.google.com/**', (route) =>
    route.fulfill({ body: 'Google', contentType: 'text/plain' }),
  );
  await page.goto(`${base}/api/auth/google?return=%2F`);
  check(
    '联网时登录跳转照常到 Google',
    new URL(page.url()).hostname === 'accounts.google.com',
    page.url(),
  );
  await page.goto(`${base}/`);
  await page.locator('.lobby-welcome').waitFor();
  files = await page.evaluate(savedFiles);
  check(
    '联网时没有任何 /api/ 响应进缓存',
    !apiSaved(files).length,
    apiSaved(files).join(' '),
  );

  // ── Offline ──
  await preview.stop();
  await context.setOffline(true);
  let response = await page.goto(`${base}/ai/`);
  check(
    '断网后 /ai/ 由 service worker 打开',
    !!response?.ok() && response.fromServiceWorker(),
    `${response?.status()}`,
  );
  check(
    '断网后 /ai/ 的响应仍带 COOP / COEP',
    response?.headers()['cross-origin-opener-policy'] === 'same-origin' &&
      response?.headers()['cross-origin-embedder-policy'] === 'require-corp',
  );
  check(
    '断网后 /ai/ 仍是跨源隔离（crossOriginIsolated）',
    await page.evaluate(() => crossOriginIsolated),
  );
  const start = page.getByRole('button', { name: 'Start playing' });
  const ready = await start
    .waitFor({ timeout: 30000 })
    .then(() => start.isEnabled())
    .catch(() => false);
  check('断网后人机页的引擎准备好（「Start playing」可点）', ready);
  const bestmove = await page
    .evaluate(engineSearch)
    .catch((error) => `失败：${error.message}`);
  check(
    '断网后引擎载入象棋网络（NNUE）并搜索出一步棋',
    /^bestmove [a-i]\d+[a-i]\d+/.test(bestmove),
    bestmove,
  );

  response = await page.goto(`${base}/?game=x`);
  await page.locator('.lobby-welcome').waitFor({ timeout: 15000 });
  check(
    '断网后大厅外壳能打开（带查询参数也行）',
    !!response?.fromServiceWorker(),
  );
  // Switching language offline: Chinese is always there, Vietnamese was never shown online
  // and comes from what the worker saved at install.
  for (const [name, lang, title] of [
    ['中文', 'zh-CN', '楚汉棋社 · 好友象棋对战'],
    ['Tiếng Việt', 'vi', 'Chuhan Xiangqi · Chơi cờ tướng cùng bạn bè'],
    ['English', 'en', 'Chuhan Xiangqi · Play Xiangqi with Friends'],
  ]) {
    await page.locator('.locale-menu summary').click();
    await page.locator('.locale-panel').getByRole('button', { name }).click();
    const switched = await page
      .waitForFunction(
        ([lang, title]) =>
          document.documentElement.lang === lang && document.title === title,
        [lang, title],
        { timeout: 10000 },
      )
      .then(() => true)
      .catch(() => false);
    check(
      `断网时把语言切换成 ${name}`,
      switched,
      await page.evaluate(
        () => `${document.documentElement.lang} ${document.title}`,
      ),
    );
  }
  // The language addresses open from the saved copy of `/`.
  for (const [path, lang] of [
    ['/vi/', 'vi'],
    ['/zh/', 'zh-CN'],
  ]) {
    await page.goto(base + path);
    await page.locator('.lobby-welcome').waitFor();
    const shown = await page.evaluate(
      () => `${location.pathname} ${document.documentElement.lang}`,
    );
    check(`断网后能打开 ${path}`, shown === `${path} ${lang}`, shown);
  }
  await page.goto(base + '/');
  await page.locator('.lobby-endgames-map').click();
  await page.locator('.endgame-node.current').waitFor();
  await page.locator('.map-continue button').click();
  await page.locator('.chess-board').waitFor();
  check(
    '断网时从大厅打开地图、选关，棋盘仍在隔离页',
    page.url().startsWith(base + '/ai/?endgame=') &&
      (await page.evaluate(() => crossOriginIsolated)),
  );

  await page.goto(base + '/');
  await page.evaluate(() => {
    window.offlineLobby = true;
  });
  await page.locator('.lobby-daily').click();
  await page
    .locator('.daily-head')
    .waitFor({ state: 'attached', timeout: 15000 });
  check(
    '断网后能从大厅原页进入隔离的每日题',
    (await page.evaluate(() => window.offlineLobby && crossOriginIsolated)) &&
      (await page.locator('.chess-board').isVisible()),
  );

  await page.goto(base + '/');
  await page.locator('.lobby-leisure').click();
  await page.locator('.leisure-pick button').last().click();
  await page.locator('.leisure-options button').first().click();
  await page.locator('.leisure-point[data-down]').first().click();
  await page.locator('.leisure-point:enabled').first().waitFor();
  check(
    '断网后翻翻棋棋背可见，电脑完成首个应手',
    await page
      .locator('.leisure-point[data-down] img')
      .evaluateAll(
        (images) =>
          images.length === 30 &&
          images.every((image) => image.naturalWidth > 0),
      ),
  );

  await page.goto(`${base}/?room=${made.id}`);
  const offline = page.locator('.room-loading', {
    hasText: 'Cannot open the room right now',
  });
  check(
    '断网后好友房间报「打不开」，不显示旧棋局',
    await offline
      .waitFor({ timeout: 15000 })
      .then(() => true)
      .catch(() => false),
  );

  files = await page.evaluate(savedFiles);
  check(
    '断网前后都没有任何 /api/ 响应进缓存',
    !apiSaved(files).length,
    apiSaved(files).join(' '),
  );

  // In a tab of its own: the browser's error page would cut the next navigation short.
  const other = await context.newPage();
  const privacy = await other.goto(`${base}/privacy.html`).then(
    () => 'opened',
    (error) => error.message.split('\n')[0],
  );
  check('断网后没存过的页面不拿大厅冒充', privacy !== 'opened', privacy);
  await other.close();

  // ── The next deploy, first one whose worker cannot install ──
  // The lobby page has another build name and loads one more hashed file, and the worker's
  // list names a file the server does not have.
  const nextLobby = originalLobby
    .replace(
      /<meta name="chuhan-build" content="\w+">/,
      '<meta name="chuhan-build" content="deploycheck">',
    )
    .replace(
      '</head>',
      `<meta name="deploy-check" content="2"><link rel="prefetch" href="${NEXT_FILE}"></head>`,
    );
  if (!nextLobby.includes('content="deploycheck"'))
    throw new Error('index.html 里找不到 chuhan-build');
  const worker = (version, shell) =>
    original.replace(
      /^const BUILD = \{.*\};$/m,
      `const BUILD = ${JSON.stringify({ ...BUILD, version, shell, pages: { ...BUILD.pages, '/': 'deploycheck' } })};`,
    );
  await writeFile(LOBBY_FILE, nextLobby);
  await writeFile(`dist/client${NEXT_FILE}`, '/* next deploy */');
  await writeFile(
    SW_FILE,
    worker('deploy-check-broken', [...BUILD.shell, NEXT_FILE, MISSING_FILE]),
  );
  preview = await startPreview(port);
  await context.setOffline(false);
  const isNew = () =>
    page
      .locator('meta[name="deploy-check"]')
      .count()
      .then((n) => n > 0);
  response = await page.goto(`${base}/`);
  await page.locator('.lobby-welcome').waitFor();
  check(
    '联网时大厅先用存下的页面打开（部署后第一次打开仍是旧页面）',
    !!response?.fromServiceWorker() && !(await isNew()),
  );
  let marked = {};
  for (let tries = 0; tries < 60 && !marked[OLD_CACHE]; tries++) {
    await sleep(250);
    marked = await page.evaluate(notes, '/sw-note/stale/');
  }
  check(
    '后台发现服务器换了版本，把存的页面记为过期',
    marked[OLD_CACHE] === true,
    JSON.stringify(marked),
  );
  await page.goto(`${base}/`);
  await page.locator('.lobby-welcome').waitFor();
  check(
    '新版本装不上时，第二次打开从网络拿到新页面，不卡在旧版',
    await isNew(),
  );
  check(
    '装不上的新版本没有接管（仍是原来的版本在答）',
    await page.evaluate(
      async (cache) =>
        (await caches.keys()).includes(cache) &&
        (await (await caches.open(cache)).match('/')) !== undefined,
      OLD_CACHE,
    ),
  );

  // ── The same deploy fixed: its worker installs, and drops a file of the old build ──
  if (!dropped) throw new Error('找不到可以拿掉的懒加载文件');
  await preview.stop();
  await rename(`dist/client${dropped}`, `dist/client${dropped}.away`);
  droppedMoved = true;
  await writeFile(
    SW_FILE,
    worker('deploy-check', [
      ...BUILD.shell.filter((path) => path !== dropped),
      NEXT_FILE,
    ]),
  );
  preview = await startPreview(port);
  await page.goto(`${base}/`);
  let kept = {};
  for (let tries = 0; tries < 120 && !kept[OLD_CACHE]; tries++) {
    await sleep(250);
    kept = await page.evaluate(notes, '/sw-note/kept');
  }
  check(
    '新版本装好后接管，旧版本的文件留到下次更新',
    kept[OLD_CACHE] === true && kept['chuhan-shell-deploy-check'] === false,
    JSON.stringify(kept),
  );
  response = await page.goto(`${base}/`);
  await page.locator('.lobby-welcome').waitFor();
  const staleNow = await page.evaluate(notes, '/sw-note/stale/');
  check(
    '接管后大厅从新版本存的页面打开，不再记为过期',
    !!response?.fromServiceWorker() &&
      (await isNew()) &&
      staleNow['chuhan-shell-deploy-check'] === false,
    JSON.stringify(staleNow),
  );
  const onServer = (await fetch(base + dropped)).status;
  const fromPage = await page.evaluate(
    (path) => fetch(path).then((r) => r.status),
    dropped,
  );
  check(
    '旧页面要的、新部署已没有的文件仍从留下的副本打开',
    onServer === 404 && fromPage === 200,
    `服务器 ${onServer}，页面 ${fromPage}`,
  );
  await preview.stop();

  // ── The off switch: the same build, its worker switched off ──
  const switchedOff = original.replace('"on":true', '"on":false');
  if (switchedOff === original) throw new Error('sw.js 里找不到 "on":true');
  await writeFile(SW_FILE, switchedOff);
  preview = await startPreview(port);
  const trouble = [];
  page.on('requestfailed', (request) =>
    trouble.push(`${request.url()} ${request.failure()?.errorText}`),
  );
  page.on('pageerror', (error) => trouble.push(error.message));
  // Any page load checks /sw.js for a new version, as browsers do for every visitor.
  await page.goto(`${base}/`);
  // Only the switched-off version deletes the current caches, so their going also shows the
  // browser picked it up. Its unregistering completes once Chrome lets it take over, when
  // the old version is idle, and the DevTools this test attaches can hold that off for
  // minutes: it is only noted. The pages of a real off build unregister it themselves.
  const left = () =>
    page.evaluate(async () => ({
      workers: (await navigator.serviceWorker.getRegistrations()).map(
        (r) =>
          `installing ${r.installing?.state}, waiting ${r.waiting?.state}, active ${r.active?.state}`,
      ),
      caches: (await caches.keys()).filter((key) => key.startsWith('chuhan-')),
    }));
  const until = async (done, seconds) => {
    const end = Date.now() + seconds * 1000;
    let now = await left();
    while (!done(now) && Date.now() < end) {
      await sleep(250);
      now = await left();
    }
    return now;
  };
  let after = await until((now) => !now.caches.length, 20);
  check(
    '关闭开关后，下一次打开页面就删掉存的全部文件',
    !after.caches.length,
    `还剩缓存：${after.caches.join(' ')}`,
  );
  after = await until((now) => !now.workers.length, 10);
  console.log(
    after.workers.length
      ? `· 注记：10 秒后注册还在（${after.workers.join('；')}），等旧版本空闲后完成`
      : '· 注记：service worker 已注销',
  );
  check(
    '关闭后页面照常从网络打开',
    await page
      .locator('.lobby-welcome')
      .waitFor({ timeout: 15000 })
      .then(() => true)
      .catch(() => false),
    trouble.join('；'),
  );
  await context.close();
} finally {
  await browser.close();
  await preview.stop();
  await writeFile(SW_FILE, original);
  await writeFile(LOBBY_FILE, originalLobby);
  await rm(`dist/client${NEXT_FILE}`, { force: true });
  if (droppedMoved)
    await rename(`dist/client${dropped}.away`, `dist/client${dropped}`);
}

console.log(
  `\n${passed} 项通过，${failures.length} 项失败${failures.length ? '：\n- ' + failures.join('\n- ') : ''}`,
);
process.exit(failures.length ? 1 : 0);

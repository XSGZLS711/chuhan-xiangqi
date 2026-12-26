// npm run test:compat  (builds, then: node tests/compat.test.mjs)
// The production build (`vite preview`) in Chromium as the harder browsers and lines meet it.
// Old browsers: the functions newer than BROWSER_TARGETS in vite.config.ts are taken away
// before the page runs (WeakRef, which Base UI's dialogs use, among them), and the lobby's 建房,
// 我的's 对局规则 and the AI room's 开始对弈 must open without a page error. Only such a browser
// downloads the polyfills (web/legacy-polyfills.ts), alongside its dictionary. A slow line: on a
// first visit at 1.2 Mbps the AI room's engine must be ready before its 20 s run out, which it
// was not while the xiangqi network downloaded alongside it. One window height: Chrome 80 drops
// a dvh declaration, and 100dvh disagreed with var(--page-height) whenever web/viewport.ts sets it
// (the keyboard open, a page transition holding the height), so no sheet uses viewport units.
// The way in: a table is drawn only as it will stay, never with a stand-in's layout first.
// What goes wrong: a game that ends behind 认输, and drawing that throws, leave a page to go on from.
import { spawn, spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { chromium, devices } from 'playwright';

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
    [Document.prototype, 'startViewTransition'],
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

// ── One window height: --page-height is the only source (.stylelintrc.json) ──
{
  const lint = spawnSync(
    'npx',
    ['stylelint', 'app/**/*.css', '--formatter', 'unix'],
    { encoding: 'utf8' },
  );
  const sources =
    lint.status === 0
      ? []
      : `${lint.stdout}${lint.stderr}`
          .split('\n')
          .filter((line) => /\.css:\d+:\d+: /.test(line))
          .map((line) => line.split(': ')[0].replace(`${process.cwd()}/`, ''));
  if (lint.status !== 0 && !sources.length)
    sources.push(`stylelint ${lint.status}`);
  // The built sheets also hold the utility classes the components use.
  const units = /(?<![\w.#%-])[\d.]+(?:[dsl]?v[hb]|vmin|vmax)\b/g;
  const built = readdirSync('dist/client/assets')
    .filter((name) => name.endsWith('.css'))
    .flatMap((name) =>
      (
        readFileSync(`dist/client/assets/${name}`, 'utf8')
          .replace(/url\([^)]*\)/g, '')
          .replace(/--page-height:100d?vh/g, '')
          .replace(/@supports \(height:100dvh\)/g, '')
          .match(units) ?? []
      ).map((unit) => `${name} ${unit}`),
    );
  check(
    '样式里的屏幕高度只来自 --page-height（不直接写 vh/dvh/svh）',
    !sources.length && !built.length,
    [...sources, ...built].join('，'),
  );
}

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
      '图鉴选择难度并指定当头炮开局',
      '/?practice=gallery',
      async (page) => {
        await page.getByRole('button', { name: '开始练习' }).click();
        await page.getByRole('slider').press('Home');
        await page.locator('.gallery-setup .primary-button').click();
        await page.waitForURL(
          '**/ai/?opening=central-cannon&level=starter&side=red&back=gallery',
        );
        await page
          .locator('.ai-room .chess-board .intersection.last-to')
          .waitFor();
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
    let polyfills = false;
    page.on('request', (request) => {
      if (/\/assets\/legacy-polyfills-/.test(request.url())) polyfills = true;
    });
    await page.goto(base + path, { waitUntil: 'networkidle' });
    await open(page);
    await sleep(800);
    const text = (await page.locator('body').innerText()).trim().length;
    check(
      `老浏览器：${String(name)}，页面没出错也没变白`,
      !errors.length && text > 50,
      errors.join('；') || `页面只剩 ${text} 个字`,
    );
    check(`老浏览器：${String(name)}，下载了补丁`, polyfills);
    await context.close();
  }

  // Android's Back on a page inside a dialog goes back one page of it, as Chrome 126's
  // CloseWatcher does by itself (web/step-history.ts); the next one leaves the screen, and
  // the steps between are no change of screen.
  {
    const context = await browser.newContext({
      ...devices['Pixel 5'],
      locale: 'zh-CN',
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    await page.addInitScript(oldBrowser);
    await page.addInitScript(() => delete window.CloseWatcher);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const step = page.locator('.setup-step .step-back');
    const row = page.locator(DIALOG).locator('.opening-row');
    const own = page.locator('.opening-kinds button').nth(1);
    const settled = () =>
      page
        .waitForFunction(() => !history.state?.dialogStep, null, {
          timeout: 3000,
        })
        .then(
          () => true,
          () => false,
        );
    const back = () => page.evaluate(() => history.back());
    await page.goto(base + '/?practice');
    await page.locator('.club-nav a, .club-nav button').first().click();
    await page.locator('.lobby-mode-ai').click();
    const lobby = page.url();
    const entries = () => page.evaluate(() => history.length);
    await row.click();
    await own.click();
    await page.locator('.opening-tool').first().waitFor();
    const deep = await entries();
    await back();
    await page.locator('.opening-kinds').waitFor();
    const one = await page.locator('.opening-tool').count();
    await back();
    await row.waitFor();
    check(
      '旧安卓：开局的子页按系统返回，一次退一页，弹窗还在',
      !one && !(await step.count()) && page.url() === lobby,
      page.url(),
    );
    check(
      '旧安卓：退回弹窗首页后，历史里不留多余的一步',
      (await settled()) && (await entries()) === deep,
    );
    // Closed by its own arrow: the entry goes too, and Back leaves the lobby's tab at once.
    await row.click();
    await step.click();
    await row.waitFor();
    const gone = await settled();
    await page.evaluate(() => history.forward());
    const stays = (await settled()) && (await row.isVisible());
    check(
      '旧安卓：点左上角返回后同样不留多余的一步，前进也不换屏',
      gone && stays,
    );
    await back();
    await page.locator('.club-practice, .profile-practice').waitFor();
    const closed = await page
      .locator(DIALOG)
      .waitFor({ state: 'hidden', timeout: 3000 })
      .then(
        () => true,
        () => false,
      );
    check(
      '旧安卓：在弹窗首页按返回，照旧退出这一屏',
      closed && new URL(page.url()).search === '?practice',
      page.url(),
    );
    // On the AI page, where a stray step through history would deal the screen afresh.
    await page.goto(base + '/ai/');
    await row.click({ timeout: 30000 });
    await page
      .locator('.opening-chips')
      .nth(1)
      .locator('button')
      .last()
      .click();
    const chosen = await page.locator('.opening-demo strong').innerText();
    await back();
    await row.waitFor();
    check(
      '旧安卓：人机页选好开局再按返回，选的还在',
      (await settled()) && (await row.innerText()).includes(chosen),
      await row.innerText(),
    );
    check('旧安卓：以上都没有页面错误', !errors.length, errors.join('；'));
    await context.close();
  }

  // An old browser in English waits for its polyfills and its dictionary together
  // (web/ready.ts); a current one downloads no polyfills.
  for (const old of [true, false]) {
    const context = await browser.newContext({
      viewport: VIEWPORT,
      locale: 'en-US',
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    if (old) await page.addInitScript(oldBrowser);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const files = [];
    page.on('request', (request) => {
      const file = request.url().match(/\/assets\/(en|vi|legacy-polyfills)-/);
      if (file) files.push(file[1]);
    });
    await page.goto(base + '/', { waitUntil: 'networkidle' });
    const welcome = await page
      .locator('.lobby-mode-friend')
      .innerText()
      .catch(() => '');
    const expected = old ? 'legacy-polyfills en' : 'en';
    check(
      `${old ? '老' : '新'}浏览器英文大厅：显示英文，下载 ${expected}`,
      !errors.length &&
        /[a-z]/i.test(welcome) &&
        !/[\u4e00-\u9fff]/.test(welcome) &&
        files.length === expected.split(' ').length &&
        expected.split(' ').every((file) => files.includes(file)),
      errors.join('；') || `「${welcome}」，下载了 ${files.join(' ')}`,
    );
    await context.close();
  }

  // A file that fails once: a tab opened before a deploy asks for the old build's dictionary,
  // a poor line drops an old browser's polyfills. Either way the page loads again once and
  // then works (lib/use-locale.ts, web/ready.ts).
  // Every request for the file fails while the first document is open.
  for (const [name, file, old] of [
    ['发布后旧标签页切换到越南语', /\/assets\/vi-/, false],
    ['老浏览器补丁第一次没下载下来', /\/assets\/legacy-polyfills-/, true],
  ]) {
    const context = await browser.newContext({
      viewport: VIEWPORT,
      locale: 'zh-CN',
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    if (old) await page.addInitScript(oldBrowser);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    let loads = 0;
    page.on('framenavigated', (frame) => {
      if (frame === page.mainFrame()) loads++;
    });
    let failed = 0;
    await context.route(file, (route) =>
      loads < 2 ? (failed++, route.abort()) : route.continue(),
    );
    await page.goto(base + '/', { waitUntil: 'networkidle' });
    if (!old) {
      await page.locator('.locale-menu summary').click();
      await page
        .locator('.locale-panel')
        .getByRole('button', { name: 'Tiếng Việt' })
        .click();
    }
    const opened = await page
      .waitForFunction(
        (lang) =>
          document.documentElement.lang === lang &&
          !!document.querySelector('.lobby-mode-friend'),
        old ? 'zh-CN' : 'vi',
        { timeout: 15000 },
      )
      .then(() => true)
      .catch(() => false);
    check(
      `${name}：重新载入一次后正常`,
      opened && failed > 0 && loads === 2 && !errors.length,
      `失败请求 ${failed} 次，载入 ${loads} 次，${errors.join('；') || '无报错'}`,
    );
    await context.close();
  }

  // Each language's address of the lobby (web/home-pages.ts): the server already names the
  // page in that language, the address outweighs the saved choice, and it follows a switch.
  {
    const served = {};
    for (const [path, lang] of [
      ['/zh/', 'zh-CN'],
      ['/en/', 'en'],
      ['/vi/', 'vi'],
    ]) {
      const html = await (await fetch(base + path)).text();
      served[path] = html.match(/<title>([^<]*)</)?.[1];
      check(
        `${path} 发来的网页写明语言、规范网址和其他语言的网址`,
        html.includes(`<html lang="${lang}">`) &&
          html.includes(
            `<link rel="canonical" href="https://chuhanxiangqi.com${path}" />`,
          ) &&
          ['/zh/', '/en/', '/vi/', '/'].every((other) =>
            html.includes(`href="https://chuhanxiangqi.com${other}"`),
          ),
        html.slice(0, 200),
      );
    }
    const context = await browser.newContext({
      viewport: VIEWPORT,
      locale: 'zh-CN',
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const shows = (lang) =>
      page.waitForFunction(
        (lang) =>
          document.documentElement.lang === lang &&
          !!document.querySelector('.lobby-mode-friend'),
        lang,
      );
    const path = () => page.evaluate(() => location.pathname + location.search);
    await page.goto(base + '/vi/');
    await shows('vi');
    await page.evaluate(() => (window.sameDocument = true));
    const title = await page.title();
    await page.locator('.lobby-growth').click();
    await page.locator('.practice-book').waitFor();
    const tab = await path();
    await page.locator('.club-start').click();
    await page.locator('.locale-menu summary').click();
    await page
      .locator('.locale-panel')
      .getByRole('button', { name: 'English' })
      .click();
    await shows('en');
    const switched = await path();
    await page.locator('.lobby-daily').click();
    await page.locator('.daily-head').waitFor();
    await page.locator('.game-top-back').first().click();
    await page.locator('.lobby-mode-friend').waitFor();
    const back = await path();
    const same = await page.evaluate(() => window.sameDocument === true);
    check(
      '/vi/ 显示越南语；换标签、换语言、进出每日题都不重载，网址跟着语言走',
      title === served['/vi/'] &&
        tab === '/vi/?practice' &&
        switched === '/en/' &&
        back === '/en/' &&
        same,
      JSON.stringify({ title, tab, switched, back, same }),
    );
    await page.goto(base + '/zh/');
    await shows('zh-CN');
    await page.goto(base + '/');
    await shows('en');
    await page.goto(base + '/vi/');
    await shows('vi');
    await page.locator('.lobby-mode-friend').click();
    await page.locator('.club-dialog .primary-button').last().click();
    await page.waitForURL(/\?room=/);
    const room = new URL(page.url()).pathname;
    // A browser's share menu may take the canonical address: the room's page has none.
    const canonical = await page
      .locator('link[rel="canonical"], meta[property="og:url"]')
      .count();
    check(
      '语言网址不改掉存下的语言；从 /vi/ 建的房间，网址仍是 /?room=，不再指向 /vi/',
      room === '/' && !canonical && !errors.length,
      `${room} ${canonical} ${errors.join('；')}`,
    );
    await context.close();
  }

  // The lobby in the page (web/shell.ts): there before the program, in the visitor's language
  // and with their streak, styled as the program styles it, and then taken over as it is.
  {
    const visit = async ({ locale, size = VIEWPORT, hour = 9, days = 0 }) => {
      const context = await browser.newContext({
        viewport: size,
        locale,
        timezoneId: 'UTC',
        serviceWorkers: 'block',
      });
      await context.addInitScript(
        ([hour, days]) => {
          const RealDate = Date;
          const at = RealDate.UTC(2026, 11, 23, hour);
          window.Date = class extends RealDate {
            constructor(...given) {
              super(...(given.length ? given : [at]));
            }
            static now() {
              return at;
            }
          };
          const today = Math.floor(at / 86400000);
          localStorage.setItem(
            'chuhan-training-days-v1',
            JSON.stringify(
              Array.from({ length: days }, (_, i) => [today - i, 'b-0', 2]),
            ),
          );
          // Every lobby put into the page: the parser's, then the visitor's language.
          window.lobbies = new Set();
          new MutationObserver(() => {
            const main = document.querySelector('#root > main');
            if (main) window.lobbies.add(main);
          }).observe(document, { childList: true, subtree: true });
        },
        [hour, days],
      );
      return { context, page: await context.newPage() };
    };
    for (const [locale, days, label] of [
      ['zh-CN', 3, '每日挑战 · 连续 3 天 · 今日已得 2 星 · 再练一次'],
      ['en-US', 0, 'Daily challenge · Streak · 0 d · Start challenge'],
      ['vi-VN', 1, 'Thử thách ngày · Chuỗi 1 ngày · Hôm nay đạt 2 / 3 sao'],
    ]) {
      const { context, page } = await visit({ locale, days });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      let release;
      const held = new Promise((resolve) => (release = resolve));
      await page.route('**/assets/*.js', async (route) => {
        await held;
        await route.continue();
      });
      await page.goto(base + '/', { waitUntil: 'commit' });
      await page.locator('.lobby-daily').waitFor();
      const early = await page.evaluate(() => ({
        lang: document.documentElement.lang,
        label: document.querySelector('.lobby-daily').ariaLabel,
        date: document.querySelector('.club-calendar').textContent,
      }));
      // Tapped before anything can answer.
      await page.locator('.lobby-mode-friend').click();
      const before = await page.evaluate(() => {
        window.early = document.querySelector('#root > main');
        return window.lobbies.size;
      });
      release();
      const opened = await page
        .locator('.club-dialog')
        .waitFor({ timeout: 15000 })
        .then(() => true)
        .catch(() => false);
      const kept = await page.evaluate(
        (before) =>
          window.early === document.querySelector('#root > main') &&
          window.lobbies.size === before,
        before,
      );
      check(
        `${locale} 程序没到时大厅已经画好；提前点的「好友对弈」随后打开，大厅没有重画`,
        early.lang === locale.slice(0, locale === 'zh-CN' ? 5 : 2) &&
          early.label.startsWith(label) &&
          early.date === '23' &&
          opened &&
          kept &&
          !errors.length,
        JSON.stringify({ early, opened, kept, errors }),
      );
      await context.close();
    }
    for (const { name, ...look } of [
      { name: '手机中文早晨', locale: 'zh-CN' },
      {
        name: '小屏英文傍晚',
        locale: 'en-US',
        size: { width: 320, height: 568 },
        hour: 17,
      },
      { name: '手机越南文夜里', locale: 'vi-VN', hour: 22, days: 2 },
      {
        name: '电脑中文夜里',
        locale: 'zh-CN',
        size: { width: 1440, height: 900 },
        hour: 22,
      },
      {
        name: '横屏越南文中午',
        locale: 'vi-VN',
        size: { width: 844, height: 390 },
        hour: 12,
      },
    ]) {
      const pictures = [];
      for (const own of [true, false]) {
        const { context, page } = await visit(look);
        await page.route(own ? /\.(js|webp|css)$/ : /\.(js|webp)$/, (route) =>
          route.abort(),
        );
        await page.goto(base + '/', { waitUntil: 'load' });
        await page.evaluate(async () => {
          await document.fonts.ready;
          for (const animation of document.getAnimations()) {
            const { endTime } = animation.effect.getComputedTiming();
            animation.pause();
            animation.currentTime = Number.isFinite(endTime) ? endTime : 0;
          }
        });
        pictures.push((await page.screenshot()).toString('base64'));
        await context.close();
      }
      const reader = await browser.newPage();
      const differing = await reader.evaluate(async (pictures) => {
        const [one, other] = await Promise.all(
          pictures.map(async (data) => {
            const image = new Image();
            image.src = `data:image/png;base64,${data}`;
            await image.decode();
            const canvas = document.createElement('canvas');
            canvas.width = image.width;
            canvas.height = image.height;
            const context = canvas.getContext('2d');
            context.drawImage(image, 0, 0);
            return context.getImageData(0, 0, image.width, image.height).data;
          }),
        );
        // Two drawings of one page can round a shade differently by a step or two.
        return one.filter((value, i) => Math.abs(value - other[i]) > 8).length;
      }, pictures);
      await reader.close();
      check(
        `${name}：网页自带的样式和完整样式画出的大厅一模一样`,
        differing === 0,
        `${differing} 处不同`,
      );
    }
    // The program cannot be had: the lobby must not swallow taps for good.
    {
      const { context, page } = await visit({ locale: 'zh-CN' });
      let blocked = true;
      await page.route('**/assets/main-*.js', (route) =>
        blocked ? route.abort() : route.continue(),
      );
      await page.goto(base + '/', { waitUntil: 'load' });
      await page.locator('.lobby-mode-ai').click();
      const linked = await page
        .waitForURL('**/ai/', { timeout: 5000 })
        .then(() => true)
        .catch(() => false);
      await page.goto(base + '/', { waitUntil: 'load' });
      blocked = false;
      await page.locator('.lobby-leisure').click();
      const reloaded = await page
        .waitForFunction(
          () =>
            'shell' in document.documentElement.dataset &&
            performance.getEntriesByType('navigation')[0].type === 'reload',
          null,
          { timeout: 5000 },
        )
        .then(() => true)
        .catch(() => false);
      check(
        '程序下载失败时，大厅的链接照常打开，点按钮重新载入',
        linked && reloaded,
        JSON.stringify({ linked, reloaded }),
      );
      await context.close();
    }
    for (const path of ['/?me', '/vi/?practice']) {
      const { context, page } = await visit({ locale: 'zh-CN' });
      await page.route('**/assets/*.js', (route) => route.abort());
      await page.goto(base + path, { waitUntil: 'load' });
      check(`${path} 不先闪出大厅`, !(await page.locator('#root > *').count()));
      await context.close();
    }
  }

  // An English page waits for its dictionary at its first render. From the map a level now
  // opens in the same document (web/router.ts), so no page arrives through a cross-document
  // transition: the level must be drawn in the page's language without a new page.
  for (const locale of ['zh-CN', 'en-US']) {
    const context = await browser.newContext({
      viewport: VIEWPORT,
      isMobile: true,
      hasTouch: true,
      locale,
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    await page.goto(base + '/');
    await page.locator('.lobby-endgames-map').click();
    await page.evaluate(() => (window.sameDocument = true));
    await page.locator('.map-continue button').click();
    await page.waitForURL('**/ai/?endgame=**');
    await page.locator('.chess-board').waitFor();
    const opened = await page.evaluate(() => ({
      same: window.sameDocument === true,
      lang: document.documentElement.lang,
      text: document.getElementById('root')?.innerText.length ?? 0,
    }));
    check(
      `${locale} 从地图进关卡：不换网页，关卡按页面语言画好`,
      opened.same &&
        opened.lang.startsWith(locale.slice(0, 2)) &&
        opened.text > 50,
      JSON.stringify(opened),
    );
    await context.close();
  }

  // Both pages should travel in the same direction. The bar must stay
  // live even while the browser is showing snapshots of the pages.
  {
    const context = await browser.newContext({
      viewport: VIEWPORT,
      isMobile: true,
      hasTouch: true,
      locale: 'zh-CN',
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript(() => {
      window.slides = [];
      const start = document.startViewTransition.bind(document);
      document.startViewTransition = (draw) => {
        const turn = start(draw);
        turn.ready.then(
          () => {
            const animations = document.getAnimations();
            const offset = (name, index) =>
              animations
                .find((a) => a.animationName === name)
                ?.effect.getKeyframes()[index].transform;
            const root = document.documentElement.dataset;
            window.slides.push([
              offset('club-in', 0),
              offset('club-out', 1),
              root.puzzlePage === 'card'
                ? 'grow'
                : root.puzzleTile === 'card'
                  ? 'shrink'
                  : null,
            ]);
          },
          () => {},
        );
        return turn;
      };
    });
    const settled = async (selector) => {
      await page.locator(selector).waitFor();
      await page.waitForFunction(
        () => !document.documentElement.hasAttribute('data-club-turn'),
      );
    };
    const tap = (selector) => page.locator(selector).tap();
    await page.goto(base + '/');
    await tap('.lobby-growth');
    await settled('.practice-book');
    await tap('.practice-book');
    await settled('.profile-back');
    await tap('.profile-back');
    await settled('.practice-book');
    await tap('.club-me');
    await settled('.profile-stats');
    await page.goBack();
    await settled('.practice-book');
    await page.goForward();
    await settled('.profile-stats');
    await tap('.club-start');
    await settled('.lobby-choices');
    const slides = await page.evaluate(() => window.slides);
    const distance = (sign) => `translateX(${sign * VIEWPORT.width}px)`;
    // A detail grows out of its card and shrinks back into it, unslid.
    check(
      '底栏左右切换、浏览器前进后退时两页同向滑动，进出详情时卡片展开再缩回',
      slides.length === 7 &&
        [1, 'grow', 'shrink', 1, -1, 1, -1].every((step, i) =>
          typeof step === 'string'
            ? slides[i][2] === step && !slides[i][0] && !slides[i][1]
            : slides[i][0] === distance(step) &&
              slides[i][1] === distance(-step) &&
              !slides[i][2],
        ),
      JSON.stringify(slides),
    );
    await tap('.lobby-growth');
    await page.waitForFunction(() => window.slides.length > 7);
    const hit = await page.evaluate(() => {
      const button = document.querySelector('.club-me');
      const { x, y, width, height } = button.getBoundingClientRect();
      const target = document.elementFromPoint(x + width / 2, y + height / 2);
      if (
        !button.contains(target) ||
        !document.documentElement.dataset.clubTurn
      )
        return false;
      button.click();
      return true;
    });
    if (hit) await settled('.profile-stats');
    const aligned = await page.evaluate(() => {
      const mid = (s) => {
        const { x, width } = document.querySelector(s).getBoundingClientRect();
        return x + width / 2;
      };
      return (
        Math.abs(mid('.club-cursor') - mid('.club-me')) < 1 &&
        document.documentElement.scrollWidth === innerWidth
      );
    });
    check('滑动中仍可点「我的」，标记最终停在正上方', hit && aligned);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const count = await page.evaluate(() => window.slides.length);
    await tap('.club-start');
    await settled('.lobby-choices');
    check(
      '减少动态效果时直接回到棋社，无入场重播或页面报错',
      (await page.evaluate(() => window.slides.length)) === count &&
        !(await page.locator('.is-lobby[data-enter]').count()) &&
        !errors.length,
      errors.join('；'),
    );
    const entries = await page
      .locator('.lobby-choices > *, .club-nav button')
      .all();
    const moved = [];
    for (const entry of entries) {
      await entry.hover();
      await page.mouse.down();
      if (
        await entry.evaluate((el) => getComputedStyle(el).transform !== 'none')
      )
        moved.push(await entry.getAttribute('class'));
      await page.mouse.move(2, 2);
      await page.mouse.up();
    }
    check(
      '减少动态效果时按住五个入口和三个底栏按钮，位置和尺寸保持不变',
      entries.length === 8 && !moved.length,
      moved.join(', '),
    );
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.evaluate(() => {
      document.querySelector('.club-me').click();
      document.querySelector('.lobby-mode-friend').click();
    });
    await settled('.profile-stats');
    check(
      '同一帧切到「我的」再点旧卡片，不会带入建房弹窗',
      !(await page.locator(DIALOG).count()),
    );
    await context.close();
  }

  // Tap before the dialog code arrives. The very first open must still
  // grow from the tile, without focus scrolling its artwork out of view.
  for (const [name, selector] of [
    ['娱乐', '.lobby-leisure'],
    ['好友对弈', '.lobby-mode-friend'],
    ['人机对弈', '.lobby-mode-ai'],
  ]) {
    const context = await browser.newContext({
      viewport: VIEWPORT,
      locale: 'zh-CN',
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    let release;
    let requested = false;
    const pending = new Promise((resolve) => {
      release = resolve;
    });
    await page.route('**/assets/room-ui-*.js', async (route) => {
      requested = true;
      await pending;
      await route.continue();
    });
    await page.goto(base + '/', { waitUntil: 'commit' });
    const tile = page.locator(selector);
    await tile.click();
    await page.locator(selector + '[aria-expanded=true]').waitFor();
    if (selector === '.lobby-mode-ai') {
      // A tap on another tab can still land while the dialog code is in flight.
      await page.locator('.club-me').click();
      await page.locator('.profile-stats').waitFor();
      await page.locator('.club-start').click();
      await tile.waitFor();
      check(
        '加载人机设置时切换标签会取消弹窗',
        (await tile.getAttribute('aria-expanded')) === 'false',
      );
      await tile.click();
      await page.locator(selector + '[aria-expanded=true]').waitFor();
    }
    await page.evaluate(() => {
      window.cardMoves = [];
      document.addEventListener('transitionrun', (e) => {
        if (e.target.matches('.club-dialog') && e.propertyName === 'width')
          window.cardMoves.push(
            e.target.hasAttribute('data-open') ? 'open' : 'close',
          );
      });
      document.addEventListener(
        'scroll',
        (e) => {
          if (e.target.matches?.('.club-dialog'))
            window.cardMoves.push('scroll');
        },
        true,
      );
    });
    release();
    const popup = page.locator('.club-dialog');
    await popup.waitFor();
    await sleep(600);
    await popup.locator('.dialog-x').click();
    await popup.waitFor({ state: 'hidden' });
    const moves = await page.evaluate(() => window.cardMoves.join(','));
    check(
      `${name}首次加载延迟时从按钮展开并收回，图案没有滚出弹窗`,
      requested &&
        moves === 'open,close' &&
        (await tile.evaluate(
          (el) =>
            getComputedStyle(el).opacity === '1' &&
            document.activeElement === el,
        )),
      moves,
    );
    await context.close();
  }

  // A toolbar rising during or after a menu's opening must keep the controls visible.
  {
    const page = await browser.newPage({
      viewport: { width: 320, height: 720 },
      isMobile: true,
      hasTouch: true,
      locale: 'en-US',
      serviceWorkers: 'block',
    });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setSafeAreaInsetsOverride', {
      insets: { top: 24, bottom: 24 },
    });
    await page.goto(base + '/');
    for (const [name, tile, delay] of [
      ['建房', '.lobby-mode-friend', 210],
      ['人机设置', '.lobby-mode-ai', 100],
      ['娱乐', '.lobby-leisure', 100],
    ]) {
      const trigger = page.locator(tile);
      await trigger.waitFor();
      const popup = page.locator('.club-dialog');
      for (const phase of ['opening', 'open']) {
        const { opening, frames } = await trigger.evaluate(
          async (button, { phase, delay }) => {
            const started = new Promise((resolve, reject) => {
              const onStart = (event) => {
                if (
                  event.propertyName !== 'width' ||
                  !event.target.matches('.club-dialog')
                )
                  return;
                clearTimeout(timeout);
                document.removeEventListener('transitionstart', onStart);
                resolve(event.target);
              };
              const timeout = setTimeout(() => {
                document.removeEventListener('transitionstart', onStart);
                reject(new Error('The lobby menu did not begin opening'));
              }, 3000);
              document.addEventListener('transitionstart', onStart);
            });
            button.click();
            const dialog = await started;
            await new Promise((resolve) =>
              setTimeout(resolve, phase === 'open' ? 500 : delay),
            );
            const opening = dialog
              .getAnimations()
              .some(
                (animation) =>
                  animation.transitionProperty === 'width' &&
                  animation.playState === 'running',
              );
            Object.defineProperty(visualViewport, 'height', {
              configurable: true,
              value: 568,
            });
            visualViewport.dispatchEvent(new Event('resize'));
            const samples = [];
            for (let i = 0; i < 5; i++) {
              await new Promise(requestAnimationFrame);
              const root = document.documentElement;
              if (root.style.getPropertyValue('--page-height') !== '568px')
                continue;
              const panel = dialog.querySelector('.club-panel');
              const submit = panel.querySelector('.primary-button');
              samples.push(
                Math.round(
                  Math.max(
                    panel.getBoundingClientRect().bottom,
                    submit?.getBoundingClientRect().bottom ?? 0,
                  ),
                ),
              );
            }
            return { opening, frames: samples };
          },
          { phase, delay },
        );
        const when = phase === 'open' ? '已展开' : '展开中';
        check(
          `${name}${when}收紧可见高度，每一帧都在安全区内`,
          opening === (phase === 'opening') &&
            frames.length >= 4 &&
            frames.every((bottom) => bottom <= 545),
          `过渡中 ${opening}，安全区下沿 544，逐帧控件底边 ${frames.join('/')}`,
        );
        await popup.locator('.dialog-x').click();
        await popup.waitFor({ state: 'hidden' });
        await page.evaluate(() => {
          delete visualViewport.height;
          visualViewport.dispatchEvent(new Event('resize'));
        });
      }
    }
    await page.close();
  }

  // Starting in the lobby stays in the same document (web/club.tsx). The
  // game comes from the address alone: without the stored preference, the AI
  // must still play first for black.
  {
    const context = await browser.newContext({
      viewport: VIEWPORT,
      locale: 'zh-CN',
    });
    const page = await context.newPage();
    await page.addInitScript(oldBrowser);
    await page.goto(base + '/');
    await page.locator('.lobby-mode-ai').click();
    await page.locator('.ai-dialog .ai-choice-row button').nth(1).click();
    await page.getByRole('slider').press('Home');
    await page.evaluate(() => {
      window.sameDocument = true;
      localStorage.removeItem('chuhan-ai-setup');
      const proto = Storage.prototype;
      const set = Object.getOwnPropertyDescriptor(proto, 'setItem').value;
      proto.setItem = function (key, value) {
        if (key !== 'chuhan-ai-setup') Reflect.apply(set, this, [key, value]);
      };
    });
    await page.locator('.ai-dialog .primary-button').click();
    await page
      .locator('.ai-room.in-room .intersection.last-to')
      .waitFor({ timeout: 30000 });
    check(
      '首页选择小白、执黑后，清除偏好后仍直接进入棋局，电脑先走',
      page.url() === base + '/ai/' &&
        (await page.locator('.seat-red .player-name').first().innerText()) ===
          '小白' &&
        !(await page.locator('.ai-setup').count()) &&
        (await page.evaluate(
          () =>
            window.sameDocument &&
            crossOriginIsolated &&
            !localStorage.getItem('chuhan-ai-setup'),
        )),
    );
    // The board by keyboard, seen from black's side: one Tab stop, arrows, Enter and Space.
    await page.locator('.ai-room .chess-board.taking-taps').waitFor();
    const points = page.locator('.ai-room .chess-board .intersection');
    const stops = page.locator(
      '.ai-room .chess-board .intersection[tabindex="0"]',
    );
    const stop = await stops.count();
    await stops.focus();
    for (const key of ['ArrowUp', 'ArrowUp', 'ArrowUp', 'Enter', 'ArrowUp'])
      await page.keyboard.press(key);
    const reached = await points
      .nth(40)
      .evaluate((point) => point === document.activeElement);
    await page.keyboard.press('Space');
    await page.locator('.ai-room .intersection.last-from').waitFor();
    check(
      '键盘下棋：整个棋盘只占一个 Tab 位，方向键按玩家看到的方向走，回车拿起、空格落下',
      stop === 1 &&
        reached &&
        /卒/.test((await points.nth(40).getAttribute('aria-label')) ?? ''),
    );
    await context.close();
  }

  // Both kinds of transition must use the same geometry. The map can draw
  // here even with the AI entry delayed. Only daily starts the engine.
  {
    const viewport = { width: 440, height: 956 };
    const context = await browser.newContext({
      viewport,
      isMobile: true,
      hasTouch: true,
      locale: 'zh-CN',
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    const visits = [];
    page.on('request', (request) => {
      if (request.isNavigationRequest() || request.url().includes('/ai/engine'))
        visits.push(request.url());
    });
    await page.route(/\/assets\/(main|ai)-[^/]+\.js$/, async (route) => {
      await sleep(150);
      await route.continue();
    });
    await page.addInitScript(() => {
      const capture = (viewTransition) => {
        window.puzzleMotion = viewTransition?.ready
          .then(async () => {
            const group = document
              .getAnimations()
              .find(
                (a) =>
                  a.effect?.pseudoElement === '::view-transition-group(puzzle)',
              );
            const bounds = group?.effect.getKeyframes().map((frame) => {
              const matrix = new DOMMatrix(frame.transform);
              return [
                matrix.e,
                matrix.f,
                parseFloat(frame.width),
                parseFloat(frame.height),
              ].map(Math.round);
            });
            await viewTransition.finished;
            return bounds;
          })
          .catch(() => null);
      };
      const start = document.startViewTransition.bind(document);
      window.mapSnapshots = [];
      document.startViewTransition = (update) => {
        const transition = start(() => {
          if (document.querySelector('.endgame-shell'))
            window.mapSnapshots.push(scrollY);
          return update();
        });
        capture(transition);
        return transition;
      };
      window.audioOpens = 0;
      window.AudioContext = class extends AudioContext {
        constructor(...args) {
          super(...args);
          window.audioOpens++;
        }
      };
      const Worker = window.Worker;
      window.Worker = class extends Worker {
        constructor(...args) {
          super(...args);
          if (String(args[0]).includes('engine-host.js'))
            this.addEventListener('message', ({ data }) => {
              if (data?.line === 'readyok') window.dailyEngine = true;
            });
        }
      };
    });
    const full = [0, 0, viewport.width, viewport.height];
    const motion = () => page.evaluate(() => window.puzzleMotion);
    await page.goto(base + '/');
    for (const [name, tile, target] of [
      ['残局闯关', '.lobby-endgames', '.endgame-shell'],
      ['每日挑战', '.lobby-daily', '.daily-head'],
    ]) {
      const source = page.locator(tile);
      await source.waitFor();
      await page.evaluate(() =>
        Promise.all(
          document
            .getAnimations()
            .filter((a) => a.animationName === 'club-rise')
            .map((a) => a.finished),
        ),
      );
      const box = await source.boundingBox();
      const origin = [box.x, box.y, box.width, box.height].map(Math.round);
      if (tile === '.lobby-daily')
        await page.evaluate(() => {
          window.clubDocument = true;
        });
      await source.tap();
      await page.locator(target).waitFor();
      const enter = await motion();
      if (tile === '.lobby-endgames') {
        await page.locator('.endgame-node.current').waitFor();
        await page.evaluate(() => window.scrollTo(0, 650));
        await page.goBack();
        await source.waitFor();
        const reverse = await motion();
        await page.goForward();
        await page.locator('.endgame-node.current').waitFor();
        const forward = await motion();
        check(
          '地图前进和后退保持同一对起终点',
          page.url() === base + '/ai/?endgames' &&
            JSON.stringify([reverse, forward]) ===
              JSON.stringify([
                [full, origin],
                [origin, full],
              ]),
        );
        await page.evaluate(() => window.scrollTo(0, 650));
      } else if (tile === '.lobby-daily') {
        await page.waitForFunction(() => window.dailyEngine);
        check(
          '每日挑战原页运行隔离的真实引擎',
          page.url() === base + '/ai/?daily' &&
            (await page.evaluate(
              () => window.clubDocument && crossOriginIsolated,
            )),
        );
      }
      await page.locator('.game-top-back').tap();
      await source.waitFor();
      const back = await motion();
      if (tile === '.lobby-endgames')
        check(
          '进出地图不请求另一页、不启动引擎或音频，滚动后返回棋社恢复原卡片',
          visits.length === 1 &&
            page.url() === base + '/' &&
            (await page.evaluate(
              () =>
                !window.audioOpens &&
                !scrollY &&
                window.mapSnapshots.join(',') === '650,650' &&
                document.activeElement?.matches('.lobby-endgames-map'),
            )),
          visits.join(', '),
        );
      check(
        name + '从卡片展开至全屏，返回时收回原位',
        JSON.stringify([enter, back]) ===
          JSON.stringify([
            [origin, full],
            [full, origin],
          ]) && !(await page.locator('.is-lobby[data-enter]').count()),
        JSON.stringify({ origin, enter, back }),
      );
    }
    await page.goForward();
    await page.locator('.daily-head').waitFor();
    const forward = await motion();
    await page.goBack();
    await page.locator('.lobby-daily').waitFor();
    check(
      '每日挑战前进后退均有过渡，回到原卡片且没有重载',
      forward &&
        (await motion()) &&
        (await page.evaluate(
          () =>
            window.clubDocument &&
            document.activeElement?.matches('.lobby-daily') &&
            !scrollY,
        )),
    );
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.evaluate(() => {
      window.puzzleMotion = null;
    });
    await page.locator('.lobby-daily').tap();
    await page.locator('.daily-head').waitFor();
    check('减少动态效果时每日挑战仍可直接进入，不播放缩放', !(await motion()));
    await context.close();
  }

  // The page outlives what goes wrong on it. The AI may mate while 认输 is being asked about:
  // the question goes with the game. And drawing that throws leaves a line and two ways on,
  // not a white page (components/broken-page.tsx).
  {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      locale: 'zh-CN',
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    // Black mates whatever red does.
    const link = `${base}/ai/?${new URLSearchParams({
      share: 'free',
      fen: '3k5/9/9/8P/9/1r7/9/9/r8/4K4 w',
      name: 'x',
      play: 'red.master',
      back: 'workshop',
    })}`;
    const push = async () => {
      const square = page.locator('.chess-board .intersection');
      await square.nth(35).click();
      await square.nth(26).click();
    };
    // A move copies the room as JSON while React draws.
    const breakIt = () =>
      page.evaluate(() => {
        window.before = true;
        JSON.parse = () => {
          throw new Error('broken on purpose');
        };
      });
    const resign = page.getByRole('button', { name: '认输', exact: true });
    const dialog = page.locator(DIALOG).filter({ hasText: '确认认输' });
    const drawn = () =>
      page
        .locator('.lobby-mode-friend')
        .waitFor({ timeout: 10000 })
        .then(() => true)
        .catch(() => false);
    await page.goto(link);
    await page.locator('.chess-board .intersection').nth(35).waitFor();
    await resign.first().waitFor();
    await push();
    await resign.first().click();
    const asked = await dialog
      .waitFor({ timeout: 3000 })
      .then(() => true)
      .catch(() => false);
    const closed = await dialog
      .waitFor({ state: 'hidden', timeout: 15000 })
      .then(() => true)
      .catch(() => false);
    const mated = await page
      .locator('.ai-room.game-ended')
      .waitFor({ timeout: 5000 })
      .then(() => true)
      .catch(() => false);
    check(
      '认输窗开着时被将死：窗自己关掉，页面还在',
      asked && closed && mated && !errors.length,
      JSON.stringify({ asked, closed, mated, errors }),
    );

    await page.goto(link);
    await resign.first().waitFor();
    await breakIt();
    await push();
    const said = await page
      .locator('main > output[role="alert"]')
      .innerText({ timeout: 5000 })
      .catch(() => '');
    const retry = page.getByRole('button', { name: '重试' });
    const buttons = (await retry.count()) === 1;
    if (buttons) await retry.click();
    const again = await page
      .waitForFunction(
        () => !window.before && document.querySelector('.chess-board'),
        null,
        { timeout: 10000 },
      )
      .then(() => true)
      .catch(() => false);
    check(
      '界面出错时不变白：有一句话和「重试」，点了重新打开这一页',
      said.length > 5 && buttons && again,
      JSON.stringify({ said, buttons, again }),
    );
    await page.goto(link);
    await resign.first().waitFor();
    await breakIt();
    await push();
    await page
      .getByRole('link', { name: '返回棋社' })
      .click({ timeout: 5000 })
      .catch(() => {});
    const lobby = await drawn();
    check('出错页的「返回棋社」回到大厅', lobby, page.url());

    // A table opened from the lobby in the same document: Back has to bring the lobby.
    const alert = page.locator('main > output[role="alert"]');
    await page.goto(base + '/');
    await page.locator('.lobby-mode-ai').click();
    await page
      .locator(DIALOG)
      .getByRole('button', { name: '开始对弈' })
      .click();
    await resign.first().waitFor();
    // The board takes a move once the engine is up: the cannon to the middle.
    const square = page.locator('.chess-board .intersection');
    for (let tries = 0; tries < 60; tries++) {
      await square.nth(70).click();
      if (await page.locator('.chess-board .selected').count()) break;
      await sleep(250);
    }
    await breakIt();
    await square.nth(67).click();
    const shown = await alert
      .waitFor({ timeout: 5000 })
      .then(() => true)
      .catch(() => false);
    await page.goBack();
    check(
      '从大厅进棋桌后出错：按返回回到大厅',
      shown && (await drawn()) && page.url() === base + '/',
      `${shown} ${page.url()}`,
    );

    // The lobby the page came with holds taps until the program answers them (web/shell.ts):
    // also when the program throws the first time it draws.
    await page.addInitScript(() => {
      const getHours = Reflect.get(Date.prototype, 'getHours');
      if (sessionStorage.getItem('mended')) return;
      Date.prototype.getHours = function () {
        const root = document.getElementById('root');
        // The page's own script is done with the lobby once this mark is gone.
        if (root && !('drawn' in root.dataset)) throw new Error('broken');
        return getHours.call(this);
      };
    });
    await page.goto(base + '/');
    const early = await alert
      .waitFor({ timeout: 10000 })
      .then(() => true)
      .catch(() => false);
    await page.evaluate(() => sessionStorage.setItem('mended', '1'));
    await retry.click({ timeout: 5000 }).catch(() => {});
    check(
      '大厅第一次画就出错：「重试」点得动',
      early && (await drawn()),
      JSON.stringify({ early }),
    );
    await context.close();
  }

  // The map must have a way back even before the puzzle library arrives.
  {
    const context = await browser.newContext({
      viewport: VIEWPORT,
      locale: 'zh-CN',
      hasTouch: true,
      isMobile: true,
      serviceWorkers: 'block',
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    const library = '**/assets/endgames-*.js';
    let release;
    const pending = new Promise((resolve) => {
      release = resolve;
    });
    await page.route(library, async (route) => {
      await pending;
      await route.continue();
    });
    await page.goto(base + '/');
    const tower = page.locator('.lobby-endgames-map');
    const back = page.locator('.game-top-back');
    await tower.tap();
    await page.locator('.endgame-shell .puzzle-loading').waitFor();
    await back.tap();
    await tower.waitFor();
    release();
    await page.waitForLoadState('networkidle');
    check(
      '题库延迟时仍可返回，资源到达后没有误入关卡或残留地图',
      page.url() === base + '/' &&
        !(await page.locator('.endgame-shell').count()),
    );
    // Close a pending room dialog, then leave for the map. An earlier
    // create must not replace /ai/?endgames with a broken /ai/?room link.
    let deliver;
    const held = new Promise((resolve) => {
      deliver = resolve;
    });
    await page.route('**/api/game', async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      const response = await route.fetch();
      await held;
      await route.fulfill({ response });
    });
    await page.locator('.lobby-mode-friend').tap();
    const sent = page.waitForRequest(
      (request) =>
        request.url().endsWith('/api/game') && request.method() === 'POST',
    );
    await page.locator('.friend-dialog .primary-button').tap();
    await sent;
    await page.locator('.friend-dialog .dialog-x').tap();
    await tower.tap();
    await page.locator('.endgame-node.current').waitFor();
    const received = page.waitForResponse(
      (response) =>
        response.url().endsWith('/api/game') &&
        response.request().method() === 'POST',
    );
    deliver();
    const created = await received;
    await page.waitForLoadState('networkidle');
    check(
      '关掉建房弹窗后进图，迟到的建房响应不会把地图切到好友房',
      created.ok() &&
        page.url() === base + '/ai/?endgames' &&
        (await page.locator('.endgame-shell').isVisible()),
    );
    await page.locator('.map-continue button').tap();
    await page.locator('.chess-board').waitFor();
    const level = page.url();
    check(
      '从地图选关后进入隔离的棋盘',
      level.startsWith(base + '/ai/?endgame=') &&
        (await page.evaluate(() => crossOriginIsolated)),
    );
    await back.tap();
    await page.locator('.endgame-node.current').waitFor();
    await back.tap();
    await page.locator('.lobby-endgames-go').tap();
    await page.locator('.chess-board').waitFor();
    check('继续直达上一关', page.url() === level);
    await page.route(library, (route) => route.fulfill({ status: 404 }));
    await page.goto(base + '/');
    await tower.tap();
    const retry = page.locator('.endgame-shell .puzzle-loading button');
    await retry.waitFor();
    await page.unroute(library);
    const engines = [];
    page.on('worker', (worker) => engines.push(worker.url()));
    await retry.tap();
    await page.locator('.endgame-node.current').waitFor();
    check(
      '题库加载失败后在原地图重试，尚未启用引擎',
      page.url() === base + '/ai/?endgames' && !engines.length,
    );
    const engine = page.waitForEvent('worker', (worker) =>
      worker.url().endsWith('/engine-host.js'),
    );
    await page.locator('.map-continue button').tap();
    await engine;
    check(
      '重试后选关才启用引擎',
      await page.locator('.chess-board').isVisible(),
    );
    await context.close();
  }

  // Hold the daily board code indefinitely. Its absence must not hold
  // the card or the back button, or start a game after the user leaves.
  {
    const context = await browser.newContext({
      viewport: VIEWPORT,
      isMobile: true,
      hasTouch: true,
      locale: 'zh-CN',
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    const navigations = [];
    page.on('request', (r) => {
      if (r.isNavigationRequest() || r.url().includes('engine-host.js'))
        navigations.push(r.url());
    });
    let release;
    const hold = new Promise((resolve) => {
      release = resolve;
    });
    const chunk = '**/assets/daily-ui-*.js';
    await page.route(chunk, async (route) => {
      const response = await route.fetch();
      await hold;
      await route.fulfill({ response });
    });
    await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
    await page.locator('.lobby-daily').tap();
    const close = page.locator('.daily-loading .game-top-back');
    await close.waitFor();
    await page.evaluate(async () => {
      await Promise.all(
        document
          .getAnimations()
          .filter((a) => a.animationName === 'puzzle-round')
          .map((a) => a.finished),
      );
      // Enlarge the gap between popstate and the return snapshot. A late
      // module must not mount a board with the lobby URL as its engine base.
      const start = document.startViewTransition.bind(document);
      document.startViewTransition = (update) => {
        window.returning = true;
        return start(async () => {
          await new Promise((resolve) => setTimeout(resolve, 350));
          return update();
        });
      };
    });
    const loaded = page.waitForResponse(chunk);
    await page.goBack();
    await page.waitForFunction(() => window.returning, null, { polling: 10 });
    release();
    await loaded;
    await page.locator('.lobby-daily').waitFor();
    await sleep(450);
    check(
      '每日棋盘延迟到达时可立即返回，不重载也不偷启引擎',
      page.url() === base + '/' &&
        navigations.length === 1 &&
        !(await page.locator('.daily-head, .daily-loading').count()),
      navigations.join(', '),
    );
    await page.locator('.lobby-daily').tap();
    await page.locator('.daily-head').waitFor();
    check(
      '延迟资源就绪后可重新进入每日题',
      await page.locator('.chess-board').isVisible(),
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
    await page.locator('.practice-mates').waitFor();
    check(
      '重试后能加载杀法专练',
      await page.locator('.practice-mates').isVisible(),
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
    const retry = page.locator('.puzzle-loading .secondary-button');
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

  // ── The map, the lobby and the AI table are one document ──
  // A page arriving through a cross-document transition used to be laid out a
  // bar taller on Chrome for Android, then jump. Between these screens there
  // is no document change any more: each turn keeps the window's height.
  // Beside the board on a landscape tablet, the AI table once took its height
  // from 100dvh and so ignored the page's height.
  for (const { device, viewport, map } of [
    { device: '手机', viewport: VIEWPORT, map: true },
    { device: '横屏平板', viewport: { width: 1180, height: 820 }, map: false },
  ]) {
    const context = await browser.newContext({
      viewport,
      locale: 'zh-CN',
      hasTouch: true,
      isMobile: true,
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    await page.addInitScript(() => {
      window.turns = [];
      window.revealed = 0;
      addEventListener('pagereveal', (event) => {
        if (event.viewTransition) window.revealed++;
      });
      const start = document.startViewTransition.bind(document);
      // The lobby, or the AI table, which measures the window itself.
      const shell = () =>
        Math.round(
          document.querySelector('main.app-shell')?.getBoundingClientRect()
            .height ?? 0,
        );
      document.startViewTransition = (update) => {
        const transition = start(update);
        window.turns.push(
          transition.ready
            .then(async () => {
              const during = shell();
              await transition.finished;
              await new Promise((resolve) => setTimeout(resolve, 100));
              return [during, shell()];
            })
            .catch(() => null),
        );
        return transition;
      };
    });
    if (map) {
      await page.goto(base + '/ai/?endgames');
      await page.locator('.endgame-node').first().waitFor();
      await page.evaluate(() => (window.sameDocument = true));
      await page.locator('.game-top-back').tap();
    } else {
      await page.goto(base + '/');
      await page.evaluate(() => (window.sameDocument = true));
    }
    await page.locator('.club-nav').waitFor();
    await page.locator('.lobby-mode-ai').tap();
    await page
      .locator(DIALOG)
      .getByRole('button', { name: '开始对弈' })
      .tap({ timeout: 30000 });
    await page.locator('.ai-room .chess-board').waitFor();
    const heights = await page.evaluate(async () => [
      window.sameDocument && !window.revealed,
      await Promise.all(window.turns),
    ]);
    check(
      `${device}${map ? '地图回棋社、' : ''}棋社进人机对局都不换网页，转场中和转场后都是窗口高度`,
      heights[0] &&
        heights[1].length >= (map ? 2 : 1) &&
        heights[1].every(
          (turn) =>
            !!turn && turn.every((height) => height === viewport.height),
        ),
      JSON.stringify(heights),
    );
    await context.close();
  }

  // ── Nothing but the table itself is ever drawn as a table ──
  // While a friend room, a shared game or the AI's setup was on its way, a phone showed the
  // page as it looked long ago for a moment: the site's header, a card with 创建好友对局 or
  // 局势分析 on top, a full board pushed off the screen, in a room its guest had not joined.
  // Every frame from the first is looked at, with the server made slow to answer.
  {
    const owner = await browser.newContext();
    const hello = await owner.request.get(base + '/api/game');
    const made = await (
      await owner.request.post(base + '/api/game', {
        headers: { Origin: base },
        data: { action: 'create', name: '房主', side: 'red' },
      })
    ).json();
    const link = new URLSearchParams({
      fen: 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w',
      moves: 'h3e3',
    });
    let meanwhile;
    for (const [name, path, settled] of [
      ['点邀请链接进房', `/?room=${made.id}`, '.ready-card .ready-button'],
      ['直接打开人机页', '/ai/', DIALOG],
      ['打开分享的棋谱', `/ai/?${link}`, '.review-screen .chess-board'],
    ]) {
      const context = await browser.newContext({
        viewport: VIEWPORT,
        isMobile: true,
        hasTouch: true,
        locale: 'zh-CN',
        serviceWorkers: 'block',
      });
      const page = await context.newPage();
      await page.route('**/api/game', async (route) => {
        await sleep(400);
        await route.continue().catch(() => {});
      });
      await page.routeWebSocket('**/api/game/ws**', (ws) => {
        const server = ws.connectToServer();
        ws.onMessage(async (message) => {
          await sleep(400);
          // The host does something just as the guest sits down: the seat is asked for again,
          // and the guest still sees no table in between.
          if (!meanwhile && /"join"/.test(String(message)))
            meanwhile = await owner.request.post(base + '/api/game', {
              headers: { Origin: base },
              data: { action: 'ready', room: made.id, version: made.version },
            });
          server.send(message);
        });
      });
      await page.addInitScript(() => {
        const looks = (window.looks = new Set());
        const look = () => {
          requestAnimationFrame(look);
          const main = document.querySelector('main');
          if (!main) return;
          const shown = (selector) =>
            !!main.querySelector(selector)?.getClientRects().length;
          looks.add(
            JSON.stringify({
              waiting: shown('.room-loading'),
              board: shown('.chess-board'),
              bar: shown('.game-top-bar') || shown('.review-header'),
              old: shown('.site-header') || shown('.room-column .panel'),
              // Whoever sits at the top stays there.
              top: main.querySelector('.player-seat .player-name')?.textContent,
            }),
          );
        };
        look();
      });
      await page.goto(base + path);
      const arrived = await page
        .locator(settled)
        .first()
        .waitFor({ timeout: 20000 })
        .then(() => true)
        .catch(() => false);
      const looks = (await page.evaluate(() => [...window.looks])).map((look) =>
        JSON.parse(look),
      );
      const tables = looks.filter((look) => look.board || look.top);
      check(
        `${name}：从第一帧起，画出来的棋桌就是正式的布局`,
        hello.ok() &&
          arrived &&
          tables.length > 0 &&
          tables.every((look) => look.bar) &&
          !looks.some((look) => look.old) &&
          new Set(tables.map((look) => look.top)).size === 1 &&
          (!path.startsWith('/?room') ||
            (meanwhile?.ok() && looks.some((look) => look.waiting))),
        JSON.stringify({ made: made.id, arrived, looks }),
      );
      await context.close();
    }
    await owner.close();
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

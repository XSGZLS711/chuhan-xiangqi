// npm run test:layout  (builds, then: node tests/layout.test.mjs [--locale=vi,en] [--width=412,360] [--jobs=4])
// Opens the production build in Chromium (`vite preview`) in every language at every width,
// signed in and signed out, and fails when the header or a dialog leaves the screen, a dialog
// sits off centre, the page or a dialog scrolls sideways, a button cuts its own label, or
// other text is cut off (a player's name may end in an ellipsis: it is listed).
// Everything found lands in work/layout/: report.md and a screenshot of each failure.
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { availableParallelism } from 'node:os';
import { chromium } from 'playwright';

const args = process.argv.slice(2);
const option = (name) =>
  args.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
const list = (name, all) =>
  option(name)
    ? all.filter((value) => option(name).split(',').includes(String(value)))
    : all;
const LOCALES = list('locale', ['zh', 'en', 'vi']);
const WIDTHS = list(
  'width',
  [320, 360, 375, 390, 412, 430, 440, 768, 1024, 1280],
);
const JOBS = Number(option('jobs')) || Math.min(6, availableParallelism());
const OUT = 'work/layout';
// A real device at each width. Phones and the tablet are emulated as touch screens with a
// mobile viewport, so a page pushed wider than the screen behaves as on a phone: Chrome
// zooms out, and fixed dialogs centre in the wider page.
// `visible` is what a phone's browser leaves of the screen under its own bars (Chrome on a
// 360×640 Android, Safari on an iPhone SE and a 14, Chrome on a 412×915): the lobby must fit
// it without scrolling.
const DEVICES = {
  320: { height: 568, phone: true },
  360: { height: 780, phone: true, visible: 560 },
  375: { height: 667, phone: true, visible: 553 },
  390: { height: 844, phone: true, visible: 664 },
  412: { height: 915, phone: true, visible: 780 },
  430: { height: 932, phone: true, visible: 800 },
  440: { height: 956, phone: true, visible: 770 },
  768: { height: 1024, phone: true },
  1024: { height: 768, phone: false },
  1280: { height: 800, phone: false },
};
// One browser context per group: a page loads at the group's first width, and every check
// is then made at each width of the group by resizing (reloading for each would take
// several times as long).
const GROUPS = [
  [320, 360, 375, 390],
  [412, 430, 440, 768],
  [1024, 1280],
]
  .map((group) => group.filter((width) => WIDTHS.includes(width)))
  .filter((group) => group.length);
const BROWSER_LOCALE = { zh: 'zh-CN', en: 'en-US', vi: 'vi-VN' };
// Base UI dialogs (建房, 邀请, 改名, 对局规则, AI 开局设置, AI 认输) and alert dialogs (认输确认).
const DIALOG =
  '[data-slot="dialog-content"]:not([data-closed]), [data-slot="alert-dialog-content"]:not([data-closed])';
const ACCOUNT = {
  id: `layout-check-${randomBytes(6).toString('hex')}`,
  name: 'Trần Minh Khoa',
  email: 'tran.minh.khoa@example.com',
  token: randomBytes(32).toString('hex'),
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function run(command, commandArgs) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, commandArgs, { stdio: 'pipe' });
    let output = '';
    child.stdout.on('data', (chunk) => (output += chunk));
    child.stderr.on('data', (chunk) => (output += chunk));
    child.on('error', reject);
    child.on('close', (code) =>
      code === 0
        ? resolve(output)
        : reject(new Error(`${command} ${commandArgs.join(' ')}\n${output}`)),
    );
  });
}
const sql = (value) =>
  typeof value === 'number'
    ? String(value)
    : `'${value.replaceAll("'", "''")}'`;
async function d1(statements) {
  const file = `${OUT}/seed.sql`;
  await writeFile(file, statements.join(';\n') + ';\n');
  try {
    await run('npx', [
      'wrangler',
      'd1',
      'execute',
      'DB',
      '--local',
      '--file',
      file,
    ]);
  } finally {
    await rm(file, { force: true });
  }
}
// Leftovers from an interrupted run go too: every test account's id starts the same way.
const forgetAccounts = [
  "DELETE FROM archived_games WHERE user_id LIKE 'layout-check-%'",
  "DELETE FROM endgame_progress WHERE user_id LIKE 'layout-check-%'",
  "DELETE FROM sessions WHERE user_id LIKE 'layout-check-%'",
  "DELETE FROM identities WHERE user_id LIKE 'layout-check-%'",
  "DELETE FROM users WHERE id LIKE 'layout-check-%'",
];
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

/** The production build on this machine. Sign-in needs a Google client, which only the
 * owner's .dev.vars has; placeholder values in this process's environment are enough for
 * the server to offer it, so the 登录 button shows as it does on the site. They are written
 * nowhere, and the button is never pressed. */
async function startPreview() {
  const port = await freePort();
  const server = spawn(
    'npx',
    ['vite', 'preview', '--port', String(port), '--strictPort'],
    {
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: true,
      env: {
        ...process.env,
        CLOUDFLARE_INCLUDE_PROCESS_ENV: 'true',
        GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID || 'layout-check',
        GOOGLE_CLIENT_SECRET:
          process.env.GOOGLE_CLIENT_SECRET || 'layout-check',
      },
    },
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
      // Without a cookie this answers without touching D1, which is still being seeded.
      if ((await fetch(`${base}/api/me`)).ok) return { base, stop };
    } catch {}
    await sleep(250);
  }
  stop();
  throw new Error(`vite preview 没有启动：\n${log}`);
}

/** A player talking to the room API directly, as tests/online.test.mjs does. */
function player(base, cookie = '') {
  return {
    get cookie() {
      return cookie;
    },
    async request(method, path, body) {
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
    },
  };
}

/** Four timed rooms (10 minutes, 5 a move, then 60 s byoyomi) between the signed-in account (red) and an anonymous friend (black): one
 * being played, one the friend has resigned after a few moves, one where only the account
 * has pressed 准备, so the card over the board is still up, and one where the friend has
 * asked to take back a move. The two with a clock running are made anew for every step that
 * opens them: a slow run lasts longer than the five minutes a move, and once those are up
 * the result screen covers the board that is measured. */
async function makeRooms(me, friend) {
  async function room(both = true) {
    const made = await me.request('POST', '/api/game', {
      action: 'create',
      name: 'Nguyễn Minh Khoa',
      clockMinutes: 10,
      clockMoveLimit: 300,
      clockByoyomi: 60,
      side: 'red',
      undoRule: 'ask',
    });
    let step = await friend.request('POST', '/api/game', {
      action: 'join',
      room: made.id,
      version: made.version,
      name: 'Lan Anh',
    });
    for (const who of both ? [me, friend] : [me])
      step = await who.request('POST', '/api/game', {
        action: 'ready',
        room: made.id,
        version: step.version,
      });
    return step;
  }
  const playing = async () => (await room()).id;
  const waiting = await room(false);
  let ended = await room();
  const act = async (who, action, extra = {}) =>
    (ended = await who.request('POST', '/api/game', {
      action,
      room: ended.id,
      version: ended.version,
      ...extra,
    }));
  await act(me, 'move', { from: 64, to: 67 });
  await act(friend, 'move', { from: 19, to: 22 });
  await act(me, 'move', { from: 70, to: 52 });
  await act(friend, 'resign');
  const asked = async () => {
    let step = await room();
    for (const [who, action, extra] of [
      [me, 'move', { from: 64, to: 67 }],
      [friend, 'move', { from: 19, to: 22 }],
      [friend, 'undo', {}],
    ])
      step = await who.request('POST', '/api/game', {
        action,
        room: step.id,
        version: step.version,
        ...extra,
      });
    return step.id;
  };
  return { playing, asked, ended: ended.id, waiting: waiting.id };
}

// ── What is measured, inside the page ──
/** Runs in the page: what is wrong with the page (`popup` null) or with one open popup. */
function inspect({ width, popup, centered }) {
  const problems = [];
  const allowed = [];
  const px = (n) => `${Math.round(n * 10) / 10} px`;
  const describe = (el) => {
    let text = el.tagName.toLowerCase();
    // shadcn parts are named by data-slot; their classes are mostly Tailwind utilities.
    const slot = el.getAttribute('data-slot');
    const classes = [...el.classList].filter((c) =>
      /^[a-z][a-z0-9-]*$/.test(c),
    );
    if (slot) text += `[${slot}]`;
    else if (classes.length) text += '.' + classes.slice(0, 3).join('.');
    // What a person reads: hidden menus and panels inside it are left out.
    const label = (el.getAttribute('aria-label') || el.innerText || '')
      .trim()
      .replace(/\s+/g, ' ');
    if (label)
      text += `「${label.length > 40 ? label.slice(0, 40) + '…' : label}」`;
    return text;
  };
  const shown = (el) => {
    if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }))
      return false;
    const box = el.getBoundingClientRect();
    return box.width > 1 && box.height > 1;
  };
  // The part of the box anyone can see: ancestors that clip their overflow cut it.
  // (The body's and the root's overflow belong to the viewport, measured on its own.)
  const seen = (el, within = document.body) => {
    let { left, right } = el.getBoundingClientRect();
    for (
      let a = el.parentElement;
      a && a !== within && a !== document.body;
      a = a.parentElement
    ) {
      if (getComputedStyle(a).overflowX === 'visible') continue;
      const box = a.getBoundingClientRect();
      left = Math.max(left, box.left);
      right = Math.min(right, box.right);
    }
    return { left, right };
  };
  /** The outermost visible elements under `root` (itself excluded) reaching past `limit`;
   * with `inside`, what `root` itself scrolls out of sight counts too. */
  /** Positioned out of the flow, itself or by an ancestor below `root`. */
  const placed = (el, root) => {
    for (let a = el; a && a !== root; a = a.parentElement)
      if (['absolute', 'fixed'].includes(getComputedStyle(a).position))
        return true;
    return false;
  };
  function reaching(root, limit, most = 3, inside = false) {
    const found = [];
    for (const el of root.querySelectorAll('*')) {
      if (found.length >= most) break;
      if (found.some((f) => f.contains(el)) || !shown(el)) continue;
      // A backdrop covering the widened page follows the overflow; it does not cause it.
      const box = el.getBoundingClientRect();
      if (
        getComputedStyle(el).position === 'fixed' &&
        box.left <= 0.5 &&
        box.right >= innerWidth - 0.5
      )
        continue;
      const { right } = seen(el, inside ? root : document.body);
      const edge = typeof limit === 'number' ? limit : limit(placed(el, root));
      if (right > edge + 0.5) found.push(el);
    }
    return found.map(describe).join('；');
  }
  /** Outermost visible elements under `root` that reach past either side of the screen. */
  function outside(root) {
    const found = [];
    for (const el of [root, ...root.querySelectorAll('*')]) {
      if (found.some((f) => f.contains(el)) || !shown(el)) continue;
      const { left, right } = seen(el);
      if (right - left <= 0) continue;
      const over = Math.max(-left, right - width);
      if (over > 0.5) {
        found.push(el);
        const inside = reaching(el, width);
        problems.push({
          kind: '超出视口',
          element: describe(el),
          detail: `超出 ${px(over)}（左 ${px(left)}，右 ${px(right)}，屏宽 ${width} px）${inside ? `，伸出去的有：${inside}` : ''}`,
        });
      }
    }
  }
  /** The lines of text under `el`, as laid out: an ellipsis or a clip does not shorten them. */
  function lines(el) {
    const rects = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let node; (node = walker.nextNode());) {
      if (!node.textContent.trim() || !shown(node.parentElement)) continue;
      range.selectNodeContents(node);
      rects.push(...[...range.getClientRects()].filter((r) => r.width > 0));
    }
    return rects;
  }
  /** A label cut short: a box in the button hides its overflow while the text runs past its
   * sides (an ellipsis, cut glyphs) or a whole line falls outside it; or a box around the
   * button hides the part of the label that does not fit. With `alone`, the boxes inside are
   * left to their own check. */
  function cut(button, alone = false) {
    for (const el of [button, ...(alone ? [] : button.querySelectorAll('*'))]) {
      if (!el.textContent.trim() || !shown(el)) continue;
      const style = getComputedStyle(el);
      if (style.display === 'inline' || style.overflowX === 'visible') continue;
      const box = el.getBoundingClientRect();
      const left = box.left + el.clientLeft;
      const right = left + el.clientWidth;
      const top = box.top + el.clientTop;
      const bottom = top + el.clientHeight;
      const text = lines(el);
      if (!text.length) continue;
      const start = Math.min(...text.map((r) => r.left));
      const end = Math.max(...text.map((r) => r.right));
      const hidden = text.filter((r) => {
        const middle = (r.top + r.bottom) / 2;
        return middle < top || middle > bottom;
      }).length;
      if (
        el.scrollWidth > el.clientWidth &&
        (end > right + 1 || start < left - 1)
      )
        return `${describe(el)} 宽 ${px(right - left)}，文字要 ${px(end - start)}（overflow: ${style.overflowX}${style.textOverflow === 'ellipsis' ? '，显示省略号' : ''}）`;
      if (hidden)
        return `${describe(el)} 高 ${px(bottom - top)}，${hidden} 行文字在框外（overflow: ${style.overflowY}）`;
    }
    const text = lines(button);
    if (!text.length) return null;
    const start = Math.min(...text.map((r) => r.left));
    const end = Math.max(...text.map((r) => r.right));
    // A list that scrolls sideways is not cutting anything off.
    for (
      let a = button.parentElement;
      a && a !== document.body;
      a = a.parentElement
    ) {
      const style = getComputedStyle(a);
      if (!['hidden', 'clip'].includes(style.overflowX)) continue;
      const box = a.getBoundingClientRect();
      if (end > box.right + 1 || start < box.left - 1)
        return `被 ${describe(a)} 裁掉：文字在 ${px(start)}–${px(end)}，外框只到 ${px(box.left)}–${px(box.right)}（overflow: ${style.overflowX}）`;
    }
    return null;
  }
  const BUTTONS =
    'button, summary, [role="button"], [role="tab"], [role="menuitem"], a[class*="button"], a.lobby-mode';
  const POPUPS = '[role="dialog"], [role="alertdialog"], [role="menu"]';
  const NAMES = '.player-name, .profile-name, .result-player-name > strong';
  function buttons(root) {
    const own = root.matches(BUTTONS) ? [root] : [];
    for (const button of [...own, ...root.querySelectorAll(BUTTONS)]) {
      // The page leaves open popups to their own check.
      if (root === document.body && button.closest(POPUPS)) continue;
      if (!shown(button)) continue;
      const how = cut(button);
      if (how)
        problems.push({
          kind: '按钮文字被截断',
          element: describe(button),
          detail: how,
        });
    }
    // Text outside buttons: a line that ends in an ellipsis or loses its end to a box that
    // clips. A name the player typed may be cut (it can be any length), so names are listed.
    const seenText = new Set();
    // A line kept for screen readers only sits in a 1 px box that clips it.
    const unseen = (el) => {
      for (let a = el; a && a !== document.body; a = a.parentElement) {
        const box = a.getBoundingClientRect();
        if (
          box.width <= 1 &&
          getComputedStyle(a).overflowX !== 'visible' &&
          getComputedStyle(a).position === 'absolute'
        )
          return true;
      }
      return false;
    };
    for (const el of root.querySelectorAll('*')) {
      if (el.closest(BUTTONS) || el.closest('.brand')) continue;
      if (root === document.body && el.closest(POPUPS)) continue;
      const own = [...el.childNodes].some(
        (node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim(),
      );
      if (!own || !shown(el) || unseen(el)) continue;
      // The outermost box that cuts it says it once. What runs past a one-line box with no
      // text of its own (a level's dots and stars after its goal) is cut as well.
      const style = getComputedStyle(el);
      const how =
        cut(el, true) ||
        (['hidden', 'clip'].includes(style.overflowX) &&
        el.scrollWidth > el.clientWidth + 1
          ? `${describe(el)} 宽 ${px(el.clientWidth)}，里面的要 ${px(el.scrollWidth)}（overflow: ${style.overflowX}）`
          : null);
      if (!how || seenText.has(how)) continue;
      seenText.add(how);
      (el.closest(NAMES) ? allowed : problems).push({
        kind: el.closest(NAMES) ? '名字省略号（名字可长可短）' : '文字被截断',
        element: describe(el),
        detail: how,
      });
    }
    // The brand may end in an ellipsis by design (PR #17): it is listed, not failed.
    for (const brand of root.querySelectorAll('.brand')) {
      if (!shown(brand)) continue;
      const how = cut(brand);
      if (how)
        allowed.push({
          kind: '品牌名省略号（按设计允许）',
          element: describe(brand),
          detail: how,
        });
    }
  }
  /** The popup, or a box in it that scrolls, being wider inside than it is. */
  function sideways(root) {
    for (const el of [root, ...root.querySelectorAll('*')]) {
      const style = getComputedStyle(el);
      const scrolls =
        el === root || ['auto', 'scroll'].includes(style.overflowX);
      if (!scrolls || !shown(el) || el.scrollWidth <= el.clientWidth) continue;
      const box = el.getBoundingClientRect();
      // What flows past the edge of the content is what scrollWidth counts; what is placed
      // (a corner close button) may sit in the padding.
      const padding = box.left + el.clientLeft + el.clientWidth;
      const content = padding - parseFloat(style.paddingRight);
      const inside = reaching(el, (out) => (out ? padding : content), 3, true);
      problems.push({
        kind: '内部横向滚动',
        element: describe(el),
        detail: `scrollWidth ${el.scrollWidth} > clientWidth ${el.clientWidth}（overflow-x: ${style.overflowX}）${inside ? `，撑宽的有：${inside}` : ''}`,
      });
    }
  }

  if (!popup) {
    const page = document.scrollingElement;
    if (page.scrollWidth > page.clientWidth || innerWidth > width + 0.5) {
      const inside = reaching(document.body, width, 5);
      problems.push({
        kind: '页面横向滚动',
        element: inside || 'html',
        detail: `页面宽 ${page.scrollWidth} px，屏宽 ${width} px${innerWidth > width + 0.5 ? `，手机会把页面缩小成 ${innerWidth} px 宽` : ''}`,
      });
    }
    for (const header of document.querySelectorAll('header, .game-top-bar'))
      if (shown(header)) outside(header);
    buttons(document.body);
    return { problems, allowed };
  }
  const root = [...document.querySelectorAll(popup)].filter(shown).at(-1);
  if (!root) {
    problems.push({
      kind: '没有打开',
      element: popup,
      detail: '找不到可见的弹窗',
    });
    return { problems, allowed };
  }
  outside(root);
  if (centered) {
    const box = root.getBoundingClientRect();
    const left = box.left;
    const right = width - box.right;
    if (Math.abs(left - right) > 1)
      problems.push({
        kind: '弹窗没有居中',
        element: describe(root),
        detail: `左边距 ${px(left)}，右边距 ${px(right)}，差 ${px(Math.abs(left - right))}`,
      });
  }
  if (root.matches('.club-dialog')) {
    const box = root.getBoundingClientRect();
    if (
      Math.abs(box.top - (innerHeight - box.bottom)) > 1 ||
      Math.min(box.left, box.top) < 12
    )
      problems.push({
        kind: '首页卡片弹窗应在屏幕中央，四边留空',
        element: describe(root),
        detail: `边距左 ${px(box.left)}，上 ${px(box.top)}，下 ${px(innerHeight - box.bottom)}`,
      });
  }
  // The create dialog holds all it has on every screen, without scrolling.
  const create = root.matches('.create-dialog')
    ? root
    : root.querySelector('.create-dialog');
  if (create && create.scrollHeight > create.clientHeight + 1)
    problems.push({
      kind: '弹窗需要上下滚动',
      element: describe(create),
      detail: `scrollHeight ${create.scrollHeight} > clientHeight ${create.clientHeight}`,
    });
  sideways(root);
  buttons(root);
  return { problems, allowed };
}

/** Moves every animation that ends to its end (entrances, fades, a dialog's zoom), so what
 * is measured is where things come to rest, and a closed dialog's backdrop is gone at once.
 * Loops keep running. */
async function finish(page) {
  await page.evaluate(async () => {
    const frame = () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      );
    // A window that has just opened stands at opacity 0, with nothing running yet.
    const late = performance.now() + 2000;
    while (
      document.querySelector('[data-starting-style]') &&
      performance.now() < late
    )
      await frame();
    for (let round = 0; round < 5; round++) {
      const ending = document
        .getAnimations()
        .filter(
          (a) =>
            ['running', 'paused'].includes(a.playState) &&
            a.effect?.getComputedTiming().endTime !== Infinity,
        );
      if (!ending.length) break;
      for (const animation of ending)
        try {
          animation.finish();
        } catch {}
      await frame();
    }
    await frame();
  });
}

/** The one of these that is on screen, for controls that move between layouts. */
async function visible(page, selectors) {
  const found = page.locator(selectors.join(', ')).filter({ visible: true });
  return (await found.count()) ? found.first() : null;
}
/** Clicks like a person; a control pushed off the screen (which the checks report) is
 * still pressed, so the dialog behind it gets checked too. */
async function tap(locator) {
  try {
    await locator.click({ timeout: 3000 });
  } catch {
    await locator.dispatchEvent('click');
  }
}
/** Desktop shows the action as a button; phones as a button in the top bar or the bottom
 * row, or in the top bar's menu. */
async function press(page, icon, menus) {
  const direct = await visible(page, [
    `.desktop-game-actions button:has(svg.${icon})`,
    `.ai-desktop-actions button:has(svg.${icon})`,
    `header button:has(svg.${icon})`,
    `.game-top-bar > button:has(svg.${icon})`,
    `.game-action-bar button:has(svg.${icon})`,
  ]);
  if (direct) return tap(direct);
  const menu = await visible(page, menus);
  if (!menu) throw new Error(`找不到 ${icon} 的入口`);
  await menu.click();
  const item = page
    .locator(
      `[role="menuitem"]:has(svg.${icon}), .mobile-action-panel button:has(svg.${icon})`,
    )
    .filter({ visible: true })
    .first();
  await item.waitFor({ timeout: 5000 });
  await item.click();
}

// A local calendar day with a one-move challenge. Let the game write
// today's record, then roll the still-open lobby into the following day.
const stepClose = (page) =>
  page
    .locator('[data-slot="dialog-content"]')
    .locator('.dialog-x, .ai-setup-close');
/** On a page inside a dialog no ✕ shows, and Esc, a tap outside and Android's Back each go
 * back to the page before, `before`, and no further. `open` gets to the inner page again. */
async function oneStepBack(page, open, before) {
  const ways = {
    Esc: () => page.keyboard.press('Escape'),
    点窗口外面: () => page.mouse.click(4, 4),
    // What Android's Back does; desktop Chrome has no such button.
    系统返回: () =>
      page.evaluate(() => {
        const last = window.closeWatchers?.at(-1);
        if (!last) throw new Error('没有接住系统返回');
        last.requestClose();
      }),
  };
  for (const [way, leave] of Object.entries(ways)) {
    if (await stepClose(page).isVisible())
      throw new Error('子页面不应有 ✕，只留左上角的返回');
    // A tap while the page is still opening is ignored.
    await finish(page);
    await leave();
    await page
      .locator(before)
      .waitFor({ timeout: 5000 })
      .catch(() => {
        throw new Error(way + '应只退回上一层');
      });
    await open();
    await page.locator('.step-back').waitFor();
  }
}
/** A second tap while a page of a dialog is still growing out of the first lands on the root,
 * not outside the dialog: the page stays open. */
async function tapTwice(page) {
  await page.goto('/');
  await tap(page.locator('.lobby-mode-ai'));
  const row = page.locator('.opening-row');
  await row.waitFor();
  await finish(page);
  const box = await row.boundingBox();
  const at = [box.x + 24, box.y + box.height - 4];
  await page.mouse.click(...at);
  await page.waitForFunction(
    () => document.documentElement.dataset.puzzlePage === 'step',
    null,
    { polling: 'raf', timeout: 5000 },
  );
  await page.mouse.click(...at);
  await finish(page);
  if (!(await page.locator('.opening-kinds').isVisible()))
    throw new Error('连点两下，选开局不应又关掉');
}
/** 让子: a tap on a square of the board in the dialog. */
const giveAway = (page, n) =>
  page.locator('.step-board .intersection').nth(n).dispatchEvent('click');
/** A visible height a fraction of a pixel over the compact mark: a later resize event, as a
 * phone sends when a menu opens, must leave the create dialog as it was. */
async function steadyDialog(page) {
  const size = page.viewportSize();
  await page.setViewportSize({ width: 366, height: 741 });
  await page.goto('/');
  await page.locator('.lobby-mode-friend').waitFor();
  const set = (top) =>
    page.evaluate((top) => {
      document.documentElement.style.setProperty('--safe-top', top);
      return new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(done)),
      );
    }, top);
  await set('0px');
  await set('0.6px');
  await page.locator('.lobby-mode-friend').click();
  await page.locator('.handicap-open').waitFor();
  await finish(page);
  const height = () =>
    page.locator('.club-panel').evaluate((el) => el.offsetHeight);
  const before = await height();
  await page.evaluate(() => {
    dispatchEvent(new Event('resize'));
    return new Promise((done) =>
      requestAnimationFrame(() => requestAnimationFrame(done)),
    );
  });
  const after = await height();
  await page.setViewportSize(size);
  if (before !== after)
    throw new Error(`建房弹窗的高度从 ${before} 跳到 ${after}`);
}
/** The first answer to 创建对局 is lost after the server made the room. */
async function lostAnswer(page) {
  const made = [];
  await page.route('**/api/game', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    const response = await route.fetch();
    made.push((await response.json()).id);
    if (made.length === 1) return route.abort('timedout');
    await route.fulfill({ response });
  });
  await page.goto('/');
  await page.locator('.lobby-mode-friend').click();
  await page.locator('.create-dialog form .primary-button').click();
  await page.locator('.in-room .ready-card').waitFor();
  await page.unroute('**/api/game');
  if (made.length !== 2 || made[0] !== made[1])
    throw new Error('重试应得到同一间房 ' + made);
  if (!page.url().endsWith('?room=' + made[0]))
    throw new Error('没有进入建好的房间 ' + page.url());
}
/** The windows of a friend room that ask for a yes: a request from the other side takes no tap
 * in the frame it opens, and 认输 waiting for its yes goes when the friend asks or the game ends. */
async function friendAsks(page, base) {
  const host = player(base);
  await host.request('GET', '/api/game');
  let state = await host.request('POST', '/api/game', {
    action: 'create',
    name: '小明',
    clockMinutes: 0,
    side: 'red',
    undoRule: 'ask',
  });
  const read = async () =>
    (state = await host.request('GET', `/api/game?room=${state.id}`));
  const act = async (action, extra = {}) => {
    await read();
    state = await host.request('POST', '/api/game', {
      action,
      room: state.id,
      version: state.version,
      ...extra,
    });
  };
  const request = page.locator('.offer-dialog');
  const confirm = page.locator('.small-window:not(.offer-dialog)');
  const gone = (window) => window.waitFor({ state: 'hidden' });
  const resign = async () => {
    await press(page, 'lucide-flag', ['.game-more', '.actions-trigger']);
    await confirm.waitFor();
  };
  await page.goto(`/?room=${state.id}`);
  await tap(page.locator('.ready-card .ready-button').first());
  await act('ready');
  await act('move', { from: 64, to: 67 });
  // The bar holds only the chat until the 已准备 stamps have gone.
  await page.locator('.game-more').waitFor();
  // The tap that was on its way to the board, in the very frame the window opens.
  const early = page.evaluate(
    () =>
      new Promise((done) => {
        const look = () => {
          const yes = document.querySelector('.offer-dialog button:last-child');
          if (!yes) return requestAnimationFrame(look);
          yes.click();
          done();
        };
        look();
      }),
  );
  await act('offer-draw');
  await early;
  await sleep(300);
  await read();
  if (state.result || !state.offer)
    throw new Error('提和的小窗刚出现，误点就成了和棋');
  await tap(request.locator('button').first());
  await gone(request);
  const again = await act('offer-draw').then(
    () => '可以',
    (error) => error.message,
  );
  if (!again.includes('already-asked'))
    throw new Error('同一个局面被婉拒后又能提和：' + again);
  // A rematch invitation only shows on the bar, so it leaves the 认输 window alone.
  await resign();
  await act('offer-rematch');
  await page.locator('.mobile-offer-bar').waitFor();
  if (!(await confirm.isVisible())) throw new Error('邀请重开把认输窗关了');
  await act('cancel-offer');
  await act('undo');
  await request.waitFor();
  await gone(confirm);
  await tap(request.locator('button').first());
  await gone(request);
  await resign();
  await act('resign');
  await page.locator('.result-screen').waitFor();
  await gone(confirm);
}
/** A friend who followed the invitation in one browser and opens it again in another. */
async function seatAgain(page, base) {
  const [host, friend] = [player(base), player(base)];
  for (const who of [host, friend]) await who.request('GET', '/api/game');
  const send = (who, body) => who.request('POST', '/api/game', body);
  const made = await send(host, {
    action: 'create',
    name: '小明',
    clockMinutes: 0,
    side: 'red',
    undoRule: 'ask',
  });
  const first = new WebSocket(
    `${base.replace(/^http/, 'ws')}/api/game/ws?room=${made.id}`,
    { headers: { cookie: friend.cookie, Origin: base } },
  );
  await new Promise((resolve, reject) => {
    first.onopen = resolve;
    first.onerror = reject;
  });
  first.send(
    JSON.stringify({
      t: 'act',
      action: 'join',
      version: made.version,
      name: '小红',
    }),
  );
  const room = () => host.request('GET', `/api/game?room=${made.id}`);
  while (!(await room()).players.black) await sleep(100);
  await page.goto(`/?room=${made.id}`);
  await page.locator('.watch-note').waitFor();
  if (!(await page.locator('.game-top-title span').isVisible()))
    throw new Error('观战时顶栏没有说明');
  // The seat is kept for a moment after the first page has gone.
  first.close();
  await page.locator('.watch-note button').click({ timeout: 40000 });
  await page.locator('.ready-card .ready-invite').waitFor();
  // Then a name, from the seat on a phone too.
  await page.locator('.player-bar .inline-link').click();
  await page.locator('.field-input').fill('阿红');
  await page.locator('.save-name').click();
  await page.locator('.field-input').waitFor({ state: 'hidden' });
  const { players } = await room();
  if (players.black.name !== '阿红')
    throw new Error('坐回座位再改名没有生效：' + JSON.stringify(players));
  await page.goto('/');
  await tap(page.locator('.club-me'));
  await tap(page.locator('.profile-rename'));
  await page.locator('.field-input').fill('小青');
  await page.locator('.save-name').click();
  const named = (name) =>
    page.locator('.profile-rename', { hasText: name }).waitFor();
  await named('小青');
  // One typed and left with Back is not taken.
  await tap(page.locator('.profile-rename'));
  await page.locator('.field-input').fill('没存');
  await page.goBack();
  await page.locator('.field-input').waitFor({ state: 'hidden' });
  await tap(page.locator('.club-me'));
  await named('小青');
}
async function dailyReturn(page) {
  const noon = (n) => new Date(2026, 11, n, 12);
  await page.clock.setFixedTime(noon(16));
  await page.goto('/');
  await page.locator('.lobby-daily').waitFor();
  const today = Date.UTC(2026, 11, 16) / 86400000;
  await page.evaluate(
    (day) =>
      localStorage.setItem(
        'chuhan-training-days-v1',
        JSON.stringify([1, 2, 3].map((n) => [day - n, 'test', 3])),
      ),
    today,
  );
  await page.reload();
  const check = async (date, days, complete) => {
    await page.waitForFunction(
      (n) =>
        document.querySelector('.club-calendar b')?.textContent === String(n),
      date,
    );
    const state = await page.locator('.lobby-daily').evaluate((el) => ({
      label: el.innerText,
      days: el.querySelector('.club-fire').textContent,
      color: getComputedStyle(el.querySelector('.club-spark-body')).stopColor,
    }));
    if (
      state.label.includes('已完成') ||
      state.days !== days + ' 天' ||
      state.color !== (complete ? 'rgb(255, 30, 39)' : 'rgb(165, 165, 165)')
    )
      throw new Error(
        '日期、连续天数或火花颜色不正确 ' + JSON.stringify(state),
      );
  };
  await check(16, 3, false);
  await page.locator('.lobby-daily').click();
  await page.locator('.puzzle-answer:visible').click();
  await page.locator('.daily-answer .primary-button').click();
  await page.locator('.puzzle-result .primary-button').click();
  await check(16, 4, true);
  await page.reload();
  await check(16, 4, true);
  await page.clock.setFixedTime(noon(17));
  await page.evaluate(() =>
    document.dispatchEvent(new Event('visibilitychange')),
  );
  await check(17, 4, false);
}

// ── One language, one group of widths, signed in or out, the club or the AI page ──
const results = [];
const allowedList = [];
const errors = [];
let checks = 0;

async function session(task, base, rooms, states) {
  const { locale, widths, signedIn, part } = task;
  const { phone } = DEVICES[widths[0]];
  const context = await browser.newContext({
    baseURL: base,
    viewport: { width: widths[0], height: DEVICES[widths[0]].height },
    deviceScaleFactor: 2,
    isMobile: phone,
    hasTouch: phone,
    locale: BROWSER_LOCALE[locale],
    storageState: signedIn ? states.me : states.friend,
  });
  context.setDefaultTimeout(15000);
  // `oneStepBack` closes the last one, as Android's Back would.
  await context.addInitScript(() => {
    const Watcher = window.CloseWatcher;
    if (!Watcher) return;
    window.closeWatchers = [];
    window.CloseWatcher = class extends Watcher {
      constructor() {
        super();
        window.closeWatchers.push(this);
      }
      destroy() {
        window.closeWatchers.splice(window.closeWatchers.indexOf(this), 1);
        super.destroy();
      }
    };
  });
  await context.addInitScript((code) => {
    try {
      localStorage.setItem('chuhan-locale', code);
    } catch {}
    // Copying fails here, so the room's invite button opens the 邀请 dialog (the fallback
    // that shows the link to copy by hand) rather than copying the link.
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: () => Promise.reject(new Error('layout check')) },
    });
    // With \`__holdEngine\` set, the engine's answers are kept from the page, so the AI stays
    // thinking for as long as the check takes.
    const Engine = window.Worker;
    window.Worker = class extends Engine {
      set onmessage(handler) {
        super.onmessage = (event) => {
          if (
            window.__holdEngine &&
            event.data?.type === 'line' &&
            event.data.line?.startsWith('bestmove')
          )
            return;
          handler(event);
        };
      }
    };
  }, locale);
  const page = await context.newPage();
  const who = signedIn ? '已登录' : '未登录';
  const shot = async (view, width) => {
    const file = `${OUT}/${locale}-${width}-${signedIn ? 'in' : 'out'}-${view.replace(/[^\p{L}\p{N}]+/gu, '-')}.png`;
    await page.screenshot({ path: file }).catch(() => {});
    return file;
  };
  // Installed windows can put system bars inside the layout viewport.
  // Also exercise a visual resize without a matching CSS viewport resize.
  async function checkPhone(view, selector) {
    const sizes = [
      [320, 568, 24, 24],
      // The system can change insets without a window or visual resize.
      [320, 667, 0, 0],
      [320, 667, 44, 34],
      [360, 788, 32, 24],
      [412, 760, 24, 24],
      [430, 650, 24, 24],
      [440, 956, 62, 34],
      [390, 780, 0, 0, 90],
      [360, 720, 0, 0, 160],
      [320, 720, 24, 24, 152],
    ].filter(([width]) => widths.includes(width));
    if (!sizes.length) return;
    const cdp = await context.newCDPSession(page);
    const original = page.viewportSize();
    try {
      for (const [width, height, top, bottom, covered = 0] of sizes) {
        await page.setViewportSize({ width, height });
        await cdp.send('Emulation.setSafeAreaInsetsOverride', {
          insets: { top, bottom },
        });
        if (covered)
          await page.evaluate((height) => {
            Object.defineProperty(visualViewport, 'height', {
              configurable: true,
              value: height,
            });
            visualViewport.dispatchEvent(new Event('resize'));
          }, height - covered);
        await finish(page);
        checks++;
        const issue = await page.evaluate(
          ({ selector, width, top, bottom }) => {
            const limit = visualViewport.height - bottom;
            const targets = [];
            for (const part of selector.split(',')) {
              const visible = [...document.querySelectorAll(part)].filter(
                (el) => el.clientHeight,
              );
              if (!visible.length) return `未找到可见控件 ${part}`;
              targets.push(...visible);
            }
            for (const el of targets) {
              const rect = el.getBoundingClientRect();
              if (rect.top < top - 1 || rect.bottom > limit + 1)
                return `${el.getAttribute('class')} 范围 ${Math.round(rect.top)}–${Math.round(rect.bottom)}，安全区 ${top}–${limit}`;
            }
            for (const el of document.querySelectorAll(
              '.growth-body, .club-settings, .mate-practice, .review-screen, .ai-setup, .position-editor, .club-panel',
            )) {
              if (el.scrollHeight > el.clientHeight + 1)
                return `${el.className} 需要滚动 ${el.scrollHeight - el.clientHeight} px`;
            }
            const page = document.scrollingElement;
            if (page.scrollWidth > page.clientWidth || innerWidth > width + 0.5)
              return '页面需要横向滚动';
            return '';
          },
          { selector, width, top, bottom },
        );
        if (issue)
          results.push({
            locale,
            width,
            who,
            view,
            kind: '手机一屏',
            element: selector,
            detail: `${width}×${height} ${issue}`,
            screenshot: await shot(view + '-safe-' + height, width),
          });
      }
    } finally {
      await page.evaluate(() => {
        delete visualViewport.height;
        visualViewport.dispatchEvent(new Event('resize'));
      });
      await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: {} });
      await cdp.detach();
      await page.setViewportSize(original);
      await finish(page);
    }
  }
  /** Every width of the group, the page resized to each in turn. */
  async function check(view, popup = null, centered = true, oneScreen = false) {
    const sizes = widths.flatMap((width) => {
      const { height, visible } = DEVICES[width];
      const sizes = [{ width, height }];
      if (oneScreen && visible) sizes.unshift({ width, height: visible });
      if (oneScreen && width === 375)
        sizes.unshift({ width: 374, height: 674 });
      if (oneScreen && [320, 375, 440].includes(width))
        sizes.unshift({ width: height, height: width });
      if (oneScreen && width === 320)
        sizes.unshift({ width: 480, height: 320 });
      return sizes;
    });
    for (const { width, height } of sizes) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => document.fonts.ready);
      await finish(page);
      checks++;
      const found = await page.evaluate(inspect, { width, popup, centered });
      if (oneScreen) {
        const { overflow, collapsed } = await page.evaluate(() => {
          const nav = document.querySelector('.club-nav');
          const end = nav?.getBoundingClientRect().top ?? innerHeight;
          const cards = document.querySelector('.lobby-choices');
          const gallery = document.querySelector(
            "[data-detail='gallery'] .growth-body",
          );
          const covered = cards
            ? document.querySelector('.site-header').getBoundingClientRect()
                .bottom - cards.getBoundingClientRect().top
            : 0;
          const rects = Array.from(
            document.querySelectorAll(
              '.lobby-choices > *, .practice-lessons > *, .profile-main > *, .recent-games li, .mate-actions, .profile-legal',
            ),
            (el) => el.getBoundingClientRect().bottom - end,
          );
          return {
            collapsed:
              cards &&
              Array.from(cards.children).some(
                (card) => card.getBoundingClientRect().height < 40,
              ),
            overflow: Math.max(
              document.scrollingElement.scrollHeight - innerHeight,
              gallery ? gallery.scrollHeight - gallery.clientHeight : 0,
              covered,
              ...rects,
            ),
          };
        });
        if (collapsed)
          found.problems.push({
            kind: '大厅入口高度不足',
            element: '.lobby-choices',
            detail: `${width}×${height} 有入口高度不足 40 px`,
          });
        if (overflow > 1)
          found.problems.push({
            kind: '内容超出一屏',
            element: '.is-lobby',
            detail: `${width}×${height} 多出 ${overflow.toFixed(1)} px`,
          });
        // Chrome on Android lays the page out as if its address bar always
        // showed. Once a swipe hides the bar, 100dvh is a bar taller than
        // that, and the lobby must still not scroll.
        const lobby = page.locator('.app-shell.is-lobby');
        if (await lobby.count()) {
          const measured = await page.evaluate(() => {
            const style = document.documentElement.style;
            const measured = style.getPropertyValue('--page-height');
            style.setProperty('--page-height', innerHeight + 56 + 'px');
            return measured;
          });
          await page.mouse.move(width / 2, height / 2);
          await page.mouse.wheel(0, 200);
          await page.waitForTimeout(150);
          const scrolled = await page.evaluate((measured) => {
            const y = scrollY;
            scrollTo(0, 0);
            const style = document.documentElement.style;
            if (measured) style.setProperty('--page-height', measured);
            else style.removeProperty('--page-height');
            return y;
          }, measured);
          if (scrolled > 0)
            found.problems.push({
              kind: '大厅可以滚动',
              element: '.is-lobby',
              detail: `${width}×${height} 地址栏收起后页面滚动了 ${scrolled} px`,
            });
        }
      }
      for (const item of found.allowed)
        allowedList.push({ locale, width, who, view, ...item });
      if (!found.problems.length) continue;
      const screenshot = await shot(
        oneScreen ? view + '-' + height : view,
        width,
      );
      for (const problem of found.problems)
        results.push({ locale, width, who, view, ...problem, screenshot });
    }
  }
  // Check actual taps, including the one that dismisses the menu over the board.
  async function checkDock(mode) {
    if (!phone) return;
    const puzzle = ['daily', 'level', 'mate'].includes(mode);
    const leisure = mode === 'leisure';
    const ai = mode === 'ai';
    const bar = page.locator('.game-action-bar');
    const buttons = bar.locator('button');
    async function order(items, icons) {
      const found = await items.evaluateAll(
        (nodes, names) =>
          nodes.map((el, i) =>
            el.querySelector('svg.lucide-' + names[i])
              ? names[i]
              : el.textContent,
          ),
        icons,
      );
      checks++;
      if (found.length !== icons.length || found.join() !== icons.join())
        throw new Error(mode + ' 操作顺序不符 ' + found.join(' / '));
    }
    await order(
      buttons,
      puzzle
        ? ['eye', 'lightbulb', 'undo-2', 'rotate-ccw']
        : [
            'ellipsis',
            ai ? 'lightbulb' : 'message-circle',
            'undo-2',
            'git-branch',
          ],
    );
    if (!leisure) {
      const tools = page.locator('.game-top-bar > button:not(.game-top-back)');
      if (mode === 'friend') {
        if (
          (await tools.count()) !== 2 ||
          !(await page.locator('.mobile-connect').isVisible()) ||
          !(await page.locator('.mobile-invite').isVisible())
        )
          throw new Error('好友房右上工具不符');
      } else await order(tools, puzzle && mode !== 'daily' ? ['heart'] : []);
    }
    if (puzzle) {
      await page.locator('.puzzle-record').tap();
      await page.locator('.record-sheet').waitFor();
      await page.keyboard.press('Escape');
      await page.locator('.record-sheet').waitFor({ state: 'hidden' });
      return;
    }
    await bar.locator('.game-more').tap();
    const menu = page.locator('.game-menu-popover');
    await menu.waitFor();
    await finish(page);
    await order(menu.locator('[role="menuitem"]'), [
      'handshake',
      'flag',
      ...(ai || leisure ? ['rotate-ccw'] : []),
      'scroll-text',
    ]);
    const covered = await menu.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const button = document
        .querySelector('.game-more')
        .getBoundingClientRect();
      if (
        Math.abs(box.left - button.left) > 2 ||
        box.bottom > button.top - 5 ||
        box.top < 0
      )
        return '菜单没有靠左向上展开';
      for (const node of document.querySelectorAll(
        '.player-avatar, .player-name, .presence-dot, .player-clock, .leisure-name b, .leisure-name small',
      )) {
        const r = node.getBoundingClientRect();
        if (
          r.width &&
          r.height &&
          r.left < box.right &&
          r.right > box.left &&
          r.top < box.bottom &&
          r.bottom > box.top
        )
          return '菜单遮住 ' + node.className;
      }
      return '';
    });
    if (covered) throw new Error(covered);
    const target = await buttons.last().boundingBox();
    await page.touchscreen.tap(
      target.x + target.width / 2,
      target.y + target.height / 2,
    );
    await menu.waitFor({ state: 'hidden' });
    if (
      await page.locator('.analysis-controls, .leisure-table.is-trying').count()
    )
      throw new Error('点菜单外误入推演');
    if (leisure) return;
    await buttons.last().tap();
    await page.locator('.analysis-controls').waitFor();
    if (await buttons.nth(2).isEnabled()) throw new Error('空推演可悔棋');
    await buttons.last().tap();
    await page.locator('.analysis-controls').waitFor({ state: 'hidden' });
  }

  async function step(view, body) {
    try {
      await body();
    } catch (error) {
      errors.push({
        where: `${locale} · ${widths.join('/')} px · ${who} · ${view}`,
        message: error.message.split('\n')[0],
        screenshot: await shot(`出错-${view}`, page.viewportSize().width),
      });
    }
  }
  async function dialog(view, open, selector = DIALOG, centered = true) {
    await step(view, async () => {
      await open();
      await page.locator(selector).first().waitFor({ state: 'visible' });
      await check(view, selector, centered);
      if (selector === '.friend-dialog')
        await checkPhone(
          view,
          '.club-panel, .timing-label span, .club-panel .primary-button',
        );
      if (selector === '.ai-dialog')
        await checkPhone(view, '.club-panel, .club-panel .primary-button');
      await page.keyboard.press('Escape');
      await finish(page);
      await page.locator(DIALOG).first().waitFor({ state: 'hidden' });
    });
  }
  async function menu(view, details, panel) {
    await step(view, async () => {
      await tap(page.locator(`${details} > summary`));
      await page.locator(panel).waitFor({ state: 'visible' });
      await check(view, panel, false);
      await page.evaluate((selector) => {
        document.querySelector(selector).open = false;
      }, details);
    });
  }

  if (part === 'club') {
    const verifyRecords = locale === 'zh' && widths.includes(390);
    // Other layouts play levels on the same account. Each return to the
    // lobby can bring their progress down, including between two games.
    if (verifyRecords && signedIn)
      await page.addInitScript(() => {
        window.addEventListener('chuhan-endgames-synced', () => {
          window.__lobbySynced = true;
        });
      });
    await step('大厅', async () => {
      await page.goto('/');
      await page.locator('.game-lobby').waitFor();
      await page.locator('.club-me').first().waitFor();
      await check('大厅', null, true, true);
      await checkPhone(
        '大厅',
        '.site-header, .club-nav button, .lobby-choices > *',
      );
      if (
        (await page.locator('.club-nav button').count()) !== 3 ||
        (await page
          .locator('.lobby-explore,.game-lobby [href*="edit"]')
          .count())
      )
        throw new Error('大厅出现重复入口');
      if (widths.includes(440)) {
        await page.setViewportSize({ width: 440, height: 956 });
        await finish(page);
        const geometry = await page
          .locator('.lobby-choices > *')
          .evaluateAll((tiles) =>
            tiles.map((tile) => {
              const { x, y, width, height } = tile.getBoundingClientRect();
              return [x, y, width, height].map(Math.round);
            }),
          );
        if (
          JSON.stringify(geometry) !==
          JSON.stringify([
            [23, 395, 257, 159],
            [23, 566, 257, 159],
            [292, 395, 125, 329],
            [23, 736, 294, 88],
            [329, 736, 88, 88],
          ])
        )
          throw new Error('五格位置偏移 ' + JSON.stringify(geometry));
      }
    });
    await step('娱乐', async () => {
      const tile = page.locator('.lobby-leisure');
      await tap(tile);
      const popup = page.locator('.leisure-dialog');
      await popup.waitFor();
      await check('娱乐', '.leisure-dialog', true, true);
      const options = popup.locator('.leisure-options button:enabled');
      if ((await options.count()) !== 2)
        throw new Error('两种娱乐玩法均应可用');
      // Compare the seeded account and guest archives across both real
      // endings. The rest of the matrix only needs to measure the boards.
      const records = async () => {
        const { origins } = await context.storageState({ indexedDB: true });
        const site = origins.find((item) => item.origin === base);
        const archive = site?.indexedDB?.find(
          (db) => db.name === 'chuhan-archive',
        );
        if (!archive) throw new Error('缺少已有对局，无法检查娱乐局的战绩隔离');
        return JSON.stringify([
          archive.stores.find((s) => s.name === 'games')?.records,
          site.localStorage
            .filter((item) =>
              /^chuhan-(training-|endgames-(stars|solved|record|last)$)/.test(
                item.name,
              ),
            )
            .sort((a, b) => a.name.localeCompare(b.name)),
        ]);
      };
      // Back from a table, the lobby arrives already dimmed: its backdrop must
      // not fade in from clear again once the turn ends.
      const leave = async (button) => {
        await page.evaluate(() => {
          const seen = (window.__backdrop = []);
          const sample = () => {
            const backdrop = document.querySelector(
              '[data-slot="dialog-overlay"]',
            );
            if (backdrop && !document.documentElement.dataset.tableTurn)
              seen.push(+getComputedStyle(backdrop).opacity);
            if (seen.length < 40) requestAnimationFrame(sample);
          };
          requestAnimationFrame(sample);
        });
        await tap(button);
        await page.waitForFunction(() => window.__backdrop.length >= 40);
        const lowest = await page.evaluate(() =>
          Math.min(...window.__backdrop),
        );
        if (lowest < 0.9)
          throw new Error(
            `返回娱乐后背景遮罩重新淡入（最低透明度 ${lowest.toFixed(2)}），会闪一下`,
          );
      };
      for (const [index, name] of ['翻翻棋', '揭棋'].entries()) {
        if (verifyRecords && signedIn)
          await page.waitForFunction(() => window.__lobbySynced);
        const snapshot = verifyRecords ? await records() : null;
        await tap(popup.locator('.leisure-pick button').last());
        await tap(options.nth(index));
        await page.locator('.leisure-board').waitFor();
        await check(name, null, true, true);
        await checkDock('leisure');
        if (
          (await page.locator('.leisure-point[data-down]').count()) !==
          (index === 0 ? 32 : 30)
        )
          throw new Error(name + ' 暗子数不对');
        await tap(page.locator('.leisure-rule-button'));
        await page.locator('.leisure-rules').waitFor();
        await check(name + '规则', '.leisure-dialog-body', false);
        await tap(page.locator('.leisure-dialog-body .dialog-x'));
        if (snapshot) {
          const square = (i) => page.locator(`[data-square="${i}"]`);
          if (index === 0) await square(13).click();
          else {
            // Move the open general. Revealing a black elephant on 65 can
            // let the computer take the general before the resignation.
            await square(85).click();
            await square(84).click();
          }
          await page.locator('.leisure-point[data-landing]').waitFor();
          await page.locator('.leisure-point:enabled').first().waitFor();
          await page.locator('.leisure-table .game-more').click();
          await page.locator('.leisure-resign').click();
          await page.locator('.leisure-actions button').last().click();
          await page.locator('.leisure-verdict').waitFor();
          // Check the actual ending before remounting the lobby and syncing.
          await finish(page);
          if ((await records()) !== snapshot)
            throw new Error(name + ' 改动了普通棋局或练习记录');
          if (signedIn)
            await page.evaluate(() => {
              window.__lobbySynced = false;
            });
          await leave(page.locator('.leisure-actions button').first());
        } else await leave(page.locator('.leisure-back'));
        await popup.waitFor();
        await finish(page);
      }
      for (const [index, name] of ['翻翻棋', '揭棋'].entries()) {
        await tap(popup.locator('.leisure-pick button').first());
        await tap(options.nth(index));
        // Not the card that holds its place while the room is made: a check that fell
        // between the two found neither.
        await page.locator('section.leisure-card').waitFor();
        if (await page.locator('.leisure-point').count())
          throw new Error(name + ' 准备前不应发子');
        await check(name + '好友待局', '.leisure-card', true, true);
        if (verifyRecords) {
          if (signedIn) await page.waitForFunction(() => window.__lobbySynced);
          const room = new URL(page.url()).searchParams.get('room');
          const guest = player(base);
          const joined = await guest.request('POST', '/api/game', {
            room,
            action: 'join',
            name: 'Lan Anh',
            version: 0,
          });
          await guest.request('POST', '/api/game', {
            room,
            action: 'ready',
            version: joined.version,
          });
          await page.locator('.leisure-seal').waitFor();
          await tap(page.locator('.leisure-prepare'));
          await page.locator('.leisure-point:enabled').first().waitFor();
          const before = await records();
          if (index === 0) {
            await page.locator('[data-square="14"]').click();
            // The room's answer closes an open menu, so it has to be in first.
            await page.locator('[data-square="14"]:not([data-down])').waitFor();
          } else {
            // The cannon takes a covered piece, and the friend speaks while it is in the
            // air. The room hands the same board over again for the chat, which used to
            // bring back the piece held up beside its square (2026-12).
            await page.evaluate(() => {
              window.__heldUp = 0;
              const watch = () => {
                if (document.querySelector('.leisure-trophy'))
                  window.__heldUp++;
                if (window.__heldUp >= 0) requestAnimationFrame(watch);
              };
              requestAnimationFrame(watch);
            });
            await page.locator('[data-square="64"]').click();
            await page.locator('[data-square="1"]').click();
            await page
              .locator('.capture-flight')
              .waitFor({ state: 'attached' });
            const flying = await guest.request('GET', '/api/game?room=' + room);
            await guest.request('POST', '/api/game', {
              room,
              action: 'chat',
              emote: 'smile',
              version: flying.version,
            });
            await page.locator('.avatar-emote').waitFor();
            await page
              .locator('.capture-flight')
              .waitFor({ state: 'detached' });
            const heldUp = await page.evaluate(() => {
              const frames = window.__heldUp;
              window.__heldUp = -1;
              return frames;
            });
            if (heldUp)
              throw new Error(
                `揭棋好友局：吃子飞行时对方说话，棋子又被举起（${heldUp} 帧）`,
              );
          }
          await page.locator('.leisure-table .game-more').click();
          await page.locator('.leisure-resign').click();
          await page
            .locator('.leisure-dialog-body .leisure-actions button')
            .last()
            .click();
          await page.locator('.leisure-verdict').waitFor();
          await finish(page);
          if ((await records()) !== before)
            throw new Error(name + ' 好友局改动了普通棋局或练习记录');
          if (signedIn)
            await page.evaluate(() => {
              window.__lobbySynced = false;
            });
          await page
            .locator('.leisure-dialog-body .leisure-actions button')
            .first()
            .click();
        } else await tap(page.locator('.leisure-back'));
        await popup.waitFor();
        await finish(page);
      }
      if ((await tile.evaluate((el) => getComputedStyle(el).opacity)) !== '0')
        throw new Error('展开时不应同时显示原按钮');
      await tap(popup.locator('.dialog-x'));
      await finish(page);
      await popup.waitFor({ state: 'hidden' });
      if ((await tile.evaluate((el) => getComputedStyle(el).opacity)) !== '1')
        throw new Error('收回后娱乐按钮没有恢复');
    });
    await step('我的', async () => {
      // Exercise a full page with long spectator labels and a sync error on
      // the shortest phones. Keep the local copies out of the test account.
      const unavailable = signedIn && widths.includes(320);
      if (unavailable)
        await page.route('**/api/games*', (route) =>
          route.fulfill({ status: 503 }),
        );
      if (!signedIn || unavailable) {
        await page.evaluate(
          ({ id, unavailable }) =>
            new Promise((resolve, reject) => {
              const request = indexedDB.open('chuhan-archive');
              request.onerror = () => reject(request.error);
              request.onsuccess = () => {
                const db = request.result;
                const tx = db.transaction('games', 'readwrite');
                const store = tx.objectStore('games');
                const get = store.get(id);
                get.onsuccess = () => {
                  const game = get.result;
                  if (unavailable) {
                    game.viewerSide = null;
                    game.moves = Array(115).fill('a1a2');
                  }
                  for (let i = 1; i <= 6; i++)
                    store.put({
                      ...game,
                      id: id + '-' + i,
                      date: new Date(
                        Date.parse(game.date) + (unavailable ? i : -i) * 60000,
                      ).toISOString(),
                    });
                };
                tx.oncomplete = () => {
                  db.close();
                  resolve();
                };
                tx.onabort = () => reject(tx.error);
              };
            }),
          { id: rooms.archived, unavailable },
        );
      }
      await tap(page.locator('.club-me'));
      await page.locator('.profile-page').waitFor();
      if (!signedIn) await page.locator('.profile-sign-in').waitFor();
      await page.locator('.profile-insights').waitFor();
      await page.locator('.recent-games li').first().waitFor();
      if (unavailable)
        await page.locator('.recent-games [role="alert"]').waitFor();
      // Games only watched are in the list, and in none of the four numbers.
      const [played, ...results] = (
        await page.locator('.profile-stats strong').allTextContents()
      ).map(Number);
      if (played !== results.reduce((sum, n) => sum + n, 0))
        throw new Error('「我的」的对局数和胜、和、负对不上');
      await check('我的', null, true, true);
      await checkPhone(
        '我的',
        '.profile-bar, .recent-games li, .club-nav button',
      );
      if (!signedIn) {
        const prev = page.locator('.recent-pages button').first();
        const next = page.locator('.recent-pages button').last();
        const games = page.locator('.recent-games li');
        const link = () => games.first().locator('a').getAttribute('href');
        const first = await link();
        if (
          !first.includes('back=me') ||
          !(await prev.isDisabled()) ||
          (await games.count()) !== 3
        )
          throw new Error('最近对局首页或复盘链接不正确');
        await tap(next);
        if ((await games.count()) !== 3 || first === (await link()))
          throw new Error('下一页应显示另外三局');
        await tap(next);
        if ((await games.count()) !== 1 || !(await next.isDisabled()))
          throw new Error('末页应只显示最后一局');
        await tap(prev);
        await tap(prev);
        if (first !== (await link())) throw new Error('返回首页应显示最近三局');
      }
      for (const button of await page
        .locator('.profile-insights button')
        .all()) {
        await tap(button);
        await page.locator('.growth-body').waitFor();
        await check('实战表现与开局');
        await tap(page.locator('.profile-back'));
        await page.locator('.profile-insights').waitFor();
      }
      await tap(page.locator('.profile-settings'));
      await page.locator('.theme-options').waitFor();
      await check('设置', null, true, true);
      await checkPhone('设置', '.profile-bar, .profile-legal');
      await tap(page.locator('.theme-options button[data-board-theme="jade"]'));
      await page.locator('html[data-board-theme="jade"]').waitFor();
      await tap(page.locator('.theme-options button[data-board-theme="wood"]'));
      await tap(page.locator('.profile-back'));
      await page.locator('.profile-stats').waitFor();
      await page.goBack();
      await page.locator('.game-lobby').waitFor();
    });
    await step('练习', async () => {
      await tap(page.locator('.lobby-growth'));
      await page.locator('.practice-mates').waitFor();
      await check('练习', null, true, true);
      await checkPhone(
        '练习',
        '.profile-bar, .practice-lessons > *, .club-nav button',
      );
      if (
        (await page.locator('.practice-lessons > *').count()) !== 4 ||
        (await page.locator('.practice-workshop').count()) !== 1
      )
        throw new Error('练习入口不正确');
      await tap(page.locator('.practice-mates'));
      const themes = page.locator('.mate-themes [data-pattern]');
      await themes.first().waitFor();
      await check('杀法专练', null, true, true);
      await checkPhone('杀法专练', '.profile-bar, .mate-start');
      if (
        (await themes.count()) !== 7 ||
        (await page.locator('.mate-themes .position-diagram').count()) !== 7
      )
        throw new Error('杀法分类不全');
      // 1–3 moves: no smothered mate is that short, so its row is off.
      await tap(page.locator('.mate-bands button').nth(1));
      if (
        (await page
          .locator('.mate-themes [data-pattern="smothered"]')
          .getAttribute('aria-disabled')) !== 'true' ||
        !(
          await page
            .locator('.mate-themes [data-pattern="horse-cannon"]')
            .getAttribute('href')
        )?.endsWith('&band=1')
      )
        throw new Error('按步数筛选不对');
      await tap(page.locator('.mate-bands button').first());
      await tap(page.locator('.profile-back'));
      await tap(page.locator('.practice-book'));
      await page.locator('.growth-filters').waitFor();
      await check('错题本');
      await tap(page.locator('.profile-back'));
      await tap(page.locator('.practice-gallery'));
      await tap(page.locator('.gallery-steps button').first());
      await check('棋形图鉴', null, true, true);
      const galleryStart = page.locator('.gallery-practice');
      const setup = page.locator('.gallery-setup');
      const galleryStep = page.locator('.gallery-steps output');
      const patterns = page.locator('.gallery-list:not([hidden]) button');
      const chosen = setup.locator('.opening-row[data-set]');
      if (await page.locator('.ai-level').count())
        throw new Error('图鉴应在点击开始练习后再显示难度');
      await tap(galleryStart);
      await setup.getByRole('slider').waitFor();
      if (
        (await galleryStep.textContent()) !== '0/1' ||
        (await patterns.count()) !== 9 ||
        (await chosen.count()) !== 1
      )
        throw new Error('当头炮回退演示后仍应能开始开局对练');
      await page.keyboard.press('Escape');
      await setup.waitFor({ state: 'detached' });
      await tap(patterns.last());
      await check('图鉴屏风马', null, true, true);
      await checkPhone('图鉴屏风马', '.profile-bar, .gallery-practice');
      const name = (await patterns.last().textContent()).trim();
      await tap(galleryStart);
      await setup.getByRole('slider').press('Home');
      if (
        (await galleryStep.textContent()) !== '4/4' ||
        !(await chosen.textContent()).includes(name)
      )
        throw new Error('屏风马未带上指定开局');
      await check('图鉴开局设置', '.gallery-setup');
      await tap(setup.locator('.ai-setup-close'));
      await setup.waitFor({ state: 'detached' });
      await tap(page.locator('.gallery-line button').first());
      if ((await galleryStep.textContent()) !== '1/4')
        throw new Error('屏风马未跳回第一着');
      await tap(page.locator('.gallery-tabs button').last());
      if (
        (await patterns.count()) !== 7 ||
        (await galleryStart.count()) ||
        (await galleryStep.textContent()) !== '3/3'
      )
        throw new Error('经典杀法应仅展示棋形和走法');
      await check('图鉴杀法', null, true, true);
      await tap(page.locator('.profile-back'));
      await page.locator('.practice-mates').waitFor();
      await page.goBack();
      await page.locator('.game-lobby').waitFor();
      if (await page.locator('.is-lobby[data-enter]').count())
        throw new Error('返回大厅不应重播入场动画');
    });
    if (signedIn) {
      await menu('语言菜单', '.locale-menu', '.locale-panel');
      // 对局规则 is under 设置 in 我的.
      await dialog('对局规则', async () => {
        await tap(page.locator('.club-me'));
        await tap(page.locator('.profile-bar button'));
        await tap(page.locator('.club-settings .profile-row'));
      });
      await step('回到大厅', async () => {
        await tap(page.locator('.profile-back'));
        await page.locator('.profile-stats').waitFor();
        await page.goBack();
        await page.locator('.game-lobby').waitFor();
      });
      await dialog(
        '首页人机设置',
        () => tap(page.locator('.lobby-mode-ai')),
        '.ai-dialog',
      );
      await dialog(
        '建房',
        () => tap(page.locator('.lobby-mode-friend')),
        '.friend-dialog',
      );
      // 让子 is a page over the same dialog's fields, and its row then says who gives what.
      await dialog(
        '建房（让子）',
        async () => {
          await tap(page.locator('.lobby-mode-friend'));
          await tap(page.locator('.handicap-open'));
          for (const n of [1, 7]) await giveAway(page, n);
          await tap(page.locator('.side-switch button').nth(1));
          await check('好友让子', DIALOG);
          await oneStepBack(
            page,
            () => tap(page.locator('.handicap-open[data-set]')),
            '.create-dialog form .side-choice button:nth-child(2).selected',
          );
          await checkPhone('好友让子', '.setup-step .primary-button');
          await tap(page.locator('.setup-step .primary-button'));
        },
        '.friend-dialog',
      );
      // A timed game, the 每步加时 tab: every timing row enabled.
      await dialog('建房（计时规则）', async () => {
        await tap(page.locator('.lobby-mode-friend'));
        const clock = page.locator(DIALOG).locator('.clock-select');
        await clock.first().waitFor({ state: 'visible' });
        await finish(page);
        await clock.first().click();
        await page
          .locator('[role=option]')
          .filter({ visible: true })
          .nth(1)
          .click();
        await tap(page.locator(DIALOG).locator('.timing-choice button').nth(1));
        await clock.nth(2).waitFor({ state: 'visible' });
      });
    }
    // Before the first game: the 准备 card over the board, the account's seat sealed 已准备.
    await step('好友房准备', async () => {
      await page.goto(`/?room=${rooms.waiting}`);
      await page.locator('.in-room .ready-card').waitFor();
      await check('好友房准备');
    });
    await dialog('下一局规则', async () => {
      await tap(page.locator('.next-terms'));
      await tap(page.locator('.handicap-open'));
      await giveAway(page, 0);
      await tap(page.locator('.setup-step .primary-button'));
    });
    // Both players say a long phrase, before the game and during it, and it must show whole.
    // The room is read over HTTP with the two messages added and its clock held, so neither
    // speech goes after five seconds nor do parallel sessions meet the chat's rate limit.
    await step('好友房气泡', async () => {
      let speaking = true;
      await page.routeWebSocket(
        (url) => url.pathname.startsWith('/api/'),
        (socket) => (speaking ? socket.close() : socket.connectToServer()),
      );
      const isRoom = (url) =>
        url.pathname === '/api/game' && url.searchParams.has('room');
      try {
        // The same for someone who found both seats taken, and then one of them left.
        const watched = (free) => (room) => {
          room.you = null;
          room.players.black = { name: 'Lan Anh', online: !free, free };
        };
        for (const [name, id, change] of [
          ['准备', rooms.waiting],
          ['对局', await rooms.playing()],
          ...(signedIn
            ? []
            : [
                ['观战，座位满', rooms.waiting, watched(false)],
                ['观战，座位空出', rooms.waiting, watched(true)],
              ]),
        ]) {
          let now;
          await page.route(isRoom, async (route) => {
            try {
              const response = await route.fetch({
                url: `${base}/api/game?room=${id}`,
              });
              const room = await response.json();
              now ??= room.serverNow;
              room.serverNow = now;
              room.chat = [
                { side: 'red', text: '', phrase: 'greet', at: now },
                { side: 'black', text: '', phrase: 'hurry', at: now },
              ];
              change?.(room);
              await route.fulfill({ response, json: room });
            } catch {
              // The page went on to the next room while this was being read.
            }
          });
          await page.goto(`/?room=${id}`);
          await page.locator('.avatar-bubble').nth(1).waitFor();
          await check(`好友房气泡（${name}）`);
          await page.unroute(isRoom);
        }
      } finally {
        speaking = false;
        await page.unroute(isRoom);
      }
    });
    await step('好友房', async () => {
      await page.goto(`/?room=${await rooms.playing()}`);
      await page
        .locator('.in-room .player-bar .player-tag')
        .first()
        .waitFor({ state: 'attached' });
      await check('好友房');
      await checkDock('friend');
      await checkPhone(
        '好友房',
        '.game-top-bar, .game-action-bar button, .chess-board',
      );
    });
    if (signedIn) {
      // Dispatched: on the narrowest phones the link can be cut off (the room's own check
      // reports that), and the dialog behind it is still worth checking.
      await dialog('改名', () =>
        page.locator('.player-bar .inline-link').first().dispatchEvent('click'),
      );
      await dialog('邀请', async () => {
        const button = await visible(page, [
          '.mobile-invite',
          '.room-line .room-link',
          '.ready-invite',
        ]);
        if (!button) throw new Error('找不到邀请入口');
        await tap(button);
      });
      // Phones and the portrait tablet chat from the bottom row: phrases, emotes, a line to type.
      if (DEVICES[widths[0]].phone)
        await dialog(
          '聊天',
          () => tap(page.locator('.dock-chat-button')),
          '[data-slot="sheet-content"]',
        );
      await dialog('认输确认', () =>
        press(page, 'lucide-flag', ['.game-more', '.actions-trigger']),
      );
      // The friend has asked to take back a move: a small dialog in the middle asks.
      await step('对方请求悔棋', async () => {
        await page.goto(`/?room=${await rooms.asked()}`);
        await page.locator('.offer-dialog').waitFor({ state: 'visible' });
        await check('对方请求悔棋', DIALOG, true);
      });
      await step('好友房终局', async () => {
        await page.goto(`/?room=${rooms.ended}`);
        await page.locator('.game-ended').waitFor({ state: 'attached' });
        // The result screen opens over the finished game a moment later. Measure it once
        // it has settled: SVG text (the river on a board in flight) measures out of place
        // mid-animation, and a slow runner caught it there.
        await page.locator('.result-screen').waitFor();
        await page.waitForFunction(() =>
          document
            .querySelector('.result-screen')
            ?.getAnimations({ subtree: true })
            .every(
              (a) =>
                a.playState !== 'running' ||
                a.effect?.getComputedTiming().iterations === Infinity,
            ),
        );
        await check('好友房终局');
      });
    }
    if (locale === 'zh' && widths.includes(440) && !signedIn)
      await step('每日挑战返回与跨日', () => dailyReturn(page));
    if (locale === 'zh' && widths.includes(390) && !signedIn) {
      await step('建房弹窗不跳动', () => steadyDialog(page));
      await step('子页面连点不误关', () => tapTwice(page));
      await step('建房回应丢失', () => lostAnswer(page));
      await step('好友房请求小窗', () => friendAsks(page, base));
      await step('换浏览器坐回座位', () => seatAgain(page, base));
    }
  } else {
    // Signed out, the engine is held back, so the setup dialog and the review show it
    // loading, as everyone first sees them; signed in, both are checked once it is ready
    // (the review from its saved analysis, as on a second visit).
    if (!signedIn) await context.route('**/ai/engine-host.js', () => {});
    await step('AI 开局设置', async () => {
      await page.goto('/ai/');
      await page
        .locator(
          `.ai-setup .primary-button:has(svg.lucide-bot)${signedIn ? ':not([disabled])' : '[disabled]'}`,
        )
        .waitFor({ timeout: 30000 });
      await check('AI 页（开局设置下）');
      await check(
        signedIn ? 'AI 开局设置' : 'AI 开局设置（引擎加载中）',
        DIALOG,
      );
      await checkPhone('AI 开局设置', '.ai-setup');
    });
    // The pages that take the place of the setup's fields need no engine.
    if (!signedIn)
      await step('选开局和让子', async () => {
        const chips = (row) => page.locator('.opening-chips').nth(row);
        const square = (n) => giveAway(page, n);
        await tap(page.locator('.opening-row'));
        await tap(chips(1).locator('button').nth(3));
        await check('选开局', DIALOG);
        await checkPhone('选开局', '.ai-setup');
        await tap(chips(0).locator('button').last());
        await check('走出开局', DIALOG);
        await tap(page.locator('.opening-paste'));
        await page.locator('.opening-text').fill('h2e2 zzzz');
        await check('贴棋谱', DIALOG);
        await tap(page.locator('.step-back'));
        // 让子 is done on this same board: the page stays, a tap takes a piece off.
        const give = page.locator('.opening-tool').first();
        await tap(give);
        for (const n of [1, 7]) await square(n);
        // 执黑 turns the board, and the AI still gives, now red's pieces.
        const given = page.locator('.step-board .given-away');
        for (const side of [1, 0]) {
          await tap(page.locator('.side-switch button').nth(side));
          await page
            .locator('.side-switch button')
            .nth(side)
            .and(page.locator('[aria-pressed="true"]'))
            .waitFor();
          const pieces = await given
            .locator('.piece')
            .evaluateAll((all) =>
              all.map((el) => el.classList.contains('red')),
            );
          if (pieces.length !== 2 || pieces.some((red) => red !== (side === 1)))
            throw new Error('换边后让子应跟着人走');
        }
        await check('让子', DIALOG);
        await oneStepBack(
          page,
          async () => {
            await tap(chips(0).locator('button').last());
            await tap(give);
          },
          '.opening-kinds',
        );
        await checkPhone('让子', '.ai-setup');
        for (const n of [31, 58]) await square(n);
        if (await page.locator('.setup-step .primary-button').isEnabled())
          throw new Error('双方中兵都拿掉，将帅照面，不应能继续');
        await check('让子（将帅照面）', DIALOG);
        for (const n of [31, 58]) await square(n);
        await tap(give);
        if (await given.count()) throw new Error('让完的子应从棋盘上消失');
        for (const n of [70, 67]) await square(n);
        await tap(page.locator('.opening-tool').last());
        await page.locator('.opening-name').fill('让双马 · 中炮');
        await check('保存开局', DIALOG);
        await tap(page.locator('.step-actions .primary-button'));
        await tap(page.locator('.step-back'));
        await check('存过的开局', DIALOG);
        await tap(page.locator('.opening-saved-pick'));
        await tap(page.locator('.setup-step > .primary-button'));
        await check('AI 开局设置（自定义开局）', DIALOG);
        await tap(page.locator('.opening-row'));
        await tap(chips(0).locator('button').first());
        await tap(page.locator('.step-back'));
      });
    if (signedIn) {
      await step('AI 对局页', async () => {
        await page.locator('.ai-setup .primary-button').click();
        await page.locator(DIALOG).first().waitFor({ state: 'hidden' });
        await page.locator('.ai-room.in-room').waitFor();
        await check('AI 对局页');
        await checkDock('ai');
        await checkPhone(
          'AI 对局页',
          '.game-top-bar, .game-action-bar button, .chess-board',
        );
      });
      if (phone && locale === 'zh' && widths[0] === GROUPS[0][0])
        await step('关闭结算动画', async () => {
          await page.evaluate(() =>
            localStorage.setItem('chuhan-effects', '{"resultEffects":false}'),
          );
          await page.reload();
          await page
            .locator('.ai-setup .primary-button:not([disabled])')
            .click();
          await press(page, 'lucide-flag', ['.game-more']);
          await tap(
            page.locator('.small-window .window-actions button:last-child'),
          );
          const result = page.locator('.result-screen[data-motion="off"]');
          await result.waitFor();
          const reason = result.locator('.result-how');
          if (
            !(await reason.isVisible()) ||
            !(await reason.innerText()).includes('认输')
          )
            throw new Error('关闭动效后没有说明胜负原因');
          if (
            await result.evaluate(
              (el) => el.getAnimations({ subtree: true }).length,
            )
          )
            throw new Error('禁用结算动效后仍有动画');
          const close = result.locator('.result-close:not(.result-save)');
          await close.focus();
          await page.keyboard.press('Shift+Tab');
          if (
            !(await result
              .locator('.result-actions button:enabled')
              .last()
              .evaluate((el) => el === document.activeElement))
          )
            throw new Error('结算时键盘焦点越过了弹窗');
          await page.keyboard.press('Tab');
          if (!(await close.evaluate((el) => document.activeElement === el)))
            throw new Error('结算末尾没有回到关闭按钮');
          await check('关闭结算动画');
          await page.evaluate(() => localStorage.removeItem('chuhan-effects'));
          const portrait = page.viewportSize();
          try {
            await page.setViewportSize({ width: 667, height: 320 });
            await finish(page);
            checks++;
            const board = await result.locator('.chess-board').boundingBox();
            const actions = await result
              .locator('.result-actions')
              .boundingBox();
            if (
              !board ||
              board.width < 150 ||
              !actions ||
              actions.y + actions.height > 321
            )
              throw new Error('横屏结算棋盘过小或按钮超出屏幕');
          } finally {
            await page.setViewportSize(portrait);
          }
        });
      // ✕ on the result opens the next game's settings: the result has to be leaving while
      // they arrive. Gone before them, the bare table shows for a frame (a white flash).
      if (phone && locale === 'zh' && widths[0] === GROUPS[0][0])
        await step('关结算页不露空桌', async () => {
          await page.reload();
          await page
            .locator('.ai-setup .primary-button:not([disabled])')
            .click();
          await press(page, 'lucide-flag', ['.game-more']);
          await tap(
            page.locator('.small-window .window-actions button:last-child'),
          );
          const result = page.locator('.result-screen[data-motion="on"]');
          await result.waitFor();
          await page.locator('.ai-setup').waitFor({ state: 'detached' });
          await page.evaluate(() => {
            window.__handover = null;
            new MutationObserver((_, observer) => {
              if (!document.querySelector('.ai-setup')) return;
              observer.disconnect();
              window.__handover = !!document.querySelector(
                '.result-screen[data-leaving]',
              );
            }).observe(document.body, { childList: true, subtree: true });
          });
          await tap(result.locator('.result-close:not(.result-save)'));
          await page.locator('.ai-setup').waitFor();
          await result.waitFor({ state: 'detached' });
          checks++;
          if (!(await page.evaluate(() => window.__handover)))
            throw new Error('开局设置出现时结算页已经没了，中间露出空桌子');
          const left = await page.evaluate(() => ({
            marks: document.querySelectorAll('[data-behind], [data-handed]')
              .length,
            board: getComputedStyle(
              document.querySelector('.board-stage .chess-board'),
            ).visibility,
          }));
          if (left.marks || left.board !== 'visible')
            throw new Error('结算页走后，对局页没有恢复原样');
        });
      // The result's other ways out leave as ✕ does. 再蒸一下 takes the move back under
      // the screen, which must still be leaving when the position changes; 复盘 replaces
      // the table, and the result's board turns into the review's.
      if (phone && locale === 'zh' && widths[0] === GROUPS[0][0])
        await step('结算页其余按钮也离场', async () => {
          const result = page.locator('.result-screen[data-motion="on"]');
          const actions = result.locator('.result-actions button');
          for (const [i, name] of [
            [0, '再蒸一下'],
            [3, '复盘'],
          ]) {
            await page.goto('/ai/');
            await page
              .locator('.ai-setup .primary-button:not([disabled])')
              .click();
            await page.locator('.ai-setup').waitFor({ state: 'detached' });
            const points = page.locator('.ai-room .chess-board .intersection');
            // Where the pieces stand on the page's board, square by square.
            await page.evaluate(() => {
              window.__position = () =>
                [
                  ...document.querySelectorAll(
                    '.board-stage .chess-board .intersection',
                  ),
                ]
                  .map((point) => point.getAttribute('aria-label'))
                  .join();
            });
            await points.nth(70).dispatchEvent('click');
            await points.nth(67).dispatchEvent('click');
            // The AI answers before the game is resigned, so there is a move to take back.
            await page.waitForFunction(() => {
              const to = document.querySelector(
                '.board-stage .chess-board .intersection.last-to',
              );
              return (
                to &&
                to !==
                  document.querySelectorAll(
                    '.board-stage .chess-board .intersection',
                  )[67]
              );
            });
            await press(page, 'lucide-flag', ['.game-more']);
            await tap(
              page.locator('.small-window .window-actions button:last-child'),
            );
            await result.waitFor();
            await page.waitForTimeout(1200);
            await page.evaluate(() => {
              const before = window.__position();
              window.__handover = null;
              new MutationObserver((_, observer) => {
                if (window.__position() === before) return;
                observer.disconnect();
                window.__handover = {
                  leaving: !!document.querySelector(
                    '.result-screen[data-leaving]',
                  ),
                  turning:
                    document.documentElement.hasAttribute('data-result-turn'),
                };
              }).observe(document.body, {
                childList: true,
                subtree: true,
                attributes: true,
                attributeFilter: ['aria-label'],
              });
            });
            await tap(actions.nth(i));
            await page.waitForFunction(() => window.__handover);
            const seen = await page.evaluate(() => window.__handover);
            checks++;
            if (i === 0 && !seen.leaving)
              throw new Error(`${name}：棋盘变了时结算页已经没了，一步切走`);
            if (i === 3 && !seen.turning)
              throw new Error(`${name}：结算页一步切到复盘，棋盘没有接过去`);
            await result.waitFor({ state: 'detached' });
            await page.waitForFunction(
              () => !document.documentElement.hasAttribute('data-result-turn'),
            );
            if (
              await page.evaluate(
                () =>
                  document.querySelectorAll('[data-behind], [data-handed]')
                    .length,
              )
            )
              throw new Error(`${name}：结算页走后，标记没有清掉`);
          }
        });
      // The AI's turn, held there: its seat (phones) or the status line says it is thinking.
      await step('AI 思考中', async () => {
        await page.goto('/ai/');
        await page
          .locator('.ai-setup .primary-button:not([disabled])')
          .waitFor({ timeout: 30000 });
        await tap(page.locator('.ai-setup .ai-choice-row button').nth(1));
        await page.evaluate(() => (window.__holdEngine = true));
        await page.locator('.ai-setup .primary-button').click();
        await page.locator(DIALOG).first().waitFor({ state: 'hidden' });
        await page
          .locator('.thinking-dots')
          .first()
          .waitFor({ state: 'attached' });
        await check('AI 思考中');
        await page.evaluate(() => (window.__holdEngine = false));
      });
      // Phones and the portrait tablet open the analysis from the 局势 button in the AI's seat.
      if (DEVICES[widths[0]].phone)
        await step('局势分析', async () => {
          await tap(page.locator('.seat-eval'));
          await page.locator('.seat-analysis').waitFor();
          await check('局势分析');
          await tap(page.locator('.seat-analysis button:last-child'));
          await page.locator('.seat-analysis').waitFor({ state: 'hidden' });
        });
      await dialog('AI 认输确认', () =>
        press(page, 'lucide-flag', ['.game-more']),
      );
      // A new game mid-game is in the bottom menu; wide screens keep only 返回棋社 in the
      // header and start the next game from the result screen.
      if (DEVICES[widths[0]].phone)
        await dialog('AI 开局设置（对局中）', () =>
          press(page, 'lucide-rotate-ccw', ['.game-more']),
        );
      // Wide screens export from the record's heading; phones from the record sheet's, which
      // the bottom menu opens.
      await dialog('导出棋谱', async () => {
        const button = await visible(page, [
          '.ai-record-panel .panel-heading button:has(svg.lucide-download)',
        ]);
        if (button) return tap(button);
        await tap(page.locator('.game-more'));
        await tap(
          page
            .locator('[role="menuitem"]:has(svg.lucide-scroll-text)')
            .filter({ visible: true })
            .first(),
        );
        const inSheet = page.locator(
          '[data-slot="sheet-content"] button:has(svg.lucide-download)',
        );
        await inSheet.waitFor();
        await tap(inSheet);
      });
      await step('棋局工坊', async () => {
        const dialog = page.locator('.work-dialog');
        const save = dialog.locator('.step-actions .primary-button');
        await page.goto('/?practice=workshop');
        await page.locator('.workshop-empty').waitFor();
        await check('棋局工坊（空）');
        await tap(page.locator('.workshop-make button'));
        await page.locator('.step-board .chess-board').waitFor();
        await check('走出开局', '.work-dialog');
        const points = page.locator('.step-board .intersection');
        await tap(points.nth(70));
        await tap(points.nth(67));
        await tap(save);
        await dialog.locator('.opening-name').fill('中炮');
        await tap(save);
        await dialog.locator('.work-card').waitFor();
        await check('存好开局', '.work-dialog');
        await tap(dialog.locator('.work-pair button').last());
        await dialog.locator('.ai-level').waitFor();
        await check('练开局', '.work-dialog');
        await page.keyboard.press('Escape');
        await page.locator('button.workshop-open').waitFor();

        await page.goto('/ai/?edit');
        await page.locator('.editor-tools button').last().click();
        // A chariot each side of black's general: 双车错 in one.
        const chip = page.locator('.editor-chip').nth(4);
        const board = page.locator('.editor-board .intersection');
        await tap(chip);
        for (const at of [9, 80, 40]) await tap(board.nth(at));
        await tap(board.nth(85));
        await tap(board.nth(84));
        // A second tap takes a piece off.
        await tap(board.nth(80));
        await tap(board.nth(80));
        const placed = page.locator(
          '.editor-board .pieces-layer .piece-position',
        );
        if ((await placed.count()) !== 3)
          throw new Error('再点一下没有拿掉棋子');
        await tap(chip);
        await tap(board.nth(80));
        await tap(page.locator('.editor-actions .primary-button'));
        await dialog.locator('.field-input').fill('双车错');
        await check('保存残局', '.work-dialog');
        await tap(dialog.locator('.work-form .primary-button'));
        await dialog.locator('.work-card').waitFor();
        await check('存好残局', '.work-dialog');
        await tap(dialog.locator('.work-pair button').last());
        await page.locator('.ai-room.in-room').waitFor();
        await check('练残局');
        const link = new URL(page.url());
        const table = page.locator('.board-stage .intersection');
        await page.locator('.ai-room .chess-board').waitFor();
        await tap(table.nth(80));
        await tap(table.nth(8));
        const result = page.locator('.result-screen');
        await result.waitFor({ timeout: 25_000 });
        await finish(page);
        await tap(result.locator('.primary-button'));
        await result.waitFor({ state: 'detached' });
        // The same endgame again, its chariot back where it stood.
        await page
          .locator('.board-stage .last-to')
          .waitFor({ state: 'detached' });
        await tap(table.nth(80));
        await page.locator('.board-stage .intersection.selected').waitFor();
        // Back returns to the editor with the position still on it.
        await page.goBack();
        await page.locator('.editor-board').waitFor();
        if ((await placed.count()) !== 4)
          throw new Error('返回摆残局后棋子没了');

        await page.goto('/?practice=workshop');
        await page.locator('.workshop-list li').nth(1).waitFor();
        await check('我的棋局');
        const done = await page.evaluate(
          () => JSON.parse(localStorage.getItem('chuhan-openings-v1'))[0].done,
        );
        if (done !== 1) throw new Error('赢了没有记一次练成 ' + done);

        // The same position from a friend: what it is first, then the table.
        link.searchParams.delete('play');
        link.searchParams.delete('back');
        link.searchParams.set('share', 'draw');
        await page.goto(link.href);
        await dialog.locator('.work-from').waitFor();
        await check('朋友发来残局', '.work-dialog');
        await tap(dialog.locator('.secondary-button'));
        await tap(dialog.locator('.primary-button'));
        await page.locator('.ai-room.in-room').waitFor();
        await page.goto('/ai/?share=opening&side=red&moves=h3e3+h10g8&name=x');
        await dialog.locator('.ai-level').waitFor();
        await check('朋友发来开局', '.work-dialog');
        await page.goto('/?practice=workshop');
        await page.locator('.workshop-list li').nth(2).waitFor();
      });
      await step('摆棋页', async () => {
        await page.goto('/ai/?edit');
        await page.locator('.editor-shell .chess-board').waitFor();
        await check('摆棋页');
        await checkPhone(
          '摆棋页',
          '.editor-bar, .editor-actions, .editor-board .chess-board',
        );
        await page.goto('/ai/?edit&import');
        const source = page.locator('#editor-source');
        await source.waitFor();
        await check('导入棋谱');
        await checkPhone('导入棋谱', '.editor-bar, .editor-example');
        const broken = '1. 炮二平五 炮8平5 2. 炮二平五';
        await source.fill(broken);
        await tap(page.locator('.editor-source > .primary-button'));
        await page.locator('#editor-error button').waitFor();
        await check('导入错着');
        await tap(page.locator('#editor-error button'));
        const selected = await source.evaluate((field) => field.selectionStart);
        if (selected !== broken.lastIndexOf('炮二平五'))
          throw new Error('没有选中第三着');
        await page.keyboard.insertText('马二进三');
        await tap(page.locator('.editor-source > .primary-button'));
        await page.locator('.editor-source .editor-actions').waitFor();
        await check('导入预览');
        await checkPhone(
          '导入预览',
          '.editor-bar, .editor-preview .position-diagram',
        );
        await tap(
          page.locator('.editor-source .editor-actions .primary-button'),
        );
        await page.locator('.review-screen').waitFor();
        if (new URL(page.url()).searchParams.get('moves') !== 'h3e3 h8e8 h1g3')
          throw new Error('改正后的棋谱未完整导入');
        await check('复盘没下完的棋谱');
        await page.goBack();
        await source.waitFor();
        if ((await source.inputValue()) !== '1. 炮二平五 炮8平5 2. 马二进三')
          throw new Error('复盘返回丢失原文');
        if (locale === 'zh' && widths[0] === GROUPS[0][0]) {
          await source.fill('炮二平五');
          await page.goForward();
          await page.locator('.review-screen').waitFor();
          await page.goBack();
          await source.waitFor();
          if ((await source.inputValue()) !== '炮二平五')
            throw new Error('前进再返回丢失新编辑的原文');
          // The same two rounds, with their result, as older programs save them.
          for (const [encoding, result, hex] of [
            [
              'GBK',
              '红方胜',
              '5b526573756c742022312d30225d0a312e20c5dab6fec6bdcee520c2ed38bdf8370a322e20c2edb6febdf8c8fd20b3b539c6bd38',
            ],
            [
              'Big5',
              '黑方胜',
              '5b526573756c742022302d31225d0a312e20acb6a447a5ada4ad20b0a838b669370a322e20b0a8a447b669a45420a8ae39a5ad38',
            ],
          ]) {
            await page.goto('/ai/?edit&import');
            await page.locator('input[type=file]').setInputFiles({
              name: `${encoding}.pgn`,
              mimeType: 'text/plain',
              buffer: Buffer.from(hex, 'hex'),
            });
            await tap(
              page.locator('.editor-source .editor-actions .primary-button'),
            );
            const outcome = page.locator('.review-players');
            await outcome.waitFor();
            if (new URL(page.url()).searchParams.get('moves')?.length !== 22)
              throw new Error(`${encoding} 棋谱没有读全`);
            await page.reload();
            await outcome.waitFor();
            if ((await outcome.innerText()) !== result)
              throw new Error(`${encoding} 棋谱刷新后没有写上结果`);
          }
          // Neither text in any of them nor a record.
          await page.goto('/ai/?edit&import');
          await page.locator('input[type=file]').setInputFiles({
            name: 'other.txt',
            mimeType: 'text/plain',
            buffer: Buffer.from('c4e3bac3ff', 'hex'),
          });
          await page.locator('#editor-error').waitFor();
          if (await source.inputValue())
            throw new Error('读不出的文件留下了乱码');
        }
      });
      await step('打谱页', async () => {
        // A record opens in the review; its board to play on is one press away.
        await page.goto('/ai/?moves=h3e3+h10g8+h1g3+i10h10');
        await tap(page.locator('.review-header .lucide-git-branch'));
        await page.locator('.ai-room .play-from-here:visible').waitFor();
        await check('打谱页');
        if (
          !phone &&
          (await page
            .locator('.ai-desktop-actions .play-from-here')
            .evaluate((button) => button.scrollWidth > button.clientWidth + 1))
        )
          throw new Error('打谱操作文字超出按钮');
      });
      for (const height of widths.filter((w) => w === 320 || w === 390)) {
        const width = DEVICES[height].height;
        const portrait = page.viewportSize();
        await step(`打谱横屏 ${width} × ${height}`, async () => {
          await page.setViewportSize({ width, height });
          await finish(page);
          checks++;
          const board = await page
            .locator('.ai-room .chess-board')
            .boundingBox();
          const bar = await page.locator('.analysis-controls').boundingBox();
          if (!board || board.width < 150 || board.y + board.height > height)
            throw new Error('横屏棋盘过小或超出屏幕');
          if (
            !bar ||
            bar.x + bar.width > width + 1 ||
            bar.y + bar.height > height + 1 ||
            (bar.x < board.x + board.width - 1 &&
              bar.x + bar.width > board.x + 1 &&
              bar.y < board.y + board.height - 1 &&
              bar.y + bar.height > board.y + 1)
          )
            throw new Error('横屏回放栏遮挡棋盘或超出屏幕');
        });
        await page.setViewportSize(portrait);
        await finish(page);
      }
      if (phone)
        await step('打谱推演', async () => {
          const controls = page.locator('.analysis-controls');
          const branch = page.locator(
            '.game-action-bar button:has(svg.lucide-git-branch)',
          );
          const points = page.locator('.ai-room .chess-board .intersection');
          await tap(points.nth(64));
          await tap(points.nth(67));
          const undo = controls.locator('button:has(svg.lucide-undo-2)');
          if (!(await undo.isEnabled())) throw new Error('没有进入推演');
          await tap(page.locator('.seat-eval'));
          await page.locator('.seat-analysis .ai-verdict').waitFor();
          if (await page.locator('.seat-analysis .chart-range').count())
            throw new Error('推演时局势弹窗仍可跳回实战');
          await check('打谱推演', '.seat-analysis', false);
          await tap(page.locator('.seat-analysis-title button:last-child'));
          await page.locator('.seat-analysis').waitFor({ state: 'hidden' });
          if (!(await undo.isEnabled()))
            throw new Error('查看局势丢失推演步数');
          await tap(branch);
          const ply = page.locator('.review-ply');
          await ply.waitFor();
          if ((await ply.innerText()) !== '0 / 4')
            throw new Error('退出推演没有回到原来的那一步');
          await tap(page.locator('.review-header .lucide-git-branch'));
          await tap(
            page.locator('.game-action-bar button:has(svg.lucide-scroll-text)'),
          );
          await tap(page.locator('.replay-nav:visible button:last-child'));
          await ply.waitFor();
          if ((await ply.innerText()) !== '4 / 4')
            throw new Error('棋谱的末步按钮没有跳到最后一步');
        });
      await step('残局练习', async () => {
        await page.goto('/ai/?endgames');
        await page.locator('.endgame-node').first().waitFor();
        await check('残局练习');
      });
      await step('直接闯关', async () => {
        if (await page.locator('.endgame-node.locked .trail-label').count())
          throw new Error('未解锁关卡泄露题名');
        await tap(page.locator('.map-continue button'));
        await page.locator('.puzzle-banner').waitFor({ state: 'attached' });
        await check('直接闯关');
      });
      await step('每日挑战', async () => {
        await page.goto('/ai/?daily');
        await page
          .locator('.ai-room .puzzle-banner')
          .waitFor({ state: 'attached' });
        if (await page.locator('.puzzle-banner-like').count())
          throw new Error('每日题不应进入收藏');
        if (
          phone &&
          !(await page.locator('.game-top-title .star-row').isVisible())
        )
          throw new Error('每日挑战看不到星级');
        await check('每日挑战');
        await checkDock('daily');
        await checkPhone(
          '每日挑战',
          '.game-top-bar, .game-action-bar button, .chess-board',
        );
        await tap(page.locator('.puzzle-answer:visible'));
        await page.locator('.daily-answer').waitFor();
        await check('查看答案确认');
        await tap(page.locator('.daily-answer .secondary-button'));
        await page.locator('.daily-answer').waitFor({ state: 'detached' });
      });
      await step('残局题', async () => {
        await page.goto('/ai/?endgame=c-e9e432');
        await page
          .locator('.ai-room .puzzle-banner')
          .waitFor({ state: 'attached' });
        await check('残局题');
        await checkDock('level');
      });
      await step('杀法实练', async () => {
        await page.goto('/ai/?mate=c-3fb650');
        await page
          .locator('.ai-room .puzzle-banner')
          .waitFor({ state: 'attached' });
        await check('杀法实练');
        await checkDock('mate');
        await page.goto('/ai/?mate=b-8752d9');
        const points = page.locator('.ai-room .chess-board .intersection');
        await tap(
          page
            .locator(
              '.puzzle-hint:visible, .puzzle-actions button:first-child:visible',
            )
            .first(),
        );
        await points.nth(28).waitFor();
        await page.waitForFunction(() =>
          document.querySelector(
            '.ai-room .chess-board .intersection.selected',
          ),
        );
        await points.nth(10).dispatchEvent('click');
        await page.locator('.mate-result').waitFor();
        await check('专练解题', '.mate-result');
        await page.goto('/ai/?endgames');
        const levels = page.locator('.endgame-node');
        // Practice must leave the last chapter (the classic track above) unchanged.
        await tap(page.locator('.endgame-parts button').first());
        await levels.nth(6).waitFor();
        if (
          !(await levels.nth(6).locator('.practice-check').count()) ||
          !(await levels.nth(5).isDisabled()) ||
          !(await levels.nth(7).isDisabled())
        )
          throw new Error('专练只点亮本题，前后两关都应锁住');
        await levels
          .nth(6)
          .evaluate((node) => node.scrollIntoView({ block: 'center' }));
        await tap(levels.nth(6));
        await tap(page.locator('.puzzle-answer:visible'));
        await page.locator('.mate-result').waitFor();
        if (await page.locator('.mate-result .puzzle-result-map').count())
          throw new Error('地图重练不能跳到下一题');
        await page.goto('/ai/?endgame=b-8752d9');
        await page.locator('.puzzle-answer:visible').waitFor();
        await page.goto('/ai/?endgames');
        await tap(page.locator('.endgame-parts button').first());
        await levels.nth(6).waitFor();
        if (!(await levels.nth(7).isDisabled()))
          throw new Error('重练意外解锁了下一关');
      });
      await step('残局过关', async () => {
        const noEffects = locale === 'zh' && widths[0] === GROUPS[0][0];
        if (noEffects)
          await page.evaluate(() =>
            localStorage.setItem('chuhan-effects', '{"resultEffects":false}'),
          );
        await page.goto('/ai/?endgame=b-285a41');
        await page
          .locator('.ai-room .puzzle-banner')
          .waitFor({ state: 'attached' });
        await tap(page.locator('.puzzle-answer:visible'));
        await page.locator('.puzzle-result').waitFor();
        if (noEffects) {
          const stars = page.locator('.puzzle-result .puzzle-stars');
          if (
            !(await stars.locator('.gem').first().isVisible()) ||
            (await stars.evaluate(
              (el) => el.getAnimations({ subtree: true }).length,
            ))
          )
            throw new Error('关闭动效后应直接显示静止的过关星级');
          await page.evaluate(() => localStorage.removeItem('chuhan-effects'));
        }
        await check('残局过关');
      });
      // Not a layout check, done once: when a level's moves run out the AI answers the last
      // move once (the mate red had to stop, when it has one) and then stops, or a further
      // reply would reopen 没解开.
      if (locale === 'zh' && widths[0] === GROUPS[0][0])
        await step('残局没解开', async () => {
          await page.goto('/ai/?endgame=b-285a41');
          await page
            .locator('.ai-room .puzzle-banner')
            .waitFor({ state: 'attached' });
          // The red general e0 to e1: a move, but not the mate in 1.
          const points = page.locator('.ai-room .chess-board .intersection');
          await points.nth(85).dispatchEvent('click');
          await points.nth(76).dispatchEvent('click');
          await page.locator('.puzzle-result').waitFor();
          const lastTo = () =>
            points.evaluateAll((els) =>
              els.findIndex((el) => el.matches('.last-to')),
            );
          const answer = await lastTo();
          if (answer === 76) throw new Error('步数用完后 AI 没有应最后一步');
          await page.waitForTimeout(4000);
          if ((await lastTo()) !== answer)
            throw new Error('没解开之后 AI 又走了一步');
          await page.locator('.puzzle-result').waitFor({ timeout: 1000 });
          // The end can be put away to look at the board, which then takes no move.
          await tap(page.locator('.puzzle-result .ai-setup-close'));
          await page.locator('.puzzle-result').waitFor({ state: 'detached' });
          await points.nth(76).dispatchEvent('click');
          await points.nth(85).dispatchEvent('click');
          await page.waitForTimeout(1500);
          if ((await lastTo()) !== answer)
            throw new Error('没解开之后关掉弹窗还能走棋');
        });
      // Not a layout check, done once: the piece a cannon takes stays under it, and leaves
      // for the tray as the cannon lands. It used to jump on top of the cannon and leave
      // before the landing (2026-12-25).
      if (locale === 'zh' && widths[0] === GROUPS[0][0])
        await step('吃子重影', async () => {
          const query = new URLSearchParams({
            share: 'free',
            fen: '3k5/9/4r4/9/9/4P4/9/4C4/9/4K4 w',
            name: 'x',
            play: 'red.starter',
          });
          // Played and timed inside the page, once it runs smoothly: while the engine loads, a
          // busy machine can stand still for longer than the whole hop, and an animation that
          // has ended has no start time left to read. A hop missed that way is played again.
          let seen = null;
          for (let turn = 0; turn < 4 && !seen; turn++) {
            await page.goto('/ai/?' + query);
            await page.locator('.ai-room .chess-board').waitFor();
            seen = await page.evaluate(async () => {
              const drawn = () => new Promise(requestAnimationFrame);
              const points = document.querySelectorAll(
                '.ai-room .chess-board .intersection',
              );
              const settled = performance.now() + 10000;
              let before = performance.now();
              for (let smooth = 0; smooth < 20;) {
                await drawn();
                const now = performance.now();
                smooth = now - before < 50 ? smooth + 1 : 0;
                before = now;
                if (now > settled) break;
              }
              points[67].click();
              await drawn();
              await drawn();
              points[22].click();
              const late = performance.now() + 2000;
              while (!document.querySelector('.capture-flight')) {
                if (performance.now() > late) return null;
                await drawn();
              }
              const taken = document.querySelector('.capture-ghost');
              const pieces = document.querySelector('.ai-room .pieces-layer');
              const hop = pieces
                .querySelector('.piece-position.moving > .piece')
                ?.getAnimations()
                .find((animation) => animation.animationName === 'piece-hop');
              const [flight] = document
                .querySelector('.capture-flight')
                .getAnimations();
              const [start] = await Promise.all([
                hop?.ready.then(
                  () => hop.startTime,
                  () => null,
                ),
                flight.ready,
              ]);
              if (typeof start !== 'number') return null;
              const { delay, duration } = hop.effect.getTiming();
              const early =
                start +
                delay +
                duration -
                (flight.startTime + flight.effect.getTiming().delay);
              const layer = (element) => +getComputedStyle(element).zIndex;
              // One taken back at once still stands in the ink of its own capture.
              const ink = document.querySelector('.ai-room .board-ink');
              const inked = layer(ink) >= layer(taken);
              let above = false;
              while (taken.isConnected && hop.playState === 'running') {
                above ||= layer(taken) >= layer(pieces);
                await drawn();
              }
              above ||= layer(taken) >= layer(pieces);
              return { early, above, inked };
            });
          }
          if (!seen) throw new Error('吃子四次，都没量到落子和飞走的时间');
          if (Math.abs(seen.early) > 1)
            throw new Error(
              `被吃的棋子比落子早 ${Math.round(seen.early)} 毫秒飞走`,
            );
          if (seen.above) throw new Error('被吃的棋子跳到了吃它的棋子上面');
          if (seen.inked) throw new Error('被吃的棋子被墨迹盖成了黑的');
        });
      // Done once: lightning strikes only with the move that gives the check, not on a board
      // that opens or goes back to one, and what a move cuts short fades out (2026-12-25).
      if (locale === 'zh' && widths[0] === GROUPS[0][0])
        await step('将军特效', async () => {
          const board = async (fen) => {
            const query = new URLSearchParams({
              share: 'free',
              fen,
              name: 'x',
              play: 'red.starter',
            });
            await page.goto('/ai/?' + query);
            await page.locator('.ai-room .chess-board').waitFor();
          };
          const points = page.locator('.ai-room .chess-board .intersection');
          const bolts = page.locator('.ai-room .check-bolt');
          await board('3k5/9/9/9/4r4/9/9/9/9/4K4 w');
          await page
            .locator('.ai-room .check-thread')
            .waitFor({ state: 'attached' });
          if (await bolts.count()) throw new Error('一打开被将军的棋就劈闪电');
          await page.evaluate(() => {
            window.__faded = false;
            new MutationObserver(() => {
              if (document.querySelector('.check-edges[data-cut]'))
                window.__faded = true;
            }).observe(document.querySelector('.ai-room .chess-board'), {
              childList: true,
              subtree: true,
              attributes: true,
            });
          });
          await points.nth(85).dispatchEvent('click');
          await points.nth(86).dispatchEvent('click');
          await page.locator('.ai-room .check-edges').waitFor({
            state: 'detached',
          });
          if (!(await page.evaluate(() => window.__faded)))
            throw new Error('应将后棋盘四周的红光没有淡出');
          await board('n2k5/9/9/9/9/R8/9/9/9/4K4 w');
          await points.nth(45).dispatchEvent('click');
          await points.nth(0).dispatchEvent('click');
          await bolts.first().waitFor({ state: 'attached' });
        });
      // A phone puts the page away while the app is out of sight and loads it again on the
      // way back: the level goes on from where it was, its end still showing, and a pass is
      // not counted twice. A link to the level starts it over.
      if (locale === 'zh' && widths[0] === GROUPS[0][0])
        await step('残局重新加载后接着下', async () => {
          const level = 'b-285a41';
          const points = page.locator('.ai-room .chess-board .intersection');
          const lastTo = () =>
            points.evaluateAll((els) =>
              els.findIndex((el) => el.matches('.last-to')),
            );
          const open = () =>
            page
              .locator('.ai-room .puzzle-banner')
              .waitFor({ state: 'attached' });
          const passes = () =>
            page.evaluate(
              (id) =>
                JSON.parse(
                  localStorage.getItem('chuhan-endgames-record') ?? '{}',
                )[id]?.passes ?? 0,
              level,
            );
          await page.goto('/ai/?endgame=' + level);
          await open();
          await points.nth(85).dispatchEvent('click');
          await points.nth(76).dispatchEvent('click');
          await page.locator('.puzzle-result').waitFor();
          const answer = await lastTo();
          await page.reload();
          await open();
          if ((await lastTo()) !== answer)
            throw new Error('重新加载后没解开的局面被重置');
          await page.locator('.puzzle-result').waitFor();
          await tap(page.locator('.puzzle-result .secondary-button'));
          await page.locator('.puzzle-result').waitFor({ state: 'detached' });
          const before = await passes();
          // The chariot h5 to f5: the mate in 1.
          await points.nth(52).dispatchEvent('click');
          await points.nth(50).dispatchEvent('click');
          await page.locator('.puzzle-result').waitFor();
          if ((await passes()) !== before + 1)
            throw new Error('过关没有记上一次');
          const goOn = () =>
            page.evaluate(() => localStorage.getItem('chuhan-endgames-last'));
          const next = await goOn();
          if (next === level) throw new Error('过关后「继续」没有指向下一关');
          await page.reload();
          await open();
          if ((await lastTo()) !== 50)
            throw new Error('重新加载后过关的局面被重置成从头开始');
          await page.locator('.puzzle-result .primary-button').waitFor();
          if ((await passes()) !== before + 1)
            throw new Error('重新加载后同一次过关又记了一次');
          if ((await goOn()) !== next)
            throw new Error('重新加载后「继续」被指回已经过的这一关');
          // Taken back and solved again, also with the page loaded again in between, it is
          // the same pass. A new try is another.
          const solve = async () => {
            await points.nth(52).dispatchEvent('click');
            await points.nth(50).dispatchEvent('click');
            await page.locator('.puzzle-result').waitFor();
          };
          const takeBack = async () => {
            await page.keyboard.press('Escape');
            await page.locator('.puzzle-result').waitFor({ state: 'detached' });
            await tap(
              page.locator('button:visible', { hasText: '悔棋' }).first(),
            );
            await page.waitForFunction(
              () => !document.querySelector('.ai-room .chess-board .last-to'),
            );
          };
          await takeBack();
          await solve();
          await takeBack();
          await page.reload();
          await open();
          await solve();
          if ((await passes()) !== before + 1)
            throw new Error('悔棋再走，同一次过关又记了一次');
          await page.goto('/ai/?endgame=' + level);
          await open();
          await solve();
          if ((await passes()) !== before + 2)
            throw new Error('重新来过再过关，应再记一次');
          // Failed and passed, it is no game for 最近对局.
          const saved = await page.evaluate(
            () =>
              new Promise((resolve, reject) => {
                const request = indexedDB.open('chuhan-archive');
                request.onerror = () => reject(request.error);
                request.onsuccess = () => {
                  const db = request.result;
                  const all = db
                    .transaction('games')
                    .objectStore('games')
                    .getAll();
                  all.onerror = () => reject(all.error);
                  all.onsuccess = () => {
                    db.close();
                    resolve(
                      all.result.filter((game) =>
                        game.startFen?.startsWith('3a1k3/9/9/2C6/p8/7R1/'),
                      ).length,
                    );
                  };
                };
              }),
          );
          if (saved) throw new Error('残局关卡存进了最近对局');
          await page.goto('/ai/?endgames');
          await page.locator('.endgame-node').first().waitFor();
          await page.goto('/ai/?endgame=' + level);
          await open();
          await page.waitForTimeout(300);
          if (
            (await lastTo()) !== -1 ||
            (await page.locator('.puzzle-result').count())
          )
            throw new Error('从链接进入关卡应从头开始');
        });
    }
    await step('复盘页', async () => {
      await page.goto(`/ai/?game=${encodeURIComponent(rooms.archived)}`);
      await page.locator('.review-screen').waitFor();
      // The quick analysis is done once the row offers the deep one.
      if (signedIn)
        await page.locator('.review-deepen').waitFor({ timeout: 30000 });
      await check(signedIn ? '复盘页（分析完成）' : '复盘页（分析中）');
      await checkPhone('复盘', '.review-header, .review-tabs button');
      const tabs = page.locator('.review-tabs [role=tab]');
      if (
        (await tabs.count()) !== 4 ||
        (await page.locator('.eval-bar').count())
      )
        throw new Error('复盘应有四个底部入口，不应显示局势竖条');
      if (signedIn) {
        for (const [index, name] of [
          '分析',
          '报告',
          '练习',
          '局势图',
        ].entries()) {
          await tap(tabs.nth((index + 1) % 4));
          await page.locator('.review-tabs [aria-selected=true]').waitFor();
          await check(`复盘·${name}`);
        }
        // From the opening, the first move with an engine line must not
        // replace Pause with the button that plays that line.
        if (locale === 'zh' && widths[0] === GROUPS[0][0]) {
          await tap(tabs.nth(1));
          const play = page.locator('.review-transport .play-round');
          await tap(play);
          await page
            .locator('.review-ply')
            .filter({ hasText: /^1\s*\// })
            .waitFor();
          if (!(await play.locator('svg.lucide-pause').isVisible()))
            throw new Error('播放整局途中无法暂停');
          await play.dispatchEvent('click');
          const paused = await page.locator('.review-ply').innerText();
          await page.waitForTimeout(1100);
          if ((await page.locator('.review-ply').innerText()) !== paused)
            throw new Error('复盘暂停后仍在自动走棋');
        }
      }
    });
  }
  await context.close();
}

/** Each browser opens the finished room once, which keeps it in 最近对局 there (and in the
 * account); the account's browser also lets the review analyse it. What they keep, cookie
 * and IndexedDB included, then seeds every session. */
async function remember(base, cookie, rooms, review) {
  const context = await browser.newContext({ baseURL: base });
  await context.addCookies([
    {
      name: 'chuhan_session',
      value: cookie.split('=')[1],
      url: base,
      httpOnly: true,
      sameSite: 'Lax',
    },
  ]);
  const page = await context.newPage();
  await page.goto(`/?room=${rooms.ended}`);
  await page.locator('.game-ended').waitFor();
  await page.waitForFunction(
    (id) =>
      new Promise((resolve) => {
        const request = indexedDB.open('chuhan-archive');
        request.onsuccess = () => {
          const get = request.result
            .transaction('games')
            .objectStore('games')
            .get(id);
          get.onsuccess = () => resolve(!!get.result);
          get.onerror = () => resolve(false);
        };
        request.onerror = () => resolve(false);
      }),
    rooms.archived,
  );
  if (review) {
    await page.goto(`/ai/?game=${encodeURIComponent(rooms.archived)}`);
    await page.locator('.review-screen').waitFor();
    // The quick analysis searches each position for a quarter to 0.8 s, longer on a slow
    // runner; then the row offers the deep one.
    await page.locator('.review-deepen').waitFor({ timeout: 180000 });
  }
  const state = await context.storageState({ indexedDB: true });
  await context.close();
  return state;
}

// ── Setting up, running, cleaning up ──
const started = Date.now();
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
const starting = startPreview();
starting.catch(() => {});
let server = null;
let browser = null;
let removed = false;
try {
  await run('npx', ['wrangler', 'd1', 'migrations', 'apply', 'DB', '--local']);
  const now = Date.now();
  await d1([
    ...forgetAccounts,
    `INSERT INTO users (id, name, created_at) VALUES (${sql(ACCOUNT.id)}, ${sql(ACCOUNT.name)}, ${now})`,
    `INSERT INTO identities (provider, subject, user_id, email, created_at) VALUES ('google', ${sql(ACCOUNT.id)}, ${sql(ACCOUNT.id)}, ${sql(ACCOUNT.email)}, ${now})`,
    `INSERT INTO sessions (id, user_id, created_at, expires_at) VALUES (${sql(createHash('sha256').update(ACCOUNT.token).digest('hex'))}, ${sql(ACCOUNT.id)}, ${now}, ${now + 86400000})`,
  ]);
  server = await starting;
  const { base } = server;
  const me = player(base, `chuhan_session=${ACCOUNT.token}`);
  const status = await me.request('GET', '/api/me');
  if (status.user?.name !== ACCOUNT.name || !status.google)
    throw new Error(`测试账号没有登录上：${JSON.stringify(status)}`);
  const friend = player(base);
  await friend.request('GET', '/api/game');
  const rooms = await makeRooms(me, friend);
  rooms.archived = `friend:${rooms.ended}:1`;

  browser = await chromium.launch();
  const [mine, theirs] = await Promise.all([
    remember(base, me.cookie, rooms, true),
    remember(base, friend.cookie, rooms, false),
  ]);
  const states = { me: mine, friend: theirs };
  const queue = [];
  for (const signedIn of [true, false])
    for (const part of ['club', 'ai'])
      for (const locale of LOCALES)
        for (const widths of GROUPS)
          queue.push({ locale, widths, signedIn, part });
  await Promise.all(
    Array.from({ length: Math.min(JOBS, queue.length) }, async () => {
      for (let task; (task = queue.shift());)
        await session(task, base, rooms, states);
    }),
  );

  // The account goes the way a person deletes theirs: sessions, saved games and seats.
  await me.request('DELETE', '/api/me');
  removed =
    (await player(base, me.cookie).request('GET', '/api/me')).user === null;
} finally {
  await browser?.close();
  server ??= await starting.catch(() => null);
  server?.stop();
  if (!removed)
    await d1(forgetAccounts).catch((error) => console.error(error.message));
}

// ── Report ──
// In the order the pages are visited, then by language, width, signed in before out.
const VIEWS = [
  '大厅',
  '账号菜单',
  '语言菜单',
  '对局规则',
  '建房',
  '建房（计时规则）',
  '娱乐',
  '我的',
  '实战表现与开局',
  '设置',
  '练习',
  '杀法专练',
  '错题本',
  '棋形图鉴',
  '好友房气泡（准备）',
  '好友房气泡（对局）',
  '好友房',
  '改名',
  '邀请',
  '认输确认',
  '对方请求悔棋',
  '好友房终局',
  'AI 页（开局设置下）',
  'AI 开局设置',
  'AI 开局设置（引擎加载中）',
  'AI 对局页',
  'AI 认输确认',
  'AI 开局设置（对局中）',
  '复盘页（分析完成）',
  '复盘页（分析中）',
];
const rank = (r) => [
  VIEWS.indexOf(r.view),
  LOCALES.indexOf(r.locale),
  r.width,
  r.who === '未登录' ? 1 : 0,
];
const byRank = (a, b) => {
  const x = rank(a);
  const y = rank(b);
  const i = x.findIndex((value, j) => value !== y[j]);
  return i < 0 ? 0 : x[i] - y[i];
};
results.sort(byRank);
allowedList.sort(byRank);
const lines = [];
const where = (rows) =>
  [
    ...new Set(
      rows.map(
        (r) =>
          `${r.locale} ${r.width}${r.who === '未登录' ? '（未登录）' : ''}`,
      ),
    ),
  ].join('、');
const grouped = (rows, key) => {
  const groups = new Map();
  for (const row of rows)
    groups.set(key(row), [...(groups.get(key(row)) ?? []), row]);
  return groups;
};
const failures = grouped(
  results,
  (r) => `${r.view} · ${r.kind} · ${r.element}`,
);
lines.push('# 版面检查', '');
lines.push(
  `${LOCALES.join('/')} × ${WIDTHS.join('/')} px × 已登录/未登录：${checks} 项检查，${results.length} 个问题（${failures.size} 类），${errors.length} 处没能检查，用时 ${Math.round((Date.now() - started) / 1000)} 秒。`,
  '',
);
if (failures.size) {
  lines.push('## 失败', '');
  for (const [key, rows] of failures) {
    lines.push(`- **${key}**`);
    lines.push(`  - 出现在：${where(rows)}`);
    lines.push(
      `  - 例：${rows[0].locale} ${rows[0].width} px：${rows[0].detail}（截图 ${rows[0].screenshot}）`,
    );
  }
  lines.push('');
}
if (errors.length) {
  lines.push('## 没能检查', '');
  for (const e of errors)
    lines.push(`- ${e.where}：${e.message}（截图 ${e.screenshot}）`);
  lines.push('');
}
if (allowedList.length) {
  lines.push('## 允许的省略号（品牌名、名字）', '');
  for (const [key, rows] of grouped(
    allowedList,
    (r) => `${r.view} · ${r.element}`,
  ))
    lines.push(`- ${key}：${where(rows)}`);
  lines.push('');
}
const report = lines.join('\n');
await writeFile(`${OUT}/report.md`, report);
console.log(report);
if (!removed)
  console.log('注意：测试账号没能通过接口删除，已直接从本地 D1 删除。');
process.exit(results.length || errors.length ? 1 : 0);

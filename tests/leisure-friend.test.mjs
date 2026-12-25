// node tests/leisure-friend.test.mjs http://127.0.0.1:5173 [--shots]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';

const url = new URL(process.argv[2] || 'http://127.0.0.1:5173');
assert(['localhost', '127.0.0.1'].includes(url.hostname));
const shots = process.argv.includes('--shots');
const dir = 'work/leisure-97';
if (shots) await mkdir(dir, { recursive: true });
const browser = await chromium.launch();
const errors = [];
const square = (page, n) => page.locator('[data-square="' + n + '"]');
const hit = (page, selector) => page.locator(selector).click();
const confirm = (page) =>
  hit(page, '.leisure-dialog-body .leisure-actions button:last-child');
const waitTurn = (page) =>
  page.locator('.leisure-point:enabled').first().waitFor();
const gone = (page, selector) =>
  page.locator(selector).waitFor({ state: 'hidden' });

function checkPublic(data) {
  assert.doesNotMatch(
    JSON.stringify(data),
    /"(?:secrets?|seed|deal|match|random|private)"\s*:/i,
  );
  if (!data.leisure) return;
  const { position, last } = data.leisure;
  assert.deepEqual(Object.keys(data.leisure).sort(), [
    'first',
    'last',
    'ply',
    'position',
    'record',
    'result',
  ]);
  assert.equal(data.leisure.record.length, data.leisure.ply);
  const seen = new Set();
  for (const [from, to, moved, taken] of data.leisure.record) {
    for (const [square, face] of [
      [from, moved],
      [to, taken],
    ]) {
      assert.equal(position.down[square], false);
      if (face) {
        assert.match(face, /^[rb][kaehrcp]$/);
        assert(!seen.has(square));
      }
      seen.add(square);
    }
  }
  assert.deepEqual(Object.keys(position).sort(), [
    'board',
    'down',
    'mode',
    'takeGeneralFrom',
    'turn',
    'unseen',
  ]);
  assert.equal(position.unseen.length, position.down.filter(Boolean).length);
  if (data.moves) assert.deepEqual(data.moves, []);
  if (data.history) assert.deepEqual(data.history, []);
  for (const seat of Object.values(data.players))
    if (seat) assert(!('id' in seat));
  if (last?.tookHidden) assert(last.captured);
  for (const [i, down] of position.down.entries()) {
    if (!down) continue;
    if (position.mode === 'flip') assert.equal(position.board[i], null);
    else if (data.board) assert.deepEqual(position.board[i], data.board[i]);
  }
}

async function player(locale, width, height, name) {
  const page = await browser.newPage({
    locale,
    viewport: { width, height },
    isMobile: width < 600,
    hasTouch: width < 600,
    reducedMotion: locale === 'zh-CN' ? 'no-preference' : 'reduce',
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  page.setDefaultTimeout(18000);
  page.setDefaultNavigationTimeout(45000);
  const frames = [];
  const requests = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('websocket', (socket) => {
    if (!socket.url().includes('/api/game/ws')) return;
    socket.on('framereceived', ({ payload }) =>
      frames.push(JSON.parse(String(payload))),
    );
    socket.on('framesent', ({ payload }) =>
      requests.push(JSON.parse(String(payload))),
    );
  });
  page.on('request', (req) => {
    if (req.method() === 'POST' && /\/api\/(games|endgames)\b/.test(req.url()))
      errors.push(req.url());
  });
  await page.addInitScript((name) => {
    localStorage.setItem('chuhan-name', name);
    const Original = window.WebSocket;
    window.WebSocket = class extends Original {
      constructor(address, ...args) {
        if (
          String(address).includes('/api/game/ws') &&
          sessionStorage.getItem('poll')
        )
          throw new Error('poll test');
        super(address, ...args);
        if (String(address).includes('/api/game/ws')) window.roomSocket = this;
      }
    };
  }, name);
  return { page, frames, requests };
}

async function exercise(mode, locale, width, height) {
  const flip = mode === 'flip';
  const {
    page: a,
    frames: fa,
    requests,
  } = await player(locale, width, height, 'Lin');
  const { page: b, frames: fb } = await player(locale, width, height, 'An');
  const watcher = await browser.newContext();
  const shot = async (page, label) => {
    if (!shots) return;
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
      path: dir + '/' + width + '-' + mode + '-' + label + '.png',
    });
  };
  try {
    await a.goto(url.href);
    await hit(a, '.lobby-leisure');
    assert.equal(
      await a
        .locator('.leisure-pick button')
        .first()
        .getAttribute('aria-pressed'),
      'true',
    );
    await a.waitForTimeout(700);
    await shot(a, 'menu');
    const created = a.waitForResponse(
      (r) => r.url().endsWith('/api/game') && r.request().method() === 'POST',
    );
    await a
      .locator('.leisure-options button')
      .nth(flip ? 0 : 1)
      .click();
    const initial = await (await created).json();
    checkPublic(initial);
    assert.equal(initial.leisure.position.mode, mode);
    await a.locator('.leisure-invite').waitFor();
    const link = a.url();
    const room = new URL(link).searchParams.get('room');
    assert.equal(room, initial.id);
    const read = async (page, wire = false) => {
      const data = await (
        await page.request.get(
          url.origin + '/api/game?room=' + room + (wire ? '&wire=1' : ''),
        )
      ).json();
      checkPublic(data);
      return data;
    };
    const post = async (client, body, status) => {
      const response = await client.request.post(url.origin + '/api/game', {
        headers: { Origin: url.origin },
        data: { room, ...body },
      });
      const data = await response.json();
      assert.equal(response.status(), status, JSON.stringify(data.code));
      checkPublic(data);
      return data;
    };
    // Before both are ready the card holds 准备 and 邀请, and the bar only the
    // chat button, in the middle.
    assert.equal(await a.locator('.leisure-point').count(), 0);
    assert.equal(await a.locator('.game-action').count(), 1);
    assert.equal(await a.locator('.game-more').count(), 0);
    assert(await a.locator('.leisure-say').isEnabled());
    const checkBoard = async (page) => {
      const box = await page.locator('.leisure-board').boundingBox();
      const card = (await page.locator('.leisure-card').count())
        ? await page.locator('.leisure-card').boundingBox()
        : null;
      const viewport = page.viewportSize();
      assert(
        box && box.x >= 0 && box.x + box.width <= viewport.width + 1,
        JSON.stringify(box),
      );
      assert(Math.abs(box.x + box.width / 2 - viewport.width / 2) < 1);
      if (card)
        assert(Math.abs(card.x + card.width / 2 - viewport.width / 2) < 1);
    };
    await checkBoard(a);
    await shot(a, 'waiting');
    await post(a, { action: 'leisure-move', version: 0, from: 0, to: 0 }, 400);
    if (flip) await hit(a, '.leisure-prepare');
    // Simulate only the OS share boundary. A cancellation must not copy
    // the link, display a success notice or cause anyone to sit down.
    await a.evaluate(() => {
      window.shares = [];
      Object.defineProperty(navigator, 'share', {
        configurable: true,
        value: async (data) => {
          window.shares.push(data);
          if (window.shares.length === 1)
            throw new DOMException('Cancel', 'AbortError');
        },
      });
    });
    await hit(a, '.leisure-invite');
    await a.waitForFunction(() => window.shares.length === 1);
    assert.equal(await a.locator('.leisure-notice,.invite-url').count(), 0);
    await hit(a, '.leisure-invite');
    const shared = await a.evaluate(() => window.shares[1]);
    assert.equal(shared.url, link);
    assert(shared.title && shared.text);
    assert.equal(await a.locator('.leisure-dialog-body').count(), 0);
    assert.equal((await read(a)).players.black, null);
    await a.evaluate(() =>
      Object.defineProperty(navigator, 'share', {
        value: undefined,
        configurable: true,
      }),
    );
    await hit(a, '.leisure-invite');
    await a.locator('.leisure-notice').waitFor();
    assert.equal(await a.evaluate(() => navigator.clipboard.readText()), link);
    await a.evaluate(() =>
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: undefined,
      }),
    );
    await hit(a, '.leisure-invite');
    assert.equal(await a.locator('.invite-url').inputValue(), link);
    await hit(a, '.leisure-dialog-body .dialog-x');
    await b.goto(shared.url);
    await b.locator('.leisure-prepare:enabled').waitFor();
    // 邀请 stays open once a friend has sat down: others can still be sent the link to watch.
    assert(await a.locator('.leisure-invite').isEnabled());
    assert.equal(await a.locator('.game-action').count(), 1);
    assert.equal(await b.locator('.game-action').count(), 1);
    // They can talk while they wait.
    await hit(b, '.leisure-say');
    await b.locator('.leisure-chat .phrase-list button').first().click();
    await a.locator('.theirs .avatar-bubble').waitFor();
    await gone(b, '.leisure-chat');
    assert.equal((await read(b)).you, 'black');
    assert.equal((await read(watcher, true)).you, null);
    assert.equal(await b.locator('.leisure-seat.theirs b').innerText(), 'Lin');
    assert.equal(await a.locator('.leisure-seat.theirs b').innerText(), 'An');
    await shot(b, 'joined');
    if (!flip) await hit(b, '.leisure-prepare');
    const lastReady = flip ? b : a;
    await lastReady.locator('.leisure-seal:not(.mine)').waitFor();
    assert.equal(await lastReady.locator('.leisure-point').count(), 0);
    await shot(lastReady, 'ready');
    await hit(lastReady, '.leisure-prepare');
    // The set is laid out under the two stamps, unseen, and dealt when they lift.
    await lastReady
      .locator('.leisure-board[data-waiting] .leisure-point')
      .first()
      .waitFor({ state: 'attached' });
    assert.equal(
      await lastReady.locator('.leisure-point').count(),
      flip ? 32 : 90,
    );
    // Hidden at first, then drawn ahead at no opacity (data-primed).
    assert.equal(
      await lastReady.locator('.leisure-board').evaluate(
        (board) =>
          [...board.querySelectorAll('.leisure-disc')].filter((disc) => {
            const style = getComputedStyle(disc);
            return style.visibility !== 'hidden' && style.opacity !== '0';
          }).length,
      ),
      0,
    );
    await waitTurn(a);
    await gone(b, '.leisure-ready');
    assert.equal(await b.locator('.leisure-board[data-waiting]').count(), 0);
    assert.equal(await b.locator('.leisure-point:enabled').count(), 0);
    assert.equal(await a.locator('.game-action').count(), 4);
    await hit(b, '.leisure-say');
    await b.locator('.leisure-chat input').fill('Hello!');
    await hit(b, '.leisure-chat .chat-form button');
    await a
      .locator('.theirs .avatar-bubble')
      .filter({ hasText: 'Hello!' })
      .waitFor();
    await hit(a, '.leisure-say');
    await a.locator('.leisure-chat .phrase-list button').first().click();
    await b.locator('.theirs .avatar-bubble').waitFor();
    await gone(a, '.leisure-chat');
    assert.equal(await a.locator('.leisure-restart').count(), 0);
    assert.equal(await a.locator('.leisure-top .mobile-connect').count(), 1);
    assert.equal(
      await a.locator('.leisure-top .leisure-rule-button').count(),
      1,
    );
    const more = async (page, selector) => {
      await hit(page, '.game-more');
      await page.locator('.leisure-record').waitFor();
      assert.deepEqual(
        await page
          .locator('.game-menu-popover [role=menuitem]')
          .evaluateAll((items) =>
            items.map((it) =>
              [...it.classList].find((c) => c.startsWith('leisure-')),
            ),
          ),
        ['leisure-draw', 'leisure-resign', 'leisure-record'],
      );
      await hit(page, selector);
    };
    const start = await read(a);
    assert.equal(start.chat.length, 3);
    await gone(a, '.mine .avatar-bubble');
    await more(a, '.leisure-record');
    await hit(a, '.is-replaying .leisure-back');
    await waitTurn(a);
    assert.equal(await a.locator('.leisure-seat .avatar-bubble').count(), 0);
    assert.equal(await a.locator('[data-down]').count(), flip ? 32 : 30);
    const first = async () => {
      if (!flip) await square(a, 85).click();
      await square(a, flip ? 14 : 84).click();
      await waitTurn(b);
    };
    const attempt = {
      version: start.version,
      action: 'leisure-move',
      from: flip ? 14 : 85,
      to: flip ? 14 : 84,
    };
    await post(watcher, attempt, 403);
    await post(b, attempt, 400);
    await post(a, { ...attempt, from: -2 }, 400);
    await post(a, { ...attempt, action: 'move' }, 400);
    // An opponent's real move closes the private simulation.
    await hit(b, '.leisure-explore');
    if (!flip) await square(b, 85).click();
    await square(b, flip ? 14 : 84).click();
    await shot(b, 'trial');
    assert.deepEqual((await read(a)).leisure, start.leisure);
    await first();
    await gone(b, '.is-trying');
    const after = await read(a);
    assert.equal(after.leisure.ply, 1);
    assert.deepEqual((await read(b, true)).leisure, after.leisure);
    const sent = requests.find((q) => q.action === 'leisure-move');
    assert(sent?.request);
    assert.equal((await post(a, sent, 200)).version, after.version);
    await post(a, attempt, 409);
    if (flip) {
      const color = after.leisure.position.board[14].side;
      assert.equal(after.leisure.first, color);
      await a.locator('.mine .leisure-avatar.' + color).waitFor();
      await b.locator('.theirs .leisure-avatar.' + color).waitFor();
    } else {
      const captured = after.leisure.last.captured;
      for (const p of [a, b])
        await p.locator('.capture-chip.' + captured.side).waitFor();
      assert.equal(
        await a.locator('.capture-chip').innerText(),
        await b.locator('.capture-chip').innerText(),
      );
      assert.equal(after.leisure.position.down[84], false);
    }
    await shot(b, 'first');
    if (width < 600) {
      await b.setViewportSize({ width: height, height: width });
      await b.waitForFunction(() => innerWidth > innerHeight);
      await b.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      );
      await checkBoard(b);
      await shot(b, 'landscape');
      await b.setViewportSize({ width, height });
      await b.waitForFunction(() => innerWidth < innerHeight);
    }
    // Reconnect the initiating page while the opponent replies.
    await a.evaluate(() => window.roomSocket.close());
    if (!flip) await square(b, 4).click();
    await square(b, flip ? 15 : 5).click();
    await waitTurn(a);
    const second = await read(a);
    assert.equal(second.leisure.ply, 2);
    await a.reload();
    await waitTurn(a);
    assert.deepEqual((await read(a)).leisure, second.leisure);
    assert.equal((await read(a)).you, 'red');
    await more(a, '.leisure-record');
    assert.equal(await a.locator('.leisure-steps button').count(), 3);
    await hit(a, '.leisure-steps button:nth-child(2)');
    assert.equal(await a.locator('[data-down]').count(), flip ? 31 : 29);
    await shot(a, 'record');
    await hit(a, '.is-replaying .leisure-back');
    const spectator = await watcher.newPage();
    await spectator.goto(link);
    await hit(spectator, '.leisure-explore');
    if (!flip) await square(spectator, 84).click();
    await square(spectator, flip ? 12 : 85).click();
    await hit(spectator, '.is-trying .leisure-back');
    assert.equal(await spectator.locator('.leisure-point:enabled').count(), 0);
    assert(await spectator.locator('.leisure-undo').isDisabled());
    assert.deepEqual((await read(a)).leisure, second.leisure);
    await spectator.close();
    const offer = async (selector, accept, from = a, to = b) => {
      if (selector === '.leisure-undo') await hit(from, selector);
      else await more(from, selector);
      // A draw goes straight out; the one asking waits on a line, not in a window.
      if (selector !== '.leisure-draw') await confirm(from);
      await from.locator('.leisure-wait').waitFor();
      assert.equal(await from.locator('.leisure-offer').count(), 0);
      await to.locator('.leisure-offer').waitFor();
      await shot(to, selector.slice(9));
      await hit(
        to,
        '.leisure-offer button:' + (accept ? 'last' : 'first') + '-child',
      );
      await gone(from, '.leisure-wait');
      await gone(to, '.leisure-offer');
    };
    // The asker can take the request back from the waiting line.
    await hit(a, '.leisure-undo');
    await confirm(a);
    await b.locator('.leisure-offer').waitFor();
    await hit(a, '.leisure-wait button');
    await gone(a, '.leisure-wait');
    await gone(b, '.leisure-offer');
    await offer('.leisure-undo', false, b, a);
    assert.deepEqual((await read(b)).leisure, second.leisure);
    // Withdrawn or turned down, neither asks again until the board has changed.
    for (const p of [a, b])
      assert(await p.locator('.leisure-undo').isDisabled());
    if (!flip) await square(a, 81).click();
    await square(a, flip ? 16 : 72).click();
    await waitTurn(b);
    await offer('.leisure-undo', true);
    await waitTurn(a);
    assert.deepEqual((await read(a)).leisure, second.leisure);
    await offer('.leisure-undo', true);
    await waitTurn(a);
    assert.deepEqual((await read(a)).leisure, start.leisure);
    await more(a, '.leisure-record');
    assert.equal(await a.locator('.leisure-steps button').count(), 1);
    await hit(a, '.is-replaying .leisure-back');
    assert.equal((await read(b)).chat.length, 3);
    await first();
    assert.deepEqual((await read(b)).leisure, after.leisure);
    await b.evaluate(() => sessionStorage.setItem('poll', '1'));
    await b.reload();
    await waitTurn(b);
    await offer('.leisure-draw', true);
    await Promise.all(
      [a, b].map((p) => p.locator('.leisure-verdict').waitFor()),
    );
    assert.equal((await read(b)).leisure.result.reason, 'agreed');
    for (const p of [a, b]) {
      const end = p.locator('.leisure-end');
      assert.equal(await end.locator('.result-badge.draw').count(), 1);
      assert.equal(await end.locator('.leisure-point:enabled').count(), 0);
      assert.equal(await end.locator('[data-down]').count(), flip ? 31 : 29);
      assert.equal(
        await end.locator('[data-landing]').getAttribute('data-square'),
        flip ? '14' : '84',
      );
      if (locale === 'zh-CN')
        assert.equal(
          await end.locator('.effect-result .ink-fill').textContent(),
          '和棋',
        );
    }
    // 再来一局 goes back to the 准备 table; the other's result screen invites them there.
    const again = b.locator('.leisure-actions button:last-child');
    const label = await again.innerText();
    await confirm(a);
    await a.locator('.leisure-ready .next-modes').waitFor();
    await b.waitForFunction(
      ([text]) =>
        document.querySelector('.leisure-actions button:last-child')
          ?.textContent !== text,
      [label],
    );
    assert.equal((await read(b)).leisure.result.reason, 'agreed');
    await confirm(b);
    await waitTurn(b);
    await gone(a, '.leisure-dialog-body');
    assert.equal((await read(b)).you, 'red');
    if (!flip) await square(b, 85).click();
    await square(b, flip ? 12 : 86).click();
    await waitTurn(a);
    await more(a, '.leisure-resign');
    await confirm(a);
    await Promise.all(
      [a, b].map((p) => p.locator('.leisure-verdict').waitFor()),
    );
    assert.equal((await read(a)).leisure.result.reason, 'resign');
    assert.notEqual(
      await a.locator('.leisure-verdict').innerText(),
      await b.locator('.leisure-verdict').innerText(),
    );
    assert.equal(await a.locator('.result-badge.lost').count(), 1);
    assert.equal(await b.locator('.result-badge.won').count(), 1);
    if (locale === 'zh-CN')
      assert.equal(
        await a.locator('.effect-result .ink-fill').textContent(),
        '认输',
      );
    await shot(a, 'result');
    await b.reload();
    await b
      .locator('.leisure-end[data-motion="off"] .result-badge.won')
      .waitFor();
    assert.equal(await b.locator('.board-effect').count(), 0);
    if (locale === 'zh-CN' && flip) {
      // 再来一局 takes the presser back to the 准备 table. A background tab learns of it
      // between two animation frames: its result screen stays, silent, and invites.
      await a.locator('.leisure-end').evaluate((end) => {
        end.dataset.kept = '';
      });
      await a.evaluate(() => {
        const frame = window.requestAnimationFrame;
        window.requestAnimationFrame = () => 0;
        window.restoreFrames = () => {
          window.requestAnimationFrame = frame;
        };
      });
      try {
        await confirm(b);
        await b.locator('.leisure-ready .next-modes').waitFor();
        await a
          .locator('.leisure-actions button:last-child', {
            hasText: '应邀出战',
          })
          .waitFor({ state: 'attached' });
      } finally {
        await a.evaluate(() => window.restoreFrames());
      }
      // The same ending, not played again.
      assert.equal(await a.locator('.leisure-end[data-kept]').count(), 1);
      assert.equal(
        await b.locator('.next-modes button[aria-pressed="true"]').innerText(),
        '翻翻棋',
      );
      const waiting = await read(b);
      assert.deepEqual(waiting.ready, { red: true, black: false });
      assert.equal(waiting.leisure.result.reason, 'resign');
    }
    await hit(a, '.leisure-dialog-body .leisure-actions button:first-child');
    await a.locator('.leisure-options').waitFor();
    assert.equal(new URL(a.url()).search, '');
    for (const frames of [fa, fb]) {
      assert(frames.some((frame) => frame.t === 'room'));
      for (const frame of frames) checkPublic(frame.room ?? frame);
    }
    for (const p of [a, b]) {
      const storage = await p.context().storageState({ indexedDB: true });
      for (const origin of storage.origins) {
        const games = origin.indexedDB
          ?.find((db) => db.name === 'chuhan-archive')
          ?.stores.find((store) => store.name === 'games');
        assert(!games?.records.length);
      }
    }
    assert.deepEqual(errors, []);
    console.log(
      '✓',
      locale,
      width,
      mode,
      'share/cancel/copy/manual, join, chat, ready, seats, moves, privacy, deduplication, reconnect, spectator trial, record, undo ×2, poll, draw, rematch, resign, isolation',
    );
  } catch (error) {
    await shot(a, 'failure-a');
    await shot(b, 'failure-b');
    console.error(mode, locale, errors);
    throw error;
  } finally {
    await Promise.all([
      a.context().close(),
      b.context().close(),
      watcher.close(),
    ]);
  }
}

/** The window with 准备 and 邀请 is one window: a friend room draws it as a leisure
 * table does (app/room.css), in every measure that makes its size, shape and colour. */
async function sameWindow(locale, width, height) {
  const drawn = (page, card, actions) =>
    page.evaluate(
      ([card, actions]) => {
        const read = (element, keys) => {
          const style = getComputedStyle(element);
          return Object.fromEntries(keys.map((key) => [key, style[key]]));
        };
        const window = document.querySelector(card),
          row = window.querySelector(actions),
          text = ['fontFamily', 'fontSize', 'fontWeight', 'color'],
          button = [
            'width',
            'height',
            'borderRadius',
            'backgroundImage',
            'backgroundColor',
            'boxShadow',
            'gap',
            'opacity',
            ...text,
          ];
        const [ready, invite] = row.querySelectorAll('button');
        return {
          window: read(window, [
            'width',
            'paddingTop',
            'paddingRight',
            'paddingBottom',
            'paddingLeft',
            'borderRadius',
            'boxShadow',
            'backgroundImage',
            'backgroundColor',
            'textAlign',
            'color',
          ]),
          title: read(window.querySelector('h2'), [
            'lineHeight',
            'letterSpacing',
            'marginTop',
            'marginBottom',
            ...text,
          ]),
          row: read(row, ['display', 'gap', 'marginTop']),
          ready: read(ready, button),
          invite: read(invite, button),
          // Computed, not measured: the window may still be arriving.
          icons: [...row.querySelectorAll('svg')].map(
            (icon) => getComputedStyle(icon).width,
          ),
        };
      },
      [card, actions],
    );
  const { page: friend } = await player(locale, width, height, 'Lin');
  const { page: leisure } = await player(locale, width, height, 'An');
  try {
    await friend.goto(url.href);
    await hit(friend, '.lobby-mode-friend');
    await hit(friend, '.create-dialog form .primary-button');
    await friend.locator('.ready-card .ready-invite').waitFor();
    await leisure.goto(url.href);
    await hit(leisure, '.lobby-leisure');
    await leisure.locator('.leisure-options button').first().click();
    await leisure.locator('.leisure-card .leisure-invite').waitFor();
    assert.deepEqual(
      await drawn(friend, '.ready-card', '.ready-actions'),
      await drawn(leisure, '.leisure-card', '.leisure-actions'),
    );
    // Both sit over the middle of their board, inside the screen.
    for (const [page, card, board] of [
      [friend, '.ready-card', '.chess-board'],
      [leisure, '.leisure-card', '.leisure-board'],
    ]) {
      await page.evaluate((card) => {
        const all = document.querySelector(card).getAnimations();
        return Promise.all(all.map((animation) => animation.finished));
      }, card);
      const box = await page.locator(card).boundingBox(),
        under = await page.locator(board).boundingBox();
      assert(box.x >= 0 && box.x + box.width <= width, JSON.stringify(box));
      assert(
        Math.abs(box.x + box.width / 2 - under.x - under.width / 2) < 1,
        JSON.stringify([card, box, under]),
      );
    }
    assert.deepEqual(errors, []);
    console.log('✓', locale, width, 'ready window: friend room = leisure');
  } finally {
    await Promise.all([friend.context().close(), leisure.context().close()]);
  }
}

try {
  for (const [locale, width, height] of [
    ['zh-CN', 360, 672],
    ['vi-VN', 320, 568],
    ['en-US', 1024, 768],
  ]) {
    await sameWindow(locale, width, height);
    for (const mode of ['flip', 'hidden'])
      await exercise(mode, locale, width, height);
  }
} finally {
  await browser.close();
}

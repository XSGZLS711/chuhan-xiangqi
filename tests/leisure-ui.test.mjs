// node tests/leisure-ui.test.mjs http://127.0.0.1:5173 [--shots]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';

const url = new URL(process.argv[2] || 'http://127.0.0.1:5173');
assert(['localhost', '127.0.0.1'].includes(url.hostname));
const shots = process.argv.includes('--shots');
if (shots) await mkdir('work/leisure', { recursive: true });
const browser = await chromium.launch();
const errors = [];
try {
  for (const [width, height, locale, motion] of [
    [390, 844, 'zh-CN', 'no-preference'],
    [1024, 768, 'en-US', 'reduce'],
    [320, 568, 'vi-VN', 'reduce'],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height },
      locale,
      reducedMotion: motion,
      hasTouch: width < 600,
      isMobile: width < 600,
    });
    // In this deal the lower left elephant hides a black chariot.
    await page.addInitScript(() => {
      Math.random = () => 0.039;
    });
    page.setDefaultTimeout(15000);
    page.setDefaultNavigationTimeout(45000);
    page.on('pageerror', (error) => errors.push(error.message));
    const writes = [];
    page.on('request', (req) => {
      if (
        req.method() === 'POST' &&
        /\/api\/(games|game|endgames)\b/.test(req.url())
      )
        writes.push(req.url());
    });
    const el = (selector) => page.locator(selector);
    const tap = (selector) => el(selector).click();
    const square = (n) => el('[data-square="' + n + '"]');
    const covered = () => el('.leisure-point[data-down]').count();
    // The tray draws the set on the board: wood by default, its letters in their colours.
    const checkLoss = async (side, text, ink) => {
      // A piece flying to the tray shows there once it lands.
      const face = el(
        '.leisure-seat .capture-chip.' +
          side +
          ':not([data-arriving]) .mini-piece',
      );
      await face.waitFor();
      assert.equal(await face.innerText(), text);
      assert.equal(
        await face.evaluate((node) => getComputedStyle(node).color),
        ink,
      );
    };
    const snap = async (name) => {
      if (!shots) return;
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({
        path: 'work/leisure/' + width + '-' + name + '.png',
      });
    };
    const choose = async (n) => {
      await tap('.leisure-pick button:last-child');
      await el('.leisure-options button').nth(n).click();
      await el('.leisure-board').waitFor();
      await page.waitForFunction(() =>
        Array.from(document.querySelectorAll('.leisure-board img')).every(
          (i) => i.complete && i.naturalWidth > 0,
        ),
      );
    };
    const more = async (item) => {
      await tap('.game-more');
      await el('.leisure-record').waitFor();
      assert.deepEqual(
        await el('.game-menu-popover [role=menuitem]').evaluateAll((items) =>
          items.map((it) =>
            [...it.classList].find((c) => c.startsWith('leisure-')),
          ),
        ),
        ['leisure-draw', 'leisure-resign', 'leisure-restart', 'leisure-record'],
      );
      await tap('.leisure-' + item);
    };
    const checkDialog = async () => {
      const dialog = el('.leisure-dialog-body');
      await dialog.waitFor();
      const box = await dialog.boundingBox();
      assert(box && Math.abs(box.x + box.width / 2 - width / 2) < 1);
      assert(box.y >= -1 && box.y + box.height <= height + 1);
    };
    const confirm = async () => {
      await checkDialog();
      await tap('.leisure-actions button:last-child');
    };
    const checkEnding = async (kind, word) => {
      const screen = el('.leisure-end');
      assert.equal(await screen.count(), 1);
      assert.equal(await screen.locator('.result-player').count(), 2);
      assert.equal(await screen.locator('.leisure-point').count(), 90);
      assert.equal(await screen.locator('.leisure-point:enabled').count(), 0);
      assert.equal(await screen.locator('.result-tally').count(), 0);
      if (motion === 'reduce') {
        assert.equal(await screen.getAttribute('data-motion'), 'off');
        assert.equal(await screen.locator('.board-effect').count(), 0);
        return;
      }
      assert.equal(await screen.getAttribute('data-motion'), 'on');
      const stamp = screen.locator('.effect-' + kind);
      assert.equal(await stamp.locator('.ink-fill').textContent(), word);
      assert.equal(
        await stamp.locator('.ink-slash').count(),
        kind === 'mate' ? 1 : 0,
      );
      await page.waitForFunction(() => {
        const ink = document.querySelector('.leisure-end .ink-word');
        return (
          ink &&
          Number(getComputedStyle(ink).opacity) === 1 &&
          ink.getAnimations().every((a) => a.playState === 'finished')
        );
      });
      await snap('stamp-' + kind);
    };
    const ready = () => el('.leisure-point:enabled').first().waitFor();
    // Read the first committed frame, before the clock can advance to
    // impact or the computer's move. The seat must not spoil a reveal.
    const turn = (n) =>
      square(n).evaluate(async (button) => {
        button.click();
        await Promise.resolve();
        return {
          rolling: !!button.querySelector('.leisure-rim'),
          // A covered piece that is taken turns over and flies to the tray; where nothing
          // moves it is held up, its face shown.
          held: !!document.querySelector('.capture-chip[data-arriving]'),
          shown: !!document.querySelector(
            '.leisure-trophy[data-still] .leisure-face',
          ),
          told: document.querySelector('.leisure-trophy b')?.textContent ?? '',
          covered: !!button.querySelector('.leisure-taken'),
          neutral: document.querySelectorAll('.leisure-avatar.neutral').length,
          status: Array.from(
            document.querySelectorAll('.leisure-name small'),
            (el) => el.textContent,
          ),
        };
      });
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    try {
      await page.goto(url.href);
      await tap('.lobby-leisure');
      await el('.leisure-options').waitFor();
      await sleep(650);
      await snap('menu');
      await choose(0);
      assert.equal(await covered(), 32);
      assert.equal(await el('.leisure-face').count(), 0);
      assert.equal(await el('.mobile-dock,.game-record').count(), 0);
      assert.equal(await el('.leisure-table .game-action').count(), 4);
      assert(await el('.leisure-undo').isDisabled());
      await tap('.leisure-say');
      await el('.leisure-chat .phrase-list button').first().click();
      await el('.leisure-seat.mine .avatar-bubble').waitFor();
      await el('.leisure-seat.theirs .avatar-bubble').waitFor();
      await tap('.leisure-say');
      await el('.leisure-chat [role=tab]').nth(1).click();
      await el('.leisure-chat .emote-grid button').first().click();
      await el('.leisure-seat.mine .avatar-emote').waitFor();
      await el('.leisure-seat.theirs .avatar-emote').waitFor();
      await snap('flip');
      await el('.leisure-seat.theirs .avatar-emote').waitFor({
        state: 'hidden',
      });
      await more('record');
      await tap('.is-replaying .leisure-back');
      await el('.leisure-seat.mine').waitFor();
      assert.equal(await el('.leisure-seat .avatar-emote').count(), 0);
      assert.equal(await el('.leisure-top button').count(), 2);
      assert.equal(await el('.leisure-gear').count(), 0);
      await tap('.leisure-rule-button');
      await el('.leisure-rules').waitFor();
      await checkDialog();
      await tap('.leisure-actions button');
      await tap('.leisure-explore');
      await el('.leisure-simulation').waitFor();
      await square(13).click();
      await square(14).click();
      // A move tried out is played, not just put there.
      assert.equal(
        await el('.is-trying .leisure-roll').count(),
        motion === 'reduce' ? 0 : 1,
      );
      assert.equal(await covered(), 30);
      await snap('trial');
      await tap('.is-trying .game-action:first-child');
      assert.equal(await covered(), 31);
      await tap('.is-trying .game-action:nth-child(2)');
      assert.equal(await covered(), 32);
      await square(13).click();
      await page.keyboard.press('Escape');
      await el('.leisure-explore').waitFor();
      assert.equal(await el('.leisure-seat .avatar-emote').count(), 0);
      assert.equal(await covered(), 32);
      assert(await el('.leisure-undo').isDisabled());
      await square(13).click();
      await square(14).dispatchEvent('click');
      assert.equal(await covered(), 31);
      await more('restart');
      await confirm();
      await sleep(1250);
      assert.equal(await covered(), 32);
      const animated = motion !== 'reduce';
      const flipped = await turn(14);
      assert.equal(flipped.rolling, animated);
      assert.equal(flipped.neutral, animated ? 2 : 0);
      await ready();
      assert.equal(await el('.leisure-avatar.neutral').count(), 0);
      assert.equal(await covered(), 30);
      assert.equal(await el('.leisure-face').count(), 2);
      await snap('reply');
      await more('draw');
      await confirm();
      await el('.leisure-notice').waitFor();
      assert.equal(await covered(), 30);
      await more('record');
      assert.equal(await el('.leisure-steps button').count(), 3);
      await tap('.leisure-scrub button:first-child');
      assert.equal(await covered(), 32);
      await tap('.leisure-scrub button:nth-child(3)');
      assert.equal(await covered(), 31);
      assert.equal(await el('.leisure-point:enabled').count(), 0);
      await snap('record');
      await tap('.leisure-steps button:last-child');
      assert.equal(await covered(), 30);
      await tap('.is-replaying .leisure-back');
      await page.setViewportSize({ width: height, height: width });
      await page.waitForFunction(
        () =>
          document.querySelector('.leisure-table').hasAttribute('data-wide') ===
          innerWidth > innerHeight,
      );
      assert.equal(await covered(), 30);
      assert.equal(await square(14).locator('.leisure-face').count(), 1);
      await snap('rotated');
      await page.setViewportSize({ width, height });
      await tap('.leisure-undo');
      assert.equal(await covered(), 32);
      // Back at the first position by a takeback: the set is not dealt a second time.
      assert.equal(await el('.leisure-point[data-deal]').count(), 0);
      assert.equal(await el('.leisure-avatar.neutral').count(), 2);
      await el('.leisure-point[data-down]').first().click();
      await tap('.leisure-back');
      await confirm();
      await choose(1);
      await sleep(1250);
      assert.equal(await covered(), 30);
      assert.equal(await el('.leisure-face').count(), 2);
      for (const to of [84, 86]) {
        await square(85).click();
        assert.equal(await square(to).getAttribute('data-victim'), 'true');
        await square(to).click();
        assert.equal(await covered(), 29);
        await checkLoss('red', to === 84 ? '仕' : '相', 'rgb(159, 37, 25)');
        assert.equal(await square(to).locator('.leisure-face.red').count(), 1);
        await tap('.leisure-undo');
        assert.equal(await el('.leisure-seat .capture-chip').count(), 0);
        assert.equal(await covered(), 30);
        assert(await el('.leisure-undo').isDisabled());
      }
      await sleep(1600);
      assert.equal(await covered(), 30);
      await tap('.leisure-say');
      const sheet = el('.leisure-chat');
      await sheet.locator('input').fill('Nice move!');
      await sheet.locator('.chat-form button').click();
      await el('.leisure-seat.mine .avatar-bubble')
        .filter({ hasText: 'Nice move!' })
        .waitFor();
      await el('.leisure-seat.theirs .avatar-emote').waitFor();
      await tap('.leisure-say');
      await sheet.locator('[role=tab]').nth(2).click();
      assert.equal(await sheet.locator('.chat-message').count(), 2);
      await sheet.locator('.sheet-close-button').click();
      await square(82).click();
      assert.equal(await el('[data-target]').count(), 2);
      assert.equal(await covered(), 30);
      await square(82).click();
      assert.equal(await el('[data-target]').count(), 0);
      await square(82).click();
      await snap('horse');
      await square(65).click();
      assert.equal(await covered(), 29);
      await ready();
      assert((await covered()) < 30);
      await snap('hidden');
      const before = await covered();
      await page.goBack();
      await el('.leisure-actions').waitFor();
      await tap('.leisure-actions button:first-child');
      assert.equal(await covered(), before);
      await more('resign');
      await confirm();
      await el('.leisure-verdict').waitFor();
      assert.deepEqual(await el('.leisure-name small').allTextContents(), [
        '',
        '',
      ]);
      await checkEnding('result', '认输');
      await snap('result');
      await confirm();
      assert.equal(await covered(), 30);
      // The public material now shows the computer a chariot down.
      await square(70).click();
      await square(7).click();
      await more('draw');
      await confirm();
      await el('.leisure-end .result-badge.draw').waitFor();
      await confirm();
      assert.equal(await covered(), 30);
      await tap('.leisure-explore');
      await square(64).click();
      await square(1).click();
      assert.equal(await covered(), 28);
      await snap('trial-hidden');
      await tap('.is-trying .game-action:last-child');
      assert.equal(await covered(), 30);
      await square(64).click();
      assert.equal(await square(1).getAttribute('data-victim'), 'true');
      await snap('attack');
      const taken = await turn(1);
      // Flying, the piece has its place kept in the tray from the start.
      if (animated)
        await page.waitForFunction(
          () => !!document.querySelector('.capture-chip[data-arriving]'),
          null,
          { timeout: 300 },
        );
      else assert.equal(taken.held, false);
      assert.equal(taken.shown, !animated);
      // Held up, the piece is named in the viewer's language; its back never stands in
      // for it. Flying, its back stays on the square until the blow knocks it away.
      if (!animated) assert.match(taken.told, /象|elephant|tượng/i);
      assert.equal(taken.covered, animated);
      assert.equal(taken.rolling, animated);
      if (animated) assert.deepEqual(taken.status, ['', '']);
      assert.equal(await covered(), 28);
      await page.waitForFunction(
        () =>
          !!document.querySelector('.leisure-seat.mine .leisure-name small')
            .textContent,
      );
      // The move is over on the board itself while the piece is still held up or flying.
      assert.equal(
        await el('.leisure-point :is(.leisure-taken, .leisure-roll)').count(),
        0,
      );
      const away = animated ? '.capture-flight' : '.leisure-trophy';
      assert.equal(await el(away).count(), 1);
      assert.equal(await el('.leisure-trophy').count(), animated ? 0 : 1);
      await el(away).waitFor({ state: 'detached' });
      assert.equal(await el('.capture-chip[data-arriving]').count(), 0);
      await checkLoss('black', '象', 'rgb(34, 39, 33)');
      await snap('captured');
      await ready();
      await tap('.leisure-undo');
      assert.equal(await covered(), 30);
      await tap('.leisure-say');
      await el('.leisure-chat .phrase-list button').first().click();
      // The table must not disappear while the result portal mounts.
      await page.evaluate(() => {
        window.frameGap = false;
        const untilEnd = () => {
          if (!document.querySelector('.leisure-board')) window.frameGap = true;
          if (!document.querySelector('.leisure-end'))
            requestAnimationFrame(untilEnd);
        };
        untilEnd();
      });
      await square(83).click();
      await square(67).click();
      await el('[data-square="85"][data-danger]').waitFor();
      assert.equal(await square(67).locator('.leisure-face.black').count(), 1);
      assert.equal(await el('.leisure-verdict').count(), 0);
      await page.waitForFunction(
        () => !document.querySelector('.leisure-seat .avatar-bubble'),
      );
      await snap('exposed');
      await el('.leisure-verdict').waitFor();
      assert.equal(await square(85).locator('.leisure-face.black').count(), 1);
      assert.equal(await square(85).getAttribute('data-landing'), 'true');
      await checkEnding('mate', '绝杀');
      assert.equal(await page.evaluate(() => window.frameGap), false);
      await confirm();
      await square(85).click();
      await square(86).click();
      await tap('.leisure-back');
      await confirm();
      await tap('.leisure-dialog .dialog-x');
      await el('.leisure-options').waitFor({ state: 'hidden' });
      assert.deepEqual(writes, []);
      console.log(
        '✓',
        locale,
        width,
        'flip, trial, record, draw declined/accepted, restart, reply, rotate, swap, covered move, back, resign, rematch, covered capture, chat, undo, exposed general, motion, no game sync',
      );
    } catch (err) {
      console.error(errors);
      await snap('failure');
      throw err;
    } finally {
      await page.close();
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}

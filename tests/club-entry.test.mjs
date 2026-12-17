// node tests/club-entry.test.mjs http://localhost:5173
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const url = new URL(process.argv[2] ?? 'http://localhost:5173');
assert(['localhost', '127.0.0.1'].includes(url.hostname));
const browser = await chromium.launch();
const errors = [];
async function test(name, run) {
  const page = await browser.newPage({
    locale: 'zh-CN',
    viewport: { width: 390, height: 664 },
    isMobile: true,
    hasTouch: true,
    serviceWorkers: 'block',
  });
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(6000);
  try {
    await run(page);
    console.log('✓', name);
  } catch (e) {
    console.error('✗', name, e.message);
    process.exitCode = 1;
  } finally {
    await page.close();
  }
}
const frame = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve(null))),
      ),
  );
const tap = (page, selector) => page.locator(selector).tap();
const flip = '.leisure-options button:first-child';
const hidden = '.leisure-options button:last-child';
const friend = '.friend-dialog .primary-button';
const create = (r) => r.url().endsWith('/api/game') && r.method() === 'POST';

try {
  for (const [tile, pick] of [
    ['.lobby-mode-friend', friend],
    ['.lobby-leisure', flip],
    ['.lobby-leisure', hidden],
  ]) {
    await test(
      'Creation can be dismissed, retried and cannot capture a later room: ' +
        pick,
      async (page) => {
        const posts = [];
        await page.route('**/api/game', (route) => {
          if (!create(route.request())) return route.continue();
          posts.push(route);
        });
        await page.goto(url.href);
        await tap(page, tile);
        assert.equal(posts.length, 0);
        const select = async (selector) => {
          const sent = page.waitForRequest(create);
          await tap(page, selector);
          await sent;
          await frame(page);
        };
        if (pick === friend) await select(pick);
        else {
          const sent = page.waitForRequest(create);
          await page.locator(pick + ':enabled').evaluate((button) => {
            button.click();
            button.click();
          });
          await sent;
          await frame(page);
        }
        assert.equal(posts.length, 1);
        if (pick !== friend) {
          const shown = page.locator('.entry-pending');
          assert.equal(
            await shown.getAttribute('data-mode'),
            pick === flip ? 'flip' : 'hidden',
          );
          assert.equal(
            await page
              .locator('.leisure-point,.leisure-prepare,.club-dialog')
              .count(),
            0,
          );
        }
        const outgoing = await posts[0].fetch();
        assert.equal(outgoing.ok(), true);
        const close = page.locator(
          pick === friend
            ? '.friend-dialog .dialog-x'
            : '.entry-pending .leisure-back',
        );
        assert.equal(
          await close.isEnabled(),
          true,
          'close is locked while waiting',
        );
        await close.tap();
        await close.waitFor({ state: 'hidden' });
        if (pick === friend) await tap(page, tile);
        const pending =
          pick === friend ? friend + ':disabled' : '.entry-pending';
        const next = pick === flip ? hidden : pick === hidden ? flip : friend;
        await select(next);
        const done = page.waitForEvent('requestfinished', create);
        await posts[0].fulfill({ response: outgoing });
        await done;
        await frame(page);
        assert.equal(
          page.url(),
          url.href,
          'stale room replaced current selection',
        );
        assert.equal(
          await page.locator(pending).count(),
          1,
          'stale completion cleared busy',
        );
        await posts[1].fulfill({ status: 503, json: { code: 'unavailable' } });
        await page.locator(next + ':enabled').waitFor();
        await page.locator('.club-dialog [role=alert]').waitFor();
        if (next !== friend) {
          assert.equal(await page.locator('.entry-pending').count(), 0);
        }
        await select(next);
        assert.equal(await page.locator(pending).count(), 1);
        const lines = page.locator('.leisure-board');
        const waiting = next === friend ? null : await lines.boundingBox();
        const response = await posts[2].fetch();
        await posts[2].fulfill({ response });
        await page
          .locator(
            next === friend
              ? '.workspace .chess-board'
              : '.leisure-prepare:enabled',
          )
          .waitFor();
        assert.equal(
          new URL(page.url()).searchParams.get('room'),
          (await response.json()).id,
        );
        if (next !== friend) {
          await frame(page);
          assert.ok(waiting);
          assert.deepEqual(
            await lines.boundingBox(),
            waiting,
            'seat arrival moved the board',
          );
        }
        assert.equal(posts.length, 3);
        assert.equal(await page.locator('.leisure-point').count(), 0);
      },
    );
  }
  for (const [pick, ai] of [
    [flip, true],
    [hidden, true],
    [flip, false],
    [hidden, false],
    [friend, false],
  ]) {
    await test(
      'Restricted audio resumes at the first valid gesture: ' +
        pick +
        (ai ? ' AI' : ' friend'),
      async (page) => {
        await page.addInitScript(() => {
          window.opens = [];
          window.notes = 0;
          const Audio = window.AudioContext;
          // A timer or touch pointerdown cannot resume audio on all browsers.
          window.unlocked = false;
          let gesture;
          for (const type of ['pointerup', 'touchend', 'keydown', 'click']) {
            window.addEventListener(
              type,
              (event) => {
                if (event.isTrusted) gesture = event;
              },
              true,
            );
          }
          window.AudioContext = class extends Audio {
            get state() {
              return window.unlocked ? super.state : 'suspended';
            }
            resume() {
              if (gesture && gesture.eventPhase !== Event.NONE)
                window.unlocked = true;
              return window.unlocked ? super.resume() : Promise.resolve();
            }
            constructor(...args) {
              super(...args);
              window.opens.push(
                !!document.querySelector(
                  '.leisure-board,.workspace .chess-board',
                ),
              );
            }
          };
          const start = Object.getOwnPropertyDescriptor(
            AudioScheduledSourceNode.prototype,
            'start',
          ).value;
          AudioScheduledSourceNode.prototype.start = function (...args) {
            window.notes++;
            return start.apply(this, args);
          };
        });
        await page.goto(url.href);
        await tap(
          page,
          pick === friend ? '.lobby-mode-friend' : '.lobby-leisure',
        );
        if (ai) await tap(page, '.leisure-pick button:last-child');
        await tap(page, pick);
        await page.waitForFunction(() => window.opens.length > 0);
        assert.deepEqual(await page.evaluate(() => window.opens), [true]);
        assert.equal(await page.evaluate(() => window.unlocked), false);
        if (!ai) {
          await tap(
            page,
            pick === friend
              ? '.ready-actions .ready-button:first-child'
              : '.leisure-prepare',
          );
        } else {
          await tap(
            page,
            pick === flip
              ? '.leisure-point[data-square="13"]'
              : '.leisure-point[data-square="82"]',
          );
        }
        assert.equal(
          await page.evaluate(() => window.unlocked),
          true,
          'touch must resume audio',
        );
        if (ai) await page.waitForFunction(() => window.notes > 0);
        assert.equal(await page.evaluate(() => window.opens.length), 1);
      },
    );
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}

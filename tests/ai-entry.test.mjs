// node tests/ai-entry.test.mjs http://localhost:5173
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const url = new URL(process.argv[2] ?? 'http://localhost:5173');
assert(['localhost', '127.0.0.1'].includes(url.hostname));
const browser = await chromium.launch();
try {
  for (const scenario of ['red', 'black', 'restricted']) {
    const page = await browser.newPage({
      locale: 'zh-CN',
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      serviceWorkers: 'block',
    });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript((restricted) => {
      const log = (window.sounds = { opens: [], finished: false, notes: 0 });
      // The setup dialog turns into the table in the same document
      // (web/club.tsx). Follow the last turn.
      const turn = document.startViewTransition.bind(document);
      document.startViewTransition = (update) => {
        const transition = turn(update);
        log.finished = false;
        transition.ready.then(
          () => (log.ready = true),
          () => (log.ready = false),
        );
        void transition.finished.then(() => (log.finished = true));
        return transition;
      };
      let gesture;
      for (const type of ['pointerup', 'touchend', 'click', 'keydown']) {
        window.addEventListener(
          type,
          (event) => {
            if (event.isTrusted) gesture = event;
          },
          true,
        );
      }
      let unlocked = !restricted;
      window.AudioContext = class extends AudioContext {
        constructor(...args) {
          super(...args);
          log.opens.push(log.finished);
        }
        get state() {
          return unlocked ? super.state : 'suspended';
        }
        resume() {
          if (gesture && gesture.eventPhase !== Event.NONE) unlocked = true;
          return unlocked ? super.resume() : Promise.resolve();
        }
      };
      const start = Object.getOwnPropertyDescriptor(
        AudioScheduledSourceNode.prototype,
        'start',
      ).value;
      AudioScheduledSourceNode.prototype.start = function (...args) {
        log.notes++;
        return start.apply(this, args);
      };
    }, scenario === 'restricted');
    try {
      await page.goto(url.href);
      await page.locator('.lobby-mode-ai').tap();
      if (scenario === 'black')
        await page.locator('.ai-choice-row button:last-child').tap();
      await page.locator('.ai-dialog .primary-button').tap();
      await page.locator('.ai-room .chess-board').waitFor();
      await page.waitForFunction(
        () => window.sounds.finished && window.sounds.opens.length > 0,
      );
      const deal = await page.evaluate(() => window.sounds);
      assert.equal(deal.ready, true);
      assert.deepEqual(
        deal.opens,
        [true],
        'audio initialized before the table finished expanding',
      );
      if (scenario === 'restricted') assert.equal(deal.notes, 0);
      else
        assert.ok(
          deal.notes === 32 || deal.notes === 64,
          '32 recorded knocks or two synthesized voices per piece',
        );
      let beforeMove = deal.notes;
      if (scenario !== 'black') {
        await page.locator('.chess-board.taking-taps').waitFor();
        const points = page.locator('.intersection');
        await points.nth(54).tap();
        await page.locator('.intersection.selected').waitFor();
        await page.waitForFunction(
          (notes) => window.sounds.notes > notes,
          deal.notes,
        );
        beforeMove = await page.evaluate(() => window.sounds.notes);
        await points.nth(45).tap();
      }
      await page.locator('.intersection.last-to').waitFor();
      await page.waitForFunction(
        (notes) => window.sounds.notes > notes,
        beforeMove,
      );
      assert.deepEqual(await page.evaluate(() => window.sounds.opens), [true]);
      assert.deepEqual(errors, []);
      console.log(
        '✓',
        scenario,
        deal,
        await page.evaluate(() => window.sounds.notes),
      );
    } catch (e) {
      console.error(
        '✗',
        scenario,
        e.message,
        await page.evaluate(() => window.sounds),
      );
      process.exitCode = 1;
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}

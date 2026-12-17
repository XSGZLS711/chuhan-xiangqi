// With npm run dev running: node tests/mate-practice.test.mjs [http://127.0.0.1:5173]
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import puzzles from '../lib/endgames.json' with { type: 'json' };

const baseURL = new URL(process.argv[2] ?? 'http://127.0.0.1:5173');
assert(['localhost', '127.0.0.1', '[::1]'].includes(baseURL.hostname));
assert.equal(baseURL.protocol, 'http:');
const browser = await chromium.launch();
const errors = [];
const options = {
  baseURL: baseURL.origin,
  viewport: { width: 390, height: 844 },
  locale: 'zh-CN',
  hasTouch: true,
  isMobile: true,
  serviceWorkers: 'block',
};
async function tab(context) {
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(error.message));
  page.setDefaultTimeout(15000);
  return page;
}
const level = (page, n) => page.locator('.endgame-node').nth(n - 1);
const square = (page, at) =>
  page.locator('.ai-room .chess-board .intersection').nth(at);
const answer = (page) => page.locator('.puzzle-answer:visible').click();
const formal = '.puzzle-result:not(.mate-result)';
const stars = (page) =>
  page.evaluate(() =>
    JSON.parse(localStorage.getItem('chuhan-endgames-stars') ?? '{}'),
  );
async function winSeventh(page) {
  await square(page, 28).dispatchEvent('click');
  await square(page, 10).dispatchEvent('click');
}

try {
  const context = await browser.newContext(options);
  const page = await tab(context);
  await page.goto('/ai/?mate=b-8752d9');
  await answer(page);
  await page.locator('.mate-result').waitFor();
  await page.goto('/ai/?endgames');
  await level(page, 7).waitFor();
  assert(await level(page, 7).isDisabled());
  await page.goto('/ai/?mate=b-8752d9');
  await winSeventh(page);
  await page.locator('.mate-result').waitFor();
  await page.goto('/ai/?endgame=b-8752d9');
  await winSeventh(page);
  await page.locator('.mate-result .primary-button').click();
  await level(page, 7).locator('.practice-check').waitFor();
  assert(await level(page, 6).isDisabled());
  assert(await level(page, 8).isDisabled());
  assert.deepEqual(await stars(page), {});
  console.log(
    '✓ Answer alone leaves the level dark. Winning and replaying it light only level 7.',
  );

  // The first tab saw the answer in practice. While its map is open, a second
  // tab completes levels 1–6. The new, formal attempt must start unassisted.
  await level(page, 7).click();
  await answer(page);
  await page.locator('.mate-result .primary-button').click();
  await level(page, 7).locator('.practice-check').waitFor();
  const peer = await tab(context);
  await peer.goto('/ai/?endgame=' + puzzles[0].id);
  for (let n = 0; n < 6; n++) {
    await peer.waitForURL(
      (url) => url.searchParams.get('endgame') === puzzles[n].id,
    );
    await answer(peer);
    await peer.locator(formal).waitFor();
    if (n < 5) await peer.locator(formal + ' .primary-button').click();
  }
  await page.locator('.endgame-node.passed').nth(5).waitFor();
  assert(await level(page, 8).isDisabled());
  await level(page, 7).click();
  await winSeventh(page);
  await page.locator(formal).waitFor();
  assert.equal((await stars(page))['b-8752d9'], 3);
  await page.locator(formal + ' .puzzle-result-map').click();
  await level(page, 8).waitFor();
  assert(await level(page, 8).isEnabled());
  assert(await level(page, 9).isDisabled());
  await context.close();
  console.log(
    '✓ Sequential passes open level 7 for three stars, then and only then level 8.',
  );

  const blocked = await browser.newContext(options);
  await blocked.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('Blocked', 'SecurityError');
      },
    });
  });
  const ephemeral = await tab(blocked);
  await ephemeral.goto('/ai/?endgame=' + puzzles[0].id);
  await answer(ephemeral);
  await ephemeral.locator(formal + ' .primary-button').click();
  await ephemeral.waitForURL(
    (url) => url.searchParams.get('endgame') === puzzles[1].id,
  );
  await answer(ephemeral);
  await ephemeral.locator(formal + ' .puzzle-result-map').click();
  await level(ephemeral, 3).waitFor();
  assert(await level(ephemeral, 3).isEnabled());
  assert(await level(ephemeral, 4).isDisabled());
  await blocked.close();
  console.log(
    '✓ With storage blocked, both Next and the map honour this tab’s consecutive wins.',
  );

  // A fresh browser receives its signed-in progress after the library has loaded.
  const fresh = await browser.newContext(options);
  const direct = await tab(fresh);
  await direct.route('**/api/me', (route) =>
    route.fulfill({
      json: {
        google: true,
        user: { name: 'Test', email: 'test@example.invalid' },
      },
    }),
  );
  let release;
  const delay = new Promise((resolve) => {
    release = resolve;
  });
  await direct.route('**/api/endgames', async (route) => {
    await delay;
    await route.fulfill({ json: { practised: ['b-8752d9'] } });
  });
  await direct.goto('/ai/?endgame=b-8752d9');
  await level(direct, 7).waitFor();
  assert(await level(direct, 7).isDisabled());
  release();
  await winSeventh(direct);
  await direct.locator('.mate-result').waitFor();
  assert.deepEqual(await stars(direct), {});
  assert.deepEqual(errors, []);
  console.log(
    '✓ Delayed account sync opens a lit direct link in practice without adding stars.',
  );
} finally {
  await browser.close();
}

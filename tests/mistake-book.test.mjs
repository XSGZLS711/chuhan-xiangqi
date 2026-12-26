// With npm run dev running: node tests/mistake-book.test.mjs [http://127.0.0.1:5173]
// The seed uses the dev server's own modules in a disposable browser profile.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const target = new URL(process.argv[2] ?? 'http://127.0.0.1:5173');
assert(['localhost', '127.0.0.1', '[::1]'].includes(target.hostname));
assert.equal(target.protocol, 'http:');
const book = target.origin + '/?practice=book';
const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  locale: 'zh-CN',
  hasTouch: true,
  isMobile: true,
  serviceWorkers: 'block',
});
const page = await context.newPage();
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
page.setDefaultTimeout(10000);
const at = (selector, n = 0) => page.locator(selector).nth(n);
const marks = () =>
  page.evaluate(
    () =>
      JSON.parse(localStorage.getItem('chuhan-training-drills-v1') ?? '[]')
        .length,
  );
async function choose(n) {
  await at('.book-drill', n).click();
  await at('.book-position').waitFor();
  await at('.review-nav button.primary:enabled').waitFor();
}
async function move(from, to) {
  await at('.intersection', from).click();
  await at('.intersection', to).click();
}

// Black played two horse moves. The fixture's two engine choices use different cannons.
async function seed(count) {
  const { createAiMatch, playAiMove } = await import('/lib/ai-game.ts');
  const { CLASSICS } = await import('/lib/classics.ts');
  const { archiveGame } = await import('/lib/archive.ts');
  const { gameArchive } = await import('/lib/archive-storage.ts');
  const { createGameAnalysis, completeMoveAnalysis } =
    await import('/lib/game-analysis.ts');
  const { analysisCache } = await import('/lib/analysis-cache.ts');
  const { GAME_ANALYSIS_PROFILES } = await import('/lib/analyse-game.ts');
  const { REASON } = await import('/lib/tokens.ts');
  const opening = CLASSICS.find((entry) => entry.id === 'screen-horses');
  let match = createAiMatch('black', 'medium');
  for (const [from, to] of opening.moves) match = playAiMove(match, from, to);
  match.room.result = { winner: 'red', reason: REASON.resigned.black };
  match.room.players.red.name = 'Opponent-With-A-Long-Name';
  const score = (value, token) => ({
    score: { kind: 'cp', value },
    depth: 12,
    pv: [token],
  });
  for (let i = 0; i < count; i++) {
    const game = archiveGame(match.room, {
      id: 'ai:book-' + i + ':1',
      mode: { kind: 'ai', level: 'medium' },
      date: new Date(Date.UTC(2026, 11, 10 + i)).toISOString(),
      viewerSide: 'black',
    });
    await gameArchive().save(game);
    let quick = createGameAnalysis(game.id, game.moves);
    for (const [j, token] of game.moves.entries()) {
      const mistake = j % 2;
      quick = completeMoveAnalysis(
        quick,
        j + 1,
        {
          ...score(
            mistake ? -450 : 0,
            mistake ? (j === 1 ? 'h8e8' : 'b8e8') : token,
          ),
          // At move 4 another square for the cannon is as good.
          ...(j === 3 ? { alternatives: [score(-440, 'b8d8')] } : {}),
        },
        score(mistake ? 450 : 0, game.moves[j + 1] ?? 'a4a5'),
        score(mistake ? 450 : 0, token),
      );
    }
    await analysisCache().save(game, {
      ...quick,
      profile: GAME_ANALYSIS_PROFILES.quickClassical,
    });
  }
}

async function verifyBookOwner(owner) {
  const probe = await browser.newPage({ locale: 'zh-CN' });
  try {
    await probe.goto(book);
    await probe.locator('.book-empty').waitFor();
    await probe.evaluate(seed, 2);
    const cached = await probe.evaluate(async () => {
      const { gameArchive } = await import('/lib/archive-storage.ts');
      const [current, previous] = await gameArchive().list();
      await gameArchive().clear();
      await gameArchive().save(current);
      localStorage.setItem(
        'chuhan-account-games',
        JSON.stringify({
          owner: 'earlier',
          cursor: 1,
          read: Date.now(),
          games: [previous],
        }),
      );
      return previous;
    });
    await probe.route('**/api/me', (route) =>
      route.fulfill({
        json: {
          google: true,
          user: { name: 'Test', email: 'me@example.invalid' },
        },
      }),
    );
    const uploads = [];
    await probe.route('**/api/games*', (route) => {
      if (route.request().method() !== 'GET')
        uploads.push(route.request().method());
      if (!owner) return route.fulfill({ status: 503 });
      const id = new URL(route.request().url()).searchParams.get('id');
      if (id)
        return owner === 'earlier' && cached.id === id
          ? route.fulfill({ json: { game: cached } })
          : route.fulfill({ status: 404 });
      return route.fulfill({
        json: { owner, cursor: 2, next: null, games: [] },
      });
    });
    await probe.goto(
      target.origin + '/ai/?game=ai%3Abook-1%3A1&back=book&drill=2',
    );
    const next = probe.locator('.review-nav button.primary:enabled');
    await next.waitFor();
    await next.click();
    await next.waitFor();
    await next.click();
    await next.waitFor();
    assert.equal(
      new URL(probe.url()).searchParams.get('game'),
      owner === 'earlier' ? 'ai:book-0:1' : 'ai:book-1:1',
      'cached drill owner ' + owner,
    );
    assert.deepEqual(uploads, []);
    if (owner !== 'earlier') {
      const stale = await probe.evaluate(async () => {
        const { findArchivedGame } = await import('/lib/archive-sync.ts');
        return findArchivedGame('ai:book-0:1').then(
          () => true,
          () => false,
        );
      });
      assert.equal(stale, false, 'cannot load a previous account’s game by id');
    }
    console.log('✓ Read-only drill queue with cache owner check', owner);
  } finally {
    await probe.close();
  }
}

try {
  for (const owner of ['different', null, 'earlier'])
    await verifyBookOwner(owner);
  await page.goto(book);
  await at('.book-empty').waitFor();
  await at('.book-openings').click();
  await at('.gallery-practice').waitFor();
  await at('.profile-back').click();
  await at('.book-empty').waitFor();
  await page.evaluate(seed, 1);
  await page.reload();
  await choose(1);
  assert.match(await at('.review-ply').innerText(), /第 4 步/);
  assert.match(await at('.practice-message').innerText(), /轮到黑方/);
  assert.equal(await page.locator('.board-arrow.best').count(), 0);
  await move(1, 20);
  await at('.practice-message.wrong').waitFor();
  await at('.review-nav button').click();
  await move(19, 22);
  await at('.practice-message.solved').waitFor();
  assert.match(await at('.practice-saved').innerText(), /提示/);
  assert.equal(await marks(), 0);
  await at('.review-nav button.primary').click();
  assert.match(await at('.review-ply').innerText(), /第 2 步/);
  await move(25, 22);
  await at('.practice-message.solved').waitFor();
  assert.equal(await marks(), 1);
  await at('.review-header button').click();
  await choose(0);
  await at('.review-nav button', 1).click();
  await at('.practice-message.revealed').waitFor();
  await at('.review-nav button').click();
  await move(19, 22);
  await at('.practice-message.solved').waitFor();
  assert.equal(await marks(), 1);
  await at('.review-header button').click();
  await choose(0);
  await move(19, 21);
  await at('.practice-message.solved').waitFor();
  assert.match(await at('.practice-message').innerText(), /同样好，引擎首选是/);
  assert.equal(await marks(), 2);
  await at('.review-nav button.primary').click();
  await at('.book-empty').waitFor();
  await at('.growth-filters button', 1).click();
  await at('.book-original').click();
  assert.equal(await at('.review-ply').innerText(), '2 / 4');
  await at('.review-header button').click();
  await at('.book-original').waitFor();
  assert.equal(
    await at('.growth-filters button', 1).getAttribute('aria-pressed'),
    'true',
  );
  console.log(
    '✓ Black drills, hints, answers, independent corrections and return to the original move',
  );

  await page.evaluate(seed, 6);
  await page.setViewportSize({ width: 320, height: 520 });
  await page.reload();
  await at('.growth-filters button').click();
  await at('.book-pages button', 1).click();
  await at('.mistake-book').evaluate((e) => {
    e.scrollTop = 240;
  });
  await choose(2);
  const firstGame = new URL(page.url()).searchParams.get('game');
  for (let n = 0; n < 2; n++) {
    await at('.review-nav button.primary').click();
    await at('.review-nav button.primary:enabled').waitFor();
  }
  await page.waitForURL((url) => url.searchParams.get('game') !== firstGame);
  await at('.review-header button').click();
  assert.equal(await at('.book-pages output').innerText(), '2 / 2');
  assert.equal(await at('.mistake-book').evaluate((e) => e.scrollTop), 240);
  console.log(
    '✓ Next drill across games, pagination and scroll position on a small phone',
  );

  await choose(1);
  const peer = await context.newPage();
  await peer.goto(book);
  await peer.locator('.book-drill').first().waitFor();
  const settings = await context.newPage();
  await settings.goto(target.origin + '/?me=settings');
  await settings.locator('.club-settings').waitFor();
  const refreshed = settings.waitForEvent('load');
  const reloaded = page.waitForEvent('load');
  await peer.evaluate(async () => {
    const { clearTraining } = await import('/lib/training.ts');
    const { gameArchive } = await import('/lib/archive-storage.ts');
    await gameArchive().clear();
    clearTraining(localStorage);
  });
  await Promise.all([refreshed, reloaded]);
  await settings.locator('.profile-back').click();
  await settings.locator('.profile-stats').waitFor();
  await settings
    .locator('.recent-games p:not(.sr-only)')
    .filter({
      hasText: '还没有已结束的对局',
    })
    .waitFor();
  assert.equal(await settings.locator('.recent-games li').count(), 0);
  await at('[role=alert]').waitFor();
  assert.equal(await page.locator('.review-screen').count(), 0);
  assert.equal(await marks(), 0);
  assert.deepEqual(errors, []);
  console.log(
    '✓ Clearing progress in a second tab drops the stale board and corrections',
  );
} finally {
  await browser.close();
}

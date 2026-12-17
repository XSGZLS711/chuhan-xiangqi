// node tests/late-responses.test.mjs http://127.0.0.1:5173
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const url = new URL(process.argv[2] ?? 'http://127.0.0.1:5173');
assert(['localhost', '127.0.0.1'].includes(url.hostname));
const browser = await chromium.launch();
const hit = (page, selector) => page.locator(selector).click();

async function lateCreation(forward) {
  const p = await browser.newPage({ locale: 'zh-CN' });
  try {
    await p.goto(url.href);
    await hit(p, '.lobby-growth');
    await p.locator('.practice-mates').waitFor();
    if (forward) await p.goBack();
    else await hit(p, '.club-start');
    await hit(p, '.lobby-leisure');
    let release;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    await p.route('**/api/game', async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      const response = await route.fetch();
      await gate;
      await route.fulfill({ response });
    });
    const started = p.waitForRequest(
      (r) => r.url().endsWith('/api/game') && r.method() === 'POST',
    );
    await p.locator('.leisure-options button').first().click();
    await started;
    if (forward) await p.goForward();
    else await p.goBack();
    await p.locator('.practice-mates').waitFor();
    const practice = p.url();
    const finished = p.waitForEvent(
      'requestfinished',
      (r) => r.url().endsWith('/api/game') && r.method() === 'POST',
    );
    release();
    await finished;
    await p.evaluate(
      () =>
        new Promise((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => done(null))),
        ),
    );
    assert.equal(p.url(), practice);
    await p.locator('.practice-mates').waitFor();
    console.log('✓ Late room creation after ' + (forward ? 'Forward' : 'Back'));
  } finally {
    await p.close();
  }
}

async function fileOrder() {
  const p = await browser.newPage({ locale: 'zh-CN' });
  try {
    await p.goto(url.origin + '/ai/?edit');
    await p.locator('.editor-modes button').last().click();
    await p.evaluate(() => {
      window.reads = [];
      window.FileReader = class {
        readAsText(file) {
          window.reads.push(() => {
            this.result = file.name;
            this.onload();
          });
        }
      };
    });
    const files = p.locator('.editor-source input[type="file"]');
    for (const name of ['first.txt', 'second.txt'])
      await files.setInputFiles({
        name,
        mimeType: 'text/plain',
        buffer: Buffer.from(name),
      });
    for (let i = 0; i < 2; i++)
      await p.evaluate((index) => window.reads[index](), i);
    assert.equal(await p.locator('#editor-source').inputValue(), 'second.txt');
    console.log('✓ Last selected file wins');
  } finally {
    await p.close();
  }
}

try {
  await lateCreation(false);
  await lateCreation(true);
  await fileOrder();
} finally {
  await browser.close();
}

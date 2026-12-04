import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { devices, expect, webkit } from '@playwright/test';

const frontend = fileURLToPath(new URL('../violet-library/frontend/', import.meta.url));
const site = 'http://127.0.0.1:4175/Capstone/libraries/';
const preview = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4175', '--strictPort'], {
  cwd: frontend, stdio: ['ignore', 'ignore', 'inherit'],
});
let browser;
try {
  let previewReady = false;
  for (let attempt = 0; attempt < 25 && preview.exitCode === null; attempt += 1) {
    const response = await fetch(site).catch(() => null);
    if (response?.ok) {
      await response.body?.cancel();
      previewReady = true;
      break;
    }
    await delay(200);
  }
  assert.ok(previewReady, 'Violet Library preview did not start.');
  browser = await webkit.launch();
  const mobile = await browser.newPage(devices['iPhone 13']);
  const modelRequests = [];
  mobile.on('request', request => {
    if (request.url().includes('/resolve/') && /e5-small|e5-base|gte-multilingual-base/.test(request.url())) {
      modelRequests.push(request.url());
    }
  });
  await mobile.goto(`${site}?q=Veg+food&model=gte-base&mode=semantic`);
  await expect(mobile.locator('#query')).toHaveValue('Veg food');
  await expect(mobile.locator('#model')).toHaveValue('e5-small');
  await expect(mobile.locator('#model option[value="gte-base"]')).toBeDisabled();
  const filters = mobile.getByRole('group', { name: 'Filter books' });
  await expect(filters.getByLabel('Published since')).toBeVisible();
  await expect(filters.getByLabel('Book language')).toBeVisible();
  assert.deepEqual(await mobile.locator('#language option').evaluateAll(options => options.map(option => option.value)),
    ['', 'en', 'zh', 'hi']);
  await filters.getByLabel('Direct full text only').check();
  await mobile.getByRole('button', { name: 'Find books' }).click();
  const first = mobile.locator('#results-list .book-card').first();
  try {
    await expect(first.getByRole('heading')).toContainText(/Vegetarian Cookery/i, { timeout: 150_000 });
  } catch (error) {
    const status = await mobile.locator('#status').textContent().catch(() => 'Browser closed');
    throw new Error(`Mobile semantic search status: ${status}`, { cause: error });
  }
  const reader = first.getByRole('link', { name: /read online/i });
  await expect(reader).toHaveAttribute('href', /\/reading\/(cassells|practical)-vegetarian-cookery\//);
  await expect(mobile.locator('#results-model')).toHaveText(/E5 small · Semantic search/);
  await expect(mobile.locator('#results-subtitle')).toContainText('Direct full text');
  assert.ok(modelRequests.every(url => url.includes('multilingual-e5-small')), 'A larger model loaded on mobile.');
  const title = await first.getByRole('heading').textContent();
  await first.getByRole('button', { name: 'Save to reading list' }).click();
  await expect(first.getByRole('button', { name: 'Saved' })).toHaveAttribute('aria-pressed', 'true');
  await first.getByRole('button', { name: /copy citation/i }).click();
  await expect(first.locator('.citation-feedback')).toHaveText(/Citation copied|Citation selected for copying/);
  const shelf = mobile.getByRole('region', { name: 'Reading list' });
  await expect(shelf.getByRole('link', { name: title })).toBeVisible();
  const [ris] = await Promise.all([
    mobile.waitForEvent('download'),
    shelf.getByRole('button', { name: 'Export citations (RIS)' }).click(),
  ]);
  assert.match(await readFile(await ris.path(), 'utf8'), /TI  - .*Vegetarian Cookery/i);
  console.log('Mobile WebKit filtered results, saved a book, copied its citation, and exported a RIS file.');
  await reader.click();
  await expect(mobile).toHaveURL(/\/reading\/(cassells|practical)-vegetarian-cookery\//);
  await expect(mobile.locator('body')).toContainText(/END OF (?:THE|THIS) PROJECT GUTENBERG EBOOK/i);
  console.log(`Mobile WebKit returned and opened ${title} for “Veg food”.`);
  await mobile.goto(site);
  await expect(mobile.locator('[data-library-count="zh"]')).toHaveText(/^[1-9]\d{0,2}(?:,\d{3})* books$/u);
  const chineseShelf = mobile.getByRole('button', { name: /中文 Chinese/ });
  await chineseShelf.click();
  await expect(mobile.locator('#language')).toHaveValue('zh');
  await expect(chineseShelf).toHaveAttribute('aria-pressed', 'true');
  await mobile.getByRole('button', { name: '古代城市生活' }).click();
  const cityBook = mobile.locator('.book-card').filter({ has: mobile.getByRole('heading', { name: '東京夢華錄' }) });
  await expect(cityBook).toBeVisible({ timeout: 150_000 });
  await expect(mobile.locator('#results-subtitle')).toContainText('Chinese');
  assert.ok(await mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'The app overflows the phone viewport.');
  await cityBook.getByRole('link', { name: /Read online/i }).click();
  await expect(mobile).toHaveURL(/\/reading\/chinese\/24137\.html$/);
  await expect(mobile.getByRole('heading', { name: '東京夢華錄' })).toBeVisible();
  await expect(mobile.locator('pre')).toContainText('Project Gutenberg');
  console.log('Mobile WebKit found 東京夢華錄 by topic and opened its Chinese reading edition.');

  await mobile.goto(site);
  await mobile.getByRole('button', { name: 'ग्रामीण जीवन के उपन्यास' }).click();
  await expect(mobile.locator('#results-subtitle')).toContainText('Hindi', { timeout: 150_000 });
  await expect(mobile.locator('#results-model')).toContainText('E5 small · Semantic search');
  await expect(mobile.locator('#results-list')).toContainText(/गोदान|प्रेमाश्रम/);
  console.log('Mobile WebKit found Hindi fiction for a natural-language Hindi search.');

  await mobile.locator('#query').fill('मुगल बादशाह हुमायूँ और उसके परिवार को शाही परिवार की एक महिला की नज़र से समझने के लिए हिंदी में कौन-सी किताब पढ़ूँ?');
  await mobile.getByRole('button', { name: 'Find books' }).click();
  const memoir = mobile.locator('.book-card').filter({
    has: mobile.getByRole('heading', { name: 'गुलबदन बेगम का हुमायूँनामा' }),
  });
  await expect(memoir).toBeVisible({ timeout: 150_000 });
  await expect(memoir.getByRole('link', { name: 'Read PDF' })).toHaveAttribute('href',
    /^https:\/\/archive\.org\/download\/in\.ernet\.dli\.2015\.292160\//);
  console.log('Mobile WebKit found the new Hindi memoir and showed its PDF reading link.');

  if (process.env.VIOLET_TEST_GOOGLE_API === '1') {
    const live = await browser.newPage(devices['iPhone 13']);
    let providerUnavailable = false;
    let modelAttempts = 0;
    await live.route('**/v1/google-books?**', route => route.fulfill({
      status: providerUnavailable ? 503 : 200,
      contentType: 'application/json',
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: providerUnavailable ? { code: 'PROVIDER_UNAVAILABLE' } : {
        items: [{ id: 'book-alpha', volumeInfo: { title: 'A free Google eBook', language: 'en',
          description: 'An illustrated guide to plant-based cooking.' },
        accessInfo: { webReaderLink: 'https://books.google.com/books?id=book-alpha' } }],
        searchToken: 'mobile-test-token',
      },
    }));
    await live.route('**/assets/model-worker-*.js', route => {
      modelAttempts += 1;
      return route.abort();
    });
    await live.goto(`${site}?q=vegetarian+cooking&lang=en&model=google-books`);
    await live.getByRole('button', { name: 'Find books' }).click();
    await expect(live.getByRole('heading', { name: 'A free Google eBook' })).toBeVisible();
    await expect(live.getByRole('button', { name: "Google's order" })).toHaveAttribute('aria-pressed', 'true');
    assert.equal(modelAttempts, 0, 'Live Google results waited for a semantic model.');
    await live.getByRole('button', { name: 'Our ranking' }).click();
    await expect(live.locator('#status')).toContainText('Semantic ranking could not finish');
    await expect(live.getByRole('heading', { name: 'A free Google eBook' })).toBeVisible();
    providerUnavailable = true;
    await live.getByRole('button', { name: 'Find books' }).click();
    await expect(live.getByRole('button', { name: 'Search the library catalog' })).toBeVisible();
    console.log('Mobile WebKit showed Google results without a model, kept them after a ranking failure, and offered catalog search after a provider failure.');
  }
} finally {
  try {
    await browser?.close();
  } finally {
    preview.kill();
  }
}

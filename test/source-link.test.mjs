// Built-player contract: source_url renders a link even without a usable source_date.
//
// Run: PLAYWRIGHT_LIB=... node test/source-link.test.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import os from 'node:os';

const here = dirname(fileURLToPath(import.meta.url));
const player = join(here, '../audiobook/player');
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_LIB || join(os.homedir(), 'git/gstack/node_modules/playwright'),
);
const fixture = join(here, 'fixture/out');
if (!existsSync(join(fixture, 'audio/chapter_0001.m4a'))) execFileSync(join(here, 'fixture/gen.sh'));

const chapters = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n, id) => ({
  n,
  id,
  title: `Chapter ${n}`,
  filename: 'chapter_0001.m4a',
  start: id * 30,
  end: (id + 1) * 30,
  duration: 30,
}));
const books = [{ slug: 'sources', title: 'Sources', duration: chapters.length * 30, chapters }];
const chunks = [{ index: 0, text: 'Sample transcript text.', start: 0, end: 30 }];
const transcripts = {
  books: [{
    slug: 'sources',
    chapters: [
      // 1: undated youtube.com
      { n: 1, index: 1, chunks, source_url: 'https://www.youtube.com/watch?v=2_4ecWDohnk' },
      // 2: undated youtu.be with malformed date + estimated flag
      { n: 2, index: 2, chunks, source_url: 'https://youtu.be/2_4ecWDohnk', source_date: 'unknown', source_date_estimated: true },
      // 3: undated non-YouTube URL
      { n: 3, index: 3, chunks, source_url: 'https://example.com/episodes/3' },
      // 4: exact dated YouTube URL
      { n: 4, index: 4, chunks, source_url: 'https://www.youtube.com/watch?v=F-mPAkW9QoE', source_date: '2026-11-30' },
      // 5: estimated dated YouTube URL
      { n: 5, index: 5, chunks, source_url: 'https://www.youtube.com/watch?v=RwYz8XhZiu0', source_date: '2026-11-23', source_date_estimated: true },
      // 6: date with no source_url -> hidden
      { n: 6, index: 6, chunks, source_date: '2026-11-20' },
      // 7: undated javascript: URL -> hidden
      { n: 7, index: 7, chunks, source_url: 'javascript:alert(1)' },
      // 8: dated data: URL -> hidden
      { n: 8, index: 8, chunks, source_url: 'data:text/html,hi', source_date: '2026-11-20' },
      // 9: undated ftp: URL -> hidden
      { n: 9, index: 9, chunks, source_url: 'ftp://example.com/file' },
    ],
  }],
};

const html = `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>${readFileSync(join(player, 'player.css'))}</style><div id="mount"></div><script>${readFileSync(join(player, 'player.js'))}</script><script>RepoStoryPlayer.init({container:document.getElementById('mount'),books:${JSON.stringify(books)},transcriptUrl:'data:application/json;base64,${Buffer.from(JSON.stringify(transcripts)).toString('base64')}',audioBaseUrl:'/audio/'});</script>`;

const server = createServer((req, res) => {
  if (req.url.startsWith('/audio/')) {
    res.writeHead(200, { 'content-type': 'audio/mp4' });
    res.end(readFileSync(join(fixture, req.url.split('?')[0])));
    return;
  }
  res.writeHead(200, { 'content-type': 'text/html' });
  res.end(html);
});

await new Promise((r) => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch();
let pass = 0;
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/#/sources/1`);
  await page.waitForSelector('.transcript-chunk');

  const source = page.locator('#source-link');

  // Ch 1: undated youtube.com -> "YouTube"
  assert.equal(await source.isVisible(), true);
  assert.equal(await source.textContent(), 'YouTube');
  assert.equal(await source.getAttribute('href'), 'https://www.youtube.com/watch?v=2_4ecWDohnk');
  pass++;

  // Enter reading mode so #mini-next-btn advances chapters.
  await page.click('#reading-btn');

  // Ch 2: undated youtu.be with malformed date + estimated -> "YouTube"
  await page.click('#mini-next-btn');
  await page.waitForFunction(() => document.querySelector('#source-link')?.getAttribute('href') === 'https://youtu.be/2_4ecWDohnk');
  assert.equal(await source.isVisible(), true);
  assert.equal(await source.textContent(), 'YouTube');
  pass++;

  // Ch 3: undated non-YouTube -> "Original source"
  await page.click('#mini-next-btn');
  await page.waitForFunction(() => document.querySelector('#source-link')?.getAttribute('href') === 'https://example.com/episodes/3');
  assert.equal(await source.isVisible(), true);
  assert.equal(await source.textContent(), 'Original source');
  pass++;

  // Ch 4: exact date -> "2026/11/30"
  await page.click('#mini-next-btn');
  await page.waitForFunction(() => document.querySelector('#source-link')?.textContent === '2026/11/30');
  assert.equal(await source.isVisible(), true);
  assert.equal(await source.getAttribute('href'), 'https://www.youtube.com/watch?v=F-mPAkW9QoE');
  pass++;

  // Ch 5: estimated date -> "~2026/11/23"
  await page.click('#mini-next-btn');
  await page.waitForFunction(() => document.querySelector('#source-link')?.textContent === '~2026/11/23');
  assert.equal(await source.isVisible(), true);
  assert.equal(await source.getAttribute('href'), 'https://www.youtube.com/watch?v=RwYz8XhZiu0');
  pass++;

  // Ch 6: date with no url -> hidden
  await page.click('#mini-next-btn');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#source-link')).display === 'none');
  assert.equal(await source.getAttribute('href'), null);
  assert.equal(await source.textContent(), '');
  pass++;

  // Ch 7, 8, 9: non-http(s) schemes (javascript:, dated data:, ftp:) -> all hidden
  for (const expectedCh of ['Chapter 7', 'Chapter 8', 'Chapter 9']) {
    await page.click('#mini-next-btn');
    await page.waitForFunction((t) => document.querySelector('#reading-chapter')?.textContent === t, expectedCh);
    assert.equal(await source.isVisible(), false, `${expectedCh} must hide non-http(s) source link`);
    assert.equal(await source.getAttribute('href'), null, `${expectedCh} must not set href`);
    assert.equal(await source.textContent(), '', `${expectedCh} must clear label`);
    pass++;
  }

  assert.deepEqual(errors, []);
  pass++;
  await page.close();
  console.log(`${pass} passed, 0 failed`);
} finally {
  await browser.close();
  await new Promise((r) => server.close(r));
}

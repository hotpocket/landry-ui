// offline-download-signature.test.mjs — a shelf download signs with ITS book.
//
// Run: node test/offline-download-signature.test.mjs
// Uses the Playwright pinned in ~/git/gstack (override: PLAYWRIGHT_LIB).
//
// The defect this guards: downloadForOffline signed every chapter request with
// the OPEN book's media_query. From the shelf no book is open, so the requests
// went out unsigned. That worked only while a space-wide CloudFront cookie
// covered them; books.landry.bot stopped minting one for shared books
// (2026-12), and a shared book downloaded from the shelf then failed.
//
// Contract under test:
//   A. downloading a book from the shelf, with no book open, sends that book's
//      own signature on every audio request
//   B. and the download completes
//   C. a book whose signature has expired (a long-open shelf keeps only the
//      OPEN book's fresh) is re-signed through the host once, then completes

import { createRequire } from 'module';
import { readFileSync, existsSync } from 'fs';
import { createServer } from 'http';
import { dirname, join, normalize } from 'path';
import { fileURLToPath } from 'url';
import { execFileSync } from 'child_process';
import os from 'os';

const here = dirname(fileURLToPath(import.meta.url));
const pwLib = process.env.PLAYWRIGHT_LIB || join(os.homedir(), 'git/gstack/node_modules/playwright');
const { chromium } = createRequire(import.meta.url)(pwLib);

const outDir = join(here, 'fixture/out');
if (!existsSync(join(outDir, 'index.html'))) execFileSync(join(here, 'fixture/gen.sh'), { stdio: 'inherit' });
const player = join(here, '../audiobook/player');

let pass = 0, fail = 0;
const check = (c, m) => { if (c) { pass++; console.log(`  ok: ${m}`); } else { fail++; console.log(`FAIL: ${m}`); } };

const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css',
               m4a: 'audio/mp4', json: 'application/json', webmanifest: 'application/json' };
const SIG = 'Policy=book0&Signature=s0&Key-Pair-Id=K';
const STALE = 'Policy=book0&Signature=old&Key-Pair-Id=K';
let bookSig = SIG;

const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://x').pathname;
  const base = path.startsWith('/audiobook/vanilla/')
    ? join(player, path.slice('/audiobook/vanilla/'.length))
    : join(outDir, path === '/' ? 'index.html' : path.slice(1));
  const file = normalize(base);
  if (!existsSync(file)) { res.writeHead(404); res.end(); return; }
  let body = readFileSync(file);
  if (file.endsWith('index.html')) {
    // The first book carries its own signature, as a books.landry.bot library
    // entry does.
    // A host hook that re-mints the signature, as books.landry.bot's shell
    // does through /api/books/<id>/media.
    body = Buffer.from(body.toString()
      .replace('"slug": "test-book", "title"',
               `"slug": "test-book", "media_query": "${bookSig}", "title"`)
      .replace('RepoStoryPlayer.init({', 'window.__opts = ({')
      .replace(/\n\}\);\n<\/script>/, `\n});\nwindow.__opts.onMediaRefresh = function () {
        window.__refreshes = (window.__refreshes || 0) + 1;
        window.__opts.books[0].media_query = ${JSON.stringify(SIG)};
      };\nRepoStoryPlayer.init(window.__opts);\n</script>`));
  }
  const ext = file.split('.').pop();
  res.writeHead(200, { 'content-type': MIME[ext] || 'application/octet-stream',
                       'accept-ranges': 'bytes', 'content-length': body.length });
  res.end(body);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 900, height: 600 } });
page.on('pageerror', (e) => check(false, `page error: ${e.message}`));

// The edge: audio needs this book's signature (there is no cookie to fall back on).
const audioQueries = [];
await page.route('**/audio/*.m4a*', (route) => {
  const q = new URL(route.request().url()).search;
  audioQueries.push(q);
  if (!q.includes('Signature=s0')) return route.fulfill({ status: 403, body: '' });
  return route.continue();
});

await page.goto(origin);
await page.waitForSelector('#book-list .book-item .dl-btn');
await page.click('#book-list .book-item .dl-btn');
await page.waitForFunction(() => {
  const btn = document.querySelector('#book-list .book-item .dl-btn');
  return btn && !btn.classList.contains('downloading')
    && (btn.classList.contains('downloaded') || btn.classList.contains('error'));
}, null, { timeout: 30000 }).catch(() => {});

check(audioQueries.length > 0 && audioQueries.every((q) => q.includes('Signature=s0')),
      `A: every audio request carried the book's own signature (${JSON.stringify(audioQueries)})`);
const cls = await page.evaluate(() => document.querySelector('#book-list .book-item .dl-btn').className);
check(/downloaded/.test(cls), `B: the download completed (${cls})`);

// --- C: an expired signature is re-minted once, then the download completes --
bookSig = STALE;
audioQueries.length = 0;
const page2 = await browser.newPage({ viewport: { width: 900, height: 600 } });
page2.on('pageerror', (e) => check(false, `page error: ${e.message}`));
await page2.route('**/audio/*.m4a*', (route) => {
  const q = new URL(route.request().url()).search;
  audioQueries.push(q);
  if (!q.includes('Signature=s0')) return route.fulfill({ status: 403, body: '' });
  return route.continue();
});
await page2.goto(origin);
await page2.waitForSelector('#book-list .book-item .dl-btn');
await page2.click('#book-list .book-item .dl-btn');
await page2.waitForFunction(() => {
  const btn = document.querySelector('#book-list .book-item .dl-btn');
  return btn && !btn.classList.contains('downloading')
    && (btn.classList.contains('downloaded') || btn.classList.contains('error'));
}, null, { timeout: 30000 }).catch(() => {});
const cls2 = await page2.evaluate(() => document.querySelector('#book-list .book-item .dl-btn').className);
const refreshes = await page2.evaluate(() => window.__refreshes || 0);
check(/downloaded/.test(cls2) && refreshes === 1,
      `C: an expired signature is re-minted once and the download completes (${cls2}, ${refreshes} refresh)`);

await browser.close();
server.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

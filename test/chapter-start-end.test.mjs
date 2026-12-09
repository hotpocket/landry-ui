// chapter-start-end.test.mjs — First/Prev/Play/Next/Last transport buttons & default-to-last-chapter.
//
// Run: node test/chapter-start-end.test.mjs
// A FEATURE suite: loads the Preact build from audiobook/player directly.
//
// Contract under test:
//   A. Fresh open with no saved position lands on the last chapter (selected,
//      audio loaded at 0s, paused, chapter list scrolled so last chapter is visible).
//   B. A saved position still wins (mid-book position, chapter-1 at 0s,
//      continueAt(), and explicit URL chapter #/slug/n).
//   C. Transport order is -30s, << (first), < (prev), ▶ (play), > (next), >> (last),
//      +30s, 1x with no "Start"/"End" labels; first-chapter button (#btn-start)
//      moves to chapter 1 at 0s through the normal chapter-change path.
//   D. Last-chapter button (#btn-end, >>) sits between > and +30s and moves to
//      the last chapter at 0s through the normal chapter-change path.
//   E. On a one-chapter book both first and last buttons are harmless.
//   F. Keyboard focus & Space/Enter activation work without toggling play/pause.
//   G. Raised button styling (surface, border, shadow, positive separation) and
//      single-row fit with zero clipping/overlap at phone (360px, 390px) and
//      desktop (1280px) widths.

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
if (!existsSync(join(outDir, 'audio/chapter_0001.m4a'))) {
  execFileSync(join(here, 'fixture/gen.sh'), { stdio: 'inherit' });
}
const player = join(here, '../audiobook/player');

let pass = 0, fail = 0;
const ok = (m) => { pass++; console.log(`  ok: ${m}`); };
const bad = (m) => { fail++; console.log(`FAIL: ${m}`); };
const check = (c, m) => (c ? ok(m) : bad(m));

// 20-chapter book (long enough to overflow the chapter pane on desktop & phone)
// plus a 1-chapter book. Every chapter reuses the fixture's 30s m4a with a
// distinct query marker so audio.src unambiguously identifies which chapter loaded.
const MANY_CHAPTERS = Array.from({ length: 20 }, (_, i) => ({
  id: i,
  n: i + 1,
  title: `Chapter ${i + 1}: Part ${i + 1}`,
  filename: `chapter_0001.m4a?ch=${i + 1}`,
  start: i * 30,
  end: (i + 1) * 30,
  duration: 30,
  size: 1,
}));

const BOOKS = [
  {
    slug: 'long-book',
    book_id: 'long-book',
    title: 'Long Book',
    artist: 'Fixture',
    duration: MANY_CHAPTERS.length * 30,
    chapters: MANY_CHAPTERS,
  },
  {
    slug: 'solo-book',
    book_id: 'solo-book',
    title: 'Solo Book',
    artist: 'Fixture',
    duration: 30,
    chapters: [
      { id: 0, n: 1, title: 'Chapter 1: Only', filename: 'chapter_0001.m4a?ch=only',
        start: 0, end: 30, duration: 30, size: 1 },
    ],
  },
];

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Start/End Test</title>
<link rel="stylesheet" href="/player/player.css">
</head>
<body>
<div id="app"></div>
<script src="/player/player.js"></script>
<script>
RepoStoryPlayer.init({
  container: document.getElementById('app'),
  books: ${JSON.stringify(BOOKS)},
  audioBaseUrl: '/audio/',
  autoOpenLast: false,
  title: 'Test Library',
});
</script>
</body>
</html>`;

const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', m4a: 'audio/mp4' };
const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const path = url.pathname;
  if (path === '/' || path === '/index.html') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(html);
    return;
  }
  const base = path.startsWith('/player/')
    ? join(player, path.slice('/player/'.length))
    : path.startsWith('/audio/')
      ? join(outDir, 'audio', path.slice('/audio/'.length))
      : null;
  if (!base) { res.writeHead(404); res.end(); return; }
  const file = normalize(base);
  if (!existsSync(file)) { res.writeHead(404); res.end(); return; }
  const buf = readFileSync(file);
  const ext = file.split('.').pop();
  const range = req.headers.range && req.headers.range.match(/bytes=(\d+)-(\d*)/);
  if (range) {
    const start = parseInt(range[1], 10);
    const end = range[2] ? parseInt(range[2], 10) : buf.length - 1;
    res.writeHead(206, {
      'content-type': MIME[ext] || 'application/octet-stream',
      'content-range': `bytes ${start}-${end}/${buf.length}`,
      'accept-ranges': 'bytes',
      'content-length': end - start + 1,
    });
    res.end(buf.subarray(start, end + 1));
    return;
  }
  res.writeHead(200, {
    'content-type': MIME[ext] || 'application/octet-stream',
    'accept-ranges': 'bytes',
    'content-length': buf.length,
  });
  res.end(buf);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });

const waitTicks = (page) => page.evaluate(() => new Promise((r) =>
  requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 60)))));

const playerState = (page) => page.evaluate(() => {
  const active = document.querySelector('#chapter-list li.active');
  const list = document.querySelector('#chapter-list');
  const a = document.querySelector('audio');
  const ar = active?.getBoundingClientRect();
  const lr = list?.getBoundingClientRect();
  return {
    activeId: active?.id ?? null,
    activeCh: active?.getAttribute('data-ch') ?? null,
    title: document.querySelector('#chapter-title')?.textContent ?? '',
    src: a?.src ?? '',
    time: a?.currentTime ?? 0,
    paused: a?.paused ?? true,
    playingGlyph: document.querySelector('#play-btn')?.textContent?.trim() !== '▶',
    activeInView: Boolean(ar && lr && ar.top >= lr.top - 1 && ar.bottom <= lr.bottom + 1),
    scrollTop: list?.scrollTop ?? 0,
  };
});

async function freshContext(viewport = { width: 900, height: 600 }) {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => bad(`page error: ${e.message}`));
  return { ctx, page };
}

// --- A: Fresh open with no saved position lands on the last chapter ---------
{
  const { ctx, page } = await freshContext({ width: 900, height: 500 });
  await page.goto(`${origin}/`);
  await page.waitForSelector('#book-list .book-item');
  await page.click('#book-list .book-item:has-text("Long Book") .title');
  await page.waitForSelector('#player-view.active');
  await page.waitForFunction(() => document.querySelector('audio')?.readyState >= 1);
  await waitTicks(page);

  const s = await playerState(page);
  check(s.activeId === 'ch-19' && s.activeCh === '20',
    `A1: fresh open selects last chapter (got ${s.activeId} / ch ${s.activeCh})`);
  check(s.src.includes('ch=20'),
    `A2: fresh open loads last chapter audio (got ${s.src})`);
  check(s.activeInView && s.scrollTop > 0,
    `A3: chapter list scrolled so last chapter is visible (inView=${s.activeInView}, scrollTop=${s.scrollTop})`);
  check(s.paused && !s.playingGlyph,
    'A4: fresh open stays paused');

  // --- C: First-chapter button & transport order/labels ---------------------
  const startBtn = await page.$('#btn-start');
  check(Boolean(startBtn), 'C0: #btn-start exists in transport row');
  if (startBtn) {
    const nav = await page.evaluate(() => {
      const els = [...document.querySelectorAll('.controls button')];
      const btns = els.map((b) => ({
        id: b.id,
        text: b.textContent.trim(),
        title: b.getAttribute('title'),
        ariaLabel: b.getAttribute('aria-label'),
        left: b.getBoundingClientRect().left,
        right: b.getBoundingClientRect().right,
      }));
      return {
        ids: btns.map((b) => b.id),
        byId: Object.fromEntries(btns.map((b) => [b.id, b])),
        hasStartOrEndWord: btns.some((b) => /\b(start|end)\b/i.test(b.text)),
      };
    });
    const expectedOrder = [
      'btn-back30', 'btn-start', 'btn-prev', 'play-btn',
      'btn-next', 'btn-end', 'btn-fwd30', 'speed-btn',
    ];
    check(JSON.stringify(nav.ids) === JSON.stringify(expectedOrder),
      `C1: transport order is ${expectedOrder.join(',')} (got ${nav.ids.join(',')})`);
    check(
      nav.byId['btn-start']?.text === '<<'
      && nav.byId['btn-prev']?.text === '<'
      && nav.byId['play-btn']?.text === '▶'
      && nav.byId['btn-next']?.text === '>'
      && nav.byId['btn-end']?.text === '>>'
      && nav.byId['btn-back30']?.text === '-30s'
      && nav.byId['btn-fwd30']?.text === '+30s'
      && nav.byId['speed-btn']?.text === '1x'
      && !nav.hasStartOrEndWord,
      `C2: nav symbols are << < ▶ > >> with no Start/End labels (got ${expectedOrder.map((id) => `${id}="${nav.byId[id]?.text}"`).join(' ')})`,
    );
    check(
      nav.byId['btn-start']?.title === 'First chapter' && nav.byId['btn-start']?.ariaLabel === 'First chapter'
      && nav.byId['btn-prev']?.title === 'Previous chapter' && nav.byId['btn-prev']?.ariaLabel === 'Previous chapter'
      && nav.byId['btn-next']?.title === 'Next chapter' && nav.byId['btn-next']?.ariaLabel === 'Next chapter'
      && nav.byId['btn-end']?.title === 'Last chapter' && nav.byId['btn-end']?.ariaLabel === 'Last chapter',
      'C2b: chapter nav buttons have matching title and aria-label attributes',
    );
    check(
      nav.byId['btn-back30'].right < nav.byId['btn-start'].left
      && nav.byId['btn-start'].right < nav.byId['btn-prev'].left
      && nav.byId['btn-prev'].right < nav.byId['play-btn'].left,
      'C2c: left-side controls sit strictly left-to-right (-30s < << < < < ▶)',
    );

    await page.click('#btn-start');
    await page.waitForFunction(() => document.querySelector('audio')?.src?.includes('ch=1')
      && document.querySelector('audio')?.readyState >= 1, null, { timeout: 3000 }).catch(() => {});
    await waitTicks(page);

    const afterStart = await playerState(page);
    check(afterStart.activeId === 'ch-0' && afterStart.activeCh === '1',
      `C3: Start selects chapter 1 (got ${afterStart.activeId} / ch ${afterStart.activeCh})`);
    check(afterStart.src.includes('ch=1'),
      `C4: Start loads chapter 1 audio (got ${afterStart.src})`);
    check(afterStart.time < 0.5,
      `C5: Start lands at chapter 1 beginning (got ${afterStart.time}s)`);
    check(afterStart.activeInView,
      `C6: chapter list scrolled so chapter 1 is visible (scrollTop=${afterStart.scrollTop})`);
    check(afterStart.paused && !afterStart.playingGlyph,
      'C7: clicking Start while paused does not start playback');

    // Reloading after clicking Start must resume at chapter 1 (progress saved,
    // not thrown back to last chapter!).
    await page.goto(`${origin}/#/long-book`);
    await page.waitForSelector('#player-view.active');
    await waitTicks(page);
    const afterReload = await playerState(page);
    check(afterReload.activeId === 'ch-0' && afterReload.src.includes('ch=1'),
      `C8: saved position at chapter 1 (0s) wins over last-chapter default on reload (got ${afterReload.activeId})`);
  }

  // --- D: Last-chapter button moves to last chapter -------------------------
  const endBtn = await page.$('#btn-end');
  check(Boolean(endBtn), 'D0: #btn-end exists in transport row');
  if (endBtn) {
    const order = await page.evaluate(() => {
      const btns = [...document.querySelectorAll('.controls button')].map((b) => b.id);
      const nr = document.querySelector('#btn-next').getBoundingClientRect();
      const er = document.querySelector('#btn-end').getBoundingClientRect();
      const fr = document.querySelector('#btn-fwd30').getBoundingClientRect();
      return {
        btns,
        text: document.querySelector('#btn-end').textContent.trim(),
        betweenNextAndFwd30: nr.right < er.left && er.right < fr.left,
      };
    });
    check(order.text === '>>', `D1: Last-chapter button label is ">>" (got "${order.text}")`);
    check(
      order.btns.indexOf('btn-end') === order.btns.indexOf('btn-next') + 1
      && order.btns.indexOf('btn-fwd30') === order.btns.indexOf('btn-end') + 1
      && order.betweenNextAndFwd30,
      `D2: >> sits immediately between > and +30s (order=${order.btns.join(',')})`,
    );

    // Start playing on chapter 1, then click End: must keep playing on chapter 20!
    await page.click('#play-btn');
    await page.waitForFunction(() => !document.querySelector('audio').paused, null, { timeout: 3000 });
    await page.click('#btn-end');
    await page.waitForFunction(() => document.querySelector('audio')?.src?.includes('ch=20')
      && document.querySelector('audio')?.readyState >= 1, null, { timeout: 3000 }).catch(() => {});
    await waitTicks(page);

    const afterEnd = await playerState(page);
    check(afterEnd.activeId === 'ch-19' && afterEnd.activeCh === '20',
      `D3: End selects last chapter (got ${afterEnd.activeId} / ch ${afterEnd.activeCh})`);
    check(afterEnd.src.includes('ch=20'),
      `D4: End loads last chapter audio (got ${afterEnd.src})`);
    check(afterEnd.time < 2,
      `D5: End lands at last chapter beginning (got ${afterEnd.time}s)`);
    check(afterEnd.activeInView,
      `D6: chapter list scrolled so last chapter is visible (scrollTop=${afterEnd.scrollTop})`);
    check(afterEnd.playingGlyph,
      'D7: clicking End while playing keeps playback running');

    // Pause, then click Start: stays paused; click End while paused: stays paused.
    await page.click('#play-btn');
    await waitTicks(page);
    await page.click('#btn-start');
    await waitTicks(page);
    await page.click('#btn-end');
    await waitTicks(page);
    const pausedEnd = await playerState(page);
    check(pausedEnd.activeId === 'ch-19' && pausedEnd.paused && !pausedEnd.playingGlyph,
      'D8: clicking End while paused does not start playback');
  }
  await ctx.close();
}

// --- B: Saved position still wins -------------------------------------------
{
  const { ctx, page } = await freshContext();
  await page.goto(`${origin}/`);
  // Seed saved progress in chapter 3 (bookTime = 60 + 12 = 72s)
  await page.evaluate(() => {
    localStorage.setItem('rs-progress-long-book', JSON.stringify({
      bookId: 'long-book',
      savedAt: new Date().toISOString(),
      bookTime: 72,
      progress: 72 / 600,
      chapterIdx: 2,
      chapterN: 3,
      timeInChapter: 12,
      summary: false,
    }));
  });
  await page.reload();
  await page.waitForSelector('#book-list .book-item');
  await page.click('#book-list .book-item:has-text("Long Book") .title');
  await page.waitForSelector('#player-view.active');
  await page.waitForFunction(() => document.querySelector('audio')?.readyState >= 1);
  await waitTicks(page);

  const s = await playerState(page);
  check(s.activeId === 'ch-2' && s.src.includes('ch=3') && Math.abs(s.time - 12) < 1.5,
    `B1: saved mid-book position resumes at ch 3 @ 12s (got ${s.activeId}, ${s.time.toFixed(1)}s)`);
  await ctx.close();
}

// B2: continueAt() wins over last-chapter default on an otherwise fresh book
{
  const { ctx, page } = await freshContext();
  await page.goto(`${origin}/`);
  await page.waitForSelector('#book-list .book-item');
  await page.evaluate(() => {
    RepoStoryPlayer.continueAt({ bookId: 'long-book', chapterN: 4, seconds: 8 });
    location.hash = '#/long-book';
  });
  await page.waitForSelector('#player-view.active');
  await page.waitForFunction(() => document.querySelector('audio')?.readyState >= 1);
  await waitTicks(page);

  const s = await playerState(page);
  check(s.activeId === 'ch-3' && s.src.includes('ch=4') && Math.abs(s.time - 8) < 1.5,
    `B2: continueAt() resumes at ch 4 @ 8s (got ${s.activeId}, ${s.time.toFixed(1)}s)`);
  await ctx.close();
}

// B3: explicit URL chapter #/long-book/2 wins over last-chapter default
{
  const { ctx, page } = await freshContext();
  await page.goto(`${origin}/#/long-book/2`);
  await page.waitForSelector('#player-view.active');
  await page.waitForFunction(() => document.querySelector('audio')?.readyState >= 1);
  await waitTicks(page);

  const s = await playerState(page);
  check(s.activeId === 'ch-1' && s.src.includes('ch=2'),
    `B3: explicit chapter hash #/long-book/2 wins (got ${s.activeId})`);
  await ctx.close();
}

// --- E: One-chapter book — both buttons harmless ----------------------------
{
  const { ctx, page } = await freshContext();
  await page.goto(`${origin}/#/solo-book`);
  await page.waitForSelector('#player-view.active');
  await page.waitForFunction(() => document.querySelector('audio')?.readyState >= 1);
  await waitTicks(page);

  if (await page.$('#btn-start') && await page.$('#btn-end')) {
    await page.evaluate(() => { document.querySelector('audio').currentTime = 10; });
    await page.click('#btn-start');
    await waitTicks(page);
    const s1 = await playerState(page);
    check(s1.activeId === 'ch-0' && s1.time < 1 && s1.paused,
      `E1: one-chapter Start resets to beginning harmlessly (ch=${s1.activeId}, t=${s1.time.toFixed(1)})`);

    await page.evaluate(() => { document.querySelector('audio').currentTime = 10; });
    await page.click('#btn-end');
    await waitTicks(page);
    const s2 = await playerState(page);
    check(s2.activeId === 'ch-0' && s2.time < 1 && s2.paused,
      `E2: one-chapter End resets to beginning harmlessly (ch=${s2.activeId}, t=${s2.time.toFixed(1)})`);
  } else {
    bad('E: #btn-start or #btn-end missing');
  }
  await ctx.close();
}

// --- F: Keyboard focus & Space/Enter activation -----------------------------
{
  const { ctx, page } = await freshContext();
  await page.goto(`${origin}/#/long-book`);
  await page.waitForSelector('#player-view.active');
  await page.waitForFunction(() => document.querySelector('audio')?.readyState >= 1);
  await waitTicks(page);

  if (await page.$('#btn-start') && await page.$('#btn-end')) {
    await page.$eval('#btn-start', (b) => b.focus());
    await page.keyboard.press('Space');
    await waitTicks(page);
    const s1 = await playerState(page);
    check(s1.activeId === 'ch-0' && s1.paused && !s1.playingGlyph,
      `F1: Space on focused #btn-start goes to ch 1 without toggling play (ch=${s1.activeId}, playing=${s1.playingGlyph})`);

    await page.$eval('#btn-end', (b) => b.focus());
    await page.keyboard.press('Enter');
    await waitTicks(page);
    const s2 = await playerState(page);
    check(s2.activeId === 'ch-19' && s2.paused && !s2.playingGlyph,
      `F2: Enter on focused #btn-end goes to last ch without toggling play (ch=${s2.activeId}, playing=${s2.playingGlyph})`);
  } else {
    bad('F: #btn-start or #btn-end missing');
  }
  await ctx.close();
}

// --- G: Raised button styling & single-row geometry at phone & desktop ------
for (const vp of [{ width: 360, height: 740 }, { width: 390, height: 844 }, { width: 1280, height: 800 }]) {
  const { ctx, page } = await freshContext(vp);
  await page.goto(`${origin}/#/long-book`);
  await page.waitForSelector('#player-view.active');
  // Park pointer away from buttons so :hover never poisons computed-style reads.
  await page.mouse.move(0, 0);
  await waitTicks(page);

  const geo = await page.evaluate(() => {
    const row = document.querySelector('.controls');
    const btns = [...row.querySelectorAll('button')];
    const rr = row.getBoundingClientRect();
    const rects = btns.map((b) => {
      const r = b.getBoundingClientRect();
      const cs = getComputedStyle(b);
      const hasBg = cs.backgroundImage !== 'none'
        || (cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent');
      const borderWidth = parseFloat(cs.borderTopWidth) || 0;
      const hasBorder = cs.borderTopStyle !== 'none'
        && borderWidth >= 1
        && cs.borderTopColor !== 'rgba(0, 0, 0, 0)'
        && cs.borderTopColor !== 'transparent';
      const hasShadow = cs.boxShadow !== 'none';
      return {
        id: b.id,
        left: r.left,
        right: r.right,
        top: r.top,
        bottom: r.bottom,
        midY: (r.top + r.bottom) / 2,
        w: r.width,
        h: r.height,
        hasBg,
        hasBorder,
        hasShadow,
      };
    });
    let overlap = false;
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i], b = rects[j];
        if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) {
          overlap = true;
        }
      }
    }
    const minGap = rects.slice(1).reduce(
      (min, r, idx) => Math.min(min, r.left - rects[idx].right),
      Infinity,
    );
    const midYs = rects.map((r) => r.midY);
    const singleRow = rects.length > 0 && (Math.max(...midYs) - Math.min(...midYs)) <= 4;
    const vw = document.documentElement.clientWidth;
    const overflow = rects.filter((r) => r.left < -0.5 || r.right > vw + 0.5 || r.right > rr.right + 1.5);
    const unstyled = rects.filter((r) => !r.hasBg || !r.hasBorder || !r.hasShadow).map((r) => r.id);
    return {
      count: rects.length,
      overlap,
      singleRow,
      minGap,
      overflowCount: overflow.length,
      scrollOverflow: document.documentElement.scrollWidth > vw,
      unstyled,
      rects,
    };
  });
  check(geo.count === 8, `G(${vp.width}px): all 8 transport buttons present (got ${geo.count})`);
  check(geo.singleRow && geo.minGap > 0.5,
    `G(${vp.width}px): all 8 buttons sit on one row with positive gap (singleRow=${geo.singleRow}, minGap=${geo.minGap.toFixed(1)}px)`);
  check(!geo.overlap && geo.overflowCount === 0 && !geo.scrollOverflow,
    `G(${vp.width}px): no button overlap or horizontal overflow (overlap=${geo.overlap}, overflow=${geo.overflowCount}, scrollOverflow=${geo.scrollOverflow})`);
  check(geo.unstyled.length === 0,
    `G(${vp.width}px): every transport button has raised surface, border, and shadow (missing: ${geo.unstyled.join(',') || 'none'})`);
  await ctx.close();
}

await browser.close();
server.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

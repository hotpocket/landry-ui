// follow.test.mjs — browser tests for transcript follow behaviour.
//
// Run: node test/follow.test.mjs
// Uses the Playwright pinned in ~/git/gstack (override: PLAYWRIGHT_LIB).
// Fixture: test/fixture/gen.sh (run automatically if out/ is missing).
//
// Contract under test:
//   A. follow is on by default — playback position change scrolls the active
//      chunk into view
//   B. a manual scroll gesture turns follow off — position changes stop
//      auto-scrolling
//   C. explicit navigation (clicking a chunk) re-arms follow
//   D. #follow-btn reflects state and toggling it back on snaps to the
//      active chunk
import { createRequire } from 'module';
import { execFileSync } from 'child_process';
import { existsSync, readFileSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import os from 'os';

const here = dirname(fileURLToPath(import.meta.url));
const pwLib = process.env.PLAYWRIGHT_LIB || join(os.homedir(), 'git/gstack/node_modules/playwright');
const { chromium } = createRequire(import.meta.url)(pwLib);

const vanillaFixture = join(here, 'fixture/out/index.html');
if (!existsSync(vanillaFixture)) execFileSync(join(here, 'fixture/gen.sh'), { stdio: 'inherit' });
// The shared fixture loads audiobook/vanilla, which no longer ships to
// books.landry.bot. Follow is judged on the build the site serves
// (PLAYER=vanilla to check the rollback copy instead).
const fixture = join(here, 'fixture/out/index-player.html');
const which = process.env.PLAYER === 'vanilla' ? 'vanilla' : 'player';
writeFileSync(fixture, readFileSync(vanillaFixture, 'utf8')
  .replaceAll('audiobook/vanilla/', `audiobook/${which}/`));

let pass = 0, fail = 0;
const ok = (m) => { pass++; console.log(`  ok: ${m}`); };
const bad = (m) => { fail++; console.log(`FAIL: ${m}`); };
const check = (cond, m) => (cond ? ok(m) : bad(m));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 900, height: 600 } });
page.on('pageerror', (e) => bad(`page error: ${e.message}`));

await page.goto('file://' + fixture + '#/test-book/1');
await page.waitForSelector('.transcript-chunk', { timeout: 5000 });

const setTime = (t) => page.evaluate((t) => { document.querySelector('audio').currentTime = t; }, t);

// Active chunk fully inside the transcript pane's visible box?
// (scroll-behavior: smooth animates over ~300ms, so poll rather than sample.)
const visibleExpr = `(() => {
  const el = document.querySelector('.transcript-chunk.active');
  const box = document.querySelector('#transcript-chunks');
  if (!el) return false;
  const er = el.getBoundingClientRect(), br = box.getBoundingClientRect();
  return er.top >= br.top - 1 && er.bottom <= br.bottom + 1;
})()`;
const activeVisible = () =>
  page.waitForFunction(visibleExpr, { timeout: 2000 }).then(() => true, () => false);
const activeStaysHidden = async () => {
  await new Promise((r) => setTimeout(r, 700));  // outlast any smooth scroll
  return !(await page.evaluate(visibleExpr));
};
const waitTicks = () => page.evaluate(() => new Promise((r) =>
  requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 50)))));

// A: default follow — jump late in chapter 1, active chunk must come into view
await page.waitForFunction(() => {
  const a = document.querySelector('audio');
  return a && a.readyState >= 1;
}, { timeout: 5000 });
await setTime(24.5);  // chunk 35 of 40 — far below the fold
await waitTicks();
check(await activeVisible(), 'A: follow-by-default scrolls active chunk into view');

// B: manual wheel gesture disables follow
await page.hover('#transcript-chunks');
await page.mouse.wheel(0, -5000);  // scroll all the way back up
await waitTicks();
await setTime(10.5);  // chunk 15 — mid-list, below the fold from the top
check(await activeStaysHidden(), 'B: manual scroll disables following');

// C: clicking a chunk (explicit navigation) re-arms follow
await page.click('#tc-1-30');
await waitTicks();
await setTime(2.5);  // chunk 3 — near top; follow must scroll there
await waitTicks();
check(await activeVisible(), 'C: chunk click re-arms follow (jump then auto-scroll works)');

// D: follow button exists, reflects state, and re-enables on click
const btn = await page.$('#follow-btn');
if (!btn) {
  bad('D: #follow-btn missing');
} else {
  await page.hover('#transcript-chunks');
  await page.mouse.wheel(0, -600);
  await waitTicks();
  const offState = await page.evaluate(() => !document.querySelector('#follow-btn').classList.contains('on'));
  check(offState, 'D1: manual scroll turns button off');
  await page.click('#follow-btn');
  await waitTicks();
  const onState = await page.evaluate(() => document.querySelector('#follow-btn').classList.contains('on'));
  check(onState && (await activeVisible()), 'D2: button click re-enables + snaps to active chunk');
}

// E: reading mode — transcript-only view, toggle on/off
const rbtn = await page.$('#reading-btn');
if (!rbtn) {
  bad('E: #reading-btn missing');
} else {
  const trWidthBefore = await page.evaluate(() => document.querySelector('.transcript-panel').getBoundingClientRect().width);
  await page.click('#reading-btn');
  await waitTicks();
  const state = await page.evaluate(() => ({
    mode: document.querySelector('#player-view').classList.contains('reading-mode'),
    chapterW: document.querySelector('.chapter-panel').getBoundingClientRect().width,
    nowPlayingW: document.querySelector('.now-playing').getBoundingClientRect().width,
    trW: document.querySelector('.transcript-panel').getBoundingClientRect().width,
  }));
  check(state.mode && state.chapterW === 0 && state.nowPlayingW === 0, 'E1: reading mode hides chapters + header chrome');
  check(state.trW > trWidthBefore * 1.5, 'E2: transcript goes full-width');
  const controls = await page.evaluate(() => ({
    barH: document.querySelector('.player-controls').getBoundingClientRect().height,
    miniVisible: document.querySelector('#mini-play-btn')?.getBoundingClientRect().width > 0,
  }));
  check(controls.barH === 0, 'E4: reading mode removes the bottom control bar');
  check(controls.miniVisible === true, 'E5: mini play/pause appears in the transcript header');
  await page.click('#reading-btn');
  await waitTicks();
  const restored = await page.evaluate(() =>
    !document.querySelector('#player-view').classList.contains('reading-mode') &&
    document.querySelector('.chapter-panel').getBoundingClientRect().width > 0 &&
    document.querySelector('.player-controls').getBoundingClientRect().height > 0 &&
    !(document.querySelector('#mini-play-btn')?.getBoundingClientRect().width > 0));
  check(restored, 'E3: toggling back restores the normal layout');
}

// F: track-bar drag-to-seek across chapters — press at ~25% (chapter 1),
// drag to ~75% (chapter 2) drifting off the bar vertically, release.
// Needs pointer capture; a bare click handler loses the gesture.
{
  const bb = await page.evaluate(() => {
    const r = document.querySelector('#track-bar').getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  });
  const yMid = bb.y + bb.h / 2;
  await page.mouse.move(bb.x + bb.w * 0.25, yMid);
  await page.mouse.down();
  // Mid-drag inside chapter 1 (45% = book 27s): audio must follow LIVE like
  // the chapter scrubber, and the width transition must be off while dragging.
  await page.mouse.move(bb.x + bb.w * 0.45, yMid + 40, { steps: 4 });
  const mid = await page.evaluate(() => ({
    t: document.querySelector('audio').currentTime,
    dragging: document.querySelector('#track-bar').classList.contains('dragging'),
    transition: getComputedStyle(document.querySelector('#progress')).transitionProperty,
  }));
  check(Math.abs(mid.t - 27) < 2, `F0: audio follows live within the loaded chapter (got ${mid.t.toFixed(1)}s)`);
  check(mid.dragging && mid.transition === 'none', 'F0b: width transition disabled while dragging');
  await page.mouse.move(bb.x + bb.w * 0.75, yMid + 40, { steps: 8 });  // drift below the bar
  const midWidth = await page.evaluate(() =>
    parseFloat(document.querySelector('#progress').style.width) || 0);
  await page.mouse.up();
  const landed = await page.waitForFunction(() => {
    const a = document.querySelector('audio');
    return /chapter_0002\.m4a$/.test(a.src) && a.readyState >= 1 && Math.abs(a.currentTime - 15) < 3;
  }, { timeout: 4000 }).then(() => true, () => false);
  check(midWidth > 60 && midWidth < 90, 'F1: progress bar tracks the drag live');
  check(landed, 'F2: releasing the drag seeks across chapters (75% → ch2 @ ~15s)');
}

// G: track-bar thumb — hidden at rest, appears on hover, rides the progress edge
{
  const thumbScale = () => page.evaluate(() => {
    const s = getComputedStyle(document.querySelector('#progress'), '::after');
    if (!s || s.content === 'none') return null;
    const m = s.transform.match(/matrix\(([-\d.]+)/);
    return m ? parseFloat(m[1]) : 1;
  });
  await page.mouse.move(10, 10);  // away from the bar
  await new Promise((r) => setTimeout(r, 250));
  const atRest = await thumbScale();
  const bb2 = await page.evaluate(() => {
    const r = document.querySelector('#track-bar').getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
  await page.mouse.move(bb2.x, bb2.y);
  await new Promise((r) => setTimeout(r, 250));
  const onHover = await thumbScale();
  check(atRest !== null && atRest < 0.1, `G1: thumb hidden at rest (scale ${atRest})`);
  check(onHover !== null && onHover > 0.9, `G2: thumb shown on hover (scale ${onHover})`);
}

// H: narrow layouts (zoom / small screens) must not clip the header buttons
{
  await page.setViewportSize({ width: 420, height: 700 });
  await waitTicks();
  const fits = await page.evaluate(() => {
    const pr = document.querySelector('.transcript-panel').getBoundingClientRect();
    return ['#follow-btn', '#reading-btn'].every((sel) => {
      const r = document.querySelector(sel).getBoundingClientRect();
      return r.width > 0 && r.right <= pr.right + 1 && r.left >= pr.left - 1;
    });
  });
  check(fits, 'H: follow/read buttons stay inside the panel at narrow width');
  await page.setViewportSize({ width: 900, height: 600 });
}

// I: scrollbar hidden at rest, visible while scrolling, hidden again after idle
{
  const sbColor = () => page.evaluate(() =>
    getComputedStyle(document.querySelector('#transcript-chunks')).scrollbarColor);
  const alphasOf = (c) => (c.match(/rgba?\([^)]+\)/g) || []).map((s) => {
    const p = s.match(/[\d.]+/g).map(Number);
    return s.startsWith('rgba') ? p[3] : 1;
  });
  const hidden = (c) => /transparent/.test(c) || alphasOf(c).every((a) => a <= 0.05);
  await new Promise((r) => setTimeout(r, 900));  // let any earlier scroll go idle
  const atRest = await sbColor();
  await page.hover('#transcript-chunks');
  await page.mouse.wheel(0, 200);
  await new Promise((r) => setTimeout(r, 100));
  const whileScrolling = await sbColor();
  await new Promise((r) => setTimeout(r, 1200));
  const afterIdle = await sbColor();
  check(hidden(atRest), `I1: scrollbar hidden at rest (${atRest})`);
  check(!hidden(whileScrolling), `I2: scrollbar visible while scrolling (${whileScrolling})`);
  check(hidden(afterIdle), `I3: scrollbar hides again after idle (${afterIdle})`);

  // I4: it fades rather than snapping — mid-fade (idle 800ms + 500ms fade)
  // the thumb alpha is strictly between hidden and shown.
  await page.mouse.wheel(0, -100);  // up: pane sits at the bottom after I2
  await new Promise((r) => setTimeout(r, 1000));
  const midFade = await sbColor();
  check(alphasOf(midFade).some((a) => a > 0.05 && a < 0.95),
    `I4: scrollbar fades out gradually (mid-fade ${midFade})`);
}

// J: programmatic follow-scrolls must NOT wake the scrollbar
{
  const sbColor = () => page.evaluate(() =>
    getComputedStyle(document.querySelector('#transcript-chunks')).scrollbarColor);
  const shown = (c) => ((c.match(/rgba?\([^)]+\)/g) || []).some((s) => {
    const p = s.match(/[\d.]+/g).map(Number);
    return (s.startsWith('rgba') ? p[3] : 1) > 0.05;
  }));
  await page.click('#ch-0');  // back to chapter 1 (40 chunks — overflows) + re-arms follow
  await page.waitForFunction(() => {
    const a = document.querySelector('audio');
    return /chapter_0001\.m4a$/.test(a.src) && a.readyState >= 1;
  }, { timeout: 4000 });
  await page.evaluate(() => { const a = document.querySelector('audio'); a.pause(); a.currentTime = 24.5; });
  await new Promise((r) => setTimeout(r, 1500));  // let that follow-scroll settle + fade
  const from = await page.evaluate(() => document.querySelector('#transcript-chunks').scrollTop);
  await page.evaluate(() => { document.querySelector('audio').currentTime = 1.0; });  // far jump → smooth auto-scroll
  await new Promise((r) => setTimeout(r, 250));  // mid smooth-scroll
  const during = await sbColor();
  const moved = await page.evaluate(() => document.querySelector('#transcript-chunks').scrollTop);
  // moved < from: the sample really is mid-scroll (it has started back up).
  check(moved < from && moved > 0 && !shown(during),
    `J: auto-scroll does not wake the scrollbar (scrollTop ${from} -> ${moved}, ${during})`);
}

// K: A−/A+ text-size stepper — 3 steps, clamped at the ends, persisted
{
  const chunkPx = () => page.evaluate(() =>
    parseFloat(getComputedStyle(document.querySelector('.transcript-chunk .chunk-text')).fontSize));
  const btns = await page.evaluate(() =>
    ({ dec: !!document.querySelector('#ts-dec'), inc: !!document.querySelector('#ts-inc') }));
  if (!btns.dec || !btns.inc) {
    bad('K: #ts-dec/#ts-inc missing');
  } else {
    // Computed 1.25^n scale, n = -2..+3, default 0
    const normal = await chunkPx();
    await page.click('#ts-inc', { timeout: 1500 }).catch(() => {});
    const larger = await chunkPx();
    check(Math.abs(larger / normal - 1.25) < 0.02, `K1: A+ = one 1.25x step (${normal} → ${larger}px)`);
    await page.click('#ts-inc', { timeout: 1500 }).catch(() => {});
    await page.click('#ts-inc', { timeout: 1500 }).catch(() => {});
    const largest = await chunkPx();
    const maxState = await page.evaluate(() => {
      document.querySelector('#ts-inc').click();
      return document.querySelector('#ts-inc').disabled;
    });
    const clamped = await chunkPx();
    check(Math.abs(largest / normal - 1.953) < 0.03 && maxState && clamped === largest,
      `K2: max = 1.25^3, disabled + clamped (${largest}px)`);
    for (let i = 0; i < 6; i++) await page.click('#ts-dec', { timeout: 1500 }).catch(() => {});
    const smallest = await chunkPx();
    const minState = await page.evaluate(() => document.querySelector('#ts-dec').disabled);
    check(Math.abs(smallest / normal - 0.64) < 0.02 && minState,
      `K3: min = 1.25^-2, disabled at min (${smallest}px)`);
    const stored = await page.evaluate(() => localStorage.getItem('rs-textsize-n'));
    check(stored === '-2', `K4: persisted as exponent (rs-textsize-n=${stored})`);
    await page.click('#ts-inc', { timeout: 1500 }).catch(() => {}); await page.click('#ts-inc', { timeout: 1500 }).catch(() => {});  // back to n=0
  }
}

// L: wide layouts — 90vw canvas + user-steppable text column width
{
  await page.setViewportSize({ width: 1800, height: 800 });
  await waitTicks();
  const viewW = await page.evaluate(() => document.querySelector('#player-view').getBoundingClientRect().width);
  check(viewW > 1500, `L1: player uses ~90vw on wide screens (${Math.round(viewW)}px of 1800)`);
  const chunkW = await page.evaluate(() => document.querySelector('.transcript-chunk').getBoundingClientRect().width);
  const paneW = await page.evaluate(() => document.querySelector('#transcript-chunks').getBoundingClientRect().width);
  check(chunkW > paneW - 40, `L2: transcript text fills its pane (${Math.round(chunkW)} of ${Math.round(paneW)}px)`);

  // L3: reading mode goes full-bleed — ~100vw minus a thin fixed gutter
  await page.click('#reading-btn');
  await waitTicks();
  const readW = await page.evaluate(() => document.querySelector('.transcript-chunk').getBoundingClientRect().width);
  check(readW > 1800 - 60, `L3: reading mode uses the full screen width (${Math.round(readW)}px of 1800)`);
  await page.click('#reading-btn');
  await waitTicks();
  await page.setViewportSize({ width: 900, height: 600 });
}

// M: text-size choice survives a reload
{
  await page.evaluate(() => { localStorage.setItem('rs-textsize-n', '3'); });
  await page.reload();
  await page.waitForSelector('.transcript-chunk', { timeout: 5000 });
  const scale = await page.evaluate(() => parseFloat(
    getComputedStyle(document.querySelector('#transcript-chunks')).getPropertyValue('--ts-scale')));
  check(Math.abs(scale - 1.953) < 0.01, `M: text size persists through reload (--ts-scale=${scale})`);
}

// N: following puts the line being read at the TOP of the pane, not a third
// of the way down, so a long passage is not clipped at the bottom and every
// line lands in the same place (a fixed-fraction offset reads as a wobble).
{
  await page.setViewportSize({ width: 900, height: 600 });
  if (!(await page.evaluate(() => document.querySelector('#follow-btn').classList.contains('on'))))
    await page.click('#follow-btn');
  const offsets = [];
  for (const t of [10.5, 14.5, 18.5]) {   // chunks 15, 19, 23 — all mid-list
    await setTime(t);
    await waitTicks();
    await new Promise((r) => setTimeout(r, 700));  // outlast the smooth scroll
    offsets.push(await page.evaluate(() => {
      const el = document.querySelector('.transcript-chunk.active');
      const box = document.querySelector('#transcript-chunks');
      return el.getBoundingClientRect().top - box.getBoundingClientRect().top;
    }));
  }
  check(offsets.every((o) => o >= 0 && o <= 16),
    `N1: active chunk sits at the top of the pane (offsets ${offsets.map(Math.round)})`);
  check(await page.evaluate(visibleExpr), 'N2: active chunk is not clipped');
}

// O: a passage taller than the pane is read through, not parked. Its top
// sits at the pane's top when it starts, and the words being spoken stay on
// screen (Brandon's phone screenshot, 2026-10-09: a long wbt paragraph ran off
// the bottom). Since 2026-10-10 the words being spoken are the marked sentence
// (follow-highlight covers real multi-sentence passages); this passage is one
// short sentence padded tall, so the sentence must stay put at the top rather
// than the pane sliding off it by an estimate.
{
  const tall = await page.addStyleTag({ content: '.transcript-chunk { min-height: 2000px; }' });
  await page.evaluate(() => document.querySelector('audio').pause());
  if (!(await page.evaluate(() => document.querySelector('#follow-btn').classList.contains('on'))))
    await page.click('#follow-btn');
  const probe = () => page.evaluate(() => {
    const el = document.querySelector('.transcript-chunk.active');
    const box = document.querySelector('#transcript-chunks');
    const er = el.getBoundingClientRect(), br = box.getBoundingClientRect();
    const sp = el.querySelector('.speaking')?.getBoundingClientRect();
    return { id: el.id, off: er.top - br.top, h: er.height, pane: box.clientHeight,
      spTop: sp ? sp.top - br.top : null, spBottom: sp ? sp.bottom - br.top : null };
  });
  const settled = () => page.evaluate(() => new Promise((done) => {   // smooth scroll has stopped
    const box = document.querySelector('#transcript-chunks');
    let last = -1, still = 0;
    const id = setInterval(() => {
      still = box.scrollTop === last ? still + 1 : 0; last = box.scrollTop;
      if (still >= 3) { clearInterval(id); done(); }
    }, 100);
  }));
  const at = async (t) => { await setTime(t); await waitTicks(); await settled(); return probe(); };
  const early = await at(14.001);             // chunk 20 spans 14.0-14.7
  const late = await at(14.63);               // 90% of the way through it
  check(early.off >= 0 && early.off <= 16, `O1: a tall passage starts at the pane top (offset ${Math.round(early.off)})`);
  check(early.id === late.id && late.spTop !== null,
    `O2: late in the passage its sentence is still marked (${late.spTop === null ? 'no mark' : 'marked'})`);
  check(late.spTop !== null && late.spTop >= 0 && late.spBottom <= late.pane,
    `O3: the words being spoken are on screen (${late.spTop === null ? 'no mark' : Math.round(late.spTop) + '-' + Math.round(late.spBottom)} of ${late.pane}px)`);
  await tall.evaluate((n) => n.remove());
}

await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

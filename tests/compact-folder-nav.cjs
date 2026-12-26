// Compact folder-tab chevron regression (0.18.10): the ‹ › buttons in
// the compact top bar intermittently ignored presses. They were 26px
// overlays that vanished (display:none) the moment scrolling reached an
// end — including between pointerdown and pointerup, which eats the
// click — and smooth scrollBy calls replaced each other on rapid taps.
// Run: node tests/compact-folder-nav.cjs [shotDir]
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const shotDir = process.argv[2] || '/tmp/dm-shots';
fs.mkdirSync(shotDir, { recursive: true });

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({
    viewport: { width: 760, height: 560 }, hasTouch: true });
  const errors = [];
  page.on('pageerror', e => { console.log('PAGEERROR', e.message); errors.push(e); });
  await page.addInitScript(() => {
    localStorage.setItem('touchdeck-language', 'ko');
    let tick = 0;
    window.__TAURI__ = { core: {
      convertFileSrc: p => p,
      invoke: async k => {
        tick++;
        if (k === 'usage') return { cpu: 23, ram: 42, used: 13.4, total: 32, ramfree: 18.6 };
        if (k === 'gpu_usage') return { gpu: 61, compute: 40, gputemp: 67, fan: 1200, gpuclock: 2800, vram: 10.1, vramtotal: 16, vrampercent: 63, gpuName: 'Mock GPU' };
        if (k === 'extended') return { cputemp: 54, cpupower: 65 };
        if (k === 'music') return { title: '새벽 드라이브', playing: true };
        if (k === 'background') return null;
        if (k === 'audio_list') return { devices: [], sessions: [] };
        if (k === 'audio_master') return { level: 68, muted: false };
        if (k === 'window_state')
          return { fullscreen: false, width: innerWidth, height: innerHeight, x: 0, y: 0 };
        if (k === 'hotkeys_set') return [];
        if (k === 'login_start') return false;
        return null;
      } }, event: { listen: async () => () => {} } };
  });
  await page.goto(require('url').pathToFileURL(process.cwd() + '/ui/index.html').href);
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.DeckLayouts.setMode('compact'));
  await page.waitForTimeout(900);

  const state = () => page.evaluate(() => {
    const wrap = document.querySelector('.lx-compact-folder-wrap');
    const folders = wrap.querySelector('.lx-compact-folders');
    const info = sel => {
      const b = wrap.querySelector(sel);
      const r = b.getBoundingClientRect();
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return {
        w: r.width, h: r.height, x: r.x, y: r.y,
        display: getComputedStyle(b).display,
        disabled: b.disabled, hitSelf: hit === b || b.contains(hit),
        hit: hit ? hit.className : null,
      };
    };
    const tab = folders.querySelector('.lx-folder');
    return {
      scrollLeft: folders.scrollLeft,
      max: folders.scrollWidth - folders.clientWidth,
      clientWidth: folders.clientWidth,
      tabWidth: tab ? tab.getBoundingClientRect().width : 0,
      tabs: folders.children.length,
      wrapClass: wrap.className,
      prev: info('.lx-compact-folder-nav.prev'),
      next: info('.lx-compact-folder-nav.next'),
    };
  });
  const settle = async () => {
    // wait until scrollLeft stops moving (smooth animation done)
    let last = -1;
    for (let i = 0; i < 40; i++) {
      const s = await state();
      if (Math.abs(s.scrollLeft - last) < 0.5) return s;
      last = s.scrollLeft;
      await page.waitForTimeout(60);
    }
    return state();
  };

  for (const width of [480, 640, 760, 1000, 1280]) {
    await page.setViewportSize({ width, height: 560 });
    await page.waitForTimeout(450);
    await page.evaluate(() => {
      document.querySelector('.lx-compact-folders').scrollLeft = 0;
    });
    await page.waitForTimeout(250);
    let s = await state();
    console.log('width', width, JSON.stringify(s));
    if (s.max <= 4) { console.log('  (no overflow at this width)'); continue; }

    // Both chevrons stay put (never display:none mid-press), are a
    // comfortable touch target, and receive their own hit.
    for (const [name, b] of [['prev', s.prev], ['next', s.next]]) {
      assert.notEqual(b.display, 'none', `${width} ${name} visible`);
      assert.ok(b.w >= 36 && b.h >= 40,
        `${width} ${name} touch target ${b.w}x${b.h}`);
      assert.ok(b.hitSelf, `${width} ${name} hit-test ${JSON.stringify(b)}`);
    }
    assert.equal(s.prev.disabled, true, `${width} prev disabled at start`);
    assert.equal(s.next.disabled, false, `${width} next enabled at start`);

    // One tap moves at least one tab.
    const box = await page.locator('.lx-compact-folder-nav.next').boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    s = await settle();
    assert.ok(s.scrollLeft >= Math.min(s.tabWidth, s.max) - 2,
      `${width} one tap >= one tab: ${s.scrollLeft} tab=${s.tabWidth}`);

    // Rapid repeated taps accumulate instead of cancelling each other.
    const before = s.scrollLeft;
    for (let i = 0; i < 3; i++) {
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForTimeout(70);
    }
    s = await settle();
    assert.ok(s.scrollLeft > before + 40 || s.scrollLeft >= s.max - 1,
      `${width} rapid taps accumulate: ${before} -> ${s.scrollLeft} max=${s.max}`);

    // A tap whose finger slides a little still registers (pointerdown).
    await page.evaluate(() => {
      document.querySelector('.lx-compact-folders').scrollLeft = 0;
    });
    await page.waitForTimeout(250);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 9, box.y + box.height / 2 + 6);
    await page.mouse.up();
    s = await settle();
    assert.ok(s.scrollLeft > 40, `${width} sliding tap registers: ${s.scrollLeft}`);

    // Hold to keep scrolling to the end; next then disables, prev enables.
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(1600);
    await page.mouse.up();
    s = await settle();
    assert.ok(s.scrollLeft >= s.max - 2,
      `${width} hold reaches end: ${s.scrollLeft}/${s.max}`);
    assert.equal(s.next.disabled, true, `${width} next disabled at end`);
    assert.equal(s.prev.disabled, false, `${width} prev enabled at end`);

    // Prev brings it back.
    const pbox = await page.locator('.lx-compact-folder-nav.prev').boundingBox();
    await page.mouse.click(pbox.x + pbox.width / 2, pbox.y + pbox.height / 2);
    s = await settle();
    assert.ok(s.scrollLeft < s.max - 40,
      `${width} prev scrolls back: ${s.scrollLeft}/${s.max}`);
    console.log('ok width', width, 'scrollLeft', Math.round(s.scrollLeft),
      'max', Math.round(s.max));
  }

  await page.setViewportSize({ width: 760, height: 560 });
  await page.waitForTimeout(400);
  await page.evaluate(() => {
    document.querySelector('.lx-compact-folders').scrollLeft = 0;
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(shotDir, 'compact-folder-nav.png') });
  assert.deepEqual(errors, [], 'page errors');
  await browser.close();
  console.log('COMPACT-FOLDER-NAV OK');
})().catch(e => { console.error(e); process.exit(1); });

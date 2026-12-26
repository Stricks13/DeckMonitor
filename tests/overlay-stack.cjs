// Overlay stacking regression (0.18.9): the mixer / outputs / monitor
// panel must paint ABOVE the layout root in every layout, and the
// compact 배경 (wallpaper) toggle must not hide it.
// Run: node tests/overlay-stack.cjs [shotDir]
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const shotDir = process.argv[2] || '/tmp/dm-shots';
fs.mkdirSync(shotDir, { recursive: true });

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 880, height: 700 } });
  const errors = [];
  page.on('pageerror', e => { console.log('PAGEERROR', e.message); errors.push(e); });
  await page.addInitScript(() => {
    localStorage.setItem('touchdeck-language', 'ko');
    localStorage.setItem('touchdeck-compact-bg', 'on');
    window.masterLevel = 68;
    window.audioSets = [];
    let tick = 0;
    window.__TAURI__ = { core: {
      convertFileSrc: p => p,
      invoke: async (k, a) => {
        tick++;
        if (k === 'usage') return { cpu: 23 + (tick % 5), ram: 42, used: 13.4, total: 32, ramfree: 18.6 };
        if (k === 'gpu_usage') return { gpu: 61, compute: 40, gputemp: 67, fan: 1200, gpuclock: 2800, vram: 10.1, vramtotal: 16, vrampercent: 63, gpuName: 'Mock GPU' };
        if (k === 'extended') return { cputemp: 54, cpupower: 65 };
        if (k === 'music') return { title: '새벽 드라이브 — Lofi Session', playing: true };
        if (k === 'background') return null;
        if (k === 'audio_list') return {
          devices: [
            { id: 'd1', name: '스피커(Realtek(R) Audio)', active: true },
            { id: 'd2', name: '헤드셋 (USB Audio)', active: false }],
          sessions: [
            { id: 's1', name: 'vivaldi', level: 82, muted: false },
            { id: 's2', name: 'Discord', level: 64, muted: false },
            { id: 's3', name: 'Chrome', level: 35, muted: true }] };
        if (k === 'audio_set') { window.audioSets.push(a); return null; }
        if (k === 'audio_master') {
          if (a && a.level != null) window.masterLevel = a.level;
          return { level: window.masterLevel, muted: false };
        }
        if (k === 'window_state') return { fullscreen: false, width: 880, height: 700, x: 0, y: 0 };
        if (k === 'hotkeys_set') return (a.hotkeys || []).map(hk =>
          ({ index: hk.index, vk: hk.vk, ok: true, error: null }));
        if (k === 'login_start') return false;
        return null;
      } }, event: { listen: async () => () => {} } };
  });
  await page.goto(require('url').pathToFileURL(process.cwd() + '/ui/index.html').href);
  await page.waitForTimeout(1500);

  // The panel is topmost at several points inside it, fully opaque
  // enough to read, and its controls receive the hit.
  const panelState = () => page.evaluate(() => {
    const el = document.getElementById('inlineDeck');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const hits = [[.5, .5], [.2, .3], [.8, .7], [.5, .12]].map(([fx, fy]) => {
      const hit = document.elementFromPoint(r.x + r.width * fx, r.y + r.height * fy);
      return !!(hit && el.contains(hit));
    });
    const bg = cs.backgroundColor;
    const alpha = Number((bg.match(/[\d.]+\)$/) || ['1)'])[0].slice(0, -1));
    return {
      layout: document.body.dataset.layout,
      z: cs.zIndex, alpha, hits,
      visible: cs.display !== 'none' && cs.visibility !== 'hidden' &&
        r.width > 100 && r.height > 100,
      text: el.innerText.slice(0, 40),
    };
  });
  const assertPanelOnTop = async label => {
    const s = await panelState();
    assert.ok(s && s.visible, label + ': panel visible ' + JSON.stringify(s));
    assert.ok(s.hits.every(Boolean),
      label + ': panel topmost at sample points ' + JSON.stringify(s));
    assert.ok(s.alpha >= 0.35,
      label + ': panel cover readable, alpha=' + s.alpha);
    console.log('ok', label, JSON.stringify(s));
    return s;
  };
  const closePanel = async () => {
    await page.locator('#inlineDeck .moduleBar button').first().click();
    await page.waitForTimeout(300);
    assert.equal(await page.locator('#inlineDeck').count(), 0, 'panel closed');
  };
  const openViaSwitcher = async (text) => {
    await page.click('.lx-layout-btn');
    await page.waitForSelector('.lx-switcher');
    await page.locator('.lx-switcher-foot .lx-wide-btn', { hasText: text }).click();
    await page.waitForSelector('#inlineDeck');
    await page.waitForTimeout(700);
  };

  // ── compact: the reported case ──
  await page.evaluate(() => window.DeckLayouts.setMode('compact'));
  await page.waitForTimeout(1200);
  assert.equal(await page.evaluate(() =>
    document.body.classList.contains('compact-bg')), true, 'wallpaper on');
  await page.click('.lx-compact-mixer-btn');
  await page.waitForSelector('#inlineDeck .mixRow');
  await page.waitForTimeout(500);
  await assertPanelOnTop('compact mixer, wallpaper on');
  await page.screenshot({ path: path.join(shotDir, 'compact-mixer-bg-on.png') });

  // 배경 off while the panel is open: only the wallpaper goes away.
  // (The toggle sits in the bottom strip, below the panel.)
  await page.click('.lx-compact-bg-btn');
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() =>
    document.body.classList.contains('compact-bg')), false, 'wallpaper off');
  assert.equal(await page.evaluate(() =>
    getComputedStyle(document.getElementById('scene')).display), 'none',
    'wallpaper scene hidden');
  await assertPanelOnTop('compact mixer, wallpaper off');
  await page.screenshot({ path: path.join(shotDir, 'compact-mixer-bg-off.png') });

  // panel controls actually work: drag the first session slider
  const slider = page.locator('#inlineDeck .mixRow input[type=range]').first();
  const box = await slider.boundingBox();
  await page.mouse.click(box.x + box.width * 0.3, box.y + box.height / 2);
  await page.waitForTimeout(400);
  assert.ok(await page.evaluate(() =>
    window.audioSets.some(a => a.id === 's1' && a.level < 82)),
    'mixer slider receives pointer input');

  // outputs tab inside the same panel
  await page.locator('#inlineDeck .mixTabs button', { hasText: '출력 장치' }).click();
  await page.waitForSelector('#inlineDeck .outputDevice');
  await page.waitForTimeout(400);
  await assertPanelOnTop('compact outputs, wallpaper off');
  await closePanel();

  // ── g / h / i: mixer + detailed monitor above the layout root ──
  for (const mode of ['g', 'h', 'i']) {
    await page.setViewportSize({ width: 1400, height: 900 });
    await page.evaluate(m => window.DeckLayouts.setMode(m), mode);
    await page.waitForTimeout(1200);
    await openViaSwitcher('앱별 볼륨');
    await page.waitForSelector('#inlineDeck .mixRow');
    await assertPanelOnTop(mode + ' mixer');
    await page.screenshot({ path: path.join(shotDir, mode + '-mixer.png') });
    await closePanel();
    await openViaSwitcher('상세 모니터링');
    await page.waitForTimeout(600);
    await assertPanelOnTop(mode + ' monitor');
    await closePanel();
  }

  assert.deepEqual(errors, [], 'page errors: ' + errors.map(e => e.message));
  await browser.close();
  console.log('OVERLAY-STACK OK');
})().catch(e => { console.error(e); process.exit(1); });

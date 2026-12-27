// Manual verification for switchable layouts + window mode (0.18.0).
// Run: node tests/layouts.cjs [shotDir]
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const shotDir = process.argv[2] || '/tmp/dm-shots';
fs.mkdirSync(shotDir, { recursive: true });

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 2560, height: 1600 }, hasTouch: true });
  const errors = [];
  page.on('pageerror', e => { console.log('PAGEERROR', e.message); errors.push(e); });
  await page.addInitScript(() => {
    localStorage.setItem('touchdeck-language','ko');
    localStorage.setItem('touchdeck-wizard-done','1');
    window.actions = [];
    window.winState = { fullscreen: true, width: 2560, height: 1600, x: 0, y: 0 };
    window.masterLevel = 68;
    let tick = 0;
    window.__TAURI__ = { core: {
      convertFileSrc: p => p,
      invoke: async (k, a) => {
        actions.push([k, a]);
        tick++;
        if (k === 'usage') return { cpu: 23 + (tick % 5), ram: 42, used: 13.4, total: 32, ramfree: 18.6 };
        if (k === 'gpu_usage') return { gpu: 61 + (tick % 7), compute: 40, gputemp: 67, fan: 1200, gpuclock: 2800, vram: 10.1, vramtotal: 16, vrampercent: 63, gpuName: 'Mock GPU' };
        if (k === 'extended') return { cputemp: 54, cpupower: 65 };
        if (k === 'music') return { title: '새벽 드라이브 — Lofi Session', playing: true };
        if (k === 'background') return null;
        if (k === 'audio_list') return {
          devices: [
            { id: 'd1', name: '헤드셋 (USB Audio)', active: true },
            { id: 'd2', name: '모니터 스피커', active: false }],
          sessions: [
            { id: 's1', name: '게임', level: 82, muted: false },
            { id: 's2', name: 'Discord', level: 64, muted: false },
            { id: 's3', name: 'Chrome', level: 35, muted: true }] };
        if (k === 'audio_master') {
          if (a && a.level != null) window.masterLevel = a.level;
          return { level: window.masterLevel, muted: false };
        }
        if (k === 'window_state') return { ...window.winState };
        if (k === 'window_toggle') {
          window.winState.fullscreen = !window.winState.fullscreen;
          if (!window.winState.fullscreen) { window.winState.width = 1280; window.winState.height = 800; }
          return { ...window.winState };
        }
        if (k === 'window_resize_to') {
          window.winState.width = a.width; window.winState.height = a.height;
          return null;
        }
        if (k === 'hotkeys_set') return (a.hotkeys || []).map(hk =>
          hk.vk === window.hotkeyFailVk
            ? { index: hk.index, vk: hk.vk, ok: false,
                error: '1409 (0x581) mock conflict' }
            : { index: hk.index, vk: hk.vk, ok: true, error: null });
        if (k === 'login_start') return false;
        if (k === 'tray_prefs_get') return { minimizeToTray: window.trayOn !== false };
        if (k === 'tray_prefs_set') { window.trayOn = a.minimizeToTray; return null; }
        if (k === 'obs_config_get') return { url: 'ws://127.0.0.1:4455', hasPassword: false };
        if (k === 'obs_config_set') { window.obsCfg = a; return null; }
        if (k === 'obs_password_get') return '';
        return null;
      } }, event: { listen: async (name, fn) => {
        window.eventHandlers = window.eventHandlers || {};
        window.eventHandlers[name] = fn;
        if (name === 'compact-hotkey') window.hotkeyHandler = fn;
        return () => {};
      } } };
  });
  await page.goto(process.env.DM_TEST_URL || require('url').pathToFileURL(process.cwd() + '/ui/index.html').href);
  await page.waitForTimeout(1600);

  const shot = async name => {
    await page.waitForTimeout(450);
    await page.screenshot({ path: path.join(shotDir, name + '.png') });
    console.log('shot', name);
  };
  const checkBounds = async label => {
    const bad = await page.evaluate(() => {
      const out = [];
      for (const el of document.querySelectorAll('.lx-root button, .lx-root .lx-panel, .lx-chrome-btn')) {
        if (el.closest('.lx-compact-folders')) continue; // horizontally scrollable tab strip
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        if (r.x < -1 || r.y < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1)
          out.push(el.className + ' ' + JSON.stringify([r.x, r.y, r.right, r.bottom]));
      }
      if (document.documentElement.scrollWidth > innerWidth + 1) out.push('h-scroll');
      if (document.documentElement.scrollHeight > innerHeight + 1) out.push('v-scroll');
      return out;
    });
    assert.deepEqual(bad, [], label + ' bounds: ' + bad.join('; '));
  };

  // classic + switcher
  assert.equal(await page.evaluate(() => document.body.dataset.layout), 'classic');
  await shot('classic-2560x1600');
  // classic: layout/window buttons stay visible at the top and the
  // dock sits at the very bottom, like every other layout
  assert.equal(await page.evaluate(() =>
    getComputedStyle(document.querySelector('.lx-chrome')).opacity), '1',
    'classic chrome visible at top');
  const classicChrome = await page.locator('.lx-chrome').boundingBox();
  assert.ok(classicChrome.y < 80, 'classic chrome at top y=' + classicChrome.y);
  const classicDock = await page.locator('#profiles').boundingBox();
  assert.ok(1600 - (classicDock.y + classicDock.height) < 40,
    'classic dock at very bottom gap=' +
    (1600 - classicDock.y - classicDock.height));
  assert.equal(await page.evaluate(() =>
    document.getElementById('auroraCss').disabled), true,
    'classic renders with original CSS only');
  await page.waitForTimeout(200);
  await page.click('.lx-layout-btn');
  await page.waitForSelector('.lx-switcher');
  assert.equal(await page.locator('.lx-switcher-item').count(), 5, 'five layouts');
  await shot('switcher-2560x1600');

  // G
  await page.click('.lx-switcher-item:nth-child(2)');
  await page.waitForTimeout(2600);
  assert.equal(await page.evaluate(() => document.body.dataset.layout), 'g');
  assert.equal(await page.evaluate(() => localStorage.getItem('touchdeck-layout-mode')), 'g');
  assert.match(await page.locator('.lx-g .lx-tag-val').first().innerText(), /%/);
  assert.match(await page.locator('.lx-g .lx-song').innerText(), /새벽/);
  await checkBounds('g wide');
  await shot('g-2560x1600');
  // folder switch in G (미디어)
  await page.locator('.lx-g-folders .lx-folder').nth(1).click();
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => window.currentProfile()), '미디어');
  await page.locator('.lx-g-folders .lx-folder').nth(0).click();
  await page.waitForTimeout(300);
  // app launch in G
  await page.locator('.lx-g-apps .lx-app').first().click();
  await page.waitForTimeout(200);
  assert.ok(await page.evaluate(() => actions.some(([k, a]) => k === 'act' && a.id === 'steam')), 'steam launch');
  // media next
  await page.locator('.lx-g-media [data-media="next"]').click();
  await page.waitForTimeout(200);
  assert.ok(await page.evaluate(() => actions.some(([k, a]) => k === 'act' && a.id === 'next')), 'next');
  // volume is a popup: closed by default so the horizon graph is clear,
  // graph has distinct CPU/GPU/RAM lines matching the tag dots
  assert.equal(await page.locator('.lx-rail').isVisible(), false,
    'G volume popup closed by default');
  assert.equal(await page.locator('.lx-volume-fab').isVisible(), true,
    'G volume button visible');
  const graphInfo = await page.evaluate(() => {
    const lines = [...document.querySelectorAll('.lx-horizon-svg .lx-line')];
    return lines.map(el => ({
      key: el.dataset.graph,
      stroke: getComputedStyle(el).stroke,
      points: el.getAttribute('points') || ''
    }));
  });
  assert.deepEqual(graphInfo.map(x => x.key), ['ram', 'gpu', 'cpu'],
    'horizon graph includes RAM, GPU and CPU');
  assert.equal(new Set(graphInfo.map(x => x.stroke)).size, 3,
    'horizon graph lines have distinct colours: ' + JSON.stringify(graphInfo));
  assert.ok(graphInfo.every(x => x.points.includes(',')),
    'horizon graph lines have data points');
  await shot('g-volume-closed-2560x1600');
  await page.click('.lx-volume-fab');
  await page.waitForTimeout(350);
  assert.equal(await page.locator('.lx-rail').isVisible(), true,
    'G volume popup opens');
  assert.equal(await page.locator('.lx-volume-fab')
    .getAttribute('aria-expanded'), 'true');
  await shot('g-volume-open-2560x1600');
  // outside tap closes it again
  await page.mouse.click(900, 500);
  await page.waitForTimeout(300);
  assert.equal(await page.locator('.lx-rail').isVisible(), false,
    'G volume popup closes on outside tap');
  await page.click('.lx-volume-fab');
  await page.waitForTimeout(350);
  // master slider
  await page.evaluate(() => {
    const input = document.querySelector('.lx-rail .lx-master-input');
    input.value = 40;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => window.masterLevel), 40);
  // mixer overlay from G
  await page.click('.lx-rail-mixer');
  await page.waitForTimeout(700);
  await shot('g-mixer-overlay');
  await page.locator('#inlineDeck .moduleBar button').first().click();
  await page.waitForTimeout(300);

  // H modes
  await page.evaluate(() => window.DeckLayouts.setMode('h'));
  await page.waitForTimeout(2600);
  await checkBounds('h game wide');
  await shot('h-game-2560x1600');
  for (const m of ['media', 'work', 'home']) {
    await page.click('.lx-h-tab[data-hmode="' + m + '"]');
    await page.waitForTimeout(900);
    await checkBounds('h ' + m);
    await shot('h-' + m + '-2560x1600');
  }
  await page.click('.lx-h-tab[data-hmode="game"]');
  await page.waitForTimeout(600);
  // mixer slider in H
  await page.evaluate(() => {
    const input = document.querySelector('.lx-h-game .lx-mix-input');
    input.value = 55;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.waitForTimeout(500);
  assert.ok(await page.evaluate(() =>
    actions.some(([k, a]) => k === 'audio_set' && a.level === 55)), 'mixer set');

  // I
  await page.evaluate(() => window.DeckLayouts.setMode('i'));
  await page.waitForTimeout(2600);
  await checkBounds('i wide');
  await shot('i-2560x1600');

  // chrome buttons are at the top in H/I too, shelf at the very bottom
  for (const m of ['h', 'i', 'g']) {
    await page.evaluate(mode => window.DeckLayouts.setMode(mode), m);
    await page.waitForTimeout(900);
    const chrome = await page.locator('.lx-chrome').boundingBox();
    assert.ok(chrome.y < 80, m + ': chrome at top, y=' + chrome.y);
  }
  await page.evaluate(() => window.DeckLayouts.setMode('h'));
  await page.waitForTimeout(900);
  const shelf = await page.locator('.lx-h-game .lx-h-shelf').boundingBox();
  assert.ok(1600 - (shelf.y + shelf.height) < 40,
    'h shelf at bottom, gap=' + (1600 - shelf.y - shelf.height));

  // detailed monitor: transparent glass, inside the screen, clears the
  // shelf, and reading labels never invade the next column
  await page.click('.lx-layout-btn');
  await page.waitForSelector('.lx-switcher');
  await page.locator('.lx-switcher-foot .lx-wide-btn', { hasText: '상세 모니터링' }).click();
  await page.waitForTimeout(1200);
  const panel = await page.evaluate(() => {
    const el = document.getElementById('inlineDeck');
    const r = el.getBoundingClientRect();
    const shelfR = document.querySelector('.lx-h-game .lx-h-shelf')
      .getBoundingClientRect();
    const bg = getComputedStyle(el).backgroundColor;
    const alpha = Number((bg.match(/[\d.]+\)$/) || ['1)'])[0].slice(0, -1));
    let overlaps = 0;
    for (const grid of el.querySelectorAll('#monitorPanel .readings')) {
      const cells = [...grid.children].map(c => c.getBoundingClientRect());
      for (let i = 0; i < cells.length; i++)
        for (let j = i + 1; j < cells.length; j++) {
          const a = cells[i], b = cells[j];
          if (a.left < b.right - 1 && b.left < a.right - 1 &&
              a.top < b.bottom - 1 && b.top < a.bottom - 1) overlaps++;
        }
    }
    return { r: [r.x, r.y, r.right, r.bottom], shelfTop: shelfR.top, alpha, overlaps };
  });
  assert.ok(panel.r[0] >= 0 && panel.r[1] >= 0 &&
    panel.r[2] <= 2560 && panel.r[3] <= panel.shelfTop + 1,
    'monitor panel inside screen above shelf: ' + JSON.stringify(panel));
  assert.ok(panel.alpha < 0.4, 'monitor panel transparent by default, alpha=' + panel.alpha);
  assert.equal(panel.overlaps, 0, 'monitor readings do not overlap');
  await shot('h-monitor-2560x1600');
  await page.locator('#inlineDeck .moduleBar button').first().click();
  await page.waitForTimeout(400);

  // themes drive the new layouts (ember in G, luna in H)
  await page.evaluate(()=>{const el=document.getElementById('accentSource');el.value='theme';el.dispatchEvent(new Event('change'))});
  const themeBg = () => page.evaluate(() =>
    getComputedStyle(document.querySelector('.lx-folder.active, .lx-h-tab.active'))
      .backgroundColor);
  await page.evaluate(() => {
    document.body.dataset.mood = 'ember';
    window.DeckLayouts.setMode('g');
  });
  await page.waitForTimeout(900);
  const emberBg = await themeBg();
  await shot('g-ember-2560x1600');
  await page.evaluate(() => {
    document.body.dataset.mood = 'luna';
    window.DeckLayouts.setMode('h');
  });
  await page.waitForTimeout(900);
  const lunaBg = await themeBg();
  assert.notEqual(emberBg, lunaBg, 'theme accent changes across layouts');
  await shot('h-luna-2560x1600');
  await page.evaluate(() => { document.body.dataset.mood = 'aqua'; });

  // panel opacity slider in settings: saved and applied to panels
  await page.evaluate(() => window.DeckLayouts.setMode('i'));
  await page.waitForTimeout(700);
  await page.locator('.lx-i-rail .lx-gear').click();
  await page.waitForTimeout(600);
  assert.ok(await page.locator('#panel-opacity').count(), 'panel opacity slider');
  await page.evaluate(() => {
    const input = document.getElementById('panel-opacity');
    input.value = 70;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() =>
    localStorage.getItem('touchdeck-panel-opacity')), '70');
  const panelAlpha = await page.evaluate(() => {
    const bg = getComputedStyle(document.querySelector('.lx-i-inspector'))
      .backgroundColor;
    return Number((bg.match(/[\d.]+\)$/) || ['1)'])[0].slice(0, -1));
  });
  assert.ok(panelAlpha > 0.5, 'panel opacity applied, alpha=' + panelAlpha);
  await page.evaluate(() => {
    const input = document.getElementById('panel-opacity');
    input.value = 16;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);

  // persistence across reload
  await page.reload();
  await page.waitForTimeout(1800);
  assert.equal(await page.evaluate(() => document.body.dataset.layout), 'i', 'layout persists');

  // window mode toggle
  await page.click('.lx-window-btn');
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => document.body.classList.contains('windowed')), true);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(900);
  await checkBounds('i mid');
  await shot('i-1280x800');
  for (const m of ['g', 'h', 'classic']) {
    await page.evaluate(mode => window.DeckLayouts.setMode(mode), m);
    await page.waitForTimeout(1400);
    if (m !== 'classic') await checkBounds(m + ' mid');
    await shot(m + '-1280x800');
  }
  // narrow portrait
  await page.setViewportSize({ width: 800, height: 1000 });
  for (const m of ['g', 'h', 'i', 'classic']) {
    await page.evaluate(mode => window.DeckLayouts.setMode(mode), m);
    await page.waitForTimeout(1400);
    if (m !== 'classic') await checkBounds(m + ' narrow');
    await shot(m + '-800x1000');
  }
  // H narrow panes
  await page.evaluate(() => window.DeckLayouts.setMode('h'));
  await page.waitForTimeout(800);
  for (const m of ['media', 'work']) {
    await page.click('.lx-h-tab[data-hmode="' + m + '"]');
    await page.waitForTimeout(700);
    await checkBounds('h ' + m + ' narrow');
    await shot('h-' + m + '-800x1000');
  }

  // compact deck: entering from fullscreen drops to the 760x560 preset
  await page.evaluate(() => { window.winState.fullscreen = true; });
  await page.setViewportSize({ width: 760, height: 560 });
  await page.evaluate(() => { window.hotkeyFailVk = 0x24; });
  await page.evaluate(() => window.DeckLayouts.setMode('compact'));
  await page.waitForTimeout(900);
  assert.equal(await page.evaluate(() => document.body.dataset.layout), 'compact');
  assert.equal(await page.evaluate(() => localStorage.getItem('touchdeck-layout-mode')), 'compact');
  assert.equal(await page.evaluate(() => document.body.classList.contains('windowed')), true,
    'compact leaves fullscreen');
  assert.ok(await page.evaluate(() =>
    actions.some(([k, a]) => k === 'window_resize_to' && a.width === 760 && a.height === 560)),
    'compact preset resize');
  assert.equal(await page.locator('.lx-compact-grid .lx-app').count(), 12, 'deck buttons');
  // mini sensors are on by default and fed by the shared sensor polling
  await page.waitForTimeout(1300);
  assert.equal(await page.locator('.lx-compact-sensors').isVisible(), true,
    'compact sensors visible by default');
  const sensorText = await page.locator('.lx-compact-sensors').innerText();
  assert.match(sensorText, /CPU\s*\d+%/, 'compact CPU usage: ' + sensorText);
  assert.match(sensorText, /RAM\s*42%/, 'compact RAM usage: ' + sensorText);
  assert.match(sensorText, /GPU\s*\d+%/, 'compact GPU usage: ' + sensorText);
  assert.match(sensorText, /54°/, 'compact CPU temperature: ' + sensorText);
  assert.match(sensorText, /67°/, 'compact GPU temperature: ' + sensorText);
  // hotkey badges mirror numpad positions; global registration + AOT on
  assert.equal(await page.locator('.lx-hotkey-badge').count(), 12, 'hotkey badges');
  assert.equal(await page.locator('.lx-hotkey-badge').nth(0).innerText(), 'Ctrl+Num7');
  assert.equal(await page.locator('.lx-hotkey-badge').nth(3).innerText(), 'Ctrl+Num/');
  assert.equal(await page.locator('.lx-hotkey-badge').nth(10).innerText(), 'Ctrl+Num3');
  // shortcut display toggle in the compact bottom bar (default on)
  assert.equal(await page.locator('.lx-compact-hotkey-btn').innerText(), '단축키');
  assert.equal(await page.locator('.lx-compact-hotkey-btn')
    .getAttribute('aria-pressed'), 'true');
  await page.click('.lx-compact-hotkey-btn');
  await page.waitForTimeout(300);
  assert.equal(await page.locator('.lx-hotkey-badge').count(), 0,
    'hotkey badges hidden after toggle off');
  assert.equal(await page.evaluate(() =>
    localStorage.getItem('touchdeck-hotkey-badge')), 'off');
  await page.click('.lx-compact-hotkey-btn');
  await page.waitForTimeout(300);
  assert.equal(await page.locator('.lx-hotkey-badge').count(), 12,
    'hotkey badges shown after toggle on');
  assert.equal(await page.evaluate(() =>
    localStorage.getItem('touchdeck-hotkey-badge')), 'on');
  const hkCall = await page.evaluate(() =>
    [...actions].reverse().find(([k, a]) => k === 'hotkeys_set' && a.hotkeys.length));
  assert.ok(hkCall && hkCall[1].hotkeys.length === 21,
    'global hotkeys + NumLock-off aliases registered: ' +
    JSON.stringify(hkCall && hkCall[1].hotkeys));
  assert.deepEqual(hkCall[1].hotkeys[0], { index: 0, mods: 0x4002, vk: 0x67 });
  assert.deepEqual(hkCall[1].hotkeys[1], { index: 0, mods: 0x4002, vk: 0x24 },
    'NumLock-off alias for Num7 is Home');
  assert.equal(await page.evaluate(() => window.CompactHotkeys.status.state),
    'registered', 'hotkey registration status visible to UI');
  // detailed results: 20/21 registered, the failed NumLock-off alias
  // (vk 0x24, mock 1409) is reported but button 0 stays usable via its
  // primary registration, and the keyboard-hook fallback is on
  const hkStatus = await page.evaluate(() => window.CompactHotkeys.status);
  assert.equal(hkStatus.total, 21, 'hotkey registrations total');
  assert.equal(hkStatus.okCount, 20, 'hotkey registrations ok');
  assert.equal(hkStatus.buttonsOk, hkStatus.buttonsTotal,
    'all buttons usable despite alias failure');
  assert.deepEqual(hkStatus.failed, [], 'no unusable buttons');
  assert.equal(hkStatus.failures.length, 1, 'one failed registration');
  assert.equal(hkStatus.failures[0].vk, 0x24, 'failed alias vk');
  assert.match(hkStatus.failures[0].error, /1409/, 'failed alias OS error');
  assert.equal(hkStatus.hook, 'on', 'keyboard hook fallback on');
  await page.evaluate(() => { window.hotkeyFailVk = null; });
  assert.equal(await page.evaluate(() =>
    [...actions].reverse().find(([k]) => k === 'window_always_on_top')[1].enabled),
    false, 'compact always-on-top off by default');
  await checkBounds('compact 760x560');
  await shot('compact-760x560');
  // sensor toggle hides/shows the line and persists the choice
  await page.click('.lx-compact-sensor-btn');
  await page.waitForTimeout(200);
  assert.equal(await page.locator('.lx-compact-sensors').isVisible(), false,
    'compact sensors hidden after toggle off');
  assert.equal(await page.evaluate(() =>
    localStorage.getItem('touchdeck-compact-sensors')), 'off');
  await page.click('.lx-compact-sensor-btn');
  await page.waitForTimeout(1300);
  assert.equal(await page.locator('.lx-compact-sensors').isVisible(), true,
    'compact sensors shown after toggle on');
  assert.equal(await page.evaluate(() =>
    localStorage.getItem('touchdeck-compact-sensors')), 'on');
  assert.match(await page.locator('.lx-compact-sensors').innerText(), /CPU\s*\d+%/);
  // chrome buttons stay inside the window and overflowing folder tabs
  // advertise horizontal scrolling instead of ending half-cut
  const chromeBox = await page.locator('.lx-chrome').boundingBox();
  assert.ok(chromeBox && chromeBox.x >= 0 && chromeBox.x + chromeBox.width <= 761,
    'compact chrome inside window: ' + JSON.stringify(chromeBox));
  assert.equal(await page.evaluate(() =>
    document.querySelector('.lx-compact-folder-wrap')
      .classList.contains('can-scroll-right')), true,
    'folder overflow fade shown');
  assert.equal(await page.locator('.lx-compact-folder-nav.next').isVisible(), true,
    'folder next chevron shown');
  await page.click('.lx-compact-folder-nav.next');
  await page.waitForTimeout(500);
  assert.ok(await page.evaluate(() =>
    document.querySelector('.lx-compact-folders').scrollLeft > 0),
    'folder chevron scrolls tabs');
  // in-app shortcut executes the matching button; global event too
  const hkBefore = await page.evaluate(() => actions.length);
  await page.keyboard.press('Control+Numpad8');
  await page.waitForTimeout(250);
  assert.ok(await page.evaluate(n =>
    actions.slice(n).some(([k]) => k === 'act'), hkBefore), 'hotkey press launches');
  const hkBefore2 = await page.evaluate(() => actions.length);
  await page.evaluate(() => window.hotkeyHandler({ payload: 2 }));
  await page.waitForTimeout(250);
  assert.ok(await page.evaluate(n =>
    actions.slice(n).some(([k]) => k === 'act'), hkBefore2), 'global hotkey event launches');
  // diagnostics remember the last in-app key, global arrival and press
  const hkDiag = await page.evaluate(() => window.CompactHotkeys.status);
  assert.match(hkDiag.lastKey, /code=Numpad8.*ctrl=on.*매칭/,
    'last in-app key recorded: ' + hkDiag.lastKey);
  assert.match(hkDiag.lastGlobal, /Ctrl\+Num9/,
    'last global arrival recorded: ' + hkDiag.lastGlobal);
  assert.match(hkDiag.lastPress, /index 2/,
    'last executed button recorded: ' + hkDiag.lastPress);
  // the same press arriving twice (RegisterHotKey + hook) executes
  // once, and the button flashes so the press is visible
  const actBefore = await page.evaluate(() =>
    actions.filter(([k]) => k === 'act').length);
  const flashClass = await page.evaluate(() => {
    window.hotkeyHandler({ payload: 0 });
    window.hotkeyHandler({ payload: 0 });
    window.CompactHotkeys.press(0);
    return document.querySelector(
      '.lx-compact-grid [data-app-index="0"]').className;
  });
  assert.match(flashClass, /hotkey-flash/, 'pressed button flashes');
  await page.waitForTimeout(250);
  assert.equal(await page.evaluate(() =>
    actions.filter(([k]) => k === 'act').length), actBefore + 1,
    'duplicate hotkey deliveries execute once');
  // Digit-row alias reaches the numpad shortcut (after the dedup window)
  await page.waitForTimeout(250);
  const digitBefore = await page.evaluate(() =>
    actions.filter(([k]) => k === 'act').length);
  await page.keyboard.press('Control+7');
  await page.waitForTimeout(250);
  assert.equal(await page.evaluate(() =>
    actions.filter(([k]) => k === 'act').length), digitBefore + 1,
    'Ctrl+Digit7 alias launches Ctrl+Num7 button');
  assert.match(await page.evaluate(() =>
    window.CompactHotkeys.status.lastKey), /code=Digit7.*별칭/,
    'Digit alias match recorded in diagnostic');
  // unmatched keys are recorded too, without launching anything
  const missBefore = await page.evaluate(() =>
    actions.filter(([k]) => k === 'act').length);
  await page.keyboard.press('Control+Shift+KeyQ');
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() =>
    actions.filter(([k]) => k === 'act').length), missBefore,
    'unmatched key launches nothing');
  assert.match(await page.evaluate(() =>
    window.CompactHotkeys.status.lastKey), /code=KeyQ.*매칭 없음/,
    'unmatched key recorded in diagnostic');
  // folder switch + app launch + media + volume in compact
  await page.locator('.lx-compact-folders .lx-folder').nth(1).click();
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => window.currentProfile()), '미디어');
  await page.locator('.lx-compact-folders .lx-folder').nth(0).click();
  await page.waitForTimeout(300);
  const before = await page.evaluate(() => actions.length);
  await page.locator('.lx-compact-grid .lx-app').first().click();
  await page.waitForTimeout(200);
  assert.ok(await page.evaluate(n =>
    actions.slice(n).some(([k, a]) => k === 'act' && a.id === 'steam'), before), 'compact launch');
  await page.locator('.lx-compact-media [data-media="next"]').click();
  await page.waitForTimeout(200);
  assert.ok(await page.evaluate(n =>
    actions.slice(n).some(([k, a]) => k === 'act' && a.id === 'next'), before), 'compact next');
  const volBefore = await page.evaluate(() => window.masterLevel);
  await page.locator('.lx-compact-vol-btn').nth(1).click();
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => window.masterLevel), volBefore + 5, 'compact volume up');
  assert.match(await page.locator('.lx-vol-val').innerText(), /%/);
  // wallpaper opt-in toggle
  await page.click('.lx-compact-bg-btn');
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => document.body.classList.contains('compact-bg')), true);
  await shot('compact-bg-760x560');
  await page.click('.lx-compact-bg-btn');
  await page.waitForTimeout(200);
  // responsive sizes
  for (const [w, ht] of [[640, 480], [1000, 700], [480, 640], [480, 420]]) {
    await page.setViewportSize({ width: w, height: ht });
    await page.waitForTimeout(900);
    await checkBounds('compact ' + w + 'x' + ht);
    await shot('compact-' + w + 'x' + ht);
  }
  // 480x420: abbreviated sensors (temperatures hidden), chrome in bounds
  assert.equal(await page.locator('.lx-compact-sensors').isVisible(), true,
    'compact sensors visible at 480px');
  assert.equal(await page.locator('.lx-compact-sensor-temp').first().isVisible(), false,
    'compact temperatures hidden at 480px');
  const chromeBox480 = await page.locator('.lx-chrome').boundingBox();
  assert.ok(chromeBox480 && chromeBox480.x >= 0 &&
    chromeBox480.x + chromeBox480.width <= 481,
    'compact chrome inside 480px window: ' + JSON.stringify(chromeBox480));
  const cols = await page.evaluate(() =>
    getComputedStyle(document.querySelector('.lx-compact-grid')).gridTemplateColumns.split(' ').length);
  assert.equal(cols, 3, 'compact 480px uses 3 columns');
  // Minimum-size compact still has a visible, fixed-size drag grip that
  // is not covered by folder tabs or chrome buttons, and pressing it (or
  // the sensor line) starts a native window drag.
  const gripBox = await page.locator('.lx-compact-drag').boundingBox();
  assert.ok(gripBox && gripBox.width >= 34 && gripBox.height >= 40,
    'compact drag grip keeps its size at 480x420: ' + JSON.stringify(gripBox));
  assert.equal(await page.evaluate(() => {
    const grip = document.querySelector('.lx-compact-drag');
    const r = grip.getBoundingClientRect();
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return hit === grip || grip.contains(hit);
  }), true, 'compact drag grip is the topmost element at its centre');
  const dragBefore = await page.evaluate(() =>
    actions.filter(([k]) => k === 'window_drag').length);
  await page.mouse.click(gripBox.x + gripBox.width / 2,
    gripBox.y + gripBox.height / 2);
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() =>
    actions.filter(([k]) => k === 'window_drag').length), dragBefore + 1,
    'compact grip starts window drag at 480x420');
  const sensorBox = await page.locator('.lx-compact-sensors').boundingBox();
  await page.mouse.click(sensorBox.x + sensorBox.width / 2,
    sensorBox.y + sensorBox.height / 2);
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() =>
    actions.filter(([k]) => k === 'window_drag').length), dragBefore + 2,
    'compact sensor line also starts window drag at 480x420');
  await shot('compact-drag-480x420');
  // Every other layout also exposes the chrome grip at minimum size.
  for (const m of ['classic', 'g', 'h', 'i']) {
    await page.evaluate(mode => window.DeckLayouts.setMode(mode), m);
    await page.setViewportSize({ width: 480, height: 420 });
    await page.waitForTimeout(700);
    const box = await page.locator('.lx-chrome-drag').boundingBox();
    assert.ok(box && box.width >= 34 && box.height >= 40 &&
      box.x >= 0 && box.y >= 0 && box.x + box.width <= 481 &&
      box.y + box.height <= 421,
      m + ' drag grip inside 480x420: ' + JSON.stringify(box));
    const before = await page.evaluate(() =>
      actions.filter(([k]) => k === 'window_drag').length);
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() =>
      actions.filter(([k]) => k === 'window_drag').length), before + 1,
      m + ' grip starts window drag at 480x420');
    await shot(m + '-drag-480x420');
  }
  // Idle clock: one overlay in every layout (classic/G/H/I/compact),
  // visible at minimum size, tap/key wakes immediately.
  await page.setViewportSize({ width: 480, height: 420 });
  for (const m of ['classic', 'g', 'h', 'i', 'compact']) {
    await page.evaluate(mode => window.DeckLayouts.setMode(mode), m);
    await page.waitForTimeout(650);
    await page.evaluate(() => rest(true));
    await page.waitForTimeout(350);
    assert.equal(await page.evaluate(() =>
      document.body.classList.contains('rest')), true, 'idle clock in ' + m);
    assert.equal(await page.locator('#idleClock').isVisible(), true,
      'idle clock overlay visible in ' + m);
    const restClock = await page.evaluate(() => {
      const el = document.getElementById('idleClock');
      const r = el.getBoundingClientRect();
      return { time: document.getElementById('idleTime').textContent,
        date: document.getElementById('idleDate').textContent,
        box: [r.x, r.y, r.right, r.bottom] };
    });
    assert.match(restClock.time, /\d{1,2}:\d{2}/,
      'idle clock shows time in ' + m);
    assert.ok(restClock.date.length > 3, 'idle clock shows date in ' + m);
    assert.ok(restClock.box[0] >= -1 && restClock.box[1] >= -1 &&
      restClock.box[2] <= 481 && restClock.box[3] <= 421,
      'idle clock inside 480x420 in ' + m + ': ' + JSON.stringify(restClock));
    await shot('idle-clock-' + m + '-480x420');
    if (m === 'compact') await page.keyboard.press('Escape');
    else await page.mouse.click(240, 210);
    await page.waitForTimeout(350);
    assert.equal(await page.evaluate(() =>
      document.body.classList.contains('rest')), false,
      'wake returns from idle clock in ' + m);
    assert.equal(await page.evaluate(() => document.body.dataset.layout), m,
      'wake restores layout ' + m);
  }
  // user-resized compact size is remembered and reused on re-entry
  await page.waitForTimeout(800);
  const savedSize = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('touchdeck-compact-size') || 'null'));
  assert.ok(savedSize && savedSize.width === 480, 'compact size saved: ' + JSON.stringify(savedSize));
  await page.keyboard.press('Control+l'); // compact -> classic (cycle wraps)
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => document.body.dataset.layout), 'classic', 'ctrl+L cycles');
  await page.evaluate(() => window.DeckLayouts.setMode('compact'));
  await page.waitForTimeout(700);
  const lastResize = await page.evaluate(() =>
    [...actions].reverse().find(([k]) => k === 'window_resize_to')[1]);
  assert.equal(lastResize.width, 480, 're-entry reuses saved compact size');
  await page.setViewportSize({ width: 800, height: 1000 });
  await page.waitForTimeout(600);

  // button editor: capture, conflict warning, clear, reset, persist
  await page.evaluate(() => window.DeckLayouts.setMode('compact'));
  await page.setViewportSize({ width: 1000, height: 760 });
  await page.waitForTimeout(700);
  // Long-press edit entry takes about 2s (not the old 0.65s), with a
  // progress bar; a normal short press still just clicks.
  const pressBox = await page.locator('.lx-compact-grid .lx-app').first()
    .boundingBox();
  await page.mouse.move(pressBox.x + pressBox.width / 2,
    pressBox.y + pressBox.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(1200);
  assert.equal(await page.evaluate(() =>
    document.body.classList.contains('studio')), false,
    'long press does not enter edit mode before 2s');
  assert.equal(await page.locator('.lx-compact-grid .lx-app.long-pressing')
    .count(), 1, 'long-press progress indicator shown');
  await shot('long-press-progress');
  await page.waitForTimeout(1100);
  assert.equal(await page.evaluate(() =>
    document.body.classList.contains('studio')), true,
    'long press enters edit mode at about 2s');
  await page.mouse.up();
  await page.waitForTimeout(500);
  assert.equal(await page.locator('#hotkeyCapture').innerText(), 'Ctrl+Num7');
  await page.click('#hotkeyCapture');
  await page.keyboard.press('Control+Shift+KeyK');
  await page.waitForTimeout(250);
  assert.equal(await page.locator('#hotkeyCapture').innerText(), 'Ctrl+Shift+K',
    'captured custom hotkey');
  await page.evaluate(() => editor.select(1));
  await page.waitForTimeout(250);
  // Conflict: dialog names the owning button; cancel keeps everything.
  await page.click('#hotkeyCapture');
  await page.keyboard.press('Control+Numpad9');
  await page.waitForTimeout(350);
  assert.equal(await page.locator('#hotkeyConflictDialog').evaluate(
    el => el.open), true, 'hotkey conflict dialog shown');
  assert.match(await page.locator('#hotkeyConflictText').innerText(),
    /유튜브.*해제/, 'conflict dialog explains release');
  await shot('hotkey-conflict-dialog');
  await page.click('#hotkeyConflictCancel');
  await page.waitForTimeout(250);
  assert.equal(await page.locator('#hotkeyCapture').innerText(), 'Ctrl+Num8',
    'cancel keeps current hotkey');
  await page.evaluate(() => editor.select(2));
  await page.waitForTimeout(200);
  assert.equal(await page.locator('#hotkeyCapture').innerText(), 'Ctrl+Num9',
    'cancel keeps owning button hotkey');
  // Apply: owning button is cleared, selected button takes the shortcut.
  await page.evaluate(() => editor.select(1));
  await page.waitForTimeout(200);
  await page.click('#hotkeyCapture');
  await page.keyboard.press('Control+Numpad9');
  await page.waitForTimeout(350);
  await page.click('#hotkeyConflictApply');
  await page.waitForTimeout(250);
  assert.equal(await page.locator('#hotkeyCapture').innerText(), 'Ctrl+Num9',
    'apply assigns conflicting hotkey to selected button');
  await page.evaluate(() => editor.select(2));
  await page.waitForTimeout(200);
  assert.equal(await page.locator('#hotkeyCapture').innerText(), '없음',
    'apply clears owning button hotkey');
  await page.evaluate(() => editor.select(1));
  await page.waitForTimeout(200);
  await page.click('#hotkeyClear');
  await page.waitForTimeout(200);
  assert.equal(await page.locator('#hotkeyCapture').innerText(), '없음', 'hotkey cleared');
  await page.click('#hotkeyReset');
  await page.waitForTimeout(200);
  assert.equal(await page.locator('#hotkeyCapture').innerText(), 'Ctrl+Num8',
    'hotkey reset to positional default');
  await shot('hotkey-editor-1000x760');
  await page.click('#commit');
  await page.waitForTimeout(700);
  assert.ok(await page.evaluate(() =>
    Object.values(localStorage).some(v =>
      typeof v === 'string' && v.includes('ctrl+shift+KeyK'))),
    'custom hotkey persisted with button data');
  assert.equal(await page.locator('.lx-hotkey-badge').nth(0).innerText(),
    'Ctrl+Shift+K', 'badge shows custom hotkey');
  // settings entry exists
  await page.evaluate(() => window.DeckLayouts.setMode('g'));
  await page.waitForTimeout(600);
  await page.locator('.lx-gear').first().click();
  await page.waitForTimeout(600);
  assert.ok(await page.locator('#pref-layout').count(), 'settings layout entry');
  assert.ok(await page.locator('#pref-window').count(), 'settings window entry');
  assert.ok(await page.locator('#pref-hotkey-scope').count(), 'settings hotkey scope');
  assert.ok(await page.locator('#pref-hotkey-badge').count(), 'settings hotkey badge');
  assert.ok(await page.locator('#pref-hotkey-status').count(),
    'settings hotkey registration status');
  await page.click('#pref-keys');
  await page.waitForTimeout(300);
  const hkStatusText = await page.locator('#pref-hotkey-status').innerText();
  // global scope stays registered (and the hook stays on) in every
  // layout, not only in the compact deck
  assert.match(hkStatusText, /전역 단축키 등록됨 · 등록 \d+\/\d+건/,
    'settings diagnostic shows live registration: ' + hkStatusText);
  assert.match(hkStatusText, /키보드 훅 폴백: 켜짐/,
    'settings diagnostic shows hook fallback on: ' + hkStatusText);
  assert.match(hkStatusText, /마지막 전역 수신: .*Ctrl\+Num/,
    'settings diagnostic shows last global: ' + hkStatusText);
  assert.match(hkStatusText, /마지막 앱내 키: .*key=/,
    'settings diagnostic shows last in-app key: ' + hkStatusText);
  assert.match(hkStatusText, /마지막 실행 버튼: .*번 버튼/,
    'settings diagnostic shows last press: ' + hkStatusText);
  assert.ok(await page.locator('#pref-always-on-top').count(), 'settings always-on-top');
  assert.ok(await page.locator('#pref-compact-always-on-top').count(),
    'settings compact always-on-top');
  assert.ok(await page.locator('#pref-idle-compact').count(),
    'settings compact idle clock toggle');
  await page.evaluate(() => document.querySelector('.prefBack').click());
  await page.waitForTimeout(250);
  await page.click('#pref-general');
  await page.waitForTimeout(300);
  await page.click('#pref-always-on-top');
  await page.waitForTimeout(250);
  assert.equal(await page.evaluate(() =>
    localStorage.getItem('touchdeck-always-on-top')), 'on', 'AOT choice saved');
  await page.click('#pref-compact-always-on-top');
  await page.waitForTimeout(250);
  assert.equal(await page.evaluate(() =>
    localStorage.getItem('touchdeck-compact-always-on-top')), 'on',
    'compact AOT choice saved');
  await shot('settings-800x1000');
  // solid background: preset applies, persists, scene hidden
  assert.ok(await page.locator('#pref-bg-kind').count(), 'settings bg kind');
  await page.evaluate(() => document.querySelector('.prefBack').click());
  await page.waitForTimeout(250);
  await page.click('#pref-wall');
  await page.waitForTimeout(300);
  await page.locator('.solidRow .swatch').nth(2).click();
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() =>
    localStorage.getItem('touchdeck-bg-kind')), 'solid');
  assert.equal(await page.evaluate(() =>
    localStorage.getItem('touchdeck-bg-color')), '#1d2b26');
  assert.equal(await page.evaluate(() =>
    document.body.classList.contains('solid-bg')), true);
  assert.equal(await page.evaluate(() =>
    getComputedStyle(document.getElementById('scene')).display), 'none',
    'wallpaper scene hidden in solid mode');
  await shot('solid-bg-800x1000');
  // Restoring the default wallpaper leaves solid mode, shows the scene
  // again and resumes its video (regression: reset used to stay solid).
  await page.click('#reset');
  await page.waitForTimeout(900);
  assert.equal(await page.evaluate(() =>
    localStorage.getItem('touchdeck-bg-kind')), 'file',
    'reset wallpaper restores file background kind');
  assert.equal(await page.evaluate(() =>
    document.body.classList.contains('solid-bg')), false,
    'reset wallpaper clears solid mode');
  assert.notEqual(await page.evaluate(() =>
    getComputedStyle(document.getElementById('scene')).display), 'none',
    'reset wallpaper shows scene again');
  const restoredWall = await page.evaluate(() => {
    const v = document.querySelector('#scene video');
    return v ? { src: v.getAttribute('src'), paused: v.paused } : null;
  });
  assert.ok(restoredWall && /bay\.mp4$/.test(restoredWall.src),
    'reset wallpaper loads default video: ' + JSON.stringify(restoredWall));
  assert.equal(restoredWall.paused, false, 'reset wallpaper video plays');
  await shot('wallpaper-restored-800x1000');


  // presets: builtin 물빛 applies from any layout; save/rename/export/
  // delete/import round-trips a user preset
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.evaluate(() => {
    localStorage.setItem('touchdeck-panel-opacity', '70');
    document.body.dataset.mood = 'ember';
    window.DeckLayouts.setMode('g');
  });
  await page.waitForTimeout(700);
  await page.evaluate(() => window.DeckLayouts.openPresets());
  await page.waitForSelector('.lx-presets');
  assert.equal(await page.locator('.lx-preset-row').first()
    .getAttribute('data-preset-name'), '물빛', 'builtin aqua preset listed');
  await shot('presets-1280x800');
  await page.locator('.lx-preset-row').first()
    .locator('button', { hasText: '적용' }).click();
  await page.waitForTimeout(700);
  assert.equal(await page.evaluate(() => document.body.dataset.layout), 'g',
    'preset applies without switching layout');
  assert.equal(await page.evaluate(() => document.body.dataset.mood), 'aqua',
    'preset theme applied in G');
  assert.equal(await page.evaluate(() =>
    localStorage.getItem('touchdeck-panel-opacity')), '8');
  assert.equal(await page.evaluate(() =>
    document.body.classList.contains('clearDock')), true);
  assert.equal(await page.evaluate(() => {
    const home = JSON.parse(localStorage.getItem('homedeck.layout.desktop-v2'));
    return home.design.mood + '/' + home.items.profiles.y;
  }), 'aqua/0.862', 'preset classic placement saved');
  await page.fill('.lx-presets-name', '테스트 프리셋');
  await page.locator('.lx-presets-save button', { hasText: '현재 설정 저장' }).click();
  await page.waitForTimeout(300);
  assert.ok(await page.locator('.lx-preset-row[data-preset-name="테스트 프리셋"]').count(),
    'user preset saved');
  const rename = page.locator(
    '.lx-preset-row[data-preset-name="테스트 프리셋"] .lx-preset-rename');
  await rename.fill('내 물빛');
  await rename.dispatchEvent('change');
  await page.waitForTimeout(300);
  assert.ok(await page.locator('.lx-preset-row[data-preset-name="내 물빛"]').count(),
    'user preset renamed');
  const downloadPromise = page.waitForEvent('download');
  await page.locator('.lx-preset-row[data-preset-name="내 물빛"]')
    .locator('button', { hasText: '내보내기' }).click();
  const download = await downloadPromise;
  const presetPath = path.join(shotDir, 'exported-preset.json');
  await download.saveAs(presetPath);
  const exported = JSON.parse(fs.readFileSync(presetPath, 'utf8'));
  assert.equal(exported.type, 'deckmonitor-preset');
  assert.equal(exported.name, '내 물빛');
  assert.ok(exported.settings['homedeck.layout.desktop-v2'],
    'export carries classic placement');
  assert.ok(!JSON.stringify(exported).includes('touchdeck-layout-mode'),
    'export excludes layout mode / personal paths');
  await page.locator('.lx-preset-row[data-preset-name="내 물빛"]')
    .locator('button', { hasText: '삭제' }).click();
  await page.waitForTimeout(300);
  assert.equal(await page.locator('.lx-preset-row[data-preset-name="내 물빛"]').count(), 0,
    'user preset deleted');
  await page.locator('.lx-presets input[type="file"]').setInputFiles(presetPath);
  await page.waitForTimeout(500);
  assert.ok(await page.locator('.lx-preset-row[data-preset-name="내 물빛"]').count(),
    'preset imported back');
  await page.locator('.lx-preset-row[data-preset-name="내 물빛"]')
    .locator('button', { hasText: '적용' }).click();
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => document.body.dataset.mood), 'aqua',
    'imported preset applies');
  await page.locator('.lx-presets-save button', { hasText: '닫기' }).click();
  await page.waitForTimeout(300);
  // classic after preset: dock bottom, chrome top, aqua state
  await page.setViewportSize({ width: 2560, height: 1600 });
  await page.evaluate(() => window.DeckLayouts.setMode('classic'));
  await page.waitForTimeout(1200);
  const dock2 = await page.locator('#profiles').boundingBox();
  assert.ok(1600 - (dock2.y + dock2.height) < 40,
    'classic dock bottom after preset');
  const chrome2 = await page.locator('.lx-chrome').boundingBox();
  assert.ok(chrome2.y < 80, 'classic chrome top after preset');
  await shot('classic-preset-2560x1600');

  // tray: settings toggle persists natively, menu actions switch layout
  await page.evaluate(() => window.eventHandlers['tray-action'](
    { payload: 'settings' }));
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() =>
    document.getElementById('settings').open), true, 'tray settings opens');
  await page.click('#pref-general');
  await page.waitForTimeout(300);
  const trayLabel = await page.locator('#pref-tray').innerText();
  assert.match(trayLabel, /트레이로 최소화.*켜짐/, 'tray toggle default on');
  await page.click('#pref-tray');
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => window.trayOn), false,
    'tray toggle off saved');
  await page.click('#pref-tray');
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => window.trayOn), true,
    'tray toggle on saved');
  await page.evaluate(() => document.getElementById('settings').close());
  await page.evaluate(() => window.eventHandlers['tray-action'](
    { payload: 'layout:compact' }));
  await page.waitForTimeout(600);
  assert.equal(await page.evaluate(() => document.body.dataset.layout),
    'compact', 'tray layout switch');
  await page.evaluate(() => window.eventHandlers['tray-action'](
    { payload: 'layout:classic' }));
  await page.waitForTimeout(600);
  assert.equal(await page.evaluate(() => document.body.dataset.layout),
    'classic', 'tray layout switch back');

  assert.deepEqual(errors.map(e => e.message), [], 'page errors');
  console.log('LAYOUTS OK');
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });

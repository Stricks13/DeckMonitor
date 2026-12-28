// Element editing verification for G/H/I/compact (0.18.8).
// Run: node tests/elements.cjs [shotDir]
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const shotDir = process.argv[2] || '/tmp/dm-shots';
fs.mkdirSync(shotDir, { recursive: true });

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, hasTouch: true });
  const errors = [];
  page.on('pageerror', e => { console.log('PAGEERROR', e.message); errors.push(e); });
  await page.addInitScript(() => {
    localStorage.setItem('touchdeck-language', 'ko');
    window.actions = [];
    window.winState = { fullscreen: false, width: 1600, height: 1000, x: 0, y: 0 };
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
        if (k === 'music') return { title: '새벽 드라이브', playing: true };
        if (k === 'background') return null;
        if (k === 'audio_list') return {
          devices: [{ id: 'd1', name: '스피커(Realtek(R) Audio)', active: true },
            { id: 'd2', name: '헤드셋', active: false }],
          sessions: [{ id: 's1', name: '게임', level: 82, muted: false }] };
        if (k === 'audio_master') {
          if (a && a.level != null) window.masterLevel = a.level;
          return { level: window.masterLevel, muted: false };
        }
        if (k === 'window_state') return { ...window.winState };
        if (k === 'window_toggle') {
          window.winState.fullscreen = !window.winState.fullscreen;
          return { ...window.winState };
        }
        if (k === 'window_resize_to') return null;
        if (k === 'hotkeys_set') return (a.hotkeys || []).map(hk =>
          ({ index: hk.index, vk: hk.vk, ok: true, error: null }));
        if (k === 'login_start') return false;
        return null;
      } }, event: { listen: async () => () => {} } };
  });
  await page.goto(process.env.DM_TEST_URL || require('url').pathToFileURL(process.cwd() + '/ui/index.html').href);
  await page.waitForTimeout(1500);
  const shot = async name => {
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(shotDir, name + '.png') });
    console.log('shot', name);
  };
  const setLayout = async id => {
    await page.evaluate(m => window.DeckLayouts.setMode(m), id);
    await page.waitForTimeout(700);
    assert.equal(await page.evaluate(() => document.body.dataset.layout), id);
  };
  const overlap = async (a, b) => page.evaluate(([sa, sb]) => {
    const ea = document.querySelector(sa), eb = document.querySelector(sb);
    if (!ea || !eb) return null;
    const ra = ea.getBoundingClientRect(), rb = eb.getBoundingClientRect();
    if (!ra.width || !rb.width) return false;
    return ra.left < rb.right - 1 && rb.left < ra.right - 1 &&
      ra.top < rb.bottom - 1 && rb.top < ra.bottom - 1;
  }, [a, b]);

  // ── every layout: edit mode, outlines+labels, per-element ops ──
  for (const mode of ['g', 'h', 'i', 'compact']) {
    await setLayout(mode);
    if (mode === 'h') {
      await page.evaluate(() => document.querySelector('[data-hmode="work"]').click());
      await page.waitForTimeout(400);
    }
    // panel glass: default veil alpha is 8%
    const alpha = await page.evaluate(() =>
      getComputedStyle(document.body).getPropertyValue('--lx-panel-alpha').trim());
    assert.equal(alpha, '0.08', mode + ' panel alpha default ' + alpha);
    await page.click('.lx-edit-btn');
    await page.waitForSelector('.lx-el-toolbar');
    const ids = await page.evaluate(() =>
      [...document.querySelectorAll('[data-el-id]')].map(e => e.dataset.elId));
    assert.ok(ids.length >= 7, mode + ' tagged elements ' + ids.join(','));
    const labels = await page.evaluate(() =>
      [...document.querySelectorAll('.lx-el-label')].map(e => e.textContent));
    assert.equal(labels.length, ids.length, mode + ' name labels');
    const outline = await page.evaluate(() => {
      const el = document.querySelector('[data-el-id]');
      const cs = getComputedStyle(el);
      return cs.outlineStyle + ' ' + cs.outlineWidth;
    });
    assert.match(outline, /dashed|solid/, mode + ' outline ' + outline);
    await shot('elements-' + mode + '-edit');
    // select every element through the dropdown (hidden panes switch)
    for (const id of ids) {
      await page.selectOption('.lx-el-select', id);
      await page.waitForTimeout(120);
      assert.equal(await page.evaluate(() => window.ElementEdit.selected), id,
        mode + ' select ' + id);
    }
    // drag + resize + hide/show + design on one representative panel
    const target = { g: 'g-horizon', h: 'h-work-sensors',
      i: 'i-inspector', compact: 'c-strip' }[mode];
    await page.selectOption('.lx-el-select', target);
    await page.waitForTimeout(200);
    const boxOf = () => page.evaluate(id => {
      const r = document.querySelector('[data-el-id="' + id + '"]')
        .getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    }, target);
    const before = await boxOf();
    assert.ok(before.w > 30 && before.h > 20, mode + ' target visible');
    // Stay in the inspector padding, clear of its draggable child panels.
    const dragX = before.x + (mode === 'i' ? 8 : mode === 'compact' ? before.w * 0.93
      : Math.min(140, before.w / 3));
    await page.mouse.move(dragX, before.y + Math.min(24, before.h / 2));
    await page.mouse.down();
    await page.mouse.move(dragX - 90,
      before.y + Math.min(24, before.h / 2) - 50, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(200);
    const moved = await boxOf();
    if (mode === 'h') {
      // The work panel has only a 3vmin horizontal gap and a 2.4vmin vertical
      // gap. A full -90/-50 move would cover the neighbouring controls.
      assert.ok(Math.abs(before.x - moved.x - 30) < 1 && Math.abs(before.y - moved.y - 24) < 1,
        'work panel stops at both edges '+JSON.stringify({before,moved}));
      assert.equal(await overlap('.lx-work-sensors','.lx-work-media'),false);
      assert.equal(await overlap('.lx-work-sensors','.lx-h-work-left'),false);
    } else assert.ok(Math.abs(moved.x - before.x) > 40 || Math.abs(moved.y - before.y) > 25,
      mode + ' drag moved ' + JSON.stringify({ before, moved }));
    // resize via corner grip
    const grip = await page.evaluate(id => {
      const el = document.querySelector('[data-el-id="' + id + '"] > .lx-el-resize');
      const r = el.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    }, target);
    await page.mouse.move(grip.x, grip.y);
    await page.mouse.down();
    await page.mouse.move(grip.x - 70, grip.y - 40, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(200);
    const resized = await boxOf();
    assert.ok(resized.w < moved.w - 30, mode + ' resize ' +
      JSON.stringify({ moved, resized }));
    // design sliders apply to this element only (computed values)
    for (const [prop, value] of [['blur', 0], ['alpha', 55], ['radius', 6]]) {
      await page.evaluate(([p, v]) => {
        const input = document.querySelector('[data-el-prop="' + p + '"]');
        input.value = v;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }, [prop, value]);
    }
    await page.waitForTimeout(200);
    const design = await page.evaluate(id => {
      const cs = getComputedStyle(
        document.querySelector('[data-el-id="' + id + '"]'));
      return { bg: cs.backgroundColor, radius: cs.borderTopLeftRadius,
        filter: cs.backdropFilter };
    }, target);
    // veil colour itself may carry alpha; verify stored value + that
    // the computed background actually became translucent-dark
    const stored = await page.evaluate(([m, id]) =>
      JSON.parse(localStorage.getItem('touchdeck-element-edit-v1'))[m][id].design,
      [mode, target]);
    assert.deepEqual(stored, { blur: 0, alpha: 55, radius: 6 },
      mode + ' design stored');
    assert.ok(!/rgba\(0, 0, 0, 0\)|transparent/.test(design.bg),
      mode + ' alpha applied ' + design.bg);
    assert.equal(design.radius, '6px', mode + ' radius applied');
    assert.match(design.filter, /blur\(0px\)/, mode + ' blur 0 applied ' + design.filter);
    // hide then show
    await page.click('.lx-el-hide');
    await page.waitForTimeout(150);
    assert.equal(await page.evaluate(id =>
      document.querySelector('[data-el-id="' + id + '"]').classList
        .contains('lx-el-ghost'), target), true, mode + ' ghost while editing');
    await page.click('.lx-el-done');
    await page.waitForTimeout(250);
    assert.equal(await page.evaluate(id =>
      getComputedStyle(document.querySelector('[data-el-id="' + id + '"]'))
        .display, target), 'none', mode + ' hidden after exit');
    // persistence across layout switch round-trip
    await setLayout(mode === 'g' ? 'h' : 'g');
    await setLayout(mode);
    assert.equal(await page.evaluate(id =>
      getComputedStyle(document.querySelector('[data-el-id="' + id + '"]'))
        .display, target), 'none', mode + ' hidden persists');
    // bring it back + reset
    await page.click('.lx-edit-btn');
    await page.waitForSelector('.lx-el-toolbar');
    await page.selectOption('.lx-el-select', target);
    await page.waitForTimeout(150);
    await page.click('.lx-el-hide');
    await page.evaluate(() => {
      [...document.querySelectorAll('.lx-el-btn')]
        .find(b => b.textContent.includes('기본')).click();
    });
    await page.click('.lx-el-done');
    await page.waitForTimeout(250);
    const restored = await boxOf();
    assert.ok(restored.w > 30, mode + ' restored visible');
    console.log('elements OK', mode, ids.length, 'elements');
  }

  // ── long-press a panel enters element edit (H work sensors) ──
  await setLayout('h');
  await page.evaluate(() => document.querySelector('[data-hmode="work"]').click());
  await page.waitForTimeout(400);
  const panel = await page.locator('.lx-work-sensors').boundingBox();
  await page.mouse.move(panel.x + panel.width / 2, panel.y + 18);
  await page.mouse.down();
  await page.waitForTimeout(2300);
  await page.mouse.up();
  await page.waitForSelector('.lx-el-toolbar');
  assert.equal(await page.evaluate(() => window.ElementEdit.selected),
    'h-work-sensors', 'long-press selects panel');
  await shot('elements-h-longpress');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => window.ElementEdit.editing), false);

  // ── top bar: chrome never overlaps layout top content ──
  for (const [w, ht] of [[1600, 1000], [1100, 750], [760, 560], [540, 900], [480, 420]]) {
    await page.setViewportSize({ width: w, height: ht });
    for (const mode of ['g', 'h', 'i', 'compact']) {
      await setLayout(mode);
      if (mode === 'h') {
        await page.evaluate(() =>
          document.querySelector('[data-hmode="work"]').click());
        await page.waitForTimeout(250);
      }
      const pairs = {
        g: ['.lx-chrome', '.lx-volume-fab'],
        h: ['.lx-chrome', '.lx-h-device'],
        i: ['.lx-chrome', '.lx-i-inspector'],
        compact: ['.lx-chrome', '.lx-compact-sensors']
      }[mode];
      assert.equal(await overlap(pairs[0], pairs[1]), false,
        `top overlap ${mode} ${w}x${ht} ${pairs.join(' vs ')}`);
      if (mode === 'h')
        assert.equal(await overlap('.lx-chrome', '.lx-h-top .lx-gear'), false,
          `top overlap h gear ${w}x${ht}`);
      if (mode === 'compact')
        assert.equal(await overlap('.lx-chrome', '.lx-compact-folder-wrap'), false,
          `top overlap compact folders ${w}x${ht}`);
    }
    await shot('elements-top-' + w + 'x' + ht);
  }

  // ── hotkey self-test button ──
  await page.setViewportSize({ width: 1100, height: 750 });
  await setLayout('compact');
  await page.evaluate(() => {
    document.getElementById('options').click();
    window.PrefHub.show('keys');
  });
  await page.waitForTimeout(500);
  const testBtn = page.locator('#pref-hotkey-test');
  assert.equal(await testBtn.count(), 1, 'hotkey test button exists');
  assert.equal(await page.locator('#pref-hotkey-copy').count(), 1,
    'hotkey copy button exists');
  await testBtn.click({ force: true });
  await page.waitForTimeout(1200);
  const status = await page.evaluate(() => window.CompactHotkeys.status);
  assert.ok(status.lastPress, 'hotkey test executed: ' + JSON.stringify(status));
  assert.match(status.lastKey || '', /Numpad7/, 'test key recorded');
  console.log('hotkey test OK', status.lastPress);

  assert.deepEqual(errors, [], 'page errors');
  await browser.close();
  console.log('ELEMENTS OK');
})().catch(e => { console.error(e); process.exit(1); });

// Regression: editing from a small window (0.18.2).
// Long-pressing a button on an overlay layout used to open the placement
// editor and the button editor at the same time, and the button editor
// itself ran off-screen in a compact-sized window.
// Run: node tests/edit-small.cjs [shotDir]
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const shotDir = process.argv[2] || '/tmp/dm-edit-shots';
fs.mkdirSync(shotDir, { recursive: true });

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 760, height: 560 }, hasTouch: true });
  const errors = [];
  page.on('pageerror', e => { console.log('PAGEERROR', e.message); errors.push(e); });
  await page.addInitScript(() => {
    localStorage.setItem('touchdeck-language', 'ko');
    localStorage.setItem('touchdeck-layout-mode', 'compact');
    window.actions = [];
    window.winState = { fullscreen: false, width: 760, height: 560, x: 100, y: 100, scale: 1 };
    window.masterLevel = 68;
    // a real desktop is bigger than the compact window
    for (const [k, v] of [['availWidth', 1920], ['availHeight', 1080],
        ['availLeft', 0], ['availTop', 0]])
      Object.defineProperty(screen, k, { get: () => v });
    window.__TAURI__ = { core: {
      convertFileSrc: p => p,
      invoke: async (k, a) => {
        actions.push([k, a]);
        if (k === 'usage') return { cpu: 23, ram: 42, used: 13.4, total: 32 };
        if (k === 'gpu_usage') return { gpu: 61, gputemp: 67, vrampercent: 63 };
        if (k === 'extended') return { cputemp: 54 };
        if (k === 'music') return { title: '새벽 드라이브 — Lofi Session', playing: true };
        if (k === 'audio_list') return {
          devices: [{ id: 'd1', name: '헤드셋', active: true }],
          sessions: [{ id: 's1', name: '게임', level: 82, muted: false }] };
        if (k === 'audio_master') return { level: window.masterLevel, muted: false };
        if (k === 'window_state') return { ...window.winState };
        if (k === 'window_toggle') {
          window.winState.fullscreen = !window.winState.fullscreen;
          return { ...window.winState };
        }
        if (k === 'window_resize_to') {
          window.winState.width = a.width; window.winState.height = a.height;
          if (a.x != null) window.winState.x = a.x;
          if (a.y != null) window.winState.y = a.y;
          return null;
        }
        if (k === 'login_start') return false;
        return null;
      } } };
  });
  await page.goto(require('url').pathToFileURL(process.cwd() + '/ui/index.html').href);
  await page.waitForTimeout(1500);

  const shot = async name => {
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(shotDir, name + '.png') });
    console.log('shot', name);
  };
  const longPress = async selector => {
    const box = await page.locator(selector).first().boundingBox();
    assert.ok(box, 'long-press target visible: ' + selector);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(2250);
    await page.mouse.up();
    await page.waitForTimeout(450);
  };
  const editorState = () => page.evaluate(() => ({
    layout: document.body.dataset.layout,
    studio: document.body.classList.contains('studio'),
    arranging: document.body.classList.contains('arranging'),
    studioHidden: document.getElementById('studio').hidden
  }));
  const checkEditorBounds = async label => {
    const bad = await page.evaluate(() => {
      const out = [];
      const within = (el, name) => {
        const r = el.getBoundingClientRect();
        if (r.x < -1 || r.y < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1)
          out.push(name + ' ' + JSON.stringify([r.x, r.y, r.right, r.bottom]));
      };
      within(document.getElementById('studio'), 'studio');
      within(document.getElementById('commit'), 'commit');
      within(document.getElementById('discard'), 'discard');
      for (const el of document.querySelectorAll('#grid > button')) within(el, 'grid button');
      const palette = document.getElementById('palette');
      if (palette.scrollHeight > palette.clientHeight + 1 &&
          getComputedStyle(palette).overflowY !== 'auto' &&
          getComputedStyle(document.getElementById('studio')).overflowY !== 'auto')
        out.push('palette clipped without scroll');
      return out;
    });
    assert.deepEqual(bad, [], label + ': ' + bad.join('; '));
  };

  // every overlay layout: long press opens ONLY the button editor,
  // editing works, and closing returns to the same layout
  for (const mode of ['compact', 'g', 'h', 'i']) {
    await page.evaluate(m => window.DeckLayouts.setMode(m), mode);
    await page.waitForTimeout(900);
    await longPress('.lx-root .lx-app:visible');
    const state = await editorState();
    assert.equal(state.studio, true, mode + ': button editor opens');
    assert.equal(await page.evaluate(() =>
      document.getElementById('auroraCss').disabled), true,
      mode + ': Aurora layer off while classic editor is shown');
    assert.equal(state.arranging, false, mode + ': placement editor stays closed');
    await checkEditorBounds(mode + ' editor 760x560');
    await shot('edit-' + mode + '-760x560');
    // rename the button, then save and close
    await page.fill('#caption', '테스트');
    await page.click('#commit');
    await page.waitForTimeout(600);
    const after = await editorState();
    assert.equal(after.studio, false, mode + ': editor closes');
    assert.equal(after.layout, mode, mode + ': returns to layout');
    assert.equal(await page.evaluate(() =>
      document.getElementById('auroraCss').disabled), false,
      mode + ': Aurora layer back on for the new layout');
    assert.equal(await page.evaluate(() => localStorage.getItem('touchdeck-layout-mode')), mode);
  }

  // classic small window: long press still edits, no stacking
  await page.evaluate(() => window.DeckLayouts.setMode('classic'));
  await page.waitForTimeout(700);
  await longPress('#grid > button');
  let state = await editorState();
  assert.equal(state.studio, true, 'classic: button editor opens');
  assert.equal(state.arranging, false, 'classic: placement editor stays closed');
  await checkEditorBounds('classic editor 760x560');
  await page.click('#discard');
  await page.waitForTimeout(500);
  assert.equal((await editorState()).layout, 'classic');
  assert.equal(await page.evaluate(() =>
    document.getElementById('auroraCss').disabled), true,
    'classic: Aurora layer stays off (original screen)');

  // smallest window: editor still fits and can be closed
  await page.evaluate(() => window.DeckLayouts.setMode('compact'));
  await page.waitForTimeout(700);
  await page.setViewportSize({ width: 480, height: 420 });
  await page.waitForTimeout(500);
  await longPress('.lx-compact-grid .lx-app');
  state = await editorState();
  assert.equal(state.studio, true, 'compact 480x420: editor opens');
  assert.equal(state.arranging, false, 'compact 480x420: no stacking');
  await checkEditorBounds('compact editor 480x420');
  await shot('edit-compact-480x420');
  await page.click('#commit');
  await page.waitForTimeout(500);
  assert.equal((await editorState()).layout, 'compact', 'back to compact deck');

  // placement editing from the compact deck edits WYSIWYG at the
  // current window size (0.18.7) and returns to the compact layout
  await page.setViewportSize({ width: 760, height: 560 });
  await page.waitForTimeout(800);
  const mark = await page.evaluate(() => actions.length);
  await page.evaluate(() => document.getElementById('homeEdit').click());
  await page.waitForTimeout(700);
  state = await editorState();
  assert.equal(state.arranging, true, 'placement editor opens');
  assert.equal(state.studio, false, 'button editor stays closed');
  const enlarged = await page.evaluate(n =>
    actions.slice(n).filter(([k]) => k === 'window_resize_to').map(([, a]) => a), mark);
  assert.deepEqual(enlarged, [],
    'placement editing does not resize the window (WYSIWYG)');
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(700);
  await shot('arranging-enlarged-1280x800');
  // toolbar wraps as one line or balanced rows, never 저장 alone, and
  // 취소/저장 stay together at the right end of the last row
  const toolbarRows = () => page.evaluate(() => {
    const bar = document.querySelector('#canvasEdit .controls');
    const rows = new Map();
    for (const el of bar.children) {
      if (el.hidden || getComputedStyle(el).display === 'none') continue;
      const r = el.getBoundingClientRect();
      const key = Math.round(r.top);
      if (!rows.has(key)) rows.set(key, []);
      rows.get(key).push(el.id || el.textContent.trim());
    }
    const save = bar.querySelector('.primary').getBoundingClientRect();
    const cancel = document.getElementById('cancelHome').getBoundingClientRect();
    const barRect = bar.getBoundingClientRect();
    return {
      rows: [...rows.values()],
      saveCancelSameRow: Math.abs(save.top - cancel.top) < 2,
      saveAtRight: barRect.right - save.right < 14
    };
  });
  for (const [w, ht, label] of [[1280, 800, '1280'], [760, 560, '760'],
      [480, 420, '480'], [1920, 1080, '1920']]) {
    await page.setViewportSize({ width: w, height: ht });
    await page.waitForTimeout(600);
    const info = await toolbarRows();
    assert.ok(info.rows.every(r => r.length > 1),
      'toolbar ' + label + ': no lone-button row: ' + JSON.stringify(info.rows));
    assert.equal(info.saveCancelSameRow, true, 'toolbar ' + label + ': 취소/저장 same row');
    assert.equal(info.saveAtRight, true, 'toolbar ' + label + ': 저장 at right edge');
    if (label === '1920')
      assert.equal(info.rows.length, 1, 'toolbar 1920: one line');
    await shot('arranging-toolbar-' + label);
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(600);
  const mark2 = await page.evaluate(() => actions.length);
  await page.click('#cancelHome');
  await page.waitForTimeout(700);
  const restored = await page.evaluate(n =>
    actions.slice(n).filter(([k]) => k === 'window_resize_to').map(([, a]) => a), mark2);
  assert.deepEqual(restored, [],
    'closing placement editing does not resize the window');
  await page.setViewportSize({ width: 760, height: 560 });
  await page.waitForTimeout(700);
  state = await editorState();
  assert.equal(state.arranging, false, 'placement editor closed');
  assert.equal(state.layout, 'compact', 'back to compact deck after arranging');
  const compactSize = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('touchdeck-compact-size') || 'null'));
  assert.deepEqual([compactSize.width, compactSize.height], [760, 560],
    'compact size preserved through placement editing');

  assert.deepEqual(errors.map(e => e.message), [], 'page errors');
  console.log('EDIT-SMALL OK');
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });

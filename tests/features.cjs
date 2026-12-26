// 0.19.0 features: backup, macro, wizard, OBS (mock socket), diagnostics.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    localStorage.setItem('touchdeck-language', 'ko');
    localStorage.setItem('touchdeck-profiles', '{}'); // not first run
    window.actions = [];
    window.masterLevel = 50;
    window.__TAURI__ = { core: {
      convertFileSrc: p => p,
      invoke: async (k, a) => {
        actions.push([k, a]);
        if (k === 'usage') return { cpu: 20, ram: 40, used: 8, total: 16, ramfree: 8 };
        if (k === 'gpu_usage') return { gpu: 30, compute: 10, gputemp: 50, fan: 900, gpuclock: 2000, vram: 4, vramtotal: 8, vrampercent: 50, gpuName: 'Mock' };
        if (k === 'music') return null;
        if (k === 'background') return null;
        if (k === 'audio_list') return { devices: [], sessions: [] };
        if (k === 'audio_master') {
          if (a && a.level != null) window.masterLevel = a.level;
          return { level: window.masterLevel, muted: false };
        }
        if (k === 'window_state') return { fullscreen: false, width: 1280, height: 800, x: 0, y: 0 };
        if (k === 'tray_prefs_get') return { minimizeToTray: true };
        if (k === 'obs_config_get') return { url: 'ws://127.0.0.1:4455', hasPassword: true };
        if (k === 'obs_password_get') return 'secret-pw';
        if (k === 'login_start') return false;
        return null;
      } }, event: { listen: async () => () => {} } };
    // Mock OBS WebSocket v5 server side.
    window.obsSent = [];
    window.WebSocket = class {
      constructor(url) {
        this.url = url;
        setTimeout(() => this.onmessage?.({ data: JSON.stringify({
          op: 0, d: { rpcVersion: 1,
            authentication: { challenge: 'chal', salt: 'salt' } } }) }), 10);
      }
      send(raw) {
        const msg = JSON.parse(raw);
        window.obsSent.push(msg);
        if (msg.op === 1)
          setTimeout(() => this.onmessage?.({ data: JSON.stringify(
            { op: 2, d: { negotiatedRpcVersion: 1 } }) }), 10);
        if (msg.op === 6)
          setTimeout(() => this.onmessage?.({ data: JSON.stringify({
            op: 7, d: { requestType: msg.d.requestType,
              requestId: msg.d.requestId,
              requestStatus: { result: true, code: 100 } } }) }), 10);
      }
      close() {}
    };
  });
  await page.goto(require('url').pathToFileURL(process.cwd() + '/ui/index.html').href);
  await page.waitForTimeout(1500);

  // backup: targets/paths stripped, restore writes keys
  const backup = await page.evaluate(() => {
    localStorage.setItem('touchdeck-buttons-v1-test', JSON.stringify({
      v: 1, ids: [], meta: { 0: { name: 'x',
        target: { key: 'k', path: 'C:' + '\\' + 'Users' + '\\me\\app.exe' } } } }));
    return window.DeckFeatures.collectBackup();
  });
  const backupText = JSON.stringify(backup);
  assert.ok(!backupText.includes('C:\\\\Users'), 'backup strips paths');
  assert.ok(!backupText.includes('secret'), 'backup has no password');
  assert.equal(backup.type, 'deckmonitor-backup');
  const restored = await page.evaluate(() => {
    localStorage.removeItem('touchdeck-layout-mode');
    const n = window.DeckFeatures.applyBackup({
      type: 'deckmonitor-backup',
      settings: { 'touchdeck-layout-mode': 'compact', 'evil-key': 'x' } });
    return [n, localStorage.getItem('touchdeck-layout-mode'),
      localStorage.getItem('evil-key')];
  });
  assert.deepEqual(restored, [1, 'compact', null], 'restore whitelist');

  // macro: action + volume + delay + obs scene, in order
  await page.evaluate(() => {
    window.DeckFeatures.saveMacros({ 0: [
      { type: 'volume', delta: 10 },
      { type: 'delay', ms: 50 },
      { type: 'obs', op: 'scene', scene: '게임 화면' },
      { type: 'action', id: 'youtube' }] });
    window.actions.length = 0;
  });
  const steps = await page.evaluate(() => window.DeckFeatures.runMacro(0));
  assert.equal(steps, 4);
  assert.equal(await page.evaluate(() => window.masterLevel), 60,
    'macro volume applied');
  const obsReq = await page.evaluate(() =>
    window.obsSent.find(m => m.op === 6));
  assert.equal(obsReq.d.requestType, 'SetCurrentProgramScene');
  assert.equal(obsReq.d.requestData.sceneName, '게임 화면');
  const identify = await page.evaluate(() =>
    window.obsSent.find(m => m.op === 1));
  assert.ok(identify.d.authentication, 'OBS auth sent');
  assert.ok(!JSON.stringify(identify).includes('secret-pw'),
    'OBS password not sent in plain text');
  assert.ok(await page.evaluate(() =>
    actions.some(([k, a]) => k === 'act' && a.id === 'youtube')),
    'macro action launched');

  // wizard: shows, skip marks done
  await page.evaluate(() => window.DeckFeatures.showWizard());
  await page.waitForTimeout(200);
  assert.ok(await page.locator('#wizard').isVisible(), 'wizard visible');
  await page.locator('#wizard button', { hasText: '건너뛰기' }).click();
  assert.equal(await page.evaluate(() =>
    localStorage.getItem('touchdeck-wizard-done')), '1');

  // diagnostics: no paths/password
  const diag = await page.evaluate(() =>
    window.DeckFeatures.collectDiagnostics());
  assert.equal(diag.type, 'deckmonitor-diagnostic');
  assert.ok(!JSON.stringify(diag).includes('secret-pw'));

  // settings rows exist
  for (const id of ['#pref-backup-export', '#pref-backup-import',
      '#pref-obs-url', '#pref-obs-save', '#pref-diagnostic', '#pref-wizard'])
    assert.equal(await page.locator(id).count(), 1, id + ' exists');

  assert.deepEqual(errors, [], 'page errors: ' + errors.join('; '));
  console.log('FEATURES OK');
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });

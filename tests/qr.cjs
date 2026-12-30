// Build tests/server, serve ui on localhost, set DM_TEST_URL and run node tests/qr.cjs [shotDir].
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const shotDir = process.argv[2] || '/tmp/dm-shots';
fs.mkdirSync(shotDir, { recursive: true });

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM });
  const page = await browser.newPage({ viewport: { width: 760, height: 560 }, hasTouch: true });
  const errors = [];
  page.on('pageerror', e => { console.log('PAGEERROR', e.message); errors.push(e); });
  const mock=JSON.parse(require("child_process").execFileSync("tests/server/target/debug/deckmonitor-flow",["--qr"],{input:"stop\n",encoding:"utf8"}));
  await page.addInitScript(mock => {
    localStorage.setItem('touchdeck-language','ko');
    localStorage.setItem('touchdeck-wizard-done','1');
    window.actions = [];
    window.winState = { fullscreen: true, width: 760, height: 560, x: 0, y: 0 };
    window.masterLevel = 68;
    let tick = 0;
    window.__TAURI__ = { core: {
      convertFileSrc: p => p,
      invoke: async (k, a) => {
        actions.push([k, a]);
        if(k==="companion_set_enabled") window.server=a.enabled; if(k==="companion_status"||k==="companion_set_enabled")return {port:47821,hosts:["192.168.1.10"],running:!!window.server,enabled:!!window.server,pairing:!!window.paired,connected:0};if(k==="companion_pairing"){window.paired=true;if(window.fail)throw Error("IP 주소 없음");return mock}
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
  },mock);
  await page.goto(process.env.DM_TEST_URL || require('url').pathToFileURL(process.cwd() + '/ui/index.html').href);
  await page.waitForTimeout(1600);

  page.setDefaultTimeout(6000);
  try{
    await page.evaluate(()=>document.querySelector('#settings').showModal());
    await page.click('#pref-mobile');
    await page.click('#compPair');
    await page.waitForTimeout(300);assert.equal(await page.innerText("#compError"),"");
    await page.waitForSelector('#compQr[open]');
    for(const [width,height] of [[760,560],[480,420],[1280,800]]){
      await page.setViewportSize({width,height});
      await page.waitForTimeout(300);
      const rect=await page.locator('#compQrCanvas').boundingBox();
      assert(rect.width>=200 && Math.abs(rect.width-rect.height)<1 && rect.y>=0 && rect.y+rect.height<=height);
      assert(await page.evaluate(()=>{const d=document.querySelector('#compQr');return d.scrollHeight<=d.clientHeight+1}));
      await page.screenshot({path:path.join(shotDir,'screen-'+width+'.png')});
      await page.locator('#compQrCanvas').screenshot({path:path.join(shotDir,'code-'+width+'.png')});
      console.log(width,rect);
    }
    await page.click('#compClose');
    await page.evaluate(()=>{window.fail=true});
    await page.click('#compPair');
    await page.waitForSelector('#compError:not(:empty)');
    assert.match(await page.innerText('#compError'),/IP/);
    await page.evaluate(()=>{window.fail=false});
    await page.click('#compPair');
    await page.waitForSelector('#compQr[open]');
    await page.evaluate(()=>{window.paired=false});
    await page.waitForSelector('#compQr',{state:'hidden'});
    assert.deepEqual(errors,[]);
    console.log('QR UI OK');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});

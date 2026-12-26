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
  try {
    await page.waitForSelector('#grid button.placed');
    for(const m of ['classic','g','h','i','compact']){
      await page.evaluate(id=>window.DeckLayouts.setMode(id),m);
      await page.waitForTimeout(350);
      const target=page.locator(m==='classic'?'#grid button.placed:visible':'.lx-root .lx-app:visible').first();
      await target.waitFor({timeout:4500});
      for(const skin of ['glass','light','oled']){
        await page.evaluate(id=>{
          document.querySelector('#skinPicker [data-choice='+id+']').click();
          for(const [key,value] of [['keyTransparency',40],['keyBlur',23]]){
            const i=document.getElementById(key);i.value=value;i.dispatchEvent(new Event('input'));
          }
        },skin);
        const read=()=>target.evaluate(el=>[getComputedStyle(el).backdropFilter,getComputedStyle(el,'::before').opacity,getComputedStyle(el).backgroundColor]);
        const values=await read();
        console.log(m,skin,values);
        assert.deepEqual(values,['blur(23px)','0.6','rgba(0, 0, 0, 0)']);
        if(skin==='light')await page.screenshot({path:path.join(shotDir,m+'-213.png')});
      }
      await page.evaluate(mode=>{
        localStorage.setItem(ModeDesign.key,JSON.stringify({[mode]:{tile:{blur:25,alpha:35}}}));ModeDesign.apply();
      },m);
      assert.deepEqual(await target.evaluate(el=>[getComputedStyle(el).backdropFilter,getComputedStyle(el,'::before').opacity]),['blur(10px)','0.35']);
      await page.evaluate(()=>{localStorage.removeItem(ModeDesign.key);ModeDesign.apply()});
    }
    for(const [width,height] of [[1792,1408],[1120,880],[960,600],[820,610],[640,480],[480,420]]){
      await page.setViewportSize({width,height});
      await page.evaluate(()=>DeckLayouts.openSwitcher());
      await page.waitForTimeout(200);
      const bounds=await page.evaluate(()=>{
        const card=document.querySelector('.lx-switcher-card'),grid=document.querySelector('.lx-switcher-grid');
        const c=card.getBoundingClientRect(),b=card.lastChild.getBoundingClientRect();
        return [c.top,c.bottom,b.bottom,card.scrollHeight-card.clientHeight,grid.scrollHeight-grid.clientHeight,grid.scrollWidth-grid.clientWidth];
      });
      console.log(width,height,bounds);
      assert(bounds[0]>=0&&bounds[1]<=height&&bounds[2]<bounds[1]&&bounds[3]<=1&&bounds[4]<=1&&bounds[5]<=1);
      await page.screenshot({path:path.join(shotDir,'switch-'+width+'.png')});
      await page.click('.lx-switcher-close');
    }
    assert.deepEqual(errors,[]);
    console.log('ALL LAYOUTS OK');
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});

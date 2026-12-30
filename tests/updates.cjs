// Use the native bridges' actual boundaries with synthetic, offline responses.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const fs=require('node:fs'), path=require('node:path');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
 try{
  for(const mobile of [false,true]){
   const errors=[];
   const page=await browser.newPage({locale:mobile?'en-US':'ko-KR',viewport:mobile?{width:360,height:740}:{width:960,height:700}});
   page.setDefaultTimeout(7000);
   page.on('pageerror',e=>errors.push(String(e)));
   await page.route('**/*',r=>{
    const u=new URL(r.request().url());
    const root=path.resolve(mobile&&!['/updates.js','/feedback.js'].includes(u.pathname)?'mobile/ui':'ui');
    const file=path.resolve(root,'.'+u.pathname);
    if(u.origin==='http://127.0.0.1:8217'&&file.startsWith(root+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile())return r.fulfill({path:file});
    return r.abort();
   });
   await page.addInitScript(mobile=>{
    window.requests=[];
    window.drafts=[];
    window.answer='available';
    localStorage.setItem('touchdeck-wizard-done','1');
    if(!mobile)localStorage.setItem('touchdeck-language','ko');
    const later=window.setTimeout;
    window.setTimeout=(fn,ms,...args)=>{
     if(ms===10000&&fn.name==='daily'){window.dailyCheck=fn;return 0;}
     return later(fn,ms,...args);
    };
    const update=async(action,v)=>{
     requests.push(action);
     const version=mobile?'0.5.3':'0.23.2';
     if(action!=='check'&&v!==version)throw 'stale';
     if(answer==='signature')throw answer;
     const state=action==='check'?answer:action==='download'?'ready':mobile?'permission':'restarting';
     return {state,version,size:2400500};
    };
    if(mobile){
     window.DeckNative={composeFeedback:(index,korean)=>{drafts.push([index,korean]);return index!==2},language:()=>'en',languageChoice:()=>'en',discover(){},vibrate(){},awake(){},display(){},
      updateRequest:(id,a,v)=>update(a,v).then(r=>deckUpdateResult(id,r,''),e=>deckUpdateResult(id,null,e))};
    }else{
     window.__TAURI__={core:{convertFileSrc:x=>x,invoke:async(k,a)=>{
      if(k==='compose_feedback'){drafts.push([a.index,a.korean]);if(a.index===2)throw Error('no client');}
      if(k==='update_request')return update(a.action,a.version);
      return null;
     }},event:{listen:async()=>{}}};
    }
   },mobile);
   const open=async()=>{
    if(mobile)await page.click('#scr-connect details.prefs summary');
    else{await page.click('#options');await page.click('#pref-updates');}
    await page.waitForSelector('#updateAction');
   };
   const invoke=()=>page.click('#updateAction');
   const results=()=>page.evaluate(()=>requests);
   await page.goto('http://127.0.0.1:8217/index.html');
   await open();
   assert.equal(await page.locator('#updates-auto').isChecked(),true);
   assert.equal(await page.locator('#updates-download').isChecked(),false);
   await page.uncheck('#updates-auto');
   await page.evaluate(()=>dailyCheck());
   assert.deepEqual(await results(),[]);
   await page.evaluate(()=>window.answer='signature');
   await invoke();
   assert.match(await page.innerText('#updateStatus'),/서명|signature/);
   await page.evaluate(()=>window.answer='current');await invoke();
   assert.match(await page.innerText('#updateStatus'),/최신|Up to date/);
   await page.check('#updates-auto');
   await page.check('#updates-download');
   await page.reload();await open();
   await page.evaluate(()=>dailyCheck());assert.deepEqual(await results(),[]);
   await page.evaluate(()=>{localStorage.setItem('deckmonitor.update.attempt','1');dailyCheck()});
   await page.waitForFunction(()=>document.querySelector('#updateStatus').textContent.match(/설치 준비|ready to install/));
   assert.deepEqual(await results(),['check','download']);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   if(mobile)await page.locator('#updateAction').scrollIntoViewIfNeeded();
   if(process.env.DM_UPDATE_SHOTS)await page.screenshot({path:path.join(process.env.DM_UPDATE_SHOTS,mobile?'phone.png':'windows.png')});
   if(!mobile){
    await page.setViewportSize({width:480,height:420});
    page.once('dialog',d=>d.dismiss());await invoke();
    assert.deepEqual(await results(),['check','download']);
    page.once('dialog',d=>d.accept());
   }
   await invoke();
   assert.deepEqual(await results(),['check','download','install']);
   if(mobile){
    assert.match(await page.innerText('#updateStatus'),/Allow installs/);
    await page.click('#demoBtn');await page.click('[data-nav="settings"]');
    await page.getByPlaceholder('Search settings').fill('update');
    await page.waitForSelector('#scr-settings #updateAction');
   }
   if(mobile)await page.getByPlaceholder('Search settings').fill('feedback');
   else {
    await page.setViewportSize({width:960,height:700});
    await page.click('#pref-feedback');
   }
   const topics=page.locator('.dmFeedback button');
   for(let i=0;i<3;i++)await topics.nth(i).click();
   assert.deepEqual(await page.evaluate(()=>drafts),[0,1,2].map(i=>[i,!mobile]));
   assert.match(await page.innerText('.dmFeedback [role=status]'),/DeckMonitor/);
   assert.deepEqual(errors,[]);
   console.log(mobile?'Android':'Windows','settings, daily checks, verification failure and install approval OK');
   await page.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});

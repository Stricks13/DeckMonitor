const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
const b=await chromium.launch({channel:'msedge',headless:true});
try{
const p=await b.newPage({viewport:{width:1463,height:914},hasTouch:true});
p.setDefaultTimeout(2500);
const errors=[];p.on('pageerror',e=>{console.log(e);errors.push(e)});
await p.addInitScript(()=>{window.actions=[];window.__TAURI__={core:{invoke:async(k,a)=>{if(k==='act')actions.push(a.id);
if(k==='login_start'){if(a.enabled!==null)window.login=a.enabled;return !!window.login}
if(k==='gpu_usage'){window.samples=(window.samples||0)+1;return window.missing?{}:{gpu:95,compute:95,gputemp:47,fan:704,gpuclock:3289,vram:15.31,vramtotal:15.87,vrampercent:96.45,gpuName:'RX 9070 XT'}}
if(k==='choose_target')return window.cancelPicker?null:{key:a.program?'11111111-1111-4111-8111-111111111111':'22222222-2222-4222-8222-222222222222',label:a.program?'음악 편집기':'작업 노트',icon:a.program?'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=':''};
if(k==='launch_target')actions.push(a.key);
if(k==='save_targets'&&a.keys.length)window.savedTargets=a.keys;
if(k==='usage')return {cpu:12,ram:24,used:11,total:48}}}}});
await p.addInitScript(()=>{window.deckWindowsLanguage='ko'});await p.goto(require('url').pathToFileURL(process.cwd()+'/ui/index.html').href);
await p.waitForTimeout(1300);
await p.screenshot({path:'docs/tide.jpg'});
assert.equal(await p.locator("body").getAttribute("data-mood"),"classic");
assert(await p.locator("#grid .placed").count()>0);
await p.click('#options');
await p.screenshot({path:'docs/preferences.jpg'});
for(const id of ['design','keys','general','wall']){
 await p.click('#pref-'+id);
 assert(await p.evaluate(()=>[...document.querySelectorAll('.prefRow small')].filter(n=>n.offsetHeight).every(n=>n.getBoundingClientRect().width>0&&n.scrollWidth<=n.clientWidth+1)));
 if(id==='general'){
   for(const state of ['false','true','false']){
     if(state==='true'||await p.getAttribute('#loginStart','aria-checked')==='true')await p.click('#loginStart');
     assert.equal(await p.getAttribute('#loginStart','aria-checked'),state);
   }
   await p.screenshot({path:'docs/startup.jpg'});
 }
 if(id==='wall')await p.screenshot({path:'docs/wall-settings.jpg'});
 if(id==='keys')await p.keyboard.press('Escape');
 assert(await p.isVisible('#pref-design'));
}
await p.click('#pref-gear');
await p.fill('#gear-fade','45');await p.fill('#gear-size','115');
await p.screenshot({path:'docs/gear.jpg'});
await p.click('#close');
await p.reload();
await p.waitForFunction(()=>getComputedStyle(document.querySelector('#options')).opacity==='0.55');
assert.equal(await p.locator('#options').evaluate(el=>getComputedStyle(el).opacity),'0.55');
await p.evaluate(()=>HomeLayout.save('desktop-v2',Widgets.preset()));
await p.reload();
const apply=async()=>{await p.click('#options');await p.click('#pref-design');await p.click('#applyDefault')};
await apply();
await p.click('#cancelHome');
assert.equal(await p.locator('body').getAttribute('data-mood'),'classic');
await apply();
await p.click('#canvasEdit .primary');
await p.reload();
assert.equal(await p.locator('body').getAttribute('data-mood'),'aqua');
assert.equal(await p.locator('#extra-meter0').count(),1);
assert.deepEqual(errors,[]);
}finally{await b.close()}
})();

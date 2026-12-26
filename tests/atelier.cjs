const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
const b=await chromium.launch({channel:'msedge',headless:true});
try{
const p=await b.newPage({viewport:{width:1463,height:914},hasTouch:true});
p.setDefaultTimeout(2500);
const errors=[];p.on('pageerror',e=>{console.log(e);errors.push(e)});
await p.addInitScript(()=>{window.actions=[];window.__TAURI__={core:{invoke:async(k,a)=>{if(k==='act')actions.push(a.id);
if(k==='gpu_usage'){window.samples=(window.samples||0)+1;return window.missing?{}:{gpu:95,compute:95,gputemp:47,fan:704,gpuclock:3289,vram:15.31,vramtotal:15.87,vrampercent:96.45,gpuName:'RX 9070 XT'}}
if(k==='choose_target')return window.cancelPicker?null:{key:a.program?'11111111-1111-4111-8111-111111111111':'22222222-2222-4222-8222-222222222222',label:a.program?'음악 편집기':'작업 노트',icon:a.program?'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=':''};
if(k==='launch_target')actions.push(a.key);
if(k==='save_targets'&&a.keys.length)window.savedTargets=a.keys;
if(k==='usage')return {cpu:12,ram:24,used:11,total:48}}}}});
await p.goto(require('url').pathToFileURL(process.cwd()+'/ui/index.html').href);
// Legacy saved layout must remain editable after upgrading.
await p.evaluate(()=>HomeLayout.save('desktop-v2',Widgets.preset()));await p.reload();
const click=s=>p.locator(s).click(),bar=t=>click('#canvasEdit button:text-is("'+t+'")');
const open=async()=>{await click('#options');await click('#pref-design');await click('#homeEdit')};
await click('#options');await click('#pref-design');await click('#scenes');await p.selectOption('#composition','vista');await p.selectOption('#homeDensity','80');
const shot=async name=>{await p.waitForTimeout(450);await p.screenshot({path:'docs/'+name+'.jpg',quality:93})};
await bar('저장');await p.reload();await p.waitForTimeout(1400);
assert.equal(await p.locator('body').getAttribute('data-mood'),'ember');
await shot('ember');
for(const name of ['luna','ink','ember']){
 await click('#options');await click('#pref-design');await click('#scenes');await p.selectOption('#theme',name);
 await bar('저장');await shot(name)
}
await open();await p.selectOption('#addWidget','meter');
await click('#designWidget');await p.selectOption('#widgetDesign select[name=meter]','gputemp');
await click('#widgetDesign summary');await p.fill('#widgetDesign input[name=opacity]','22');
await p.fill('#widgetDesign input[name=blur]','24');
await shot('surface');await click('#widgetDesign .apply');await bar('저장');
await p.reload();await p.waitForFunction(()=>document.querySelector('#extra-meter0 strong')?.textContent==='47°C');
assert.equal(await p.locator('#extra-meter0').evaluate(n=>getComputedStyle(n).backdropFilter),'blur(24px)');
await open();await p.selectOption('#addWidget','world');await p.selectOption('#addWidget','memo');
await click('#designWidget');await p.fill('#widgetDesign textarea','오늘의 일정');await click('#widgetDesign .apply');
await click('#deleteWidget');await bar('되돌리기');await bar('저장');
await p.reload();assert.equal(await p.locator('#extra-memo0 strong').textContent(),'오늘의 일정');
await open();for(const k of ['meter0','memo0','world0']){
 await p.selectOption('[aria-label="배치할 항목"]',k);await click('#deleteWidget')
}
await bar('저장');await p.reload();assert.equal(await p.locator('.extra').count(),0);
await p.locator('#grid [data-index="0"]').click({button:'right'});await click('#styles');
await click('.looks button:text-is("물리 키캡")');await p.check('.visualEnd input');
await shot('cap-editor');await click('.applyLook');await click('#commit');await p.reload();
await p.waitForTimeout(1250);assert.equal(await p.locator('#grid [data-finish=keycap]').count(),12);await shot('keycaps');
for(const [width,height] of [[2560,1600],[1120,700]]){
 await p.setViewportSize({width,height});
 for(const n of ['70','100']){
  await open();await p.selectOption('#homeDensity',n);await bar('저장');
  await p.waitForTimeout(500);await p.evaluate(()=>{
   for(const el of document.querySelectorAll('.placed:not(.absent),footer button,#profiles button')){
    const r=el.getBoundingClientRect();
    if(r.width<43.9||r.height<43.9||r.x<-.1||r.right>innerWidth+.1||r.bottom>innerHeight+.1)throw Error('bounds '+JSON.stringify(r)+' '+innerWidth+' '+el.outerHTML.slice(0,90))
   }
  });
 }
}
await open();await bar('이전 배치');await bar('저장');await p.reload();
assert.equal(await p.locator('body').getAttribute('data-mood'),'classic');
assert.equal(errors.length,0);console.log('PASS');
}finally{await b.close()}
})()

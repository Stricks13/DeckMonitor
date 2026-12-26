const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
const b=await chromium.launch({channel:'msedge',headless:true});
try{
const p=await b.newPage({viewport:{width:1463,height:914},hasTouch:true});
p.setDefaultTimeout(10000);
const errors=[];p.on('pageerror',e=>{console.log(e);errors.push(e)});
await p.addInitScript(()=>{window.deckWindowsLanguage='ko';localStorage.setItem('touchdeck-wizard-done','1');window.actions=[];window.__TAURI__={core:{invoke:async(k,a)=>{if(k==='act')actions.push(a.id);
if(k==='gpu_usage'){window.samples=(window.samples||0)+1;return window.missing?{}:{gpu:95,compute:95,gputemp:47,fan:704,gpuclock:3289,vram:15.31,vramtotal:15.87,vrampercent:96.45,gpuName:'RX 9070 XT'}}
if(k==='choose_target')return window.cancelPicker?null:{key:a.program?'11111111-1111-4111-8111-111111111111':'22222222-2222-4222-8222-222222222222',label:a.program?'음악 편집기':'작업 노트',icon:a.program?'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=':''};
if(k==='launch_target')actions.push(a.key);
if(k==='save_targets'&&a.keys.length)window.savedTargets=a.keys;
if(k==='usage')return {cpu:12,ram:24,used:11,total:48}}}}});
await p.goto(process.env.DM_TEST_URL || require('url').pathToFileURL(process.cwd()+'/ui/index.html').href);
await p.waitForTimeout(1000);
console.log(await p.evaluate(()=>[document.body.className,document.body.dataset.layout,document.querySelector('#grid button').className,document.querySelector('#skinPicker')?.innerText, getComputedStyle(document.querySelector('#grid button')).background.slice(0,130)]));
for(const s of ['glass','light','oled','original']){
 await p.click('#options');await p.click('#pref-design');await p.click('#skinPicker [data-choice='+s+']');
 await p.click('#close');await p.waitForTimeout(450);
 await p.screenshot({path:'/tmp/pc-'+s+'.png'});
}
await p.reload();await p.waitForTimeout(400);assert.equal(await p.evaluate(()=>document.body.dataset.skin),undefined);
assert.deepEqual(errors,[]);
}finally{await b.close()}
})();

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
await p.waitForSelector('#grid button.placed');
const failures=await p.evaluate(()=>{
 const fail=[],tile=document.querySelector('#grid button.placed');
 for(const skin of ['glass','light','oled']){
  document.querySelector('[data-choice='+skin+']').click();
  for(const v of [0,50,100]){
   const input=document.getElementById('keyTransparency');
   input.value=v;input.dispatchEvent(new Event('input'));
   const button=document.querySelector('#grid button.placed');
   const blur=document.querySelector('#keyBlur');
   blur.value=v*.3;blur.dispatchEvent(new Event('input'));
   if(getComputedStyle(button).backdropFilter!=='blur('+blur.value+'px)')fail.push([skin,'blur',blur.value,getComputedStyle(button).backdropFilter]);
   if(+getComputedStyle(button,'::before').opacity!==1-v/100||getComputedStyle(button).backgroundImage!=='none')fail.push(skin+v);
  }
 }
 for(const skin of ['keycap','oled','glass','plastic','flat','crystal']){
  for(const alpha of [0,50,100]){
   const t=document.querySelector('#grid button.placed');
   applyAppearance(t,{skin,alpha,blur:alpha*.3},skin);
   const css=getComputedStyle(t);
   if(css.backdropFilter!=='blur('+alpha*.3+'px)'||getComputedStyle(t,'::before').backdropFilter!=='none')fail.push([skin,alpha,css.backdropFilter]);
   if(+getComputedStyle(t,'::before').opacity!==1-alpha/100||css.opacity!=='1'||(alpha===100&&(css.backgroundImage!=='none'||css.backgroundColor!=='rgba(0, 0, 0, 0)'||css.boxShadow!=='none')))fail.push([skin,alpha,css.background,css.boxShadow]);
  }
 }
 return fail;
});
assert.deepEqual(failures,[]);await p.reload();assert.equal(await p.inputValue('#keyBlur'),'30');assert.equal(await p.inputValue('#keyTransparency'),'100');
assert.deepEqual(errors,[]);console.log("PC OPACITY OK");
}finally{await b.close()}
})();

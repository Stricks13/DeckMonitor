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
if(k==='audio_list'&&window.many)return {devices:Array.from({length:30},(_,i)=>({id:String(i),name:'출력 '+i})),sessions:Array.from({length:30},(_,i)=>({id:String(i),name:'앱 '+i,level:40,muted:false}))};
if(k==='audio_list')return {devices:[{name:'스피커',id:'sp',active:!window.sw},{name:'헤드폰',id:'hp',active:!!window.sw}],sessions:[{name:'브라우저',id:'b',level:70,muted:false},{name:'시스템 소리',id:'sys',level:25,muted:true}]};
if(k==='audio_set'||k==='audio_output'){actions.push(a);if(k==='audio_output')window.sw=true;return}
if(k==='extended')return {diskread:32.55,core0:17.2,netin:5};
if(k==='gpu_usage'){window.samples=(window.samples||0)+1;return window.missing?{}:{gpu:95,compute:95,gputemp:47,fan:704,gpuclock:3289,vram:15.31,vramtotal:15.87,vrampercent:96.45,gpuName:'RX 9070 XT'}}
if(k==='choose_target')return window.cancelPicker?null:{key:a.program?'11111111-1111-4111-8111-111111111111':'22222222-2222-4222-8222-222222222222',label:a.program?'음악 편집기':'작업 노트',icon:a.program?'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=':''};
if(k==='launch_target')actions.push(a.key);
if(k==='save_targets'&&a.keys.length)window.savedTargets=a.keys;
if(k==='usage')return {cpu:12,ram:24,used:11,total:48}}}}});
await p.goto(require('url').pathToFileURL(process.cwd()+'/ui/index.html').href);
const click=s=>p.click(s);
const settings=async id=>{await click('#options');await click('#pref-keys');await click(id)};
await settings('#edit');
await click('#palette [data-key=monitor]');
await click('#commit');
await click('#grid [data-index="0"]');
await p.waitForFunction(()=>document.querySelector('#monitorPanel')?.textContent.includes('32.55 MiB/s'));
const fits=async()=>{const sizes=await p.evaluate(()=>['#inlineDeck','#monitorPanel','.audioPage'].map(s=>document.querySelector(s)).filter(Boolean).map(n=>[n.id||n.className,n.scrollHeight-n.clientHeight,n.scrollWidth-n.clientWidth,getComputedStyle(n).backgroundColor]));for(const [id,h,w,bg] of sizes)assert(h<=1&&w<=1&&bg==='rgba(0, 0, 0, 0)',JSON.stringify(sizes))};
for(const [width,height] of [[2560,1600],[1120,700],[1463,914]]){
 await p.setViewportSize({width,height});await p.waitForTimeout(250);await fits();
}
assert.equal(await p.locator('#monitorPanel p').count(),0);
await p.screenshot({path:'docs/deckmonitor.jpg'});
await click('.moduleBar button');
await settings('#dockEdit');
await click('#dockEditor .slot:nth-child(5)');
await p.selectOption('#dockEditor select',{label:'바로가기 · 상세 모니터링'});
await click('#dockEditor .actions button:last-child');
await p.reload();
assert.equal(await p.title(),'DeckMonitor');
for(const language of ['ko','en']){
 await p.evaluate(lang=>localStorage.setItem('touchdeck-language',lang),language);
 await p.reload();
 const label=p.locator('#profiles button:nth-child(5) span');
 assert.equal(await label.textContent(),language==='en'?'System monitor':'상세 모니터링');
 for(const [width,height] of [[1120,700],[1280,800],[1463,914],[2560,1600]]){
  await p.setViewportSize({width,height});
  if(width===1463&&language==='ko'){await p.waitForTimeout(250);await p.screenshot({path:'docs/labels.jpg'})}
  await p.evaluate(lang=>{
   document.querySelector('#profiles button:nth-child(7) span').textContent=lang==='en'?'LongCustomButton':'사용자지정모니터링설정화면';

   document.querySelector('#profiles button:nth-child(6) span').textContent=lang==='en'?'System monitor':'상세 모니터링';
   document.querySelector('#grid button[data-index="3"] span').textContent=lang==='en'?'System monitor':'상세 모니터링';
  },language);
  await p.waitForTimeout(250);
  const bad=await p.evaluate(()=>[...document.querySelectorAll('#profiles button > span,#grid button > span')].filter(s=>{
   const b=s.parentElement.getBoundingClientRect(),r=s.getBoundingClientRect();
   return r.bottom>b.bottom+1||r.top<b.top-1||s.scrollHeight>s.clientHeight+1||s.scrollWidth>s.clientWidth+1;
  }).map(s=>[s.textContent,s.clientWidth,s.scrollWidth,s.clientHeight,s.scrollHeight]));
  assert.deepEqual(bad,[],language+width+JSON.stringify(bad));

 }
}
assert.deepEqual(errors,[]);
console.log('PASS');
}finally{await b.close()}
})();

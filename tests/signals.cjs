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
if(k==='extended'){
 const i=window.i=(window.i||0)+1;
 return {diskread:i===1?32.55:4+i%4*7,diskwrite:2+i%3,core0:17.2,netin:5+i%2,netout:1+i%4};
}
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
await click('.reading[data-sensor=gputemp]');
await click('[data-mode=ring]');
await p.fill('#warmAt','40');await p.locator('#warmAt').blur();
await p.fill('#hotAt','35');await p.locator('#hotAt').blur();
assert((await p.innerText('#signalMsg')).includes('150'));
await p.fill('#hotAt','78');await p.locator('#hotAt').blur();
await p.screenshot({path:'docs/signals15.jpg'});
await click('#close');
await p.waitForFunction(()=>document.querySelector('[data-sensor=gputemp]').style.getPropertyValue('--signal')==='#ffc476');
for(const [width,height] of [[1120,700],[2560,1600],[1463,914]]){
 await p.setViewportSize({width,height});await p.waitForTimeout(300);await fits();
}
await p.waitForSelector('.reading[data-sensor=diskread] svg path',{state:'attached'});
await p.screenshot({path:'docs/monitor15.jpg'});
await p.reload();await click('#options');await click('#pref-signals');
await p.selectOption('#signalKey','gputemp');assert.equal(await p.inputValue('#warmAt'),'40');
await click('#clearMedia');await click('#clearDock');await p.reload();
assert(!await p.evaluate(()=>document.body.classList.contains('clearDock')));
assert.deepEqual(errors,[]);console.log('PASS')
}finally{await b.close()}
})();

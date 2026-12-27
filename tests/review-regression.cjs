// Run from DeckMonitor source root with Node + Playwright. All requests are intercepted.
// Hooks observe synthetic data only. No actual PC actions, file imports or network access.
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict');
const result={errors:[]};
async function load(p,folder) {
 p.on('pageerror',err=>result.errors.push(String(err)));
 const origin='http://127.0.0.1:8217/';
 await p.route('**/*',r=>{
   const u=new URL(r.request().url()),file=path.resolve(folder,'.'+u.pathname);
   if(u.origin+'/'===origin&&file.startsWith(path.resolve(folder)+'/')&&fs.existsSync(file)&&fs.statSync(file).isFile())return r.fulfill({path:file});
   return r.abort()
 });
 await p.goto(origin+'index.html');
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM||undefined});
 try{
 const page=await browser.newPage({locale:'ko-KR',viewport:{width:1600,height:1000}});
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
        if(k==='companion_status')return {enabled:true,running:true,hosts:[],connected:0,port:47821,
          devices:['first','second'].map(id=>({name:'DeckMonitor Android',id,connected:false,secure:true}))};
        if(k==='obs_config_get')return {url:'ws://127.0.0.1:4455'};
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
 await load(page,'ui');
 await page.waitForSelector('#grid button.placed');
 result.pc=await page.evaluate(async()=>{
  const a={},F=DeckFeatures,wait=ms=>new Promise(r=>setTimeout(r,ms));
  const initial=F.collectBackup(), key=ModeDesign.key;
  const s=DeckLayouts.capturePresetSettings();
  localStorage.setItem(key,JSON.stringify({classic:{tile:{alpha:73,blur:77}}}));
  ModeDesign.apply();
  DeckLayouts.applyPreset({name:'baseline',settings:s});
  a.preset={captured:Object.hasOwn(s,key),after:JSON.parse(localStorage.getItem(key))};
  editor.start(0);$('macroType').value='delay';$('macroType').onchange();$('macroAdd').click();
  await $('discard').onclick();
  a.cancel={closed:$('studio').hidden,steps:F.loadMacros()[0]};
  F.saveMacros({0:[{type:'delay',ms:500}]});
  editor.start(0);$('macroAdd').click();$('undo').click();
  a.undo=editor.macroSteps()[0].length;await $('discard').onclick();
  const first=layout[0];
  editor.start(0);$('swap').click();editor.select(1);await $('commit').onclick();
  a.swap={first,after:layout.slice(0,2),macroSlots:Object.keys(F.loadMacros())};
  editor.start(0);window.confirm=()=>true;$("resetKeys").click();await $('commit').onclick();
  a.reset={buttons:layout.slice(0,2),macroSlots:Object.keys(F.loadMacros())};
  F.saveMacros({0:[{type:'delay',ms:100}]});
  F.applyBackup(JSON.parse(JSON.stringify(initial)));
  a.restore={hasMacroInBackup:Object.keys(initial.settings).some(k=>k.startsWith('touchdeck-macros')),macroAfter:Object.keys(F.loadMacros())};
  F.saveMacros({});
  const slots=DockStore.defaults();
  slots[0].label='My home';slots[4]={kind:'target',label:'Viewer',target:{label:'Viewer',program:true,key:crypto.randomUUID()}};
  await DockStore.save(slots);
  const b=F.collectBackup();
  a.dock={before:DockStore.load().map(x=>x.label)};
  F.applyBackup(JSON.parse(JSON.stringify(b)));a.dock.after=DockStore.load().map(x=>x.label);a.dock.cleared=DockStore.load()[4].kind;
  const ids=layout.slice();ids.splice(0,4,'monitor','mixer','outputs','dim');
  window.saveProfile.call(null,{});ButtonStore.write(currentProfile(),ids,{});window.dispatchEvent(new Event('deck-changed'));
  await wait(550);
  const pub=actions.filter(x=>x[0]==='companion_publish').at(-1)[1];
  a.remote=pub.deck.folders[0].buttons.slice(0,4).map(b=>[b.label,b.localOnly,pub.actions[b.id]?.action]);
  a.modules=Object.keys(DeckModules.labels());
  const normal=layout.slice();normal[0]='steam';
  ButtonStore.write(currentProfile(),normal,{0:{name:'Viewer',target:slots[4].target}});
  const copy=F.collectBackup();F.applyBackup(JSON.parse(JSON.stringify(copy)));
  const t=ButtonStore.read(currentProfile());
  const restored=Widgets.resolve(t.ids[0],t.meta[0]);
  a.shortcut={name:restored.title,action:restored.action,hasTarget:!!restored.target};
  F.saveMacros({1:[{type:'action',id:'dim'}]});
  await F.runMacro(1);
  a.macroNight={requested:actions.filter(x=>x[0]==='act').at(-1),night:document.body.classList.contains('dim')};
  if(a.macroNight.night)toggleDim();
  const realWS=window.WebSocket;
  window.WebSocket=class{constructor(){queueMicrotask(()=>this.onerror())}close(){}};
  F.saveMacros({1:[{type:'obs',op:'scene',scene:'test'},{type:'action',id:'calc'}]});
  actions.length=0;
  await F.runMacro(1);
  a.obsFailure={message:$('toast').textContent,afterFailure:actions.filter(x=>x[0]==='act')};
  window.WebSocket=realWS;
  F.saveMacros({});
  localStorage.setItem('touchdeck-wizard-done','1');
  return a;
 });
 await page.reload();
 await page.waitForSelector('#grid button.placed');
 result.pc.afterReload=await page.evaluate(()=>{
   const tile=document.querySelector('#grid [data-index="0"]');
   const title=tile.innerText;
   actions.length=0;tile.click();
   return {title,requested:actions.filter(x=>['act','launch_target'].includes(x[0])),dock:DockStore.load().map(x=>x.label),deviceRows:[...document.querySelectorAll('#compDevices .prefRow')].map(x=>x.textContent)};
 });
 result.settings=[];
 for(const [width,height] of [[1120,700],[780,500],[480,420]]){
   await page.setViewportSize({width,height});
   result.settings.push(await page.evaluate(async()=>{
     $('options').click();await new Promise(r=>setTimeout(r,100));
     const d=$('settings'),find=d.querySelector('.prefSearch');
     const a={width:innerWidth,open:d.open,first:d.querySelector('.menu button').id,overflow:[],results:{}};
     for(const k of ['design','keys','mobile','gear','wall','signals','general','presets']){
       PrefHub.show(k);
       const pane=PrefHub.panel(k);
       if(pane.scrollWidth>pane.clientWidth+2)a.overflow.push([k,pane.scrollWidth-pane.clientWidth]);
     }
     for(const q of ['QR','백업','투명도','흐림','시계','프리셋','매크로','음량','야간 모드']){
        find.value=q;find.oninput();
        a.results[q]=Array.from(d.querySelectorAll('.prefNav .prefEntry:not([hidden])'),e=>e.id);
     }
     d.close();return a
   }));
 }
 await page.close();
 const p=await browser.newPage({locale:'ko-KR',viewport:{width:390,height:844}});
 await p.addInitScript(()=>{
   window.sent=[]; window.connects=[];
   const saved={id:"A",pin:"a".repeat(64),token:"b".repeat(64),host:"192.168.25.18",port:47821,name:"A",mac:"02:00:00:00:00:01"};
   localStorage.setItem("dm.pcs",JSON.stringify([saved,{...saved,id:"B",host:"192.168.25.20",name:"B"}]));
   localStorage.setItem("dm.last",JSON.stringify(saved.id));
   window.DeckNative={wake:mac=>window.woke=mac,open:(id)=>connects.push(id),send:(id,v)=>sent.push(JSON.parse(v)),awake(){},authorize(){},discover(){},disconnect(){},vibrate(){},wifi:()=>true};
   window.msg=(id,type,payload)=>deckEvent("message",id,JSON.stringify({type,payload}));
 });
 await load(p,'mobile/ui');
 await p.waitForFunction(()=>connects.length===1);
 result.mobile=await p.evaluate(async()=>{
   const z={},visible=s=>$(s).getClientRects().length>0,wait=ms=>new Promise(r=>setTimeout(r,ms));
   prefs.idle=30;save();
   deckEvent('close',1,'NET-02A');
   z.coldStart={saved:pcs.length,hasMac:!!pcs[0].mac,connectVisible:visible('#scr-connect'),wolVisible:visible("#pcList .pcActions button"),settingsVisible:visible('[data-nav=settings]'),manual:$('#manual').open,idleBlocked:idleBlocked()};
   $('#pcList .pcActions button').click();z.woke=window.woke===pcs[0].mac;
   $('#retryStop').click();z.afterStop={manual:$('#manual').open,idleBlocked:idleBlocked()};
   lastTouch=performance.now()-31000;checkIdle();
   z.afterStop.idle31Seconds=clockOn();
   $('#manual').open=false;checkIdle();z.afterManualClose=clockOn();switchClock(false);
   function online(pc){
    connect(pc);const id=ws.id;
    deckEvent('open',id,'');msg(id,'hello',{pcId:pc.id,name:pc.name});
    msg(id,'deck.snapshot',{folders:[{id:'a',name:'Home',buttons:[{id:'a:1:files',stableId:'a:key:files',label:'Files',kind:'launch'}]},{id:'b',name:'Work',buttons:[]}]});
   }
   online(pcs[0]);
   show('settings');
   $('#pcProfile').click();const c=$('#pref-accent');c.value='#f33080';c.dispatchEvent(new Event('input'));
   z.profile={a:prefsKey,follow:settings.followTheme,accent:prefs.accent};
   online(pcs.find(x=>x.id==='B'));
   z.profile.b={key:prefsKey,follow:settings.followTheme,accent:prefs.accent};
   show('detail');
   const snapshot={master:.51,apps:[{sessionId:'one',name:'One',level:.65}],outputs:[{deviceId:'sp',name:'Speaker',active:true},{deviceId:'hp',name:'Headset',active:false}]};
   msg(ws.id,'audio.snapshot',snapshot);
   const slider=$('#appVols input');slider.focus();
   z.focus={before:document.activeElement===slider};
   msg(ws.id,'audio.changed',snapshot);
   z.focus.after=document.activeElement===$('#appVols input');z.focus.connected=slider.isConnected;
   onMasterVol(37);await wait(95);
   handleMessage({id:sent.at(-1).id,type:'audio.changed',payload:{master:.37}});msg(ws.id,'audio.changed',{master:.16});
   z.master={server:16,shown:$('#masterVol').value,pending:awaitingVolume.size};
   $('#outputs button:last-child').click();
   handleMessage({type:'error',id:sent.at(-1).id,payload:{message:'device unavailable'}});
   z.output={actual:'Speaker',shown:$('#outputs .on').textContent};
   msg(ws.id,'sensors.changed',{network:[3,2],foreground:'A.exe',battery:87});
   const fromA=$('#rates').textContent;
   online(pcs.find(x=>x.id==='A'));show('detail');
   z.telemetry={previous:fromA,nextBeforeFirstSample:$('#rates').textContent,foreground:$('#foreground').textContent};
   show('deck');$('#folderTabs button:last-child').click();
   const before=$('#folderTabs .on').textContent;
   msg(ws.id,'deck.changed',{folders:[{id:'b',name:'Work',buttons:[]},{id:'a',name:'Home',buttons:[]}]});
   z.folder={before,after:$('#folderTabs .on').textContent};
   show('settings');const id=ws.id;
   deckEvent('close',id,'NET-02A');
   retrySaved(currentPc);const n=ws.id;
   deckEvent('open',n,'');msg(n,'hello',{pcId:currentPc.id,name:'A'});
   msg(n,'deck.snapshot',{folders:[{id:'b',name:'Work',buttons:[]}]});
   z.reconnect={before:'settings',after:$('.screen.on').id};
   show('settings');
   const oldBg={kind:'image',fileName:'wall.png',sha256:'mock',sizeBytes:1500};
   msg(n,'background.changed',oldBg);
   window.fetch=async()=>{throw Error('simulated offline')};
   await $('#modalYes').onclick();
   z.wall={error:$('#toast').textContent,savedAsAsked:settings.bgAskedFor===oldBg.sha256};
   msg(n,'background.changed',oldBg);
   z.wall.reprompt=$("#modal").classList.contains("on");$("#modalNo").click();
   prefs.tiles={'a:1:files':'music'};prefs.portrait.wide=['a:1:files'];save();
   const stored=JSON.stringify({format:'deck-1',prefs,follow:true});
   msg(n,'deck.changed',{folders:[{id:'a',name:'Home',buttons:[{id:'a:1:files',stableId:'a:key:files',label:'Files',kind:'launch'}]}]});
   z.oldLayout={now:layout().wide.slice(),saved:store.get(prefsKey,{}).portrait.wide};
   const confirmOld=window.confirm;window.confirm=()=>true;
   await $('#filePrefs').onchange({target:{files:[new File([stored],'settings.json')]}});
   window.confirm=confirmOld;
   z.oldLayout.afterImport={wide:layout().wide.slice(),rendered:$('.tile').style.gridColumn,currentId:$('.tile').dataset.id};
   msg(n,'deck.changed',{folders:[{id:'a',name:'Home',buttons:[{id:'a:1:files',stableId:'a:key:files',label:'Files',kind:'launch'}]}]});
   z.oldLayout.afterSnapshot=$('.tile').style.gridColumn;

   show('deck');$('#edit').click();show('settings');online(pcs.find(x=>x.id==='B'));
   $('#buttonGrid button').click();z.editingAfterSwitch={editing,sheet:sheet.open,blocksClock:idleBlocked()};
   if(sheet.open)sheet.close();if(editing)$('#edit').click();
   const a=pcs.find(x=>x.id==='A');
   z.repair={macBefore:!!a.mac};
   $('#addPcBtn').click();
   pairFromQr(JSON.stringify({type:'deckmonitor-pairing',version:1,pcId:a.id,name:a.name,hosts:[a.host],port:a.port,tlsSha256:a.pin,pairingCode:'1'.repeat(64)}));
   const q=ws.id;deckEvent('open',q,'');msg(q,'paired',{token:'2'.repeat(64)});msg(q,'hello',{pcId:'A',name:'A'});
   msg(q,'deck.snapshot',{folders:[{name:'Home',buttons:[]}]});
   const prevSolid=solidWall;
   window.confirm=()=>true;
   requestWall();msg(q,'background.changed',{kind:'solid',color:'#294762'});
   for(let i=0;i<40&&solidWall!=='#294762';i++)await wait(50);
   z.solid=solidWall==='#294762';window.confirm=confirmOld;
   await setWall(prevSolid?{solid:prevSolid}:null);
   z.repair.macAfter=!!pcs.find(x=>x.id==='A').mac;
   z.repair.macPersisted=!!store.get('pcs',[]).find(x=>x.id==='A').mac;
   prefs.idle=30;lastTouch=performance.now()-31000;
   checkIdle();z.idleOnline=clockOn();switchClock(false);
   show('settings');
   const search=$('.findSettings input');z.search={};
   for(const q of ['테마','볼륨','시계','백업','흐림','투명도','QR','WOL','매크로']){
     search.value=q;search.oninput();z.search[q]=Array.from(document.querySelectorAll('#scr-settings details:not([hidden]) summary'),x=>x.textContent.trim())
   }
   search.value='qr';search.oninput();z.qrFound=visible('#addPcBtn');
   search.value='';search.oninput();
   stop();
   return z;
 });
 result.sizes=[];
 await p.evaluate(()=>{$('#demoBtn').click();clearInterval(demoTimer);prefs.idle=0});
 for(const [width,height] of [[320,568],[390,844],[568,320],[844,390],[600,960]]){
   await p.setViewportSize({width,height});await p.waitForTimeout(155);
   result.sizes.push(await p.evaluate(()=>{
     show('deck');refresh();
     const r=s=>$(s).getBoundingClientRect(),g=$('#buttonGrid');
     const a={width:innerWidth,height:innerHeight,gridHeight:g.clientHeight,gridOverflowX:g.scrollWidth-g.clientWidth,navBottom:r('#mainNav').bottom};
     show('settings');for(const el of document.querySelectorAll('#scr-settings details'))el.open=true;
     const scroll=$('#scr-settings .scroll');a.settingsOverflowX=scroll.scrollWidth-scroll.clientWidth;
     prefs.clockSize=145;switchClock(true);const t=r('#clockTime');
     a.clockClipped=t.left<0||t.right>innerWidth||t.bottom>innerHeight||t.top<0;
     switchClock(false);return a;
   }));
 }
 const en=await browser.newPage({locale:'en-US',viewport:{width:390,height:844}});
 await load(en,'mobile/ui');
 result.english=await en.evaluate(()=>{
   $('#demoBtn').click();clearInterval(demoTimer);
   const before=$('#mediaTitle').textContent;
   handleMessage({type:'media.snapshot',payload:{playing:false,title:'재생 대기 중',artist:''}});
   return {before,after:$('#mediaTitle').textContent};
 });
 const {pc,mobile:m}=result;
 assert.deepEqual(result.errors,[]);
 assert.equal(pc.cancel.steps,undefined);assert.equal(pc.undo,1);
 assert.deepEqual(pc.swap.macroSlots,['1']);assert.deepEqual(pc.reset.macroSlots,[]);
 assert.deepEqual(pc.restore.macroAfter,[]);assert.deepEqual(pc.preset.after,{});
 assert.equal(pc.dock.after[0],'My home');assert.equal(pc.dock.cleared,'empty');
 assert.equal(pc.shortcut.action,null);assert.deepEqual(pc.afterReload.requested,[]);
 assert.equal(new Set(pc.afterReload.deviceRows).size,2);
 assert(pc.remote.every(([,local,action])=>local&&!action));
 assert(pc.macroNight.night&&!pc.macroNight.requested);
 assert(pc.obsFailure.message.includes('1/2'));assert.deepEqual(pc.obsFailure.afterFailure,[]);
 for(const size of result.settings){
   assert.deepEqual(size.overflow,[]);assert(size.results['매크로'].includes('pref-keys'));
 }
 assert(m.coldStart.wolVisible&&m.woke&&!m.coldStart.idleBlocked);
 assert(m.afterStop.idle31Seconds&&m.idleOnline);
 assert(!m.profile.follow&&m.profile.b.follow);
 assert(m.focus.before&&m.focus.after&&m.focus.connected);
 assert.deepEqual(m.master,{server:16,shown:'16',pending:0});
 assert(m.output.shown.includes('Speaker'));
 assert.equal(m.telemetry.nextBeforeFirstSample,'');assert.equal(m.telemetry.foreground,'');
 assert.deepEqual(m.folder,{before:'Work',after:'Work'});
 assert.equal(m.reconnect.after,'scr-settings');
 assert(!m.wall.savedAsAsked&&m.wall.reprompt&&m.solid);
 assert.equal(m.oldLayout.afterImport.rendered,'span 2');
 assert(!m.editingAfterSwitch.sheet&&!m.editingAfterSwitch.blocksClock);
 assert(m.repair.macPersisted&&m.qrFound);
 assert.equal(result.english.before,result.english.after);
 for(const size of result.sizes)assert(!size.clockClipped&&!size.gridOverflowX&&!size.settingsOverflowX);
 console.log('Desktop and mobile review regressions passed');
 }finally{await browser.close();if(process.env.DM_REPORT)fs.writeFileSync(process.env.DM_REPORT,JSON.stringify(result,null,2))}
})().catch(e=>{console.error(e);process.exitCode=1})

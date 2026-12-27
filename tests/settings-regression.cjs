// Run from the repository root. Only fixtures on a loopback server are used.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const server=require('node:http').createServer((req,res)=>{
 const file=path.resolve('.'+req.url.split('?')[0]);
 if(!['ui','mobile/ui'].some(d=>file.startsWith(path.resolve(d)+path.sep))||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404).end();return}
 res.setHeader('Content-Type',({'.js':'text/javascript','.html':'text/html','.css':'text/css','.mp4':'video/mp4'})[path.extname(file)]||'application/octet-stream');
 fs.createReadStream(file).pipe(res);
});
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
 try{
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
  const url='http://127.0.0.1:'+server.address().port;
  const errors=[];
  const pc=await browser.newPage({locale:'ko-KR',viewport:{width:1120,height:700}});
  pc.on('pageerror',e=>errors.push(e.message));
  await pc.addInitScript(()=>{
    window.__TAURI__={core:{convertFileSrc:x=>x,invoke:async k=>k==='usage'?{cpu:12,ram:30,used:3,total:10}:k==='companion_status'?{running:false,enabled:false,port:47821,devices:[]}:null}};
  });
  await pc.goto(url+'/ui/index.html');await pc.click('#options');
  await pc.waitForSelector('#skinPicker');
  await pc.fill('.prefSearch','흐림');await pc.click('#pref-design');
  await pc.click('[data-choice=light]');
  const state=await pc.evaluate(()=>{
    for(const [id,value] of [['keyTransparency',37],['keyBlur',21]]){
      const el=document.getElementById(id);el.value=value;el.dispatchEvent(new Event('input'));
    }
    const backup=DeckFeatures.collectBackup(),settings=DeckLayouts.capturePresetSettings();
    document.querySelector('[data-choice=oled]').click();
    DeckLayouts.applyPreset({name:'fixture',settings});
    const keys=['dm.homeSkin','dm.keyTransparency','dm.keyBlur'];
    return [backup.appVersion,...[settings,backup.settings,localStorage].map(v=>keys.map(k=>String(v[k]))),document.body.dataset.skin];
  });
  const style=['light','63','21'];
  assert.deepEqual(state,[require('../package.json').version,style,style,style,'light']);
  for(const [width,height] of [[1120,700],[480,420]]){
    await pc.setViewportSize({width,height});await pc.waitForTimeout(300);
    assert(await pc.evaluate(()=>{const r=document.getElementById('close').getBoundingClientRect();return r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight}));
    if(process.env.SHOTS)await pc.screenshot({path:path.join(process.env.SHOTS,'settings-'+width+'.png')});
  }
  await pc.close();
  const m=await browser.newPage({locale:'ko-KR',viewport:{width:390,height:844}});
  m.on('pageerror',e=>errors.push(e.message));
  await m.goto(url+'/mobile/ui/index.html');await m.click('#demoBtn');
  assert.equal(await m.locator('button.tile').count(),12);
  await m.click('[data-nav=settings]');
  if(process.env.SHOTS)await m.screenshot({path:path.join(process.env.SHOTS,'settings-mobile.png')});
  await m.click('.shortcuts button:nth-child(2)');
  if(process.env.SHOTS)await m.screenshot({path:path.join(process.env.SHOTS,'style-mobile.png')});
  const result=await m.evaluate(async()=>{
   clearInterval(demoTimer);demo=false;ready=true;
   const events=[];ws={readyState:1,send:s=>{const q=JSON.parse(s);if(q.type.startsWith('audio.'))events.push([q.payload.sessionId||'master',q.payload.level])}};
   pcs=[{id:'A',host:'192.168.1.2',port:47821},{id:'B',host:'192.168.1.2',port:47822}];currentPc=pcs[1];
   storeMac('AA:BB:CC:DD:EE:FF');
   const saved=store.get('pcs').map(p=>[p.id,p.mac||null]);
   audio.apps=[{sessionId:'1',level:.6,name:'A'},{sessionId:'2',level:.4,name:'B'}];renderAudio();
   const [a,b]=document.querySelectorAll('#appVols input');
   a.value=14;a.oninput();a.value=23;a.oninput();b.value=42;b.oninput();onMasterVol(37);
   await new Promise(ok=>setTimeout(ok,100));renderAudio();
   history.gpu=[];for(const usage of [55,null,54]){sensors={gpu:{usage}};renderSensors()}
   const old=prefs.blur,file=new File([JSON.stringify({format:'deck-1',prefs:{...prefs,blur:29},follow:true})],'backup.json');
   window.confirm=()=>true;
   const set=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==='dm.settings')throw Error('full');set.call(this,k,v)};
   await $('#filePrefs').onchange({target:{files:[file]}});
   Storage.prototype.setItem=set;
   return [saved,events,$('#appVols input').value,history.gpu,old===prefs.blur,$('#toast').textContent.startsWith('저장 실패')];
  });
  assert.deepEqual(result,[[['A',null],['B','AA:BB:CC:DD:EE:FF']],[['1',.23],['2',.42],['master',.37]],'23',[55,null,54],true,true]);
  assert.deepEqual(errors,[]);console.log('Settings, profiles, volume, restore and missing data OK');
 }finally{server.close();await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

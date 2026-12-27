const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM});
 try{
 const p=await browser.newPage({locale:"ko-KR",hasTouch:true,viewport:{width:390,height:844}});
 const errors=[];p.on("pageerror",e=>errors.push(e.message));
 await p.addInitScript(()=>{
   window.sent=[];
   window.DeckNative={open:id=>window.sid=id,send:(id,v)=>sent.push(JSON.parse(v)),disconnect(){},authorize(){},vibrate(){},discover(){},awake(){},scan(){deckEvent("notice",0,"권한이 필요해요")}};
 });
 await p.goto('http://127.0.0.1:8179/');
 await p.waitForTimeout(400);assert.deepEqual(errors,[]);
 await p.click('#qrBtn');assert.match(await p.innerText('#toast'),/권한/);
 await p.click('#demoBtn');await p.waitForSelector('.tile',{timeout:2500});
 await p.waitForTimeout(2500);
 for(const [w,h] of [[320,568],[390,844],[844,390],[640,360],[1024,768],[800,1280]]){
    await p.setViewportSize({width:w,height:h});
    await p.waitForTimeout(150);
    const bounds=await p.evaluate(()=>['#buttonGrid','.playbar','#mainNav','.sensorline'].map(q=>{
      const el=document.querySelector(q),r=el.getBoundingClientRect();
      return [q,r.height,r.right,r.bottom,el.scrollWidth-el.clientWidth];
    }));
    console.log(w,h,bounds[0]);for(const [id,height,x,y,overflow] of bounds)assert(height>30&&x<=w+1&&y<=h+1&&overflow<3,JSON.stringify(bounds));
    if(w===390||w===844)await p.screenshot({path:'/tmp/mobile'+w+'.png'});
 }
 await p.click('[data-nav=settings]');await p.click('#clockBtn');await p.click('#clockScreen');await p.click('#addPcBtn');
 await p.evaluate(()=>{
   const q={type:"deckmonitor-pairing",version:1,pcId:"pc1",hosts:["192.168.0.15"],port:47821,pairingCode:"a".repeat(64),tlsSha256:"b".repeat(64)};
   window.testQr=()=>pairFromQr(JSON.stringify(q));testQr();deckEvent("open",sid,"");
 });
 assert(await p.isVisible('#scr-connect'));assert.equal(await p.evaluate(()=>sent[0].type),'auth');
 await p.evaluate(()=>deckEvent("message",sid,JSON.stringify({type:"error",payload:{message:"새 QR"}})));
 assert(await p.isVisible('#scr-connect'));
 await p.evaluate(()=>{
   testQr();deckEvent("open",sid,"");
   const msg=(type,payload)=>deckEvent("message",sid,JSON.stringify({type,payload}));
   msg("paired",{token:"c".repeat(64)});msg("hello",{name:"Test"});
   msg("deck.snapshot",{folders:[{name:"Test",buttons:[{id:"one",label:'<img src=x onerror=alert(1)>'}]}]});
   msg("sensors.changed",{cpu:{usage:33}});
 });
 assert.equal(await p.locator('.tile img').count(),0);
 assert.equal(await p.innerText('#sCpu'),'33%');
 await p.click('.tile');await p.click('[data-media="media.prev"]');
 assert.deepEqual(await p.evaluate(()=>sent.filter(m=>m.type!=='ping').slice(-2).map(m=>m.type)),['button.press','media.prev']);
 await p.evaluate(()=>deckEvent("close",sid,"lost"));await p.waitForTimeout(1200);
 assert.equal(await p.evaluate(()=>sid),3);
 assert.deepEqual(errors,[]);console.log('MOBILE OK');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});

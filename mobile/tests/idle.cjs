const {chromium}=require("playwright"),assert=require("node:assert/strict");
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM,headless:true});
 const errors=[];
 try{
 async function scenario(connected){
   const p=await browser.newPage({locale:"ko-KR",viewport:{width:390,height:844},hasTouch:true});
   p.on("pageerror",e=>errors.push(e.message));
   p.setDefaultTimeout(6000);
   await p.addInitScript(()=>{
     window.DeckNative={open(){},send(){},disconnect(){},authorize(){},awake(){},vibrate(){},discover(){}};
   });
   await p.goto("http://127.0.0.1:8179/");
   if(connected){
     await p.click("#manual summary");
     await p.evaluate(()=>{
       connect({id:"pc1",host:"192.168.1.10",port:47821,pin:"a".repeat(64),token:"b".repeat(64)});
       deckEvent("open",1,"");
       const msg=(type,payload)=>deckEvent("message",1,JSON.stringify({type,payload}));
       msg("hello",{name:"Test",pcId:"pc1"});
       msg("deck.snapshot",{folders:[{name:"Test",buttons:[]}]});
       setInterval(()=>msg("sensors.changed",{cpu:{usage:33}}),1000);
     });
     assert.equal(await p.evaluate(()=>$("#manual").open),false);
   }else await p.click("#demoBtn");
   await p.click("[data-nav=settings]");
   await p.evaluate(()=>$("#pref-idle").closest("details").open=true);
   await p.focus("#pref-idle");await p.selectOption("#pref-idle","30");
   if(connected){
     await p.click("[data-nav=deck]");
     await p.evaluate(()=>$("#manual").open=true);
   }else assert(await p.evaluate(()=>document.activeElement===$("#pref-idle")));
   const start=Date.now();
   await p.waitForSelector("#clockScreen.on",{timeout:35000});
   const elapsed=Date.now()-start;
   assert(elapsed>=29000&&elapsed<35000);
   console.log(connected?"connected":"settings",elapsed,"ms");
   await p.click("#clockScreen");
   assert(!await p.isVisible("#clockScreen"));
   await p.evaluate(()=>{lastTouch=performance.now()-31000;document.dispatchEvent(new Event("pointerdown"));tick()});
   assert(!await p.isVisible("#clockScreen"));
   await p.evaluate(()=>{prefs.idle=0;lastTouch=performance.now()-31000;tick()});
   assert(!await p.isVisible("#clockScreen"));
   await p.close();
 }
 await Promise.all([scenario(false),scenario(true)]);
 assert.deepEqual(errors,[]);console.log("IDLE OK");
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const path=require("node:path");
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
 try {
  for(const lang of ["ko","en"]){
   const page=await browser.newPage({locale:lang,viewport:{width:lang==="ko"?1000:480,height:580}});
   page.setDefaultTimeout(7500);
   const errors=[];
   page.on("pageerror",e=>errors.push(e.stack));
   await page.addInitScript(lang=>{
     localStorage.setItem("touchdeck-language",lang);
     localStorage.setItem("touchdeck-wizard-done","1");
     window.events={};
     window.timer={revision:0};
     window.cancels=[];
     window.__TAURI__={core:{convertFileSrc:x=>x,invoke:async(key,args)=>{
       if(key==="usage")return {cpu:12,ram:30,used:3,total:10};
       if(key==="companion_status")return {running:false,devices:[],hosts:[]};
       if(key==="sleep_timer_status")return {...timer};
       if(key==="sleep_timer_cancel"){
         cancels.push(args.revision);
         if(args.revision!==timer.revision)return false;
         timer={revision:timer.revision+1,outcome:"cancelled"};
         return true;
       }
       return null;
     }},event:{listen:async(k,fn)=>{events[k]=fn}}};
     window.signal=(payload,event="sleep-timer")=>events[event]({payload});
   },lang);
   await page.goto(process.env.DM_TEST_URL||require("url").pathToFileURL(path.resolve("ui/index.html")).href);
   const bar=page.locator("#pcSleepTimer");
   assert(await bar.isHidden());
   await page.evaluate(()=>signal(timer={revision:1,action:"shutdown",remainingMs:720500}));
   assert.match(await bar.innerText(),lang==="en"?/Shutdown 12:01/:/종료 00:12:01/);
   await page.evaluate(()=>signal(timer={...timer,remainingMs:59000}));
   assert(await page.isVisible("#pcSleepTimer.soon"));
   if(process.env.DM_TIMER_SHOTS){
     await page.screenshot({path:process.env.DM_TIMER_SHOTS+"/pc-"+lang+".png"});
     console.log(lang,await page.evaluate(()=>[...document.querySelectorAll("#pcSleepTimer,.lx-chrome button,#time")].map(el=>{
       const r=el.getBoundingClientRect();return [el.id||el.className, ...[r.left,r.top,r.right,r.bottom].map(Math.round)];
     })));
   }
   assert(await page.evaluate(()=>{
     const rect=document.querySelector("#pcSleepTimer").getBoundingClientRect();
     return [...document.querySelectorAll(".lx-chrome button,#time")].every(el=>{
       const r=el.getBoundingClientRect();
       return !r.width||rect.right<=r.left||rect.bottom<=r.top||rect.left>=r.right||rect.top>=r.bottom;
     });
   }),"The timer must not cover the clock or the window controls");

   await page.evaluate(()=>{
     document.getElementById("settings").showModal();
     signal(timer,"sleep-timer-exit");
   });
   await page.waitForSelector("#settings #pcSleepTimer");
   assert.match(await bar.innerText(),lang==="ko"?/먼저 취소/:/Cancel before quitting/);
   await page.click("#pcSleepTimer button");
   assert.deepEqual(await page.evaluate(()=>cancels),[1]);
   assert.match(await bar.innerText(),lang==="ko"?/취소했어요/:/cancelled/);
   await page.evaluate(()=>signal({revision:1,action:"shutdown",remainingMs:250}));
   assert(await page.isHidden("#pcSleepTimer button"));
   assert.deepEqual(errors,[]);
   await page.close();
  }
  console.log("Desktop countdown, warning, exit guard and confirmed cancel OK");
 } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

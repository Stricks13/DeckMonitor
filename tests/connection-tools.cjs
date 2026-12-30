// Browser fixture only. No Windows firewall settings are changed.
const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const path=require("node:path");
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
 try{
  for(const lang of ["ko","en"]){
   const p=await browser.newPage({locale:lang,viewport:{width:840,height:650}});
   p.setDefaultTimeout(6000);
   const errors=[];p.on("pageerror",e=>errors.push(e.stack));
   await p.addInitScript(lang=>{
     localStorage.setItem("touchdeck-language",lang);
     localStorage.setItem("touchdeck-wizard-done","1");
     window.ops=[];
     window.state={port:47821,enabled:true,running:true,mdns:true,configReady:true,version:"0.23.1",hosts:["192.168.1.40"],devices:[{id:"abc123",name:"PersonalName"}],error:"PrivateError",events:[{event:"AUTH_DENIED",seconds:3}]};
     const policy={port:47821,private:{active:true,enabled:true,rule:"missing"},public:{active:true,enabled:true,rule:"stale"}};
     window.__TAURI__={core:{convertFileSrc:x=>x,invoke:async(k,a)=>{
       if(k==="companion_status")return JSON.parse(JSON.stringify(state));
       if(k==="usage")return {cpu:12,ram:22,used:3,total:10};
       if(k==="companion_firewall"){
         ops.push(a);
         if(a.action!=="check")policy[a.profile===2?"private":"public"].rule=a.action==="allow"?"matched":"missing";
         return JSON.parse(JSON.stringify(policy));
       }
       return null;
     }},event:{listen:async()=>{}}};
     Object.defineProperty(navigator,"clipboard",{value:{writeText:async text=>window.copied=text}});
   },lang);
   await p.goto(process.env.DM_TEST_URL||require("url").pathToFileURL(path.resolve("ui/index.html")).href);
   await p.evaluate(()=>document.querySelector("#settings").showModal());
   await p.click("#pref-mobile");
   assert.deepEqual(await p.evaluate(()=>ops),[]);
   await p.click("#connectionTools summary");
   await p.waitForFunction(()=>ops.length===1);
   assert.equal(await p.evaluate(()=>ops[0].action),"check");
   const btn=p.locator("#allow-private");
   p.once("dialog",d=>d.dismiss());await btn.click();
   assert.equal(await p.evaluate(()=>ops.length),1);
   p.once("dialog",d=>d.accept());await btn.click();
   assert.deepEqual(await p.evaluate(()=>ops.at(-1)),{action:"allow",profile:2,address:"",port:47821});
   await p.fill("#mobileIPv4","8.8.8.8");await p.click("#allow-public");
   assert.equal(await p.evaluate(()=>ops.length),2);
   await p.fill("#mobileIPv4","192.168.1.50");
   p.once("dialog",d=>d.accept());await p.click("#allow-public");
   assert.deepEqual(await p.evaluate(()=>ops.at(-1)),{action:"allow",profile:4,address:"192.168.1.50",port:47821});
   await p.click("#copyNetwork");
   const text=await p.evaluate(()=>copied);
   assert.match(text,/AUTH_DENIED/);assert.doesNotMatch(text,/192\.168|PersonalName|PrivateError|abc123/);
   if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+"/pc-"+lang+".png"});
   p.once("dialog",d=>d.accept());await p.click("#remove-public");
   assert.equal(await p.evaluate(()=>ops.at(-1).action),"remove");
   await p.setViewportSize({width:480,height:420});
   await p.waitForTimeout(350);
   await p.locator("#mobileIPv4").scrollIntoViewIfNeeded();
   if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+"/small-"+lang+".png"});
   assert.ok(await p.evaluate(()=>[...document.querySelectorAll("#connectionTools button:not([hidden]),#mobileIPv4")].every(el=>el.getBoundingClientRect().right<=innerWidth+1)));
   await p.evaluate(()=>{state.running=false;state.enabled=false;document.querySelector("#pref-mobile").click()});
   await p.waitForFunction(()=>document.querySelector("#allow-public").disabled);
   assert.equal(await p.locator("#remove-private").isEnabled(),true);
   assert.deepEqual(errors,[]);
   console.log(lang,"PC diagnostics, redaction, narrow scope, cancel, removal and disabled server OK");
   await p.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

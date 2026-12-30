const {chromium}=require("playwright"),assert=require("node:assert/strict");
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
 try{
 const p=await browser.newPage({locale:"ko-KR",viewport:{width:390,height:844}});
 p.setDefaultTimeout(7000);
 const errors=[];p.on("pageerror",e=>errors.push(e.stack));
 await p.addInitScript(()=>{
   window.calls=[];window.sent=[];
   const saved={id:"pc_12345678",pin:"a".repeat(64),token:"b".repeat(64),host:"192.168.25.18",port:47821,name:"Desktop"};
   if(!sessionStorage.paired){
     localStorage.setItem("dm.pcs",JSON.stringify([saved]));
     localStorage.setItem("dm.last",JSON.stringify(saved.id));
   }
   window.DeckNative={
     copyDiagnostics:text=>{window.report=text;return true},
     loadPairings:()=>sessionStorage.paired||"",
     savePairings:value=>{sessionStorage.paired=value;return true},
     open:(...a)=>calls.push(["default",...a]),openWifi:(...a)=>calls.push(["wifi",...a]),
     send:(id,v)=>sent.push(JSON.parse(v)),awake(){},authorize(){},discover(){},disconnect(){},vibrate(){}
   };
   window.msg=(id,type,payload)=>deckEvent("message",id,JSON.stringify({type,payload}));
   window.success=id=>{
     deckEvent("open",id,"");msg(id,"hello",{pcId:saved.id,name:"Desktop"});
     msg(id,"deck.snapshot",{folders:[{name:"Test",buttons:[]}]});
   };
 });
 await p.goto("http://127.0.0.1:8179/");
 await p.waitForFunction(()=>calls.length===1);
 assert(await p.isHidden("#copyError"));
 await p.evaluate(()=>deckEvent("close",1,"NET-02A Desktop 192.168.25.18 secret"));
 await p.click("#copyError");
 const report=await p.evaluate(()=>window.report);
 assert.match(report,/saved default TLS default-port open NET-02A/);
 assert.doesNotMatch(report,/Desktop|192\.168|secret|pc_12345678|a{64}|b{64}/);
 await p.click("#routeBtn");
 assert.deepEqual(await p.evaluate(()=>calls[1]),["wifi",2,"192.168.25.18",47821,"a".repeat(64)]);
 assert.equal(await p.evaluate(()=>sent.length),0);
 await p.evaluate(()=>{success(2);localStorage.clear()});
 assert(await p.isVisible("#scr-deck"));
 await p.reload();await p.waitForFunction(()=>calls.length===1);
 assert.equal(await p.evaluate(()=>calls[0][0]),"wifi");
 await p.evaluate(()=>{
   deckEvent("found",0,JSON.stringify({id:"pc_12345678",host:"192.168.25.42",port:50000}));
   deckEvent("close",1,"NET-02A");
 });
 await p.waitForFunction(()=>calls.length===2);
 assert.deepEqual(await p.evaluate(()=>calls[1]),["wifi",2,"192.168.25.42",50000,"a".repeat(64)]);
 assert.equal(await p.evaluate(()=>JSON.parse(sessionStorage.paired).pcs[0].port),47821);
 await p.evaluate(()=>success(2));
 assert.equal(await p.evaluate(()=>sent[0].payload.token),"b".repeat(64));
 assert.equal(await p.evaluate(()=>JSON.parse(sessionStorage.paired).pcs[0].port),50000);
 await p.evaluate(()=>{deckEvent("resume",0,"");msg(2,"pong",{});deckEvent("resume",0,"")});
 await p.waitForFunction(()=>calls.length===3);
 await p.evaluate(()=>{deckEvent("close",2,"late");success(3)});
 assert(await p.isVisible("#scr-deck"));
 await p.click("[data-nav=settings]");await p.click("#copyConnection");
 assert.match(await p.evaluate(()=>window.report),/PING-TIMEOUT/);
 await p.evaluate(()=>DeckNative.copyDiagnostics=()=>false);
 await p.click("#copyConnection");
 assert.match(await p.locator("dialog[open] textarea").inputValue(),/PING-TIMEOUT/);
 await p.click("dialog[open] button");
 await p.click("#unpairBtn");await p.click("#confirmForget");
 await p.reload();await p.waitForTimeout(500);
 assert.equal(await p.evaluate(()=>calls.length),0);
 assert.deepEqual(errors,[]);console.log("Reopen, Wi-Fi opt-in, address migration, stale socket and removal OK");
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

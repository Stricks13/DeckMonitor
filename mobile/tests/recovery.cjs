const {chromium}=require("playwright"),assert=require("node:assert/strict");
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
 try{
  const p=await browser.newPage({locale:"ko-KR",viewport:{width:380,height:730}});
  const errors=[];p.on("pageerror",e=>errors.push(e.stack));
  p.setDefaultTimeout(4500);
  await p.addInitScript(()=>{
   window.calls=[];window.sent=[];
   const pc={name:"Work",host:"192.168.0.10",port:47821,id:"pc_12345678",token:"b".repeat(64),pin:"a".repeat(64)};
   if(!sessionStorage.db)sessionStorage.db=JSON.stringify({pcs:[pc],last:pc.id});
   window.DeckNative={loadPairings:()=>sessionStorage.db,savePairings:v=>{sessionStorage.db=v;return true},
     awake(){},vibrate(){},discover(){},authorize(){},disconnect(){},send:(id,v)=>sent.push(JSON.parse(v)),
     open:(...args)=>calls.push(args),openWifi(){throw Error("no direct Wi-Fi opt-in")}};
   window.eventAt=(type,value)=>deckEvent(type,calls.at(-1)[0],value);
   window.fail=code=>eventAt("close",code);
   window.found=(host,id=pc.id,hosts=[])=>deckEvent("found",0,JSON.stringify({id,host,hosts,port:47821,pin:"f".repeat(64),token:"bad",name:"false"}));
   window.msg=(type,payload)=>eventAt("message",JSON.stringify({type,payload}));
   window.success=()=>{eventAt("open","");msg("hello",{pcId:pc.id});msg("deck.snapshot",{folders:[]})};
  });
  const reload=async()=>{await p.reload();await p.waitForFunction(()=>calls.length===1)};
  const routes=()=>p.evaluate(()=>calls.map(c=>c[1]));
  const a="192.168.0.10",b="192.168.0.20",c="192.168.0.30";
  await p.goto("http://127.0.0.1:8179/");await p.waitForFunction(()=>calls.length===1);
  await p.evaluate(host=>{found(host);fail("TLS-01 지문 불일치")},b);
  assert.deepEqual(await routes(),[a,b]);
  assert.deepEqual(await p.evaluate(()=>[calls[1][3],sent.length,JSON.parse(sessionStorage.db).pcs[0].host]),["a".repeat(64),0,a]);
  await p.evaluate(()=>success());
  assert.deepEqual(await p.evaluate(()=>[sent[0].payload.token,JSON.parse(sessionStorage.db).pcs[0].host]),["b".repeat(64),b]);
  await reload();
  await p.evaluate(()=>fail("NET-02A"));
  assert.deepEqual(await routes(),[b,a]); // mDNS unavailable
  await p.evaluate(()=>success());
  await reload();
  await p.evaluate(()=>{fail("TLS-03");fail("TLS-01");found("192.168.0.33","other")});
  assert.deepEqual(await routes(),[a,b]);
  await p.evaluate(host=>found(host),c);
  assert.deepEqual(await routes(),[a,b,c]);
  await p.evaluate(()=>{eventAt("open","");msg("error",{message:"denied"});deckEvent("network",0,"");deckEvent("resume",0,"")});
  await p.waitForTimeout(1250);
  assert.equal(await p.evaluate(()=>calls.length),3);
  await reload();
  await p.evaluate(()=>{found("192.168.0.21",undefined,["192.168.0.22","127.0.0.1"]);fail("NET-01");fail("NET-01");success()});
  assert.deepEqual(await routes(),[a,"192.168.0.21","192.168.0.22"]);
  await p.evaluate(()=>{fail("NET-03");deckEvent("network",0,"");deckEvent("network",0,"")});
  await p.waitForFunction(()=>calls.length===4);
  await p.evaluate(()=>success());
  await p.waitForTimeout(700);
  assert.equal(await p.evaluate(()=>calls.length),4);
  await reload();
  await p.evaluate(()=>{fail("TLS-02");found("192.168.0.43");deckEvent("resume",0,"")});
  assert.equal(await p.evaluate(()=>calls.length),1);
  await reload();
  await p.evaluate(()=>{fail("TLS-01");fail("TLS-01");fail("TLS-01")});
  await p.click("#retryStop");
  await p.evaluate(()=>{found("192.168.0.43");deckEvent("network",0,"");deckEvent("resume",0,"")});
  await p.waitForTimeout(700);
  assert.equal(await p.evaluate(()=>calls.length),3);
  assert.deepEqual(errors,[]);
  console.log("TLS failover, delayed discovery, multi-IP, history, Wi-Fi change, auth stop and manual cancellation OK");
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

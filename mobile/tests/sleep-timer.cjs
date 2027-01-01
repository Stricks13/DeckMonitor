// Fake a native connection. All requests stop at this fixture.
const {chromium}=require("playwright"), assert=require("node:assert/strict");
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
  try {
    const p=await browser.newPage({locale:"ko-KR",viewport:{width:360,height:720},hasTouch:true});
    const errors=[];
    p.on("pageerror",e=>{errors.push(e.stack);console.error(e.stack)});
    p.setDefaultTimeout(7500);
    await p.addInitScript(()=>{
      const pc={id:"pc_12345678",pin:"a".repeat(64),token:"b".repeat(64),host:"192.168.25.18",port:47821,name:"Desktop"};
      localStorage.setItem("dm.pcs",JSON.stringify([pc]));
      localStorage.setItem("dm.last",JSON.stringify(pc.id));
      window.sent=[];
      window.DeckNative={
        open:id=>window.sid=id,send:(id,v)=>sent.push(JSON.parse(v)),awake(){},
        authorize(){},discover(){},disconnect(){},vibrate(){},plugged(){return false}
      };
      window.msg=(type,payload,id)=>deckEvent("message",sid,JSON.stringify({id,type,payload}));
      window.sampleTimer=s=>msg("sensors.changed",{powerAllowed:!!s,sleepTimer:s});
      window.auth=capable=>{
        deckEvent("open",sid,"");
        msg("hello",{pcId:pc.id,name:"Desktop",sleepTimer:capable});
        msg("deck.snapshot",{folders:[{name:"Test",buttons:[]}]});
      };
      window.ops=()=>sent.filter(m=>m.type==="power.timer");
      window.result=s=>msg("power.timer.result",{ok:true,state:s},ops().at(-1).id);
    });
    await p.goto("http://127.0.0.1:8179/");
    await p.waitForFunction(()=>window.sid);
    await p.evaluate(()=>{auth(true);sampleTimer(null)});
    assert(await p.isHidden("#sleepKey"));
    await p.evaluate(()=>sampleTimer({revision:0}));
    await p.click("#sleepKey");
    await p.click("#minutes15");
    assert.equal(await p.innerText("#timerTime"),"00:15:00");
    await p.click("#timerStart");
    assert.equal(await p.evaluate(()=>ops().length),0);
    for (const value of ["0","-1","1.5","1441","1a"]) {
      await p.fill("#timerInput",value);
      assert(await p.isDisabled("#timerStart"));
    }
    await p.fill("#timerInput","47");
    const shot=async name=>{if(process.env.DM_TIMER_SHOTS)await p.screenshot({path:process.env.DM_TIMER_SHOTS+"/"+name+".png"})};
    await shot("choose");
    await p.click("#timer-sleep");
    await p.click("#timerStart",{delay:1950});
    assert.deepEqual(await p.evaluate(()=>ops().map(x=>x.payload)),[{revision:0,op:"start",minutes:47,action:"sleep"}]);
    assert(await p.isDisabled("#timerStart"));
    await p.evaluate(()=>{
      window.active={revision:1,action:"sleep",remainingMs:2819500,totalMs:2820000,mine:true};
      result(active);
    });
    await p.waitForSelector("#timerCancel");
    await shot("running");
    await p.click("#extend10");
    assert.deepEqual(await p.evaluate(()=>ops().at(-1).payload),{op:"extend",revision:1,minutes:10});
    await p.evaluate(()=>result(active={...active,revision:2,totalMs:3420000,remainingMs:3419500}));
    await p.click("#cancel");
    await p.setViewportSize({width:640,height:360});
    await p.evaluate(()=>switchClock(true));
    await shot("clock");
    await p.click("#clockTimer");
    await shot("wide");
    assert(!await p.evaluate(()=>clockOn()));
    await p.click("#timerCancel");
    assert(await p.isDisabled("#timerCancel"));
    assert.deepEqual(await p.evaluate(()=>ops().at(-1).payload),{op:"cancel",revision:2});
    await p.evaluate(()=>msg("power.timer.result",{ok:true,state:{revision:3}},"different"));
    assert(await p.isVisible("#timerCancel"));
    await p.evaluate(()=>result({revision:3,outcome:"cancelled"}));
    assert.equal(await p.inputValue("#timerInput"),"47");
    await shot("wide-choose");
    await p.evaluate(()=>{sampleTimer(active);});
    assert(await p.isHidden("#timerCancel")); // stale snapshot
    await p.evaluate(()=>sampleTimer({...active,revision:4,mine:false}));
    assert(await p.isHidden("#timerCancel"));
    await p.evaluate(()=>sampleTimer(null));
    assert(await p.isHidden("#sheet"));
    assert(await p.isHidden("#sleepKey"));
    await p.evaluate(()=>{sleepTimerUi.connect(false);sampleTimer(active)});
    assert(await p.isHidden("#sleepKey"));
    assert(await p.isDisabled("#sleepSettings"));
    await p.evaluate(()=>{sleepTimerUi.connect(true);sampleTimer({...active,remainingMs:35000})});
    assert(await p.isVisible("#sleepKey.timerSoon"));
    await p.click("#sleepKey");
    await p.click("#timerCancel");
    await p.evaluate(()=>sleepTimerUi.reset());
    assert(await p.isHidden("#sheet"));
    assert(await p.isHidden("#clockTimer"));
    assert.deepEqual(errors,[]);
    await p.setViewportSize({width:320,height:540});
    await p.evaluate(()=>localStorage.setItem("dm.language","en"));
    await p.reload();
    await p.waitForFunction(()=>window.sid);
    await p.evaluate(()=>{auth(true);sampleTimer({revision:0})});
    await p.click("#sleepKey");
    assert.match(await p.innerText("#sheet"),/Sleep timer/);
    assert.doesNotMatch(await p.innerText("#sheet"),/[가-힣]/);
    assert(await p.evaluate(()=>sheet.scrollWidth<=sheet.clientWidth));
    await shot("english");
    assert.deepEqual(errors,[]);
    console.log("Timer UI, duration, pending replies, clock, ownership, legacy and revocation OK");
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

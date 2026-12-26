const {chromium}=require("playwright"),assert=require("node:assert/strict");
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
 try{
 const p=await browser.newPage({locale:"en-US",viewport:{width:360,height:760}});
 p.setDefaultTimeout(5000);
 const errors=[];p.on("pageerror",err=>errors.push(err.message));
 await p.goto("http://127.0.0.1:8179/");
 const check=async()=>{
   const rest=await p.evaluate(()=>document.body.innerText.replaceAll("한국어","").match(/[가-힣]+/g));
   assert.equal(rest,null);
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 };
 assert.equal(await p.innerText("#scr-connect h1"),"Connect to a PC");
 await check();
 await p.click("#demoBtn");await check();
 await p.screenshot({path:"/tmp/en-deck.png"});
 await p.click("[data-nav=detail]");await check();
 await p.click("[data-nav=settings]");
 await p.evaluate(()=>document.querySelectorAll("details.prefs").forEach(el=>el.open=true));
 await check();await p.screenshot({path:"/tmp/en-settings.png"});
 assert.match(await p.evaluate(()=>tr("TLS-01 인증서 지문 불일치 · 연결할 PC의 새 QR을 확인하세요")),/fingerprint/);
 await p.click("#clockBtn");await check();await p.click("#clockScreen");
 const change=async(screen,lang)=>Promise.all([p.waitForEvent("load"),p.selectOption("#scr-"+screen+" .languageChoice",lang)]);
 await change("settings","ko");
 assert.equal(await p.innerText("#scr-settings h1"),"설정");
 await p.reload();
 assert.equal(await p.innerText("#scr-connect h1"),"PC와 연결");
 await change("connect","auto");
 assert.equal(await p.innerText("#scr-connect h1"),"Connect to a PC");
 assert.deepEqual(errors,[]);
 console.log("LANGUAGE OK");
 }finally{await browser.close()}
})();

const {chromium}=require("playwright"),assert=require("node:assert/strict");
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
 try{
 const p=await browser.newPage({locale:"ko-KR",viewport:{width:390,height:844},hasTouch:true});
 p.setDefaultTimeout(4500);
 const errors=[];p.on("pageerror",e=>{errors.push(e.message);console.log(e.stack)});
 await p.addInitScript(()=>{window.DeckNative={discover(){},vibrate(){},awake(){},display(...a){window.displayArgs=a},plugged(){return false}}});
 await p.goto("http://127.0.0.1:8179/");
 await p.click("#demoBtn");await p.click("#edit");await p.click(".tile:first-child");
 await p.click("#wide");assert.match(await p.locator(".tile").first().getAttribute("style"),/span 2/);
 await p.click(".tile:first-child");await p.click("#symbol-star");await p.click("#edit");
 await p.click("#rotate");await p.click("#mode4");assert.equal(await p.evaluate(()=>displayArgs[0]),4);
 await p.click("[data-nav=settings]");
 await p.evaluate(()=>document.querySelectorAll("details.prefs").forEach(d=>d.open=true));
 for(const k of ["white","theme","duo"]){
   await p.selectOption("#pref-style",k);assert.equal(await p.getAttribute("body","data-style"),k);
 }
 await p.selectOption("#pref-rows","4");await p.selectOption("#pref-cols","3");
 await p.setInputFiles("#fileWall",process.argv[2]);await p.waitForSelector("#editor");
 await p.evaluate(()=>{layout().zoom=1.4;layout().x=.15;frame()});
 await p.click("#done");
 await p.click("#clockBtn");assert(await p.evaluate(()=>clockOn()&&$("#bg video").paused));
 await p.click("#clockScreen");await p.waitForFunction(()=>!$("#bg video").paused);
 await p.check("#pref-clockBg");await p.click("#clockBtn");
 assert(await p.evaluate(()=>clockOn()&&!$("#bg video").paused&&$("#bg").style.visibility!=="hidden"));
 await p.click("#clockScreen");
 await p.setViewportSize({width:844,height:390});await p.waitForTimeout(150);
 assert.deepEqual(await p.evaluate(()=>[layout().zoom,layout().cols,layout().wide]),[1,0,[]]);
 await p.setViewportSize({width:390,height:844});await p.reload();await p.waitForSelector("#bg video");
 assert.deepEqual(await p.evaluate(()=>[layout().zoom,layout().cols,prefs.style,prefs.clockBg]),[1.4,3,"duo",true]);
 await p.click("#demoBtn");
 assert(await p.evaluate(()=>{
   const value=JSON.parse(JSON.stringify({format:"deck-1",prefs,follow:true}));
   if(validated(value).portrait.zoom!==1.4)return false;
   value.prefs.tiles.bad="javascript:invalid";
   try{validated(value);return false}catch{}
   prefs.rules="chrome.exe=미디어";telemetry({foreground:"chrome",network:[1,2],battery:50});
   return activeFolder===1&&$("#rates").textContent.includes("50%")&&$("#power").disabled;
 }));
 assert.deepEqual(errors,[]);console.log("STUDIO OK");
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

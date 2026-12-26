const {chromium}=require("playwright"),assert=require("node:assert/strict");
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM});
 try{
 const p=await b.newPage({locale:"ko-KR",viewport:{width:390,height:844}});
 p.setDefaultTimeout(6000);
 const errors=[];p.on("pageerror",e=>errors.push(e.message));
 await p.goto("http://127.0.0.1:8179/");
 await p.click("#demoBtn");
 await p.evaluate(()=>{for(let i=0;i<32;i++)renderSensors()});
 for(const skin of ["glass","light","oled","original"]){
   await p.click("[data-nav=settings]");
   await p.evaluate(()=>document.querySelector("#pref-skin").closest("details").open=true);
   await p.selectOption("#pref-skin",skin);
   await p.click("[data-nav=deck]");
   await p.waitForTimeout(300);
   assert.equal(await p.getAttribute("body","data-skin"),skin==="original"?null:skin);
   await p.screenshot({path:"/tmp/mobile-"+skin+".png"});
 }
 await p.reload();assert.equal(await p.getAttribute("body","data-skin"),null);
 assert.equal(await p.evaluate(()=>{const old={...prefs};delete old.skin;return validated({format:"deck-1",prefs:old,follow:false}).skin}),"original");
 assert.deepEqual(errors,[]);console.log("SKINS OK");
 }finally{await b.close()}
})();

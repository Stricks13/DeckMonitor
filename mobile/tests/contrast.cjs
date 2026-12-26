const {chromium}=require("playwright"),assert=require("node:assert/strict");
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM});
 try{
 const p=await b.newPage({locale:"ko-KR",viewport:{width:390,height:844}});
 p.setDefaultTimeout(4000);
 const errors=[];p.on("pageerror",err=>errors.push(err.message));
 await p.goto("http://127.0.0.1:8179/");
 await p.click("#demoBtn");await p.click("[data-nav=settings]");
 await p.evaluate(()=>{prefs.dim=0;save();swatch.value="#ffffff";swatch.dispatchEvent(new Event("change"))});
 await p.waitForSelector("#app.light");
 await p.reload();await p.waitForSelector("#app.light");
 assert.equal(await p.evaluate(()=>swatch.value),"#ffffff");
 const check=async q=>{
   const ratio=await p.evaluate(q=>{
     const rgb=getComputedStyle($(q)).color.match(/\d+/g).slice(0,3);
     return 1.05/(.05+luminance("#"+rgb.map(v=>(+v).toString(16).padStart(2,"0")).join("")));
   },q);
   assert(ratio>=4.5,q+" "+ratio);
 };
 await check("#scr-connect h1");await check("#qrBtn");
 await p.click("#demoBtn");await p.waitForTimeout(300);
 for(const q of [".tile",".tile .ic","#sRam","nav button:not(.on)"])await check(q);
 await p.screenshot({path:"/tmp/white-deck.png"});
 await p.click("[data-nav=detail]");await check(".card h3");await check("#rates");
 await p.screenshot({path:"/tmp/white-detail.png"});
 await p.click("[data-nav=settings]");await check("#scr-settings h1");await check("#gallery");
 await p.screenshot({path:"/tmp/white-settings.png"});
 await p.click("#clockBtn");assert(!await p.evaluate(()=>$("#clockScreen").classList.contains("light")));
 await p.click("#clockScreen");await p.evaluate(()=>prefs.clockBg=true);await p.click("#clockBtn");
 await check("#clockTime");await check("#clockDate");await p.click("#clockScreen");
 for(const [hex,dim,light] of [["#ffefad",22,true],["#ffffff",80,false],["#101525",0,false],["#ffffff",0,true],[null,0,false]]){
  assert.equal(await p.evaluate(async ([hex,dim])=>{prefs.dim=dim;await setWall(hex?{solid:hex}:null);return $("#app").classList.contains("light")},[hex,dim]),light);
 }
 assert.deepEqual(errors,[]);console.log("CONTRAST OK");
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

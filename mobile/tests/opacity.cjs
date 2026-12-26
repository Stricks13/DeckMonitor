const {chromium}=require("playwright"),assert=require("node:assert/strict");
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM});
 try{
 const p=await b.newPage({locale:"ko-KR",viewport:{width:390,height:844}});
 const errors=[];p.on("pageerror",e=>errors.push(e.message));
 await p.goto("http://127.0.0.1:8179/");
 await p.click("#demoBtn");
 for(const skin of ['glass','light','oled','original']){
  await p.evaluate(s=>{prefs.skin=s;refresh()},skin);
  for(const v of [0,50,100]){
   const opacity=await p.evaluate(v=>{
    const input=document.querySelector("#pref-opacity");
    input.value=v;input.dispatchEvent(new Event("input"));
    const blur=document.querySelector("#pref-blur");
    blur.value=v*.3;blur.dispatchEvent(new Event("input"));
    const el=document.querySelector(".tile");
    if(getComputedStyle(el).backdropFilter!=="blur("+blur.value+"px)"||getComputedStyle(el,"::before").backdropFilter!=="none")throw Error("blur mismatch");
    return [getComputedStyle(el,"::before").opacity,getComputedStyle(el).opacity,getComputedStyle(el).backgroundColor,getComputedStyle(el).backgroundImage];
   },v);
   assert.deepEqual(opacity,[String(v/100),"1","rgba(0, 0, 0, 0)","none"],skin+v);
   if(skin==="glass")await p.screenshot({path:"/tmp/opacity-"+v+".png"});
  }
 }
 await p.reload();assert.equal(await p.inputValue("#pref-blur"),"30");assert.equal(await p.inputValue("#pref-opacity"),"100");assert.deepEqual(errors,[]);console.log("MOBILE OPACITY OK");
 }finally{await b.close()}
})();

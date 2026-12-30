const {chromium}=require("playwright"),assert=require("node:assert/strict");
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
 try{
  const p=await browser.newPage({locale:"ko-KR",viewport:{width:390,height:844},hasTouch:true});
  const errors=[];p.on("pageerror",e=>errors.push(e.stack));
  p.setDefaultTimeout(4500);
  await p.addInitScript(()=>{
   window.sent=[];window.DeckNative={awake(){},vibrate(){},discover(){},authorize(){},disconnect(){},send:(id,v)=>sent.push(JSON.parse(v)),open(){}};
   window.post=(type,payload)=>deckEvent("message",sequence,JSON.stringify({type,payload}));
   window.snapshot=(newId="server0")=>post("deck.snapshot",{folders:[
      {id:"home",name:"Home",buttons:[{id:newId,stableId:"stable",label:"Play"},{id:"fixed",label:"Mute"},{id:"only",localOnly:true,label:"PC"}]},
      {id:"music",name:"Music",buttons:[{id:"sound",label:"Audio"}]}
   ]});
   window.link=id=>{
     if(!ws)connect({id,name:"PC",host:"192.168.0.5",port:47821,pin:"a".repeat(64),token:"b".repeat(64)});
     deckEvent("open",sequence,"");post("hello",{pcId:id});snapshot();
   };
  });
  await p.goto("http://127.0.0.1:8179/");await p.evaluate(()=>link("A"));
  const ids=()=>p.evaluate(()=>[...document.querySelectorAll(".tile")].map(t=>t.dataset.id));
  await p.tap("#edit");await p.tap(".tile:first-child");await p.tap("#removeTile");
  assert.deepEqual(await ids(),["fixed","only"]);
  await p.tap("#addTile");await p.tap("#pickTile0");
  assert.deepEqual(await ids(),["fixed","only","stable"]);
  const touch=await p.context().newCDPSession(p);
  const point=async sel=>{const b=await p.locator(sel).boundingBox();return {x:b.x+b.width/2,y:b.y+b.height/2}};
  const first=await point(".tile:first-child"),last=await point(".tile:last-child");
  await touch.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[first]});
  await p.waitForSelector(".dragSource");
  await touch.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[last]});
  await touch.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
  await p.waitForTimeout(120);
  assert.deepEqual(await ids(),["only","stable","fixed"]);
  assert.equal(await p.isVisible("#sheet"),false);
  if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+"/mobile-edit.png"});
  await p.setViewportSize({width:844,height:390});await p.waitForTimeout(200);
  assert.deepEqual(await ids(),["fixed","only","stable"]);
  await p.tap("#manageFolders");await p.fill("#folderName","New");await p.tap("#newFolder");
  await p.tap("#addTile");assert.equal(await p.locator("#sheet button[id^=pickTile]").count(),3);
  await p.tap("#pickTile0");await p.tap("#edit");
  await p.evaluate(()=>snapshot("renumbered"));
  assert.deepEqual(await ids(),["stable"]);
  await p.tap(".tile");
  assert.deepEqual(await p.evaluate(()=>sent.filter(e=>e.type==="button.press").map(e=>e.payload.buttonId)),["renumbered"]);
  await p.reload();await p.waitForFunction(()=>!!ws);await p.evaluate(()=>link("A"));
  assert.equal(await p.locator("#folderTabs button").count(),3);
  await p.tap("#edit");await p.tap("#deckMode");await p.tap("#syncPC");
  assert.deepEqual(await ids(),["stable","fixed","only"]);
  await p.tap("#deckMode");await p.tap("#useMobile");
  assert.deepEqual(await ids(),["fixed","only","stable"]);
  await p.tap("#folderTabs button:last-child");await p.tap("#manageFolders");
  p.once("dialog",d=>d.accept());await p.tap("#deleteFolder");assert.equal(await p.locator("#folderTabs button").count(),2);
  await p.evaluate(()=>{stop();link("B")});
  assert.deepEqual(await ids(),["stable","fixed","only"]);
  assert.deepEqual(errors,[]);
  console.log("Touch reorder, orientations, remove/add, PC-only actions, folders, PC ID remapping, isolation and sync OK");
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

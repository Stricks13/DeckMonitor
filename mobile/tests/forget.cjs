const {chromium}=require("playwright"),assert=require("node:assert/strict");
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM});
 try{
 const p=await b.newPage({locale:"ko-KR",viewport:{width:360,height:740}});
 p.setDefaultTimeout(5000);
 const errors=[];p.on("pageerror",e=>errors.push(e.message));
 await p.addInitScript(()=>{
   window.calls=[];window.stops=0;
   if(!sessionStorage.paired)sessionStorage.paired=JSON.stringify({last:"p1",pcs:[1,2,3].map(i=>({id:"p"+i,pin:"a".repeat(64),token:"b".repeat(64),name:"Office "+i,host:"192.168.1."+i,port:47821}))});
   window.DeckNative={loadPairings:()=>sessionStorage.paired,savePairings:v=>{if(window.fail)return false;sessionStorage.paired=v;return true},
     open:(...a)=>calls.push(a),authorize(){},vibrate(){},discover(){},awake(){},disconnect(){stops++},send(){}};
 });
 await p.goto("http://127.0.0.1:8179/");
 const saved=()=>p.evaluate(()=>JSON.parse(sessionStorage.paired).pcs.map(x=>x.id));
 await p.waitForFunction(()=>calls.length===1);
 const remove=async (id,name)=>p.locator(id+' .pcitem').filter({hasText:name}).locator('.forgetPc').click();
 await remove('#pcList','Office 3');await p.click('#cancel');assert.equal(await p.locator('#sheet').isVisible(),false);
 await p.evaluate(()=>window.fail=true);
 await remove('#pcList','Office 3');await p.click('#confirmForget');assert.deepEqual(await saved(),['p1','p2','p3']);
 await p.evaluate(()=>window.fail=false);
 await remove('#pcList','Office 3');await p.click('#confirmForget');
 assert.deepEqual(await saved(),['p1','p2']);
 await p.evaluate(()=>{
   deckEvent('open',1,'');const msg=(type,payload)=>deckEvent("message",1,JSON.stringify({type,payload}));
   msg('hello',{pcId:'p1',name:'Office 1'});msg('deck.snapshot',{folders:[{name:'Test',buttons:[]}]});
 });
 await p.click('[data-nav=settings]');
 await remove('#pcSwitch','Office 2');
 assert.match(await p.innerText('.forgetTarget'),/Office 2 .*192.168.1.2:47821/);
 await p.waitForSelector('#toast.on',{state:'detached'});
 await p.waitForTimeout(250);
 await p.screenshot({path:'/tmp/remove-pc.png'});
 await p.click('#confirmForget');assert.deepEqual(await saved(),['p1']);
 assert.deepEqual(await p.evaluate(()=>[calls.length,stops,ready,lastId]),[1,0,true,'p1']);
 await remove('#pcSwitch','Office 1');await p.click('#confirmForget');
 assert.deepEqual(await p.evaluate(()=>[stops,currentPc,lastId,JSON.parse(localStorage['dm.pcs']).length]),[1,null,null,0]);
 await p.reload();await p.waitForTimeout(650);
 assert.deepEqual(await saved(),[]);assert.equal(await p.evaluate(()=>calls.length),0);
 await p.evaluate(()=>{
   const item={id:'retry',host:'192.168.1.9',name:'Retry',port:47821,pin:'a'.repeat(64),token:'b'.repeat(64)};
   sessionStorage.paired=JSON.stringify({pcs:[item],last:item.id});
 });
 await p.reload();await p.waitForFunction(()=>calls.length===1);
 await p.evaluate(()=>deckEvent('close',1,'NET-02A'));
 await remove('#pcList','Retry');await p.click('#confirmForget');
 await p.waitForTimeout(1300);
 assert.equal(await p.evaluate(()=>calls.length),1);
 assert.deepEqual(await saved(),[]);
 assert.deepEqual(errors,[]);console.log("FORGET OK");
 }finally{await b.close()}
})();

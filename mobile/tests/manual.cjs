const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM});
 try{
 const p=await browser.newPage({locale:"ko-KR",viewport:{width:360,height:740}});
 p.setDefaultTimeout(4500);
 const errors=[];p.on("pageerror",e=>errors.push(e.message));
 await p.addInitScript(()=>{
    window.attempts=[];window.traffic=[];
    window.qr=(hosts=["192.168.1.12"])=>deckEvent("qr",0,JSON.stringify({type:"deckmonitor-pairing",version:1,pcId:"pc1",name:"Office",hosts,port:47821,pairingCode:"a".repeat(64),tlsSha256:"b".repeat(64)}));
    window.DeckNative={open:(id,host,port,pin,legacy)=>attempts.push([id,host,port,pin,legacy]),send:(id,v)=>traffic.push(JSON.parse(v)),disconnect(){},authorize(){},vibrate(){},discover(){},awake(){},scan(){qr()}};
 });
 await p.goto('http://127.0.0.1:8179/');
 await p.waitForTimeout(350);
 await p.click('#manual summary');
 await p.fill('#ipInput','192.168.1.22');
 await p.fill('#portInput','65536');
 await p.click('#ipBtn');
 assert.equal(await p.evaluate(()=>attempts.length),0);
 await p.fill('#portInput','49080');
 await p.click('#ipBtn');
 assert.deepEqual(await p.evaluate(()=>attempts[0]),[1,'192.168.1.22',49080,'b'.repeat(64),false]);
 await p.evaluate(()=>deckEvent("close",1,"NET-03"));
 assert.match(await p.innerText('#linkStatus'),/NET-03.*49080/);
 await p.evaluate(()=>qr(["192.168.1.14","192.168.1.16"]));
 await p.evaluate(()=>deckEvent("close",2,"NET-02"));
 assert.equal(await p.evaluate(()=>attempts[2][1]),"192.168.1.16");
 assert.equal(await p.evaluate(()=>traffic.length),0);
 await p.evaluate(()=>{
    deckEvent("open",3,"");
    const msg=(type,payload)=>deckEvent("message",3,JSON.stringify({type,payload}));
    msg("paired",{token:"c".repeat(64)});msg("hello",{name:"Office"});
    msg("deck.snapshot",{folders:[]});
 });
 await p.click('[data-nav=settings]');await p.click('#addPcBtn');await p.click('#manual summary');
 assert.equal(await p.inputValue('#manualPc'),'pc1');
 await p.fill('#ipInput','192.168.1.101:55555');await p.click('#ipBtn');
 assert.deepEqual(await p.evaluate(()=>attempts[3]),[4,'192.168.1.101',55555,'b'.repeat(64),false]);
 await p.evaluate(()=>deckEvent('close',4,'TLS-01 인증서 지문 불일치'));
 assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('dm.pcs'))[0].port),47821);
 assert.deepEqual(errors,[]);
 console.log('manual IP, QR, port, fallback, token and pin tests passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

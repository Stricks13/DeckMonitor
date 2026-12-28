// Run with DM_TEST_URL pointing at ui/. No native actions are sent.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM||undefined});
 try{
  const p=await browser.newPage({viewport:{width:1280,height:800},hasTouch:true});
  const errors=[];
  p.on('pageerror',err=>errors.push(String(err)));
  p.setDefaultTimeout(12000);
  await p.addInitScript(()=>{
    localStorage.setItem('touchdeck-language','ko');
    localStorage.setItem('touchdeck-wizard-done','1');
    window.__TAURI__={core:{invoke:async()=>null},event:{listen:async()=>()=>{}}};
  });
  await p.goto(process.env.DM_TEST_URL||pathToFileURL(process.cwd()+'/ui/index.html').href);
  const rect=id=>p.locator(id).boundingBox();
  const open=()=>p.evaluate(()=>document.getElementById('homeEdit').click());
  const save=()=>p.evaluate(()=>document.querySelector('#canvasEdit .primary').click());
  const resize=async(width,height)=>{
    await p.setViewportSize({width,height});
    await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
  };
  const start=async(s)=>{
    const r=await rect(s);
    // The inspector's inner sections are separately draggable. Hit the
    // parent padding even when fonts change where the sections sit.
    const x=r.x+(s==='[data-el-id="i-inspector"]'?8:r.width*.33),y=r.y+r.height*.4;
    await p.mouse.move(x,y);
    await p.mouse.down();
    return {x,y};
  };
  const check=async()=>{
    const geometry=await p.evaluate(()=>{
      const out={};
      for(const [id,node] of Object.entries(Widgets.nodes())){
        const {x,y,width:w,height:h}=node.getBoundingClientRect();
        if(!w||!h)continue;
        if(x<-.1||y<-.1||x+w>innerWidth+.1||y+h>innerHeight+.1)throw Error('out of bounds: '+id);
        out[id]={x,y,w,h};
      }
      if(HomePlacement.conflicts(out).length)throw Error(JSON.stringify(HomePlacement.conflicts(out)));
      return out;
    });
    return geometry;
  };
  await p.evaluate(()=>{
    HomeLayout.save('desktop-v2',Widgets.preset());
    DeckHome.reload();
    const styles={};
    for(const k of ['media','panel','dock','tile'])styles[k]={font:135};
    localStorage.setItem('touchdeck-mode-design-v1',JSON.stringify({classic:styles}));
    ModeDesign.apply();
    Widgets.nodes().key0.style.scale='.85';
  });
  const original=await check();
  for(let i=0;i<4;i++){
    await open();await save();
    assert.deepEqual(await check(),original);
  }
  console.log('Four edit/save cycles at 85% button scale and 135% font scale: no drift');
  for(const [w,h] of [[480,420],[760,560],[800,1000],[900,600],[1000,570],[1920,1080],[1280,800]]){
    await resize(w,h);
    const before=await check();await open();assert.deepEqual(await check(),before);
    await save();assert.deepEqual(await check(),before);
  }
  console.log('Responsive slots: live/editor/save match across 7 sizes');
  await open();
  assert.equal(await p.isVisible('#fixOverlap'),false);
  const cpu='[data-piece=cpu]',cpuStart=await rect(cpu);
  const motion=async(dx,dy,end)=>{
    const {x,y}=await start(cpu);
    await p.mouse.move(x+dx,y+dy,{steps:3});
    if(end==='blur')await p.evaluate(()=>window.dispatchEvent(new Event('blur')));
    if(end==='cancel')await p.evaluate(()=>document.querySelector('[data-piece=cpu]').dispatchEvent(
      new PointerEvent('pointercancel',{pointerId:1,bubbles:true})));
    await p.mouse.up();
  };
  await motion(2,1);assert.deepEqual(await rect(cpu),cpuStart);
  await motion(0,-46,'blur');assert.deepEqual(await rect(cpu),cpuStart);
  await motion(0,-46,'cancel');assert.deepEqual(await rect(cpu),cpuStart);
  await motion(300,0);assert.deepEqual(await rect(cpu),cpuStart);
  assert.equal(await p.locator('#canvasEdit button:text-is("되돌리기")').isDisabled(),true);
  const client=await p.context().newCDPSession(p);
  const point={id:0,x:cpuStart.x+25,y:cpuStart.y+36};
  const touch=(type,...touchPoints)=>client.send('Input.dispatchTouchEvent',{type,touchPoints});
  await touch('touchStart',point);
  await touch('touchMove',{...point,y:point.y-39});
  await p.waitForFunction(y=>document.querySelector('[data-piece=cpu]').getBoundingClientRect().y<y-30,cpuStart.y);
  await touch('touchCancel');
  await p.waitForFunction(y=>document.querySelector('[data-piece=cpu]').getBoundingClientRect().y===y,cpuStart.y);
  assert.equal(await p.locator('#canvasEdit button:text-is("되돌리기")').isDisabled(),true);
  await motion(0,-46);
  assert.equal((await rect(cpu)).y,cpuStart.y-46);
  await p.keyboard.press('Control+z');assert.deepEqual(await rect(cpu),cpuStart);
  await motion(0,-46);
  await resize(760,560);await check();
  await p.selectOption('#homeDensity','85');
  await resize(1280,800);
  assert.equal((await rect(cpu)).y,cpuStart.y-46);
  await save();await p.reload();
  const state=await p.evaluate(()=>HomeLayout.load('desktop-v2'));
  assert.equal(state.buckets.short.density,85);
  assert.equal(state.density,100);
  assert.equal((await rect('#cpuGauge')).y,cpuStart.y-46);
  await p.evaluate(()=>DeckLayouts.applyPreset({name:'test',settings:DeckLayouts.capturePresetSettings()}));
  assert.deepEqual(await p.evaluate(()=>HomeLayout.load('desktop-v2').buckets),state.buckets);
  assert.ok(await p.evaluate(()=>{
    const before=localStorage.getItem('homedeck.layout.desktop-v2');
    try{
      DeckFeatures.applyBackup({type:'deckmonitor-backup',version:2,settings:{
        'homedeck.layout.desktop-v2':{v:1,items:{clock:{x:NaN}},snap:true}
      }});
    }catch{return localStorage.getItem('homedeck.layout.desktop-v2')===before}
    return false;
  }));
  console.log('Jitter, blur, touch/pointer cancellation, blocked drop, undo, per-size save, presets and malformed backup OK');
  await p.evaluate(()=>{
    const v=Widgets.preset();v.items.profiles.y=.83;
    v.items.ram={...v.items.cpu};HomeLayout.save('desktop-v2',v);DeckHome.reload();
  });
  assert.equal((await rect('#profiles')).y,664);
  await open();await p.click('#fixOverlap');await check();
  await p.keyboard.press('Control+z');assert.ok(await p.isVisible('#fixOverlap'));
  await p.click('#fixOverlap');await save();await p.reload();await check();
  console.log('Old overlapping slots: explicit repair, undo and persistence OK');
  for(const [mode,id] of [['g','g-horizon'],['h','h-game-center'],['i','i-inspector'],['compact','c-grid']]){
    await p.evaluate(mode=>{DeckLayouts.setMode(mode);ElementEdit.enter()},mode);
    await p.evaluate(()=>new Promise(r=>requestAnimationFrame(r)));
    const target='[data-el-id="'+id+'"]';
    const before=await rect(target);
    const data=()=>p.evaluate(()=>localStorage.getItem(ElementEdit.key));
    const old=await data();
    if(mode==='i'){
      await start('[data-el-id="i-sec-audio"]');await p.mouse.up();
      assert.equal(await p.evaluate(()=>ElementEdit.selected),'i-sec-audio');
      assert.equal(await data(),old);
    }
    await start(target);await p.mouse.up();
    assert.equal(await p.evaluate(()=>ElementEdit.selected),id);
    assert.equal(await data(),old);
    assert.deepEqual(await rect(target),before);
    const {x,y}=await start(target);
    await p.mouse.move(x+25,y-25);
    assert.ok(await p.isVisible('.lx-drop-preview'));
    assert.equal(await data(),old);
    await p.evaluate(()=>window.dispatchEvent(new Event('blur')));
    await p.mouse.up();
    assert.equal(await data(),old);
    assert.deepEqual(await rect(target),before);
    if(mode==='g'){
      await p.selectOption('.lx-el-select','g-volume');
      assert.ok(await p.isVisible('.lx-rail'));
      await p.selectOption('.lx-el-select',id);
      const point=await start(target);
      await p.mouse.move(point.x,point.y-40,{steps:3});
      assert.equal(await data(),old);
      await p.mouse.up();
      assert.equal((await rect(target)).y,before.y-40);
      await p.keyboard.press('Control+z');
      assert.deepEqual(await rect(target),before);
      assert.equal(await data(),old);
    }
    await p.evaluate(()=>ElementEdit.exit());
  }
  console.log('All four panel editors: click, drag preview and interrupted gesture made no writes');
  assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

(()=>{
 let pending=false;
 async function tick(){
  if(pending||document.hidden||document.body.matches('.rest,.dim')||!document.querySelector('[data-meter]'))return;
  pending=true;
  try{
   const visible=el=>!el.closest('.absent')&&el.getClientRects().length>0;
   const ids=MonitorPanel.visible()?Object.keys(SENSORS):[...document.querySelectorAll('[data-meter]')].filter(visible).map(el=>el.dataset.meter);
   if(!ids.length)return;
   const performance=ids.some(k=>/^(core|cpuclock|disk)/.test(k));
   const net=ids.some(k=>k.startsWith('net'));
   const thermal=ids.some(k=>k==='cputemp'||k==='cpupower');
   const gpu=ids.some(k=>/^(gpu|compute|vram|fan)/.test(k));
   const values=await Promise.all([native('usage').catch(()=>({})),
     gpu?native('gpu_usage').catch(()=>({})):null,
     performance||net||thermal?native('extended',{performance,net,thermal}).catch(()=>({})):null]);
   const u=Object.assign({},...values);
   SensorView.record(ids,u);
   MonitorPanel.paint(u);
   for(const el of document.querySelectorAll('[data-meter]')){
    if(!visible(el))continue;
    if(el.classList.contains('sensor')){paintSensor(el,u);el.style.setProperty("--signal",SensorPrefs.color(el.dataset.meter,u[el.dataset.meter]));continue}
    const k=el.dataset.meter,v=u[k];
    const btn=el.parentElement;
    const scale={fan:5000,gpuclock:4000,vram:u.vramtotal||16}[k]||ExtendedMetrics.scale(k,u);
    const style=btn.dataset.chart;
    const follow=style==='sensor'||!style;
    if(follow&&!SensorPrefs.custom(k)&&document.body.dataset.mood!=='aqua'){
      delete btn.dataset.signal;
      btn.querySelector('.sensorArt')?.remove();
      btn.style.removeProperty('--signal');
      updateTrend(btn,v==null?null:v*100/scale);
    }else SensorView.paint(btn,k,follow?null:style);
    btn.dataset.tap=tdText('작업 관리자');
    paintSensor(el,u);
   }
  }catch{for(const btn of document.querySelectorAll('.gauge'))updateTrend(btn,null);for(const el of document.querySelectorAll('[data-meter]')){if(el.matches('.sensor'))paintSensor(el,{});else el.firstChild.textContent='—'}}
  finally{pending=false}
 }
 setInterval(tick,1000);
 document.addEventListener('DOMContentLoaded',tick);
})();

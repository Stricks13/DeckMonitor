// Strata gesture handler, corrected after review for multi-pointer and click ordering.
window.bindHomeGestures=function(api){
 const points=new Map();
 let hold,hx,hy,suppress=false,multi=false,span=0,pressEl=null;
 const LONG_PRESS_MS=2000;
 const distance=()=>{const [a,b]=points.values();return Math.hypot(a.x-b.x,a.y-b.y)};
 function cancel(){clearTimeout(hold);hold=null;pressEl?.classList.remove('long-pressing');pressEl=null}
 function clear(){if(points.size)suppress=true;points.clear();cancel();multi=false}
 document.addEventListener('pointerdown',e=>{
   if(!points.size)suppress=false;
   if(!api.active()||e.button!==0||(!points.size&&e.target.closest('footer button,#options,dialog')))return;
   points.set(e.pointerId,{x:e.clientX,y:e.clientY});
   if(points.size===1){
     hx=e.clientX;hy=e.clientY;
     pressEl=e.target.closest('[data-index],[data-slot],[data-arrange]');
     pressEl?.classList.add('long-pressing');
     hold=setTimeout(()=>{
       cancel();suppress=true;
       const target=document.elementFromPoint(hx,hy);
       if(api.active()&&target&&e.target.isConnected&&target.closest('[data-index],[data-slot]')===e.target.closest('[data-index],[data-slot]'))api.enter(target)
     },LONG_PRESS_MS);
   }else{
     cancel();multi=suppress=true;span=points.size===2?distance():0;
   }
 },true);
 document.addEventListener('pointermove',e=>{
   const o=points.get(e.pointerId);if(!o)return;
   o.x=e.clientX;o.y=e.clientY;
   if(Math.hypot(o.x-hx,o.y-hy)>10){cancel();suppress=true}
   if(points.size===2&&distance()<span*.75){span=0;if(api.active())api.overview()}
 },true);
 document.addEventListener('pointerup',e=>{
   if(!points.delete(e.pointerId))return;
   cancel();
   const dx=e.clientX-hx,dy=e.clientY-hy;
   if(Math.hypot(dx,dy)>10)suppress=true;
   if(!multi&&Math.abs(dx)>80&&Math.abs(dx)>Math.abs(dy)&&api.active())api.switchPage(dx<0?1:-1);
   if(!points.size)clear();
 },true);
 for(const ev of ['pointercancel','lostpointercapture']) document.addEventListener(ev,e=>{
   if(points.has(e.pointerId)){suppress=true;clear()}
 },true);
 window.addEventListener('blur',clear);
 document.addEventListener('click',e=>{if(suppress&&e.detail){e.preventDefault();e.stopImmediatePropagation()}},true);
};

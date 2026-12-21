(()=>{
 const sel='#profiles button > span:last-child,#grid button > span:last-child';
 const ctx=document.createElement('canvas').getContext('2d');
 const px=s=>parseFloat(s)||0;
 function fitLabels(){
   const labels=[...document.querySelectorAll(sel)];
   for(const span of labels){
     span.style.removeProperty('font-size');
     span.style.removeProperty('--fit-width');
     span.style.removeProperty('--fit-scale');
     span.removeAttribute('data-wrap');
     span.parentElement.style.removeProperty('--label-room');
   }
   const sizes=labels.map(span=>{
     const btn=span.parentElement;
     if(!span.getClientRects().length||!span.textContent)return;
     const cs=getComputedStyle(span),bs=getComputedStyle(btn);
     const width=(btn.clientWidth-px(bs.paddingLeft)-px(bs.paddingRight))*.94-1;
     const height=btn.clientHeight-px(bs.paddingTop)-px(bs.paddingBottom)-px(bs.rowGap);
     if(width<2||height<2)return;
     const size=px(cs.fontSize),text=span.textContent;
     ctx.font=cs.fontWeight+' '+size+'px '+cs.fontFamily;
     const natural=ctx.measureText(text).width+px(cs.letterSpacing)*text.length;
     const single=Math.min(size,Math.floor(10*size*width/Math.max(1,natural))/10,height*.45);
     return {span,btn,size,single,height,width,natural};
   }).filter(Boolean);
   for(const {span,btn,size,single,height,width,natural} of sizes){
     const min=Math.min(11,size);
     const wrap=single<min && height>=min*2.5+14;
     const font=wrap?Math.max(min,Math.min(size,Math.floor(size*width*1.86/natural),Math.floor(height*.26))):Math.max(min,single);
     span.style.setProperty('font-size',font+'px','important');
     if(wrap){
       span.dataset.wrap='two';
       // Keep the full two lines in the layout even for long unbroken names.
       const full=Math.ceil(natural*font/size*.55);
       const factor=Math.max(1,Math.min(1.55,full/width));
       span.style.setProperty('--fit-width',width*factor+'px');
       span.style.setProperty('--fit-scale',String(1/factor));
     }
     if(!btn.classList.contains('imageCover'))btn.style.setProperty('--label-room',Math.max(12,height-Math.ceil(font*1.23)*(wrap?2:1)-2)+'px');
     span.title=span.textContent;
   }
 }
 let frame=0;
 function schedule(){if(!frame)frame=requestAnimationFrame(()=>{frame=0;fitLabels()})}
 const resize=new ResizeObserver(schedule);
 const changes=new MutationObserver(records=>{
   if(records.every(r=>r.target.parentElement?.closest('.sensor')||r.target.closest?.('.sensor')))return;
   for(const r of records)for(const n of r.addedNodes)if(n.tagName==='BUTTON')resize.observe(n);
   schedule();
 });
 for(const root of [document.getElementById('grid'),document.getElementById('profiles')]){
   changes.observe(root,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['class','hidden']});
   resize.observe(root);
   root.querySelectorAll('button').forEach(b=>resize.observe(b));
 }
 document.fonts.ready.then(schedule);
 window.addEventListener('resize',schedule);
 schedule();
})();

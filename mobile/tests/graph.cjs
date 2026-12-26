const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM});
 try{
 const p=await b.newPage({locale:"ko-KR",viewport:{width:390,height:844}});
 await p.goto("http://127.0.0.1:8179/");
 await p.click("#demoBtn");await p.click("[data-nav=detail]");
 await p.evaluate(()=>{
   clearInterval(demoTimer);
   for(let i=0;i<60;i++){
     sensors={cpu:{usage:14+Math.round(5*Math.sin(i))},gpu:{},ram:{usage:55}};
     renderSensors();
   }
   telemetry({battery:78});
 });
 for(const [width,height] of [[390,844],[320,568],[844,390]]){
   await p.setViewportSize({width,height});await p.waitForTimeout(620);
   const valid=await p.evaluate(()=>{
     const graph=$("#graph").getBoundingClientRect();
     return Array.from(document.querySelectorAll("#scr-detail .card:first-child .bar-row")).map(row=>{
       const [label,bar,value]=Array.from(row.children,n=>n.getBoundingClientRect());
       return bar.x>=label.right&&bar.right<=value.x&&bar.top>=label.top&&bar.bottom<=label.bottom&&bar.bottom<graph.top&&bar.width>0;
     });
   });
   assert.deepEqual(valid,[true,true,true]);
   if(width===390)await p.screenshot({path:"/tmp/dm-graph.png"});
 }
 console.log("Graph bars OK");
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

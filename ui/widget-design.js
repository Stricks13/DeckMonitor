window.WidgetDesign=(()=>{
 const colors={auto:tdText('기본 색상'),'#ffffff':tdText('화이트'),'#ffcc92':tdText('살구'),'#8debd8':tdText('민트'),'#91caff':tdText('하늘'),'#d0afff':tdText('라벤더'),'#ffa9c3':tdText('로즈')};
 const font={auto:tdText('기본'),light:tdText('얇게'),bold:tdText('굵게'),mono:tdText('고정폭'),serif:tdText('명조')};
 const panel={auto:tdText('기본'),clear:tdText('투명'),glass:tdText('유리'),night:tdText('짙은 남색'),solid:tdText('검정')};
 const shapes={auto:tdText('기본'),square:tdText('각지게'),round:tdText('둥글게'),pill:tdText('캡슐')};
 const toggle={yes:tdText('표시'),no:tdText('숨김')};
 const box={panel:[tdText('배경'),panel],shape:[tdText('모서리'),shapes],color:[tdText('강조색'),colors]};
 const gauge=id=>({meter:[tdText('표시 정보'),{[id]:SENSORS[id],...SENSORS}],chart:[tdText('표현 방식'),{sensor:tdText('센서 설정 따르기'),line:tdText('그래프'),ring:tdText('원형 게이지'),value:tdText('숫자만')}],...box});
 const schema={
  clock:{format:[tdText('시간 형식'),{full:tdText('24시간'),half:tdText('12시간 · 오전/오후')}],seconds:[tdText('초'),toggle],font:[tdText('서체'),font],color:[tdText('글자색'),colors],panel:[tdText('배경'),panel],shape:[tdText('모서리'),shapes]},
  date:{format:[tdText('날짜 형식'),{long:tdText('12월 7일 월요일'),numeric:'2026.12.07',short:tdText('12.07 (월)'),day:tdText('월요일')}],font:[tdText('서체'),font],color:[tdText('글자색'),colors],panel:[tdText('배경'),panel],shape:[tdText('모서리'),shapes]},
  cpu:gauge('cpu'),ram:gauge('ram'),
  media:{title:[tdText('곡 제목'),toggle],eq:[tdText('음파 아이콘'),toggle],skip:[tdText('이전 · 다음 곡'),toggle],...box},
  profiles:{panel:box.panel,shape:box.shape}
 };
 const zones={'Asia/Seoul':tdText('서울'),'Asia/Tokyo':tdText('도쿄'),'Asia/Shanghai':tdText('상하이'),'Europe/London':tdText('런던'),'Europe/Paris':tdText('파리'),'America/New_York':tdText('뉴욕'),'America/Los_Angeles':tdText('로스앤젤레스'),'UTC':'UTC'};
 const memoSizes={'18':tdText('18px (기본)'),'12':'12px','14':'14px','16':'16px','20':'20px','24':'24px','28':'28px','32':'32px'};
 for(const id of Widgets.extras)schema[id]=id.startsWith('meter')?gauge('gpu'):id.startsWith('world')?{zone:[tdText('도시'),zones],...box}
   :{fontSize:[tdText('글자 크기 (고정)'),memoSizes],...box};
 function updateWorld(){
   for(const node of document.querySelectorAll('.extra.world'))if(node.dataset.zone)
     node.lastChild.textContent=new Date().toLocaleTimeString('en-GB',{timeZone:node.dataset.zone,hour:'2-digit',minute:'2-digit'});
 }
 setInterval(updateWorld,5000);
 const fonts={light:'Segoe UI Light, sans-serif',bold:'Segoe UI, sans-serif',mono:'Consolas, monospace',serif:'Batang, Georgia, serif'};
 let last='';
 function apply(state){
   const all=state?.design||{},key=JSON.stringify([all,Widgets.extras.filter(k=>document.getElementById('extra-'+k))]);
   if(key===last)return;
   last=key;
   const nodes=Widgets.nodes();
   for(const [id,fields] of Object.entries(schema)){
     const node=nodes[id],p={};
     if(!node)continue;
     Surface.apply(node,all[id]?.surface);
     for(const [k,[,opts]] of Object.entries(fields)){
       const val=all[id]?.[k];
       p[k]=Object.hasOwn(opts,val)?val:Object.keys(opts)[0];
     }
     node.dataset.panel=p.panel;node.dataset.shape=p.shape;
     node.style.setProperty('--accentHome',p.color==='auto'?'':p.color||'');
     node.classList.toggle('tinted',!!p.color&&p.color!=='auto');
     if(id.startsWith('world')){
       node.dataset.zone=p.zone;node.firstChild.textContent=zones[p.zone];
     }else if(id.startsWith('memo')){
       node.firstChild.textContent=tdText('메모');node.lastChild.textContent=all[id]?.text||tdText('디자인에서 메모를 입력하세요');
       // Fixed px size: memo text does not grow/shrink with the window.
       node.lastChild.style.setProperty('font-size',(p.fontSize||'18')+'px','important');
     }else if(id==='date'||id==='clock'){
       node.dataset.format=p.format;
       const t=id==='clock'?$('time'):node;
       t.style.fontFamily=fonts[p.font]||'';
       t.style.fontWeight=p.font==='bold'?'700':p.font==='light'?'200':'';
       if(id==='clock')$('seconds').style.display=p.seconds==='no'?'none':'';
     }else if(id==='media'){
       for(const [s,k] of [['#eq','eq'],['#song','title'],['button:not([data-action=play])','skip']]){
         for(const el of node.querySelectorAll(s))el.style.display=p[k]==='no'?'none':'';
       }
       node.style.justifyContent=p.title==='no'?'center':'';
     }else if(fields.meter){
       const meter=node.querySelector('[data-meter]');
       node.dataset.chart=p.chart;
       if(meter.dataset.meter!==p.meter){
         meter.dataset.meter=p.meter;meter.firstChild.textContent='—';
         updateTrend(node,null);
       }
       node.querySelector('.metricName').textContent=['cpu','ram'].includes(p.meter)?p.meter.toUpperCase():SENSORS[p.meter];
       node.classList.toggle('wideValue',['gpuclock','vram','fan'].includes(p.meter)||Object.hasOwn(ExtendedMetrics.names,p.meter));
     }
   }
   tick();updateWorld();
 }
 function label(id,p){
   if(id.startsWith('world'))return zones[p?.zone]||tdText('세계 시계');
   if(id.startsWith('memo'))return tdText('메모');
   if(id.startsWith('meter'))return SENSORS[p?.meter]||tdText('GPU 사용률');
   if(id!=='cpu'&&id!=='ram')return Widgets.names[id];
   return isSensor(p?.meter)?SENSORS[p.meter]:Widgets.names[id];
 }
 function edit(id,initial,preview,commit){
   const dlg=document.createElement('dialog');dlg.id='widgetDesign';
   const rect=Widgets.nodes()[id].getBoundingClientRect();
   dlg.className=rect.x+rect.width/2<innerWidth/2?'right':'left';
   dlg.innerHTML=tdText('<h2></h2><div class="fields"></div><p>화면에서 바로 확인하고 홈 편집에서 저장하세요.</p><div class="actions"><button>초기화</button><button>취소</button><button class="apply">적용</button></div>');
   const heading=()=>dlg.querySelector('h2').textContent=label(id,value)+tdText(' 디자인');
   const fields=dlg.querySelector('.fields');
   let value={...initial};
   function draw(){
     heading();fields.replaceChildren();
     if(id.startsWith('memo')){
       const text=document.createElement('textarea');text.maxLength=120;text.placeholder=tdText('메모 입력');text.value=value.text||'';
       text.oninput=()=>{value.text=text.value;preview(value)};fields.append(text);
     }
     for(const [k,[label,opts]] of Object.entries(schema[id])){
       const row=document.createElement('label');row.textContent=label;
       const select=document.createElement('select');select.name=k;
       for(const [v,text] of Object.entries(opts))select.add(new Option(text,v));
       if(Object.hasOwn(opts,value[k]))select.value=value[k];
       select.onchange=()=>{value[k]=select.value;
         if(k==='panel'||k==='shape'){delete value.surface;draw()}
         heading();preview(value)};
       row.append(select);fields.append(row);
     }
     const detail=document.createElement('details');detail.open=!!value.surface;
     detail.innerHTML=tdText('<summary>투명도 · 블러 · 테두리 · 그림자</summary>');
     Surface.controls(detail,value.surface,(k,v)=>{value.surface={...value.surface,[k]:v};preview(value)});
     fields.append(detail);
   }
   const all=document.createElement('label');
   all.innerHTML=tdText('<input type="checkbox">배경 효과를 모든 위젯에 적용');
   fields.after(all);
   const [reset,cancel,ok]=dlg.querySelectorAll('button');
   reset.onclick=()=>{value={};draw();preview(value)};
   cancel.onclick=()=>dlg.close();
   ok.onclick=()=>{commit(value,all.firstChild.checked);dlg.close()};
   dlg.onclose=()=>{dlg.remove();preview(null)};
   document.body.append(dlg);draw();dlg.showModal();
 }
 return {apply,edit,label,has:id=>Object.hasOwn(schema,id)};
})();

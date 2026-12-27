document.addEventListener('DOMContentLoaded',()=>{
 const H=HomeLayout,body=document.body,nav=$('profiles'),grid=$('grid');
 const pages=()=>[...nav.querySelectorAll('[data-profile-name]')],profile=()=>'desktop-v2';
 const box=(x,y,w,h,hidden=false)=>({x,y,w,h,hidden});
 const {keys,names,nodes:widgets,preset}=Widgets;
 function tide(){
   const items={
     clock:box(.054,.06,.29,.17),date:box(.061,.231,.32,.055),
     meter0:box(.054,.365,.151,.069),ram:box(.054,.454,.151,.069),cpu:box(.054,.542,.151,.069),
     media:box(.142,.771,.712,.052),profiles:box(.144,.862,.712,.129),
     settings:box(.005,.938,.035,.056)
   };
   keys.forEach((k,i)=>items[k]=box(.638+i%3*.107,.14+Math.floor(i/3)*.144,.088,.116));
   return {items,snap:false,density:100,design:{mood:'aqua',tide:true,clock:{font:'serif'},meter0:{meter:'gpu'}}};
 }
 const overlay=document.createElement('div');overlay.id='canvasEdit';overlay.hidden=true;
 const bar=document.createElement('div');bar.className='controls';
 const picker=document.createElement('select');picker.ariaLabel=tdText('배치할 항목');bar.append(picker);
 const message=document.createElement('output');overlay.append(bar,message);body.append(overlay);
 let draft=null,current=null,selected,notice;
 const P=HomePlacement;
 let draftBucket=null,staged=null,changed=false,previewItems=null;
 const bucketName=()=>innerHeight<=560?'short':innerWidth<=900||innerWidth/innerHeight<1.05?'narrow':'wide';
 const itemsOf=(state,bucket)=>bucket==='wide'?state.items:state.buckets?.[bucket]?.items||
   Widgets.stacked(state.items,bucket,innerWidth,innerHeight);
 const densityOf=(state,bucket)=>bucket==='wide'?state.density||100:state.buckets?.[bucket]?.density||100;
 function beginSize(){
   draftBucket=bucketName();
   draft={items:structuredClone(itemsOf(staged,draftBucket)),snap:staged.snap,
     density:densityOf(staged,draftBucket),design:structuredClone(staged.design)};
   changed=false;
   history.length=0;undo.disabled=true;
 }
 function stageSize(){
   if(!changed)return;
   staged.snap=draft.snap;
   staged.design=draft.design;
   const slot={items:structuredClone(draft.items),density:draft.density};
   if(draftBucket==='wide')Object.assign(staged,slot);
   else (staged.buckets??={})[draftBucket]=slot;
 }
 const handles=new Map();
 const history=[];

 function remember(){
   history.push({state:structuredClone(draft),id:selected,changed});changed=true;
   if(history.length>30)history.shift();
   undo.disabled=false;
 }
 const widgetAt=target=>Object.entries(widgets()).find(([,node])=>node?.contains(target))?.[0];
 function info(s){message.textContent=s;clearTimeout(notice);notice=setTimeout(()=>message.textContent='',1900)}
 function load(){
   try{
     current=H.load(profile())||(body.dataset.skin?preset():tide());
     for(const slot of [current,...Object.values(current.buckets||{})]){
       slot.items={...preset().items,...slot.items};
       // Old exports can contain a virtual group, video or a rectangle
       // extending past the screen. Only real visible slots block a drop.
       delete slot.items.video;delete slot.items.dock;
       for(const r of Object.values(slot.items)){
         if(r.x+r.w>1)r.x=1-r.w;
         if(r.y+r.h>1)r.y=1-r.h;
       }
     }
   }catch{current=preset();toast(tdText('배치 파일을 읽지 못했습니다'))}
   paint();
 }
 const bounds=items=>P.group(items,keys);
 function paint(){
   const state=draft||current,bucket=draft?draftBucket:bucketName();
   const percent=draft?draft.density||100:densityOf(state,bucket);
   const items=previewItems||draft?.items||itemsOf(state,bucket);
   Widgets.sync(items);
   const mood=state.design?.mood||'classic';
   body.dataset.mood=mood;theme.value=mood;
   body.classList.toggle('landscape',!!state.design?.landscape);
   composition.value=state.design?.tide?'tide':state.design?.landscape?'vista':'standard';
   const panel=bounds(items);
   const together=keys.every(k=>{
      const r=items[k];
      return !r.hidden&&Math.abs(r.x-items.key0.x-(+k.slice(3)%3)*.098*percent/80)<.001&&
       Math.abs(r.y-items.key0.y-Math.floor(+k.slice(3)/3)*.151*percent/80)<.001&&
       Math.abs(r.w-.086*percent/80)<.001&&Math.abs(r.h-.131*percent/80)<.001;
   });
   housing.hidden=!state.design?.landscape||!together;
   Object.assign(housing.style,{left:((panel.x-.012)*100)+'%',top:((panel.y-.019)*100)+'%',width:((panel.w+.024)*100)+'%',height:((panel.h+.038)*100)+'%'});


   density.value=String(percent);
   body.classList.toggle('compact',percent<100);
   body.style.setProperty('--density',String(percent/100));
   body.classList.toggle('home',!!state);
   for(const [id,node] of Object.entries(widgets())){
     if(!node)continue;
     const r=items?.[id];node.classList.toggle('placed',!!r);node.classList.toggle('absent',!!r?.hidden);
     if(!r)continue;
     const p=H.rect(r,innerWidth,innerHeight,0);
     for(const k in p)node.style.setProperty('--'+k,p[k]+'px');
     if(keys.includes(id))node.style.setProperty('--slot-limit',String(P.scaleLimit(r,items)));
   }
   WidgetDesign.apply(state);
   if(!draft)return;
   for(const k of ['cpu','ram',...Widgets.extras.filter(id=>draft.items[id])]){
     const name=WidgetDesign.label(k,draft.design?.[k]);
     handles.get(k).dataset.title=name;
     picker.querySelector('option[value="'+k+'"]').textContent=name;
     if(selected===k)design.textContent=name+tdText(' 디자인');
   }
   overlay.classList.toggle('snap',draft.snap);
   const collisions=new Set(P.conflicts(items).flat());
   fixOverlap.hidden=!collisions.size;
   // Leave at least two cells in the final row for Cancel and Save.
   const count=[...bar.children].filter(n=>!n.hidden).length;
   let cols=Math.max(5,Math.min(10,Math.floor(innerWidth/96)));
   while(count%cols===1)cols--;
   bar.style.setProperty('--columns',cols);
   for(const [id,el] of handles){
     const r=id==='dock'?bounds(items):items[id];
     el.classList.toggle('collision',collisions.has(id));
     if(!r){el.hidden=true;continue}
     el.hidden=r.hidden||(id==='dock'?selected!=='dock':selected==='dock'&&keys.includes(id));
     const p=H.rect(r,innerWidth,innerHeight,0);
     Object.assign(el.style,{left:p.x+'px',top:p.y+'px',width:p.w+'px',height:p.h+'px'});
     el.classList.toggle('selected',selected===id);
   }
 }
 function select(id){
   refresh();
   selected=picker.value=id;
   remove.hidden=!Widgets.extras.includes(id);
   design.hidden=!WidgetDesign.has(id);
   design.textContent=names[id]+tdText(' 디자인');
   visibility.hidden=id==='dock';
   visibility.textContent=draft.items[id]?.hidden?tdText('표시'):tdText('숨김');
   snap.textContent=draft.snap?tdText('격자 켬'):tdText('자유 이동');
   paint();
 }
 picker.onchange=()=>select(picker.value);
 function refresh(){
   Widgets.sync(draft.items);
   picker.replaceChildren();
   for(const [id,node] of Object.entries({...widgets(),dock:null})){
     picker.add(new Option(WidgetDesign.label(id,draft.design?.[id])||((+id.slice(3)+1)+' · '+node.querySelector('span').textContent),id));
     if(!handles.has(id)){
       const h=document.createElement('div');h.dataset.piece=id;
       h.innerHTML='<span class="resize">↘</span>';
       if(names[id])h.dataset.title=names[id];
       overlay.append(h);handles.set(id,h);
     }
   }
 }
 function open(target){
   if(draft||editMode)return;
   InlineDeck.close();$('settings').close();
   const initial=target&&widgetAt(target);
   staged=structuredClone(current||preset());beginSize();
   overlay.hidden=false;body.classList.add('arranging');previewMode(false);
   for(const n of [grid,nav,$('options'),$('cpuGauge'),$('ramGauge'),document.querySelector('footer')])n.inert=true;
   select(initial||'clock');
   info(tdText('항목 선택 → 상단 디자인 · 끌어서 이동 · ↘ 크기 조절'));
 }
 function exit(save){
   if(!draft)return;
   cancelMove();
   if(save){
     try{
       if(!localStorage.getItem('touchdeck-before-011'))localStorage.setItem('touchdeck-before-011',JSON.stringify(current));
       stageSize();
       H.save(profile(),staged);current=staged}catch{info(tdText('저장 실패 · 기존 배치는 유지됩니다'));return}
   }
   draftBucket=null;staged=null;
   overlay.classList.remove('previewing');overlay.hidden=true;draft=null;body.classList.remove('arranging');
   for(const n of [grid,nav,$('options'),$('cpuGauge'),$('ramGauge'),document.querySelector('footer')])n.inert=false;
   paint();schedule();
 }
 let blocked=false;
 const cancelMove=bindMover(overlay,{
   select, snap:()=>draft.snap,
   read:id=>id==='dock'?bounds(draft.items):draft.items[id],
   preview:(id,r,resizing)=>{
     const items=draft.items;
     if(id!=='dock'&&!draft.snap){
       const walls=Object.entries(items).filter(([k,v])=>k!==id&&!v.hidden).map(([,v])=>v);
       r=P.limit(items[id],r,walls,innerWidth,innerHeight,resizing)||r;
     }
     const changes=id==='dock'?P.transform(items,keys,bounds(items),r,innerWidth,innerHeight):{[id]:r};
     const handle=handles.get(id);
     blocked=P.blocked(items,changes);
     handle.classList.toggle('blocked',blocked);
     if(blocked){
       // The red outline follows the pointer over occupied space. Only
       // a valid drop can change placement, so other widgets never move.
       clearGuides();
       previewItems=null;
       paint();
       const p=H.rect(id==='dock'?bounds({...items,...changes}):r,innerWidth,innerHeight,0);
       Object.assign(handle.style,{left:p.x+'px',top:p.y+'px',width:p.w+'px',height:p.h+'px'});
     }else{
       align(id,r);
       previewItems={...items,...changes};
       paint();
     }
   },
   finish:commit=>{
     const next=previewItems;
     previewItems=null;
     handles.get(selected)?.classList.remove('blocked');
     clearGuides();
     if(commit&&blocked)info(tdEnglish?'Occupied area · kept the original position':'다른 위젯과 겹쳐 원래 위치를 유지했어요');
     if(commit&&next&&Object.keys(next).some(id=>
       ['x','y','w','h'].some(k=>Math.abs(next[id][k]-draft.items[id][k])>1e-8))){
       remember();draft.items=next;
     }
     blocked=false;paint();
   }
 });
 const noRoom=()=>info(tdEnglish?'No room · resize or hide another widget first':'빈 공간이 부족해요 · 다른 위젯을 줄이거나 숨겨 주세요');
 function applyLayout(next){
   if(P.conflicts(next.items).length){
     const fixed=P.repair(next.items,innerWidth,innerHeight);
     if(!fixed){paint();noRoom();return}
     next.items=fixed;
   }
   remember();draft=next;select('clock');
 }
 function button(parent,label,fn){
   const b=document.createElement('button');b.textContent=label;b.onclick=fn;parent.append(b);return b;
 }
 const density=document.createElement('select');
 density.id='homeDensity';density.ariaLabel=tdText('홈 화면 배율');
 for(const n of [100,95,90,85,80,75,70])density.add(new Option(tdText('배율 ')+n+'%'+(n===80?tdText(' · 추천'):''),String(n)));
 density.onchange=()=>{
   const next=structuredClone(draft);
   Widgets.setDensity(next,Number(density.value));
   const old=new Set(P.conflicts(draft.items).map(pair=>pair.join('/')));
   if(P.conflicts(next.items).some(pair=>!old.has(pair.join('/')))){
     paint();noRoom();return;
   }
   remember();draft=next;paint();
 };
 bar.prepend(density);
 const housing=document.createElement('div');housing.id='housing';housing.hidden=true;grid.before(housing);
 const composition=document.createElement('select');composition.id='composition';composition.ariaLabel=tdText('추천 배치');
 composition.add(new Option(tdText('표준형'),'standard'));composition.add(new Option(tdText('풍경 배치'),'vista'));
 composition.add(new Option(tdText('물빛 배치'),'tide'));
 composition.onchange=()=>{
   if(composition.value==='tide'){applyLayout(tide());return}
   const vista=composition.value==='vista';
   const density=80;
   const layout=Widgets.scaledPreset(density,vista);
   for(const [k,r] of Object.entries(draft.items)){
     if(Widgets.extras.includes(k))layout.items[k]=r;
     else if(layout.items[k])layout.items[k].hidden=r.hidden;
   }
   applyLayout({...layout,density,design:{...draft.design,tide:false,landscape:vista}});
 };
 const theme=document.createElement('select');theme.ariaLabel=tdText('전체 테마');theme.id='theme';
 for(const [id,label] of [['aqua',tdText('물빛')],['classic',tdText('기존 테마')],['ember',tdText('노을역')],['luna',tdText('달빛 호수')],['ink',tdText('흑요석')]])theme.add(new Option(label,id));
 theme.onchange=()=>{remember();draft.design={...draft.design,mood:theme.value};paint()};
 bar.append(theme,composition);
 const add=document.createElement('select');add.ariaLabel=tdText('위젯 추가');add.id='addWidget';
 for(const [id,name] of [['',tdText('＋ 위젯 추가')],['meter',tdText('센서 카드')],['world',tdText('세계 시계')],['memo',tdText('메모')]])add.add(new Option(name,id));
 function usedElsewhere(id){
   return ['wide','short','narrow'].some(b=>b!==draftBucket&&
     (b==='wide'?staged:staged.buckets?.[b])?.items[id]);
 }
 add.onchange=()=>{
   const kind=add.value;add.value='';if(!kind)return;
   const k=Widgets.extras.find(x=>x.startsWith(kind)&&!draft.items[x]&&!usedElsewhere(x));
   if(!k)return info(tdText('종류별 최대 8개까지 추가할 수 있습니다'));
   const slot=P.space(draft.items,box(.015,.015,.208,.145),innerWidth,innerHeight,true);
   if(!slot)return noRoom();
   remember();draft.items[k]=slot;
   draft.design={...draft.design,[k]:kind==='meter'?{meter:'gpu'}:{}};
   select(k);info(tdText('추가했습니다 · 디자인에서 내용을 변경하세요'));
 };
 bar.append(add);
 const restore=button(bar,tdText('이전 배치'),()=>{
   try{
     const before=JSON.parse(localStorage.getItem('touchdeck-before-011'));
     if(!before)return info(tdText('아직 첫 저장 전입니다'));
     H.encode(before);remember();draft={...before,items:itemsOf(before,draftBucket),density:densityOf(before,draftBucket)};select('clock');info(tdText('첫 저장 전 상태 · 저장을 눌러 적용하세요'));
   }catch{info(tdText('이전 배치를 불러올 수 없습니다'))}
 });
 restore.title=tdText('0.11 첫 저장 전 홈 배치와 위젯 설정 복구');
 const remove=button(bar,tdText('삭제'),()=>{
   if(!Widgets.extras.includes(selected))return;
   remember();delete draft.items[selected];if(draft.design&&!usedElsewhere(selected))delete draft.design[selected];select('clock');
 });
 remove.id='deleteWidget';
 const design=button(bar,tdText('디자인'),()=>{
   const id=selected;
   const withValue=v=>({...draft.design,[id]:v});
   WidgetDesign.edit(id,draft.design?.[id],
     v=>WidgetDesign.apply(v?{design:withValue(v)}:draft||current),
     (v,all)=>{remember();draft.design=withValue(v);
       if(all)for(const k of Object.keys(draft.items))if(WidgetDesign.has(k)){
         draft.design[k]={...draft.design[k],panel:v.panel||'auto',shape:v.shape||'auto',surface:v.surface};
       }
       paint()});
 });
 design.id='designWidget';
 const detail=button(bar,tdText('상세 설정'),()=>{
   const el=selected==='media'?'media':selected==='profiles'||selected==='dock'?'dock'
     :keys.includes(selected)?'tile':'panel';
   window.ModeDesign?.open(el,'classic');
 });
 detail.id='detailDesign';
 const hub=button(bar,tdText('설정 허브'),()=>{
   const dlg=$('settings');if(dlg&&!dlg.open)dlg.showModal();
 });
 hub.id='settingsHub';
 const undo=button(bar,tdText('되돌리기'),()=>{
   const last=history.pop();if(!last)return;
   draft=last.state;changed=last.changed;select(last.id);undo.disabled=!history.length;
 });
 const visibility=button(bar,tdText('숨김'),()=>{
   let r=draft.items[selected];
   if(r.hidden){
     r={...r,hidden:false};
     if(P.blocked(draft.items,{[selected]:r}))r=P.space(draft.items,r,innerWidth,innerHeight);
     if(!r)return noRoom();
   }else r={...r,hidden:true};
   remember();draft.items[selected]=r;select(selected);
 });
 const fixOverlap=button(bar,tdEnglish?'Separate widgets':'겹침 정리',()=>{
   const items=P.repair(draft.items,innerWidth,innerHeight);
   if(!items)return noRoom();
   remember();draft.items=items;select(selected);
   info(tdEnglish?'Check the preview before saving · Undo is available':'정리한 배치를 확인한 뒤 저장하세요 · 되돌리기 가능');
 });
 fixOverlap.id='fixOverlap';
 const guideX=document.createElement('div'),guideY=document.createElement('div');
 guideX.className='alignGuide vertical';guideY.className='alignGuide horizontal';overlay.append(guideX,guideY);
 function clearGuides(){guideX.hidden=guideY.hidden=true}
 clearGuides();
 for(const event of ['pointerup','pointercancel','lostpointercapture'])overlay.addEventListener(event,clearGuides);
 function align(id,r){
   clearGuides();
   if(draft.snap||id==='dock')return r;
   for(const [pos,size,screen,line,edge] of [['x','w',innerWidth,guideX,'left'],['y','h',innerHeight,guideY,'top']]){
     const targets=[.5];
     for(const [k,a] of Object.entries(draft.items))if(k!==id&&!a.hidden)targets.push(a[pos],a[pos]+a[size]/2,a[pos]+a[size]);
     let distance=5/screen,hit;
     for(const anchor of targets)for(const shift of [0,.5,1]){
       const diff=Math.abs(r[pos]+r[size]*shift-anchor);
       if(diff<distance){distance=diff;hit=anchor}
     }
     if(hit!=null){line.style[edge]=hit*100+'%';line.hidden=false}
   }
   return r;
 }
 const snap=button(bar,tdText('자유 이동'),()=>{remember();draft.snap=!draft.snap;select(selected)});
 function resetLayout(state){
   const next=state.design?.tide?tide():Widgets.scaledPreset(state.density||100,state.design?.landscape);
   for(const id of Widgets.extras)if(state.items[id]&&!next.items[id])next.items[id]=state.items[id];
   return {...next,density:state.density,design:state.design};
 }
 button(bar,tdText('기본 배치'),()=>{
   const next=resetLayout(draft);
   if(draftBucket!=='wide'){
     next.items=Widgets.stacked(next.items,draftBucket,innerWidth,innerHeight);
     next.density=100;
   }
   applyLayout(next);
 });
 button(bar,tdText('내보내기'),()=>{
   const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([H.encode(draft)],{type:'application/json'}));a.download='DeckMonitor-home.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
 });
 const file=document.createElement('input');file.type='file';file.accept='.json';
 file.onchange=async()=>{
   const f=file.files[0],before=draft;file.value='';
   if(!f)return;
   try{
     if(f.size>65536)throw Error();
     const v=H.decode(await f.text());
     if(!draft||draft!==before)return;
     if(v.items.video){delete v.items.video;Object.assign(v.items,{cpu:preset().items.cpu,ram:preset().items.ram,profiles:preset().items.profiles})}
     if(!Widgets.ids.every(k=>v.items[k])||Object.keys(v.items).some(k=>!Widgets.ids.includes(k)&&!Widgets.extras.includes(k)))throw Error();
     for(const r of Object.values(v.items)){
       if(r.x+r.w>1.000001||r.y+r.h>1.000001)throw Error();
     }
     remember();draft={...v,design:draft.design};select('clock');info(tdText('불러온 배치 미리보기 · 저장하면 적용됩니다'));
   }catch{info(tdText('올바른 배치 파일을 선택하세요'))}
 };
 button(bar,tdText('가져오기'),()=>file.click());
 button(bar,'↕',()=>overlay.classList.toggle('bottom')).ariaLabel=tdText('도구 모음 위치 변경');
 const previewMode=on=>{
   overlay.classList.toggle('previewing',on);preview.textContent=on?tdText('편집으로'):tdText('미리보기');
   message.textContent='';
 };
 const preview=button(bar,tdText('미리보기'),()=>previewMode(!overlay.classList.contains('previewing')));
 preview.id='showPreview';
 button(bar,tdText('취소'),()=>exit(false)).id='cancelHome';button(bar,tdText('저장'),()=>exit(true)).className='primary';
 button($('settings').querySelector('.menu'),tdText('물빛 기본 테마'),()=>{
   open();remember();draft=tide();select('clock');previewMode(true);
 }).id='applyDefault';
 const scene=button($('settings').querySelector('.menu'),tdText('테마 미리보기'),()=>{
   open();previewMode(true);
   if(theme.value==='classic'){theme.value='ember';theme.onchange();}
 });
 scene.id='scenes';
 scene.innerHTML=tdText('<b>테마 미리보기</b><small>노을역 · 달빛 호수 · 흑요석</small>');
 scene.parentElement.prepend(scene);
 const entry=button($('settings').querySelector('.menu'),tdText('홈 배치 편집'),()=>open());entry.id='homeEdit';
 entry.innerHTML=tdText('<b>홈 배치 편집 · 테마</b><small>시계 · 센서 · 재생바 · 하단 독 · 위젯 추가</small><small>화면 배율 · 디자인 · 표시 정보 · 위치 · 크기</small>');
 entry.parentElement.prepend(entry);
 for(const id of ['clock','date','cpu','ram','media']){
   const node=widgets()[id];
   node.dataset.arrange=id;
   node.title=tdText('길게 누르거나 우클릭해서 배치 편집');
 }
 button($('settings').querySelector('.menu'),tdText('기본 배치 복원'),()=>{
   if(!current){toast(tdText('기존 화면을 사용 중입니다'));return}
   if(!confirm(tdText('위치와 크기를 초기화할까요? 디자인과 버튼 기능은 유지됩니다.')))return;
   try{
     const next=resetLayout(current);
     if(P.conflicts(next.items).length){
       const repaired=P.repair(next.items,innerWidth,innerHeight);
       if(!repaired)throw Error();
       next.items=repaired;
     }
     H.save(profile(),next);load();$('settings').close();
   }catch{toast(tdText('배치를 복원하지 못했습니다'))}
 });
 const overview=document.createElement('dialog');overview.id='homePages';body.append(overview);
 function showPages(){
   overview.replaceChildren();
   for(const page of pages())button(overview,page.getAttribute("aria-label"),()=>{overview.close();page.click()});
   button(overview,tdText('배치 편집'),()=>{overview.close();open()});overview.showModal();
 }
 // Home gestures (long-press / swipe) belong to the classic screen only.
 // On the overlay layouts (G/H/I/compact) a long press must reach that
 // layout's own handler (button editor); letting it fall through here
 // opened the placement editor at the same time and stacked two editors.
 const canEdit=()=>!draft&&!editMode&&!body.matches('.dim,.rest,.studio')&&
   (!body.dataset.layout||body.dataset.layout==='classic')&&
   !document.querySelector('dialog[open],.lx-root,.lx-switcher');
 function editItem(target){
   const slot=target.closest('[data-slot]'),key=target.closest('#grid [data-index]');
   if(slot)window.editDock(+slot.dataset.slot);
   else if(key)editor.start(+key.dataset.index);
   else open(target);
 }
 document.addEventListener('contextmenu',e=>{
   if(e.pointerType==='touch'||!canEdit()||!e.target.closest('[data-slot],#grid [data-index],[data-arrange]'))return;
   e.preventDefault();editItem(e.target);
 });
 bindHomeGestures({active:canEdit,enter:editItem,overview:showPages,switchPage:d=>{const list=pages();list[(list.findIndex(b=>b.classList.contains("active"))+d+list.length)%list.length]?.click()}});
 window.addEventListener('keydown',e=>{
   if(!draft||document.querySelector('dialog[open]'))return;
   e.stopImmediatePropagation();
   if(e.key==='Escape'){
     if(previewItems||blocked)cancelMove();else exit(false);
   }else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){
     e.preventDefault();cancelMove();undo.click();
   }
 },true);
 function resizeEditor(){
   if(draft&&bucketName()!==draftBucket){
     // A design dialog holds a reference to the selected widget.
     // Finish it before switching to a size where that widget may not exist.
     const dialog=document.querySelector('#widgetDesign[open]');
     if(dialog){
       if(!dialog.dataset.resizePending){
         dialog.dataset.resizePending='1';
         dialog.addEventListener('close',resizeEditor,{once:true});
       }
       paint();return;
     }
     stageSize();beginSize();
     select(draft.items[selected]?selected:'clock');
     info(tdEnglish?'Window size changed · editing this size separately':'창 크기가 바뀌어 이 크기의 배치를 따로 편집해요');
   }else paint();
 }
 window.addEventListener('resize',resizeEditor);
 window.addEventListener("home-skin",()=>{if(!draft)load()});
 new MutationObserver(()=>{if(!draft)load()}).observe(grid,{childList:true});
 load();
 window.DeckHome={reload:load,tide};
});

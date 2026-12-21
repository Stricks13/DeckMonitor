const Mixer=(()=>{
 const api=window.__TAURI__.core.invoke;
 function make(tag,text){
   const el=document.createElement(tag);el.textContent=text;return el;
 }
 function open(mode){
   const host=make('div','');host.className='audioPage';
   InlineDeck.open(mode==='outputs'?tdText('출력 장치'):tdText('앱별 볼륨'),host);
   const tabs=make('div','');tabs.className='mixTabs';
   const area=make('div',tdText('불러오는 중…'));
   host.append(tabs,area);
   let pending=false,items=[],cleanup,grid;
   function arrange(){
     if(!host.isConnected||!items.length)return;
     cleanup?.();
     const cols=host.clientWidth>=510?2:1;
     grid.style.setProperty('--columns',cols);
     const height=host.parentElement.getBoundingClientRect().bottom-grid.getBoundingClientRect().top-10;
     const size=mode==='outputs'?62:92;
     const reserve=items.length>cols*Math.floor(height/size)?48:0;
     cleanup=paginate(grid,items,cols*Math.max(1,Math.floor((height-reserve)/size)));
   }
   const observer=new ResizeObserver(arrange);
   observer.observe(host.parentElement);
   host.parentElement.addEventListener('dispose',()=>observer.disconnect());

   for(const [id,label] of [['mixer',tdText('믹서')],['outputs',tdText('출력 장치')]]){
     const b=make('button',label);b.classList.toggle('active',mode===id);
     b.onclick=()=>open(id);tabs.append(b);
   }
   const refresh=make('button',tdText('새로고침'));refresh.onclick=()=>load();tabs.append(refresh);
   async function load(action,args){
     if(pending)return;
     pending=true;area.inert=true;
     try{
       if(action)await api(action,args);
       const data=await api('audio_list');
       if(!host.isConnected)return;
       const current=data.devices.find(d=>d.active);
       area.replaceChildren(make('p',mode==='outputs'?tdText('기본 재생 장치 · 통화용 장치 유지'):current?.name||tdText('기본 재생 장치 없음')));
       const page=grid?.dataset.page||'0';
       cleanup?.();items=[];grid=make('div','');grid.className='pageGrid';grid.dataset.page=page;
       area.append(grid);
       if(mode==='outputs'){
         for(const d of data.devices){
           const btn=make('button',(d.active?'✓  ':'')+d.name);
           btn.disabled=d.active;btn.className='outputDevice';
           btn.onclick=()=>load('audio_output',{id:d.id});items.push(btn);
         }
         if(!data.devices.length)area.append(make('p',tdText('연결된 출력 장치가 없습니다.')));
       }else{
         for(const s of data.sessions){
           const row=make('div','');row.className='mixRow';
           const label=make('span',s.name),value=make('strong',s.level+'%');
           const range=document.createElement('input');range.type='range';range.min=0;range.max=100;
           range.value=s.level;range.ariaLabel=s.name+tdText(' 볼륨');
           range.oninput=()=>value.textContent=range.value+'%';
           range.onchange=()=>load('audio_set',{id:s.id,level:range.valueAsNumber});
           const mute=make('button',s.muted?tdText('해제'):tdText('음소거'));
           mute.setAttribute('aria-pressed',String(s.muted));
           mute.onclick=()=>load('audio_set',{id:s.id,muted:!s.muted});
           row.append(label,value,range,mute);items.push(row);
         }
         if(!data.sessions.length)area.append(make('p',tdText('재생 중인 앱이 없습니다. 재생 후 새로고침하세요.')));
       }
     arrange();
     }catch{items=[];
       area.replaceChildren(make('p',tdText('장치나 앱이 변경되었거나 요청을 처리할 수 없습니다. 새로고침하세요.')));
     }finally{pending=false;area.inert=false}
   }
   load();
 }
 return {open};
})();

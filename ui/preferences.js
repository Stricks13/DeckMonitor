document.addEventListener('DOMContentLoaded',()=>{
 const dialog=$('settings'),menu=dialog.querySelector('.menu'),title=dialog.querySelector('h2');
 const node=(tag,cls,text)=>{
   const el=document.createElement(tag);el.className=cls;
   if(text)el.textContent=text;
   return el;
 };
 const glyph=d=>{
   const el=node('span','prefIcon');
   el.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+d+'"/></svg>';
   return el;
 };
 const head=node('div','prefsHead'),back=node('button','prefBack');
 back.append(glyph('M20 12H4m7-7-7 7 7 7'));back.ariaLabel=tdText('뒤로 가기');
 const language=node('select','');language.id='language';language.ariaLabel='언어 / Language';
 bindLanguage(language);head.append(back,title,language,$('close'));dialog.prepend(head);
 menu.querySelector('button:not([id])').id='resetLayout';
 $('homeEdit').textContent=tdText('홈 배치 편집');
 $('scenes').textContent=tdText('테마 둘러보기');
 $('edit').textContent=tdText('버튼 편집');
 $('applyDefault').textContent=tdText('물빛 테마 미리보기');
 const root=node('div','prefPage'),pages=[];
 menu.prepend(root);
 let current;
 function show(page){
   current=page;
   root.hidden=!!page;back.hidden=!page;
   title.textContent=page?.name||tdText('설정');
   for(const p of pages)p.panel.hidden=p!==page;
   menu.scrollTop=0;
 }
 function up(){
   const target=current?.entry;
   show(null);target?.focus({preventScroll:true});
 }
 back.onclick=up;
 dialog.addEventListener('cancel',e=>{if(current){e.preventDefault();up()}});
 dialog.addEventListener('close',()=>show(null));
 function group(id,name,summary,color,path,controls){
   const entry=node('button','prefEntry'),panel=node('div','prefPage');
   entry.id='pref-'+id;
   for(const el of [entry,panel])el.style.setProperty('--accent',color);
   const copy=node('span','prefCopy');
   copy.append(node('b','',name),node('small','',summary));
   entry.append(glyph(path),copy,glyph('M9 6l6 6-6 6'));
   root.append(entry);menu.append(panel);
   const page={entry,panel,name};pages.push(page);
   entry.onclick=()=>{show(page);back.focus()};
   for(const [key,help] of controls){
     const row=node('div','prefRow');
     if(key==='light'){
       const label=dialog.querySelector('label'),value=node('output','');
       const sync=()=>value.textContent=$('light').value+'%';
       $('light').addEventListener('input',sync);label.append(value);sync();row.append(label);
     }else{
       const control=$(key);
       row.append(control);
       if(help){
         const note=node('small','',help);note.id=key+'Hint';
         control.setAttribute('aria-describedby',note.id);row.append(note);
       }
     }
     panel.append(row);
   }
 }
 group('home',tdText('홈과 테마'),tdText('위젯 배치, 화면 배율, 색상과 디자인'),'#84e5dd',
   'M3 10 12 3l9 7v10H3ZM9 20v-7h6v7',[
   ['homeEdit',tdText('위젯을 추가하고 위치와 크기를 조절합니다.')],
   ['scenes',tdText('현재 배치에서 색상과 버튼 질감을 비교합니다.')],
   ['applyDefault',tdText('저장하면 홈 배치와 위젯이 교체됩니다. 배경은 유지됩니다.')],
   ['resetLayout',tdText('버튼 기능은 유지하고 위치와 크기를 복원합니다.')]]);
 group('keys',tdText('버튼과 터치'),tdText('실행 기능, 하단 독, 마우스 위치 복원'),'#b6a4ff',
   'M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 14h7v7h-7Z',[
   ['edit',tdText('현재 폴더의 버튼에 앱, 파일, 센서를 연결합니다.')],
   ['dockEdit',tdText('폴더와 바로가기를 편집합니다.')],['keepCursor']]);
 group('wall',tdText('배경화면'),tdText('사진과 동영상, 구도, 밝기, 모션'),'#ffbd89',
   'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2ZM3 17l5-5 4 4 4-5 5 6M9 8a1 1 0 1 1-2 0 1 1 0 1 1 2 0',[
   ['pick',dialog.querySelector('p').textContent],['wallFitBtn'],['light'],['motion'],['reset']]);
 dialog.querySelector('p').remove();
 group('signals',tdText('센서와 투명도'),tdText('게이지, 실시간 그래프, 온도 색상, 독과 재생바'),'#8ce9d9',
   'M2 12h5l3-8 4 16 3-8h5',[]);
 SignalSettings.mount(pages.at(-1).panel,()=>{
   show(pages.find(p=>p.entry.id==='pref-signals'));
   if(!dialog.open)dialog.showModal();
 });
 group('gear',tdText('설정 버튼'),tdText('투명도, 아이콘 크기, 모서리'),'#efadc7',
   'M4 6h5m4 0h7M4 12h10m4 0h2M4 18h3m4 0h9M9 4h4v4H9ZM14 10h4v4h-4ZM7 16h4v4H7Z',[]);
 const gear=pages.at(-1).panel;
 const preview=node('div','gearPreview'),sample=node('span','gearSample');
 sample.innerHTML=icon('options');preview.append(sample);gear.append(preview);
 const sliders=[];
 for(const [key,name,min,max,initial] of [
   ['fade',tdText('투명도'),0,80,0],['size',tdText('아이콘 크기'),65,130,100],['round',tdText('모서리 둥글기'),0,50,50]
 ]){
   const row=node('div','prefRow'),label=node('label','',name),input=node('input',''),out=node('output','');
   input.type='range';input.min=min;input.max=max;input.step=5;input.id='gear-'+key;
   const storage='touchdeck-gear-'+key;
   const saved=Number(localStorage.getItem(storage)??initial);
   input.value=Number.isFinite(saved)?saved:initial;
   function apply(){
     out.textContent=input.value+'%';
     const v=input.valueAsNumber;
     document.body.style.setProperty('--gear-'+key,key==='round'?v+'%':key==='fade'?1-v/100:v/100);
   }
   input.oninput=()=>{apply();localStorage.setItem(storage,input.value)};
   sliders.push(()=>{input.value=initial;input.oninput()});
   label.append(input,out);row.append(label);gear.append(row);apply();
 }
 const reset=node('button','',tdText('설정 버튼 기본값 복원'));
 reset.onclick=()=>sliders.forEach(fn=>fn());gear.append(reset);
 const login=node('button','',tdText('Windows 로그인 시 자동 실행'));
 login.id='loginStart';login.disabled=true;login.setAttribute('role','switch');
 menu.append(login);
 group('display',tdText('화면과 전원'),tdText('자동 실행, 모니터 이동, 시계 모드, 종료'),'#90c7ff',
   'M4 4h16q2 0 2 2v10H2V6q0-2 2-2ZM12 16v4M8 20h8',[
   ['loginStart',tdText('등록 상태 확인 중')],['screen'],['rest'],['idle',tdText('눌러서 시계로 전환할 대기 시간을 변경합니다.')],['quit']]);
 const hint=$('loginStartHint');
 hint.setAttribute('role','status');
 let registered;
 async function syncLogin(enabled=null){
   login.disabled=true;
   try{
     const status=await window.__TAURI__.core.invoke('login_start',{enabled});
     if(typeof status!=='boolean'||(enabled!==null&&status!==enabled))throw Error();
     registered=status;login.setAttribute('aria-checked',String(status));
     hint.textContent=status?tdText('이 실행 파일을 시작 앱에 등록했습니다.'):tdText('현재 Windows 계정에 이 실행 파일을 등록합니다.');
   }catch{
     registered=undefined;login.removeAttribute('aria-checked');
     hint.textContent=tdText('상태 확인 실패 · 눌러서 다시 확인하세요.');
   }finally{login.disabled=false}
 }
 login.onclick=()=>syncLogin(registered===undefined?null:!registered);
 $('pref-display').addEventListener('click',()=>syncLogin());
 show(null);
});

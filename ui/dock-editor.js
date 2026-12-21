window.openDockEditor=function(slots,onCommit,index=0){
const dlg=document.createElement('dialog');dlg.id='dockEditor';
const d=structuredClone(slots);let err=null;
function mk(tag,cls,txt){const e=document.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e}
function rebuild(){
row.replaceChildren();grid.replaceChildren();errEl.textContent=err||'';
for(let i=0;i<8;i++){
const it=d[i];
const btn=mk('button',it&&it.kind!=='empty'?'slot filled':'slot',i+1);
btn.textContent=DockStore.display(it)||tdText('빈 칸');btn.classList.toggle('selected',sel===i);
btn.onclick=()=>{sel=i;rebuild()};row.appendChild(btn);
}
const item=d[sel],card=mk('div','card');
const builtin=item.kind==='folder'&&/^p[0-3]$/.test(item.id);
const kind=mk('select');
kind.add(new Option(tdText('폴더'),'folder'));
kind.add(new Option(tdText('빈 칸'),'empty'));
for(const [id,name] of Object.entries(LABELS))if(!isSensor(id)||id==="cpu"||id==="ram")kind.add(new Option(tdText('바로가기 · ')+name,id));
for(const [i,label] of [tdText('기본'),tdText('미디어'),tdText('작업'),tdText('시스템')].entries()){
 const id='p'+i;
 if(!d.some(slot=>slot.id===id))kind.add(new Option(tdText('기존 폴더 · ')+label,id));
}
if(item.kind==='target')kind.add(new Option(item.target.program?tdText('연결된 프로그램'):tdText('연결된 파일'),'target'));
kind.value=item.kind==='action'?item.id:item.kind;

kind.onchange=()=>{
 const id=kind.value;
 if(item.kind==='folder'&&!builtin&&!confirm(tdText('이 폴더를 독에서 제거할까요? 저장하면 기존 버튼 구성에 접근할 수 없습니다.'))){kind.value='folder';return}
 d[sel]=/^p[0-3]$/.test(id)?DockStore.defaults()[Number(id)]:id==='folder'?DockStore.makeFolder(tdText('새 폴더')):id==='empty'?{kind:'empty'}:{kind:'action',id,label:LABELS[id]};
 if(item.style&&d[sel].kind!=='empty')d[sel].style=item.style;
 rebuild();
};
const lab=mk('input');lab.type='text';lab.maxLength=16;lab.value=DockStore.display(item)||'';lab.disabled=item.kind==='empty';
lab.oninput=()=>{item.label=lab.value;row.children[sel].textContent=lab.value||tdText('이름 입력')};
kind.ariaLabel=tdText('기능');lab.ariaLabel=tdText('표시 이름');
card.append(mk('label',null,tdText('기능')),kind,mk('label',null,tdText('표시 이름')),lab);
const mv=(dir,t)=>{const b=mk('button',null,t);b.onclick=()=>{const j=sel+dir;if(j>=0&&j<8){[d[sel],d[j]]=[d[j],d[sel]];sel=j;rebuild()}};return b};
card.appendChild(mv(-1,'◀'));card.appendChild(mv(1,'▶'));

const links=mk('div','dock-links');
for(const program of [true,false]){
 const pick=mk('button',program?'pick-program':'pick-file',program?tdText('＋ 프로그램 연결'):tdText('＋ 파일 연결'));
 pick.onclick=async()=>{
   if(!builtin&&item.kind==='folder'&&!confirm(tdText('저장하면 이 폴더의 버튼 구성에 접근할 수 없습니다. 연결 대상을 바꿀까요?')))return;
   dlg.inert=true;
   try{
     const result=await chooseDockTarget(dlg,program);
     if(result){d[sel]=item.style?{...result,style:item.style}:result;err=null;rebuild()}
   }catch(e){errEl.textContent=String(e)}
   finally{dlg.inert=false}
 };
 links.append(pick);
}
const design=mk('button','dock-design',tdText('버튼 디자인'));
design.disabled=item.kind==='empty';
design.onclick=()=>editAppearance({
 style:item.style||{},name:DockStore.display(item)||tdText('버튼'),symbol:item.kind==='action'?item.id:'files',
 source:item.target?.icon,skin:'glass',
 commit(style,all){
   d.forEach((slot,i)=>{if(slot.kind!=='empty'&&(i===sel||all))slot.style=copyAppearance(style,slot.style,i===sel)});
   rebuild();
 }
});
links.append(design);
grid.append(links,card,mk('p',null,item.target?tdText('연결 대상 · ')+item.target.label:tdText('설치된 프로그램(.exe), 바로가기(.lnk) 또는 문서를 선택하세요.')));

}
const row=mk('div','row');const grid=mk('div','grid');let sel=index;
const errEl=mk('div','err');
dlg.append(mk('h2',null,tdText('하단 독 편집')),row);dlg.appendChild(grid);dlg.appendChild(errEl);
const actions=mk('div','actions');
const cancelBtn=mk('button',null,tdText('취소'));cancelBtn.onclick=()=>dlg.close();
const saveBtn=mk('button',null,tdText('저장'));
saveBtn.onclick=async()=>{dlg.inert=true;try{await onCommit(d.map(s=>s.kind==="empty"?s:{...s,label:s.label.trim()}));dlg.close()}catch(e){err=e.message||String(e);rebuild()}finally{dlg.inert=false}};
actions.appendChild(cancelBtn);actions.appendChild(saveBtn);dlg.appendChild(actions);
document.body.appendChild(dlg);dlg.showModal();
dlg.addEventListener('cancel',e=>{if(dlg.inert)e.preventDefault()});
dlg.addEventListener('close',()=>{dlg.remove();native('save_targets',{keys:[]}).catch(()=>{})});
rebuild();
};

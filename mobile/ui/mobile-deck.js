"use strict";
// A private deck contains references only. Labels, server IDs and permissions
// are always resolved from the current PC snapshot, never from local actions.
const mobileDeck = (() => {
  let catalog, config, key, drag;
  const t=localText, grid=$("#buttonGrid"), bar=$("#deckEditBar");
  const folder=()=>deck?.folders[activeFolder];
  const split=()=>!!config?.independent;
  const storageKey=id=>"mobile.v1."+encodeURIComponent(id);
  const orientation=()=>horizontal()?"landscape":"portrait";
  const single=(arr)=>[...new Set(arr)];
  function fromPC(){
    const folders=catalog.folders.map((f,i)=>{
      const sorted=dir=>{
        const order=prefs[dir].order;
        const ids=f.buttons.map(b=>b.id);
        return single([...order.filter(id=>ids.includes(id)),...ids]);
      };
      return {id:f.id??"source-"+i,name:f.name,portrait:sorted("portrait"),landscape:sorted("landscape")};
    });
    if(!folders.length)folders.push({id:"empty",name:t("내 덱","My deck"),portrait:[],landscape:[]});
    return folders;
  }
  function project(){
    if(!split())return catalog;
    const live=new Map(catalog.folders.flatMap(f=>f.buttons.map(b=>[b.id,b])));
    return {folders:config.folders.map(f=>({id:f.id,name:f.name,
      buttons:f[orientation()].map(id=>live.get(id)).filter(Boolean)}))};
  }
  function receive(snapshot){
    const next=demo?"mobile.demo":storageKey(currentPc.id);
    if(next!==key){
      key=next;
      config=store.get(key,null);
      if(!Array.isArray(config?.folders)||!config.folders.length||
        !config.folders.every(f=>typeof f?.name==="string"&&Array.isArray(f.portrait)&&Array.isArray(f.landscape)))config=null;
    }
    if(catalog!==snapshot&&sheet.open&&sheet.dataset.deckEdit==="1"&&
       JSON.stringify(catalog?.folders)!==JSON.stringify(snapshot.folders))sheet.close();
    catalog=snapshot;
    return project();
  }
  function reset(){
    cancelDrag();
    catalog=config=key=null;
    bar.hidden=true;
    $("#edit").innerHTML=glyph("edit");
    $("#edit").setAttribute("aria-pressed","false");
    $("#edit").ariaLabel=t("버튼 편집","Edit buttons");
  }
  function persist(next,index=activeFolder){
    if(!key||!store.set(key,next)){
      if(sheet.open)sheet.close();
      toast(t("저장 공간이 부족해요. 기존 덱을 유지했어요.","Storage full. Your deck is unchanged."));
      return false;
    }
    const first=!split()&&next.independent;
    config=next;
    deck=project();
    activeFolder=deck.folders[index]?index:0;
    if(sheet.open)sheet.close();
    renderDeck();
    if(first)toast(t("모바일 덱에 저장했어요. PC 구성은 그대로예요.","Saved on this device. Your PC is unchanged."));
    return true;
  }
  function change(fn,index){
    if(config&&!split()&&!confirm(t("저장해 둔 모바일 덱을 현재 PC 구성으로 교체하고 편집할까요? 기존 덱을 쓰려면 취소 후 PC 동기화 메뉴에서 불러오세요.",
      "Replace your saved mobile deck with the current PC layout? Cancel and choose Resume mobile deck to keep editing the saved copy.")))return false;
    const folders=split()?JSON.parse(JSON.stringify(config.folders)):fromPC();
    fn(folders[activeFolder]||folders[0],folders);
    return persist({independent:true,folders},index);
  }
  function dialog(title){
    openSheet(title);
    sheet.dataset.deckEdit="1";
  }
  function hint(text){
    insert(sheet,'<p class="deckHelp"></p>').textContent=text;
  }
  function both(f,fn){
    for(const k of ["portrait","landscape"])f[k]=fn(f[k]);
  }
  function remove(b){
    change(f=>both(f,ids=>ids.filter(id=>id!==b.id)));
  }
  function move(id,to){
    const ids=ordered(folder()?.buttons||[]).map(b=>b.id);
    const from=ids.indexOf(id);
    if(from===-1||from===to||to<0||to>=ids.length)return;
    ids.splice(from,1);ids.splice(to,0,id);
    if(split()){
      change(f=>{
        const dir=orientation();
        // Keep references to temporarily unavailable PC actions in place.
        let i=0;f[dir]=f[dir].map(old=>ids.includes(old)?ids[i++]:old);
      });
    }else{
      const l=layout(),old=l.order;
      l.order=old.filter(id=>!ids.includes(id)).concat(ids);
      if(!save())l.order=old;
      sheet.close();renderDeck();
    }
  }
  function add(){
    dialog(t("버튼 추가","Add button"));
    hint(t("PC에서 허용한 버튼을 이 폴더에 추가해요. PC의 덱은 바뀌지 않아요.",
      "Add a button shared by your PC to this folder. Your PC deck stays unchanged."));
    const used=new Set(folder()?.buttons.map(b=>b.id));
    let count=0;
    for(const f of catalog.folders){
      const options=f.buttons.filter(b=>!used.has(b.id)&&!b.localOnly);
      if(!options.length)continue;
      insert(sheet,"<h4></h4>").textContent=f.name;
      for(const b of options){
        const el=button(sheet,"pickTile"+count++,"",()=>{
          if(change(target=>both(target,ids=>single([...ids,b.id])))){
            grid.lastElementChild?.scrollIntoView({block:"nearest"});
          }
        });
        el.textContent="＋ "+b.label;
      }
    }
    if(!count)hint(t("추가할 버튼이 없어요. PC의 버튼 편집에서 동작을 등록해 주세요.",
      "All available buttons are here. Create more in Edit buttons on your PC."));
  }
  function manage(){
    dialog(t("폴더 관리","Folders"));
    hint(t("이 기기의 모바일 덱만 변경합니다.","Changes apply to this device only."));
    const input=insert(sheet,'<input id="folderName" type="text" maxlength="32" autocomplete="off">');
    input.placeholder=t("폴더 이름","Folder name");input.ariaLabel=input.placeholder;
    const getName=()=>{
      const name=input.value.trim();
      if(!name||deck.folders.some(f=>f.name===name)){
        input.setCustomValidity(t("다른 이름을 입력하세요.","Enter a different name."));
        input.reportValidity();return;
      }
      return name;
    };
    input.oninput=()=>input.setCustomValidity("");
    button(sheet,"newFolder",t("＋ 폴더 만들기","＋ New folder"),()=>{
      const name=getName();if(!name)return;
      const index=deck.folders.length;
      change((_,folders)=>folders.push({id:"mobile-"+Date.now(),name,portrait:[],landscape:[]}),index);
    });
    if(!folder())return;
    button(sheet,"renameFolder",t("현재 폴더 이름 변경","Rename current folder"),()=>{
      const name=getName();if(name)change(f=>f.name=name);
    });
    const del=button(sheet,"deleteFolder",t("현재 폴더 삭제","Delete current folder"),()=>{
      if(!confirm(t("모바일 덱에서 이 폴더와 안의 버튼을 삭제할까요?","Remove this folder and its buttons from the mobile deck?")))return;
      change((_,folders)=>folders.splice(activeFolder,1),Math.max(0,activeFolder-1));
    });
    del.disabled=deck.folders.length<=1;
  }
  function modes(){
    dialog(t("덱 구성","Deck layout"));
    hint(t("PC 동기화는 폴더와 버튼 목록을 따라갑니다. 모바일 덱은 이 PC에 대해 따로 저장되며, PC가 공유한 동작만 쓸 수 있어요.",
      "Sync follows the PC folder and button list. A mobile deck is saved separately for each PC and uses only actions shared by that PC."));
    button(sheet,"syncPC",t("PC 동기화","Sync with PC"),()=>persist({...config,independent:false},0)).disabled=!split();
    button(sheet,"useMobile",config?t("모바일 덱 불러오기","Resume mobile deck"):t("모바일 덱 만들기","Create mobile deck"),
      ()=>persist({independent:true,folders:config?.folders||fromPC()},0)).disabled=split();
    if(config)button(sheet,"resetMobile",t("현재 PC 구성으로 다시 복사","Replace from PC"),()=>{
      if(confirm(t("저장된 모바일 덱을 덮어쓸까요?","Replace your saved mobile deck?")))
        persist({independent:true,folders:fromPC()},0);
    });
  }
  $("#addTile").onclick=add;
  $("#deckMode").onclick=modes;
  $("#manageFolders").onclick=manage;
  function render(){
    cancelDrag();
    if(split())deck=project();
    bar.hidden=!editing;
    $("#edit").setAttribute("aria-pressed",String(editing));
    $("#edit").ariaLabel=editing?t("편집 완료","Done editing"):t("버튼 편집","Edit buttons");
    $("#edit").innerHTML=editing?"✓":glyph("edit");
    $("#deckMode").textContent=split()?t("모바일 덱 ▾","Mobile ▾"):t("PC 동기화 ▾","PC sync ▾");
    $("#addTile").textContent=t("＋ 버튼 추가","＋ Add button");
    $("#manageFolders").textContent=t("폴더 관리","Folders");
    grid.classList.toggle("tileEditing",editing);
  }

  // A short tap opens editing. Until the hold threshold, keep native scrolling.
  function cancelDrag(){
    if(!drag)return;
    clearTimeout(drag.timer);
    drag.tile.classList.remove("dragSource");
    drag.target?.classList.remove("dragTarget");
    cancelAnimationFrame(drag.frame);
    drag=null;
  }
  function down(e,pt){
    if(!editing||!pt||drag)return;
    const tile=e.target.closest(".tile");
    if(!tile)return;
    const state=drag={tile,x:pt.clientX,y:pt.clientY};
    state.timer=setTimeout(()=>{
      if(drag!==state||!editing||!tile.isConnected)return;
      state.active=true;tile.classList.add("dragSource");vibrate(18);
    },380);
  }
  function locate(){
    const {x,y}=drag;
    drag.target?.classList.remove("dragTarget");
    const tile=document.elementFromPoint(x,y)?.closest("#buttonGrid .tile");
    drag.target=tile;
    if(tile&&tile!==drag.tile)tile.classList.add("dragTarget");
    const bounds=grid.getBoundingClientRect();
    const step=y<bounds.top+22?-6:y>bounds.bottom-22?6:0;
    if(step&&x>=bounds.left&&x<=bounds.right){
      const old=grid.scrollTop;grid.scrollTop+=step;
      if(old!==grid.scrollTop)drag.frame=requestAnimationFrame(locate);
    }
  }
  function track(e,pt){
    if(!drag||!pt)return;
    if(!drag.active){
      if(Math.hypot(pt.clientX-drag.x,pt.clientY-drag.y)>10)cancelDrag();
      return;
    }
    if(e.cancelable)e.preventDefault();
    drag.x=pt.clientX;drag.y=pt.clientY;
    cancelAnimationFrame(drag.frame);locate();
  }
  function drop(e){
    if(!drag)return;
    const {tile,active,target}=drag;
    cancelDrag();
    if(!active)return;
    if(e.cancelable)e.preventDefault();
    if(target&&tile!==target&&target.isConnected)move(tile.dataset.id,[...grid.children].indexOf(target));
  }
  grid.addEventListener("touchstart",e=>e.touches.length===1?down(e,e.touches[0]):cancelDrag(),{passive:true});
  grid.addEventListener("touchmove",e=>track(e,e.touches[0]),{passive:false});
  grid.addEventListener("touchend",drop,{passive:false});
  grid.addEventListener("touchcancel",cancelDrag);
  grid.addEventListener("contextmenu",e=>{if(editing)e.preventDefault()});
  grid.addEventListener("mousedown",e=>{if(e.button===0)down(e,e)});
  window.addEventListener("mousemove",e=>track(e,e));
  window.addEventListener("mouseup",drop);
  window.addEventListener("blur",cancelDrag);
  document.addEventListener("visibilitychange",cancelDrag);
  return {reset,receive,render,split,move,remove,storageKey};
})();

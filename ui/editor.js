/**
 * ui/editor.js — DeckMonitor vanilla JS transaction layer.
 *
 * Manages an in-memory layout buffer with full undo support (max 25 snapshots),
 * per-profile metadata persistence, and validation. Exposes window.editor API.
 *
 * Expected globals:
 *   let layout          – Array of 12 id strings (the live slot array)
 *   let editMode        – Boolean flag
 *   const LABELS        – Object/array mapping ids to display labels
 *   function renderGrid()
 *   function save()
 *   window.currentProfile() → Korean profile name string
 *   function toast(msg)
 */

(function () {
  'use strict';

  // ── Constants ────────────────────────────────────────────────────────
  const SLOT_COUNT = Widgets.count;
  const MAX_UNDO = 25;
  const NAME_MAX_LEN = 12;
  const META_PREFIX = 'touchdeck_meta_';

  // ── Internal state ───────────────────────────────────────────────────
  let undoStack = [];   // Array of { layout: [...], meta: {...} } snapshots
  let activeTx = null;  // Current transaction buffer (null when idle)

  // ── Validation helpers ───────────────────────────────────────────────

  /** Returns true if `id` is a non-empty string present in LABELS. */
  function isValidId(id) {
    if (typeof id !== 'string' || id.length === 0) return false;
    // LABELS may be an object map or array; support both.
    if (LABELS && typeof LABELS === 'object') {
      if (Array.isArray(LABELS)) return LABELS.includes(id);
      return Object.prototype.hasOwnProperty.call(LABELS, id);
    }
    // Fallback: accept any non-empty string if LABELS unavailable.
    return true;
  }

  /** Trims and clamps a custom name to NAME_MAX_LEN characters. */
  function sanitizeName(name) {
    if (typeof name !== 'string') return '';
    return name.trim().slice(0, NAME_MAX_LEN);
  }

  /** Clamps index to valid slot range. */
  function clampIndex(i) {
    const n = Number(i);
    if (!Number.isInteger(n) || n < 0 || n >= SLOT_COUNT) {
      throw new RangeError(`Slot index must be 0–${SLOT_COUNT - 1}, got ${i}`);
    }
    return n;
  }

  // ── Deep-copy helpers ────────────────────────────────────────────────

  function copyLayout(src) {
    return src.slice(); // flat array of strings — shallow copy suffices
  }

  function copyMeta(src) {
    const out = {};
    for (const k of Object.keys(src)) {
      out[k] = structuredClone(src[k]);
    }
    return out;
  }

  // ── Profile-scoped metadata persistence ──────────────────────────────

  function metaKey() {
    const profile = window.currentProfile();
    return META_PREFIX + encodeURIComponent(profile);
  }

  /** Loads persisted metadata for the active profile. Returns plain object. */
  function loadMeta() {
    try {
      const saved = ButtonStore.read(window.currentProfile()); if (saved) return saved.meta; const raw = localStorage.getItem(metaKey());
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      // Ensure shape: { [index]: { name, icon } }
      const meta = {};
      for (const k of Object.keys(parsed)) {
        const idx = Number(k);
        if (Number.isInteger(idx) && idx >= 0 && idx < SLOT_COUNT) {
          meta[idx] = {
            target:parsed[idx].target,style:parsed[idx].style,
            display:parsed[idx].display,noTap:parsed[idx].noTap,
            sensorName:parsed[idx].sensorName,
            hotkey:typeof parsed[idx].hotkey === 'string' || parsed[idx].hotkey === null
              ? parsed[idx].hotkey : undefined,
            name: sanitizeName(parsed[idx].name || ''),
            icon: typeof parsed[idx].icon === 'string' ? parsed[idx].icon : ''
          };
        }
      }
      if(parsed.deck)meta.deck=parsed.deck;return meta;
    } catch (_) {
      return {};
    }
  }


  // ── Undo stack management ────────────────────────────────────────────

  function pushSnapshot(layoutSrc, metaSrc) {
    undoStack.push({ layout: copyLayout(layoutSrc), meta: copyMeta(metaSrc), macros:structuredClone(activeTx.macros) });
    if (undoStack.length > MAX_UNDO) {
      undoStack.shift(); // drop oldest
    }
  }

  function popSnapshot() {
    return undoStack.pop() || null;
  }

  // ── Apply snapshot to live globals and persist ───────────────────────

  let selected=0, swapping=false, monitoring=false, symbols=false;
  let painted=null;
  const meta=i=>(activeTx?.meta || painted || loadMeta())[i]||{};
  function beginPaint(){painted=activeTx?.meta || loadMeta()}
  const viewOf=i=>Widgets.resolve(layout[i],meta(i));
  // Materialize implicit pre-0.10 sensor display before changing the tap binding.
  function editable(i){
    const m={...meta(i)},v=viewOf(i);
    if(isSensor(layout[i])&&!m.display){
      m.display=v.sensor||'icon';
      if(v.sensor&&m.name){m.sensorName=m.name;delete m.name}
    }
    return m;
  }
  let hotkeyListening=false;
  function hotkeyConflict(combo,except){
    const H=window.CompactHotkeys;
    if(!H||!combo)return -1;
    for(let i=0;i<SLOT_COUNT;i++){
      if(i===except)continue;
      if(H.effective(i,meta(i))===combo)return i;
    }
    return -1;
  }
  function paintHotkey(){
    const btn=$('hotkeyCapture'),warn=$('hotkeyWarn');
    if(!btn||!activeTx)return;
    const H=window.CompactHotkeys;
    const combo=H?H.effective(selected,meta(selected)):null;
    btn.textContent=hotkeyListening?tdText('키를 누르세요… (Esc 취소)')
      :combo?H.label(combo):tdText('없음');
    btn.classList.toggle('listening',hotkeyListening);
    const clash=hotkeyConflict(combo,selected);
    warn.textContent=clash>=0
      ?tdText('충돌: ')+(clash+1)+tdText('번 버튼과 겹칩니다'):'';
  }
  let pendingHotkey=null;
  function applyHotkey(combo,clash=-1){
    if(!activeTx)return;
    pushSnapshot(layout,activeTx.meta);
    if(clash>=0)
      activeTx.meta[clash]={...editable(clash),hotkey:null};
    if(combo===undefined){
      const m={...editable(selected)};delete m.hotkey;
      activeTx.meta[selected]=m;
    }else{
      activeTx.meta[selected]={...editable(selected),hotkey:combo};
    }
    hotkeyListening=false;
    preview();
  }
  function requestHotkey(combo){
    const H=window.CompactHotkeys;
    const effective=combo===undefined
      ?(H?H.defaults[selected]||null:null):combo;
    const clash=hotkeyConflict(effective,selected);
    if(clash<0){applyHotkey(combo);return}
    hotkeyListening=false;
    pendingHotkey={combo,clash,selected};
    const name=viewOf(clash).title||LABELS[layout[clash]]||layout[clash];
    $('hotkeyConflictText').textContent=
      tdText('이 단축키는 ')+'\''+name+'\''+
      tdText(' 버튼에 지정돼 있어요. 적용하면 그 버튼의 단축키가 해제됩니다.');
    paintHotkey();
    const dialog=$('hotkeyConflictDialog');
    if(dialog && !dialog.open)dialog.showModal();
  }
  function closeHotkeyConflict(apply){
    const pending=pendingHotkey;
    pendingHotkey=null;
    const dialog=$('hotkeyConflictDialog');
    if(dialog?.open)dialog.close();
    if(!pending||!activeTx||pending.selected!==selected){paintHotkey();return}
    if(apply)applyHotkey(pending.combo,pending.clash);
    else paintHotkey();
  }
  function preview(fill=true){
    const v=viewOf(selected);
    paintHotkey();
    window.DeckFeatures?.paintMacros?.();
    syncDesign();
    renderGrid();
    $('grid').children[selected].classList.add('chosen');
    $('undo').disabled=!undoStack.length;
    $('guide').textContent=swapping?tdText('오른쪽에서 바꿀 위치를 누르세요.'):(selected+1)+tdText('번 · ')+(v.sensor?v.label+' → ':'')+v.tap;
    $('guide').title=$('guide').textContent;
    $('swap').textContent=swapping?tdText('교환 취소'):tdText('위치 교환');
    if(fill)$('caption').value=v.title===v.label?'':v.title;
    $('caption').placeholder=v.label+tdText(' · 이름 변경');
    $('functions').classList.toggle('selected',!symbols&&!monitoring);
    $('sensors').classList.toggle('selected',monitoring);
    $('palette').classList.toggle('monitoring',monitoring);
    $('symbols').classList.toggle('selected',symbols);
    $('palette').replaceChildren();
    const chosen=symbols?meta(selected).icon||'':monitoring?v.sensor||'icon':v.target?null:v.action||'none';
    const ids=Object.keys(LABELS).filter(k=>monitoring?isSensor(k):!isSensor(k));
    ids.unshift(symbols?'':monitoring?'icon':'cpu');
    if(!symbols&&!monitoring)ids.splice(1,0,'none');
    for(const id of ids){
      const b=document.createElement('button');b.dataset.key=id;
      b.innerHTML=icon(id==='none'?'dim':id==='icon'?meta(selected).icon||layout[selected]:id||layout[selected])+'<span></span>';
      b.lastChild.textContent=id==='none'?tdText('동작 없음'):id==='icon'?tdText('아이콘 표시'):!monitoring&&id==='cpu'?tdText('작업 관리자'):id?LABELS[id]:tdText('자동');
      b.classList.toggle('selected',chosen===id);
      b.onclick=()=>{pushSnapshot(layout,activeTx.meta);swapping=false;
        if(symbols){
          const {image,symbol,...style}=current();
          activeTx.meta[selected]={...meta(selected),icon:id,style};
        }
        else if(monitoring){
          const item=editable(selected);
          if(id!=='icon'&&id!==v.sensor)delete item.sensorName;
          activeTx.meta[selected]={...item,display:id};
        }else{
          activeTx.meta[selected]={...editable(selected),target:null,relink:false,noTap:id==='none',display:v.sensor||'icon'};
          if(id!=='none')layout[selected]=id;
        }
        preview()};
      $('palette').append(b);
    }
  }
  function select(i){
    if(swapping&&i!==selected){
      pushSnapshot(layout,activeTx.meta);
      const m=activeTx.meta;
      [layout[selected],layout[i]]=[layout[i],layout[selected]];
      [m[selected],m[i]]=[m[i]||{},m[selected]||{}];
      const steps=activeTx.macros;
      [steps[selected],steps[i]]=[steps[i],steps[selected]];
      for(const n of [selected,i])if(!steps[n])delete steps[n];
    }
    selected=i;swapping=false;preview();
  }
  function start(index=0){
    swapping=false;activeTx={layout:copyLayout(layout),meta:loadMeta(),macros:DeckFeatures.loadMacros()};
    editMode=true;undoStack=[];symbols=false;monitoring=!!viewOf(index).sensor;
    $('profileTitle').textContent=window.folderLabel()+tdText(' · 버튼 편집');
    document.body.classList.add('studio');$('studio').hidden=false;
    select(index);
  }
  async function finish(commit){
    if(!activeTx)return;
    const keys=commit?Object.values(activeTx.meta).map(m=>m.target?.key).filter(Boolean):[];
    $('studio').inert=true;$('grid').inert=true;
    try{await native('save_targets',{keys})}catch(e){toast(String(e));return}
    finally{$('studio').inert=false;$('grid').inert=false}
    if(commit){
      try{window.saveProfile(activeTx.meta,activeTx.macros)}catch{toast(tdText('저장 공간이 부족합니다. 편집한 내용은 유지됩니다.'));return}
    }
    else layout.splice(0,SLOT_COUNT,...activeTx.layout);
    activeTx=null;editMode=false;undoStack=[];
    document.body.classList.remove('studio');$('studio').hidden=true;renderGrid();
  }
  $('caption').onfocus=()=>pushSnapshot(layout,activeTx.meta);
  $('caption').oninput=()=>{
    activeTx.meta[selected]={...editable(selected),[viewOf(selected).caption]:sanitizeName($('caption').value)};
    $('grid').children[selected].lastChild.textContent=viewOf(selected).title;
    $('undo').disabled=false;
  };
  $('undo').onclick=()=>{const snap=popSnapshot();if(!snap)return;
    layout.splice(0,SLOT_COUNT,...snap.layout);activeTx.meta=snap.meta;activeTx.macros=snap.macros;swapping=false;preview()};
  $('resetKeys').onclick=()=>{
    if(Object.keys(activeTx.macros).length&&!confirm(tdEnglish?'Reset buttons and remove their macros?':'버튼을 초기화하고 연결된 매크로도 삭제할까요?'))return;
    pushSnapshot(layout,activeTx.meta);layout.splice(0,SLOT_COUNT,...window.factoryLayout());activeTx.meta={};activeTx.macros={};swapping=false;preview()};
  $('swap').onclick=()=>{swapping=!swapping;preview()};
  $('sensors').onclick=()=>{monitoring=true;symbols=false;preview()};
  $('symbols').onclick=()=>{monitoring=false;symbols=true;preview()};
  $('functions').onclick=()=>{monitoring=false;symbols=false;preview()};
  $('hotkeyCapture').onclick=()=>{hotkeyListening=true;paintHotkey();
    $('hotkeyCapture').focus()};
  $('hotkeyClear').onclick=()=>{if(!activeTx)return;pushSnapshot(layout,activeTx.meta);
    activeTx.meta[selected]={...editable(selected),hotkey:null};preview()};
  $('hotkeyReset').onclick=()=>{if(activeTx)requestHotkey(undefined)};
  $('hotkeyConflictApply').onclick=()=>closeHotkeyConflict(true);
  $('hotkeyConflictCancel').onclick=()=>closeHotkeyConflict(false);
  $('hotkeyConflictDialog').addEventListener('cancel',e=>{
    e.preventDefault();closeHotkeyConflict(false);
  });
  document.addEventListener('keydown',e=>{
    if(!hotkeyListening||!activeTx)return;
    e.preventDefault();e.stopPropagation();
    if(e.key==='Escape'){hotkeyListening=false;paintHotkey();return}
    const combo=window.CompactHotkeys?.comboFromEvent(e);
    if(!combo)return; // modifier alone: keep listening
    requestHotkey(combo);
  },true);
  $('commit').onclick=()=>finish(true);
  $('discard').onclick=()=>finish(false);

  const deck=()=>({split:window.currentProfile()==='시스템',...meta('deck')});
  const current=()=>meta(selected).style||{};
  const snapshot=()=>pushSnapshot(layout,activeTx.meta);
  function paint(btn,m){
    const group=deck(),s=m.style||{};
    const separate=!!group.split;
    document.body.classList.toggle('split',separate);
    $('grid').style.setProperty('--gap',(group.gap??1.6)+'vh');
    btn.style.setProperty('--gap-factor',String(1+(1.6-(group.gap??1.6))*.055));
    applyAppearance(btn,s,group.split===true?'glass':meta('deck').split===false?'flat':'crystal');
  }
  function syncDesign(){
    const group=deck();
    $('split').classList.toggle('selected',!!group.split);
    $('grouped').classList.toggle('selected',!group.split);
    $('unlink').disabled=!meta(selected).target;
  }
  function groupChange(patch){snapshot();activeTx.meta.deck={...deck(),...patch};preview()}
  $('styles').onclick=()=>{
    const item=meta(selected),id=layout[selected];
    const symbol=item.icon||(item.target?'files':id);
    editAppearance({
      style:current(),name:viewOf(selected).title,
      meter:$('grid').children[selected].querySelector('.sensor'),
      symbol,source:item.icon?null:item.target?.icon,
      skin:deck().split?'glass':meta('deck').split===false?'flat':'crystal',gap:deck().gap??1.6,
      commit(style,all,gap){
        snapshot();
        if(gap!==undefined)activeTx.meta.deck={...deck(),gap};
        for(let i=0;i<Widgets.count;i++)if(all||i===selected){
          const old=meta(i);
          activeTx.meta[i]={...old,style:copyAppearance(style,old.style,i===selected)};
        }
        preview();
      }
    });
  };
  $('split').onclick=()=>groupChange({split:true});
  $('grouped').onclick=()=>groupChange({split:false});
  async function connect(program){
    const tx=activeTx,index=selected;
    try{
      const target=await native('choose_target',{program});
      if(!target||tx!==activeTx)return;
      snapshot();activeTx.meta[index]={...editable(index),target,relink:false,noTap:false,name:'',icon:''};preview();
    }catch(e){toast(String(e))}
  }
  $('program').onclick=()=>connect(true);$('document').onclick=()=>connect(false);
  $('unlink').onclick=()=>{snapshot();activeTx.meta[selected]={...editable(selected),target:null};preview()};
  window.editor={meta,select,start,paint,beginPaint,
    macroIndex:()=>selected, macroSteps:()=>activeTx?.macros,
    changeSteps(update){
      if(!activeTx)return;
      snapshot();
      const steps=activeTx.macros[selected]||[];
      update(steps);
      if(steps.length)activeTx.macros[selected]=steps;else delete activeTx.macros[selected];
      preview(false);
    }
  };
})();

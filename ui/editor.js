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
    undoStack.push({ layout: copyLayout(layoutSrc), meta: copyMeta(metaSrc) });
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
  function preview(fill=true){
    const v=viewOf(selected);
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
          activeTx.meta[selected]={...editable(selected),target:null,noTap:id==='none',display:v.sensor||'icon'};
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
    }
    selected=i;swapping=false;preview();
  }
  function start(index=0){
    activeTx={layout:copyLayout(layout),meta:loadMeta()};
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
      try{window.saveProfile(activeTx.meta)}catch{toast(tdText('저장 공간이 부족합니다. 편집한 내용은 유지됩니다.'));return}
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
    layout.splice(0,SLOT_COUNT,...snap.layout);activeTx.meta=snap.meta;swapping=false;preview()};
  $('resetKeys').onclick=()=>{pushSnapshot(layout,activeTx.meta);layout.splice(0,SLOT_COUNT,...window.factoryLayout());activeTx.meta={};swapping=false;preview()};
  $('swap').onclick=()=>{swapping=!swapping;preview()};
  $('sensors').onclick=()=>{monitoring=true;symbols=false;preview()};
  $('symbols').onclick=()=>{monitoring=false;symbols=true;preview()};
  $('functions').onclick=()=>{monitoring=false;symbols=false;preview()};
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
      snapshot();activeTx.meta[index]={...editable(index),target,noTap:false,name:'',icon:''};preview();
    }catch(e){toast(String(e))}
  }
  $('program').onclick=()=>connect(true);$('document').onclick=()=>connect(false);
  $('unlink').onclick=()=>{snapshot();activeTx.meta[selected]={...editable(selected),target:null};preview()};
  window.editor={meta,select,start,paint,beginPaint};
})();

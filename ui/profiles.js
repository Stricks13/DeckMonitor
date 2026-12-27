// ui/profiles.js — loaded last; named profile system for DeckMonitor

(function () {
  'use strict';

  const PROFILES_KEY = 'touchdeck-profiles';
  const ACTIVE_KEY   = 'touchdeck-active-profile';

  const PROFILE_NAMES = ['기본', '미디어', '작업', '시스템'];

  let slots=DockStore.load();
  const folderName=id=>/^p[0-3]$/.test(id)?PROFILE_NAMES[Number(id[1])]:id;
  const folders=()=>slots.filter(s=>s.kind==='folder').map(s=>folderName(s.id));
  window.folderLabel=()=>DockStore.display(slots.find(s=>s.kind==='folder'&&folderName(s.id)===activeProfile))||activeProfile;
  let profiles = {};
  let activeProfile = '기본';

  // ── persistence helpers ───────────────────────────────────────────────

  function loadAll() {
    try {
      const raw = localStorage.getItem(PROFILES_KEY);
      if(raw){const parsed=JSON.parse(raw);if(parsed && typeof parsed==="object" && !Array.isArray(parsed))profiles=parsed;}
    } catch (_) { /* corrupted data – start fresh */ }

    // Guarantee every profile name exists with a valid array
    for (const name of new Set([...PROFILE_NAMES,...folders()])) {
      const saved=ButtonStore.read(name); if(saved){profiles[name]=saved.ids;continue} if (!Array.isArray(profiles[name]) || name==="기본" || profiles[name].length !== Widgets.count || !profiles[name].every(isValidId)) {
        profiles[name] = buildDefault(name);
      }
    }

    const saved = localStorage.getItem(ACTIVE_KEY);
    activeProfile = folders().includes(saved)?saved:(folders()[0]||PROFILE_NAMES[0]);
  }



  // ── default layouts per profile ───────────────────────────────────────

  function buildDefault(name) {
    if(name.startsWith('f-'))return DEFAULTS.slice();
    if(name==='시스템')return ['gpu','compute','gputemp','vram','vrampercent','gpuclock','cpu','ram','fan','files','calc','sound'];
    if (name === '미디어') {
      return [
        'youtube', 'discord', 'steam',
        'down', 'up', 'files',
        'prev',    'play',    'next',
        'mute',    'sound',   'dim'
      ];
    }
    if (name === '작업') {
      return [
        'files',   'calc',    'codex',
        'chatgpt', 'strata',  'steam',
        'up',      'down',    'capture',
        'mute',    'dim',     'sound'
      ];
    }
    // 기본 – read from original KEY if present, otherwise canonical default
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr) && arr.length === Widgets.count &&
            arr.every(id => Object.hasOwn(LABELS, id))) {
          return arr;
        }
      }
    } catch (_) { /* fall through */ }

    return ['steam','discord','youtube','prev','play','next','mute','capture','files','down','up','dim'];
  }

  // ── validation ────────────────────────────────────────────────────────

  function isValidId(id) {
    return typeof id === 'string' && Object.hasOwn(LABELS, id);
  }

  // ── profile switching ─────────────────────────────────────────────────

  function switchProfile(name) {
    if (name === activeProfile) return;
    if (typeof editMode !== 'undefined' && editMode) {
      toast(tdText('편집 중에는 프로필을 바꿀 수 없습니다'));
      return;
    }

    // Persist current edits into the in-memory store before switching
    profiles[activeProfile] = layout.map(id => isValidId(id) ? id : '');
    activeProfile = name;

    // Load new profile into the global layout array (mutate in-place so
    // every reference to `layout` stays valid)
    const next = profiles[name];
    for (let i = 0; i < Widgets.count; i++) layout[i] = next[i];

    try{localStorage.setItem(ACTIVE_KEY,activeProfile)}catch{toast(tdText('프로필 전환을 저장하지 못했습니다'))}
    renderGrid();
    highlightActiveButton();

  }

  // ── saveProfile replaces the original save() body ─────────────────────

  function saveProfile(meta,macros) {
    ButtonStore.write(activeProfile, layout, meta, macros);
    profiles[activeProfile] = layout.slice();
    window.dispatchEvent(new Event("deck-changed"));
  }

  // Expose globally so existing editor code can call saveProfile()
  window.saveProfile = saveProfile;
  window.companionFolders=()=>slots.filter(s=>s.kind==='folder').map(slot=>{
    const id=folderName(slot.id);
    return {id,name:DockStore.display(slot)||id,ids:profiles[id]||buildDefault(id)};
  });
  window.currentProfile=()=>activeProfile;
  window.factoryLayout=()=>activeProfile==='기본'?DEFAULTS.slice():buildDefault(activeProfile);

  // ── nav button helpers ────────────────────────────────────────────────

  function highlightActiveButton() {
    const nav = document.getElementById('profiles');
    if (!nav) return;
    for (const btn of nav.querySelectorAll('[data-profile-name]')) {
      const isActive = btn.dataset.profileName === activeProfile;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-pressed', String(isActive));
    }
  }

  function createNavButtons() {
    const nav = document.getElementById('profiles');
    if (!nav) return;

    nav.replaceChildren();
    for (const [index,slot] of slots.entries()) {
      const btn=document.createElement('button');
      const folder=slot.kind==='folder';
      if(slot.kind==='empty')continue;
      btn.dataset.kind=slot.kind;btn.dataset.actionId=slot.id||'external';btn.dataset.slot=index;
      btn.setAttribute('aria-label',DockStore.display(slot));
      if(slot.kind==='target')paintDockTarget(btn,slot);
      else btn.innerHTML=icon(folder?({p0:'homeDock',p1:'mediaDock',p2:'workDock',p3:'systemDock'}[slot.id]||'files'):slot.id);
      const label=document.createElement('span');
      label.textContent=DockStore.display(slot);btn.append(label);
      if(folder){
        const name=folderName(slot.id);
        btn.dataset.profileName=name;
        btn.onclick=()=>switchProfile(name);
      }else if(slot.kind==='action')btn.onclick=()=>slot.id==='dim'?toggleDim():invoke(slot.id);
      if(slot.style&&Object.keys(slot.style).length)applyAppearance(btn,slot.style,'glass');
      nav.append(btn);
    }
    highlightActiveButton();
  }
  $('dockEdit').onclick=()=>window.editDock(0);
  window.editDock=(index)=>{
    $('settings').close();
    openDockEditor(slots,async draft=>{
      await DockStore.save(draft);
      slots=structuredClone(draft);
      window.dispatchEvent(new Event("deck-changed"));
      for(const name of new Set([...PROFILE_NAMES,...folders()]))if(!profiles[name])profiles[name]=ButtonStore.read(name)?.ids||buildDefault(name);
      if(!folders().includes(activeProfile))switchProfile(folders()[0]||PROFILE_NAMES[0]);
      createNavButtons();
    },index);
  };
  for(const id of ['cpu','ram']) $(id+'Gauge').onclick=()=>invoke(id);

  // ── initialization ────────────────────────────────────────────────────

  document.addEventListener('DOMContentLoaded', function init() {
    loadAll();

    // Load active profile into the global layout array (in-place mutation)
    const initial = profiles[activeProfile];
    for (let i = 0; i < Widgets.count; i++) layout[i] = initial[i];

    createNavButtons();
    renderGrid();
  });
})();

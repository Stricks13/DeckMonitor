window.DockStore=(()=>{
const BUILTIN_IDS = ['p0','p1','p2','p3'];

function validDock(slots) {
  if (!Array.isArray(slots) || slots.length !== 8) return false;
  const seenIds = new Set();


  for (const s of slots) {
    if (!s || typeof s !== 'object') return false;

    if(s.kind==='empty'&&Object.keys(s).length===1)continue;
    if(Object.keys(s).length!==(Object.hasOwn(s,'style')?4:3))return false;
    if(s.style && typeof s.style!=='object')return false;
    // Validate label: trimmed, 1–16 chars
    if (typeof s.label !== 'string') return false;
    const lbl = s.label.trim();
    if (lbl.length < 1 || lbl.length > 16) return false;


    if(s.kind==='target'){if(!validDockTarget(s))return false;continue}
    if (typeof s.id !== 'string' || s.kind==='folder'&&seenIds.has(s.id)) return false;
    seenIds.add(s.id);

    if (s.kind === 'folder') {
      const isBuiltin = BUILTIN_IDS.includes(s.id);
      const isUuidFolder = /^f-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s.id);
      if (!isBuiltin && !isUuidFolder) return false;

    } else if (s.kind === 'action') {
      // action id must exist in global LABELS
      if (typeof LABELS === 'undefined' || !Object.hasOwn(LABELS,s.id)) return false;
    } else {
      return false; // unknown kind
    }
  }

  return true;
}

 const key='touchdeck-dock-v1';
 const defaults=()=>[
  ...[tdText('기본'),tdText('미디어'),tdText('작업'),tdText('시스템')].map((label,i)=>({kind:'folder',label,id:'p'+i})),
  ...['steam','discord','youtube','files'].map(id=>({kind:'action',id,label:LABELS[id]}))
 ];
 // Older versions persisted localized names. Translate recognized labels only for display.
 function display(slot){
   if(!slot || !['folder','action'].includes(slot.kind))return slot?.label;
   const raw=slot.label;
   const names=slot.kind==='folder'?['기본','미디어','게임','작업','시스템']:
     ['스팀','디스코드','유튜브','파일','상세 모니터링','앱별 볼륨','출력 장치','이전 곡','다음 곡','재생 / 정지','음소거','캡처','볼륨-','볼륨+','야간 모드','계산기','소리 설정'];
   const key=names.find(k=>k===raw||tdWords[k]===raw);
   return key?tdText(key):raw;
 }
 function load(){
   try{const data=JSON.parse(localStorage.getItem(key));if(data?.v===1&&validDock(data.slots))return data.slots}catch{}
   return defaults();
 }
 async function save(slots){
   if(!validDock(slots))throw Error(tdText('각 항목에 1~16자 이름을 입력해 주세요.'));
   await native('save_targets',{keys:slots.filter(s=>s.kind==='target').map(s=>s.target.key)});
   try{localStorage.setItem(key,JSON.stringify({v:1,slots}))}catch{throw Error(tdText('독을 저장하지 못했습니다. 저장 공간을 확인하세요.'))}
 }
 return {display,load,save,defaults,validDock,makeFolder:label=>({kind:'folder',id:'f-'+crypto.randomUUID(),label})};
})();

const $ = id => document.getElementById(id);
const DEFAULTS = ['steam','discord','youtube','chatgpt','codex','strata','mute','capture','files','down','up','dim'];
const LABELS = {steam:tdText('스팀'),discord:tdText('디스코드'),youtube:tdText('유튜브'),chatgpt:tdText('챗GPT'),codex:tdText('코덱스'),strata:tdText('스트라타'),mute:tdText('음소거'),capture:tdText('캡처'),files:tdText('파일'),down:tdText('볼륨-'),up:tdText('볼륨+'),dim:tdText('야간 모드'),calc:tdText('계산기'),sound:tdText('소리 설정'),prev:tdText('이전 곡'),next:tdText('다음 곡'),play:tdText('재생 / 정지'),cpu:'CPU',ram:'RAM'};
DeckModules.register('monitor',tdText('상세 모니터링'),()=>MonitorPanel.open());
DeckModules.register('mixer',tdText('앱별 볼륨'),()=>Mixer.open('mixer'));
DeckModules.register('outputs',tdText('출력 장치'),()=>Mixer.open('outputs'));
icons.mixer=icons.sound;
icons.outputs='<path d="M3 14v-2a9 9 0 0 1 18 0v2M3 13h5v8H5q-2 0-2-2ZM21 13h-5v8h3q2 0 2-2Z"/>';
icons.monitor=icons.cpu;
Object.assign(LABELS,SENSORS,DeckModules.labels());
const KEY = 'touchdeck-layout';
let layout=[...DEFAULTS];
if(!Array.isArray(layout)||layout.length!==Widgets.count||layout.some(id=>!Object.hasOwn(LABELS,id)))layout=DEFAULTS.slice();
let editMode = false, debounceTimer = null;



function renderGrid() {
  const grid = $('grid');
  editor.beginPaint();grid.innerHTML = '';
  layout.forEach((id, i) => {
    const btn = document.createElement('button');
    btn.className = 'glass';
    btn.dataset.index = i;btn.dataset.id=id;
    const m=editor.meta(i), view=Widgets.resolve(id,m);
    btn.innerHTML=icon(m.icon||(m.target?'files':id))+'<span></span>';
    btn.lastChild.textContent=view.title+(m.relink?(tdEnglish?' · Relink':' · 재연결'):'');
    if(!m.icon&&m.target?.icon?.startsWith('data:image/png;base64,')){
      const img=new Image();img.src=m.target.icon;img.alt='';btn.firstChild.replaceWith(img);
    }
    if(view.sensor){
      btn.dataset.tap=view.tap;
      const meter=document.createElement('div');meter.dataset.meter=view.sensor;meter.className='sensor';
      meter.innerHTML='<strong class="value">—</strong><small></small>';
      btn.firstChild.replaceWith(meter);
    }
    editor.paint(btn,m);
    btn.title=view.sensor?view.label+tdText(' · 누르면 ')+view.tap:view.tap;
    if (editMode) btn.classList.add('editing');
    grid.appendChild(btn);
  });
}

function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 2500);
}

async function invoke(id) {
  try {if(DeckModules.has(id))return await DeckModules.run(id);await native('act',{id})}catch(e){toast(String(e))}
}

function tick() {
  const now = new Date();
  const half=$('time').parentNode.dataset.format==='half';
  $('time').textContent = half?String(now.getHours()%12||12)+':'+String(now.getMinutes()).padStart(2,'0'):now.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false });
  $('day').textContent=now.toLocaleDateString('en-US',{weekday:'long'}).toUpperCase();
  $('time').dataset.period=half?(now.getHours()<12?tdText('오전'):tdText('오후')):'';
  $('seconds').textContent=String(now.getSeconds()).padStart(2,'0');
  const fmt=$('date').dataset.format;
  const mmdd=[now.getMonth()+1,now.getDate()].map(n=>String(n).padStart(2,'0')).join('.');
  const weekday=now.toLocaleDateString(tdEnglish?'en-US':'ko-KR',{weekday:'long'});
  $('date').textContent=fmt==='numeric'?now.getFullYear()+'.'+mmdd:fmt==='short'?mmdd+' ('+weekday[0]+')':fmt==='day'?weekday:now.toLocaleDateString(tdEnglish?'en-US':'ko-KR',{month:'long',day:'numeric',weekday:'long'});
}

function toggleDim() { document.body.classList.toggle('dim'); }
function toggleMotion() {
  const still = document.body.classList.toggle('still');
  localStorage.setItem('touchdeck-still', still); updateMotion();
  $('motion').textContent = still ? tdText('모션 켜기') : tdText('모션 끄기');
}

document.addEventListener('DOMContentLoaded', () => {
  if (localStorage.getItem('touchdeck-still') === 'true') document.body.classList.add('still');
  renderGrid();
  tick();
  setInterval(tick, 1000);

  $('grid').addEventListener('click', e => {
    const btn = e.target.closest('.glass');
    if (!btn) return;
    const idx = +btn.dataset.index;
    if (editMode) {
      editor.select(idx);
      return;
    }
    if(editor.meta(idx).relink)return toast(tdEnglish?'Choose a program or action in Edit buttons':'버튼 편집에서 프로그램이나 동작을 다시 지정하세요');
    const {target,action:id}=Widgets.resolve(layout[idx],editor.meta(idx));
    if(target){native('launch_target',{key:target.key}).catch(e=>toast(String(e)));return}

    if(!id)return;
    if (id === 'dim') { toggleDim(); return; }
    invoke(id);
  });

  document.body.addEventListener('click', e => {
    if (document.body.classList.contains('dim') && !e.target.closest('#settings')) {
      e.stopImmediatePropagation();e.preventDefault();document.body.classList.remove('dim');
    }
  }, true);

  document.querySelectorAll('.transport button[data-action]').forEach(btn => {
    btn.addEventListener('click', () => invoke(btn.dataset.action));
  });

  $('options').onclick=()=>$('settings').showModal();
  $('close').onclick=()=>$('settings').close();
  $('edit').onclick=()=>{$('settings').close();editor.start()};
  $('quit').addEventListener('click', () => window.__TAURI__.core.invoke('quit'));
  $('screen').addEventListener('click', () => window.__TAURI__.core.invoke('screen'));
  $('motion').addEventListener('click', toggleMotion);
});
const native=window.__TAURI__.core.invoke;
function updateMotion(){
 const still=document.body.classList.contains('still');
 $('motion').textContent=still?tdText('모션 켜기'):tdText('모션 끄기');
 const m=$('scene').firstChild;
 if(!m)return;
 if(m.tagName==='VIDEO'){if(still)m.pause();else m.play().catch(()=>{});}
 else if(still && m.tagName==='IMG' && m.naturalWidth){
  const c=document.createElement('canvas');c.width=m.naturalWidth;c.height=m.naturalHeight;
  c.getContext('2d').drawImage(m,0,0);m.hidden=true;$('scene').append(c);
 }else if(!still){m.hidden=false;$('scene').querySelector('canvas')?.remove()}
}
async function loadWall(){
 const scene=$('scene');
 scene.replaceChildren();document.body.classList.remove('custom');
 const path=await native('background');
 document.body.classList.toggle("bundledWall",!path);

 const video=!path||/\.(mp4|webm)$/i.test(path);
 const m=document.createElement(video?'video':'img');
 m.onerror=()=>{if(!m.isConnected)return;scene.replaceChildren();document.body.classList.remove('custom');toast(tdText('배경 파일을 재생할 수 없습니다. MP4(H.264) 또는 GIF를 선택하세요.'))};
 if(video){m.muted=true;m.loop=true;m.playsInline=true;m.autoplay=!document.body.classList.contains('still');m.onloadeddata=updateMotion}
 else m.onload=updateMotion;
 scene.append(m);document.body.classList.add('custom');
 m.src=path?window.__TAURI__.core.convertFileSrc(path):'bay.mp4';
}
for(const id of ['reset','pick'])$(id).onclick=async()=>{
 try{
  await native(id+'_background');
  // Restoring/picking a wallpaper must also leave solid-colour mode;
  // otherwise the new scene stays hidden and its video stays paused.
  try{localStorage.setItem('touchdeck-bg-kind','file')}catch{}
  document.body.classList.remove('solid-bg');
  dispatchEvent(new CustomEvent('deckmonitor-background-file'));
  $('settings').close();await loadWall();
  document.querySelector('#scene video')?.play().catch(()=>{});
 }
 catch(e){if(String(e)!=='No file selected'){$('settings').close();toast(String(e))}}
}
$('light').value=localStorage.getItem('shade')||12;
$('light').oninput=()=>{$('shade').style.backgroundColor='rgba(0,0,0,'+$('light').value/100+')';if(localStorage.getItem('shade')!==null||$('light').value!=='12')localStorage.setItem('shade',$('light').value)};
$('light').oninput();
$('options').innerHTML=icon('options');
document.querySelectorAll('[data-action]').forEach(b=>b.innerHTML=icon(b.dataset.action));
for(let i=0;i<65;i++){const star=document.createElement('b');const size=Math.random()*2.4+1;star.style.cssText='top:'+Math.random()*100+'%;left:'+Math.random()*100+'%;width:'+size+'px;height:'+size+'px;animation-delay:-'+Math.random()*8+'s';$('stars').append(star)}
document.addEventListener('DOMContentLoaded',async()=>{
 updateMotion();music();setInterval(music,5000);
 await loadWall().catch(()=>toast(tdText('기본 배경으로 시작합니다.')));
 const probe=$('scene').firstChild;
 if(probe)await new Promise(resolve=>setTimeout(resolve,1800));
 const ready=!probe||probe.isConnected&&(probe.tagName==='VIDEO'?probe.readyState>=2&&probe.muted&&probe.loop:probe.naturalWidth>0);
 await native('verified',{media:probe?.tagName||'default',ok:ready&&document.querySelectorAll('#grid button').length===Widgets.count&&$('time').textContent.includes(':')});
});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!editMode&&!document.querySelector('dialog[open]'))$('options').click()});
document.addEventListener('contextmenu',e=>e.preventDefault());

"use strict";
const $ = s => document.querySelector(s);
const inTauri = !!(window.__TAURI__ && window.__TAURI__.core);
const invoke = inTauri ? window.__TAURI__.core.invoke : null;

const localText=(ko,en)=>useEnglish?en:ko;
const store = {
  get(k, d) { try { const v = localStorage.getItem("dm." + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem("dm." + k, JSON.stringify(v));return true; } catch {return false} }
};
const settings = Object.assign({ haptics: true, keepAwake: true, autoReconnect: true, wifiOnly: true, followTheme: true, cols: 0, bgAskedFor: null }, store.get("settings", {}));
let commonFollow=settings.followTheme;
let pcs = store.get("pcs", []); // {id,name,host,port,mac,token}
let lastId=store.get("last",undefined);
try{
  const saved=JSON.parse(native?.loadPairings?.()||"null");
  if(Array.isArray(saved?.pcs)){pcs=saved.pcs;lastId=saved.last;}
}catch{}
if(lastId===undefined&&pcs.length===1&&pcs[0].pin)lastId=pcs[0].id;
function persistPcs(id=lastId){
  try {
    if(native?.savePairings?.(JSON.stringify({pcs,last:id}))===false)throw Error();
    if(native?.savePairings){
      // Android is authoritative. Avoid stale copies when WebView storage runs out.
      if(!store.set("pcs",pcs)||!store.set("last",id)){
        try{localStorage.removeItem("dm.pcs");localStorage.removeItem("dm.last")}catch{}
      }
    }else{
      const old=localStorage.getItem("dm.pcs");
      if(!store.set("pcs",pcs))throw Error();
      if(!store.set("last",id)){
        if(old===null)localStorage.removeItem("dm.pcs");else localStorage.setItem("dm.pcs",old);
        throw Error();
      }
    }
    lastId=id;
    return true;
  } catch {
    toast(tr("연결 기록을 저장할 공간을 확인하세요"));
    return false;
  }
}
let currentPc = null, ws = null, demo = false, reconnectTimer = null, reconnectDelay = 1000;
let deck = null, activeFolder = 0, sensors = {}, audio = { master: .42, muted: false, apps: [], outputs: [] }, media = { playing: false, title: tr("재생 대기 중"), artist: "" };
let bgMeta = null, history = { cpu: [], gpu: [], ram: [] };

const DEMO_DECK = { revision: 1, folders: [
  { id: "basic", name: tr("기본"), buttons: [
    ["btn_youtube",tr("유튜브"),"▶️"],["btn_discord",tr("디스코드"),"💬"],["btn_steam",tr("스팀"),"🎮"],
    ["btn_voldown",tr("볼륨-"),"🔉"],["btn_volup",tr("볼륨+"),"🔊"],["btn_files",tr("파일"),"📁"],
    ["btn_prev",tr("이전 곡"),"⏮"],["btn_play",tr("재생 / 정지"),"⏯"],["btn_next",tr("다음 곡"),"⏭"],
    ["btn_mute",tr("음소거"),"🔇"],["btn_sound",tr("소리 설정"),"🎚"],["btn_night",tr("야간 모드"),"🌙"]].map(([id,label,icon])=>({id,label,icon,kind:"launch"})) },
  { id: "media", name: tr("미디어"), buttons: [
    ["m1",tr("유튜브"),"▶️"],["m2",tr("넷플릭스"),"🎬"],["m3",tr("스포티파이"),"🎵"],["m4",tr("팟캐스트"),"🎙"],["m5",tr("라디오"),"📻"],["m6",tr("사진"),"🖼"]].map(([id,label,icon])=>({id,label,icon,kind:"launch"})) },
  { id: "system", name: tr("시스템"), buttons: [
    {id:"s_cpu",label:tr("CPU 사용률"),icon:"🧠",kind:"sensor",sensor:"cpu.usage"},
    {id:"s_gpu",label:tr("GPU 사용률"),icon:"🎛",kind:"sensor",sensor:"gpu.usage"},
    {id:"s_ram",label:tr("RAM 사용률"),icon:"💾",kind:"sensor",sensor:"ram.usage"},
    {id:"s_gt",label:tr("GPU 온도"),icon:"🌡",kind:"sensor",sensor:"gpu.temp"},
    ["s_task",tr("작업 관리자"),"📊"],["s_lock",tr("화면 잠금"),"🔒"]].map(b=>Array.isArray(b)?{id:b[0],label:b[1],icon:b[2],kind:"launch"}:b) },
]};

function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("on"); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("on"), 2400); }
function vibrate(ms = 18) {
  if (!settings.haptics) return;
  if(native)return native.vibrate(ms);
  if (inTauri && window.__TAURI__.haptics) { try { window.__TAURI__.haptics.vibrate(ms); return; } catch {} }
  if (navigator.vibrate) navigator.vibrate(ms);
}
function fmtBytes(n) { if (!n) return ""; const u = ["B","KB","MB","GB"]; let i = 0; while (n >= 1024 && i < 3) { n /= 1024; i++; } return n.toFixed(i ? 1 : 0) + u[i]; }

/* ---------- adaptive layout ---------- */
function applyAdaptive() {
  const w = innerWidth, h = innerHeight, land = w > h;
  document.body.classList.toggle("landscape", land);
  let cols = window.layout?.().cols || settings.cols || (w < 480 ? 3 : w < 700 ? 4 : w < 1024 ? 5 : 6);
  if (land && !settings.cols && !window.layout?.().cols) cols = Math.min(6, cols + 1);
  document.documentElement.style.setProperty("--cols", cols);
}
addEventListener("resize", applyAdaptive);

/* ---------- screens / nav ---------- */
function show(name) {
  document.querySelectorAll("#app .screen").forEach(s => s.classList.remove("on"));
  $("#scr-" + name).classList.add("on");
  if(name==="detail")drawGraph();
  $("#mainNav").style.display = name === "connect" ? "none" : "flex";
  document.querySelectorAll("#mainNav button").forEach(b => b.classList.toggle("on", b.dataset.nav === name));
}
document.querySelectorAll("#mainNav button").forEach(b => b.onclick = () => { vibrate(10); show(b.dataset.nav); });

/* ---------- deck rendering ---------- */
function sensorValue(key) {
  const m = { "cpu.usage": sensors.cpu?.usage, "gpu.usage": sensors.gpu?.usage, "ram.usage": sensors.ram?.usage, "gpu.temp": sensors.gpu?.tempC };
  const v = m[key]; if (v == null) return "--";
  return key.endsWith("temp") ? Math.round(v) + "°C" : Math.round(v) + "%";
}
function renderDeck() {
  if (!deck) return;
  mobileDeck.render();
  const tabs = $("#folderTabs"); tabs.innerHTML = "";
  deck.folders.forEach((f, i) => {
    const el = document.createElement("button"); el.className = "tab" + (i === activeFolder ? " on" : ""); el.textContent = f.name;
    el.onclick = () => { activeFolder = i; vibrate(10); renderDeck(); }; tabs.appendChild(el);
  });
  if(editing)tabs.querySelector(".on")?.scrollIntoView({inline:"nearest",block:"nearest"});
  const grid = $("#buttonGrid"); grid.innerHTML = "";
  ordered(deck.folders[activeFolder]?.buttons || []).forEach(b => {
    const el = document.createElement("button"); el.type="button";el.className = "tile"; el.dataset.id = b.id;
    const icon=document.createElement("span"),caption=document.createElement("span");
    if(b.kind==="sensor"){icon.className="val";icon.dataset.sensor=b.sensor;icon.textContent=sensorValue(b.sensor);}
    else{icon.className="ic";drawIcon(icon,b);}
    caption.textContent=b.localOnly?b.label+" · PC":b.label;
    el.setAttribute("aria-label",caption.textContent);
    if(b.localOnly&&!editing)el.setAttribute("aria-disabled","true");el.append(icon,caption);
    el.style.gridColumn="span "+Math.min(layout().wide.includes(b.id)?2:1,+document.documentElement.style.getPropertyValue("--cols"));
    el.onclick = () => editing ? editTile(b) : pressButton(b,el);
    grid.appendChild(el);
  });
}
function pressButton(b, el) {
  if(b.localOnly)return toast(localText("PC에서만 사용할 수 있어요","Available on PC only"));
  if(b.kind==="sensor"){show("detail");return}
  vibrate(22); el.classList.add("pressed"); setTimeout(() => el.classList.remove("pressed"), 180);
  if (demo && b.id === "btn_play") togglePlay();
  send("button.press", { buttonId: b.remoteId||b.id });
  if (demo) toast(b.label + tr(" 실행 (데모)"));
}
function renderSensors() {
  const p = v => v == null ? "--%" : Math.round(v) + "%";
  $("#sCpu").textContent = p(sensors.cpu?.usage); $("#sRam").textContent = p(sensors.ram?.usage);
  $("#sGpu").textContent = p(sensors.gpu?.usage);
  $("#sGpuT").textContent = sensors.gpu?.tempC != null ? Math.round(sensors.gpu.tempC) + "°C" : "";
  [["bCpu", sensors.cpu?.usage], ["bGpu", sensors.gpu?.usage], ["bRam", sensors.ram?.usage]].forEach(([id, v]) => {
    $("#" + id).style.width = (v || 0) + "%"; $("#" + id + "V").textContent = p(v);
  });
  $("#cCpu").textContent = p(sensors.cpu?.usage); $("#cRam").textContent = p(sensors.ram?.usage); $("#cGpu").textContent = p(sensors.gpu?.usage);
  document.querySelectorAll(".tile [data-sensor]").forEach(el => el.textContent = sensorValue(el.dataset.sensor));
  for (const k of ["cpu", "gpu", "ram"]) { history[k].push(sensors[k]?.usage ?? null); if (history[k].length > 60) history[k].shift();
    const values=history[k].slice(-30);
    let pen=false;
    const path=values.map((v,i)=>{
      if(v==null){pen=false;return ""}
      const cmd=pen?"L":"M";pen=true;
      return cmd+((30-values.length+i)*100/29)+","+(17-Math.max(0,Math.min(100,v))*.16);
    }).join(" ");
    document.getElementById("mini-"+k)?.setAttribute("d",path);
  }
  $("#gpuStatus").textContent=sensors.gpu?.usage==null?localText("GPU 측정값 없음","GPU unavailable"):sensors.gpu.tempC!=null?"GPU · "+Math.round(sensors.gpu.tempC)+"°C":"";
  drawGraph();
}
function drawGraph() {
  const c = $("#graph"); if (!c || !$("#scr-detail").classList.contains("on")) return;
  const x = c.getContext("2d"); x.clearRect(0, 0, c.width, c.height);
  const colors=getComputedStyle($("#app"));
  ["cpu","gpu","ram"].forEach(k => {
    const col=colors.getPropertyValue("--"+k).trim();
    x.beginPath(); x.strokeStyle = col; x.lineWidth = 3;
    history[k].forEach((v, i) => { if(v==null)return;const px = i / 59 * c.width, py = c.height - v / 100 * (c.height - 12) - 6; i && history[k][i-1]!=null ? x.lineTo(px, py) : x.moveTo(px, py); });
    x.stroke();
  });
}
function renderAudio() {
  const pct = Math.round((audio.master || 0) * 100);
  $("#masterVol").value = pct; $("#railVol").value = pct;
  $("#masterVolVal").textContent = pct + "%"; $("#railVolVal").textContent = pct + "%";
  const av=$("#appVols");
  // Retain DOM nodes across periodic updates, including keyboard/reader focus.
  const active=new Set((audio.apps||[]).map(a=>a.sessionId));
  for(const row of [...av.children])if(!active.has(row.dataset.key))row.remove();
  for(const a of audio.apps||[]){
    let row=[...av.children].find(el=>el.dataset.key===a.sessionId);
    if(!row){
      row=document.createElement("div");row.className="bar-row";row.dataset.key=a.sessionId;
      row.innerHTML='<span style="width:96px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"></span><input type="range" min="0" max="100"><b></b>';
      av.append(row);
    }
    const [label,r,val]=row.children;
    label.textContent=r.ariaLabel=a.name;
    if(!r.matches(":active"))r.value=Math.round(a.level*100);
    val.textContent=r.value+"%";
    r.oninput=()=>{
      const app=audio.apps.find(item=>item.sessionId===row.dataset.key);
      if(!app)return;
      app.level=r.value/100;val.textContent=r.value+"%";
      sendThrottled("audio.app.set",{sessionId:app.sessionId,level:app.level});
    };
  }
  const out=$("#outputs"),devices=audio.outputs||[];
  for(const btn of [...out.children])if(!devices.some(d=>d.deviceId===btn.dataset.key))btn.remove();
  for(const d of devices){
    let el=[...out.children].find(b=>b.dataset.key===d.deviceId);
    if(!el){
      el=document.createElement("button");el.dataset.key=d.deviceId;
      el.onclick=()=>{
        if(outputRequest)return;
        vibrate();
        if(demo){for(const item of audio.outputs)item.active=item.deviceId===el.dataset.key}
        else {
          const id=send("audio.output.set",{deviceId:el.dataset.key});
          if(id)outputRequest={id,key:el.dataset.key,until:Date.now()+5000};
        }
        renderAudio();
      };
      out.append(el);
    }
    el.setAttribute("aria-pressed",String(!!d.active));
    el.className="chip"+(d.active?" on":"");
    el.textContent=(outputRequest?.key===d.deviceId?"… ":d.active?"✓ ":"")+d.name;
  }
}
function renderMedia() {
  $("#mediaTitle").textContent = (media.title==="재생 대기 중"&&!media.playing?"":media.title) || tr("재생 대기 중");
  $("#mediaArtist").textContent = media.artist || "";
  $("#playBtn").innerHTML=glyph(media.playing?"pause":"play");
}
function togglePlay() { media.playing = !media.playing; renderMedia(); send("media.playPause", {}); }
$("#playBtn").onclick = () => { vibrate(); togglePlay(); };
document.querySelectorAll("[data-media]").forEach(b => b.onclick = () => { vibrate(); send(b.dataset.media, {}); if (demo) toast(tr("곡 이동 (데모)")); });

let volTimer=null,outputRequest=null;
const pendingVol=new Map(), awaitingVolume=new Map();
function clearVolume(){
  clearTimeout(volTimer);volTimer=null;pendingVol.clear();awaitingVolume.clear();outputRequest=null;
}
function sendThrottled(type,payload){
  const key=type+":"+(payload.sessionId??"");
  pendingVol.set(key,[type,payload]);
  if(volTimer)return;
  const session=ws;
  volTimer=setTimeout(()=>{
    volTimer=null;
    if(session===ws)for(const [key,args] of pendingVol){
      const id=send(...args);
      if(id)awaitingVolume.set(key,{id,args,until:Date.now()+3000});
    }
    pendingVol.clear();
  },40);
}
function updateAudio(snapshot,id){
  const master=awaitingVolume.get("audio.master.set:");
  // Old hosts reply with "srv" for direct master-only updates.
  if(master && (master.id===id || ((!id||id==="srv")&&snapshot.master!=null&&!snapshot.apps)))
    awaitingVolume.delete("audio.master.set:");
  if(outputRequest&&outputRequest.until<=Date.now())outputRequest=null;
  Object.assign(audio,snapshot);
  const apply=([type,p])=>{
    if(type==="audio.master.set")audio.master=p.level;
    else {const a=audio.apps?.find(x=>x.sessionId===p.sessionId);if(a)a.level=p.level}
  };
  for(const [k,v] of awaitingVolume){
    if(v.until<Date.now())awaitingVolume.delete(k);else apply(v.args);
  }
  pendingVol.forEach(apply);
  if(!document.querySelector("#appVols input:active,#masterVol:active,#railVol:active"))renderAudio();
}
function onMasterVol(v) {
  audio.master = v / 100; $("#masterVolVal").textContent = v + "%"; $("#railVolVal").textContent = v + "%";
  $("#masterVol").value = v; $("#railVol").value = v;
  sendThrottled("audio.master.set", { level: v / 100 });
}
$("#masterVol").oninput = e => onMasterVol(+e.target.value);
$("#railVol").oninput = e => onMasterVol(+e.target.value);

/* ---------- protocol / connection ---------- */
let msgSeq = 0;
function send(type, payload) {
  if(demo)return;
  if(!ws||ws.readyState!==1||(!ready&&type!=="auth")){toast(tr("PC 연결을 확인하세요"));return;}
  const id="m"+(++msgSeq);ws.send(JSON.stringify({v:1,id,type,ts:Date.now(),payload}));return id;
}
function migrateTileIds(target){
  let changed=false;
  for(const f of deck?.folders||[])for(const b of f.buttons){
    if(!b.remoteId)continue;
    if(target.tiles[b.remoteId]){
      target.tiles[b.id]??=target.tiles[b.remoteId];delete target.tiles[b.remoteId];changed=true;
    }
    for(const l of [target.portrait,target.landscape])for(const k of ["wide","order"]){
      if(l[k].includes(b.remoteId)){
        l[k]=[...new Set(l[k].map(id=>id===b.remoteId?b.id:id))];changed=true;
      }
    }
  }
  return changed;
}
function handleMessage(m) {
  const p = m.payload || {};
  if(m.type==="ack"||m.type==="error")for(const [k,v] of awaitingVolume)if(v.id===m.id)awaitingVolume.delete(k);
  if(outputRequest?.id && outputRequest.id===m.id && ["ack","error"].includes(m.type)){
    if(m.type==="ack")for(const d of audio.outputs)d.active=d.deviceId===outputRequest.key;
    outputRequest=null;renderAudio();
  }
  switch (m.type) {
    case "deck.snapshot": case "deck.changed": {
      const previous=deck?.folders[activeFolder]?.id;
      deck=p;
      for(const f of deck.folders)for(const b of f.buttons){
        if(!b.stableId||b.stableId===b.id)continue;
        b.remoteId=b.id;b.id=b.stableId;
      }
      if(migrateTileIds(prefs))save();
      deck=mobileDeck.receive(p);
      if(previous!=null)activeFolder=Math.max(0,deck.folders.findIndex(f=>f.id===previous));
      if(!deck.folders[activeFolder])activeFolder=0;
      renderDeck();break;
    }
    case "theme.snapshot": case "theme.changed": pcColors=p.colors; paint(); break;
    case "pong": if(p.stamp)$("#latency").textContent=Math.max(0,Date.now()-p.stamp)+" ms"; break;
    case "audio.snapshot": case "audio.changed": updateAudio(p,m.id); break;
    case "media.snapshot": case "media.changed": media = Object.assign(media, p); renderMedia(); break;
    case "power.timer.result": window.sleepTimerUi?.reply(m); break;
    case "sensors.snapshot": case "sensors.changed": window.sleepTimerUi?.sample(p); sensors = p; renderSensors(); telemetry(p); break;
    case "background.changed": wallMessage(p); break;
    case "error": toast(p.message || tr("PC에서 오류가 발생했어요")); break;
  }
}
let ready=false, timeout, lastHost, backgroundUrl, viewUpdates=false;
function reportView(){
  if(ready&&viewUpdates&&!demo)send("client.view",{view:document.hidden?"hidden":clockOn()?"clock":"active"});
}
function clearDeviceView(){
  mobileDeck.reset();
  editing=false;$("#edit").classList.remove("active");
  $("#bgFetchBtn").textContent=localText("받기","Get");
  if(sheet.open)sheet.close();
  $("#rates").textContent=$("#foreground").textContent=$("#latency").textContent="";
  activeFolder=0;deck=null;bgMeta=null;lastApp="";
  sensors={};audio={master:0,apps:[],outputs:[]};media={};history={cpu:[],ram:[],gpu:[]};
  pcColors=null;paint();
}
function lan(host) {
  if(typeof host!=="string"||!/^\d{1,3}(\.\d{1,3}){3}$/.test(host))return false;
  const parts=host.split(".").map(Number),[a,b]=parts;
  return parts.every(v=>v<256)&&(a===10||a===192&&b===168||a===172&&b>=16&&b<=31||a===169&&b===254);
}
let probeTimer,scanAt=0;
function scanAgain(force=false){
  if(native&&!invoke&&(force||Date.now()-scanAt>4500)){
    scanAt=Date.now();native.discover();
  }
}
function retrySaved(pc){
  recovery.begin(pc);
}
function resumeConnection(){
  if(recovery.pending()||!settings.autoReconnect||demo||!currentPc?.token||!currentPc.pin)return;
  diagnostics.resume();
  if(!ws){scanAgain();retrySaved(currentPc);return}
  if(!ready||probeTimer)return;
  const session=ws;
  send("ping",{stamp:Date.now()});
  probeTimer=setTimeout(()=>{
    probeTimer=null;
    if(session===ws&&settings.autoReconnect&&!document.hidden){
      diagnostics.probeTimeout();
      scanAgain();retrySaved(currentPc);
    }
  },4500);
}
function cancelProbe(){clearTimeout(probeTimer);probeTimer=null}
function stop(){
  window.sleepTimerUi?.reset();
  recovery.cancel();
  cancelProbe();
  clearTimeout(wallTimer);wallTimer=null;lastApp="";$("#power").disabled=true;
  ready=false;clearTimeout(timeout);clearTimeout(reconnectTimer);clearVolume();
  clearInterval(demoTimer);
  const old=ws;ws=null;old?.close();
  $("#modal").classList.remove("on");
}
let routePc=null;
function offerRoute(pc){
  routePc=pc;
  $("#routeChoice").hidden=!(pc?.token&&pc.pin&&native?.openWifi);
  if($("#routeChoice").hidden)return;
  $("#routeBtn").textContent=pc.direct?tr("기본 네트워크로 다시 연결"):tr("Wi-Fi로 직접 재연결");
  $("#routeHelp").textContent=pc.direct?tr("기기 기본 경로로 돌아갑니다."):tr("이 PC만 VPN 밖의 Wi-Fi로 연결합니다. 인증서 검증을 유지하고 성공한 경로를 저장합니다.");
}
$("#routeBtn").onclick=()=>{
  if(!routePc)return;
  reconnectDelay=1000;
  connect({...routePc,direct:!routePc.direct});
};
function statusLine(msg){
  $("#retryBar").hidden=ready||!currentPc?.token;
  for(const btn of [$("#retryNow"),$("#retryNow2")])if(btn)btn.disabled=!!ws;
  $("#retryBar2").hidden=$("#retryBar").hidden;
  if(!ready&&currentPc?.lastSuccess)msg+=" · "+localText("마지막 연결 ","Last connected ")+new Date(currentPc.lastSuccess).toLocaleString();
  $("#connStat").textContent=msg;$("#linkStatus").textContent=msg;$("#discoverStat").textContent="";$("#diag").textContent="DeckMonitor 0.6.0 · "+msg;
}
function connect(pc, remaining=[], round=null, source="manual"){
  if(!pc.token&&!pc.pairingCode){toast(tr("첫 연결은 PC에서 QR을 표시한 뒤 스캔하세요"));return;}
  if(!lan(pc.host)||!Number.isInteger(pc.port)||pc.port<1024||pc.port>65535){toast(tr("같은 네트워크의 PC 주소를 확인하세요"));return;}
  if(!pc.pin&&!$("#legacy").checked){show("connect");toast(tr("이 PC는 평문 연결입니다. 호환 옵션을 확인하세요."));return;}
  if(pc.pin&&!native){toast(tr("인증서 확인은 Android 앱에서 지원해요"));return;}
  stop();
  const restoring=lastHost===pc.id&&deck&&!demo&&!$("#scr-connect").classList.contains("on");
  if(lastHost!==pc.id||demo){
    clearDeviceView();show("connect");
  }
  if(routePc&&(!pc.token||routePc.id!==pc.id))offerRoute(null);
  lastHost=pc.id;currentPc=pc;demo=false;$("#retrySave").hidden=true;statusLine(pc.host+":"+pc.port+tr(" 연결 중…"));
  const logAttempt=diagnostics.start(pc,pc.pairingCode?"QR":source);
  let expired=false;
  let s;
  try{s=ws=native?new NativeSocket(pc):new WebSocket(`ws://${pc.host}:${pc.port}/ws/v1`);}
  catch {logAttempt("open","START-FAILED");statusLine(tr("연결을 시작하지 못했어요"));return;}
  timeout=setTimeout(()=>{if(ws===s){expired=true;s.close();s.onclose({reason:tr("연결 시간 초과")});}},12000);
  let opened=false;
  s.onopen=()=>{
    if(ws!==s)return;
    opened=true;
    send("auth",{token:pc.token||"",pairingCode:pc.pairingCode||"",deviceName:settings.deviceName||"DeckMonitor Android",appVersion:"0.6.0"});
  };
  s.onmessage=e=>{
    if(ws!==s)return;
    try{
      const m=JSON.parse(e.data);
      cancelProbe();
      if(!ready){
        if(m.type==="error"){
          logAttempt("auth","REJECTED");
          stop();offerRoute(null);currentPc=null;show("connect");manualOptions();statusLine(m.payload.message||tr("새 QR을 스캔하세요"));return;
        }
        if(m.type==="paired"&&/^[0-9a-f]{64}$/.test(m.payload.token)){
          const prior=pcs.find(old=>old.id===pc.id&&old.pin&&old.pin===pc.pin);
          if(prior&&!pc.mac)pc.mac=prior.mac||"";
          recovery.verified(pc);
          pc.token=m.payload.token;delete pc.pairingCode;
          pcs=[pc,...pcs.filter(x=>x.id!==pc.id)];persistPcs(pc.id);return;
        }
        if(m.type!=="hello"||!pc.token)return;
        if(pc.pin&&m.payload.pcId&&m.payload.pcId!==pc.id){
          logAttempt("auth","PC-ID-MISMATCH");
          stop();currentPc=null;show("connect");statusLine(tr("저장된 PC와 다른 기기입니다. PC의 QR을 확인하세요."));return;
        }
        offerRoute(null);$("#networkAdvice").hidden=true;if(pc.pin)foundPCs.delete(pc.id);
        clearTimeout(timeout);ready=true;reconnectDelay=1000;
        window.sleepTimerUi?.connect(m.payload.sleepTimer===true);
        viewUpdates=!!m.payload.viewUpdates;reportView();
        if(!deck)loadProfile();
        if(native)native.authorize(s.id,pc.token);
        if(pc.lastSuccess&&standRun)standRun.reconnects++;
        recovery.verified(pc);
        pc.lastSuccess=Date.now();
        pcs=[pc,...pcs.filter(x=>x.id!==pc.id)];
        pc.appVersion=diagnostics.connected(m.payload.appVersion);
        const stored=persistPcs(pc.id);
        logAttempt("auth",stored?"OK":"SAVE-FAILED",!stored);
        $("#retrySave").hidden=stored;
        statusLine(!stored?localText("이번 실행만 연결됨 · 설정에서 다시 저장하세요","Connected for this session only · Retry saving in Settings"):(pc.pin?"TLS · ":tr("평문 · "))+(m.payload.name||"PC")+tr(" 연결됨"));
        return;
      }
      handleMessage(m);
      if(m.type==="deck.snapshot")enterDeck(restoring);
    }catch{toast(tr("PC 응답을 읽지 못했어요"));}
  };
  s.onclose=e=>{
    if(ws!==s)return;
    window.sleepTimerUi?.reset();
    logAttempt(ready?"connected":opened?"auth":"open",expired?"TIMEOUT":diagnostics.code(e.reason));
    cancelProbe();clearTimeout(timeout);ready=false;clearVolume();ws=null;$("#power").disabled=true;clearTimeout(wallTimer);wallTimer=null;
    renderPcSwitch();
    const fault=diagnostics.code(e.reason);
    const advice=$("#networkAdvice");
    advice.hidden=!(fault.startsWith("NET-0")||expired);
    if(!advice.hidden){
      advice.textContent=localText("PC 설정 → 모바일 연결 · QR → 연결 진단에서 서버와 방화벽을 확인하세요.",
        "On the PC, check the server and firewall in Settings → Mobile & QR → Connection diagnostics.");
      const ip=native?.wifiAddress?.();
      if(lan(ip))advice.textContent+=localText(" 이 기기 Wi-Fi 주소 "," This device’s Wi-Fi address ")+ip;
    }
    if(!opened && recovery.handleFailure(round,pc,fault))return;
    // Never send a code twice or try another address after authentication.
    if(!opened&&pc.pin&&remaining.length){
      connect({...pc,host:remaining[0]},remaining.slice(1));return;
    }
    offerRoute(pc);
    const why=(tr(e.reason)||tr("연결 끊김"))+(pc.direct?tr(" · Wi-Fi 직접"):"")+" · "+pc.host+":"+pc.port;
    if(!opened&&(!deck||!settings.autoReconnect)&&!$("#manual").open){
      show("connect");
      manualOptions(pc.id);
      if(!round){$("#ipInput").value=pc.host;$("#portInput").value=pc.port;}
      // Keep automatic retry separate from a user editing the address.
      $("#linkStatus").scrollIntoView({block:"center"});
    }
    if(recovery.pending()){
      show("connect");
      statusLine(why+localText(" · 다른 주소 확인 중"," · Looking for another address"));
      return;
    }
    if(settings.autoReconnect&&pc.token&&!demo&&!(e.reason||"").includes("인증서")&&!(/TLS-0[123]/.test(why))){
      if(pc.pin)scanAgain();
      const delay=reconnectDelay;
      diagnostics.retry(delay);
      statusLine(why+" · "+delay/1000+tr("초 후 재시도"));
      reconnectTimer=setTimeout(()=>{
        if(settings.autoReconnect&&currentPc===pc&&!ws)retrySaved(pc);
      },delay);reconnectDelay=Math.min(8000,delay*2);
    }else{currentPc=null;show("connect");statusLine(why);}
  };
  s.onerror=()=>{};
}
function enterDeck(restoring=false) {
  if (!deck) return;
  renderDeck(); renderAudio(); renderMedia(); renderSensors(); renderPcSwitch();
  $("#manual").open=false;
  if(!restoring)show("deck");
  keepAwake();
}
document.addEventListener("visibilitychange", () => {
  reportView();
  if(!document.hidden)resumeConnection();else cancelProbe();
  if (!document.hidden) keepAwake();
});

/* ---------- discovery / pairing ---------- */
async function discover(search=true) {
  if(search&&!$("#manual").open)manualOptions();
  const list = $("#pcList"); list.innerHTML = "";
  let found = [...foundPCs.values()];
  if(search)scanAgain();
  if (invoke) {
    try { found = await invoke("discover_pcs"); } catch (e) { $("#diag").textContent = "mDNS: " + e; }
  }
  const known = pcs.filter(p=>lan(p.host)).map(p => {
    const hint=recovery.hints(p)[0];
    return {...p,known:true,detected:hint&&(hint.host!==p.host||hint.port!==p.port)?hint:null};
  });
  const all = [...known, ...found.filter(f => lan(f.host)&&!pcs.some(p => f.id ? p.id===f.id : p.host===f.host&&p.port===f.port))];
  if (!all.length && !$("#linkStatus").textContent) {
    $("#discoverStat").textContent = (native||inTauri) ? tr("찾은 PC가 없어요. 첫 연결은 PC에서 QR을 표시해 주세요.") : tr("브라우저 미리보기에서는 PC 검색이 안 돼요. 데모 모드를 눌러보세요.");
    return;
  }
  $("#discoverStat").textContent = "";
  all.forEach(pc => {
    const el = document.createElement("div"); el.className = "pcitem glass";
    el.innerHTML = `<span class="dot"></span><div style="flex:1"><b></b><div class="connstat">${pc.host}:${pc.port || 47821}${pc.known ? tr(" · 연결한 적 있음") : ""}</div></div><span>›</span>`;
    if(pc.detected)el.querySelector(".connstat").textContent+=localText(" · 검색됨 "," · Found ")+pc.detected.host+":"+pc.detected.port;
    el.querySelector("b").textContent=pc.name;
    const focus=el.querySelector("b").parentElement;
    if(pc.host){
      focus.tabIndex=0;focus.setAttribute("role","button");
      focus.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();el.click()}};
    }
    el.onclick = () => {
      vibrate();
      const previous=pcs.find(p=>p.pin&&p.id===pc.id);
      if(previous){scanAgain();retrySaved(previous)}else connect(pc);
    };
    if(known.includes(pc)){
      addForgetButton(el,pc);
      const tools=document.createElement("div");tools.className="pcActions";
      tools.onclick=e=>e.stopPropagation();
      for(const [title,fn] of [[localText("켜기","Wake"),()=>wakePc(pc)],
        [localText("주소 수정","Address"),()=>{
          if(!ready&&currentPc){stop();currentPc=null;statusLine(localText("주소 수정 중","Editing address"))}
          manualOptions(pc.id);$("#manual").open=true;$("#ipInput").focus()
        }]]){
        const btn=document.createElement("button");btn.textContent=title;btn.type="button";
        btn.ariaLabel=pc.name+" · "+title;btn.onclick=e=>{e.stopPropagation();fn()};tools.append(btn);
      }
      if(!pc.pin)tools.lastChild.remove();
      el.classList.add("withActions");el.append(tools);
    }
    list.appendChild(el);
  });
}
let overrideAddress=null;
async function scanQr(address=null) {
  overrideAddress=address;
  vibrate();
  if(native)return native.scan();
  if (inTauri && window.__TAURI__.barcodeScanner) {
    try {
      const bs = window.__TAURI__.barcodeScanner;
      let perm = await bs.checkPermissions();
      if (perm !== "granted") perm = await bs.requestPermissions();
      if (perm !== "granted") { toast(tr("카메라 권한이 필요해요")); return; }
      const res = await bs.scan({ windowed: false, formats: [bs.Format.QRCode] });
      pairFromQr(res.content); return;
    } catch (e) { toast(tr("QR 스캔 실패: ") + e); return; }
  }
  const text = prompt(tr("QR 내용을 붙여넣어 주세요 (브라우저 미리보기용)"));
  if (text) pairFromQr(text);
}
function pairFromQr(text) {
  try {
    const q = JSON.parse(text);
    if (q.type !== "deckmonitor-pairing"||q.version!==1||!q.pcId||!/^[a-f0-9]{64}$/.test(q.pairingCode)|| (q.tlsSha256!=null&&!/^[a-f0-9]{64}$/.test(q.tlsSha256))) throw 0;
    const pc = { id: q.pcId, pin:q.tlsSha256||"", name: q.name || "PC", host: (q.hosts || []).find(lan), port: q.port || 47821, pairingCode: q.pairingCode, mac: q.mac || "" };
    const address=overrideAddress;overrideAddress=null;
    if(address){
      if(!pc.pin){toast(tr("직접 지정은 암호화 QR에서만 가능해요"));return;}
      Object.assign(pc,address);
    }
    const otherHosts=pc.pin&&!address?[...new Set(q.hosts.filter(h=>lan(h)&&h!==pc.host))].slice(0,4):[];
    connect(pc,otherHosts);
  } catch { toast(tr("DeckMonitor QR이 아니에요")); }
}
$("#qrBtn").onclick=()=>scanQr();
for(const id of ["manualPc","ipInput","portInput"]){
  $("#"+id).addEventListener("input",()=>{
    if(!ready&&currentPc){stop();currentPc=null;statusLine(tr("새 주소를 입력한 뒤 연결하세요."));}
  });
}
function manualOptions(preferred){
  const select=$("#manualPc");
  select.replaceChildren();
  for(const pc of pcs.filter(p=>p.pin&&p.token)){
    select.add(new Option(pc.name+" · "+pc.host+":"+pc.port,pc.id));
  }
  select.add(new Option(tr("새 PC · QR로 인증"),""));
  if(preferred!==undefined)select.value=pcs.some(p=>p.pin&&p.id===preferred)?preferred:"";
  select.onchange=()=>{
    const pc=pcs.find(x=>x.id===select.value&&x.pin);
    $("#ipInput").value=pc?.host||"";
    $("#portInput").value=pc?.port||47821;
    $("#ipBtn").textContent=pc?tr("이 주소로 다시 연결"):tr("주소 지정 후 QR 스캔");
    $("#manualHelp").textContent=pc?tr("인증에 성공하면 새 주소와 포트를 저장합니다."):tr("입력한 주소를 사용하고 PC의 QR로 인증합니다. 기본 포트는 47821입니다.");
  };
  select.onchange();
}
manualOptions();
$("#ipBtn").onclick=()=>{
  let host=$("#ipInput").value.trim();
  const pasted=host.match(/^([0-9.]+):(\d{1,5})$/);
  if(pasted){host=$("#ipInput").value=pasted[1];$("#portInput").value=pasted[2];}
  const raw=$("#portInput").value.trim(),port=Number(raw);
  if(!lan(host)){toast(tr("PC의 사설 IPv4 주소를 확인해 주세요"));return;}
  if(!/^\d{1,5}$/.test(raw)||port<1024||port>65535){toast(tr("포트 범위는 1024~65535입니다"));return;}
  const pc=pcs.find(x=>x.id===$("#manualPc").value&&x.pin&&x.token);
  if(pc)connect({...pc,host,port});
  else scanQr({host,port});
};
$("#demoBtn").onclick = () => {
  stop();clearDeviceView();statusLine(tr("데모"));demo = true; currentPc = { name: tr("데모 PC") }; loadProfile();deck=mobileDeck.receive(DEMO_DECK);
  audio.outputs=[{deviceId:"spk",name:tr("스피커"),active:true},{deviceId:"hp",name:tr("헤드폰")}];
  audio.apps = [{ sessionId: "sys", name: tr("시스템 소리"), level: 1 }, { sessionId: "yt", name: tr("유튜브"), level: .8 }, { sessionId: "dc", name: tr("디스코드"), level: .65 }];
  media = { playing: false, title: tr("재생 대기 중"), artist: "" };
  bgMeta = { revision: 1, kind: "image", fileName: "bay.jpg", sizeBytes: 4_820_000, sha256: "demo" };
  enterDeck(); startDemoSensors();

};
let demoTimer = null;
function startDemoSensors() {
  clearInterval(demoTimer);
  const tick = () => {
    if (!demo) return;
    sensors = { cpu: { usage: 24 + Math.random() * 30, tempC: 52 }, ram: { usage: 58 + Math.random() * 8 }, gpu: { usage: 40 + Math.random() * 45, tempC: 61 + Math.random() * 8 } };
    renderSensors();
  };
  tick(); demoTimer = setInterval(tick, 1000);
}

/* ---------- background sync ---------- */
function maybeAskBackground() {
  if (!bgMeta || bgMeta.kind==="solid" || settings.bgAskedFor === bgMeta.sha256) return;
  $("#modalTitle").textContent = tr("PC 배경을 가져올까요?");
  $("#modalBody").textContent = `${bgMeta.fileName || tr("배경")} · ${fmtBytes(bgMeta.sizeBytes)}${bgMeta.kind === "video" ? tr(" · 영상 배경") : ""}\n${tr("승낙하면 내려받아 바로 적용합니다. 설정에서 언제든 다시 받을 수 있어요.")}`;
  $("#modal").classList.add("on");
}
$("#modalNo").onclick = () => { settings.bgAskedFor = bgMeta?.sha256; saveSettings(); $("#modal").classList.remove("on"); };
$("#modalYes").onclick = async () => { $("#modal").classList.remove("on"); await fetchBackground(); };
async function fetchBackground() {
  const owner=ws;
  if (!bgMeta) { toast(tr("PC 배경 정보가 아직 없어요")); return; }
  if (settings.wifiOnly && !demo && (native?!native.wifi():navigator.connection?.type==="cellular")) { toast(tr("Wi-Fi에서만 받기로 설정돼 있어요")); return; }
  if (demo) { toast(tr("배경 적용 (데모)")); $("#bgInfo").textContent = `${bgMeta.fileName} · ${fmtBytes(bgMeta.sizeBytes)} ${tr("적용됨")}`; return; }
  try {
    $("#bgFetchBtn").textContent=localText("받기","Get");
    toast(tr("배경 받는 중… ") + fmtBytes(bgMeta.sizeBytes));
    const s=ws,meta=bgMeta;
    if(meta.sizeBytes>256*1024*1024)throw new Error(tr("모바일 배경은 최대 256MB예요"));
    if(!ready||!s)throw new Error(tr("PC 연결을 확인하세요"));
    let blob;
    if(native&&inTauri){
      if(s.wall)throw new Error(tr("이미 받는 중입니다"));
      blob=await new Promise((resolve,reject)=>{s.wall={parts:[],resolve,reject};native.fetchWall(s.id);});
    }else{
    const r = await fetch(native?"/wall/"+s.id:`http://${currentPc.host}:${currentPc.port}/api/v1/background/file`,
      native?{cache:"no-store"}:{headers:{Authorization:"Bearer "+currentPc.token}});
    if (!r.ok) throw new Error(r.status);
    blob=await r.blob();
    }
    if(ws!==s||meta.sha256!==bgMeta?.sha256)return;
    if(blob.size!==meta.sizeBytes)throw new Error(tr("파일 크기 불일치"));
    await setWall({blob:blob.slice(0,blob.size,meta.mimeType),video:meta.kind==="video",name:"PC · "+meta.fileName});
    if(ws!==s||meta.sha256!==bgMeta?.sha256)return;
    settings.bgAskedFor=meta.sha256;saveSettings();
    toast(tr("PC 배경을 적용했어요"));
  } catch (e) {
    if(ws!==owner)return;
    toast(tr("배경 다운로드 실패: ") + e.message);
    $("#bgFetchBtn").textContent=localText("다시 받기","Retry");
  }
}
$("#bgFetchBtn").onclick = () => requestWall();

/* ---------- settings / multi-PC / WoL / clock ---------- */
function saveSettings() { if(!store.set("settings", {...settings,followTheme:commonFollow}))toast(localText("저장 공간을 확인하세요","Check available storage")); }
document.querySelectorAll("[data-set]").forEach(el => {
  const k = el.dataset.set;
  el.setAttribute("role","switch");el.ariaLabel=el.parentElement.textContent.trim();
  const reflect=()=>el.setAttribute("aria-checked",String(!!settings[k]));
  new MutationObserver(reflect).observe(el,{attributes:true,attributeFilter:["class"]});reflect();
  el.classList.toggle("on", !!settings[k]);
  el.onclick = () => { settings[k] = !settings[k]; el.classList.toggle("on", settings[k]); if(k==="autoReconnect"&&!settings[k]){clearTimeout(reconnectTimer);cancelProbe();recovery.cancel()} if(k==="followTheme")saveFollow();else saveSettings(); vibrate(10); if (k === "keepAwake") keepAwake();paint(); };
});
$("#colsSel").value = String(settings.cols || 0);
$("#colsSel").onchange = e => { settings.cols = +e.target.value; saveSettings(); applyAdaptive(); };
function addForgetButton(row,pc){
  const remove=document.createElement("button");
  remove.type="button";remove.className="forgetPc";
  remove.textContent=tr("삭제");
  remove.setAttribute("aria-label",pc.name+" · "+tr("삭제"));
  remove.onclick=e=>{e.stopPropagation();confirmForget(pc)};
  if(row.lastElementChild.tagName==="SPAN")row.lastElementChild.remove();
  row.append(remove);
}
function confirmForget(pc){
  openSheet(tr("등록된 PC를 삭제할까요?"));
  $("#cancel").textContent=tr("취소");
  insert(sheet,'<p class="forgetTarget"></p>').textContent=pc.name+" · "+pc.host+":"+pc.port;
  insert(sheet,'<p class="sub"></p>').textContent=tr("이 휴대전화에서만 연결 기록을 지워요. 다시 연결하려면 PC의 새 QR 코드가 필요해요.");
  if(store.get("studio.pc."+encodeURIComponent(pc.id),null)||store.get(mobileDeck.storageKey(pc.id),null))
    insert(sheet,'<p class="sub"></p>').textContent=localText("이 PC 전용 화면 설정도 삭제됩니다.","The separate settings for this PC will also be removed.");
  button(sheet,"confirmForget",tr("삭제"),()=>{
    sheet.close();
    const old=pcs;
    pcs=pcs.filter(item=>item.id!==pc.id);
    if(!persistPcs(lastId===pc.id?null:lastId)){pcs=old;return}
    const key="dm.studio.pc."+encodeURIComponent(pc.id);
    try{localStorage.removeItem("dm."+mobileDeck.storageKey(pc.id));localStorage.removeItem(key);localStorage.removeItem(key+".active")}catch{}
    const active=currentPc?.id===pc.id;
    const routed=routePc?.id===pc.id;
    if(active||routed)offerRoute(null);
    if(active){
      stop();currentPc=null;demo=false;deck=null;lastHost=null;bgMeta=null;pcColors=null;
      reconnectDelay=1000;paint();show("connect");
    }
    if(active||routed){$("#manual").open=false;statusLine("")}
    foundPCs.delete(pc.id);
    manualOptions($("#manualPc").value===pc.id?"":$("#manualPc").value);
    renderPcSwitch();discover(false);
    toast(tr("등록된 PC를 삭제했어요"));
  });
}
function renderPcSwitch() {
  $("#unpairBtn").textContent=demo?tr("데모 종료"):localText("현재 PC 기록 삭제","Forget current PC");
  const wrap = $("#pcSwitch"); wrap.innerHTML = "";
  const all = pcs.length ? pcs : (currentPc ? [currentPc] : []);
  all.forEach(pc => {
    const el = document.createElement("div"); el.className = "pcitem glass"; el.style.marginTop = "0"; el.style.marginBottom = "10px";
    const active = ready && currentPc && pc.id === currentPc.id;
    el.innerHTML = `<span class="dot${active ? "" : " off"}"></span><div style="flex:1"><b></b><div class="connstat">${pc.host || tr("데모")}${active ? tr(" · 연결됨") : pc.host ? tr(" · 눌러서 다시 연결") : ""}</div></div>`;
    el.querySelector("b").textContent=pc.name;
    const focus=el.querySelector("b").parentElement;
    if(pc.host){
      focus.tabIndex=0;focus.setAttribute("role","button");
      focus.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();el.click()}};
    }
    el.onclick = () => { if(pc.host){scanAgain();retrySaved(pc);} };
    if(pc.lastSuccess){
      const stamp=document.createElement("small");
      stamp.textContent=localText("최근 ","Last ")+new Date(pc.lastSuccess).toLocaleString();
      focus.append(stamp);
    }
    if(pcs.includes(pc))addForgetButton(el,pc);
    wrap.appendChild(el);
    if(active&&pc.direct&&native?.openWifi){
      const normal=document.createElement("button");normal.className="ghost";
      normal.textContent=tr("Wi-Fi 직접 연결 해제 · 기본 경로로 재연결");
      normal.onclick=()=>connect({...pc,direct:false});wrap.appendChild(normal);
    }
  });
}
$("#addPcBtn").onclick = () => { offerRoute(null); $("#manual").open=false;$("#linkStatus").textContent="";stop();currentPc=null;demo=false;show("connect"); discover(); };
$("#unpairBtn").onclick = () => {
  if(!demo&&currentPc){confirmForget(currentPc);return}
  $("#addPcBtn").click();
};
function storeMac(raw,pc=currentPc){
  const clean=raw.trim().replace(/[:-]/g,"").toUpperCase();
  if(raw.trim()&&!/^[A-F0-9]{12}$/.test(clean))return toast(localText("MAC 주소를 확인하세요","Check the MAC address"));
  if(!pc?.id||demo){toast(tr("PC 연결을 확인하세요"));return false}
  const mac=clean.match(/../g)?.join(":")||"";
  const previous=pcs;
  pcs=pcs.map(p=>p.id===pc.id?{...p,mac}:p);
  if(!persistPcs()){pcs=previous;return false}
  pc.mac=mac;if(currentPc?.id===pc.id)currentPc.mac=mac;return true;
}
$("#editMac").onclick=()=>{
  if(!currentPc?.id||demo)return toast(tr("PC 연결을 확인하세요"));
  const value=prompt(localText("MAC 주소 · 비우면 삭제","MAC address · Clear to remove"),currentPc.mac||"");
  if(value!==null&&storeMac(value))toast(localText("저장했어요","Saved"));
};
$("#retrySave").onclick=()=>{if(currentPc?.token&&persistPcs(currentPc.id))$("#retrySave").hidden=true};
$("#retryNow").onclick=()=>{if(currentPc?.token)retrySaved(currentPc)};
$("#retryStop").onclick=()=>{offerRoute(null);stop();$("#manual").open=false;currentPc=null;show("connect");statusLine(localText("재시도 중지","Retry stopped"));manualOptions()};
$("#wolBtn").onclick=()=>wakePc(currentPc);
async function wakePc(pc){
  vibrate();
  const mac = pc?.mac || prompt(tr("PC의 MAC 주소를 입력해 주세요 (예: AA:BB:CC:DD:EE:FF)"));
  if (!mac) return;
  if(!pc?.mac&&(!storeMac(mac,pc)||!pc?.mac))return;
  if(native&&!invoke)return native.wake(pc.mac);
  if (invoke) { try { await invoke("wake_on_lan", { mac:pc.mac }); toast(tr("PC 켜기 신호를 보냈어요")); } catch (e) { toast(tr("WoL 실패: ") + e); } }
  else toast(tr("WoL은 앱에서만 동작해요 (데모)"));
};
let wakeLock = null;
async function keepAwake() {
  if(native)return native.awake(settings.keepAwake && (!prefs.chargingOnly||plugged));
  if(!settings.keepAwake){await wakeLock?.release();return;}
  if (!navigator.wakeLock||wakeLock&&!wakeLock.released) return;
  try { wakeLock = await navigator.wakeLock.request("screen"); } catch {}
}
let clockTimer = null;
function tickClock() {
  const d = new Date();
  $("#clockTime").textContent = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
  $("#clockDate").textContent = d.toLocaleDateString(document.documentElement.lang, { month: "long", day: "numeric", weekday: "long" });
}
applyAdaptive();
setTimeout(()=>{
  discover();
  const last=pcs.find(p=>p.id===lastId);
  if(!$("#manual").open&&!currentPc&&!demo&&settings.autoReconnect&&last?.pin&&last.token&&native)retrySaved(last);
},250);
$("#diag").textContent = native?"DeckMonitor 0.6.0":inTauri ? tr("Tauri 앱 환경") : tr("브라우저 미리보기 환경");

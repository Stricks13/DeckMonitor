"use strict";
const $ = s => document.querySelector(s);
const inTauri = !!(window.__TAURI__ && window.__TAURI__.core);
const invoke = inTauri ? window.__TAURI__.core.invoke : null;

const store = {
  get(k, d) { try { const v = localStorage.getItem("dm." + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem("dm." + k, JSON.stringify(v)); } catch {} }
};
const settings = Object.assign({ haptics: true, keepAwake: true, autoReconnect: true, wifiOnly: true, followTheme: true, cols: 0, bgAskedFor: null }, store.get("settings", {}));
let pcs = store.get("pcs", []); // {id,name,host,port,mac,token}
let lastId=store.get("last",undefined);
try{
  const saved=JSON.parse(native?.loadPairings?.()||"null");
  if(Array.isArray(saved?.pcs)){pcs=saved.pcs;lastId=saved.last;}
}catch{}
if(lastId===undefined&&pcs.length===1&&pcs[0].pin)lastId=pcs[0].id;
function persistPcs(id=lastId){
  lastId=id;
  store.set("pcs",pcs);store.set("last",lastId);
  if(native?.savePairings?.(JSON.stringify({pcs,last:lastId}))===false)
    toast("연결 기록을 저장할 공간을 확인하세요");
}
let currentPc = null, ws = null, demo = false, reconnectTimer = null, reconnectDelay = 1000;
let deck = null, activeFolder = 0, sensors = {}, audio = { master: .42, muted: false, apps: [], outputs: [] }, media = { playing: false, title: "재생 대기 중", artist: "" };
let bgMeta = null, history = { cpu: [], gpu: [], ram: [] };

const DEMO_DECK = { revision: 1, folders: [
  { id: "basic", name: "기본", buttons: [
    ["btn_youtube","유튜브","▶️"],["btn_discord","디스코드","💬"],["btn_steam","스팀","🎮"],
    ["btn_voldown","볼륨-","🔉"],["btn_volup","볼륨+","🔊"],["btn_files","파일","📁"],
    ["btn_prev","이전 곡","⏮"],["btn_play","재생 / 정지","⏯"],["btn_next","다음 곡","⏭"],
    ["btn_mute","음소거","🔇"],["btn_sound","소리 설정","🎚"],["btn_night","야간 모드","🌙"]].map(([id,label,icon])=>({id,label,icon,kind:"launch"})) },
  { id: "media", name: "미디어", buttons: [
    ["m1","유튜브","▶️"],["m2","넷플릭스","🎬"],["m3","스포티파이","🎵"],["m4","팟캐스트","🎙"],["m5","라디오","📻"],["m6","사진","🖼"]].map(([id,label,icon])=>({id,label,icon,kind:"launch"})) },
  { id: "system", name: "시스템", buttons: [
    {id:"s_cpu",label:"CPU 사용률",icon:"🧠",kind:"sensor",sensor:"cpu.usage"},
    {id:"s_gpu",label:"GPU 사용률",icon:"🎛",kind:"sensor",sensor:"gpu.usage"},
    {id:"s_ram",label:"RAM 사용률",icon:"💾",kind:"sensor",sensor:"ram.usage"},
    {id:"s_gt",label:"GPU 온도",icon:"🌡",kind:"sensor",sensor:"gpu.temp"},
    ["s_task","작업 관리자","📊"],["s_lock","화면 잠금","🔒"]].map(b=>Array.isArray(b)?{id:b[0],label:b[1],icon:b[2],kind:"launch"}:b) },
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
  const tabs = $("#folderTabs"); tabs.innerHTML = "";
  deck.folders.forEach((f, i) => {
    const el = document.createElement("button"); el.className = "tab" + (i === activeFolder ? " on" : ""); el.textContent = f.name;
    el.onclick = () => { activeFolder = i; vibrate(10); renderDeck(); }; tabs.appendChild(el);
  });
  const grid = $("#buttonGrid"); grid.innerHTML = "";
  ordered(deck.folders[activeFolder]?.buttons || []).forEach(b => {
    const el = document.createElement("div"); el.className = "tile"; el.dataset.id = b.id;
    const icon=document.createElement("span"),caption=document.createElement("span");
    if(b.kind==="sensor"){icon.className="val";icon.dataset.sensor=b.sensor;icon.textContent=sensorValue(b.sensor);}
    else{icon.className="ic";drawIcon(icon,b);}
    caption.textContent=b.label;el.append(icon,caption);
    el.style.gridColumn="span "+Math.min(layout().wide.includes(b.id)?2:1,+document.documentElement.style.getPropertyValue("--cols"));
    el.onclick = () => editing ? editTile(b) : pressButton(b,el);
    grid.appendChild(el);
  });
}
function pressButton(b, el) {
  vibrate(22); el.classList.add("pressed"); setTimeout(() => el.classList.remove("pressed"), 180);
  if (demo && b.id === "btn_play") togglePlay();
  send("button.press", { buttonId: b.id });
  if (demo) toast(b.label + " 실행 (데모)");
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
  for (const k of ["cpu", "gpu", "ram"]) { history[k].push(sensors[k]?.usage || 0); if (history[k].length > 60) history[k].shift(); }
  drawGraph();
}
function drawGraph() {
  const c = $("#graph"); if (!c || !$("#scr-detail").classList.contains("on")) return;
  const x = c.getContext("2d"); x.clearRect(0, 0, c.width, c.height);
  [["cpu", "#63e6d8"], ["gpu", "#ffa05c"], ["ram", "#7ab8ff"]].forEach(([k, col]) => {
    x.beginPath(); x.strokeStyle = col; x.lineWidth = 3;
    history[k].forEach((v, i) => { const px = i / 59 * c.width, py = c.height - v / 100 * (c.height - 12) - 6; i ? x.lineTo(px, py) : x.moveTo(px, py); });
    x.stroke();
  });
}
function renderAudio() {
  const pct = Math.round((audio.master || 0) * 100);
  $("#masterVol").value = pct; $("#railVol").value = pct;
  $("#masterVolVal").textContent = pct + "%"; $("#railVolVal").textContent = pct + "%";
  const av = $("#appVols"); av.innerHTML = "";
  (audio.apps||[]).forEach(a => {
    const row = document.createElement("div"); row.className = "bar-row";
    row.innerHTML = `<span style="width:96px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"></span>`;row.firstChild.textContent=a.name;
    const r = document.createElement("input"); r.type = "range"; r.min = 0; r.max = 100; r.value = Math.round(a.level * 100);
    const val = document.createElement("b"); val.textContent = r.value + "%";
    r.oninput = () => { val.textContent = r.value + "%"; sendThrottled("audio.app.set", { sessionId: a.sessionId, level: r.value / 100 }); };
    row.append(r, val); av.appendChild(row);
  });
  const out = $("#outputs"); out.innerHTML = "";
  (audio.outputs||[]).forEach(d => {
    const el = document.createElement("span"); el.className = "chip" + (d.active ? " on" : ""); el.textContent = (d.active ? "✓ " : "") + d.name;
    el.onclick = () => { vibrate(); audio.outputs.forEach(o => o.active = o === d); renderAudio(); send("audio.output.set", { deviceId: d.deviceId }); };
    out.appendChild(el);
  });
}
function renderMedia() {
  $("#mediaTitle").textContent = media.title || "재생 대기 중";
  $("#mediaArtist").textContent = media.artist || "";
  $("#playBtn").innerHTML=glyph(media.playing?"pause":"play");
}
function togglePlay() { media.playing = !media.playing; renderMedia(); send("media.playPause", {}); }
$("#playBtn").onclick = () => { vibrate(); togglePlay(); };
document.querySelectorAll("[data-media]").forEach(b => b.onclick = () => { vibrate(); send(b.dataset.media, {}); if (demo) toast("곡 이동 (데모)"); });

let volTimer = null, pendingVol = null;
function sendThrottled(type, payload) {
  pendingVol = [type, payload];
  if (volTimer) return;
  volTimer = setTimeout(() => { volTimer = null; if (pendingVol) send(...pendingVol); pendingVol = null; }, 40);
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
  if(!ws||ws.readyState!==1||(!ready&&type!=="auth")){toast("PC 연결을 확인하세요");return;}
  ws.send(JSON.stringify({ v: 1, id: "m" + (++msgSeq), type, ts: Date.now(), payload }));
}
function handleMessage(m) {
  const p = m.payload || {};
  switch (m.type) {
    case "deck.snapshot": case "deck.changed": deck = p; if(!p.folders[activeFolder])activeFolder=0; renderDeck(); break;
    case "theme.snapshot": case "theme.changed": pcColors=p.colors; paint(); break;
    case "pong": if(p.stamp)$("#latency").textContent=Math.max(0,Date.now()-p.stamp)+" ms"; break;
    case "audio.snapshot": case "audio.changed": audio = Object.assign(audio, p); if(!document.querySelector("#appVols input:active"))renderAudio(); break;
    case "media.snapshot": case "media.changed": media = Object.assign(media, p); renderMedia(); break;
    case "sensors.snapshot": case "sensors.changed": sensors = p; renderSensors(); telemetry(p); break;
    case "background.changed": wallMessage(p); break;
    case "error": toast(p.message || "PC에서 오류가 발생했어요"); break;
  }
}
let ready=false, timeout, lastHost, backgroundUrl;
function lan(host) {
  if(typeof host!=="string"||!/^\d{1,3}(\.\d{1,3}){3}$/.test(host))return false;
  const parts=host.split(".").map(Number),[a,b]=parts;
  return parts.every(v=>v<256)&&(a===10||a===192&&b===168||a===172&&b>=16&&b<=31||a===169&&b===254);
}
let probeTimer,scanAt=0;
function scanAgain(){
  if(native&&!invoke&&Date.now()-scanAt>4500){
    scanAt=Date.now();native.discover();
  }
}
function retrySaved(pc){
  const found=foundPCs.get(pc.id);
  const fresh=pc.pin&&found&&found.id===pc.id&&Date.now()-found.seen<20000;
  if(fresh&&(found.host!==pc.host||found.port!==pc.port)){
    // Discovery is only an address hint. Never take keys or credentials from it.
    connect({...pc,host:found.host,port:found.port},[],pc);
  }else connect(pc);
}
function resumeConnection(){
  if(!settings.autoReconnect||demo||!currentPc?.token||!currentPc.pin)return;
  if(!ws){scanAgain();retrySaved(currentPc);return}
  if(!ready||probeTimer)return;
  const session=ws;
  send("ping",{stamp:Date.now()});
  probeTimer=setTimeout(()=>{
    probeTimer=null;
    if(session===ws&&settings.autoReconnect&&!document.hidden){
      scanAgain();retrySaved(currentPc);
    }
  },4500);
}
function cancelProbe(){clearTimeout(probeTimer);probeTimer=null}
function stop(){
  cancelProbe();
  clearTimeout(wallTimer);wallTimer=null;lastApp="";$("#power").disabled=true;
  ready=false;clearTimeout(timeout);clearTimeout(reconnectTimer);clearTimeout(volTimer);volTimer=null;pendingVol=null;
  clearInterval(demoTimer);
  const old=ws;ws=null;old?.close();
  $("#modal").classList.remove("on");
}
let routePc=null;
function offerRoute(pc){
  routePc=pc;
  $("#routeChoice").hidden=!(pc?.token&&pc.pin&&native?.openWifi);
  if($("#routeChoice").hidden)return;
  $("#routeBtn").textContent=pc.direct?"기본 네트워크로 다시 연결":"Wi-Fi로 직접 재연결";
  $("#routeHelp").textContent=pc.direct?"기기 기본 경로로 돌아갑니다.":"이 PC만 VPN 밖의 Wi-Fi로 연결합니다. 인증서 검증을 유지하고 성공한 경로를 저장합니다.";
}
$("#routeBtn").onclick=()=>{
  if(!routePc)return;
  reconnectDelay=1000;
  connect({...routePc,direct:!routePc.direct});
};
function statusLine(msg){
  $("#connStat").textContent=msg;$("#linkStatus").textContent=msg;$("#discoverStat").textContent="";$("#diag").textContent="DeckMonitor 0.3.1 · "+msg;
}
function connect(pc, remaining=[], fallback=null){
  if(!pc.token&&!pc.pairingCode){toast("첫 연결은 PC에서 QR을 표시한 뒤 스캔하세요");return;}
  if(!lan(pc.host)||!Number.isInteger(pc.port)||pc.port<1024||pc.port>65535){toast("같은 네트워크의 PC 주소를 확인하세요");return;}
  if(!pc.pin&&!$("#legacy").checked){show("connect");toast("이 PC는 평문 연결입니다. 호환 옵션을 확인하세요.");return;}
  if(pc.pin&&!native){toast("인증서 확인은 Android 앱에서 지원해요");return;}
  stop();
  if(lastHost!==pc.id||demo){
    activeFolder=0;deck=null;bgMeta=null;
    sensors={};audio={master:0,apps:[],outputs:[]};media={};history={cpu:[],ram:[],gpu:[]};
    pcColors=null; paint(); show("connect");
  }
  if(routePc&&(!pc.token||routePc.id!==pc.id))offerRoute(null);
  lastHost=pc.id;currentPc=pc;demo=false;statusLine(pc.host+":"+pc.port+" 연결 중…");
  let s;
  try{s=ws=native?new NativeSocket(pc):new WebSocket(`ws://${pc.host}:${pc.port}/ws/v1`);}
  catch {statusLine("연결을 시작하지 못했어요");return;}
  timeout=setTimeout(()=>{if(ws===s){s.close();s.onclose({reason:"연결 시간 초과"});}},12000);
  let opened=false;
  s.onopen=()=>{
    if(ws!==s)return;
    opened=true;
    send("auth",{token:pc.token||"",pairingCode:pc.pairingCode||"",deviceName:"DeckMonitor Android",appVersion:"0.3.1"});
  };
  s.onmessage=e=>{
    if(ws!==s)return;
    try{
      const m=JSON.parse(e.data);
      cancelProbe();
      if(!ready){
        if(m.type==="error"){
          stop();offerRoute(null);currentPc=null;show("connect");manualOptions();statusLine(m.payload.message||"새 QR을 스캔하세요");return;
        }
        if(m.type==="paired"&&/^[0-9a-f]{64}$/.test(m.payload.token)){
          pc.token=m.payload.token;delete pc.pairingCode;
          pcs=[pc,...pcs.filter(x=>x.id!==pc.id)];persistPcs(pc.id);return;
        }
        if(m.type!=="hello"||!pc.token)return;
        if(pc.pin&&m.payload.pcId&&m.payload.pcId!==pc.id){
          stop();currentPc=null;show("connect");statusLine("저장된 PC와 다른 기기입니다. PC의 QR을 확인하세요.");return;
        }
        offerRoute(null);if(pc.pin)foundPCs.delete(pc.id);
        clearTimeout(timeout);ready=true;reconnectDelay=1000;
        if(native)native.authorize(s.id,pc.token);
        pcs=[pc,...pcs.filter(x=>x.id!==pc.id)];persistPcs(pc.id);
        statusLine((pc.pin?"TLS · ":"평문 · ")+(m.payload.name||"PC")+" 연결됨");
        return;
      }
      handleMessage(m);
      if(m.type==="deck.snapshot")enterDeck();
    }catch{toast("PC 응답을 읽지 못했어요");}
  };
  s.onclose=e=>{
    if(ws!==s)return;
    cancelProbe();clearTimeout(timeout);ready=false;ws=null;$("#power").disabled=true;clearTimeout(wallTimer);wallTimer=null;
    renderPcSwitch();
    if(!opened&&fallback){
      foundPCs.delete(pc.id);connect(fallback);return;
    }
    // Never send a code twice or try another address after authentication.
    if(!opened&&pc.pin&&remaining.length){
      connect({...pc,host:remaining[0]},remaining.slice(1));return;
    }
    offerRoute(pc);
    const why=(e.reason||"연결 끊김")+(pc.direct?" · Wi-Fi 직접":"")+" · "+pc.host+":"+pc.port;
    if(!opened&&(!deck||!settings.autoReconnect)){
      show("connect");
      manualOptions(pc.id);
      $("#ipInput").value=pc.host;$("#portInput").value=pc.port;
      $("#manual").open=true;
      $("#linkStatus").scrollIntoView({block:"center"});
    }
    if(settings.autoReconnect&&pc.token&&!demo&&!why.includes("인증서")&&!(/TLS-0[123]/.test(why))){
      if(pc.pin)scanAgain();
      const delay=reconnectDelay;
      statusLine(why+" · "+delay/1000+"초 후 재시도");
      reconnectTimer=setTimeout(()=>{
        if(settings.autoReconnect&&currentPc===pc&&!ws)retrySaved(pc);
      },delay);reconnectDelay=Math.min(8000,delay*2);
    }else{currentPc=null;show("connect");statusLine(why);}
  };
  s.onerror=()=>{};
}
function enterDeck() {
  if (!deck) return;
  renderDeck(); renderAudio(); renderMedia(); renderSensors(); renderPcSwitch();
  show("deck"); keepAwake();
}
document.addEventListener("visibilitychange", () => {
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
  const known = pcs.filter(p=>lan(p.host)).map(p => ({ ...p, known: true }));
  const all = [...known, ...found.filter(f => lan(f.host)&&!pcs.some(p => p.host === f.host))];
  if (!all.length && !$("#linkStatus").textContent) {
    $("#discoverStat").textContent = (native||inTauri) ? "찾은 PC가 없어요. 첫 연결은 PC에서 QR을 표시해 주세요." : "브라우저 미리보기에서는 PC 검색이 안 돼요. 데모 모드를 눌러보세요.";
    return;
  }
  $("#discoverStat").textContent = "";
  all.forEach(pc => {
    const el = document.createElement("div"); el.className = "pcitem glass";
    el.innerHTML = `<span class="dot"></span><div style="flex:1"><b></b><div class="connstat">${pc.host}:${pc.port || 47821}${pc.known ? " · 연결한 적 있음" : ""}</div></div><span>›</span>`;
    el.querySelector("b").textContent=pc.name;
    el.onclick = () => {
      vibrate();
      const previous=pcs.find(p=>p.pin&&p.id===pc.id);
      if(previous)retrySaved(previous);else connect(pc);
    };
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
      if (perm !== "granted") { toast("카메라 권한이 필요해요"); return; }
      const res = await bs.scan({ windowed: false, formats: [bs.Format.QRCode] });
      pairFromQr(res.content); return;
    } catch (e) { toast("QR 스캔 실패: " + e); return; }
  }
  const text = prompt("QR 내용을 붙여넣어 주세요 (브라우저 미리보기용)");
  if (text) pairFromQr(text);
}
function pairFromQr(text) {
  try {
    const q = JSON.parse(text);
    if (q.type !== "deckmonitor-pairing"||q.version!==1||!q.pcId||!/^[a-f0-9]{64}$/.test(q.pairingCode)|| (q.tlsSha256!=null&&!/^[a-f0-9]{64}$/.test(q.tlsSha256))) throw 0;
    const pc = { id: q.pcId, pin:q.tlsSha256||"", name: q.name || "PC", host: (q.hosts || []).find(lan), port: q.port || 47821, pairingCode: q.pairingCode, mac: q.mac || "" };
    const address=overrideAddress;overrideAddress=null;
    if(address){
      if(!pc.pin){toast("직접 지정은 암호화 QR에서만 가능해요");return;}
      Object.assign(pc,address);
    }
    const otherHosts=pc.pin&&!address?[...new Set(q.hosts.filter(h=>lan(h)&&h!==pc.host))].slice(0,4):[];
    connect(pc,otherHosts);
  } catch { toast("DeckMonitor QR이 아니에요"); }
}
$("#qrBtn").onclick=()=>scanQr();
for(const id of ["manualPc","ipInput","portInput"]){
  $("#"+id).addEventListener("input",()=>{
    if(!ready&&currentPc){stop();currentPc=null;statusLine("새 주소를 입력한 뒤 연결하세요.");}
  });
}
function manualOptions(preferred){
  const select=$("#manualPc");
  select.replaceChildren();
  for(const pc of pcs.filter(p=>p.pin&&p.token)){
    select.add(new Option(pc.name+" · "+pc.host+":"+pc.port,pc.id));
  }
  select.add(new Option("새 PC · QR로 인증",""));
  if(preferred!==undefined)select.value=pcs.some(p=>p.pin&&p.id===preferred)?preferred:"";
  select.onchange=()=>{
    const pc=pcs.find(x=>x.id===select.value&&x.pin);
    $("#ipInput").value=pc?.host||"";
    $("#portInput").value=pc?.port||47821;
    $("#ipBtn").textContent=pc?"이 주소로 다시 연결":"주소 지정 후 QR 스캔";
    $("#manualHelp").textContent=pc?"인증에 성공하면 새 주소와 포트를 저장합니다.":"입력한 주소를 사용하고 PC의 QR로 인증합니다. 기본 포트는 47821입니다.";
  };
  select.onchange();
}
manualOptions();
$("#ipBtn").onclick=()=>{
  let host=$("#ipInput").value.trim();
  const pasted=host.match(/^([0-9.]+):(\d{1,5})$/);
  if(pasted){host=$("#ipInput").value=pasted[1];$("#portInput").value=pasted[2];}
  const raw=$("#portInput").value.trim(),port=Number(raw);
  if(!lan(host)){toast("PC의 사설 IPv4 주소를 확인해 주세요");return;}
  if(!/^\d{1,5}$/.test(raw)||port<1024||port>65535){toast("포트 범위는 1024~65535입니다");return;}
  const pc=pcs.find(x=>x.id===$("#manualPc").value&&x.pin&&x.token);
  if(pc)connect({...pc,host,port});
  else scanQr({host,port});
};
$("#demoBtn").onclick = () => {
  stop();activeFolder=0;pcColors=null;paint();statusLine("데모");demo = true; currentPc = { name: "데모 PC" }; deck = DEMO_DECK;
  audio.outputs=[{deviceId:"spk",name:"스피커",active:true},{deviceId:"hp",name:"헤드폰"}];
  audio.apps = [{ sessionId: "sys", name: "시스템 소리", level: 1 }, { sessionId: "yt", name: "유튜브", level: .8 }, { sessionId: "dc", name: "디스코드", level: .65 }];
  media = { playing: false, title: "재생 대기 중", artist: "" };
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
  if (!bgMeta || settings.bgAskedFor === bgMeta.sha256) return;
  $("#modalTitle").textContent = "PC 배경을 가져올까요?";
  $("#modalBody").textContent = `${bgMeta.fileName || "배경"} · ${fmtBytes(bgMeta.sizeBytes)}${bgMeta.kind === "video" ? " · 영상 배경" : ""}\n승낙하면 내려받아 바로 적용합니다. 설정에서 언제든 다시 받을 수 있어요.`;
  $("#modal").classList.add("on");
}
$("#modalNo").onclick = () => { settings.bgAskedFor = bgMeta?.sha256; saveSettings(); $("#modal").classList.remove("on"); };
$("#modalYes").onclick = async () => { $("#modal").classList.remove("on"); await fetchBackground(); };
async function fetchBackground() {
  if (!bgMeta) { toast("PC 배경 정보가 아직 없어요"); return; }
  if (settings.wifiOnly && !demo && (native?!native.wifi():navigator.connection?.type==="cellular")) { toast("Wi-Fi에서만 받기로 설정돼 있어요"); return; }
  settings.bgAskedFor = bgMeta.sha256; saveSettings();
  if (demo) { toast("배경 적용 (데모)"); $("#bgInfo").textContent = `${bgMeta.fileName} · ${fmtBytes(bgMeta.sizeBytes)} 적용됨`; return; }
  try {
    toast("배경 받는 중… " + fmtBytes(bgMeta.sizeBytes));
    const s=ws,meta=bgMeta;
    if(meta.sizeBytes>256*1024*1024)throw new Error("모바일 배경은 최대 256MB예요");
    if(!ready||!s)throw new Error("PC 연결을 확인하세요");
    let blob;
    if(native&&inTauri){
      if(s.wall)throw new Error("이미 받는 중입니다");
      blob=await new Promise((resolve,reject)=>{s.wall={parts:[],resolve,reject};native.fetchWall(s.id);});
    }else{
    const r = await fetch(native?"/wall/"+s.id:`http://${currentPc.host}:${currentPc.port}/api/v1/background/file`,
      native?{cache:"no-store"}:{headers:{Authorization:"Bearer "+currentPc.token}});
    if (!r.ok) throw new Error(r.status);
    blob=await r.blob();
    }
    if(ws!==s||meta!==bgMeta)return;
    if(blob.size!==meta.sizeBytes)throw new Error("파일 크기 불일치");
    await setWall({blob:blob.slice(0,blob.size,meta.mimeType),video:meta.kind==="video",name:"PC · "+meta.fileName});
    toast("PC 배경을 적용했어요");
  } catch (e) { toast("배경 다운로드 실패: " + e.message); }
}
$("#bgFetchBtn").onclick = () => requestWall();

/* ---------- settings / multi-PC / WoL / clock ---------- */
function saveSettings() { store.set("settings", settings); }
document.querySelectorAll("[data-set]").forEach(el => {
  const k = el.dataset.set; el.classList.toggle("on", !!settings[k]);
  el.onclick = () => { settings[k] = !settings[k]; el.classList.toggle("on", settings[k]); saveSettings(); vibrate(10); if (k === "keepAwake") keepAwake();paint(); };
});
$("#colsSel").value = String(settings.cols || 0);
$("#colsSel").onchange = e => { settings.cols = +e.target.value; saveSettings(); applyAdaptive(); };
function renderPcSwitch() {
  const wrap = $("#pcSwitch"); wrap.innerHTML = "";
  const all = pcs.length ? pcs : (currentPc ? [currentPc] : []);
  all.forEach(pc => {
    const el = document.createElement("div"); el.className = "pcitem glass"; el.style.marginTop = "0"; el.style.marginBottom = "10px";
    const active = ready && currentPc && pc.id === currentPc.id;
    el.innerHTML = `<span class="dot${active ? "" : " off"}"></span><div style="flex:1"><b></b><div class="connstat">${pc.host || "데모"}${active ? " · 연결됨" : pc.host ? " · 눌러서 다시 연결" : ""}</div></div>`;
    el.querySelector("b").textContent=pc.name;
    el.onclick = () => { if(pc.host){scanAgain();retrySaved(pc);} };
    wrap.appendChild(el);
    if(active&&pc.direct&&native?.openWifi){
      const normal=document.createElement("button");normal.className="ghost";
      normal.textContent="Wi-Fi 직접 연결 해제 · 기본 경로로 재연결";
      normal.onclick=()=>connect({...pc,direct:false});wrap.appendChild(normal);
    }
  });
}
$("#addPcBtn").onclick = () => { offerRoute(null); $("#manual").open=false;$("#linkStatus").textContent="";stop();currentPc=null;demo=false;show("connect"); discover(); };
$("#unpairBtn").onclick = () => { offerRoute(null);
  if (currentPc) pcs = pcs.filter(p => p.id !== currentPc.id);lastId=null;$("#manual").open=false;$("#linkStatus").textContent="";
  persistPcs(); stop();currentPc = null; demo = false;
  show("connect"); discover(); toast("연결을 해제했어요");
};
$("#wolBtn").onclick = async () => {
  vibrate();
  const mac = currentPc?.mac || prompt("PC의 MAC 주소를 입력해 주세요 (예: AA:BB:CC:DD:EE:FF)");
  if (!mac) return;
  if (currentPc) { currentPc.mac = mac; pcs = pcs.map(p => p.host === currentPc.host ? currentPc : p); persistPcs(); }
  if(native&&!invoke)return native.wake(mac);
  if (invoke) { try { await invoke("wake_on_lan", { mac }); toast("PC 켜기 신호를 보냈어요"); } catch (e) { toast("WoL 실패: " + e); } }
  else toast("WoL은 앱에서만 동작해요 (데모)");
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
  $("#clockDate").textContent = d.toLocaleDateString("ko-KR", { month: "long", day: "numeric", weekday: "long" });
}
applyAdaptive();
setTimeout(()=>{
  discover();
  const last=pcs.find(p=>p.id===lastId);
  if(!$("#manual").open&&!currentPc&&!demo&&settings.autoReconnect&&last?.pin&&last.token&&native)retrySaved(last);
},250);
$("#diag").textContent = native?"DeckMonitor 0.3.1":inTauri ? "Tauri 앱 환경" : "브라우저 미리보기 환경";

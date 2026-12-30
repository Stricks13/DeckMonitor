"use strict";
// A route is only a hint. Credentials, TLS pin and Wi-Fi opt-in always come
// from the saved pairing. Nothing from NSD is merged into the pairing.
const recovery = (() => {
  const key = a => a.host + ":" + a.port;
  const valid = a => a && lan(a.host) && Number.isInteger(a.port) && a.port >= 1024 && a.port <= 65535;
  const endpoint = ({host,port}) => ({host,port});
  let waiting, grace, networkTimer;
  function hints(pc) {
    const entry = foundPCs.get(pc.id);
    if (!pc.pin || !entry || entry.id !== pc.id || Date.now()-entry.seen >= 20000) return [];
    return [entry,...(entry.others || [])].filter(valid).map(endpoint);
  }
  function history(pc) {
    return Array.isArray(pc.recent) ? pc.recent.filter(valid).slice(0,2).map(endpoint) : [];
  }
  function verified(pc) {
    const old = pcs.find(p => p.id === pc.id && p.pin === pc.pin);
    if (!pc.pin || !old) return;
    const recent = new Map();
    for (const item of [old,...history(old)]) {
      if (valid(item) && key(item)!==key(pc)) recent.set(key(item),endpoint(item));
    }
    pc.recent = [...recent.values()].slice(0,2);
  }
  function cancel() {
    clearTimeout(grace);
    clearTimeout(networkTimer);
    waiting = null;
  }
  function attempt(round) {
    const {base, tried} = round;
    const fresh = hints(base);
    const list = [...fresh,base,...history(base)];
    // Limit rotation even if NSD keeps advertising new addresses.
    const addr = list.find(a => valid(a) && !tried.has(key(a)));
    if (!addr || tried.size >= 6) return false;
    tried.add(key(addr));
    const source = addr===base ? "saved" : fresh.includes(addr) ? "discovered" : "previous";
    connect({...base,...endpoint(addr)},[],round,source);
    return true;
  }
  function begin(pc) {
    if (!pc.pin || !pc.token) return connect(pc);
    const saved = pcs.find(p=>p.id===pc.id && p.token===pc.token && p.pin===pc.pin);
    const base = saved ? {...saved,direct:!!pc.direct} : pc;
    if (!attempt({base,tried:new Set()})) connect(pc);
  }
  function handleFailure(round,pc,code) {
    if (!round || !settings.autoReconnect || code==="TLS-02" || code==="NET-05") return false;
    if (code==="TLS-01" || code==="TLS-03") round.pinError = code;
    if (attempt(round)) return true;
    if (!round.pinError) return false;
    // A certificate failure stops retries to that endpoint. Accept a late
    // discovery result for this PC only, during one bounded search window.
    waiting={round,pc};
    scanAgain(true);
    grace=setTimeout(()=>{
      if (waiting?.pc!==pc || currentPc!==pc || ws) return;
      waiting=null;
      currentPc=null;
      show("connect");
      statusLine(round.pinError+" · "+localText("인증서를 확인할 수 없어요. PC 주소와 인증서를 확인하세요.",
        "Certificate check failed. Verify the PC address and certificate."));
    },6000);
    return false;
  }
  function discovered(id) {
    if (waiting && currentPc===waiting.pc && !ws && settings.autoReconnect &&
        waiting.pc.id===id) attempt(waiting.round);
  }
  function network() {
    clearTimeout(networkTimer);
    foundPCs.clear();
    const pc=currentPc;
    networkTimer=setTimeout(()=>{
      if (pc!==currentPc || !settings.autoReconnect || demo || !pc?.pin || !pc.token || waiting) return;
      diagnostics.network();
      scanAgain(true);
      if (ready) resumeConnection();
      else if (!ws) { reconnectDelay=1000; begin(pc); }
    },500);
  }
  return {begin,verified,cancel,hints,handleFailure,discovered,network,
    pending:()=>!!waiting};
})();
window.addEventListener("online",recovery.network);

"use strict";
// The phone only displays confirmed state. Never queue a power request
// offline, nor use a local countdown to initiate a power operation.
window.sleepTimerUi = (() => {
  const t = localText, title = t("취침 타이머","Sleep timer");
  const settingsBtn = $("#sleepSettings");
  const key = document.createElement("button");
  key.id = "sleepKey";
  key.innerHTML = glyph("dim") + "<span></span>";
  $("#edit").before(key);
  const clock = document.createElement("button");
  clock.id = "clockTimer";
  $("#clockDate").after(clock);
  let session, supported, state, received, pending, timeout, ticker, alerted;
  let choice = "shutdown", minutes = 30;
  const ownSheet = () => sheet.open && sheet.dataset.timer === "1";
  const connected = () => !!(session && session === ws && ready && currentPc?.pin && !demo);
  const fresh = () => connected() && state && performance.now() - received < 8000;
  const left = () => Math.max(0,state.remainingMs - (performance.now()-received));
  const format = ms => {
    const sec = Math.ceil(ms / 1000);
    return [Math.floor(sec/3600),Math.floor(sec/60)%60,sec%60].map(n=>String(n).padStart(2,"0")).join(":");
  };
  const label = action => action === "sleep" ? t("절전","Sleep") : t("종료","Shutdown");
  const minuteLabel = n => n + t("분","m");
  const outcome = {
    cancelled:t("예약을 취소했어요.","Timer cancelled."),
    missed:t("실행 시각이 지나 예약을 해제했어요.","Timer cleared after a missed deadline."),
    failed:t("PC 전원 명령에 실패했어요.","Power request failed."),
    sent:t("Windows에 전원 요청을 보냈어요.","Power request sent to Windows."),
    revoked:t("권한 또는 서버 변경으로 예약이 해제됐어요.","Timer cleared after access changed.")
  };
  const errors = {
    permission:t("PC에서 이 기기의 전원 권한을 확인하세요.","Check this device’s power permission on the PC."),
    busy:t("PC에서 다른 작업을 진행 중이에요.","Another power operation is in progress."),
    owner:t("예약한 기기나 PC에서 변경하세요.","Use the original device or the PC to make changes."),
    range:t("총 예약 시간은 최대 24시간이에요.","The timer cannot exceed 24 hours."),
    clock:t("PC 시간 정보를 확인할 수 없어요.","The PC clock is unavailable."),
    stale:t("예약이 변경됐어요. 현재 상태를 확인하세요.","Timer changed. Check its current state.")
  };
  const unknown = t("처리 결과를 확인할 수 없어요. PC의 예약 상태를 확인하세요.","No confirmation. Check the timer on your PC.");
  function note(text) {
    if (ownSheet()) $("#timerNote").textContent = text;
    else toast(text);
  }
  function reset() {
    const uncertain = pending || state?.action;
    if (ownSheet()) sheet.close();
    clearTimeout(timeout);
    clearInterval(ticker);
    session = state = pending = alerted = null;
    supported = false;
    key.hidden = clock.hidden = true;
    settingsBtn.textContent = title;
    settingsBtn.disabled = true;
    if (uncertain) toast(unknown);
  }
  function connect(capable) {
    reset();
    session = ws;
    supported = capable;
    if (connected() && !supported) settingsBtn.textContent = title + t(" · PC 업데이트 필요"," · Update PC");
  }
  function sample(p) {
    if (!connected() || !supported) return;
    if (!p.powerAllowed || !p.sleepTimer) {
      if (state || pending) {
        reset();
        session = ws;
        supported = true;
        toast(errors.permission);
      }
      return;
    }
    receive(p.sleepTimer);
  }
  function receive(next) {
    if (!Number.isSafeInteger(next?.revision) || next.revision < (state?.revision ?? 0)) return;
    const old = state;
    state = next;
    received = performance.now();
    settingsBtn.disabled = key.hidden = false;
    if (!old || old.revision !== next.revision) {
      clearInterval(ticker);
      if (next.action) ticker = setInterval(paint,500);
      if (ownSheet()) draw();
      if (old && outcome[next.outcome]) note(outcome[next.outcome]);
    }
    paint();
  }
  function request(op, extra={}) {
    if (!ownSheet() || pending || locked || document.hidden || !fresh() || !sensors.powerAllowed) {
      return note(t("PC와 다시 연결한 뒤 시도하세요.","Reconnect to the PC and try again."));
    }
    const id = send("power.timer",{op,revision:state.revision,...extra});
    if (!id) return note(unknown);
    pending = {id,op,...extra};
    paint();
    timeout = setTimeout(()=>{
      pending = null;
      note(unknown);
      paint();
    },6000);
  }
  function reply(m) {
    if (!pending || pending.id !== m.id || !connected()) return;
    const sent = pending;
    clearTimeout(timeout);
    pending = null;
    if (m.payload?.ok && m.payload.state) {
      if (sent.op === "start") store.set("lastTimerMinutes",sent.minutes);
      receive(m.payload.state);
    } else {
      note(errors[m.payload?.code] || t("예약 요청에 실패했어요.","Timer request failed."));
      paint();
    }
  }
  function paint() {
    if (!state || document.hidden) return;
    const running = !!state.action;
    const valid = fresh(), ms = running ? left() : minutes*60000;
    const waiting = !valid || state.executing || (running && ms === 0);
    const text = waiting ? t("확인 중","Checking") : format(ms);
    const status = running ? label(state.action)+" · "+text : title;
    settingsBtn.textContent = running ? title+" · "+status : title;
    key.setAttribute("aria-label",status);
    key.lastElementChild.textContent = running ? text.replace(/^00:/,"") : "";
    key.classList.toggle("activeTimer",running);
    clock.hidden = !running;
    clock.textContent = status;
    const soon = running && valid && ms <= 60000;
    for (const el of [key,clock]) el.classList.toggle("timerSoon",soon);
    if (soon && alerted !== state.revision) {
      alerted = state.revision;
      if (!ownSheet()) toast(t("1분 이내 PC ","Less than a minute until PC ")+label(state.action));
    }
    if (!ownSheet()) return;
    $("#timerTime").textContent = !running && !minutes ? "--:--:--" : text;
    const target = new Date(Date.now() + ms);
    const at = target.toLocaleTimeString(useEnglish?"en-US":"ko-KR",{hour:"numeric",minute:"2-digit"});
    $("#timerAt").textContent = state.executing ? t("전원 명령 실행 중","Sending power request") :
      waiting ? t("PC에서 확인 중…","Waiting for the PC…") :
      ms ? t(at+" "+label(state.action || choice)+" 예정",label(state.action || choice)+" at "+at)
         : t("1~1440분을 입력하세요.","Enter 1–1440 minutes.");
    if (soon && !waiting) $("#timerAt").textContent += t(" · 1분 이내"," · Under 1 minute");
    $("#timerPending").textContent = pending ? t("PC 응답 대기 중…","Waiting for confirmation…") : "";
    const blocked = !!pending || waiting;
    if (running) {
      $("#timerProgress").value = ms / state.totalMs;
      $("#timerTime").classList.toggle("timerSoon",soon);
      if (!state.mine) return;
      $("#timerCancel").disabled = !!pending || !valid;
      for (const n of [10,30]) $("#extend"+n).disabled = blocked || state.totalMs+n*60000>86400000;
    } else if (!state.executing) {
      $("#timerStart").disabled = blocked || !minutes;
      for (const b of sheet.querySelectorAll("[data-action-choice],[data-minutes],#timerInput")) b.disabled = !!pending;
    }
  }
  function draw() {
    const rev = state.revision;
    openSheet(title);
    sheet.dataset.timer = "1";
    const pane = insert(sheet,'<div class="timerPane"></div>');
    const count = insert(pane,'<div class="timerFace"><strong id="timerTime"></strong><div id="timerAt"></div></div>');
    const controls = insert(pane,'<div class="timerControls"></div>');
    const hint = insert(controls,'<p id="timerHelp"></p>');
    const message = insert(controls,'<p id="timerNote" role="status"></p>');
    insert(controls,'<p id="timerPending" role="status"></p>');
    if (state.action) {
      insert(count,'<progress id="timerProgress" max="1"></progress>');
      if (state.mine) {
        const row = insert(controls,'<div class="timerChoices"></div>');
        for (const n of [10,30]) button(row,"extend"+n,"+ "+minuteLabel(n),()=>request("extend",{minutes:n}));
        button(controls,"timerCancel",t("예약 취소","Cancel timer"),()=>request("cancel"));
        hint.textContent = t("휴대폰을 꺼도 PC에서 예약이 유지돼요.","The timer continues on your PC even if you turn off your phone.");
      } else hint.textContent = errors.owner;
    } else if (!state.executing) {
      const actions = insert(controls,'<div class="timerChoices"></div>');
      controls.prepend(actions);
      const presets = insert(controls,'<div class="timerChoices presets"></div>');
      const field = insert(controls,'<label class="timerField"></label>');
      const input = insert(field,'<input id="timerInput" inputmode="numeric" type="text" maxlength="5" autocomplete="off">');
      insert(field,'<span></span>').textContent = t("분","min");
      input.setAttribute("aria-label",t("직접 입력 · 분","Custom minutes"));
      input.placeholder = t("직접 입력 · 1~1440","Custom · 1–1440");
      const select = () => {
        for (const b of actions.children) b.setAttribute("aria-pressed",String(b.dataset.actionChoice===choice));
        for (const b of presets.children) b.setAttribute("aria-pressed",String(Number(b.dataset.minutes)===minutes && !input.value));
        hint.textContent = choice==="sleep" ? t("PC가 절전 모드로 전환됩니다.","Your PC will go to sleep.") :
          t("미리 저장해 주세요. 저장하지 않은 작업이 있으면 PC가 꺼지지 않을 수 있어요.","Save your work. Apps with unsaved changes may block shutdown.");
        paint();
      };
      for (const action of ["shutdown","sleep"]) {
        const b = button(actions,"timer-"+action,label(action),()=>{ choice=action;select(); });
        b.dataset.actionChoice = action;
      }
      for (const n of [15,30,60,90,120]) {
        const b = button(presets,"minutes"+n,minuteLabel(n),()=>{minutes=n;input.value="";select();});
        b.dataset.minutes = n;
      }
      input.oninput = ()=>{
        minutes = /^\d{1,4}$/.test(input.value) && +input.value<=1440 ? +input.value : 0;
        select();
      };
      if (![15,30,60,90,120].includes(minutes)) input.value=String(minutes || "");
      controls.append(hint,message);
      const start = button(controls,"timerStart",t("1.8초 눌러 예약 시작","Hold 1.8s to start"),null);
      let captured;
      start.addEventListener("pointerdown",()=>{captured={minutes,choice,session};});
      hold(start,()=>{
        if (captured?.minutes===minutes && captured.choice===choice && captured.session===session &&
            rev===state?.revision && minutes && ownSheet() && !start.disabled) request("start",{minutes,action:choice});
      });
      select();
    }
    paint();
  }
  function open() {
    if (locked || !connected() || !state) return;
    if (clockOn()) switchClock(false);
    const last = store.get("lastTimerMinutes",30);
    minutes = Number.isInteger(last) && last>0 && last<=1440 ? last : 30;
    choice = "shutdown";
    draw();
  }
  settingsBtn.onclick = key.onclick = open;
  clock.onclick = e=>{e.stopPropagation();open();};
  document.addEventListener("visibilitychange",()=>{
    if (!state) return;
    if (document.hidden) {
      received = -Infinity;
      if (ownSheet()) $("#timerStart")?.dispatchEvent(new Event("pointercancel"));
    }
    else paint();
  });
  reset();
  return {sample,reply,connect,reset};
})();

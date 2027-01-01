// Only the PC backend can dispatch power actions. The dashboard displays
// confirmed PC state and can cancel its currently displayed revision.
(() => {
  const api = window.__TAURI__;
  if (!api?.core?.invoke || !api.event?.listen) return;
  const t = (ko,en) => tdEnglish ? en : ko;
  const bar = document.createElement("aside");
  bar.id = "pcSleepTimer";
  bar.hidden = true;
  const label = document.createElement("span"), button = document.createElement("button");
  bar.append(label, button);
  document.body.append(bar);
  let revision = -1, notice = false, timeout, pressed;
  button.onpointerdown = () => { pressed = revision; };
  button.onpointercancel = () => { pressed = undefined; };
  function display(s, exiting = false) {
    if (!Number.isSafeInteger(s?.revision) || s.revision < revision) return;
    if (revision !== s.revision) notice = false;
    const changed = revision !== s.revision;
    revision = s.revision;
    if (exiting) notice = true;
    const active = !!s.action;
    const outcome = ({
      missed:t("실행 시각을 지나 예약 해제됨","Timer cleared after a missed deadline"),
      failed:t("전원 명령 실패 · 다시 시도하세요","Power request failed · Try again"),
      cancelled:t("예약을 취소했어요","Timer cancelled"),
      revoked:t("권한 또는 서버 변경으로 예약 해제됨","Timer cleared after access changed"),
      sent:t("Windows에 전원 요청을 보냈어요","Power request sent to Windows")
    })[s.outcome];
    if (!active && !s.executing && (!outcome || !changed)) {
      if (!outcome) bar.hidden = true;
      return;
    }
    clearTimeout(timeout);
    button.hidden = !active;
    bar.hidden = false;
    bar.classList.toggle("soon",active && s.remainingMs <= 60000);
    if (!active) {
      label.textContent = s.executing ? t("전원 명령 실행 중","Sending power request") : outcome;
      if (!s.executing) timeout = setTimeout(()=>bar.hidden=true,8000);
      return;
    }
    const seconds = Math.ceil(s.remainingMs/1000);
    const time = [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60]
      .map(x=>String(x).padStart(2,"0")).join(":");
    const at = new Date(Date.now()+s.remainingMs).toLocaleTimeString(tdEnglish?"en-US":"ko-KR",{hour:"numeric",minute:"2-digit"});
    const action = s.action === "sleep" ? t("절전","Sleep") : t("종료","Shutdown");
    label.textContent = (notice ? t("앱을 닫으려면 먼저 취소하세요 · ","Cancel before quitting · ") : "") + action + "  " + (innerWidth<=650 ? time.replace(/^00:/,"") : time) + (innerWidth>=840 && !notice ? " · "+at : "");
    button.textContent = innerWidth<=650 ? t("취소","Cancel") : t("예약 취소","Cancel timer");
    button.onclick = async event => {
      // Do not cancel a replacement timer between pointer down and release.
      if (event.detail && pressed !== undefined && pressed !== revision) return;
      pressed = undefined;
      button.disabled = true;
      try {
        const ok = await api.core.invoke("sleep_timer_cancel",{revision:s.revision});
        display(await api.core.invoke("sleep_timer_status"));
        if (!ok) button.textContent = t("예약 상태 확인","Check timer");
      } catch { button.textContent = t("다시 시도","Retry"); }
      finally { button.disabled = false; }
    };
  }
  // When a modal is open put the notice in its top layer, including on
  // attempts to quit from settings, then return it to the dashboard.
  function place() {
    const parent = [...document.querySelectorAll("dialog[open]")].pop() || document.body;
    if (bar.parentNode !== parent) parent.append(bar);
  }
  new MutationObserver(place).observe(document.body,{subtree:true,attributes:true,attributeFilter:["open"]});
  Promise.all([
    api.event.listen("sleep-timer", e => display(e.payload)),
    api.event.listen("sleep-timer-exit", e => display(e.payload,true))
  ]).then(()=>api.core.invoke("sleep_timer_status")).then(s=>display(s)).catch(()=>{});
})();

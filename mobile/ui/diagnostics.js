"use strict";
// Session-only. Never log raw events, addresses, exception text or peer identifiers.
const diagnostics = (() => {
  const history = [];
  let lastFailure = "", pcVersion = "unknown";
  function record(line, failed = false) {
    const entry = new Date().toISOString().slice(11, 19) + " " + line;
    history.push(entry);
    if (history.length > 12) history.shift();
    if (failed) {
      lastFailure = entry;
      document.querySelectorAll("[data-copy-error]").forEach(b => b.hidden = false);
    }
  }
  function discovery(pc) {
    const hint = foundPCs.get(pc.id);
    if (!hint) return "none";
    if (Date.now() - hint.seen >= 20000) return "stale";
    return hint.host === pc.host && hint.port === pc.port ? "same" : "changed";
  }
  function start(pc, source) {
    connected(pc.appVersion);
    const begin = Date.now();
    const route = pc.direct ? "wifi" : "default";
    const mode = pc.pin ? "TLS" : "legacy";
    const prefix = [source, route, mode, pc.port === 47821 ? "default-port" : "custom-port"].join(" ");
    record(prefix + " start");
    return (phase, result, failed = true) => {
      record(prefix + " " + phase + " " + result + " " + (Date.now()-begin) +
        "ms discovery=" + discovery(pc) + " auto=" + !!settings.autoReconnect, failed);
    };
  }
  function code(reason) {
    const match = /^(NET-0[1-5][ABC]?|TLS-0[1-4])(?:\s|$)/.exec(reason);
    if (match) return match[1];
    if (reason === "연결 종료") return "SERVER-CLOSE";
    if (reason === "PC 주소 또는 인증서 오류") return "ADDRESS-OR-CERT";
    return "DISCONNECTED";
  }
  function report() {
    const os = /Android (\d{1,2})\b/.exec(navigator.userAgent);
    return ["DeckMonitor Android 0.6.0 / Android " + (os?.[1] || "?"),
      "Last connected PC version " + pcVersion,
      "Last error (UTC) " + (lastFailure || "none"),
      "Recent events (UTC)", ...history].join("\n");
  }
  async function copy() {
    const value = report();
    try {
      if (native?.copyDiagnostics) {
        if (!native.copyDiagnostics(value)) throw Error();
      } else await navigator.clipboard.writeText(value);
      toast(localText("연결 진단 정보를 복사했어요. 피드백에 붙여 넣어 주세요.",
        "Connection details copied. Paste them into your feedback."));
    } catch {
      const box = document.createElement("dialog");
      const field = document.createElement("textarea");
      field.readOnly = true;
      field.rows = 10;
      field.value = value;
      const close = document.createElement("button");
      close.textContent = localText("닫기","Close");
      close.onclick = () => box.close();
      box.onclose = () => box.remove();
      box.append(localText("길게 눌러 복사하세요", "Touch and hold to copy"),field,close);
      document.body.append(box);
      box.showModal();
      field.select();
    }
  }
  function connected(version) {
    pcVersion = typeof version === "string" && /^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(version) ? version : "unknown";
    return pcVersion;
  }
  return {start, code, connected, copy,
    resume: () => record("resume"),
    network: () => record("network change"),
    discoveryFailed: () => record("discovery unavailable"),
    probeTimeout: () => record("resume PING-TIMEOUT", true),
    retry: delay => record("retry in " + delay + "ms")};
})();

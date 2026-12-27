// ui/features.js — 0.19.0 additions: settings backup/restore, macro
// buttons, first-run wizard, OBS control, diagnostic export.
// No auto-update (explicitly deferred by the user).
(() => {
  'use strict';
  const native = (...a) => window.__TAURI__.core.invoke(...a);
  const h = (tag, cls, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  };
  const VERSION = '0.22.2';

  // ── error ring for diagnostics (scrubbed on export) ────────────────
  const errorLog = [];
  const scrub = s => String(s ?? '')
    .replace(/[A-Za-z]:\\[^\s"']+/g, '<path>')
    .replace(/\/(?:home|Users)\/[^\s"']+/g, '<path>');
  window.addEventListener('error', e => {
    errorLog.push({ at: new Date().toISOString(),
      message: scrub(e.message), source: scrub(e.filename) });
    if (errorLog.length > 50) errorLog.shift();
  });

  function download(name, text) {
    const a = h('a');
    a.href = URL.createObjectURL(new Blob([text],
      { type: 'application/json' }));
    a.download = name;
    document.body.append(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  // ── 1. settings backup / restore ───────────────────────────────────
  // Existing export rule kept: personal program/file paths are NOT
  // included. Button targets are stripped and the UI says so.
  const BACKUP_PREFIXES = ['touchdeck', 'homedeck'];
  const BACKUP_KEYS = ['idleSeconds', 'shade',...Object.keys(DeckSettings.defaults)];
  function stripPaths(value) {
    if (Array.isArray(value)) return value.map(stripPaths);
    if (value && typeof value === 'object') {
      if(value.kind==='target')return {kind:'empty'};
      const out = {};
      if(value.target){out.relink=true;out.noTap=true;}
      for (const [k, v] of Object.entries(value)) {
        if (k === 'target'||(value.target&&k==='noTap')) continue; // program/file link (personal path)
        out[k] = stripPaths(v);
      }
      return out;
    }
    if (typeof value === 'string' && /^[A-Za-z]:\\/.test(value)) return '';
    return value;
  }
  function collectBackup() {
    const settings = {...DeckSettings.defaults};
    let omittedDock=0;
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key) continue;
      if(!managed(key))continue;
      const raw = localStorage.getItem(key);
      try {
        const value=JSON.parse(raw);
        if(key==='touchdeck-dock-v1')omittedDock=value.slots.filter(s=>s.kind==='target').length;
        settings[key]=stripPaths(value);
      }
      catch { settings[key] = stripPaths(raw); }
    }
    return {
      type: 'deckmonitor-backup', version: 2, appVersion: VERSION,
      exportedAt: new Date().toISOString(),
      note: '프로그램/파일 연결 경로와 OBS 비밀번호는 포함되지 않습니다.',
      settings,omittedDock
    };
  }
  function managed(key){
    return !/obs|password/i.test(key) &&
      (BACKUP_KEYS.includes(key)||BACKUP_PREFIXES.some(p=>key.startsWith(p)));
  }
  function restorePlan(data){
    const fail=()=>{throw Error(tdText('백업 파일 형식이 아닙니다'))};
    if(data?.type!=='deckmonitor-backup'||![undefined,1,2].includes(data.version)||
      !data.settings||typeof data.settings!=='object'||Array.isArray(data.settings))fail();
    const entries=[], incoming=new Set();
    let disconnected=0,empty=0;
    for(const [key,raw] of Object.entries(data.settings)){
      if(!managed(key))continue;
      const value=stripPaths(raw);
      if(key==='touchdeck-dock-v1'){
        if(value?.v!==1||!Array.isArray(value.slots))fail();
        // v1 exports also stripped the target field, leaving an invalid slot.
        empty=Number.isInteger(data.omittedDock)?data.omittedDock:raw.slots.filter(s=>s?.kind==='target').length;
        if(!DockStore.validDock(value.slots))fail();
      }
      if(key.startsWith('touchdeck-buttons-v1-')){
        if(!ButtonStore.validateSnapshot(value))fail();
        for(const [idx,m] of Object.entries(value.meta)){
          if(idx==='deck')continue;
          // Legacy files have no marker distinguishing a custom title from a lost binding.
          if(data.version!==2 && !('target' in raw.meta[idx]) && (m.name||m.sensorName||m.icon||('name' in m && 'icon' in m))&&!m.noTap)m.relink=true;
          if(m.relink){m.noTap=true;disconnected++}
        }
      }
      if(key==='homedeck.layout.desktop-v2'){
        try{HomeLayout.decode(JSON.stringify(value))}catch{fail()}
      }
      if(key==='touchdeck-mode-design-v1'&&(!value||typeof value!=='object'||Array.isArray(value)))fail();
      if(key.startsWith(MACRO_PREFIX)){
        if(!value||typeof value!=='object'||Array.isArray(value))fail();
        for(const [slot,steps] of Object.entries(value)){
          if(!/^([0-9]|1[01])$/.test(slot)||!Array.isArray(steps)||
            steps.some(s=>!['action','media','volume','folder','layout','obs','delay'].includes(s?.type)))fail();
        }
      }
      incoming.add(key);
      entries.push([key,typeof value==='string'?value:JSON.stringify(value)]);
    }
    if(!entries.length)fail();
    // Versionless settings patches keep their original merge semantics.
    const remove=data.version==null?[]:Object.keys(localStorage).filter(k=>managed(k)&&!incoming.has(k));
    return {changes:[...remove.map(k=>[k,null]),...entries],disconnected,empty,removed:remove.length};
  }
  function applyBackup(data,ask=false) {
    const {changes,disconnected,empty,removed}=restorePlan(data);
    if(ask){
      const note=tdEnglish?
        'Replace current settings? Missing settings will reset ('+removed+'). Buttons to relink: '+disconnected+'. Dock shortcuts cleared: '+empty+'. Only restore trusted macros.':
        '현재 설정을 교체할까요? 백업에 없는 설정 '+removed+'개가 초기화됩니다. 다시 연결할 버튼 '+disconnected+'개, 비울 독 바로가기 '+empty+'개입니다. 신뢰하는 매크로만 복원하세요.';
      if(!confirm(note))return 0;
    }
    DeckSettings.commit(changes);
    window.refreshSkin?.();
    return changes.length;
  }

  // ── 2. macro buttons ───────────────────────────────────────────────
  // Committed together with the button snapshot: touchdeck-macros-v1-<profile> = {index: [steps]}
  const MACRO_PREFIX = 'touchdeck-macros-v1-';
  const macroKey = () => MACRO_PREFIX +
    encodeURIComponent(window.currentProfile?.() || '기본');
  function loadMacros() {
    try { return JSON.parse(localStorage.getItem(macroKey())) || {}; }
    catch { return {}; }
  }
  function saveMacros(all) {
    localStorage.setItem(macroKey(), JSON.stringify(all));window.dispatchEvent(new Event("deck-changed"));
  }
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  async function runStep(step) {
    switch (step.type) {
      case 'action':
      case 'media':
        if(step.id==='dim')toggleDim();
        else if(DeckModules.has(step.id))await DeckModules.run(step.id);
        else await native('act',{id:step.id});
        break;
      case 'volume': {
        const cur = await native('audio_master', {});
        const level = Math.max(0, Math.min(100,
          (cur?.level ?? 50) + Number(step.delta || 0)));
        await native('audio_master', { level });
        break;
      }
      case 'layout': window.DeckLayouts?.setMode(step.mode); break;
      case 'folder': {
        const btn = [...document.querySelectorAll('#profiles button')]
          .find(b => b.dataset.profileName===step.name);
        if(!btn)throw Error(tdEnglish?'Folder unavailable':'폴더를 찾지 못했어요');
        btn.click();
        break;
      }
      case 'delay': await sleep(Math.min(10000, Number(step.ms) || 0)); break;
      case 'obs':
        if(!['scene','record','stream'].includes(step.op))throw Error('OBS');
        await obsCommand(step.op, step.scene); break;
      default: throw Error(tdEnglish?'Unknown step':'알 수 없는 단계');
    }
  }
  const running=new Set();
  async function runMacro(index) {
    const key=macroKey()+':'+index;
    if(running.has(key)||window.editor.meta(index).relink)return 0;
    const steps=loadMacros()[index]||[];
    running.add(key);
    let completed=0;
    try {
      for (const step of steps) {await runStep(step);completed++}
    }catch(e){
      toast(tdText('매크로 단계 실패')+' ('+(completed+1)+'/'+steps.length+') · '+scrub(e));
    }finally{running.delete(key)}
    return completed;
  }
  document.addEventListener('click', e => {
    if (document.body.matches('.studio,.dim,.rest')) return;
    const btn = e.target.closest?.('#grid .glass');
    if (!btn) return;
    const index = Number(btn.dataset.index);
    if (window.editor.meta(index).relink || !(loadMacros()[index] || []).length) return;
    e.preventDefault();
    e.stopPropagation();
    runMacro(index);
  }, true);

  // Macro editor inside the button studio.
  function mountMacroEditor() {
    const studio = document.getElementById('studio');
    if (!studio || document.getElementById('macroBox')) return;
    const box = h('div', 'macroBox');
    box.id = 'macroBox';
    const title = h('b', '', tdText('매크로 (순서대로 실행)'));
    const list = h('div', 'macroList');
    const typeSel = h('select');
    typeSel.id = 'macroType';
    for (const [v, label] of [
      ['action', tdText('실행 기능')], ['media', tdText('재생 제어')],
      ['volume', tdText('볼륨 조절')], ['layout', tdText('레이아웃 전환')],
      ['folder', tdText('폴더 전환')], ['delay', tdText('지연')],
      ['obs', tdText('OBS')]])
      typeSel.append(new Option(label, v));
    const valueSel = h('select');
    valueSel.id = 'macroValue';
    const addBtn = h('button', '', tdText('단계 추가'));
    addBtn.id = 'macroAdd';
    const VALUES = {
      action: [['youtube', '유튜브'], ['discord', '디스코드'],
        ['steam', '스팀'], ['files', '파일'], ['calc', '계산기'],
        ['capture', '캡처'], ['sound', '소리 설정'], ['dim', '야간 모드']],
      media: [['play', '재생/정지'], ['next', '다음 곡'], ['prev', '이전 곡']],
      volume: [['10', '볼륨 +10'], ['-10', '볼륨 -10'],
        ['25', '볼륨 +25'], ['-25', '볼륨 -25']],
      layout: [['classic', '클래식'], ['g', '리빙 월페이퍼'],
        ['h', '모드 전환'], ['i', '공간 대시보드'], ['compact', '컴팩트 덱']],
      folder: [['기본', '기본'], ['미디어', '미디어'],
        ['작업', '작업'], ['시스템', '시스템']],
      delay: [['500', '0.5초'], ['1000', '1초'], ['2000', '2초']],
      obs: [['scene', '장면 전환'], ['record', '녹화 시작/종료'],
        ['stream', '방송 시작/종료']]
    };
    const paintValues = () => {
      valueSel.replaceChildren(...(VALUES[typeSel.value] || [])
        .map(([v, label]) => new Option(tdText(label), v)));
    };
    typeSel.onchange = paintValues;
    paintValues();
    const selectedIndex = () => window.editor.macroIndex();
    const stepLabel = s => tdText({
      action: '실행', media: '재생', volume: '볼륨', layout: '레이아웃',
      folder: '폴더', delay: '지연', obs: 'OBS'
    }[s.type] || s.type) + ' · ' +
      (s.id || s.mode || s.name || s.op ||
       (s.type === 'volume' ? s.delta : s.ms + 'ms') || '');
    const paint = () => {
      const index = selectedIndex();
      const steps = window.editor.macroSteps()?.[index] || [];
      list.replaceChildren(...steps.map((step, i) => {
        const row = h('div', 'macroStep');
        row.append(h('span', '', (i + 1) + '. ' + stepLabel(step)));
        const mk = (label, fn) => {
          const b = h('button', '', label);
          b.onclick = () => {
            window.editor.changeSteps(fn);
          };
          return b;
        };
        row.append(
          mk('↑', a => { if (i > 0) [a[i - 1], a[i]] = [a[i], a[i - 1]]; }),
          mk('↓', a => { if (i < a.length - 1)
            [a[i + 1], a[i]] = [a[i], a[i + 1]]; }),
          mk(tdText('삭제'), a => a.splice(i, 1)));
        return row;
      }));
      if (!steps.length)
        list.append(h('small', '', tdText('단계가 없으면 일반 버튼으로 동작합니다.')));
    };
    addBtn.onclick = () => {
      const type = typeSel.value, v = valueSel.value;
      const step = { type };
      if (type === 'action' || type === 'media') step.id = v;
      else if (type === 'volume') step.delta = Number(v);
      else if (type === 'layout') step.mode = v;
      else if (type === 'folder') step.name = v;
      else if (type === 'delay') step.ms = Number(v);
      else if (type === 'obs') {
        step.op = v;
        if (v === 'scene')
          step.scene = prompt(tdText('전환할 OBS 장면 이름')) || '';
      }
      window.editor.changeSteps(steps=>steps.push(step));
    };
    const controls = h('div', 'macroControls');
    controls.append(typeSel, valueSel, addBtn);
    box.append(title, list, controls);
    studio.insertBefore(box, studio.lastElementChild);

    window.DeckFeatures.paintMacros=paint;
    paint();
  }

  // ── 4. OBS WebSocket (v5) ──────────────────────────────────────────
  async function sha256b64(text) {
    const digest = await crypto.subtle.digest('SHA-256',
      new TextEncoder().encode(text));
    return btoa(String.fromCharCode(...new Uint8Array(digest)));
  }
  function obsConnect() {
    return new Promise(async (resolve, reject) => {
      let cfg;
      try { cfg = await native('obs_config_get'); }
      catch { cfg = { url: 'ws://127.0.0.1:4455' }; }
      let ws;
      try{ws=new WebSocket(cfg.url || 'ws://127.0.0.1:4455')}catch(e){reject(e);return}
      const timer = setTimeout(() => {
        ws.close(); reject(new Error(tdText('OBS 연결 시간 초과')));
      }, 5000);
      ws.onerror = () => {
        clearTimeout(timer);
        reject(new Error(tdText('OBS에 연결할 수 없습니다. OBS 실행과 WebSocket 서버 설정을 확인하세요.')));
      };
      ws.onmessage = async e => {
        const msg = JSON.parse(e.data);
        if (msg.op === 0) { // Hello
          const identify = { op: 1, d: { rpcVersion: 1 } };
          const auth = msg.d?.authentication;
          if (auth) {
            const password = await native('obs_password_get').catch(() => '');
            const secret = await sha256b64(password + auth.salt);
            identify.d.authentication =
              await sha256b64(secret + auth.challenge);
          }
          ws.send(JSON.stringify(identify));
        } else if (msg.op === 2) { // Identified
          clearTimeout(timer);
          resolve(ws);
        }
      };
    });
  }
  async function obsCommand(op, scene) {
    const ws = await obsConnect();
    const requestType = op === 'scene' ? 'SetCurrentProgramScene'
      : op === 'record' ? 'ToggleRecord' : 'ToggleStream';
    const requestData = op === 'scene' ? { sceneName: scene || '' } : {};
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('OBS timeout')), 5000);
      ws.onmessage = e => {
        const msg = JSON.parse(e.data);
        if (msg.op === 7) {
          clearTimeout(timer);
          if (msg.d.requestStatus?.result) resolve();
          else reject(new Error(msg.d.requestStatus?.comment || 'OBS error'));
        }
      };
      ws.send(JSON.stringify({ op: 6, d: {
        requestType, requestId: 'deck-' + Date.now(), requestData } }));
    }).finally(() => ws.close());
    toast(tdText('OBS 명령을 보냈습니다'));
  }

  // ── 3. first-run wizard ────────────────────────────────────────────
  function showWizard() {
    document.getElementById('wizard')?.remove();
    const steps = [
      [tdText('1. 모니터 고르기'),
       tdText('DeckMonitor를 띄울 보조 모니터를 고릅니다.'),
       tdText('모니터 이동'), () => native('screen').catch(() => {})],
      [tdText('2. 배경 고르기'),
       tdText('사진이나 영상을 배경으로 쓸 수 있습니다.'),
       tdText('배경 선택'), () => document.getElementById('pick')?.click()],
      [tdText('3. 버튼 만들기'),
       tdText('버튼을 길게 누르거나 편집에서 앱과 기능을 연결합니다.'),
       tdText('버튼 편집'), () => document.getElementById('edit')?.click()]
    ];
    let at = 0;
    const box = h('div', 'wizardBox');
    box.id = 'wizard';
    const title = h('h2'), body = h('p');
    const action = h('button'), next = h('button'), skip = h('button', '',
      tdText('건너뛰기'));
    const paint = () => {
      title.textContent = steps[at][0];
      body.textContent = steps[at][1];
      action.textContent = steps[at][2];
      next.textContent = at === steps.length - 1
        ? tdText('시작하기') : tdText('다음');
    };
    const done = () => {
      localStorage.setItem('touchdeck-wizard-done', '1');
      box.remove();
    };
    action.onclick = () => steps[at][3]();
    next.onclick = () => { if (at < steps.length - 1) { at++; paint(); } else done(); };
    skip.onclick = done;
    const row = h('div', 'wizardRow');
    row.append(skip, action, next);
    box.append(title, body, row);
    document.body.append(box);
    paint();
  }

  // ── 5. diagnostic export ───────────────────────────────────────────
  async function collectDiagnostics() {
    let windowState = null, tray = null;
    try { windowState = await native('window_state'); } catch {}
    try { tray = await native('tray_prefs_get'); } catch {}
    return {
      type: 'deckmonitor-diagnostic', appVersion: VERSION,
      exportedAt: new Date().toISOString(),
      layout: document.body.dataset.layout || null,
      profile: window.currentProfile?.() || null,
      window: windowState, tray,
      hotkeys: window.CompactHotkeys?.status || null,
      userAgent: navigator.userAgent,
      errors: errorLog,
      note: '개인 경로와 비밀번호는 포함되지 않습니다.'
    };
  }

  // ── settings hub rows ──────────────────────────────────────────────
  document.addEventListener('DOMContentLoaded', () => {
    mountMacroEditor();
    const row = (panelId, build) => {
      const panel = window.PrefHub?.panel(panelId);
      if (!panel) return;
      const r = h('div', 'prefRow');
      build(r);
      panel.append(r);
    };
    row('presets', r => {
      const exp = h('button', '', tdText('설정 백업 내보내기'));
      exp.id = 'pref-backup-export';
      exp.onclick = () => download('deckmonitor-backup.json',
        JSON.stringify(collectBackup(), null, 2));
      const imp = h('button', '', tdText('설정 백업 가져오기'));
      imp.id = 'pref-backup-import';
      const file = h('input');
      file.type = 'file'; file.accept = '.json,application/json';
      file.hidden = true;
      imp.onclick = () => file.click();
      file.onchange = async () => {
        try {
          const data = JSON.parse(await file.files[0].text());
          file.value="";
          const count = applyBackup(data,true);
          if(!count)return;
          toast(tdText('백업을 복원했습니다') + ' (' + count + ')');
          location.reload();
        } catch (e) { toast(scrub(e.message || e)); }
      };
      const note = h('small', '',
        tdText('폴더·버튼·배경 설정·테마·모드별 디자인을 파일 하나로 저장합니다. 프로그램/파일 연결 경로와 OBS 비밀번호는 포함되지 않습니다.'));
      r.append(exp, imp, file, note);
    });
    row('general', r => {
      const url = h('input');
      url.id = 'pref-obs-url';
      url.placeholder = 'ws://127.0.0.1:4455';
      url.setAttribute('aria-label', 'OBS WebSocket 주소');
      const pw = h('input');
      pw.id = 'pref-obs-password';
      pw.type = 'password';
      pw.placeholder = tdText('OBS 비밀번호 (저장됨이면 비워두기)');
      const save = h('button', '', tdText('OBS 연결 저장'));
      save.id = 'pref-obs-save';
      const test = h('button', '', tdText('OBS 연결 테스트'));
      test.id = 'pref-obs-test';
      const status = h('small', '', '');
      status.id = 'pref-obs-status';
      native('obs_config_get').then(cfg => {
        url.value = cfg?.url || 'ws://127.0.0.1:4455';
        if (cfg?.hasPassword)
          status.textContent = tdText('비밀번호가 암호화되어 저장돼 있습니다.');
      }).catch(() => {});
      save.onclick = async () => {
        await native('obs_config_set', {
          url: url.value.trim() || 'ws://127.0.0.1:4455',
          password: pw.value ? pw.value : null
        }).catch(e => toast(scrub(e)));
        pw.value = '';
        status.textContent = tdText('OBS 연결 설정을 저장했습니다.');
      };
      test.onclick = async () => {
        status.textContent = tdText('연결 중…');
        try {
          const ws = await obsConnect();
          ws.close();
          status.textContent = tdText('OBS 연결 성공');
        } catch (e) { status.textContent = scrub(e.message || e); }
      };
      r.append(h('b', '', tdText('OBS 연동')), url, pw, save, test, status);
    });
    row('general', r => {
      const diag = h('button', '', tdText('진단 로그 내보내기'));
      diag.id = 'pref-diagnostic';
      diag.onclick = async () => download('deckmonitor-diagnostic.json',
        JSON.stringify(await collectDiagnostics(), null, 2));
      const wizard = h('button', '', tdText('처음 안내 다시 보기'));
      wizard.id = 'pref-wizard';
      wizard.onclick = () => {
        document.getElementById('settings')?.close();
        showWizard();
      };
      r.append(diag, wizard);
    });
    // First run only: no saved profiles yet and wizard never finished.
    const hasExistingSettings = Object.keys(localStorage).some(k =>
      k.startsWith('touchdeck-') && k !== 'touchdeck-language' &&
      k !== 'touchdeck-wizard-done');
    if (!localStorage.getItem('touchdeck-wizard-done') &&
        !hasExistingSettings)
      setTimeout(showWizard, 1200);
  });

  window.DeckFeatures = { collectBackup, applyBackup, runMacro,
    loadMacros, saveMacros, showWizard, collectDiagnostics, obsCommand };
})();

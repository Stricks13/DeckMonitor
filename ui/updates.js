// The Android build also packages this file. Only the native implementation
// touches the network, the release signature, files or the system installer.
(() => {
  'use strict';
  const day = 86400000;
  let nextId = 0;
  const pending = new Map();
  window.deckUpdateResult = (id, result, error) => {
    const done = pending.get(id);
    if (!done) return;
    pending.delete(id);
    clearTimeout(done.timer);
    if (error) done.reject(error);
    else done.resolve(result);
  };

  function request(mobile, action, version = '') {
    if (!mobile) return window.__TAURI__.core.invoke('update_request', {action, version});
    return new Promise((resolve, reject) => {
      const id = ++nextId;
      const timer = setTimeout(() => window.deckUpdateResult(id, null, 'network'), 195000);
      pending.set(id, {resolve, reject, timer});
      try { window.DeckNative.updateRequest(id, action, version); }
      catch { window.deckUpdateResult(id, null, 'network'); }
    });
  }

  window.mountUpdates = (host, {mobile, t, current, badges, notify}) => {
    const el = (tag, text, parent = panel) => {
      const node = document.createElement(tag);
      node.textContent = text;
      parent.append(node);
      return node;
    };
    const panel = document.createElement('div');
    panel.className = 'dmUpdates';
    host.append(panel);
    const css = document.createElement('style');
    css.textContent = `
      .dmUpdates{color:inherit;display:flex;flex-direction:column;gap:12px;text-align:left;min-width:0;padding:8px 2px;line-height:1.5;overflow-wrap:anywhere}
      #settings .dmUpdates{padding:18px}
      .dmUpdates b{font-size:19px;letter-spacing:0}
      .dmUpdates .upStatus{background:#7bd7d01a;border:1px solid #7bd7d038;border-radius:14px;padding:14px;display:grid;gap:6px}
      .dmUpdates small{font-size:13px!important;line-height:1.5;opacity:.82;white-space:normal!important}
      .dmUpdates label{display:flex!important;gap:10px;align-items:center;padding:5px 0!important;min-height:42px;cursor:pointer}
      .dmUpdates input[type=checkbox]{accent-color:#69ded1;flex:none;width:20px;height:20px;margin:0}
      .dmUpdates .upButtons{display:flex;flex-wrap:wrap;gap:8px}
      #settings .dmUpdates .upButtons button,.dmUpdates .upButtons button{font:inherit;font-size:14px;line-height:1.4;border:1px solid #99b2d359;color:inherit;background:#8a9cb225;min-height:44px;white-space:normal;padding:10px 14px;border-radius:14px;flex:1 0 min(145px,100%);cursor:pointer}
      #settings .dmUpdates .upButtons .upPrimary,.dmUpdates .upButtons .upPrimary{background:#99ead9!important;color:#092f36!important;font-weight:700}
      .dmUpdates [hidden]{display:none!important}
      .dmUpdates button:disabled{opacity:.6;cursor:wait}
      [data-dm-new]::after{content:"";display:inline-block;flex:none;width:8px;height:8px;margin:0 4px;border-radius:50%;background:#6eead4;box-shadow:0 0 0 2px #153646}
    `;
    document.head.append(css);
    const storage = 'deckmonitor.update.';
    const read = key => { try{return localStorage.getItem(storage+key)}catch{return null} };
    const write = (key, value) => {
      try {localStorage.setItem(storage+key, String(value));}
      catch {notify(t('설정을 저장할 수 없어요','Could not save this setting'));}
    };
    const toggle = (key, label, initial) => {
      const row = el('label','');
      const input = el('input','', row);
      input.type = 'checkbox';
      input.id = 'updates-'+key;
      input.checked = (read(key) ?? String(initial)) === 'true';
      row.append(label);
      input.onchange = () => {write(key,input.checked); syncOptions();};
      return input;
    };
    el('b','DeckMonitor '+current);
    const box = el('div','');
    box.className = 'upStatus';
    const status = el('strong','',box);
    status.setAttribute('role','status');
    status.id = 'updateStatus';
    const last = el('small','',box);
    const actions = el('div','');
    actions.className = 'upButtons';
    const primary = el('button','',actions);
    primary.className = 'upPrimary';
    primary.id = 'updateAction';
    const release = el('button',t('GitHub 변경 내역','Release notes'),actions);
    const auto = toggle('auto',t('하루 한 번 자동 확인','Check daily'),true);
    const download = toggle('download',t('새 버전 자동 다운로드','Download automatically'),false);
    function syncOptions(){download.disabled=!auto.checked;download.parentElement.hidden=!auto.checked;}
    syncOptions();
    el('small',t('GitHub에서 정식 버전만 확인합니다.','Only stable GitHub releases are checked.')+' '+
       (mobile?t('자동 다운로드에는 모바일 데이터가 사용될 수 있습니다. 설치는 Android에서 직접 확인합니다.',
                  'Downloads may use mobile data. Android asks you to approve installation.'):
               t('설치할 때 앱을 다시 시작합니다. 편집한 내용을 먼저 저장하세요.',
                  'Installation restarts the app. Save your edits first.')));
    const messages = {
      network:t('GitHub에 연결할 수 없어요. 인터넷 연결을 확인하세요.','Cannot reach GitHub. Check your internet connection.'),
      rate:t('GitHub 요청 한도에 도달했어요. 잠시 후 다시 시도하세요.','GitHub request limit reached. Try again later.'),
      signature:t('배포 서명을 확인할 수 없어 업데이트를 중단했어요.','Update stopped. The release signature could not be verified.'),
      format:t('업데이트 정보를 확인할 수 없어요.','Could not verify the release information.'),
      integrity:t('파일 검증에 실패했어요. 설치하지 않았습니다.','File verification failed. Nothing was installed.'),
      loader:t('WebView2 파일이 달라요. GitHub에서 전체 ZIP을 받아 주세요.','The WebView2 loader changed. Download the full ZIP from GitHub.'),
      write:t('저장 공간과 폴더 쓰기 권한을 확인하세요.','Check free space and folder permissions.'),
      restore:t('복구가 필요해요. 앱 폴더의 .bak 백업을 확인하세요.','Recovery required. Check the .bak backup in the app folder.'),
      launch:t('설치를 시작할 수 없어요. GitHub 다운로드를 이용하세요.','Cannot start installation. Use the GitHub download.'),
      timer:t("취침 타이머를 취소한 뒤 설치하세요.","Cancel the sleep timer before installing."),
      stale:t('업데이트를 다시 확인하세요.','Check for updates again.'),
      busy:t('앱을 연 상태에서 잠시 후 다시 시도하세요.','Keep the app open and try again shortly.')
    };
    const checkText = t('지금 확인','Check now');
    const downloadText = t('다운로드','Download');
    const installText = mobile?t('설치','Install'):t('재시작하고 설치','Install and restart');
    const available = v => t('새 버전 ','Update available · ')+v;
    let busy = false, offer = null, next = 'check';
    function badge(on){for(const node of badges)node?.toggleAttribute('data-dm-new',on);}
    function paint(text,action,label){
      status.textContent=text;
      primary.textContent=label;
      next=action;
      const stamp=Number(read('last'));
      last.hidden=!stamp;
      if(stamp)last.textContent=t('마지막 확인 · ','Last checked · ')+new Date(stamp).toLocaleString();
    }
    function saved(){
      try{
        const v=JSON.parse(read('offer'));
        if(v?.current===current && /^\d+\.\d+\.\d+$/.test(v.version))return v.version;
      }catch{}
    }
    const old=saved();
    badge(!!old);
    paint(old?available(old):read('ok')===current?t('최신 버전입니다','Up to date'):t('새 버전을 확인하세요','Check for new releases'),'check',checkText);

    async function run(action, automatic=false){
      if(busy)return;
      busy=true;primary.disabled=release.disabled=true;
      try{
        if(action==='check'){
          paint(t('새 버전 확인 중…','Checking for updates…'),'check',checkText);
          write('attempt',Date.now());
          const result=await request(mobile,'check');
          if(!result||!['available','current'].includes(result.state))throw 'format';
          offer=result.state==='available'?result:null;
          write('last',Date.now());write('ok',offer?'':current);
          write('offer',offer?JSON.stringify({version:offer.version,current}):'');
          badge(!!offer);
          if(!offer){paint(t('최신 버전입니다','Up to date'),'check',checkText);return;}
          const label=available(offer.version)+' · '+(offer.size/1048576).toFixed(1)+' MB';
          paint(label,'download',downloadText);
          if(automatic&&auto.checked&&!panel.getClientRects().length)notify(label+t(' · 설정 → 업데이트',' · Settings → Updates'));
          if(!automatic||!auto.checked||!download.checked)return;
          action='download';
        }
        if(action==='download'){
          paint(t('다운로드 및 검증 중…','Downloading and verifying…'),'download',downloadText);
          const result=await request(mobile,'download',offer.version);
          if(result?.state!=='ready'||result.version!==offer.version)throw 'integrity';
          paint(offer.version+t(' 설치 준비 완료',' ready to install'),'install',installText);
        }else if(action==='install'){
          if(!mobile&&!confirm(t('앱을 다시 시작합니다. 편집한 내용을 저장했나요?','The app will restart. Have you saved your edits?')))return;
          const result=await request(mobile,'install',offer.version);
          if(result?.state==='permission'){
            paint(t('이 앱의 설치를 허용한 뒤 돌아와서 설치를 다시 누르세요.','Allow installs from this app, return and tap Install again.'),'install',installText);
          }else if(result?.state==='installer'){
            paint(t('Android 설치 화면에서 확인하세요.','Confirm in the Android installer.'),'install',installText);
          }else if(result?.state==='restarting'){
            paint(t('다시 시작하는 중…','Restarting…'),'install',installText);
          }else throw 'launch';
        }
      }catch(e){
        const retry=action==='install'&&['busy','write','timer'].includes(e);
        paint(messages[e]||messages.network,retry?'install':'check',retry?installText:t('다시 확인','Check again'));
      }finally{busy=false;primary.disabled=release.disabled=false;}
    }
    primary.onclick=()=>run(next);
    release.onclick=()=>request(mobile,'releases').catch(()=>notify(messages.network));
    function daily(){
      if(!auto.checked||document.hidden||busy||next!=='check')return;
      const elapsed=Date.now()-Number(read('attempt'));
      const wait=Number(read('last'))>=Number(read('attempt'))?day:3*3600000;
      if(elapsed>=0&&elapsed<wait)return;
      run('check',true);
    }
    setTimeout(daily,10000);
    setInterval(daily,15*60000);
    document.addEventListener('visibilitychange',daily);
    return panel;
  };
})();

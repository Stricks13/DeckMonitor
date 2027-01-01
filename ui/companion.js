// ui/companion.js — 모바일 연결(Companion Server) 설정 + 덱/테마 게시
(function () {
  'use strict';
  const invoke = window.__TAURI__?.core?.invoke;
  if (!invoke) return;
  const EMOJI = { steam:'🎮', discord:'💬', youtube:'▶️', chatgpt:'🤖', codex:'🧑‍💻', strata:'🌌',
    mute:'🔇', capture:'📸', files:'📁', down:'🔉', up:'🔊', dim:'🌙', calc:'🧮', sound:'🎚',
    prev:'⏮', next:'⏭', play:'⏯', cpu:'🧠', ram:'💾', gpu:'🎛' };
  const SENSOR_KEY = { cpu:'cpu.usage', ram:'ram.usage', gpu:'gpu.usage', gputemp:'gpu.temp' };
  let fileRevision=0;
  function buildPublish() {
    const actions = {};
    const folders = window.companionFolders().map(({id:profile,name,ids:defaults}) => {
      const saved = window.ButtonStore?.read(profile);
      const ids = saved?.ids || defaults;
      const meta = saved?.meta || {};
      let macros={};
      try{macros=JSON.parse(localStorage.getItem("touchdeck-macros-v1-"+encodeURIComponent(profile)))||{}}catch{}
      const buttons = ids.map((id, i) => {
        const m = meta[i] || {};
        const view = window.Widgets?.resolve(id, m) || {};
        const buttonId = `${profile}:${i}:${id}`;
        const localOnly=!!m.relink || ['monitor','mixer','outputs','dim'].includes(view.action) || !!macros[i]?.length || !!(view.sensor&&!SENSOR_KEY[view.sensor]) || !(m.target?.key||view.action||view.sensor);
        if(!localOnly&&m.target?.key) actions[buttonId] = { targetKey: m.target.key };
        else if (!localOnly&&view.action) actions[buttonId] = { action: view.action };
        const sensor = view.sensor && SENSOR_KEY[view.sensor];
        return {
          id: buttonId, localOnly,
          stableId:ids.indexOf(id)===ids.lastIndexOf(id)?profile+":key:"+id:buttonId,
          label: view.title || (window.LABELS && LABELS[id]) || id,
          iconKey: m.icon || id, icon: EMOJI[id] || '▦',
          kind: sensor ? 'sensor' : 'launch',
          ...(sensor ? { sensor } : {}),
        };
      });
      return { id: profile, name, buttons };
    });
    const cs = getComputedStyle(document.body);
    const accent = cs.getPropertyValue('--sk-pop').trim() || cs.getPropertyValue('--glow').trim() || '#63e6d8';
    return {
      deck: { revision: Date.now(), folders },
      theme: { revision: Date.now(), wall:localStorage.getItem('touchdeck-bg-kind')==='solid'?
        {kind:'solid',color:localStorage.getItem('touchdeck-bg-color')||'#0b1026'}:{kind:'file',revision:fileRevision},
        name: document.body.dataset.mood || 'aqua', colors: { accent, accent2: cs.getPropertyValue('--lit').trim() || '#57b8ff' } },
      actions,
    };
  }
  let publishTimer = null;
  function publish() {
    clearTimeout(publishTimer);
    publishTimer = setTimeout(() => invoke('companion_publish', buildPublish()).catch(() => {}), 300);
  }

  document.addEventListener('DOMContentLoaded', () => {
    let status=null, expiry, revision=0;
    publish();
    window.addEventListener("wall-kind",publish);
    window.addEventListener("deckmonitor-background-file",()=>{fileRevision++;publish()});
    window.addEventListener("deck-changed",publish);window.addEventListener("home-skin",publish);
    new MutationObserver(publish).observe(document.body,{attributes:true,attributeFilter:["data-mood","data-skin"]});

    document.getElementById('settings')?.addEventListener('close', publish);

    const panel = window.PrefHub?.panel('mobile');
    if (!panel) return;
    const section = document.createElement('div');
    section.id='compSection';
    section.innerHTML = `
      <h3>${tdText('모바일 연결')}</h3>
      <button type="button" id="compPair" disabled>${tdText('QR 연결 준비 중…')}</button>
      <div id="compStatus" role="status">${tdText('서버 상태 확인 중')}</div>
      <div id="compError" role="alert"></div>
      <button id="retryConfig" type="button" hidden>${tdEnglish?'Retry saving with server off':'서버를 끈 채 다시 저장'}</button>
      <div class="compControls">
        <button type="button" id="compToggle" role="switch" disabled>${tdText('모바일 연결 서버')}</button>
        <label>${tdText('포트')} <input id="compPort" type="number" min="1024" max="65535" value="47821"></label>
      </div>
      <label class="compLegacy"><input type="checkbox" id="compLegacy"> ${tdText('구버전 호환 (암호화 없음 · 개인망 전용)')}</label>
      <div id="compDevices"></div>`;
    panel.prepend(section);
    const displayConnection=window.mountConnectionTools(section,invoke);
    const modal=document.createElement('dialog');
    modal.id='compQr';
    modal.setAttribute('aria-labelledby','compQrTitle');
    modal.innerHTML=`<div class="compQrHeader"><strong id="compQrTitle">${tdText('모바일 연결')}</strong><button type="button" id="compClose">${tdText('닫기')}</button></div>
      <p>${tdText('같은 네트워크에서 DeckMonitor 앱으로 스캔하세요.')}</p>
      <canvas id="compQrCanvas" aria-label="${tdText('일회용 연결 QR 코드')}" ></canvas>
      <div id="compQrInfo"></div><div id="compTime"></div>`;
    document.body.append(modal);
    const $ = id => document.getElementById(id);
    const canvas=$('compQrCanvas');
    const settings=$('settings');
    // Keep every QR module an integer number of physical pixels wide.
    function sizeQr(){
      const modules=canvas.width/8;
      if(!modules||!modal.open)return;
      const limit=Math.min(390,innerWidth*.80,innerHeight*.96-(innerHeight<=510?143:180));
      const scale=window.devicePixelRatio||1;
      const pixels=Math.max(1,Math.floor(limit*scale/modules));
      canvas.style.width=(pixels*modules/scale)+'px';
    }
    window.addEventListener('resize',sizeQr);
    $('compClose').onclick=()=>modal.close();
    modal.onclose=()=>{
      clearInterval(expiry);
      canvas.width=canvas.height=0;
      $('compQrInfo').textContent='';
    };
    settings.addEventListener('close',()=>{revision++;modal.close();});
    function displayStatus(next){
        if(!next)throw Error(tdEnglish?'Unavailable':'상태 확인 불가');
        status=next;
        displayConnection(next);
        $('retryConfig').hidden=!status.error?.startsWith('연결 설정 저장 실패');
        $('compToggle').setAttribute('aria-checked', String(!!status.enabled));
        $('compToggle').textContent = status.enabled ? tdText('서버 끄기') : tdText('서버 켜기');
        if(document.activeElement!==$('compPort') && (!portEdited || status.enabled)) $('compPort').value=status.port;
        $('compPort').disabled=$('compLegacy').disabled=status.enabled;
        if(status.enabled) $('compLegacy').checked=!!status.legacy;
        $('compPair').textContent=status.running?tdText('새 기기 연결 QR 표시'):tdText('서버 켜고 QR 표시');
        if(!status.pairing && modal.open)modal.close();
        $('compStatus').textContent = status.error || (status.running
          ? `${status.legacy?tdText('평문'):'TLS'} · ${status.hosts?.[0] || 'IP 없음'} · ${tdText('연결된 기기')} ${status.connected}`
          : tdText('서버 꺼짐 · 신뢰하는 개인 네트워크에서만 켜세요.'));
        if(status.configReady===false){
          $('compStatus').textContent=(status.error||'')+(tdEnglish?' · Restore companion.json and restart. The original file is unchanged.':' · companion.json을 복구한 뒤 다시 시작하세요. 원본은 보존했습니다.');
        }
        const wrap = $('compDevices');
        wrap.innerHTML = status.devices?.length ? `<h4 style="margin:14px 0 6px">${tdText('연결된 기기')}</h4>` : '';
        for (const d of status.devices || []) {
          const row = document.createElement('div');
          row.className = 'prefRow';
          const label = document.createElement('span');
          label.textContent = `${d.name || tdText('모바일')}${d.connected ? tdText(' · 연결 중') : ''}`;
          const btn = document.createElement('button');
          btn.textContent = tdText('연결 해제');
          btn.onclick = async () => { if(!confirm(label.textContent+(tdEnglish?' · Remove access?':' · 이 기기의 등록을 해제할까요?')))return;await invoke('companion_revoke', { id: d.id }); refresh(); };
          const stamp=d.lastSeen?new Date(d.lastSeen).toLocaleString():'';
          label.append(document.createElement('br'),document.createTextNode('#'+d.id.slice(-8)+(stamp?' · '+stamp:'')));
          btn.textContent=tdEnglish?'Remove device':'등록 해제';
          row.append(label, btn);
          wrap.append(row);
          if(d.secure){
            const permissions=document.createElement('div');
            permissions.style.cssText='display:flex;flex-wrap:wrap;gap:12px;font-size:13px;padding:6px 0 14px';
            const inputs={};
            for(const [key,text] of [['foreground',tdText('활성 앱 이름 공유')],['power',tdText('잠금 · 절전 · 재시작 · 종료 · 취침 타이머 허용')]]){
              const field=document.createElement('label'), box=inputs[key]=document.createElement('input');
              box.type='checkbox'; box.checked=!!d[key];
              field.append(box,' '+text); permissions.append(field);
              box.onchange=async()=>{
                if(key==='power'&&box.checked&&!confirm(tdText('이 기기가 PC를 종료하거나 재시작할 수 있어요. 저장하지 않은 작업을 잃을 수 있습니다. 허용할까요?'))){box.checked=false;return;}
                await invoke('companion_permissions',{id:d.id,power:inputs.power.checked,foreground:inputs.foreground.checked});
                refresh();
              };
            }
            wrap.append(permissions);
          }
        }
    }
    let busy=false, portEdited=false;
    $('compPort').oninput=()=>{portEdited=true;};
    function lock(value){
      busy=value;
      value=value||status?.configReady===false;
      $('compPair').disabled=$('compToggle').disabled=value;
    }
    async function refresh(){
      if(busy)return;
      const ticket=++revision;
      try{
        const next=await invoke('companion_status');
        if(ticket!==revision)return;
        displayStatus(next);
        lock(false);
      }catch(e){
        if(ticket===revision) $('compStatus').textContent=tdText('서버 상태 확인 실패 · ')+String(e);
      }
    }
    async function updateServer(enabled){
      const port=Number($('compPort').value);
      if(enabled&&(!Number.isInteger(port)||port<1024||port>65535))
        throw Error(tdText('포트는 1024~65535 사이로 입력하세요.'));
      const result=await invoke('companion_set_enabled',{enabled,port:enabled?port:status.port,legacy:$('compLegacy').checked});
      portEdited=false;
      displayStatus(result);
      if(enabled&&!result.running)throw Error(result.error||tdText('서버를 시작할 수 없어요.'));
      publish();
    }
    function openQr(r){
      const rows=r.qrRows,n=rows.length,quiet=4,cell=8;
      const size=(n+quiet*2)*cell;
      canvas.width=canvas.height=size;
      const ctx=canvas.getContext('2d');
      ctx.fillStyle='#fff';ctx.fillRect(0,0,size,size);
      ctx.fillStyle='#000';
      rows.forEach((row,y)=>[...row].forEach((c,x)=>{
        if(c==='1')ctx.fillRect((x+quiet)*cell,(y+quiet)*cell,cell,cell);
      }));
      $('compQrInfo').textContent=`${r.payload.name} · ${r.payload.hosts[0]}:${r.payload.port}`;
      const deadline=Date.now()+r.expiresInSec*1000;
      const tick=()=>{
        const left=Math.ceil((deadline-Date.now())/1000);
        if(left<=0){modal.close();$('compError').textContent=tdText('QR이 만료됐어요. 새 QR을 표시해 주세요.');return;}
        $('compTime').textContent =tdEnglish?`Single use · ${left}s remaining`:`한 번만 사용 가능 · ${left}초 남음`;
      };
      modal.showModal();sizeQr();tick();expiry=setInterval(tick,1000);
    }
    async function act(pair){
      if(busy||!status)return;
      const ticket=++revision;
      lock(true);$('compError').textContent='';
      try{
        if(!pair||!status.running)await updateServer(pair||!status.enabled);
        if(pair&&ticket===revision){
          const result=await invoke('companion_pairing');
          if(ticket===revision&&settings.open)openQr(result);
        }
      }catch(e){$('compError').textContent=String(e?.message||e);}
      finally{lock(false);}
    }
    $('retryConfig').onclick=async()=>{
      try{await updateServer(false)}catch(e){$('compError').textContent=String(e)}
    };
    $('compToggle').onclick=()=>act(false);
    $('compPair').onclick=()=>act(true);
    $('pref-mobile').addEventListener('click',refresh);
    setInterval(()=>{if(section.getClientRects().length && status?.enabled)refresh()},3000);
    refresh();
  });
})();

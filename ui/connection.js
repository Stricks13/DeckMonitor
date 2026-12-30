// Opt in per Windows firewall profile. The absence of a DeckMonitor-created
// rule is not evidence of a blocked connection.
window.mountConnectionTools = (section,invoke) => {
  const t=(ko,en)=>tdEnglish?en:ko;
  const el=(parent,tag,label,id)=>{
    const n=document.createElement(tag);
    if(id)n.id=id;
    if(label)n.textContent=label;
    if(tag==='button')n.type='button';
    parent.append(n);
    return n;
  };
  let server,policy,busy=false,actionResult='none';
  const box=el(section,'details','','connectionTools');
  section.querySelector('#compDevices').before(box);
  el(box,'summary',t('연결 진단 · 방화벽','Connection diagnostics & firewall'));
  const snapshot=el(box,'p','','connectionState');
  const top=el(box,'div');
  top.className='connectionActions';
  const refresh=el(top,'button',t('다시 검사','Check again'),'checkNetwork');
  const copy=el(top,'button',t('진단 정보 복사','Copy diagnostics'),'copyNetwork');
  const feedback=el(box,'p','','networkMessage');
  feedback.setAttribute('role','status');
  const manual=el(box,'textarea','','networkReport');
  manual.readOnly=true;manual.hidden=true;manual.ariaLabel=copy.textContent;
  el(box,'p',t('IP·이름·인증 정보는 복사하지 않으며 자동 전송도 없습니다.',
    'Only anonymous connection details are copied. No addresses, names or credentials. Nothing is sent automatically.'));
  el(box,'p',t('연결이 잘되면 변경하지 마세요. 이 도구로 만든 규칙만 표시하므로 실제 차단 여부는 다를 수 있어요.',
    'Already connected? Leave these settings alone. Only rules created here are shown. Other firewall rules and Wi-Fi client isolation may still affect access.'));
  const valids=['matched','missing','stale','conflict'];
  const labels={
    matched:t('현재 앱과 포트 일치','App and port match'),
    missing:t('전용 규칙 없음','No managed rule'),
    stale:t('경로·포트 또는 범위 재확인 필요','App path, port or scope needs review'),
    conflict:t('같은 이름의 외부 규칙 · 변경 불가','Name conflict · cannot change')
  };
  const rows=[['private',2,t('개인 네트워크','Private network')],['public',4,t('공용 네트워크','Public network')]].map(([key,profile,title])=>{
    const row=el(box,'div');row.className='firewallRow';
    el(row,'strong',title);
    const state=el(row,'p');
    let ip;
    if(profile===4){
      el(row,'p',t('공용망은 모바일 IPv4 한 개만 허용해요. 앱의 연결 오류 화면에서 주소를 확인하세요. 다른 기기에 주소가 재할당될 수 있으니 사용 후 규칙을 제거하세요.',
        'Use the single Wi-Fi IPv4 shown on the mobile connection error screen. Remove the rule after use because addresses can be reassigned.'));
      ip=el(row,'input','','mobileIPv4');ip.maxLength=15;
      ip.placeholder=t('모바일 기기의 Wi-Fi IPv4','Mobile Wi-Fi IPv4');ip.ariaLabel=ip.placeholder;
      ip.autocomplete='off';ip.spellcheck=false;
    }
    const allow=el(row,'button','','allow-'+key);
    const remove=el(row,'button',t('규칙 제거','Remove rule'),'remove-'+key);
    const item={key,profile,title,state,ip,allow,remove};
    allow.onclick=()=>query('allow',item);
    remove.onclick=()=>query('remove',item);
    return item;
  });
  el(box,'p',t('같은 Wi-Fi에서도 게스트망은 기기 간 통신을 막을 수 있어요. 공유기 포트포워딩은 필요하지 않습니다.',
    'Some guest networks isolate devices even on the same Wi-Fi. Router port forwarding is not needed.'));
  function render(){
    if(!server)return;
    snapshot.textContent=[
      server.running?'TCP '+server.port+' · '+(server.legacy?t('구버전 호환 · 암호화 없음','Legacy · no encryption'):'TLS'):t('모바일 연결 서버 꺼짐','Server off'),
      'IPv4 × '+(server.hosts?.length||0),
      server.mdns?t('자동 검색 등록','Discovery registered'):t('자동 검색 미등록','Discovery not registered'),
      t('연결 ','Connected ')+(server.connected||0)
    ].join('  ·  ');
    for(const r of rows){
      const p=policy?.[r.key];
      r.state.textContent=p?[
        p.active?t('사용 중','Active'):t('비활성','Inactive'),
        !p.enabled?t('방화벽 꺼짐','Firewall off'):p.blocked?t('모든 인바운드 차단','All inbound blocked'):null,
        labels[p.rule],p.remote
      ].filter(Boolean).join(' · '):t('확인 전','Not checked');
      r.allow.textContent=r.profile===2?t('로컬 서브넷 허용','Allow local subnet'):t('지정 IP만 허용','Allow this IP only');
      if(p?.rule==='stale')r.allow.textContent=t('규칙 복구','Repair rule');
      r.allow.disabled=busy||!server.running||server.legacy||!p?.active||!p.enabled||p.blocked||p.rule==='conflict'||(p.rule==='matched'&&r.profile===2);
      r.remove.hidden=!['stale','matched'].includes(p?.rule);
      r.remove.disabled=busy;
      if(r.ip)r.ip.disabled=r.allow.disabled;
    }
    refresh.disabled=copy.disabled=busy;
  }
  function validIP(value){
    const parts=value.split('.'),[a,b]=parts.map(Number);
    return parts.length===4&&parts.every(v=>/^(0|[1-9]\d{0,2})$/.test(v)&&Number(v)<=255)&&
      (a===10||a===192&&b===168||a===172&&b>=16&&b<=31||a===169&&b===254);
  }
  async function query(action='check',row){
    if(busy||!server)return;
    const port=server.port;
    const address=action==='allow'&&row.ip?row.ip.value.trim():'';
    if(action!=='check'){
      if(row.profile===4&&action==='allow'&&!validIP(address)){
        feedback.textContent=t('모바일 기기의 사설 IPv4 주소를 입력하세요.','Enter the private IPv4 address of the mobile device.');
        row.ip.focus();return;
      }
      const scope=address||t('로컬 서브넷','Local subnet');
      const question=action==='remove'?t('DeckMonitor 전용 규칙을 제거할까요?','Remove the DeckMonitor rule?'):
        t('이 실행 파일의 인바운드 연결을 허용할까요?','Allow inbound connections for this executable?')+'\nTCP '+port+' · '+scope;
      if(!confirm(row.title+'\n'+question+'\n'+t('Windows 관리자 승인이 필요합니다.','Windows administrator approval required.')))return;
    }
    busy=true;render();manual.hidden=true;
    feedback.textContent=t('Windows 방화벽 확인 중…','Checking Windows Firewall…');
    try{
      const result=await invoke('companion_firewall',{action,profile:row?.profile||0,address,port});
      if(!result||result.port!==server.port||!rows.every(r=>valids.includes(result[r.key]?.rule)))throw Error();
      policy=result;actionResult=action;
      feedback.textContent=action==='check'?t('검사 완료 · 변경 없음','Checked · no changes'):
        action==='remove'?t('전용 규칙을 제거했어요.','Rule removed.'):t('규칙을 확인했어요. 모바일에서 다시 연결해 주세요.','Rule verified. Reconnect on your phone or tablet.');
    }catch(error){
      const cancelled=String(error)==='cancelled';
      actionResult=cancelled?'cancelled':'failed';
      if(!cancelled)policy=null;
      feedback.textContent=cancelled?t('관리자 승인을 취소했어요.','Administrator prompt cancelled.'):
        t('방화벽 상태를 확인하지 못했어요. 다시 검사하거나 Windows 보안에서 확인하세요.',
          'Cannot verify the firewall. Check again or review Windows Security.');
    }finally{busy=false;render();}
  }
  refresh.onclick=()=>query();
  box.ontoggle=()=>{if(box.open)query();else rows[1].ip.value=''};
  copy.onclick=async()=>{
    if(!server)return;
    const report=[
      'DeckMonitor Windows '+(/^\d+\.\d+\.\d+$/.test(server.version)?server.version:'unknown'),
      'Server '+(server.running?server.legacy?'legacy':'TLS':'off')+' '+(server.port===47821?'default-port':'custom-port'),
      'IPv4 count '+(server.hosts?.length||0)+' mDNS registered='+!!server.mdns+' config ready='+(server.configReady===true)+' online='+(Number(server.connected)||0),
      'Firewall '+actionResult,
      ...rows.map(r=>{
        const p=policy?.[r.key];
        return r.key+' '+(p?p.rule+' active='+!!p.active+' enabled='+!!p.enabled+' blockAll='+!!p.blocked:'unknown');
      }),
      ...(server.events||[]).filter(e=>/^[A-Z_]{2,30}$/.test(e.event)&&Number.isSafeInteger(e.seconds)).map(e=>'-'+e.seconds+'s '+e.event)
    ].join('\n');
    try{
      await navigator.clipboard.writeText(report);
      feedback.textContent=t('복사했어요. 피드백에 붙여 넣어 주세요.','Copied. Paste into your feedback.');
      manual.hidden=true;
    }catch{
      manual.value=report;manual.hidden=false;manual.select();
      feedback.textContent=t('선택된 내용을 Ctrl+C로 복사하세요.','Press Ctrl+C to copy the selected text.');
    }
  };
  return next=>{
    const changed=server&&(server.port!==next.port||server.running!==next.running||server.legacy!==next.legacy);
    server=next;
    if(changed){policy=null;manual.hidden=true;}
    render();
    if(box.open&&changed)query();
  };
};

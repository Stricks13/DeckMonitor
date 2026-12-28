window.mountFeedback = function (parent, mobile, t) {
  const address = 'stricks13@gmail.com';
  const box = document.createElement('div');
  box.className = 'dmFeedback';
  parent.append(box);
  const style = document.createElement('style');
  style.textContent = `
    .dmFeedback{display:grid;gap:12px;padding:14px 6px;line-height:1.55;overflow-wrap:anywhere}
    .dmFeedback strong{user-select:text;-webkit-user-select:text;font-size:17px}
    .dmFeedback small{font-size:14px;opacity:.85;white-space:normal}
    #settings .dmFeedback button,.dmFeedback button{min-height:46px;padding:10px 14px;border:1px solid #89dccc55;background:#69daca20;border-radius:14px;color:inherit;font-size:15px;text-align:left;white-space:normal}
    #settings .dmFeedback button:hover,.dmFeedback button:hover{background:#69daca38}
  `;
  document.head.append(style);
  const add = (tag, text) => {
    const el = document.createElement(tag);
    el.textContent = text;
    box.append(el);
    return el;
  };
  add('strong', address);
  add('small', t('유형을 선택하면 앱 버전과 운영체제가 포함된 메일 초안이 열립니다. 내용을 확인한 뒤 직접 보내세요.',
    'Choose a topic to open a draft with the app version and operating system. Review it before sending.'));
  const topics = [['오류 제보','Bug report'],['기능 제안','Feature request'],['일반 문의','General inquiry']];
  topics.forEach(([ko,en],index) => {
    const button = add('button', t(ko,en) + '  ↗');
    button.type = 'button';
    button.onclick = async () => {
      const subject = '[DeckMonitor][' + t(ko,en) + ']';
      try {
        if (mobile) {
          if (!window.DeckNative.composeFeedback(index, t(true,false))) throw Error();
        } else {
          await window.__TAURI__.core.invoke('compose_feedback', {index, korean:t(true,false)});
        }
        status.textContent = '';
      } catch {
        status.textContent = t('메일 앱을 열 수 없어요. 위 주소로 직접 보내 주세요. 제목은 ', 'No email app available. Use the address above and subject ') + subject;
      }
    };
    return button;
  });
  const status = add('small', '');
  status.setAttribute('role','status');
  add('small', t('오류 제보에는 재현 순서와 오류 문구를 적어 주세요. 스크린샷에서 QR 코드와 개인정보는 가려 주세요.',
    'For bugs, include the steps and error message. Hide QR codes and personal details in screenshots.'));
};

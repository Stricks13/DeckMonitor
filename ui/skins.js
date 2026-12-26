// This overlay never rewrites saved widgets, slots, wallpaper or key designs.
(() => {
  const key = 'dm.homeSkin';
  const options = {glass:'Glass',light:'Minimal Light',oled:'OLED Dark',original:tdEnglish?'Original':'이전 디자인'};
  function apply(id) {
    if (id === 'original') delete document.body.dataset.skin;
    else document.body.dataset.skin = id;
  }
  const saved = localStorage.getItem(key);
  const current = Object.hasOwn(options,saved) ? saved : 'glass';
  apply(current);
  document.addEventListener('DOMContentLoaded', () => {
    const row = document.createElement('div');
    row.id = 'skinPicker';
    const label = document.createElement('b');
    label.textContent = tdEnglish?'Button style · All layouts':'버튼 스타일 · 모든 레이아웃';
    row.append(label);
    for (const [id,name] of Object.entries(options)) {
      const btn = document.createElement('button');
      btn.dataset.choice = id;
      btn.textContent = name;
      btn.setAttribute('aria-pressed',String(id===current));
      btn.onclick = () => {
        localStorage.setItem(key,id);
        apply(id);
        window.dispatchEvent(new Event("home-skin"));
        for (const el of row.querySelectorAll('button')) el.setAttribute('aria-pressed',String(el===btn));
      };
      row.append(btn);
    }
    const slider = document.createElement('input');
    const out = document.createElement('output');
    const control = document.createElement('label');
    control.textContent = tdEnglish ? 'Default button transparency' : '기본 버튼 투명도';
    const storage = 'dm.keyTransparency';
    Object.assign(slider,{id:'keyTransparency',type:'range',min:0,max:100,value:localStorage.getItem(storage)||'0'});
    const blurLabel = document.createElement('label');
    const blurInput = document.createElement('input');
    const blurValue = document.createElement('output');
    blurLabel.textContent = tdEnglish ? 'Default button blur' : '기본 버튼 흐림';
    Object.assign(blurInput,{id:'keyBlur',type:'range',min:0,max:36,value:localStorage.getItem('dm.keyBlur') ?? '14'});
    blurLabel.append(blurInput,blurValue);
    const sync = () => {
      blurLabel.hidden = !document.body.dataset.skin;
      blurValue.textContent = blurInput.value+'px';
      document.body.style.setProperty('--factory-blur',blurValue.textContent);
      out.textContent = slider.value+'%';
      document.body.style.setProperty('--factory-alpha',String((100-slider.value)/100));
      control.hidden = !document.body.dataset.skin;
    };
    slider.oninput = () => {sync(); localStorage.setItem(storage,slider.value)};
    control.append(slider,out);
    blurInput.oninput = () => {sync(); localStorage.setItem('dm.keyBlur',blurInput.value)};
    const hint=document.createElement('small');
    hint.textContent=tdEnglish?'Individual button settings take priority over per-layout settings, then these defaults.':'개별 버튼 설정, 모드별 디자인, 공통 기본값 순으로 적용됩니다.';
    row.append(control,blurLabel,hint);
    sync();
    window.addEventListener('home-skin',sync);
    window.PrefHub.panel('design').prepend(row);
  });
})();

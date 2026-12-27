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
        for (const el of row.querySelectorAll('[data-choice]')) el.setAttribute('aria-pressed',String(el===btn));
      };
      row.append(btn);
    }
    const slider = document.createElement('input');
    const out = document.createElement('output');
    const control = document.createElement('label');
    control.textContent = tdEnglish ? 'Default button opacity' : '기본 버튼 불투명도';
    const storage = 'dm.keyTransparency';
    Object.assign(slider,{id:'keyTransparency',type:'range',min:0,max:100,value:100-Number(localStorage.getItem(storage)||0)});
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
      document.body.style.setProperty('--factory-alpha',String(slider.value/100));
      control.hidden = !document.body.dataset.skin;
    };
    slider.oninput = () => {sync(); localStorage.setItem(storage,100-slider.value)};
    control.append(slider,out);
    blurInput.oninput = () => {sync(); localStorage.setItem('dm.keyBlur',blurInput.value)};
    const hint=document.createElement('small');
    hint.textContent=tdEnglish?'Individual button settings take priority over per-layout settings, then these defaults.':'개별 버튼 설정, 모드별 디자인, 공통 기본값 순으로 적용됩니다.';
    row.append(control,blurLabel,hint);
    const preview=document.createElement('div');
    preview.className='materialDemo';
    preview.innerHTML='<strong>◈　Deck</strong><strong>♫　Media</strong>';
    const sample=document.createElement('button');
    sample.textContent=tdEnglish?'Preview wallpaper / checkerboard':'현재 배경 · 체크무늬 전환';
    const wall=document.createElement('canvas');
    wall.width=640;wall.height=96;wall.ariaHidden='true';preview.prepend(wall);
    sample.onclick=()=>{
      const useWall=preview.classList.toggle('wall');
      preview.classList.toggle('checks',!useWall);
      if(!useWall)return;
      const ctx=wall.getContext('2d');
      ctx.fillStyle=getComputedStyle(document.body).getPropertyValue('--solid-bg').trim()||'#152947';
      ctx.fillRect(0,0,640,96);
      const media=document.querySelector('#scene :is(canvas,video,img):not([hidden])');
      if(media&&!document.body.classList.contains('solid-bg')){
        const w=media.videoWidth||media.naturalWidth||media.width,h=media.videoHeight||media.naturalHeight||media.height;
        if(!w||!h)return;
        const scale=Math.max(640/w,96/h);
        ctx.drawImage(media,(640-w*scale)/2,(96-h*scale)/2,w*scale,h*scale);
      }
    };
    const source=document.createElement('select'),custom=document.createElement('input');
    source.id='accentSource';custom.type='color';
    const accentLabel=document.createElement('label');
    accentLabel.textContent=tdEnglish?'Accent source':'강조색 출처';
    for(const [v,k,en] of [['skin','스킨','Skin'],['theme','테마','Theme'],['custom','직접 지정','Custom']])source.add(new Option(tdEnglish?en:k,v));
    custom.ariaLabel=tdEnglish?'Custom accent':'강조색 직접 지정';
    accentLabel.append(source,custom);
    const accent=()=>{
      const s=document.body.style;
      custom.hidden=source.value!=='custom';
      s.removeProperty('--sk-pop');s.removeProperty('--sk-active');
      if(source.value!=='skin'){
        const color=source.value==='theme'?getComputedStyle(document.body).getPropertyValue('--glow').trim():custom.value;
        if(/^#[0-9a-f]{6}$/i.test(color)){
          s.setProperty('--sk-pop',color);
          const [r,g,b]=color.slice(1).match(/../g).map(x=>parseInt(x,16));
          s.setProperty('--sk-active',r*.299+g*.587+b*.114>148?'#10192a':'#fff');
        }
      }
    };
    source.onchange=custom.oninput=()=>{
      localStorage.setItem('dm.accentSource',source.value);localStorage.setItem('dm.customAccent',custom.value);
      window.dispatchEvent(new Event('home-skin'));
    };
    new MutationObserver(accent).observe(document.body,{attributes:true,attributeFilter:['data-mood']});
    const inheritance=document.createElement('button');
    const override=()=>document.body.classList.contains('dm-tile-alpha')||document.body.classList.contains('dm-tile-blur');
    const update=()=>{
      inheritance.hidden=!override();
      const {classList,style}=document.body;
      const alpha=classList.contains('dm-tile-alpha')?style.getPropertyValue('--dm-tile-alpha'):slider.value;
      const blur=classList.contains('dm-tile-blur')?style.getPropertyValue('--dm-tile-blur'):blurInput.value+'px';
      inheritance.textContent=(tdEnglish?'Layout · ':'레이아웃 · ')+alpha+'% / '+blur+(tdEnglish?' · Use defaults':' · 기본값 따르기');
    };
    inheritance.onclick=()=>{
      const key=window.ModeDesign.key, mode=document.body.dataset.layout||'classic';
      const data=JSON.parse(localStorage.getItem(key)||'{}');
      const cfg=data[mode]?.tile;
      if(cfg){
        delete cfg.alpha;delete cfg.blur;
        try{localStorage.setItem(key,JSON.stringify(data));window.ModeDesign.apply()}
        catch{toast(tdEnglish?'Could not save design':'디자인을 저장하지 못했어요')}
      }
    };
    new MutationObserver(update).observe(document.body,{attributes:true,attributeFilter:['class','data-layout','style']});update();
    row.append(inheritance,preview,sample,accentLabel);
    window.refreshSkin=()=>{
      slider.value=100-Number(localStorage.getItem(storage)||0);
      blurInput.value=localStorage.getItem('dm.keyBlur')??14;
      source.value=localStorage.getItem('dm.accentSource')||'skin';custom.value=localStorage.getItem('dm.customAccent')||'#79e9d5';
      const id=localStorage.getItem(key)||'glass';apply(Object.hasOwn(options,id)?id:'glass');
      for(const b of row.querySelectorAll('[data-choice]'))b.setAttribute('aria-pressed',String(b.dataset.choice===id));
      sync();accent();
    };
    window.refreshSkin();
    window.addEventListener('home-skin',accent);
    window.addEventListener('home-skin',sync);
    window.PrefHub.panel('design').prepend(row);
  });
})();

window.makeStylePanel = function (style, onChange) {
  const sec = document.createElement("section");
  sec.className = "appearance";
  let cur = { ...style };
  const emit = patch => {cur={...cur,...patch};onChange({...cur})};

  const row = (label, input) => {
    const r = document.createElement("div");
    r.className = "ap-row";
    const l = document.createElement("span");
    l.textContent = label;
    r.append(l, input);
    return r;
  };
  const bind = (el, key, cast) => {
    el.dataset.field = key;el.setAttribute("aria-label",key);
    el.addEventListener(el.type === "checkbox" ? "change" : "input", () =>
      emit({ [key]: cast ? cast(el) : el.value })
    );
    return el;
  };
  const range = (label, key, min, max, step, unit) => {
    const w = document.createElement("span");
    w.className = "ap-range";
    const r = bind(document.createElement("input"), key, el => +el.value);
    Object.assign(r, { type: "range", min, max, step });
    r.value = cur[key];
    const fill=()=>r.style.setProperty('--pos',100*(Number(r.value)-min)/(max-min)+'%');
    fill();r.addEventListener('input',fill);
    const v = document.createElement("b");
    const formatted=()=>unit==='vh'?Math.round(+r.value*innerHeight/100)+'px':r.value+unit;
    v.textContent = formatted();
    r.addEventListener("input", () => (v.textContent = formatted()));
    w.append(r, v);
    return row(label, w);
  };

  const skins = document.createElement("div");
  [tdText("크리스탈"),tdText("플랫"), tdText("유리"), tdText("플라스틱"),tdText("키캡"),"OLED"].forEach((t, i) => {
    const k = ["crystal","flat", "glass", "plastic","keycap","oled"][i];
    const b = bind(document.createElement("button"), "skin");
    b.type = "button";
    b.textContent = t;b.ariaLabel=t;
    if (cur.skin === k) b.classList.add("on");
    b.addEventListener("click", () => {
      skins.querySelectorAll("button").forEach(x => x.classList.toggle("on", x.dataset.value === k));
      emit({ skin: k });
    });
    b.dataset.value = k;
    skins.append(b);
  });
  sec.append(row(tdText("재질"), skins));

  const sw = document.createElement("div");
  ["#4f8cff", "#ff5d5d", "#2ecc71", "#f1c40f", "#9b59b6", "#ecf0f1"].forEach(c => {
    const b = bind(document.createElement("button"), "color");
    b.type = "button";
    b.className = "ap-swatch";
    b.style.background = c;b.ariaLabel=c;
    b.dataset.value = c;
    b.addEventListener("click", () => {cc.value=c;emit({ color: c })});
    sw.append(b);
  });
  const cc = bind(document.createElement("input"), "color");
  cc.type = "color";cc.value=cur.color;
  sw.append(cc);
  sec.append(row(tdText("색상"), sw));

  const ink = bind(document.createElement("input"), "ink");
  ink.type = "color";ink.value=cur.ink;
  sec.append(row(tdText("글자색"), ink));

  sec.append(
    range(tdText("투명도"), "alpha", 0, 100, 1, "%"),
    range(tdText("블러"), "blur", 0, 36, 1, "px"),
    range(tdText("아이콘 크기"), "scale", 3, 8, 0.25, "vh"),
    range(tdText("글자 크기"), "font", 1.4, 2.5, 0.05, "vh"),
    range(tdText("모서리"), "radius", 0, 6, 0.25, "vh"),
    range(tdText("입체감"), "depth", 0, 1, 0.05, "vh"),
    range(tdText("크기"), "size", 75, 100, 1, "%")
  );

  const hide = bind(document.createElement("input"), "hide");
  hide.type = "checkbox";hide.checked=!!cur.hide;
  sec.append(row(tdText("이름 숨김"), hide));

  return sec;
};
async function iconFromFile(file) {
  const ok = ['image/png', 'image/jpeg', 'image/webp'].includes(file.type);
  if (!ok) throw new Error(tdText('PNG, JPEG 또는 WebP 파일만 지원합니다.'));
  if (file.size > 5 * 1024 * 1024) throw new Error(tdText('파일 크기가 5MiB를 초과했습니다.'));
  let bmp;
  try {
    bmp = await createImageBitmap(file);
  } catch {
    throw new Error(tdText('손상되었거나 읽을 수 없는 이미지입니다.'));
  }
  try {
    const S = 128, s = Math.min(S / bmp.width, S / bmp.height);
    const w = Math.max(1, Math.round(bmp.width * s));
    const h = Math.max(1, Math.round(bmp.height * s));
    const c = new OffscreenCanvas(w, h), g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(bmp, 0, 0, w, h);
    return await new Promise((res, rej) =>
      c.convertToBlob({ type: 'image/png' }).then(
        b => { const r = new FileReader();
          r.onload = () => res(r.result);
          r.onerror = () => rej(new Error(tdText('PNG 변환에 실패했습니다.')));
          r.readAsDataURL(b); },
        () => rej(new Error(tdText('PNG 변환에 실패했습니다.')))));
  } finally { bmp.close(); }
}

const visualDefaults={color:'#4571a4',ink:'#fffaf0',alpha:0,blur:12,scale:5.3,font:1.85,radius:2.4,depth:.55,size:100,hide:false};
function copyAppearance(style,previous,selected){
  const {image,symbol,cover,...visual}=style;
  if(selected)return {...style};
  if(previous?.image){visual.image=previous.image;visual.cover=!!previous.cover;}
  if(previous?.symbol)visual.symbol=previous.symbol;
  return visual;
}
function applyAppearance(btn,style,skin){
  const s={...visualDefaults,blur:skin==='flat'?26:12,...style};
  btn.dataset.finish=['crystal','plastic','glass','flat','keycap','oled'].includes(s.skin)?s.skin:skin;
  btn.classList.add('designed');
  btn.classList.toggle('fadedSurface',s.alpha>0);
  btn.classList.toggle('factoryFinish',!Object.keys(style).length);
  const set=(key,v)=>btn.style.setProperty('--'+key,v);
  set('ink',s.ink);set('tint',s.color);set('surface',String(1-s.alpha/100));set('frost',s.blur+'px');
  for(const k of ['scale','font','radius','depth'])set(k,s[k]+'vh');
  set('size',s.size+'%');set('factor',String(s.size/100));
  btn.classList.toggle('imageCover',!!s.image&&!!s.cover);
  if(btn.firstElementChild?.classList.contains('sensor')){btn.classList.remove('imageCover')}
  else if(s.image?.startsWith('data:image/png;base64,')){
    const img=new Image();img.alt='';img.src=s.image;btn.firstElementChild.replaceWith(img);
  }else if(s.symbol&&Object.hasOwn(icons,s.symbol)){
    btn.firstElementChild.outerHTML=icon(s.symbol);
  }
  btn.lastElementChild.hidden=!!s.hide;
  btn.setAttribute('aria-label',btn.lastElementChild.textContent);
}
function editAppearance({style,name,meter,symbol,source,skin,gap,commit}){
  const dlg=document.createElement('dialog');dlg.id='visualEditor';
  dlg.innerHTML=tdText(`<h2>버튼 디자인</h2><div class="visualBody">
    <div class="visualLeft"><div class="sampleBox"><button class="sample" type="button"></button></div>
    <div class="looks"></div><select aria-label="아이콘"></select>
    <input type="file" hidden accept="image/png,image/jpeg,image/webp">
    <button class="pickIcon">내 이미지 선택</button><small>PNG · JPG · WebP  /  최대 5 MiB</small>
    <label class="coverOption"><input type="checkbox"> 이미지로 버튼 채우기</label><button class="resetLook">디자인 초기화</button></div>
    <div class="visualRight"></div></div>
    <output></output><div class="visualEnd"><label><input type="checkbox"> 같은 영역 전체에 적용</label>
    <button class="cancelLook">취소</button><button class="applyLook">편집에 반영</button></div>`);
  const q=s=>dlg.querySelector(s), sample=q('.sample'),pick=q('select'),file=q('[type=file]');
  const start={...visualDefaults,skin,blur:skin==='flat'?26:12};
  let draft={...start,...style},panel,reset=false;
  if(draft.skin==='auto')draft.skin=skin;
  const info=q('output');
  function preview(){
    sample.innerHTML=icon(symbol)+'<span></span>';
    sample.lastChild.textContent=name;
    if(source?.startsWith('data:image/png;base64,')){
      const img=new Image();img.alt='';img.src=source;sample.firstChild.replaceWith(img);
    }
    if(meter)sample.firstChild.replaceWith(meter.cloneNode(true));
    applyAppearance(sample,draft,skin);
    q('.coverOption').hidden=!draft.image;
    q('.coverOption input').checked=!!draft.cover;
    pick.value=draft.image?'image':draft.symbol||'';
  }
  function redraw(){
    panel=makeStylePanel(draft,s=>{draft={...draft,...s};reset=false;preview()});
    q('.visualRight').replaceChildren(panel);
    if(gap!==undefined){
      const row=document.createElement('label');row.className='ap-row';
      row.innerHTML=tdText('<span>전체 간격</span><span class="ap-range"><input aria-label="전체 간격" type="range" min="0.6" max="3" step="0.2"><b></b></span>');
      const r=row.querySelector('input');
      r.value=gap;
      r.oninput=()=>{
        gap=+r.value;r.style.setProperty('--pos',100*(gap-.6)/2.4+'%');
        row.querySelector('b').textContent=Math.round(gap*innerHeight/100)+'px';
      };
      r.oninput();
      panel.append(row);
    }
    preview();
  }
  const looks=[
    [tdText('미드나잇'),'crystal','#668fcb','#eff6ff',18],
    [tdText('샴페인'),'glass','#d8a566','#fff5d9',15],
    [tdText('오로라'),'crystal','#34e7bc','#baffef',12],
    [tdText('흑연'),'plastic','#383e52','#f3f3ff',0],
    [tdText('물리 키캡'),'keycap','#182332',getComputedStyle(document.body).getPropertyValue('--glow').trim()||'#a7f4ec',5],
    ['OLED','oled','#090c15','#98dcff',0]
  ];
  for(const [label,skin,color,ink,blur] of looks){
    const b=document.createElement('button');
    b.textContent=label;b.style.setProperty('--chip',color);
    b.onclick=()=>{draft={...draft,skin,color,ink,blur,depth:skin==='keycap'?.92:.4};reset=false;redraw()};
    q('.looks').append(b);
  }
  pick.add(new Option(tdText('기본 아이콘'),''));
  for(const k of Object.keys(LABELS))if(Object.hasOwn(icons,k))pick.add(new Option(LABELS[k],k));
  const custom=new Option(tdText('내 이미지'),'image');custom.disabled=true;pick.add(custom);
  q('.coverOption input').onchange=e=>{
    draft.cover=e.target.checked;reset=false;redraw();
  };
  pick.onchange=()=>{delete draft.cover;delete draft.image;draft.symbol=pick.value;reset=false;redraw()};
  q('.pickIcon').onclick=()=>file.click();
  file.onchange=async()=>{
    const f=file.files[0];if(!f)return;
    file.value='';dlg.inert=true;
    try{draft.image=await iconFromFile(f);delete draft.symbol;reset=false;redraw();info.textContent=''}
    catch(e){info.textContent=e.message}finally{dlg.inert=false}
  };
  q('.resetLook').onclick=()=>{draft={...start};reset=true;redraw()};
  q('.cancelLook').onclick=()=>dlg.close();
  q('.applyLook').onclick=()=>{commit(reset?{}:draft,q('.visualEnd input').checked,gap);dlg.close()};
  dlg.onclose=()=>dlg.remove();
  document.body.append(dlg);redraw();dlg.showModal();
}

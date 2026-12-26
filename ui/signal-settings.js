const SignalSettings=(()=>{
 let edit;
 function mount(panel,show){
   // Append a section instead of replacing the panel's innerHTML:
   // the design tab already holds home-edit/theme/reset controls,
   // and wiping them removed those entries from settings entirely.
   const section=document.createElement('div');
   section.id='signalOptions';
   section.innerHTML=tdText(`
    <div class="clearBars">
     <label>하단 독 투명하게<input type="checkbox" id="clearDock"></label>
     <label>재생바 투명하게<input type="checkbox" id="clearMedia"></label>
    </div>
    <label>센서<select id="signalKey"></select></label>
    <div id="artModes"><button data-mode="value">숫자</button><button data-mode="ring">원형 게이지</button><button data-mode="line">실시간 그래프</button></div>
    <div id="signalPreview"><i class="sensorArt"></i><strong></strong><small>미리보기</small></div>
    <label>기본 색상<input type="color" id="normalColor"></label>
    <div id="heatRules">
     <label>온도에 따라 색상 변경<input id="heatAuto" type="checkbox"></label>
     <div class="thresholds">
      <label>주의<input type="number" id="warmAt" min="0" max="149">°C<input type="color" id="warmColor" aria-label="주의 색상"></label>
      <label>높음<input type="number" id="hotAt" min="1" max="150">°C<input type="color" id="hotColor" aria-label="높음 색상"></label>
     </div>
    </div>
    <div id="signalMsg" role="status">변경 즉시 저장됩니다.</div>
    <button id="resetSignal">선택한 센서 기본값 복원</button>`);
   panel.append(section);
   for(const key of ['clearDock','clearMedia']){
     const input=$(key),storage='touchdeck-'+key;
     input.checked=localStorage.getItem(storage)!=='off';
     const apply=()=>document.body.classList.toggle(key,input.checked);
     input.onchange=()=>{localStorage.setItem(storage,input.checked?'on':'off');apply()};
     apply();
   }
   const pick=$('signalKey'),buttons=[...panel.querySelectorAll('[data-mode]')];
   for(const [id,name] of Object.entries(SENSORS))pick.add(new Option(name,id));
   let mode;
   const fields={low:'warmAt',high:'hotAt',normal:'normalColor',warm:'warmColor',hot:'hotColor'};
   function render(){
     const id=pick.value,p=SensorPrefs.get(id),temp=['cputemp','gputemp'].includes(id);
     mode=p.mode;
     for(const b of buttons)b.setAttribute('aria-pressed',String(b.dataset.mode===mode));
     $('heatRules').hidden=!temp;
     $('heatAuto').checked=p.auto;
     for(const [key,input] of Object.entries(fields))$(input).value=p[key];
     for(const input of panel.querySelectorAll('.thresholds input'))input.disabled=!p.auto;
     const preview=$('signalPreview');
     const demo=temp?74:62;
     preview.style.color=SensorPrefs.color(id,demo,p);
     preview.querySelector('strong').textContent=metricText(id,{[id]:demo});
     preview.dataset.signal=mode;
     SensorArt.draw(preview.firstChild,mode,[.15,.27,.25,.4,.59,.52,.73,.57,demo/100]);
     $('signalMsg').textContent=tdText('변경 즉시 저장됩니다.');
   }
   function save(){
     const p={mode,auto:$('heatAuto').checked};
     for(const [key,input] of Object.entries(fields))p[key]=$(input).type==='number'?$(input).valueAsNumber:$(input).value;
     if(!SensorPrefs.set(pick.value,p)){
       $('signalMsg').textContent=tdText('0~150°C 범위에서 주의 온도를 높음보다 낮게 입력하세요.');return;
     }
     render();
   }
   for(const b of buttons)b.onclick=()=>{mode=b.dataset.mode;save()};
   for(const key of [...Object.values(fields),'heatAuto'])$(key).onchange=save;
   pick.onchange=render;
   $('resetSignal').onclick=()=>{SensorPrefs.reset(pick.value);render()};
   edit=id=>{pick.value=id;render();show()};
   $('pref-design').addEventListener('click',render);
   render();
 }
 return {mount,open:id=>edit(id)};
})();

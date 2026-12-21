const MonitorPanel=(()=>{
  let dlg=null;
  const groups=[
    {title:tdText('CPU · 메모리'),ids:['cpu','ram','ramfree','cpuclock','cputemp','cpupower']},
    {title:tdText('그래픽'),ids:['gpu','compute','gputemp','vram','vrampercent','gpuclock','fan']},
    {title:tdText('저장장치 · 네트워크'),ids:['diskread','diskwrite','netin','netout']}
  ];
  const valueEls={};

  function paintEmpty(){for(const el of Object.values(valueEls))el.textContent='—'}
  function build(){
    if(dlg) return;
    dlg=document.createElement('div');
    dlg.id='monitorPanel';

    const cores=Object.keys(SENSORS).filter(k=>k.startsWith('core'));
    for(const g of [...groups,{title:tdText('논리 프로세서'),ids:cores}]){
      const h=document.createElement('h3'),grid=document.createElement('div');
      const isCore=g.ids===cores;
      grid.className='readings';
      grid.style.setProperty('--columns',isCore?6:g.ids.length);
      h.textContent=g.title;dlg.append(h,grid);
      const rows=g.ids.map(id=>{
        const div=document.createElement('div'),span=document.createElement('span'),strong=document.createElement('strong');
        div.className='reading';div.dataset.sensor=id;
        div.tabIndex=0;div.setAttribute('role','button');div.title=tdText('표시 방식과 색상 편집');
        div.onclick=()=>SignalSettings.open(id);
        div.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();div.click()}};span.textContent=SENSORS[id];strong.textContent='—';
        div.append(span,strong);valueEls[id]=strong;return div;
      });
      if(isCore)paginate(grid,rows,12);else grid.append(...rows);
    }
 }

  return{
    open(){build();paintEmpty();InlineDeck.open(tdText('상세 모니터링'),dlg);},
    visible(){return dlg&&dlg.isConnected;},
    paint(u){
      if(!dlg||!dlg.isConnected) return;
      Object.keys(valueEls).forEach(id=>{
        valueEls[id].textContent=metricText(id,u);
        SensorView.paint(valueEls[id].parentElement,id);
      });
    }
  };
})();
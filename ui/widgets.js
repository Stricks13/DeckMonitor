(function(global){
  'use strict';
  const keys=Object.freeze(Array.from({length:12},(_,i)=>'key'+i));
  const entries=[
    ['clock',tdText('시계'),'.clock',.054,.08,.37,.19],
    ['date',tdText('날짜'),'#date',.064,.275,.32,.065],
    ['cpu','CPU','#cpuGauge',.055,.446,.220,.17],
    ['ram','RAM','#ramGauge',.292,.446,.221,.17],
    ['media',tdText('재생바'),'footer',.055,.655,.389,.095],
    ['settings',tdText('설정'),'#options',.457,.658,.056,.089],
    ['profiles',tdText('하단 독'),'#profiles',.055,.805,.89,.161],
    ...keys.map((k,i)=>[k,'','#grid [data-index="'+i+'"]',.555+i%3*.134,.067+Math.floor(i/3)*.178,.122,.159])
  ];
  const map=fn=>Object.fromEntries(entries.map(([id,...rest])=>[id,fn(...rest)]));
  const preset=()=>({snap:false,items:map((label,selector,x,y,w,h)=>({x,y,w,h,hidden:false}))});
  // Scale the stock groups about their outside edges. Custom placements keep
  // their own centre, so an unrelated widget never jumps back to the preset.
  function scaledPreset(percent,landscape=false){
    const layout=preset(),s=percent/100;
    for(const [id,r] of Object.entries(layout.items)){
      let x=.054,y=.08;
      if(keys.includes(id)){x=.945;y=.42}
      else if(id==='profiles'){x=.5;y=.966}
      else if(!['clock','date'].includes(id)){x=.055;y=.79}
      r.x=x+(r.x-x)*s;r.y=y+(r.y-y)*s;r.w*=s;r.h*=s;
    }
    if(landscape){
      const r=layout.items, m=s/.8;
      const set=(k,x,y,w,h)=>Object.assign(r[k],{x,y,w,h});
      set('clock',.058,.087,.335*m,.15*m);
      set('date',.062,.09+.15*m,.34*m,.062*m);
      set('cpu',.058,.81-.215*m,.15*m,.103*m);
      set('ram',.058+.158*m,.81-.215*m,.15*m,.103*m);
      set('media',.058,.81-.089*m,.255*m,.075*m);
      set('settings',.058+.265*m,.81-.086*m,.043*m,.069*m);
      set('profiles',.5-.34*m,.958-.102*m,.68*m,.102*m);
      keys.forEach((k,i)=>set(k,.934-(3-i%3)*.098*m,.418+(Math.floor(i/3)-2)*.151*m,.086*m,.131*m));
    }
    return layout;
  }
  function setDensity(layout,percent){
    if(![70,75,80,85,90,95,100].includes(percent))return;
    const old=layout.density||100,ratio=percent/old;
    const before=scaledPreset(old,layout.design?.landscape).items,after=scaledPreset(percent,layout.design?.landscape).items;
    for(const [id,r] of Object.entries(layout.items)){

      if(before[id]&&['x','y','w','h'].every(k=>Math.abs(before[id][k]-r[k])<1e-7)){
        layout.items[id]={...after[id],hidden:r.hidden};
      }else{
        for(const [pos,dim] of [['x','w'],['y','h']]){
          const size=Math.min(1,r[dim]*ratio);
          r[pos]=Math.max(0,Math.min(1-size,r[pos]+(r[dim]-size)/2));
          r[dim]=size;
        }
      }
    }
    layout.density=percent;
  }
  const extras=Object.freeze(['meter','world','memo'].flatMap(kind=>Array.from({length:8},(_,i)=>kind+i)));
  const added=new Map();
  function sync(items){
    for(const [id,node] of added)if(!items[id]){node.remove();added.delete(id)}
    for(const id of extras){
      if(!items[id]||added.has(id))continue;
      const gauge=id.startsWith('meter');
      const node=document.createElement(gauge?'button':'div');
      node.id='extra-'+id;node.dataset.arrange=id;
      node.className='extra '+(gauge?'gauge':id.startsWith('world')?'world':'memo');
      if(gauge){
        node.innerHTML='<span class="metricName"></span><div data-meter="gpu"><strong class="value">—</strong></div>';
        node.onclick=()=>invoke('cpu');
      }else node.innerHTML='<small></small><strong></strong>';
      document.body.append(node);added.set(id,node);
    }
  }
  const nodes=()=>({...map((label,selector)=>document.querySelector(selector)),...Object.fromEntries(added)});
  // Legacy sensor ids implicitly launch Task Manager unless a file is bound.
  function resolve(id,m={}){
    const legacy=isSensor(id);
    const sensor=m.display==='icon'?null:isSensor(m.display)?m.display:legacy&&!m.target?id:null;
    const action=m.target||m.noTap?null:legacy?'cpu':id;
    const tap=m.target?.label||(m.noTap?tdText('동작 없음'):action==='cpu'?tdText('작업 관리자'):LABELS[action]);
    const caption=sensor?'sensorName':'name';
    const label=sensor?LABELS[sensor]:m.noTap?LABELS[id]:tap;
    const title=m[caption]||(sensor&&legacy&&!m.display?m.name:null)||label;
    return {sensor,action,target:m.target,tap,label,caption,title};
  }
  global.Widgets=Object.freeze({keys,extras,sync,count:keys.length,ids:Object.freeze(entries.map(e=>e[0])),
    names:Object.freeze({...map(label=>label),dock:tdText('버튼 전체')}),nodes,preset,scaledPreset,setDensity,resolve});
})(window);

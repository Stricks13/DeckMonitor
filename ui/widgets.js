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
    ['profiles',tdText('하단 독'),'#profiles',.055,.827,.89,.161],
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
      else if(id==='profiles'){x=.5;y=.988}
      else if(!['clock','date'].includes(id)){x=.055;y=.79}
      r.x=x+(r.x-x)*s;r.y=y+(r.y-y)*s;r.w*=s;r.h*=s;
    }
    // Preserve the minimum target sizes in the stock wide composition.
    for(const id of ['date','media','settings']){
      const r=layout.items[id];
      r.h=Math.max(r.h,.064);r.w=Math.max(r.w,.04);
    }
    if(landscape){
      const r=layout.items, m=s/.8;
      const set=(k,x,y,w,h)=>Object.assign(r[k],{x,y,w,h});
      set('clock',.058,.087,.335*m,.15*m);
      set('date',.062,.09+.15*m,.34*m,Math.max(.064,.062*m));
      set('cpu',.058,.81-.215*m,.15*m,.103*m);
      set('ram',.058+.158*m,.81-.215*m,.15*m,.103*m);
      set('media',.058,.81-.089*m,.255*m,.075*m);
      set('settings',.058+.265*m,.81-.086*m,Math.max(.04,.043*m),Math.max(.064,.069*m));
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
  // One auto layout for both the live screen and the classic editor. Once a
  // size has been customized its saved slots win, including the dock.
  function stacked(source,bucket,width,height){
    const short=bucket==='short',items=structuredClone(source);
    const put=(id,x,y,w,h)=>items[id]={x,y,w,h,hidden:!!source[id]?.hidden};
    const margin=short ? .04:.05,gap=short ? .011:.018,span=1-margin*2;
    const top=Math.min(.14,56/height),bottom=1-Math.min(.02,8/height);
    const space=bottom-top, gutter=Math.min(.012,5/height);
    const dock=bottom-space*.115,media=dock-gutter-space*.10;
    const head=top+space*(short ? .23:.19);
    const keyCols=short?6:3,keyRows=keys.length/keyCols;
    const cards=[...extras.filter(id=>source[id]&&!source[id].hidden),'ram','cpu'];
    const cols=cards.length<=3?3:short?6:4;
    const rows=Math.ceil(cards.length/cols);
    const cardUnit=Math.min(space*.112,(media-head)/(rows+keyRows*1.18));
    const grid=head+cardUnit*rows;
    const keyUnit=(media-grid)/keyRows;
    const clockH=(head-top)*.65;
    put('clock',margin,top,.69,clockH);
    put('date',margin,top+clockH,.73,head-top-clockH-gutter);
    const gear=Math.min(48,width*.15,(head-top-gutter)*height);
    put('settings',1-margin-gear/width,top,gear/width,gear/height);
    const row=(id,i,count,y,unit)=>{
      const w=(span-(count-1)*gap)/count;
      put(id,margin+i%count*(w+gap),y+Math.floor(i/count)*unit,w,unit-Math.min(gutter,unit*.09));
    };
    cards.forEach((k,i)=>row(k,i+(cards.length===2?1:0),cols,head,cardUnit));
    keys.forEach((k,i)=>row(k,i,keyCols,grid,keyUnit));
    put('media',margin,media,span,dock-media-gutter);
    put('profiles',margin,dock,span,bottom-dock);
    return items;
  }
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
    names:Object.freeze({...map(label=>label),dock:tdText('버튼 전체')}),nodes,preset,stacked,scaledPreset,setDensity,resolve});
})(window);

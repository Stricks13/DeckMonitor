const SensorArt=(()=>{
  const NS='http://www.w3.org/2000/svg';

  function clear(host){
    while(host.firstChild) host.removeChild(host.firstChild);
  }

  function draw(host,mode,series){
    clear(host);
    if(mode==='value') return;

    if(mode==='ring'){
      const svg=document.createElementNS(NS,'svg');
      svg.setAttribute('width','36');
      svg.setAttribute('height','36');
      svg.setAttribute('viewBox','0 0 36 36');
      svg.style.display='block';

      const track=document.createElementNS(NS,'circle');
      track.setAttribute('cx','18');
      track.setAttribute('cy','18');
      track.setAttribute('r','15.9155');
      track.setAttribute('fill','none');
      track.setAttribute('stroke','currentColor');
      track.setAttribute('stroke-opacity','0.2');
      track.setAttribute('stroke-width','2');
      svg.appendChild(track);

      const circumference=2*Math.PI*15.9155;
      const val=series.at(-1)??0;
      const progress=document.createElementNS(NS,'circle');
      progress.setAttribute('cx','18');
      progress.setAttribute('cy','18');
      progress.setAttribute('r','15.9155');
      progress.setAttribute('fill','none');
      progress.setAttribute('stroke','currentColor');
      progress.setAttribute('stroke-width','2');
      progress.setAttribute('stroke-dasharray',String(circumference));
      progress.setAttribute('stroke-dashoffset',String(circumference*(1-val)));
      progress.setAttribute('transform','rotate(-90 18 18)');
      svg.appendChild(progress);

      host.appendChild(svg);
    } else if(mode==='line'){
      const w=96,h=28;
      const svg=document.createElementNS(NS,'svg');
      svg.setAttribute('width',String(w));
      svg.setAttribute('height',String(h));
      svg.setAttribute('viewBox','0 0 '+w+' '+h);
      svg.setAttribute('preserveAspectRatio','none');
      svg.style.display='block';

      const n=series.length;
      if(n===0){host.appendChild(svg);return;}

      let lastX=null,lastY=null;
      let segments=[];
      let currentSeg=[];

      for(let i=0;i<n;i++){
        if(series[i]!==null&&series[i]!==undefined){
          const x=(i/(n-1||1))*w;
          const y=h-series[i]*h;
          currentSeg.push({x,y});
          lastX=x;lastY=y;
        } else {
          if(currentSeg.length>0){segments.push(currentSeg);currentSeg=[];}
        }
      }
      if(currentSeg.length>0) segments.push(currentSeg);

      for(let s=0;s<segments.length;s++){
        const seg=segments[s];
        if(seg.length===1){
          const c=document.createElementNS(NS,'circle');
          c.setAttribute('cx',String(seg[0].x));
          c.setAttribute('cy',String(seg[0].y));
          c.setAttribute('r','2');
          c.setAttribute('fill','currentColor');
          svg.appendChild(c);
        } else {
          let d='M'+seg[0].x.toFixed(2)+' '+seg[0].y.toFixed(2);
          for(let j=1;j<seg.length;j++){
            d+=' L'+seg[j].x.toFixed(2)+' '+seg[j].y.toFixed(2);
          }
          const path=document.createElementNS(NS,'path');
          path.setAttribute('d',d);
          path.setAttribute('fill','none');
          path.setAttribute('stroke','currentColor');
          path.setAttribute('stroke-width','1.5');
          svg.appendChild(path);
        }
      }

      if(series.at(-1)!=null&&lastX!==null&&lastY!==null){
        const dot=document.createElementNS(NS,'circle');
        dot.setAttribute('cx',String(lastX));
        dot.setAttribute('cy',String(lastY));
        dot.setAttribute('r','2');
        dot.setAttribute('fill','currentColor');
        svg.appendChild(dot);
      }

      host.appendChild(svg);
    }
  }

  return {draw};
})();
const SensorPrefs = (() => {
  const KEY = 'touchdeck-art-v1';

  const DEFAULTS = {
    mode: 'ring',
    low: 65,
    high: 85,
    normal: '#93ede8',
    warm: '#ffc476',
    hot: '#ff817b',
    auto: true
  };

  const MODE_DEFAULTS = {
    ring: ['cpu', 'ram', 'gpu'],
    line: ['netin', 'netout', 'diskread', 'diskwrite']
  };

  const AUTO_IDS = new Set(['cputemp', 'gputemp']);

  const VALID_MODES = new Set(['ring', 'line', 'value']);

  function load() {
    try {
      const entries=JSON.parse(localStorage.getItem(KEY));
      return entries&&typeof entries==='object'&&!Array.isArray(entries)?entries:{};
    } catch {
      return {};
    }
  }

  function save(data) {
    localStorage.setItem(KEY, JSON.stringify(data));
  }

  function isValidHex(c) {
    return typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c);
  }

  function isFiniteNum(n) {
    return typeof n === 'number' && Number.isFinite(n);
  }

  function validate(p) {
    if (!p || typeof p !== 'object') return null;
    const result = {};

    if (p.mode !== undefined) {
      if (!VALID_MODES.has(p.mode)) return null;
      result.mode = p.mode;
    }

    if (p.low !== undefined) {
      if (!isFiniteNum(p.low) || p.low < 0) return null;
      result.low = p.low;
    }

    if (p.high !== undefined) {
      if (!isFiniteNum(p.high) || p.high > 150) return null;
      result.high = p.high;
    }

    if (p.normal !== undefined) {
      if (!isValidHex(p.normal)) return null;
      result.normal = p.normal;
    }

    if (p.warm !== undefined) {
      if (!isValidHex(p.warm)) return null;
      result.warm = p.warm;
    }

    if (p.hot !== undefined) {
      if (!isValidHex(p.hot)) return null;
      result.hot = p.hot;
    }

    if (p.auto !== undefined) {
      if (typeof p.auto !== 'boolean') return null;
      result.auto = p.auto;
    }

    const low = result.low !== undefined ? result.low : DEFAULTS.low;
    const high = result.high !== undefined ? result.high : DEFAULTS.high;
    if (!(low < high)) return null;

    return result;
  }

  function getDefaults(id) {
    for (const [mode, ids] of Object.entries(MODE_DEFAULTS)) {
      if (ids.includes(id)) return { ...DEFAULTS, mode };
    }
    return { ...DEFAULTS, mode: 'value' };
  }

  const data=load();
  function get(id) {

    const defaults = getDefaults(id);
    const stored = data[id];
    if (!stored) return defaults;
    const validated = validate(stored);
    if (!validated) return defaults;
    return { ...defaults, ...validated };
  }

  function set(id, p) {
    const validated = validate({...get(id),...p});
    if (!validated) return false;

    data[id] = { ...(data[id] || {}), ...validated };
    save(data);
    return true;
  }

  function color(id, value, prefs=get(id)) {
    if (prefs.auto && AUTO_IDS.has(id) && isFiniteNum(value)) {
      if (value >= prefs.high) return prefs.hot;
      if (value >= prefs.low) return prefs.warm;
    }
    return prefs.normal;
  }

  function reset(id) {

    delete data[id];
    save(data);
  }

  return { get, set, color, reset, custom:id=>Object.hasOwn(data,id) };
})();

const SensorView=(()=>{
 const series=new Map();
 function record(ids,u){
   const now=Date.now();
   for(const id of new Set(ids)){
     const cap={fan:5000,gpuclock:4000,vram:u.vramtotal||16}[id]||ExtendedMetrics.scale(id,u);
     const x=series.get(id)||{values:[]};
     if(now-x.time>3000)x.values=[];
     x.time=now;x.raw=u[id];
     x.values.push(Number.isFinite(u[id])?Math.min(1,Math.max(0,u[id]/cap)):null);
     if(x.values.length>60)x.values.shift();
     series.set(id,x);
   }
 }
 function paint(el,id,mode){
   const x=series.get(id),p=SensorPrefs.get(id);
   const color=Number.isFinite(x?.raw)?SensorPrefs.color(id,x.raw,p):'#b5c2ce';
   el.style.setProperty('--signal',color);
   let art=el.querySelector('.sensorArt');
   if(!art){art=document.createElement('i');art.className='sensorArt';art.ariaHidden='true';el.append(art)}
   const style=mode||p.mode;
   el.dataset.signal=style;
   const values=x?.values||[];
   const peak=style==='line'&&/^(disk|net)/.test(id)?Math.max(.000001,...values):1;
   SensorArt.draw(art,style,peak===1?values:values.map(v=>v==null?null:v/peak));
 }
 return {record,paint};
})();

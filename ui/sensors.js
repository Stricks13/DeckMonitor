const SENSORS={cpu:tdText('CPU 사용률'),ram:tdText('RAM 사용률'),gpu:tdText('GPU 사용률'),compute:tdText('GPU 연산'),gputemp:tdText('GPU 온도'),vram:tdText('VRAM 사용량'),vrampercent:tdText('VRAM 사용률'),gpuclock:tdText('GPU 클럭'),fan:tdText('GPU 팬')};
Object.assign(SENSORS,ExtendedMetrics.names);
const isSensor=id=>Object.hasOwn(SENSORS,id);
for(const id of Object.keys(SENSORS))if(!icons[id])icons[id]=icons[id.startsWith('vram')?'ram':'cpu'];
function paintSensor(el, u) {
  const k = el.dataset.meter;
  const v = u[k];
  const s = el.querySelector('strong'), d = el.querySelector('small');
  const num = x => typeof x === 'number' && Number.isFinite(x);
  let val = '—', det = '', pct = null, busy = false;

  switch (k) {
    case 'cpu': case 'ram': case 'gpu': case 'compute': case 'vrampercent':
      if (num(v)) {
        val = Math.round(v) + '%';
        det = k === 'ram' && num(u.used) && num(u.total)
          ? u.used.toFixed(1) + '/' + u.total.toFixed(1) + 'GiB' : '';
        pct = Math.min(100, Math.max(0, v)); busy = v >= 90;
      }
      break;
      case 'vram':
      if (num(v)) { val = v.toFixed(1) + 'GiB'; det = num(u.vramtotal) ? tdText('총 ') + u.vramtotal.toFixed(1) + 'GiB' : ''; }
      break;
    case 'gputemp': if (num(v)) val = Math.round(v) + '°C'; break;
    case 'gpuclock': if (num(v)) val = Math.round(v) + 'MHz'; break;
    default: val=metricText(k,u);break;
    case 'fan': if (num(v)) val = Math.round(v) + 'RPM'; break;
  }

  if(k==='vrampercent'&&num(u.vram))det=u.vram.toFixed(1)+tdText(' GiB 사용');
  if(k==='compute'&&num(v))det=tdText('연산 엔진');
  if(k==='gpu'&&num(v))det=tdText('최대 부하');
  if(!num(v))det=['cpupower','cputemp'].includes(k)?tdText('센서 연결 필요'):tdText('측정 대기');
  s.textContent = val;
  if(d)d.textContent = det;
  el.classList.toggle('busy', busy);
  if (pct !== null) el.style.setProperty('--percent', pct + '%');
  else el.style.removeProperty('--percent');
  const label = el.parentElement.querySelector('.metricName')?.textContent||el.parentElement.lastElementChild.textContent;
  const tap=tdText('누르면 ')+el.parentElement.dataset.tap;
  el.parentElement.title=[u.gpuName,label,val,det,tap].filter(Boolean).join(' · ');
  el.parentElement.setAttribute('aria-label', label + ' ' + val + (det ? ' ' + det : '')+' · '+tap);
}

function metricText(k,u){
 const v=u[k];
 if(!Number.isFinite(v))return '—';
 if(Object.hasOwn(ExtendedMetrics.names,k))return ExtendedMetrics.format(k,v);
 if(k==='vram')return v.toFixed(1)+' GiB';
 return Math.round(v)+({fan:' RPM',gpuclock:' MHz',gputemp:' °C'}[k]||'%');
}

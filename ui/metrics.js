const ExtendedMetrics=(()=>{
  const cores=Math.min(navigator.hardwareConcurrency||1,64);
  const names={};
  names.cpuclock=tdText('CPU 주파수');
  names.diskread=tdText('디스크 읽기');
  names.diskwrite=tdText('디스크 쓰기');
  names.ramfree=tdText('가용 RAM');
  names.cputemp=tdText('CPU 온도');
  names.cpupower=tdText('CPU 전력');
  names.netin=tdText('다운로드');
  names.netout=tdText('업로드');
  for(let i=0;i<cores;i++) names['core'+i]='CPU '+i;

  function format(key,value){
    if(value==null||typeof value!=='number'||!Number.isFinite(value)) return '—';
    if(key.startsWith('core')) return value.toFixed(1)+'%';
    switch(key){
      case 'cpuclock': return value.toFixed(0)+' MHz';
      case 'diskread': return value.toFixed(2)+' MiB/s';
      case 'diskwrite': return value.toFixed(2)+' MiB/s';
      case 'ramfree': return value.toFixed(2)+' GiB';
      case 'cputemp': return value.toFixed(1)+' °C';
      case 'cpupower': return value.toFixed(1)+' W';
      case 'netin': return value.toFixed(2)+' MiB/s';
      case 'netout': return value.toFixed(2)+' MiB/s';
      default: return value.toFixed(2);
    }
  }

  function scale(key,u){
    switch(key){
      case 'cpuclock': return 6000;
      case 'ramfree': return u&&u.total?u.total:100;
      case 'cpupower': return 200;
      case 'diskread': return 1000;
      case 'diskwrite': return 1000;
      case 'netin': return 125;
      case 'netout': return 125;
      default: return 100;
    }
  }

  return {names,format,scale};
})();
let idleTimer;
const times=[60,180,300,0];
let delay=Number(localStorage.getItem('idleSeconds')??60);
if(!times.includes(delay))delay=60;
function compactIdleOn(){
 try{return localStorage.getItem('touchdeck-idle-compact')!=='off'}catch{return true}
}
function paintIdleClock(){
 const copy=(from,to)=>{const a=$(from),b=$(to);if(a&&b)b.textContent=a.textContent};
 copy('day','idleDay');copy('time','idleTime');
 copy('seconds','idleSeconds');copy('date','idleDate');
 const hint=$('idleHint');if(hint)hint.textContent=tdText('누르면 돌아갑니다');
}
function rest(on){
 // One idle-clock overlay for every layout. The classic header is
 // display:none in G/H/I/compact, which used to leave only wallpaper.
 paintIdleClock();
 document.body.classList.toggle('rest',on);
 const clock=$('idleClock');
 if(clock)clock.setAttribute('aria-hidden',String(!on));
 for(const node of document.querySelectorAll('#grid,.gauge,footer,#options,#profiles,.lx-root,.lx-chrome'))node.inert=on;
 if(on)clearTimeout(idleTimer);else schedule();
}
function schedule(){
 clearTimeout(idleTimer);
 if(!delay||document.body.classList.contains('rest'))return;
 if(document.body.dataset.layout==='compact'&&!compactIdleOn())return;
 idleTimer=setTimeout(()=>{
 if(document.body.dataset.layout==='compact'&&!compactIdleOn())return;
 if(document.body.matches(".arranging,.lx-element-editing")||editMode||document.querySelector('dialog[open]')||document.body.classList.contains('dim'))return schedule();
 rest(true);
 },delay*1000)
}
function showDelay(){$('idle').textContent=tdText('자동 시계 모드 · ')+(delay?delay/60+tdText('분'):tdText('끔'))}
$('idle').onclick=()=>{delay=times[(times.indexOf(delay)+1)%times.length];localStorage.setItem('idleSeconds',delay);showDelay();schedule()};
$('rest').onclick=()=>{$('settings').close();rest(true)};
$('wake').onclick=()=>rest(false);
document.addEventListener('keydown',e=>{if(document.body.classList.contains('rest')){e.preventDefault();e.stopImmediatePropagation();rest(false)}else schedule()},true);
document.addEventListener('pointerdown',schedule,true);
setInterval(()=>{if(document.body.classList.contains('rest'))paintIdleClock()},500);
paintIdleClock();showDelay();schedule();

let idleTimer;
const times=[60,180,300,0];
let delay=Number(localStorage.getItem('idleSeconds')??60);
if(!times.includes(delay))delay=60;
function rest(on){
 document.body.classList.toggle('rest',on);
 for(const node of document.querySelectorAll('#grid,.gauge,footer,#options,#profiles'))node.inert=on;
 if(on)clearTimeout(idleTimer);else schedule();
}
function schedule(){
 clearTimeout(idleTimer);
 if(!delay||document.body.classList.contains('rest'))return;
 idleTimer=setTimeout(()=>{
 if(document.body.classList.contains("arranging")||editMode||document.querySelector('dialog[open]')||document.body.classList.contains('dim'))return schedule();
 rest(true);
 },delay*1000)
}
function showDelay(){$('idle').textContent=tdText('자동 시계 모드 · ')+(delay?delay/60+tdText('분'):tdText('끔'))}
$('idle').onclick=()=>{delay=times[(times.indexOf(delay)+1)%times.length];localStorage.setItem('idleSeconds',delay);showDelay();schedule()};
$('rest').onclick=()=>{$('settings').close();rest(true)};
$('wake').onclick=()=>rest(false);
document.addEventListener('keydown',e=>{if(document.body.classList.contains('rest')){e.preventDefault();e.stopImmediatePropagation();rest(false)}else schedule()},true);
document.addEventListener('pointerdown',schedule,true);
showDelay();schedule();

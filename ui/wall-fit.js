(function(){
  var KEY='touchdeck-wall-fit-v1';
  var DEF={fit:'cover',x:50,y:50};
  function load(){try{var d=JSON.parse(localStorage.getItem(KEY));return(d&&typeof d==='object')?Object.assign({},DEF,d):Object.assign({},DEF);}catch(e){return Object.assign({},DEF);}}
  function save(s){localStorage.setItem(KEY,JSON.stringify(s));}
  function apply(s){
    var el=document.getElementById('scene');if(!el)return;
    el.style.setProperty('--fit',s.fit);
    el.style.setProperty('--x',s.x+'%');
    el.style.setProperty('--y',s.y+'%');
  }
  var cur=load();apply(cur);

  var dlg=document.createElement('dialog');dlg.id='wallFit';
  dlg.setAttribute('aria-label',tdText('배경 구도'));
  dlg.innerHTML=
    tdText('<form method="dialog"><p>배경 구도</p>')+
    tdText('<label for="wffit">맞춤</label><select id="wffit" name="fit">')+
    tdText('<option value="cover">화면 채우기</option><option value="contain">전체 보기</option></select>')+
    tdText('<label for="wfx">가로 <output id="wfxo">50%</output></label>')+
    '<input type="range" id="wfx" name="x" min="0" max="100" value="50">'+
    tdText('<label for="wfy">세로 <output id="wfyo">50%</output></label>')+
    '<input type="range" id="wfy" name="y" min="0" max="100" value="50">'+
    tdText('<button type="button" class="resetFit">초기화</button>')+
    tdText('<button type="button" class="toggleUiFit">화면 요소 보이기</button>')+
    tdText('<button type="button" class="cancelFit">취소</button>')+
    tdText('<button type="button" class="saveFit">저장</button></form>');
  document.body.appendChild(dlg);

  var sel=dlg.querySelector('#wffit'),rx=dlg.querySelector('#wfx'),ry=dlg.querySelector('#wfy');
  var ox=dlg.querySelector('#wfxo'),oy=dlg.querySelector('#wfyo');
  var prev=null;

  function sync(s){
    sel.value=s.fit;rx.value=s.x;ry.value=s.y;
    ox.textContent=s.x+'%';oy.textContent=s.y+'%';
    apply(s);
  }
  function readForm(){return{fit:sel.value,x:+rx.value,y:+ry.value};}

  rx.addEventListener('input',function(){ox.textContent=rx.value+'%';apply(readForm());});
  ry.addEventListener('input',function(){oy.textContent=ry.value+'%';apply(readForm());});
  sel.addEventListener('change',function(){apply(readForm());});

  dlg.querySelector('.resetFit').addEventListener('click',function(){sync(Object.assign({},DEF));});
  dlg.querySelector('.cancelFit').addEventListener('click',close);
  dlg.querySelector('.saveFit').addEventListener('click',function(){
    try{save(readForm())}catch{dlg.querySelector('p').textContent=tdText('배경 구도를 저장하지 못했습니다');return}
    cur=readForm();apply(cur);dlg.close();document.body.classList.remove('wall-fitting','wall-fit-show-ui');
  });
  dlg.querySelector('.toggleUiFit').addEventListener('click',function(){
    var show=document.body.classList.toggle('wall-fit-show-ui');
    this.textContent=tdText(show?'화면 요소 숨기기':'화면 요소 보이기');
  });

  function close(){dlg.close();apply(prev||cur);document.body.classList.remove('wall-fitting','wall-fit-show-ui');}
  function open(){
    prev=Object.assign({},cur);sync(prev);
    var sd=document.getElementById('settings');
    if(sd&&sd.open)sd.close();
    // Sharp preview: no backdrop blur, no shade, UI hidden by default
    document.body.classList.add('wall-fitting');
    document.body.classList.remove('wall-fit-show-ui');
    dlg.querySelector('.toggleUiFit').textContent=tdText('화면 요소 보이기');
    dlg.showModal();
  }

  dlg.addEventListener('keydown',function(e){
    e.stopPropagation();
    if(e.key==='Escape'){e.preventDefault();close();}
  });

  var pb=document.getElementById('pick');
  if(pb){var nb=pb.cloneNode(true);nb.textContent=tdText('배경 구도');nb.id='wallFitBtn';
    nb.setAttribute('aria-label',tdText('배경 구도'));nb.addEventListener('click',open);
    pb.parentNode.insertBefore(nb,pb.nextSibling);}

  dlg.addEventListener('cancel',function(e){e.preventDefault();close()});
})();
function paginate(host, items, count) {
  const total = Math.ceil(items.length / count);
  let page = Math.min(total-1,Number(host.dataset.page)||0);

  function render() {
    host.dataset.page=String(page);
    const start = page * count;
    const end = Math.min(start + count, items.length);
    while (host.firstChild) host.removeChild(host.firstChild);
    for (let i = start; i < end; i++) host.appendChild(items[i]);
    if (nav) {
      prevBtn.disabled = page === 0;
      nextBtn.disabled = page >= total - 1;
      status.textContent = (page + 1) + ' / ' + total;
    }
  }

  let nav = null, prevBtn = null, nextBtn = null, status = null;

  if (total > 1) {
    nav = document.createElement('div');
    nav.className = 'pager';

    prevBtn = document.createElement('button');
    prevBtn.textContent = tdText('이전');
    prevBtn.addEventListener('click', function() {
      if (page > 0) { page--; render(); }
    });

    nextBtn = document.createElement('button');
    nextBtn.textContent = tdText('다음');
    nextBtn.addEventListener('click', function() {
      if (page < total - 1) { page++; render(); }
    });

    status = document.createElement('span');

    nav.appendChild(prevBtn);
    nav.appendChild(status);
    nav.appendChild(nextBtn);
    host.parentNode.insertBefore(nav, host.nextSibling);
  }

  render();

  return function cleanup() {
    if (nav && nav.parentNode) nav.parentNode.removeChild(nav);
    while (host.firstChild) host.removeChild(host.firstChild);
  };
}
const InlineDeck=(()=>{

  let section=null;


  function computeBox(){
    const w=innerWidth,h=innerHeight;
    const others=[...document.querySelectorAll('.clock,#date,.gauge,footer,#profiles,#options,.extra')]
      .filter(el=>el.getClientRects().length&&!el.classList.contains('absent'));
    const boxes=others.map(el=>el.getBoundingClientRect());
    let left=.36*w,bottom=.75*h;
    for(const r of boxes){
      if(r.left<w*.36 && r.right<w*.57 && r.top<h*.74)left=Math.max(left,r.right+w*.02);
      if(r.top>h*.58 && r.right>w*.57)bottom=Math.min(bottom,r.top-h*.016);
    }
    return {left,top:.055*h,width:w*.95-left,height:bottom-.055*h};
  }

  function applyGeometry(){
    if(!section)return;
    const box=computeBox();
    section.style.left=box.left+'px';
    section.style.top=box.top+'px';
    section.style.width=box.width+'px';
    section.style.height=box.height+'px';
  }

  function onResize(){requestAnimationFrame(applyGeometry)}

  function close(){
    if(!section)return;
    window.removeEventListener('resize',onResize);
    document.removeEventListener('click',onClickCapture,true);
    document.removeEventListener('keydown',onKeyDownCapture,true);
    section.dispatchEvent(new Event('dispose'));
    section.remove();
    section=null;

    document.body.classList.remove('showModule');
  }

  function open(title,node){
    close();

    section=document.createElement('section');
    section.id='inlineDeck';
    applyGeometry();
    const toolbar=document.createElement('div');
    toolbar.className='moduleBar';
    const backBtn=document.createElement('button');
    backBtn.textContent=tdText('← 뒤로');
    backBtn.addEventListener('click',close);
    toolbar.appendChild(backBtn);

    const titleSpan=document.createElement('span');
    titleSpan.textContent=title;
    toolbar.appendChild(titleSpan);

    section.appendChild(toolbar);
    section.appendChild(node);

    document.body.classList.add('showModule');
    document.body.appendChild(section);

    window.addEventListener('resize',onResize);
    document.addEventListener('click',onClickCapture,true);
    document.addEventListener('keydown',onKeyDownCapture,true);
  }

  function onClickCapture(e){
    const t=e.target;
    if(t.closest&&t.closest('#profiles button')){close();return;}
    if(t.closest&&t.closest('#options')){close();return;}
  }

  function onKeyDownCapture(e){
    if(!section)return;
    if(document.querySelector("dialog[open]"))return;
    if(e.key==='Escape'){
      e.stopImmediatePropagation();
      close();
    }
  }

  return {open,close};
})();
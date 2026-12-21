(() => {
  const $=s=>document.querySelector(s);
  let title='',busy=false;
  window.music=async()=>{
    if(busy)return;
    busy=true;
    try{
      const info=await native('music');
      title=info?.title||'';
      $('#song').textContent=title||tdText('재생 대기 중');
      $('#eq').classList.toggle('live',!!info?.playing);
      const play=$('footer [data-action="play"]');
      play.innerHTML=info?.playing?'<svg viewBox="0 0 24 24"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>':icon('play');
    }catch{ $('#song').textContent=tdText('재생 대기 중') }
    finally{busy=false}
  };
})();

// pointer.js — DeckMonitor standalone touch cursor bridge for Tauri WebView
(() => {
  'use strict';

  const STORAGE_KEY = 'touchdeck_keepCursor';
  let enabled = localStorage.getItem(STORAGE_KEY) !== 'false'; // default: true
  let activeId = null;

  const invoke = (...args) => window.__TAURI__?.core?.invoke(...args);

  function send(phase, e) {
    if (!enabled || !invoke) return;
    invoke('touch_cursor', {
      phase,
      x: Math.round(e.clientX * devicePixelRatio),
      y: Math.round(e.clientY * devicePixelRatio)
    }).catch(console.warn);
  }

  function isTouch(e) {
    return e.isPrimary && e.pointerType === 'touch';
  }

  function onDown(e) {
    if (!enabled || !isTouch(e)) return;
    activeId = e.pointerId;
    send('down', e);
  }

  function onUp(e) {
    if (!isTouch(e) || e.pointerId !== activeId) return;
    activeId = null;
    send('up', e);
  }

  function onCancel(e) {
    if (!isTouch(e) || e.pointerId !== activeId) return;
    activeId = null;
    send('cancel', e);
  }

  const opts = { passive: true, capture:true };
  document.addEventListener('pointerdown', onDown, opts);

  document.addEventListener('pointerup', onUp, opts);
  document.addEventListener('pointercancel', onCancel, opts);


  const btn=document.createElement('button');
  btn.id='keepCursor';
  document.getElementById('close').before(btn);
  function update(){
    btn.textContent=tdText('터치 후 마우스 위치 복원 · ')+(enabled?tdText('켬'):tdText('끔'));
    btn.setAttribute('aria-pressed',String(enabled));
    invoke('cursor_enabled',{enabled}).catch(console.warn);
  }
  btn.onclick=()=>{enabled=!enabled;activeId=null;localStorage.setItem(STORAGE_KEY,String(enabled));update()};
  update();
})();

(function (global) {
  'use strict';
  var MIN = 48, GRID = 16, VER = 1;
  var IDS = [...window.Widgets.ids,...window.Widgets.extras,'video','dock'];
  var IDSET = {};
  IDS.forEach(function (id) { IDSET[id] = true; });

  function num(v, lo, hi) { return typeof v === 'number' && isFinite(v) && v >= lo && v <= hi; }
  function clamp(v, lo, hi) { return Math.min(Math.max(v, lo), hi); }
  function key(pid) { if (typeof pid !== 'string' || Object.hasOwn(Object.prototype,pid) || !/^[A-Za-z0-9_-]{1,64}$/.test(pid)) throw new Error('HomeLayout: bad profile id'); return 'homedeck.layout.' + pid; }

  function rect(r, vw, vh, min = MIN) {
    var x = r.x * vw, y = r.y * vh, w = Math.min(vw, Math.max(min, r.w * vw)), h = Math.min(vh, Math.max(min, r.h * vh));
    if (x + w > vw) x = vw - w;
    if (y + h > vh) y = vh - h;
    return { x: Math.max(0, x), y: Math.max(0, y), w: w, h: h };
  }

  function drag(r, dx, dy, w, h, resize, snap) {
    const p=rect(r,w,h,0), align=n=>snap?Math.round(n/GRID)*GRID:n;
    // Only snap a deliberately moved axis. A click or a horizontal drag
    // must not quantize a previously saved vertical coordinate.
    const changed=d=>snap?Math.abs(d)>=3:d!==0;
    if(resize){
      if(changed(dx))p.w=clamp(align(p.w+dx),Math.min(MIN,p.w),w-p.x);
      if(changed(dy))p.h=clamp(align(p.h+dy),Math.min(MIN,p.h),h-p.y);
    }else{
      if(changed(dx))p.x=clamp(align(p.x+dx),0,w-p.w);
      if(changed(dy))p.y=clamp(align(p.y+dy),0,h-p.h);
    }
    return {x:p.x/w,y:p.y/h,w:p.w/w,h:p.h/h,hidden:r.hidden};
  }

  function validateItems(items) {
    if (!items || typeof items !== 'object' || Array.isArray(items)) throw new Error('HomeLayout: bad items');
    Object.keys(items).forEach(function (id) {
      if (!Object.hasOwn(IDSET,id)) throw new Error('HomeLayout: unsafe id "' + id + '"');
      var it = items[id];
      if (!it || typeof it !== 'object' || Array.isArray(it)) throw new Error('HomeLayout: bad item "' + id + '"');
      if(Object.keys(it).some(k=>!["x","y","w","h","hidden"].includes(k))) throw Error("bad field");
      if (!num(it.x, 0, 1) || !num(it.y, 0, 1) || !num(it.w, 0.001, 1) || !num(it.h, 0.001, 1)) throw new Error('HomeLayout: bad rect "' + id + '"');
      if (typeof it.hidden !== 'boolean') throw new Error('HomeLayout: hidden must be boolean "' + id + '"');
    });
  }

  // A layout may carry narrow and short variants. Editing one size never rewrites
  // the arrangement the user tuned at another. Items are relative
  // (0..1 of the window), so a bucket scales with the window.
  function validate(layout) {
    if (!layout || typeof layout !== 'object' || Array.isArray(layout)) throw new Error('HomeLayout: bad layout');
    if (typeof layout.snap !== 'boolean') throw new Error('HomeLayout: snap must be boolean');
    validateItems(layout.items);
    if (layout.buckets != null) {
      if (typeof layout.buckets !== 'object' || Array.isArray(layout.buckets)) throw new Error('HomeLayout: bad buckets');
      Object.keys(layout.buckets).forEach(function (name) {
        if (name !== 'narrow' && name !== 'short') throw new Error('HomeLayout: bad bucket "' + name + '"');
        var bucket = layout.buckets[name];
        if (!bucket || typeof bucket !== 'object') throw new Error('HomeLayout: bad bucket');
        if (bucket.density != null && ![70,75,80,85,90,95,100].includes(bucket.density))
          throw new Error('HomeLayout: bad density');
        validateItems(bucket.items);
      });
    }
    return layout;
  }

  function save(profileId, layout) {
    validate(layout);
    var k = key(profileId), json = JSON.stringify({ v: VER, snap: layout.snap, items: layout.items, buckets: layout.buckets, density:layout.density, design:layout.design });
    try { localStorage.setItem(k, json); } catch (e) { throw new Error('HomeLayout: save failed: ' + e.message); }
  }

  function load(profileId) {
    var raw, storageKey=key(profileId);
    try { raw = localStorage.getItem(storageKey); } catch (e) { return null; }
    if (raw == null) return null;
    var data;
    try { data = JSON.parse(raw); } catch (e) { throw new Error('HomeLayout: corrupt data for profile "' + profileId + '"'); }
    if (!data || data.v !== VER) throw new Error('HomeLayout: unsupported version');
    const saved=validate({ snap: data.snap, items: data.items, buckets: data.buckets });
    if([70,75,80,85,90,95,100].includes(data.density))saved.density=data.density;
    if(data.design&&typeof data.design==='object')saved.design=data.design;
    return saved;
  }

  function encode(layout) { validate(layout); return JSON.stringify({ v: VER, snap: layout.snap, items: layout.items, buckets: layout.buckets, density:layout.density }); }

  function decode(str) {
    if (typeof str !== 'string') throw new Error('HomeLayout: bad string');
    var data;
    try { data = JSON.parse(str); } catch (e) { throw new Error('HomeLayout: invalid JSON'); }
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('HomeLayout: bad export');
    if (data.v !== VER) throw new Error('HomeLayout: unsupported version');
    const decoded=validate({ snap: data.snap, items: data.items, buckets: data.buckets });
    if([70,75,80,85,90,95,100].includes(data.density))decoded.density=data.density;
    return decoded;
  }

  global.HomeLayout = { rect, drag, save, load, encode, decode, reset:pid=>localStorage.removeItem(key(pid)) };
})(typeof window !== 'undefined' ? window : this);

// One pointer owns a gesture. Preview only after the threshold and only commit
// on that pointer's up. Capture loss, app switching and viewport changes abort.
window.bindMover = (overlay, {read, preview, finish, select, snap}) => {
  let drag=null;
  function end(commit,e){
    if(!drag || (e && e.pointerId!==drag.pointerId))return;
    const d=drag;
    drag=null;
    if(d.handle.hasPointerCapture(d.pointerId))d.handle.releasePointerCapture(d.pointerId);
    if(d.active)finish(commit);
  }
  const cancel=()=>end(false);
  overlay.addEventListener('pointerdown',e=>{
    if(drag||e.button!==0||!e.isPrimary)return;
    const handle=e.target.closest('[data-piece]');
    if(!handle||!overlay.contains(handle))return;
    const id=handle.dataset.piece,resize=!!e.target.closest('.resize');
    select(id);
    handle.setPointerCapture(e.pointerId);
    drag={id,handle,x:e.clientX,y:e.clientY,rect:read(id),resize,pointerId:e.pointerId,
      width:innerWidth,height:innerHeight,threshold:e.pointerType==='touch'?7:4};
    e.preventDefault();
  });
  const move=e=>{
    if(!drag||e.pointerId!==drag.pointerId)return;
    if(innerWidth!==drag.width||innerHeight!==drag.height)return cancel();
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(!drag.active&&Math.hypot(dx,dy)<drag.threshold)return;
    drag.active=true;
    const r=HomeLayout.drag(drag.rect,dx,dy,drag.width,drag.height,drag.resize,snap());
    preview(drag.id,r,drag.resize);
  };
  overlay.addEventListener('pointermove',move);
  overlay.addEventListener('pointerup',e=>{move(e);end(true,e)});
  for(const ev of ['lostpointercapture','pointercancel'])overlay.addEventListener(ev,e=>end(false,e));
  window.addEventListener('blur',cancel);
  window.addEventListener('resize',cancel);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel()});
  return cancel;
};

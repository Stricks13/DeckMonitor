(function (global) {
  'use strict';
  var MIN = 48, GRID = 16, VER = 1;
  var IDS = [...window.Widgets.ids,...window.Widgets.extras,'video','dock'];
  var IDSET = {};
  IDS.forEach(function (id) { IDSET[id] = true; });

  function num(v, lo, hi) { return typeof v === 'number' && isFinite(v) && v >= lo && v <= hi; }
  function clamp(v, lo, hi) { return Math.min(Math.max(v, lo), hi); }
  function key(pid) { if (typeof pid !== 'string' || Object.hasOwn(Object.prototype,pid) || !/^[A-Za-z0-9_-]{1,64}$/.test(pid)) throw new Error('HomeLayout: bad profile id'); return 'homedeck.layout.' + pid; }

  function rect(r, vw, vh) {
    var x = r.x * vw, y = r.y * vh, w = Math.max(MIN, r.w * vw), h = Math.max(MIN, r.h * vh);
    if (x + w > vw) x = vw - w;
    if (y + h > vh) y = vh - h;
    return { x: Math.max(0, x), y: Math.max(0, y), w: w, h: h };
  }

  function drag(r, dx, dy, w, h, resize, snap) {
    const p=rect(r,w,h), align=n=>snap?Math.round(n/GRID)*GRID:n;
    if(resize){
      p.w=clamp(align(p.w+dx),MIN,w-p.x);
      p.h=clamp(align(p.h+dy),MIN,h-p.y);
    }else{
      p.x=clamp(align(p.x+dx),0,w-p.w);
      p.y=clamp(align(p.y+dy),0,h-p.h);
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

  // A layout may carry per-size-bucket item sets (currently "narrow" for
  // portrait/small windows) so editing at one window size never rewrites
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

window.bindMover = (overlay, { read, update, select, snap }) => {
  let drag = null;

  const onDown = e => {
    if (drag || e.button !== 0) return;
    const handle = e.target.closest('[data-piece]');
    if (!handle || !overlay.contains(handle)) return;
    if (e.target.closest('.controls') && !e.target.closest('[data-piece]')) return;
    const id = handle.dataset.piece;
    select(id);
    drag = { id, x: e.clientX, y: e.clientY, rect: read(id), isResize: !!e.target.closest('.resize'), pointerId: e.pointerId };
    handle.setPointerCapture(e.pointerId);
    e.preventDefault();
  };

  const onMove = e => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const r = HomeLayout.drag(drag.rect, e.clientX - drag.x, e.clientY - drag.y, innerWidth, innerHeight, drag.isResize, snap());
    update(drag.id, r);
  };

  const onUp = e => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const handle = overlay.querySelector(`[data-piece="${drag.id}"]`);
    if (handle && handle.hasPointerCapture(e.pointerId)) handle.releasePointerCapture(e.pointerId);
    drag = null;
  };

  const onCancel = e => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    update(drag.id, drag.rect);
    drag = null;
  };

  overlay.addEventListener('pointerdown', onDown);
  overlay.addEventListener('pointermove', onMove);
  overlay.addEventListener('pointerup', onUp);
  overlay.addEventListener('lostpointercapture', onCancel);
  overlay.addEventListener('pointercancel', onCancel);
};

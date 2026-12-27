'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm');
const env = vm.createContext({ window:{}, tdText:s=>s, structuredClone });
for(const file of ['widgets','home-core','placement'])
  vm.runInContext(fs.readFileSync(__dirname+'/../ui/'+file+'.js','utf8'),env);
const { HomePlacement:P, HomeLayout:H, Widgets:W }=env.window;
const box=(x,y,w,h)=>({x,y,w,h,hidden:false});

test('responsive slots are disjoint, including extra sensors, at the size boundaries',()=>{
  for(const w of [480,540,760,900,1120])for(const h of [420,560,561,600,1000]){
    for(const n of [0,1,3,8,24]){
      const source=W.preset().items;
      for(const key of W.extras.slice(0,n))source[key]=box(.4,.3,.1,.1);
      const items=W.stacked(source,h<=560?'short':'narrow',w,h);
      assert.equal(P.conflicts(items).length,0);
      for(const v of Object.values(items)){
        assert.ok(v.w>0 && v.h>0 && v.x>=0 && v.y>=0 && v.x+v.w<=1.000001 && v.y+v.h<=1.000001);
      }
    }
  }
  for(const density of [70,75,80,85,90,95,100])for(const vista of [false,true])
    assert.equal(P.conflicts(W.scaledPreset(density,vista).items).length,0);
});
test('dragging horizontally on the grid never quantizes the other axis or inflates the item',()=>{
  const r=box(.03,.137,.15,.056),v=H.drag(r,19,1,760,420,false,true);
  assert.equal(v.y,r.y);
  assert.equal(v.h,r.h);
  assert.equal(v.x*760,48);
});
test('edge stop works for movement and resize, and a fully occupied drop is rejected',()=>{
  const a=box(0,.1,.2,.2),b=box(.25,.1,.2,.2);
  for(const resize of [false,true]){
    const next=P.limit(a,H.drag(a,72,0,1000,800,resize,false),[b],1000,800,resize);
    assert.equal(next.x+next.w,b.x);
    assert.equal(P.overlap(next,b),false);
  }
  assert.equal(P.limit(a,b,[b],1000,800,false),null);
  assert.equal(P.space({wall:box(0,0,1,1)},a,480,420,true),null);
});
test('repair is non-destructive, excludes hidden widgets, and never stacks on failure',()=>{
  const items={a:box(.01,.01,.4,.4),b:box(.01,.01,.4,.4),c:box(.5,.6,.3,.3),d:{...box(0,0,1,1),hidden:true}};
  const repaired=P.repair(items,1000,800);
  assert.equal(P.conflicts(repaired).length,0);
  assert.equal(P.conflicts(items).length,1);
  assert.equal(repaired.c,items.c);
  assert.equal(repaired.d,items.d);
  assert.equal(P.repair({a:box(0,0,1,1),b:box(0,0,1,1)},480,420),null);
});
test('group resizing stops at the smallest button instead of overlapping rows',()=>{
  for(const [w,h] of [[480,420],[1120,700],[1920,1080]]){
    const items=W.preset().items;
    items.key8.hidden=true;
    const origin=P.group(items,W.keys);
    const changes=P.transform(items,W.keys,origin,{...origin,w:48/w,h:48/h},w,h);
    assert.equal(P.conflicts(changes).length,0);
    assert.equal(changes.key8,undefined);
    for(const r of Object.values(changes))assert.ok(r.w*w>=47.99&&r.h*h>=47.99);
  }
});
test('negative gaps cannot enlarge neighboring key hit targets into each other',()=>{
  const items={a:box(.1,.5,.2,.1),b:box(.302,.5,.2,.1)};
  for(const key of Object.keys(items))assert.ok(Math.abs(P.scaleLimit(items[key],items)-1.01)<1e-6);
  items.b.hidden=true;
  assert.equal(P.scaleLimit(items.a,items),1.055);
});

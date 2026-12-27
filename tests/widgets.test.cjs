const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const window={};
const storage=new Map();
const env=vm.createContext({window,tdText:s=>s,navigator:{hardwareConcurrency:12},structuredClone,localStorage:{
  getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)
}});
for(const name of ['settings-core','icons','modules','metrics','sensors','widgets','deck','button-store']){
  let code=fs.readFileSync(__dirname+'/../ui/'+name+'.js','utf8');
  if(name==='deck')code=code.split('const KEY =')[0];
  vm.runInContext(code,env);
  Object.assign(env,window);
}
const {Widgets:w,ButtonStore:store}=window;
test('unique slots and independent defaults',()=>{
  assert.equal(new Set(w.ids).size,19);
  const a=w.preset();a.items.key0.x=0;
  assert.equal(w.preset().items.key0.x,.555);
});
test('legacy action and target precedence',()=>{
  assert.equal(w.resolve('gpu').action,'cpu');
  assert.equal(w.resolve('gpu',{name:'old'}).title,'old');
  assert.equal(w.resolve('gpu',{target:{label:'file'}}).sensor,null);
  assert.equal(w.resolve('cpu',{display:'icon'}).sensor,null);
});
test('display survives profile round trip independently from tap',()=>{
  const ids=Array(12).fill('calc');
  const meta={0:{display:'gpu',target:{key:'test',label:'file'}},1:{display:'ram',noTap:true}};
  store.write('one',ids,meta);
  const saved=store.read('one');
  assert.equal(store.read('two'),null);
  assert.equal(w.resolve('calc',saved.meta[0]).target.key,'test');
  assert.equal(w.resolve('calc',saved.meta[1]).action,null);
  assert.throws(()=>store.write('one',ids,{0:{display:'calc'}}));
  assert.equal(store.read('one').meta[0].display,'gpu');
});
test('legacy noTap suppresses launch while retaining readings and icon names',()=>{
  const view=w.resolve('gpu',{noTap:true});
  assert.equal(view.sensor,'gpu');
  assert.equal(view.action,null);
  const item={name:'custom',sensorName:'temp',display:'gputemp'};
  assert.equal(w.resolve('calc',item).title,'temp');
  assert.equal(w.resolve('calc',{...item,display:'icon'}).title,'custom');
});

test('density preserves anchors, hidden flags and custom centres across export',()=>{
  vm.runInContext(fs.readFileSync(__dirname+'/../ui/home-core.js','utf8'),env);
  const H=window.HomeLayout;
  const layout=w.preset();
  Object.assign(layout.items.cpu,{x:.31,y:.23,w:.15,h:.08,hidden:true});
  w.setDensity(layout,70);
  H.save('compact',layout);
  const restored=H.decode(H.encode(H.load('compact')));
  assert.equal(restored.density,70);
  const {cpu,clock}=restored.items;
  assert.equal(clock.x,.054);
  assert.ok(Math.abs(cpu.x+cpu.w/2-.385)<1e-7);
  assert.equal(cpu.hidden,true);
  assert.equal(H.rect(cpu,1120,700).h,48);
  w.setDensity(restored,100);
  assert.ok(Math.abs(restored.items.cpu.x-.31)<1e-7);
  assert.equal(restored.items.key0.w,w.preset().items.key0.w);
});

test('module actions and missing sensor data',()=>{
 assert.equal(vm.runInContext("DeckModules.has('monitor')",env),true);
 assert.throws(()=>vm.runInContext("DeckModules.register('monitor','test',()=>{})",env));
 assert.equal(vm.runInContext("metricText('cputemp',{})",env),'—');
 assert.equal(vm.runInContext("metricText('netin',{netin:0})",env),'0.00 MiB/s');
});

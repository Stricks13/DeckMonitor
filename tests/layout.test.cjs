'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SOURCE = fs.readFileSync(path.join(__dirname,'..','ui','widgets.js'),'utf8') + '\n' + fs.readFileSync(path.join(__dirname, '..', 'ui', 'home-core.js'), 'utf8');

function createStorage() {
  const map = new Map();
  return {
    map,
    getItem(k) { return map.has(String(k)) ? map.get(String(k)) : null; },
    setItem(k, v) { map.set(String(k), String(v)); },
    removeItem(k) { map.delete(String(k)); }
  };
}

function loadModule({ storage = createStorage(), failSave = false } = {}) {
  const localStorage = failSave
    ? {
        getItem: (k) => storage.getItem(k),
        setItem() { throw new Error('QuotaExceededError'); },
        removeItem: (k) => storage.removeItem(k)
      }
    : storage;
  const sandbox = { window: {}, localStorage, tdText:s=>s };
  vm.runInNewContext(SOURCE, sandbox, { filename: 'home-core.js' });
  return sandbox.window.HomeLayout;
}

function plain(value) { return JSON.parse(JSON.stringify(value)); }

const baseItem = (over = {}) => ({ x: 0.125, y: 0.125, w: 0.25, h: 0.25, hidden: false, ...over });
const baseLayout = (over = {}) => ({ snap: true, items: { clock: baseItem(), dock: baseItem({ x: 0.5, y: 0.5 }) }, ...over });

test('drag: normalized pixel delta moves rect and preserves hidden flag', () => {
  const HL = loadModule();
  const out = plain(HL.drag(baseItem(), 16, -32, 1920, 1080, false, false));
  assert.equal(out.x, (0.125 * 1920 + 16) / 1920);
  assert.equal(out.y, (0.125 * 1080 - 32) / 1080);
  assert.equal(out.w, 0.25);
  assert.equal(out.h, 0.25);
  assert.equal(out.hidden, false);
});

test('drag: clamps to viewport bounds', () => {
  const HL = loadModule();
  const out = plain(HL.drag(baseItem({ x: 0.95, y: 0.9 }), 640, 216, 1920, 1080, false, false));
  assert.equal(out.x + out.w, 1);
  assert.equal(out.y + out.h, 1);
});

test('drag: snaps positions to the 16px grid when enabled', () => {
  const HL = loadModule();
  const snapped = plain(HL.drag(baseItem({ x: 0, y: 0 }), 25, 7, 1920, 1080, false, true));
  assert.equal(snapped.x * 1920, 32);
  assert.equal(snapped.y * 1080, 0);

  const free = plain(HL.drag(baseItem({ x: 0, y: 0 }), 25, 7, 1920, 1080, false, false));
  assert.equal(free.x * 1920, 25);
  assert.equal(free.y * 1080, 7);
});

test('drag: resize enforces the 48px minimum on both axes', () => {
  const HL = loadModule();
  const out = plain(HL.drag(baseItem({ w: 0.5, h: 0.5 }), -960, -1080, 1920, 1080, true, false));
  assert.equal(out.w * 1920, 48);
  assert.equal(out.h * 1080, 48);
});

test('drag: resize clamps to remaining space and snaps when enabled', () => {
  const HL = loadModule();
  const capped = plain(HL.drag(baseItem({ x: 0.5, y: 0.5 }), 9600, 9600, 1920, 1080, true, false));
  assert.equal(capped.x + capped.w, 1);
  assert.equal(capped.y + capped.h, 1);

  const snapped = plain(HL.drag(baseItem({ w: 0.25, h: 0.25 }), 30, 46, 1920, 1080, true, true));
  assert.equal(snapped.w * 1920, 512);
  assert.equal(snapped.h * 1080, 320);
});

test('storage: layouts are isolated per profile and reset removes only one', () => {
  const storage = createStorage();
  const HL = loadModule({ storage });
  const a = baseLayout();
  const b = baseLayout({ snap: false, items: { clock: baseItem({ hidden: true }) } });

  HL.save('alice', a);
  HL.save('bob', b);

  assert.deepEqual(plain(HL.load('alice')), plain(a));
  assert.deepEqual(plain(HL.load('bob')), plain(b));
  assert.equal(storage.map.get('homedeck.layout.alice').includes('"snap":true'), true);
  assert.equal(storage.map.get('homedeck.layout.bob').includes('"snap":false'), true);

  HL.reset('alice');
  assert.equal(HL.load('alice'), null);
  assert.deepEqual(plain(HL.load('bob')), plain(b));
});

test('storage: failed quota write preserves the previous value', () => {
  const storage = createStorage();
  const before = loadModule({ storage });
  const original = baseLayout();
  before.save('p1', original);

  const failing = loadModule({ storage, failSave: true });
  assert.throws(() => failing.save('p1', baseLayout({ snap: false })), /save failed/);
  assert.deepEqual(plain(failing.load('p1')), plain(original));
});

test('export: encode/decode roundtrip is lossless and re-validates', () => {
  const HL = loadModule();
  const layout = baseLayout({ items: { clock: baseItem(), video: baseItem({ x: 0, y: 0, w: 1, h: 1, hidden: true }) } });
  const restored = plain(HL.decode(HL.encode(layout)));
  assert.deepEqual(restored, plain(layout));

  // Re-encoding the decoded layout yields identical JSON (stable roundtrip).
  assert.equal(HL.encode(restored), HL.encode(layout));
});

test('export: future version is rejected', () => {
  const HL = loadModule();
  const good = JSON.parse(HL.encode(baseLayout()));
  good.v += 1;
  assert.throws(() => HL.decode(JSON.stringify(good)), /unsupported version/);

  const storage = createStorage();
  storage.map.set('homedeck.layout.future', JSON.stringify({ v: 99, snap: true, items: {} }));
  assert.throws(() => loadModule({ storage }).load('future'), /unsupported version/);
});

test('validation: malicious and malformed keys are rejected', () => {
  const HL = loadModule();

  // Unknown item id.
  assert.throws(() => HL.decode(JSON.stringify({ v: 1, snap: true, items: { ['__proto__']: baseItem() } })), /unsafe id/);
  assert.throws(() => HL.decode(JSON.stringify({ v: 1, snap: true, items: { 'clock" ; dropTable--': baseItem() } })), /unsafe id/);

  // Unknown field inside an item.
  assert.throws(() => HL.decode(JSON.stringify({ v: 1, snap: true, items: { clock: { ...baseItem(), evil: 1 } } })), /bad field/);

  // Bad profile id (prototype pollution attempt).
  const storage = createStorage();
  const HL2 = loadModule({ storage });
  assert.throws(() => HL2.save('__proto__', baseLayout()), /bad profile id/);
  assert.throws(() => HL2.load('a b'), /bad profile id/);

  // Non-string export input and corrupt JSON in storage.
  assert.throws(() => HL.decode(42), /bad string/);
  storage.map.set('homedeck.layout.corrupt', '{not json');
  assert.throws(() => HL2.load('corrupt'), /corrupt data/);
});

test('v1 keeps local design private while reading legacy layouts',()=>{
  const H=loadModule();
  const layout=baseLayout({design:{clock:{font:'bold'},cpu:{meter:'gpu'}}});
  H.save('desktop-v2',layout);
  assert.deepEqual(plain(H.load('desktop-v2')),layout);
  assert.deepEqual(plain(H.decode(H.encode(layout))),baseLayout());
  H.save('desktop-v2',baseLayout());
  assert.deepEqual(plain(H.load('desktop-v2')),baseLayout());
});

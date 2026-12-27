(() => {
  'use strict';

  const KEY_PREFIX = 'touchdeck-buttons-v1-';
  const SLOT_COUNT = Widgets.count;


  const isPlainObject = (v) =>
    v !== null && typeof v === 'object' && !Array.isArray(v);

  const isString = (v) => typeof v === 'string';

  const validateIds = (ids) => {
    return Array.isArray(ids) && ids.length === SLOT_COUNT &&
      ids.every(id => isString(id) && Object.hasOwn(LABELS,id));
  };

  const validateMeta = (meta) => {
    if (!isPlainObject(meta)) return false;
    for (const k of Object.keys(meta)) {
      if(k==="deck" && isPlainObject(meta[k])) continue;
      if (!/^(0|[1-9][0-9]*)$/.test(k) || Number(k)>=SLOT_COUNT) return false;
      const slot = meta[k];
      if (!isPlainObject(slot)) return false;
      if ('display' in slot && slot.display!=='icon' && !isSensor(slot.display)) return false;
      if ('noTap' in slot && typeof slot.noTap!=='boolean') return false;
      if ('sensorName' in slot && !isString(slot.sensorName)) return false;
      if ('name' in slot && !isString(slot.name)) return false;
      if ('hotkey' in slot && slot.hotkey !== null &&
          !(isString(slot.hotkey) && slot.hotkey.length <= 40)) return false;
      if ('icon' in slot && !isString(slot.icon)) return false;
      if ('target' in slot) {
        const t = slot.target;
        if (t !== null && !isPlainObject(t)) return false;
      }
      if ('style' in slot && !isPlainObject(slot.style)) return false;
    }
    return true;
  };

  const validateSnapshot = (snap) =>
    isPlainObject(snap) && snap.v === 1 &&
    Array.isArray(snap.ids) &&
    validateIds(snap.ids) &&
    isPlainObject(snap.meta) &&
    validateMeta(snap.meta);

  const read = (profile) => {
    if (!isString(profile)) return null;
    let raw;
    try {
      raw = localStorage.getItem(KEY_PREFIX + encodeURIComponent(profile));
    } catch {
      return null;
    }
    if (raw == null) return null;
    let snap;
    try {
      snap = JSON.parse(raw);
    } catch {
      return null;
    }
    if (!validateSnapshot(snap)) return null;
    return { ids: [...snap.ids], meta: structuredClone(snap.meta) };
  };

  const write = (profile, ids, meta, macros) => {
    if (!isString(profile)) throw new TypeError('ButtonStore.write: profile must be a string');
    if (!validateIds(ids)) throw new TypeError('ButtonStore.write: invalid ids');
    if (!validateMeta(JSON.parse(JSON.stringify(meta)))) throw new TypeError('ButtonStore.write: invalid meta');

    const payload = JSON.stringify({ v: 1, ids: [...ids], meta: structuredClone(meta) });
    const key = KEY_PREFIX + encodeURIComponent(profile);

    const changes=[[key,payload]];
    if(macros!==undefined)changes.push(['touchdeck-macros-v1-'+encodeURIComponent(profile),
      Object.keys(macros).length?JSON.stringify(macros):null]);
    DeckSettings.commit(changes);
  };

  window.ButtonStore = Object.freeze({ read, write, validateSnapshot });
})();

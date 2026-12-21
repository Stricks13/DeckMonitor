async function chooseDockTarget(dialog, program) {
  const t = await native('choose_target', { program });
  if (!dialog.open || !t || !t.key) return null;
  let label = String(t.label ?? '').trim();
  if (label.length > 16 && /[\uD800-\uDBFF]$/.test(label.slice(0, 16))) label = label.slice(0, 15);
  else label = label.slice(0, 16);
  return { kind: 'target', label, target: { key: t.key, label: t.label, icon: t.icon || null, program } };
}

function validDockTarget(slot) {
  if (!slot || typeof slot !== 'object') return false;
  const { kind, label, target } = slot;
  if (kind !== 'target' || typeof label !== 'string' || !label.trim()) return false;
  if (!target || typeof target !== 'object') return false;
  if(Object.keys(target).some(k=>!["key","label","icon","program"].includes(k)))return false;
  const { key, label:tLabel, icon, program } = target;
  if (typeof key !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(key)) return false;
  if (typeof tLabel !== 'string' || !tLabel.trim()) return false;
  if (icon != null && !(typeof icon === 'string' && /^data:image\/png;base64,/.test(icon))) return false;
  if (typeof program !== 'boolean') return false;
  return true;
}

function paintDockTarget(btn, slot) {
  if (!btn || !validDockTarget(slot)) return;
  const img = document.createElement('img');
  img.className = 'dock-icon';
  img.alt = '';
  if (slot.target.icon) {
    img.onerror=()=>{img.remove();btn.insertAdjacentHTML('afterbegin',icon('files'))};
    img.src = slot.target.icon;
    btn.prepend(img);
  } else {
    btn.insertAdjacentHTML('afterbegin',icon('files'));
  }
  btn.title = slot.target.label;
  btn.onclick = async () => {
    try { await native('launch_target', { key: slot.target.key }); }
    catch (e) { toast(String(e)); }
  };
}

// ui/mode-design.js — per-layout element design settings (0.18.8)
//
// Design edits are stored separately for each layout mode
// (classic / g / h / i / compact) and each element group
// (media bar, panel, dock, tiles): blur strength (0% = no blur),
// background opacity and corner radius. Changing the media-bar blur
// in the living-wallpaper layout therefore never touches classic,
// and vice versa. Only properties the user actually moved are
// stored; everything else keeps the theme's own look. Existing
// settings migrate as-is: the classic arrangement stays the classic
// arrangement, and the global panel-opacity setting remains the
// default until an element is customized in a mode.
//
// Presets (물빛 etc.) include this store, so applying a preset
// applies its per-mode element design to every mode at once.
(() => {
  'use strict';
  const KEY = 'touchdeck-mode-design-v1';
  const MODES = ['classic', 'g', 'h', 'i', 'compact'];
  const MODE_NAMES = {
    classic: '클래식', g: '리빙 월페이퍼', h: '모드 전환',
    i: '공간 대시보드', compact: '컴팩트 덱'
  };
  const ELEMENTS = {
    media: '재생바', panel: '패널', dock: '하단 독', tile: '타일/버튼'
  };
  // Slider defaults shown for properties the user has not customized.
  const DEFAULTS = { blur: 45, alpha: 8, radius: 24, font: 100 };
  const PROPS = [
    ['blur', '블러', 0, 100, '%'],
    ['alpha', '배경 불투명도', 0, 100, '%'],
    ['radius', '모서리 둥글기', 0, 48, 'px'],
    ['font', '글자 크기', 70, 150, '%']
  ];

  function load() {
    try {
      const data = JSON.parse(localStorage.getItem(KEY) || '{}');
      return data && typeof data === 'object' ? data : {};
    } catch { return {}; }
  }
  function save(data) {
    try { localStorage.setItem(KEY, JSON.stringify(data));return true }
    catch {toast(tdEnglish?'Could not save design':'디자인을 저장하지 못했어요');return false}
  }
  const currentMode = () =>
    MODES.includes(document.body.dataset.layout)
      ? document.body.dataset.layout : 'classic';

  function apply() {
    const mode = currentMode();
    const design = load()[mode] || {};
    for (const el of Object.keys(ELEMENTS)) {
      const cfg = design[el] || {};
      for (const [prop] of PROPS) {
        const on = typeof cfg[prop] === 'number';
        document.body.classList.toggle(`dm-${el}-${prop}`, on);
        if (!on) continue;
        const value = prop === 'blur'
          ? (cfg.blur / 100 * 40) + 'px'          // 100% = 40px blur
          : prop === 'alpha' ? String(cfg.alpha)  // percent, used in calc
          : prop === 'font' ? String(cfg.font / 100)
          : cfg.radius + 'px';
        document.body.style.setProperty(`--dm-${el}-${prop}`, value);
      }
    }
  }

  // ── dialog ────────────────────────────────────────────────────────
  let dialog = null, modeSel = null, elSel = null, rows = {};
  function build() {
    if (dialog) return;
    dialog = document.createElement('dialog');
    dialog.id = 'modeDesign';
    dialog.className = 'lx-presets';
    const title = document.createElement('h2');
    title.textContent = tdText('모드별 디자인');
    const note = document.createElement('p');
    note.textContent = tdText(
      '모드마다 따로 저장됩니다. 한 모드에서 바꾼 블러·투명도는 다른 모드에 영향을 주지 않습니다.');
    modeSel = document.createElement('select');
    modeSel.setAttribute('aria-label', tdText('모드'));
    for (const m of MODES)
      modeSel.add(new Option(tdText(MODE_NAMES[m]), m));
    elSel = document.createElement('select');
    elSel.setAttribute('aria-label', tdText('요소'));
    for (const [id, name] of Object.entries(ELEMENTS))
      elSel.add(new Option(tdText(name), id));
    modeSel.onchange = elSel.onchange = paint;
    dialog.append(title, note, modeSel, elSel);
    for (const [prop, label, min, max, unit] of PROPS) {
      const row = document.createElement('label');
      row.className = 'dm-row';
      const name = document.createElement('span');
      name.textContent = tdText(label);
      const input = document.createElement('input');
      input.type = 'range'; input.min = min; input.max = max; input.step = 1;
      input.dataset.prop = prop;
      const out = document.createElement('output');
      input.oninput = () => {
        const data = load();
        data[modeSel.value] = data[modeSel.value] || {};
        data[modeSel.value][elSel.value] =
          data[modeSel.value][elSel.value] || {};
        data[modeSel.value][elSel.value][prop] = Number(input.value);
        if(!save(data))return paint();
        out.textContent = input.value + unit;
        apply();
      };
      rows[prop] = { input, out, unit };
      row.append(name, input, out);
      dialog.append(row);
    }
    const foot = document.createElement('div');
    const reset = document.createElement('button');
    reset.textContent = tdText('이 요소 기본값으로');
    reset.onclick = () => {
      const data = load();
      if (data[modeSel.value]) delete data[modeSel.value][elSel.value];
      save(data); apply(); paint();
    };
    const close = document.createElement('button');
    close.textContent = tdText('닫기');
    close.onclick = () => dialog.close();
    foot.append(reset, close);
    dialog.append(foot);
    document.body.append(dialog);
  }
  function paint() {
    const cfg = (load()[modeSel.value] || {})[elSel.value] || {};
    for (const [prop] of PROPS) {
      const { input, out, unit } = rows[prop];
      input.value = typeof cfg[prop] === 'number' ? cfg[prop] : DEFAULTS[prop];
      out.textContent = input.value + unit +
        (typeof cfg[prop] === 'number' ? '' : tdText(' (기본)'));
    }
  }
  function open(element, mode) {
    build();
    modeSel.value = MODES.includes(mode) ? mode : currentMode();
    elSel.value = ELEMENTS[element] ? element : 'media';
    paint();
    if (!dialog.open) dialog.showModal();
  }

  document.addEventListener('DOMContentLoaded', () => {
    apply();
    new MutationObserver(apply).observe(document.body,
      { attributes: true, attributeFilter: ['data-layout'] });
    const menu = window.PrefHub?.panel('design') ||
      document.querySelector('#settings .menu');
    if (menu) {
      const entry = document.createElement('button');
      entry.id = 'modeDesignEntry';
      entry.innerHTML = tdText(
        '<b>모드별 디자인</b><small>재생바 · 패널 · 독 · 타일 블러/투명도/둥글기 (모드마다 따로 저장)</small>');
      entry.onclick = () => { document.getElementById('settings').close(); open('media'); };
      menu.append(entry);
    }
  });

  window.ModeDesign = { open, apply, key: KEY };
})();

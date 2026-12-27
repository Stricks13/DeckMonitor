// ui/layouts.js — switchable home layouts (0.18.8)
// Classic keeps the original screen untouched. G (living wallpaper),
// H (mode switch), I (spatial dashboard) and the compact deck render an overlay root that
// reuses the existing state: folder buttons (#profiles), app buttons
// (#grid), media title (#song), settings dialog and module panels.
// Launching/folder switching clicks the original DOM buttons so targets,
// profiles and editors keep working exactly as before.
(() => {
  'use strict';
  const MODES = ['classic', 'g', 'h', 'i', 'compact'];
  const MODE_KEY = 'touchdeck-layout-mode';
  const H_KEY = 'touchdeck-h-mode';
  const COMPACT_SIZE_KEY = 'touchdeck-compact-size';
  const COMPACT_BG_KEY = 'touchdeck-compact-bg';
  const COMPACT_SENSORS_KEY = 'touchdeck-compact-sensors';
  const PANEL_OPACITY_KEY = 'touchdeck-panel-opacity';
  const HOTKEY_SCOPE_KEY = 'touchdeck-hotkey-scope';
  const HOTKEY_BADGE_KEY = 'touchdeck-hotkey-badge';
  const AOT_KEY = 'touchdeck-always-on-top';
  const COMPACT_AOT_KEY = 'touchdeck-compact-always-on-top';
  const BG_KIND_KEY = 'touchdeck-bg-kind';
  const BG_COLOR_KEY = 'touchdeck-bg-color';
  const COMPACT_PRESET = { width: 760, height: 560 };
  const NAMES = {
    classic: tdText('클래식'),
    g: tdText('리빙 월페이퍼'),
    h: tdText('모드 전환'),
    i: tdText('공간 대시보드'),
    compact: tdText('컴팩트 덱')
  };
  const DESCS = {
    classic: tdText('기존 화면 그대로 · 위젯 배치 편집 가능'),
    g: tdText('중앙은 배경 영상, 컨트롤은 가장자리에'),
    h: tdText('홈 · 게임 · 미디어 · 작업 화면으로 변신'),
    i: tdText('레일 + 스테이지 + 인스펙터 패널'),
    compact: tdText('작은 창에서 버튼만 딱 · 스트림덱처럼')
  };
  let mode = localStorage.getItem(MODE_KEY);
  if (!MODES.includes(mode)) mode = 'classic';
  let hMode = localStorage.getItem(H_KEY);
  if (!['home', 'game', 'media', 'work'].includes(hMode)) hMode = 'game';
  let shown = 'classic';        // what is on screen (may differ while editing)
  let tempClassic = false;      // classic forced while an editor is open
  let editRestore = null;       // window geometry before arranging enlarged it
  let editEnlarged = null;      // size arranging enlarged the window to
  let root = null, chrome = null, switcher = null;
  let sensors = {}, history = { cpu: [], gpu: [], ram: [] };
  let audio = { devices: [], sessions: [] }, master = null;
  let audioSig = '', draggingSlider = false;
  let sensorTimer = null, audioTimer = null;

  const h = (tag, cls, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  };
  const svgIcon = id => {
    const s = h('span', 'lx-ic');
    s.innerHTML = icon(icons[id] ? id : 'files');
    return s;
  };
  const esc = s => String(s ?? '');

  // A visible grip is the reliable way to move a frameless window when
  // every other pixel in a minimum-size top bar belongs to a control.
  // The old invisible drag strip could shrink behind the folder tabs and
  // chrome buttons, leaving compact mode with nowhere obvious to grab.
  function dragHandle(cls) {
    const grip = h('div', 'lx-drag-handle ' + (cls || ''));
    grip.title = tdText('끌어서 창 이동 · 두 번 눌러 전체화면 전환');
    grip.setAttribute('role', 'button');
    grip.setAttribute('aria-label', tdText('창 이동'));
    for (let i = 0; i < 6; i++) grip.append(h('i'));
    grip.addEventListener('pointerdown', e => {
      if (e.button !== 0 || !document.body.classList.contains('windowed')) return;
      e.preventDefault();
      e.stopPropagation();
      native('window_drag').catch(() => {});
    });
    grip.addEventListener('dblclick', e => {
      e.preventDefault();
      e.stopPropagation();
      toggleWindow();
    });
    return grip;
  }
  function makeDraggable(el) {
    el.title = tdText('끌어서 창 이동 · 두 번 눌러 전체화면 전환');
    el.addEventListener('pointerdown', e => {
      if (e.button !== 0 || !document.body.classList.contains('windowed')) return;
      if (e.target.closest('button,input,select,textarea,a')) return;
      e.preventDefault();
      native('window_drag').catch(() => {});
    });
    el.addEventListener('dblclick', e => {
      if (e.target.closest('button,input,select,textarea,a')) return;
      toggleWindow();
    });
    return el;
  }

  // ── shared pieces ────────────────────────────────────────────────────
  function clockBlock(cls) {
    const box = h('div', 'lx-clock ' + (cls || ''));
    const time = h('div', 'lx-time num');
    time.append(h('span', 'lx-hm', '--:--'), h('small', 'lx-sec num', '00'));
    box.append(time, h('div', 'lx-date', ''));
    return box;
  }
  function eqBars() {
    const eq = h('i', 'lx-eq');
    for (let i = 0; i < 7; i++) eq.append(h('b'));
    return eq;
  }
  function mediaControls(cls) {
    const row = h('div', 'lx-media-ctl ' + (cls || ''));
    for (const action of ['prev', 'play', 'next']) {
      const b = h('button', 'lx-ctl' + (action === 'play' ? ' lx-playbtn' : ''));
      b.dataset.media = action;
      b.setAttribute('aria-label', LABELS[action] || action);
      b.innerHTML = icon(action);
      b.onclick = () => invoke(action).then(() => setTimeout(window.music, 350));
      row.append(b);
    }
    return row;
  }
  function appButton(index, variant) {
    const src = document.querySelector('#grid [data-index="' + index + '"]');
    const id = layout[index];
    const b = h('button', 'lx-app lx-app-' + variant);
    b.dataset.appIndex = index;
    // Keep the compact layout's button geometry and its own long-press handler.
    // Copy the edited surface properties from the source on each folder repaint.
    if (src?.classList.contains('designed') && !src.classList.contains('factoryFinish')) {
      b.style.setProperty('--key-blur',src.style.getPropertyValue('--frost'));
      b.style.setProperty('--key-alpha',src.style.getPropertyValue('--surface'));
      b.classList.add('lx-custom-key');
    }
    const glyph = h('span', 'lx-app-ic');
    const srcGlyph = src && src.querySelector('svg,img');
    if (srcGlyph) glyph.append(srcGlyph.cloneNode(true));
    else glyph.innerHTML = icon(icons[id] ? id : 'files');
    const label = h('span', 'lx-app-label',
      (src && src.querySelector('span')?.textContent) || LABELS[id] || id);
    // Sensor buttons (system folder) show their live value on the button
    // itself, like the classic grid meter — the compact top sensor line
    // is a separate, toggleable summary.
    editor.beginPaint();
    const sensorKey = Widgets.resolve(id, editor.meta(index)).sensor;
    if (sensorKey) {
      b.classList.add('lx-app-sensor');
      const val = h('strong', 'lx-app-sensor-val num', '—');
      val.dataset.sensorVal = sensorKey;
      b.append(val, label);
    } else {
      b.append(glyph, label);
    }
    if (variant === 'deck' && hotkeyBadgeOn()) {
      const combo = effectiveHotkey(index, editor.meta(index));
      if (combo) b.append(h('span', 'lx-hotkey-badge', hotkeyLabel(combo)));
    }
    b.title = label.textContent;
    b.onclick = () => src && src.click();
    let pressTimer = null, pressX = 0, pressY = 0;
    const cancelPress = () => {
      clearTimeout(pressTimer); pressTimer = null;
      b.classList.remove('long-pressing');
    };
    b.addEventListener('pointerdown', e => {
      e.stopPropagation();
      if (e.button !== 0) return;
      cancelPress();
      pressX = e.clientX; pressY = e.clientY;
      b.classList.add('long-pressing');
      pressTimer = setTimeout(() => {
        cancelPress();
        openButtonEditor(index);
      }, 2000);
    });
    b.addEventListener('pointermove', e => {
      if (pressTimer && Math.hypot(e.clientX - pressX, e.clientY - pressY) > 28)
        cancelPress();
    });
    b.addEventListener('contextmenu', e => { e.preventDefault(); openButtonEditor(index); });
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel'])
      b.addEventListener(ev, cancelPress);
    return b;
  }
  function fillApps(container) {
    const variant = container.dataset.variant || 'cluster';
    const limit = Number(container.dataset.limit || 12);
    container.replaceChildren();
    for (let i = 0; i < Math.min(limit, layout.length); i++)
      container.append(appButton(i, variant));
  }
  function folderButtons() {
    return [...document.querySelectorAll('#profiles > button')];
  }
  function fillFolders(container) {
    const variant = container.dataset.variant || 'chips';
    container.replaceChildren();
    for (const src of folderButtons()) {
      const b = h('button', 'lx-folder lx-folder-' + variant);
      const glyph = h('span', 'lx-folder-ic');
      const srcGlyph = src.querySelector('svg,img');
      if (srcGlyph) glyph.append(srcGlyph.cloneNode(true));
      const label = h('span', 'lx-folder-label',
        src.querySelector('span')?.textContent || src.getAttribute('aria-label') || '');
      b.append(glyph, label);
      if (src.classList.contains('active')) b.classList.add('active');
      b.onclick = () => { src.click(); setTimeout(refreshStructure, 30); };
      container.append(b);
    }
  }
  function sensorTag(key, label, color, subKey) {
    const tag = h('div', 'lx-tag lx-tag-' + key);
    const dot = h('i', 'lx-dot'); dot.style.background = color;
    const name = h('b', '', label);
    const val = h('span', 'lx-tag-val num', '—');
    val.dataset.sensorVal = key;
    const sub = h('small', 'lx-tag-sub num', '');
    sub.dataset.sensorSub = subKey || key;
    tag.append(dot, name, val, sub);
    return tag;
  }
  function sensorBar(key, label) {
    const row = h('div', 'lx-bar-row');
    const val = h('span', 'lx-bar-val num', '—');
    val.dataset.sensorVal = key;
    const track = h('div', 'lx-bar-track');
    const fill = h('i', 'lx-bar-fill lx-fill-' + key);
    fill.dataset.sensorBar = key;
    track.append(fill);
    row.append(h('span', 'lx-bar-label', label), track, val);
    return row;
  }
  function ring(key, label, tempKey) {
    const box = h('div', 'lx-ring-box');
    const wrap = h('div', 'lx-ring-wrap');
    wrap.innerHTML =
      '<svg viewBox="0 0 120 120" class="lx-ring">' +
      '<circle class="lx-ring-bg" cx="60" cy="60" r="52"/>' +
      '<circle class="lx-ring-fg lx-ring-' + key + '" cx="60" cy="60" r="52" data-ring="' + key + '"/></svg>';
    const center = h('div', 'lx-ring-center');
    const val = h('strong', 'num', '—'); val.dataset.sensorVal = key;
    center.append(val, h('small', '', tdText('사용률')));
    wrap.append(center);
    const cap = h('div', 'lx-ring-cap');
    const temp = h('span', 'num', ''); temp.dataset.sensorSub = tempKey;
    cap.append(h('b', '', label), temp);
    box.append(wrap, cap);
    return box;
  }
  function graphSvg(cls, keys) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', cls);
    svg.setAttribute('viewBox', '0 0 1000 200');
    svg.setAttribute('preserveAspectRatio', 'none');
    for (const key of keys) {
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
      line.setAttribute('class', 'lx-line lx-line-' + key);
      line.dataset.graph = key;
      svg.append(line);
    }
    return svg;
  }
  function masterSlider(vertical) {
    const wrap = h('div', 'lx-master' + (vertical ? ' vertical' : ''));
    const input = h('input', 'lx-master-input');
    input.type = 'range'; input.min = 0; input.max = 100; input.value = 50;
    input.setAttribute('aria-label', tdText('전체 볼륨'));
    if (vertical) input.setAttribute('orient', 'vertical');
    const val = h('span', 'lx-master-val num', '—');
    input.addEventListener('pointerdown', () => draggingSlider = true);
    input.addEventListener('pointerup', () => draggingSlider = false);
    input.oninput = () => { val.textContent = input.value + '%'; };
    input.onchange = async () => {
      try {
        master = await native('audio_master', { level: input.valueAsNumber, muted: false });
        paintAudio();
      } catch (e) { toast(String(e)); }
    };
    wrap.append(input, val);
    return wrap;
  }
  function mixerBox(cls) {
    const box = h('div', 'lx-mixer ' + (cls || ''));
    box.append(h('div', 'lx-panel-title', tdText('앱별 볼륨')));
    box.append(h('div', 'lx-mixer-list'));
    return box;
  }
  function outputsBox(cls) {
    const box = h('div', 'lx-outputs ' + (cls || ''));
    box.append(h('div', 'lx-panel-title', tdText('출력 장치')));
    box.append(h('div', 'lx-outputs-list'));
    return box;
  }
  function gearButton() {
    const b = h('button', 'lx-gear');
    b.innerHTML = icon('options');
    b.setAttribute('aria-label', tdText('설정'));
    b.onclick = () => $('options').click();
    return b;
  }

  // ── G: living wallpaper ──────────────────────────────────────────────
  function buildG() {
    const page = h('section', 'lx-page lx-g');
    const shade = h('div', 'lx-g-shade');
    const clock = clockBlock('lx-g-clock');
    const word = h('div', 'lx-wordmark', 'DECKMONITOR');
    // Volume is a popup, not a permanent rail: only a small button is
    // visible normally so it never covers the horizon graph.
    const rail = h('div', 'lx-rail');
    rail.hidden = true;
    const railHead = h('div', 'lx-rail-head');
    const railClose = h('button', 'lx-rail-close', '×');
    railClose.setAttribute('aria-label', tdText('닫기'));
    railHead.append(h('div', 'lx-rail-label', tdText('볼륨')), railClose);
    rail.append(railHead);
    const railSlider = masterSlider(true);
    railSlider.classList.add('lx-rail-slider');
    const device = h('button', 'lx-rail-device');
    device.append(svgIcon('outputs'), h('span', 'lx-device-name', tdText('출력 장치')),
      h('small', '', tdText('눌러서 변경')));
    const mixerBtn = h('button', 'lx-rail-mixer', tdText('앱별 볼륨'));
    rail.append(railSlider, device, mixerBtn);
    const volumeFab = h('button', 'lx-volume-fab');
    volumeFab.append(svgIcon('outputs'),
      h('span', 'lx-volume-fab-val num', '—'));
    volumeFab.title = tdText('볼륨');
    volumeFab.setAttribute('aria-label', tdText('볼륨'));
    volumeFab.setAttribute('aria-expanded', 'false');
    const setVolumeOpen = open => {
      rail.hidden = !open;
      rail.classList.toggle('open', open);
      volumeFab.classList.toggle('active', open);
      volumeFab.setAttribute('aria-expanded', String(open));
      if (open) {paintAudio(true);applyElementEdits()}
    };
    rail.setOpen = setVolumeOpen;
    volumeFab.onclick = e => {
      e.stopPropagation();
      setVolumeOpen(rail.hidden);
    };
    railClose.onclick = () => setVolumeOpen(false);
    device.onclick = () => { setVolumeOpen(false); Mixer.open('outputs'); };
    mixerBtn.onclick = () => { setVolumeOpen(false); Mixer.open('mixer'); };
    page.addEventListener('pointerdown', e => {
      if (!rail.hidden && !rail.contains(e.target) &&
          !volumeFab.contains(e.target)) setVolumeOpen(false);
    });
    page.addEventListener('keydown', e => {
      if (e.key === 'Escape' && !rail.hidden) setVolumeOpen(false);
    });
    // sensor horizon
    const horizon = h('div', 'lx-horizon');
    const tags = h('div', 'lx-tags');
    tags.append(sensorTag('cpu', 'CPU', '#8ce9d9', 'cputemp'),
      sensorTag('gpu', 'GPU', '#ffb37a', 'gputemp'), sensorTag('ram', 'RAM', '#b6c8ff', 'ram'));
    horizon.append(tags, graphSvg('lx-horizon-svg', ['ram', 'gpu', 'cpu']));
    // bottom edge
    const bottom = h('div', 'lx-g-bottom');
    const media = h('div', 'lx-g-media');
    const songBox = h('div', 'lx-song-box');
    songBox.append(h('strong', 'lx-song', tdText('재생 대기 중')),
      h('small', 'lx-song-sub', tdText('미디어')));
    media.append(eqBars(), songBox, mediaControls());
    const folders = h('nav', 'lx-folders lx-g-folders');
    folders.dataset.variant = 'timeline';
    const apps = h('div', 'lx-apps lx-g-apps');
    apps.dataset.variant = 'cluster';
    apps.dataset.limit = 12;
    bottom.append(media, folders, apps, gearButton());
    page.append(shade, clock, word, volumeFab, rail, horizon, bottom);
    return page;
  }

  // ── H: mode switch ───────────────────────────────────────────────────
  function buildH() {
    const page = h('section', 'lx-page lx-h');
    page.append(h('div', 'lx-h-shade'));
    const top = h('div', 'lx-h-top');
    const clock = clockBlock('lx-h-clock');
    const tabs = h('nav', 'lx-h-tabs');
    for (const [id, label, ic] of [
      ['home', tdText('홈'), 'homeDock'], ['game', tdText('게임'), 'steam'],
      ['media', tdText('미디어'), 'mediaDock'], ['work', tdText('작업'), 'workDock']]) {
      const b = h('button', 'lx-h-tab' + (hMode === id ? ' active' : ''));
      b.dataset.hmode = id;
      b.append(svgIcon(ic), h('span', '', label));
      b.onclick = () => setHMode(id);
      tabs.append(b);
    }
    const deviceChip = h('button', 'lx-h-device');
    deviceChip.append(svgIcon('outputs'), h('span', 'lx-device-name', tdText('출력 장치')));
    deviceChip.onclick = () => Mixer.open('outputs');
    top.append(clock, tabs, deviceChip, gearButton());
    page.append(top);

    // home: scene centre, shelf bottom
    const home = h('div', 'lx-h-pane lx-h-home');
    home.dataset.pane = 'home';
    const homeClock = clockBlock('lx-h-home-clock');
    const homeMedia = h('div', 'lx-h-home-media');
    homeMedia.append(eqBars(), h('strong', 'lx-song', tdText('재생 대기 중')), mediaControls());
    const homeFolders = h('nav', 'lx-folders'); homeFolders.dataset.variant = 'chips';
    const homeApps = h('div', 'lx-apps lx-shelf'); homeApps.dataset.variant = 'shelf';
    home.append(homeClock, homeMedia, homeFolders, homeApps);
    page.append(home);

    // game
    const game = h('div', 'lx-h-pane lx-h-game');
    game.dataset.pane = 'game';
    const left = h('div', 'lx-h-game-left');
    const rings = h('div', 'lx-panel lx-rings');
    rings.append(ring('gpu', 'GPU', 'gputemp'), ring('cpu', 'CPU', 'cputemp'));
    const graphPanel = h('div', 'lx-panel lx-graph-panel');
    graphPanel.append(h('div', 'lx-panel-title', tdText('최근 60초') + ' · GPU · CPU · RAM'));
    graphPanel.append(graphSvg('lx-graph-svg', ['ram', 'gpu', 'cpu']));
    graphPanel.append(sensorBar('ram', 'RAM'), sensorBar('vrampercent', 'VRAM'));
    left.append(rings, graphPanel);
    const center = h('div', 'lx-h-game-center');
    center.append(h('small', 'lx-now-label', tdText('지금 재생 중')),
      h('strong', 'lx-song lx-song-big', tdText('재생 대기 중')),
      eqBars(), mediaControls('lx-media-ctl-big'));
    const right = h('div', 'lx-panel lx-h-game-right');
    right.append(mixerBox(), outputsBox());
    const shelf = h('div', 'lx-apps lx-shelf lx-h-shelf'); shelf.dataset.variant = 'shelf';
    game.append(left, center, right, shelf);
    page.append(game);

    // media
    const media = h('div', 'lx-h-pane lx-h-media');
    media.dataset.pane = 'media';
    const mediaMain = h('div', 'lx-h-media-main');
    const art = h('div', 'lx-art'); art.append(svgIcon('mediaDock'));
    mediaMain.append(art, h('small', 'lx-now-label', tdText('지금 재생 중')),
      h('strong', 'lx-song lx-song-huge', tdText('재생 대기 중')),
      eqBars(), mediaControls('lx-media-ctl-big'));
    const mediaSide = h('div', 'lx-panel lx-h-media-side');
    mediaSide.append(h('div', 'lx-panel-title', tdText('전체 볼륨')), masterSlider(false),
      mixerBox(), outputsBox());
    const mediaShelf = h('div', 'lx-apps lx-shelf lx-h-shelf'); mediaShelf.dataset.variant = 'shelf';
    media.append(mediaMain, mediaSide, mediaShelf);
    page.append(media);

    // work
    const work = h('div', 'lx-h-pane lx-h-work');
    work.dataset.pane = 'work';
    const workLeft = h('div', 'lx-panel lx-h-work-left');
    const workFolders = h('nav', 'lx-folders'); workFolders.dataset.variant = 'list';
    const workApps = h('div', 'lx-apps lx-work-apps'); workApps.dataset.variant = 'tile';
    workLeft.append(h('div', 'lx-panel-title', tdText('폴더')), workFolders, workApps);
    const workRight = h('div', 'lx-h-work-right');
    const workMedia = h('div', 'lx-panel lx-work-media');
    workMedia.append(eqBars(), h('strong', 'lx-song', tdText('재생 대기 중')), mediaControls());
    const workSensors = h('div', 'lx-panel lx-work-sensors');
    workSensors.append(h('div', 'lx-panel-title', tdText('시스템 상태')),
      sensorBar('cpu', 'CPU'), sensorBar('gpu', 'GPU'), sensorBar('ram', 'RAM'));
    const workAudio = h('div', 'lx-panel');
    workAudio.append(h('div', 'lx-panel-title', tdText('전체 볼륨')), masterSlider(false),
      mixerBox(), outputsBox());
    workRight.append(workMedia, workSensors, workAudio);
    work.append(workLeft, workRight);
    page.append(work);
    return page;
  }

  // ── I: spatial dashboard ─────────────────────────────────────────────
  function buildI() {
    const page = h('section', 'lx-page lx-i');
    page.append(h('div', 'lx-i-shade'));
    const rail = h('nav', 'lx-i-rail');
    const logo = h('div', 'lx-i-logo'); logo.append(svgIcon('strata'));
    const railFolders = h('div', 'lx-folders lx-i-folders');
    railFolders.dataset.variant = 'rail';
    rail.append(logo, railFolders, gearButton());
    const stage = h('div', 'lx-i-stage');
    const clock = clockBlock('lx-i-clock');
    const cards = h('div', 'lx-i-cards');
    const mediaCard = h('div', 'lx-panel lx-i-media');
    mediaCard.append(h('small', 'lx-now-label', tdText('지금 재생 중')),
      h('strong', 'lx-song', tdText('재생 대기 중')),
      h('div', 'lx-i-media-row'));
    mediaCard.lastChild.append(mediaControls(), eqBars());
    const sysCard = h('div', 'lx-panel lx-i-sys');
    const sysNums = h('div', 'lx-i-sys-nums');
    for (const [key, label] of [['gpu', 'GPU'], ['cpu', 'CPU']]) {
      const cell = h('div', 'lx-i-sys-cell');
      const val = h('strong', 'num', '—'); val.dataset.sensorVal = key;
      cell.append(h('small', '', label), val);
      sysNums.append(cell);
    }
    sysCard.append(h('div', 'lx-panel-title', tdText('시스템') + ' · ' + tdText('최근 60초')),
      sysNums, graphSvg('lx-graph-svg lx-i-graph', ['ram', 'gpu', 'cpu']));
    cards.append(mediaCard, sysCard);
    const shelf = h('div', 'lx-apps lx-shelf lx-i-shelf'); shelf.dataset.variant = 'shelf';
    stage.append(clock, cards, shelf);
    const inspector = h('aside', 'lx-panel lx-i-inspector');
    const sysBox = h('div', 'lx-i-section');
    sysBox.append(h('div', 'lx-panel-title', tdText('시스템 상태')),
      sensorBar('gpu', 'GPU'), sensorBar('cpu', 'CPU'),
      sensorBar('ram', 'RAM'), sensorBar('vrampercent', 'VRAM'));
    const mediaBox = h('div', 'lx-i-section');
    const mediaRow = h('div', 'lx-i-media-mini');
    const art = h('div', 'lx-art lx-art-small'); art.append(svgIcon('mediaDock'));
    mediaRow.append(art, h('strong', 'lx-song', tdText('재생 대기 중')), mediaControls());
    mediaBox.append(h('div', 'lx-panel-title', tdText('미디어')), mediaRow);
    const audioBox = h('div', 'lx-i-section');
    audioBox.append(mixerBox(),
      h('div', 'lx-panel-title', tdText('전체 볼륨')), masterSlider(false), outputsBox());
    const monitorBtn = h('button', 'lx-wide-btn', tdText('상세 모니터링'));
    monitorBtn.onclick = () => MonitorPanel.open();
    inspector.append(sysBox, mediaBox, audioBox, monitorBtn);
    page.append(rail, stage, inspector);
    return page;
  }

  // ── compact deck: stream-deck buttons only, small window ────────────
  function compactBgOn() {
    try { return localStorage.getItem(COMPACT_BG_KEY) === 'on'; } catch { return false; }
  }
  function paintCompactBg() {
    document.body.classList.toggle('compact-bg', compactBgOn());
    const btn = root?.querySelector('.lx-compact-bg-btn');
    if (btn) btn.classList.toggle('active', compactBgOn());
  }
  // Compact sensor strip is on unless the user explicitly turned it off.
  function compactSensorsOn() {
    try { return localStorage.getItem(COMPACT_SENSORS_KEY) !== 'off'; } catch { return true; }
  }
  function paintCompactSensors() {
    const on = compactSensorsOn();
    document.body.classList.toggle('compact-sensors-off', !on);
    const strip = root?.querySelector('.lx-compact-sensors');
    if (strip) strip.hidden = !on;
    const btn = root?.querySelector('.lx-compact-sensor-btn');
    if (btn) {
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', String(on));
    }
  }
  function compactSensorMini() {
    const strip = h('div', 'lx-compact-sensors');
    strip.setAttribute('role', 'status');
    strip.setAttribute('aria-label', tdText('센서 표시'));
    for (const [key, label, tempKey] of [
      ['cpu', 'CPU', 'cputemp'], ['ram', 'RAM', null], ['gpu', 'GPU', 'gputemp']]) {
      const item = h('span', 'lx-compact-sensor lx-compact-sensor-' + key);
      item.dataset.compactSensor = key;
      if (tempKey) item.dataset.compactTemp = tempKey;
      const name = h('b', 'lx-compact-sensor-name', label);
      name.dataset.short = label[0];
      const val = h('strong', 'lx-compact-sensor-val num', '—');
      val.dataset.sensorVal = key;
      item.append(h('i', 'lx-compact-sensor-dot'), name, val);
      if (tempKey) {
        const temp = h('small', 'lx-compact-sensor-temp num', '');
        temp.dataset.compactTempVal = tempKey;
        item.append(temp);
      }
      strip.append(item);
    }
    // The sensor line is also a broad, non-interactive grab area. This
    // matters at 480px, where it becomes the second row of the top bar.
    return makeDraggable(strip);
  }
  function updateCompactFolderFade() {
    const wrap = root?.querySelector('.lx-compact-folder-wrap');
    const folders = wrap?.querySelector('.lx-compact-folders');
    if (!wrap || !folders) return;
    const max = folders.scrollWidth - folders.clientWidth;
    // Both chevrons keep their slot whenever the strip overflows and
    // only grey out at the ends. They used to be display:none overlays
    // that appeared/disappeared with scroll position — vanishing
    // between pointerdown and pointerup eats the click, which felt
    // like the button randomly ignoring presses.
    wrap.classList.toggle('has-overflow', max > 4);
    wrap.classList.toggle('can-scroll-left', folders.scrollLeft > 4);
    wrap.classList.toggle('can-scroll-right', max > 4 && folders.scrollLeft < max - 4);
    const prev = wrap.querySelector('.lx-compact-folder-nav.prev');
    const next = wrap.querySelector('.lx-compact-folder-nav.next');
    if (prev) prev.disabled = folders.scrollLeft <= 4;
    if (next) next.disabled = max <= 4 || folders.scrollLeft >= max - 4;
  }
  async function stepVolume(delta) {
    const base = master && Number.isFinite(master.level) ? master.level : 50;
    const level = Math.min(100, Math.max(0, base + delta));
    try {
      master = await native('audio_master', { level, muted: false });
      paintAudio(true);
    } catch (e) { toast(String(e)); }
  }
  function buildCompact() {
    const page = h('section', 'lx-page lx-compact');
    // top bar: folder tabs + drag space (layout/window/settings live in chrome/gear)
    const top = h('div', 'lx-compact-top');
    const folders = h('nav', 'lx-folders lx-compact-folders');
    folders.dataset.variant = 'compacttabs';
    // Folder tabs scroll horizontally; edge fades + chevrons make that
    // obvious instead of a tab ending half-cut at the bar's edge.
    const folderWrap = h('div', 'lx-compact-folder-wrap');
    // Chevron presses act on pointerdown, not click: a tap whose
    // finger slides a few px (easy on a touch monitor) still counts,
    // and holding keeps scrolling. Steps accumulate into a target so
    // rapid taps add up instead of each smooth scrollBy replacing the
    // previous one. One step is at least one whole tab.
    let folderTarget = null, folderPressAt = 0;
    const folderStep = dir => {
      const max = Math.max(0, folders.scrollWidth - folders.clientWidth);
      const tab = folders.querySelector('.lx-folder');
      const tabW = tab ? tab.getBoundingClientRect().width + 8 : 0;
      const step = Math.max(tabW, Math.min(220, folders.clientWidth * 0.65));
      const base = folderTarget != null ? folderTarget : folders.scrollLeft;
      folderTarget = Math.min(max, Math.max(0, base + dir * step));
      folders.scrollTo({ left: folderTarget, behavior: 'smooth' });
    };
    folders.addEventListener('scroll', () => {
      if (folderTarget != null &&
          Math.abs(folders.scrollLeft - folderTarget) < 2)
        folderTarget = null;
      updateCompactFolderFade();
    }, { passive: true });
    const folderNav = (cls, glyph, label, dir) => {
      const btn = h('button', 'lx-compact-folder-nav ' + cls, glyph);
      btn.setAttribute('aria-label', tdText(label));
      btn.title = tdText(label);
      let delay = null, repeat = null;
      const stop = () => {
        clearTimeout(delay); clearInterval(repeat);
        delay = repeat = null;
        btn.classList.remove('pressing');
      };
      btn.addEventListener('pointerdown', e => {
        if (e.button !== 0 || btn.disabled) return;
        e.preventDefault();
        e.stopPropagation();
        folderPressAt = Date.now();
        btn.classList.add('pressing');
        try { btn.setPointerCapture(e.pointerId); } catch {}
        folderStep(dir);
        delay = setTimeout(() => {
          repeat = setInterval(() => {
            if (btn.disabled) { stop(); return; }
            folderStep(dir);
          }, 110);
        }, 380);
      });
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture'])
        btn.addEventListener(ev, stop);
      btn.addEventListener('contextmenu', e => e.preventDefault());
      // Keyboard / assistive activation arrives as a bare click.
      btn.onclick = () => {
        if (Date.now() - folderPressAt < 600 || btn.disabled) return;
        folderStep(dir);
      };
      return btn;
    };
    const folderPrev = folderNav('prev', '‹', '이전 폴더', -1);
    const folderNext = folderNav('next', '›', '다음 폴더', 1);
    folderWrap.append(folderPrev, folders, folderNext);
    // Keep a fixed, visible grip at the left edge even at 480x420. The
    // folder tabs scroll in the remaining space instead of consuming
    // the only place the user can grab to move the window.
    top.append(dragHandle('lx-compact-drag'), folderWrap, compactSensorMini());
    // button grid is the whole point
    const apps = h('div', 'lx-apps lx-compact-grid');
    apps.dataset.variant = 'deck';
    apps.dataset.limit = 24;
    // bottom mini strip: media + volume, nothing else
    const strip = h('div', 'lx-compact-strip');
    const media = h('div', 'lx-compact-media');
    media.append(eqBars(), h('strong', 'lx-song', tdText('재생 대기 중')),
      mediaControls('lx-media-ctl-compact'));
    const vol = h('div', 'lx-compact-vol');
    const down = h('button', 'lx-compact-vol-btn');
    down.innerHTML = icon('down');
    down.setAttribute('aria-label', tdText('볼륨 낮추기'));
    down.onclick = () => stepVolume(-5);
    const volVal = h('span', 'lx-vol-val num', '—');
    const up = h('button', 'lx-compact-vol-btn');
    up.innerHTML = icon('up');
    up.setAttribute('aria-label', tdText('볼륨 높이기'));
    up.onclick = () => stepVolume(5);
    const mixerBtn = h('button', 'lx-compact-vol-btn lx-compact-mixer-btn');
    mixerBtn.innerHTML = icon('sound');
    mixerBtn.setAttribute('aria-label', tdText('앱별 볼륨'));
    mixerBtn.onclick = () => Mixer.open('mixer');
    vol.append(down, volVal, up, mixerBtn);
    const sensorBtn = h('button', 'lx-compact-vol-btn lx-compact-sensor-btn');
    sensorBtn.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M3 12h4l2.5-6 4 12 2.5-6H21"/></svg>';
    sensorBtn.title = tdText('센서 표시');
    sensorBtn.setAttribute('aria-label', tdText('센서 표시'));
    sensorBtn.onclick = () => {
      try {
        localStorage.setItem(COMPACT_SENSORS_KEY, compactSensorsOn() ? 'off' : 'on');
      } catch {}
      paintCompactSensors();
      if (compactSensorsOn()) pollSensors();
    };
    const hotkeyBtn = h('button',
      'lx-compact-vol-btn lx-compact-hotkey-btn', tdText('단축키'));
    hotkeyBtn.title = tdText('단축키 표시');
    hotkeyBtn.setAttribute('aria-label', tdText('단축키 표시'));
    hotkeyBtn.classList.toggle('active', hotkeyBadgeOn());
    hotkeyBtn.setAttribute('aria-pressed', String(hotkeyBadgeOn()));
    hotkeyBtn.onclick = () => {
      try {
        localStorage.setItem(HOTKEY_BADGE_KEY, hotkeyBadgeOn() ? 'off' : 'on');
      } catch {}
      refreshStructure();
    };
    const bgBtn = h('button', 'lx-compact-bg-btn', tdText('배경'));
    bgBtn.onclick = () => {
      try { localStorage.setItem(COMPACT_BG_KEY, compactBgOn() ? 'off' : 'on'); } catch {}
      paintCompactBg();
    };
    strip.append(media, vol, sensorBtn, hotkeyBtn, bgBtn, gearButton());
    page.append(top, apps, strip);
    return page;
  }

  // ── compact-deck hotkeys ─────────────────────────────────────────────
  // Default: Ctrl+numpad mirroring the grid position (top row 7·8·9,
  // middle 4·5·6, bottom 1·2·3, fourth column / * −, then 0 · Enter +).
  // A button's meta.hotkey overrides it; null means no shortcut.
  const DEFAULT_HOTKEYS = [
    'ctrl+Numpad7', 'ctrl+Numpad8', 'ctrl+Numpad9', 'ctrl+NumpadDivide',
    'ctrl+Numpad4', 'ctrl+Numpad5', 'ctrl+Numpad6', 'ctrl+NumpadMultiply',
    'ctrl+Numpad1', 'ctrl+Numpad2', 'ctrl+Numpad3', 'ctrl+NumpadSubtract',
    'ctrl+Numpad0', 'ctrl+NumpadDecimal', 'ctrl+NumpadEnter', 'ctrl+NumpadAdd'
  ];
  function effectiveHotkey(index, meta) {
    if (meta && 'hotkey' in meta) return meta.hotkey || null;
    return DEFAULT_HOTKEYS[index] || null;
  }
  function hotkeyLabel(combo) {
    if (!combo) return '';
    return combo.split('+').map(part => ({
      ctrl: 'Ctrl', alt: 'Alt', shift: 'Shift', meta: 'Win'
    }[part] || part.replace(/^Numpad/, 'Num')
      .replace('Divide', '/').replace('Multiply', '*')
      .replace('Subtract', '−').replace('Add', '+')
      .replace('Decimal', '.').replace('Enter', '↵')
      .replace(/^Key/, '').replace(/^Digit/, ''))).join('+');
  }
  function comboFromEvent(e) {
    if (['Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) return null;
    const parts = [];
    if (e.ctrlKey) parts.push('ctrl');
    if (e.altKey) parts.push('alt');
    if (e.shiftKey) parts.push('shift');
    if (e.metaKey) parts.push('meta');
    parts.push(e.code);
    return parts.join('+');
  }
  function hotkeyBadgeOn() {
    try { return localStorage.getItem(HOTKEY_BADGE_KEY) !== 'off'; } catch { return true; }
  }
  function hotkeyScope() {
    try { return localStorage.getItem(HOTKEY_SCOPE_KEY) === 'app' ? 'app' : 'global'; }
    catch { return 'global'; }
  }
  function hotkeyVk(code) {
    if (/^Numpad[0-9]$/.test(code)) return 0x60 + Number(code.slice(6));
    const named = {
      NumpadDivide: 0x6f, NumpadMultiply: 0x6a, NumpadSubtract: 0x6d,
      NumpadAdd: 0x6b, NumpadDecimal: 0x6e, NumpadEnter: 0x0d,
      Space: 0x20, Enter: 0x0d, Tab: 0x09, Backspace: 0x08,
      ArrowLeft: 0x25, ArrowUp: 0x26, ArrowRight: 0x27, ArrowDown: 0x28,
      Home: 0x24, End: 0x23, PageUp: 0x21, PageDown: 0x22,
      Insert: 0x2d, Delete: 0x2e,
      Minus: 0xbd, Equal: 0xbb, BracketLeft: 0xdb, BracketRight: 0xdd,
      Semicolon: 0xba, Quote: 0xde, Comma: 0xbc, Period: 0xbe,
      Slash: 0xbf, Backslash: 0xdc, Backquote: 0xc0
    };
    if (named[code]) return named[code];
    if (/^Key[A-Z]$/.test(code)) return code.charCodeAt(3);
    if (/^Digit[0-9]$/.test(code)) return 0x30 + Number(code.slice(5));
    if (/^F([1-9]|1[0-2])$/.test(code)) return 0x70 + Number(code.slice(1)) - 1;
    return null;
  }
  // With NumLock off, Windows reports the same physical numpad keys as
  // navigation keys (Num7=Home, Num8=Up, ...). Register those aliases
  // too, otherwise Ctrl+numpad silently does nothing on such keyboards.
  const NUMPAD_NAV_VK = {
    Numpad7: 0x24, Numpad8: 0x26, Numpad9: 0x21, Numpad4: 0x25,
    Numpad5: 0x0c, Numpad6: 0x27, Numpad1: 0x23, Numpad2: 0x28,
    Numpad3: 0x22, Numpad0: 0x2d, NumpadDecimal: 0x2e
  };
  let hotkeySig = '';
  // Diagnostic state, shown multi-line in settings
  // (#pref-hotkey-status) so one screenshot shows registration counts,
  // per-shortcut OS errors, the keyboard-hook fallback state and the
  // last global / in-app inputs. In-memory only, never persisted.
  let hotkeyStatus = {
    state: 'idle', failed: [], failures: [], count: 0, total: 0,
    okCount: 0, buttonsOk: 0, buttonsTotal: 0,
    hook: 'off', hookError: null, error: null, listener: 'pending', listenerError: null,
    last: null, lastGlobal: null, lastKey: null, lastPress: null
  };
  let hotkeyErrorSig = '';
  const hotkeyTime = () =>
    new Date().toLocaleTimeString([], { hour12: false });
  function hotkeyDiagLabel(index) {
    try {
      return hotkeyLabel(effectiveHotkey(index, editor.meta(index))) ||
        (index + 1) + tdText('번 버튼');
    } catch {
      return (index + 1) + tdText('번 버튼');
    }
  }
  function paintHotkeyStatus() {
    // Mark the compact-deck button itself so a registration failure is
    // visible without opening settings (the settings element only
    // exists while the dialog is built).
    const btn = root?.querySelector('.lx-compact-hotkey-btn');
    if (btn) {
      const bad = hotkeyStatus.state === 'failed' ||
        hotkeyStatus.state === 'error';
      btn.classList.toggle('hotkey-failed', bad);
      btn.title = bad
        ? tdText('전역 단축키 등록 실패 — 설정에서 상태 확인')
        : tdText('단축키 표시');
    }
    const el = document.getElementById('pref-hotkey-status');
    if (!el) return;
    const s = hotkeyStatus;
    el.dataset.state = s.state;
    el.style.whiteSpace = 'pre-line';
    const counts = tdText('등록') + ' ' + s.okCount + '/' + s.total +
      tdText('건') + ' · ' + tdText('버튼') + ' ' + s.buttonsOk + '/' +
      s.buttonsTotal + tdText('개');
    const lines = [(
      s.state === 'registered'
        ? tdText('전역 단축키 등록됨') + ' · ' + counts
        : s.state === 'failed'
          ? tdText('전역 단축키 일부 등록 실패') + ' · ' + counts + ': ' +
            s.failed.map(hotkeyDiagLabel).join(', ') +
            (s.hook === 'on'
              ? ' · ' + tdText('훅 폴백으로 동작')
              : '')
          : s.state === 'error'
            ? tdText('전역 단축키 등록 오류')
            : hotkeyScope() === 'app'
              ? tdText('앱 내 단축키 사용 중')
              : tdText('전역 단축키 등록 대기')) +
      ' (' + tdText('범위') + ' ' +
      (hotkeyScope() === 'app' ? tdText('앱내') : tdText('전역')) +
      ' · ' + tdText('레이아웃') + ' ' + shown + ')'];
    if (s.state === 'idle' && s.total > 0)
      lines.push(tdText('마지막 전역 등록') + ': ' + counts +
        (s.failed.length
          ? ' · ' + tdText('사용 불가') + ' ' +
            s.failed.map(hotkeyDiagLabel).join(', ')
          : ''));
    // Every failed registration with its OS error, grouped by error so
    // a total failure stays one readable wrapped line, not 21 rows.
    const byError = new Map();
    for (const f of s.failures) {
      const key = f.error || '';
      if (!byError.has(key)) byError.set(key, []);
      byError.get(key).push(hotkeyDiagLabel(f.index) +
        (f.vk != null ? ' (vk 0x' + f.vk.toString(16) + ')' : ''));
    }
    for (const [error, items] of byError)
      lines.push(tdText('등록 실패') + ' ' + items.length + tdText('건') +
        ': ' + items.join(', ') +
        (error ? ' — ' + tdText('오류') + ' ' + error : ''));
    lines.push(tdText('키보드 훅 폴백') + ': ' + ({
      on: tdText('켜짐'),
      off: tdText('꺼짐 (전역 비활성)'),
      error: tdText('실패') + (s.hookError ? ' — ' + s.hookError : ''),
      unknown: tdText('알 수 없음 (구형식 응답)')
    }[s.hook] || s.hook));
    if (s.error)
      lines.push(tdText('동기화 오류') + ': ' + s.error);
    lines.push(tdText('이벤트 리스너') + ': ' + ({
      ok: tdText('등록됨'),
      pending: tdText('등록 중'),
      error: tdText('실패') + (s.listenerError ? ' — ' + s.listenerError : '')
    }[s.listener] || s.listener));
    lines.push(tdText('마지막 전역 수신') + ': ' +
      (s.lastGlobal || tdText('없음')));
    lines.push(tdText('마지막 앱내 키') + ': ' +
      (s.lastKey || tdText('없음')));
    lines.push(tdText('마지막 실행 버튼') + ': ' +
      (s.lastPress || tdText('없음')));
    el.textContent = lines.join('\n');
  }
  async function syncHotkeys() {
    let sig = '';
    try {
      const active = hotkeyScope() === 'global' &&
        !document.body.classList.contains('studio');
      const list = [];
      if (active) {
        editor.beginPaint();
        for (let i = 0; i < layout.length; i++) {
          const combo = effectiveHotkey(i, editor.meta(i));
          if (!combo) continue;
          const parts = combo.split('+');
          const vk = hotkeyVk(parts[parts.length - 1]);
          if (!vk) continue;
          const mods = (parts.includes('alt') ? 1 : 0) |
            (parts.includes('ctrl') ? 2 : 0) |
            (parts.includes('shift') ? 4 : 0) |
            (parts.includes('meta') ? 8 : 0) | 0x4000; // MOD_NOREPEAT
          list.push({ index: i, mods, vk });
          const alias = NUMPAD_NAV_VK[parts[parts.length - 1]];
          if (alias) list.push({ index: i, mods, vk: alias });
        }
      }
      sig = JSON.stringify(list);
      if (sig === hotkeySig) { paintHotkeyStatus(); return; }
      hotkeySig = sig;
      const raw = await native('hotkeys_set', { hotkeys: list });
      // New detailed results [{index, vk, ok, error}]; also accept the
      // old bare failed-index array so a mismatched backend still works.
      const entries = Array.isArray(raw) ? raw : [];
      const detailed = entries.some(e => e && typeof e === 'object');
      const results = entries.map(e => typeof e === 'number'
        ? { index: e, vk: null, ok: false, error: null }
        : {
            index: e?.index, vk: e?.vk ?? null,
            ok: !!e?.ok, error: e?.error ?? null
          });
      // index -1 is the pseudo-entry for fallback-hook install failure.
      const hookEntry = results.find(r => r.index === -1);
      const failures = results.filter(r => r.index >= 0 && !r.ok);
      // An alias can fail (another app owns Ctrl+Home) while the real
      // numpad code registered fine; only report a button unusable
      // when every registration for it failed.
      const totals = {}, failCounts = {};
      for (const item of list)
        totals[item.index] = (totals[item.index] || 0) + 1;
      for (const f of failures)
        failCounts[f.index] = (failCounts[f.index] || 0) + 1;
      const unusable = [...new Set(failures.map(f => f.index))]
        .filter(i => failCounts[i] >= (totals[i] || 1));
      const buttonsTotal = Object.keys(totals).length;
      // Leaving compact / switching to app scope unregisters
      // everything, but keep the last registration result for the
      // diagnostic: a settings screenshot from another layout should
      // still show how registration went, labelled as the last one.
      const keepPrev = !active && hotkeyStatus.total > 0;
      hotkeyStatus = {
        ...hotkeyStatus,
        state: !active ? 'idle'
          : unusable.length ? 'failed' : 'registered',
        failed: keepPrev ? hotkeyStatus.failed : unusable,
        failures: keepPrev ? hotkeyStatus.failures : failures,
        count: keepPrev ? hotkeyStatus.count : list.length,
        total: keepPrev ? hotkeyStatus.total : list.length,
        okCount: keepPrev ? hotkeyStatus.okCount
          : detailed
            ? results.filter(r => r.index >= 0 && r.ok).length
            : list.length - failures.length,
        buttonsOk: keepPrev
          ? hotkeyStatus.buttonsOk : buttonsTotal - unusable.length,
        buttonsTotal: keepPrev ? hotkeyStatus.buttonsTotal : buttonsTotal,
        hook: !active ? 'off'
          : hookEntry ? 'error'
          : detailed ? 'on' : 'unknown',
        hookError: hookEntry?.error || null,
        error: null
      };
      paintHotkeyStatus();
      // With the hook fallback on, a RegisterHotKey conflict no longer
      // means a dead shortcut, so don't alarm with a toast; the
      // failure is still marked on the button and in settings.
      if (unusable.length && hotkeyStatus.hook !== 'on')
        toast(tdText('단축키 등록 실패 (다른 프로그램과 충돌): ') +
          unusable.map(hotkeyDiagLabel).join(', '));
    } catch (e) {
      // Covers list building (editor.meta etc.) as well as the invoke:
      // a throw here used to leave hotkeys silently dead with the
      // status still claiming whatever it said before. Keep the last
      // successful counts (those registrations may still be live in
      // Rust) but flag the error, and do not remember the attempt as
      // done so the next refresh retries.
      hotkeySig = '';
      hotkeyStatus = {
        ...hotkeyStatus,
        state: 'error',
        error: String(e?.message || e)
      };
      paintHotkeyStatus();
      const errorSig = sig + '|' + hotkeyStatus.error;
      if (hotkeyErrorSig !== errorSig) {
        hotkeyErrorSig = errorSig;
        toast(tdText('전역 단축키 등록 오류') + ': ' + hotkeyStatus.error);
      }
    }
  }
  // The same physical press can now arrive up to three times
  // (RegisterHotKey event, hook event, in-app keydown); execute once.
  const lastPressAt = new Map();
  function flashCompactButton(btn) {
    if (!btn) return;
    // Visible press feedback even for buttons whose action shows
    // nothing (sensors etc.). Inline styles so this needs no
    // layouts.css rule; the class is there for tests/future CSS.
    if (!btn.classList.contains('hotkey-flash')) {
      btn._hotkeyFlashPrev = {
        outline: btn.style.outline,
        outlineOffset: btn.style.outlineOffset,
        filter: btn.style.filter,
        transition: btn.style.transition
      };
    }
    btn.classList.add('hotkey-flash');
    btn.style.transition =
      'filter .35s ease, outline-color .35s ease';
    btn.style.outline = '3px solid #ffd166';
    btn.style.outlineOffset = '-3px';
    btn.style.filter = 'brightness(1.65)';
    clearTimeout(btn._hotkeyFlashTimer);
    btn._hotkeyFlashTimer = setTimeout(() => {
      btn.classList.remove('hotkey-flash');
      const prev = btn._hotkeyFlashPrev || {};
      btn.style.outline = prev.outline || '';
      btn.style.outlineOffset = prev.outlineOffset || '';
      btn.style.filter = prev.filter || '';
      btn.style.transition = prev.transition || '';
    }, 380);
  }
  function pressCompactButton(index, source = 'global') {
    index = Number(index);
    if (!Number.isInteger(index) || index < 0) return false;
    const label = hotkeyDiagLabel(index);
    const time = hotkeyTime();
    // Record global arrivals even when they don't execute (wrong
    // layout, or de-duplicated behind the in-app keydown) so the
    // diagnostic distinguishes "never arrived" from "arrived".
    if (source !== 'app')
      hotkeyStatus.lastGlobal = label + ' ' + time;
    if (document.body.classList.contains('studio') || elEditing ||
        document.body.classList.contains('arranging') ||
        (document.hasFocus() && (document.querySelector('dialog[open]') ||
        document.activeElement?.matches('input:not([type=range]),select,textarea,[contenteditable=true]')))) {
      paintHotkeyStatus(); return false;
    }
    const now = Date.now();
    if (now - (lastPressAt.get(index) || 0) < 350) {
      paintHotkeyStatus();
      return false;
    }
    const btn = root?.querySelector(
      '.lx-compact-grid [data-app-index="' + index + '"]') ||
      document.querySelector('#grid [data-index="' + index + '"]');
    if (!btn) { paintHotkeyStatus(); return false; }
    lastPressAt.set(index, now);
    try { editor.beginPaint(); } catch {}
    hotkeyStatus.last = label + ' ' + time;
    hotkeyStatus.lastPress = (index + 1) + tdText('번 버튼') +
      ' (index ' + index + ', ' + label + ') ' + time + ' · ' +
      (source === 'app' ? tdText('앱내 키') : tdText('전역'));
    paintHotkeyStatus();
    flashCompactButton(btn);
    btn.click();
    return true;
  }
  window.CompactHotkeys = {
    effective: effectiveHotkey, label: hotkeyLabel, comboFromEvent,
    defaults: DEFAULT_HOTKEYS, press: pressCompactButton,
    get status() {
      return {
        ...hotkeyStatus,
        failed: [...hotkeyStatus.failed],
        failures: hotkeyStatus.failures.map(f => ({ ...f }))
      };
    }
  };

  // ── always on top ────────────────────────────────────────────────────
  // General setting for every layout; the compact deck has its own
  // setting so it can float like a Stream Deck, and leaving compact
  // returns to the general value. Both default to off — topmost only
  // when the user turns it on. Fullscreen always clears topmost;
  // returning to windowed re-applies it.
  function alwaysOnTop() {
    try { return localStorage.getItem(AOT_KEY) === 'on'; } catch { return false; }
  }
  function compactAlwaysOnTop() {
    try { return localStorage.getItem(COMPACT_AOT_KEY) === 'on'; } catch { return false; }
  }
  function applyAlwaysOnTop() {
    const enabled = document.body.classList.contains('windowed') &&
      (shown === 'compact' ? compactAlwaysOnTop() : alwaysOnTop());
    native('window_always_on_top', { enabled }).catch(() => {});
  }

  // ── solid-color background ───────────────────────────────────────────
  // Kind 'file' (default) keeps the existing image/video wallpaper
  // untouched; 'solid' hides the scene and pauses its video so no
  // decoding happens, in every layout including classic and compact.
  function bgKind() {
    try { return localStorage.getItem(BG_KIND_KEY) === 'solid' ? 'solid' : 'file'; }
    catch { return 'file'; }
  }
  function bgColor() {
    try { return localStorage.getItem(BG_COLOR_KEY) || '#0b1026'; }
    catch { return '#0b1026'; }
  }
  function applyBackground() {
    const solid = bgKind() === 'solid';
    document.body.classList.toggle('solid-bg', solid);
    document.body.style.setProperty('--solid-bg', bgColor());
    window.dispatchEvent(new Event('wall-kind'));
    const media = document.querySelector('#scene video');
    if (media) {
      if (solid) media.pause();
      else if (!document.body.classList.contains('still'))
        media.play().catch(() => {});
    }
  }

  // ── element editing for G/H/I/compact (0.18.8) ─────────────────────
  // Classic widgets could be long-pressed to move/resize/restyle, but
  // the overlay layouts' panels could not — the edit button only opened
  // the button editor on the classic screen. Every panel/section/shelf
  // in G/H/I/compact is now a tagged editable element: long-press (2s)
  // or right-click a panel, or press the chrome 편집 button, then drag
  // to move, drag the corner to resize, hide/show, and adjust
  // blur/opacity/corner radius per element. Placement is stored per
  // layout and per window-size bucket (like classic arranging), design
  // per layout+element; untouched elements keep their flow layout.
  const EL_KEY = 'touchdeck-element-edit-v1';
  const EL_DEFS = [
    // G living wallpaper
    ['g-clock', '.lx-g-clock', '시계'],
    ['g-volume-btn', '.lx-volume-fab', '볼륨 버튼'],
    ['g-volume', '.lx-rail', '볼륨 패널'],
    ['g-horizon', '.lx-horizon', '센서 그래프'],
    ['g-bottom', '.lx-g-bottom', '하단 바'],
    ['g-media', '.lx-g-media', '재생바'],
    ['g-folders', '.lx-g-folders', '폴더'],
    ['g-apps', '.lx-g-apps', '앱 모음'],
    // H mode switch (top row + each pane)
    ['h-clock', '.lx-h-clock', '시계'],
    ['h-tabs', '.lx-h-tabs', '모드 탭'],
    ['h-device', '.lx-h-device', '출력 장치'],
    ['h-home-clock', '.lx-h-home-clock', '홈 시계'],
    ['h-home-media', '.lx-h-home-media', '홈 재생바'],
    ['h-home-folders', '.lx-h-home .lx-folders', '홈 폴더'],
    ['h-home-shelf', '.lx-h-home .lx-shelf', '홈 앱 선반'],
    ['h-game-rings', '.lx-rings', '게임 게이지'],
    ['h-game-graph', '.lx-graph-panel', '게임 그래프'],
    ['h-game-center', '.lx-h-game-center', '게임 재생'],
    ['h-game-right', '.lx-h-game-right', '게임 볼륨 패널'],
    ['h-game-shelf', '.lx-h-game .lx-h-shelf', '게임 앱 선반'],
    ['h-media-main', '.lx-h-media-main', '미디어 재생'],
    ['h-media-side', '.lx-h-media-side', '미디어 볼륨 패널'],
    ['h-media-shelf', '.lx-h-media .lx-h-shelf', '미디어 앱 선반'],
    ['h-work-left', '.lx-h-work-left', '작업 폴더 패널'],
    ['h-work-media', '.lx-work-media', '작업 재생 패널'],
    ['h-work-sensors', '.lx-work-sensors', '시스템 상태 패널'],
    ['h-work-audio', '.lx-h-work-right > .lx-panel:last-child', '전체 볼륨 패널'],
    // I spatial dashboard
    ['i-rail', '.lx-i-rail', '왼쪽 레일'],
    ['i-clock', '.lx-i-clock', '시계'],
    ['i-media', '.lx-i-media', '재생 카드'],
    ['i-sys', '.lx-i-sys', '시스템 카드'],
    ['i-shelf', '.lx-i-shelf', '앱 선반'],
    ['i-inspector', '.lx-i-inspector', '인스펙터 패널'],
    ['i-sec-sys', '.lx-i-inspector .lx-i-section:nth-child(1)', '시스템 상태', 1],
    ['i-sec-media', '.lx-i-inspector .lx-i-section:nth-child(2)', '미디어', 1],
    ['i-sec-audio', '.lx-i-inspector .lx-i-section:nth-child(3)', '전체 볼륨', 1],
    // compact deck
    ['c-top', '.lx-compact-top', '상단 바'],
    ['c-folders', '.lx-compact-folder-wrap', '폴더 탭'],
    ['c-sensors', '.lx-compact-sensors', '센서 표시'],
    ['c-grid', '.lx-compact-grid', '버튼 그리드'],
    ['c-strip', '.lx-compact-strip', '하단 바'],
    ['c-media', '.lx-compact-media', '재생바'],
    ['c-vol', '.lx-compact-vol', '볼륨 조절']
  ];
  let elEditing = false, elSelected = null, elToolbar = null;
  const elBucket = () => innerHeight <= 560 ? 'short'
    : innerWidth <= 900 || innerWidth / innerHeight < 1.05 ? 'narrow' : 'wide';
  function elLoad() {
    try {
      const d = JSON.parse(localStorage.getItem(EL_KEY) || '{}');
      return d && typeof d === 'object' && !Array.isArray(d) ? d : {};
    } catch { return {}; }
  }
  const panelHistory=[];
  function elSave(data) {
    try {
      const previous=localStorage.getItem(EL_KEY);
      const json=JSON.stringify(data);
      if(json===previous)return true;
      localStorage.setItem(EL_KEY,json);
      if(elEditing){
        panelHistory.push(previous);
        if(panelHistory.length>30)panelHistory.shift();
      }
      return true;
    }
    catch { toast(tdEnglish?'Could not save panel changes':'패널 변경을 저장하지 못했어요'); }
  }
  function undoElement() {
    if(!panelHistory.length)return;
    stopElementDrag();
    const previous=panelHistory.at(-1);
    try {
      if(previous===null)localStorage.removeItem(EL_KEY);
      else localStorage.setItem(EL_KEY,previous);
    }catch{toast(tdEnglish?'Could not undo':'되돌리지 못했어요');return}
    panelHistory.pop();
    applyElementEdits();paintElToolbar();
  }
  function elCfg(id, create) {
    const data = elLoad();
    if (create) {
      if (!data[shown] || typeof data[shown]!=='object' || Array.isArray(data[shown])) data[shown]={};
      const value=data[shown][id];
      if (!value || typeof value!=='object' || Array.isArray(value)) data[shown][id]={};
      return { data, cfg: data[shown][id] };
    }
    return { data, cfg: (data[shown] || {})[id] || {} };
  }
  function tagElements() {
    if (!root) return;
    for (const [id, sel, name, glass] of EL_DEFS) {
      const el = root.querySelector(sel);
      if (!el || el.dataset.elId) continue;
      el.dataset.elId = id;
      el.dataset.elName = tdText(name);
      if (glass) el.classList.add('lx-el-glass');
      el.title = tdText('길게 눌러서 이 요소 편집');
    }
  }
  // Keep the original flex/grid slot when floating a panel. Pulling a child
  // out of flow without a slot used to move the other panels on first click.
  const elSlots = new WeakMap();
  function releaseSlot(el) {
    elSlots.get(el)?.remove();
    elSlots.delete(el);
    if (!el.classList.contains('lx-el-placed')) return;
    el.classList.remove('lx-el-placed');
    for (const p of ['left','top','width','height']) el.style.removeProperty(p);
  }
  function reserveSlot(el, rect) {
    let slot = elSlots.get(el);
    const id = el.dataset.elId;
    if (!slot && !el.classList.contains('lx-el-placed')) {
      const style = getComputedStyle(el);
      if (style.position === 'absolute' || style.position === 'fixed') return;
      slot = document.createElement('div');
      slot.className = 'lx-el-slot';
      slot.setAttribute('aria-hidden','true');
      for (const p of ['width','height','gridColumn','gridRow','alignSelf','order',
        'marginLeft','marginRight','marginTop','marginBottom','zoom']) slot.style[p] = style[p];
      el.before(slot);
      elSlots.set(el,slot);
    }
    // The compact grid fills the remaining space between the two bars.
    if (slot && (id === 'c-strip' || id === 'c-top')) {
      const fraction = id === 'c-strip' ? 1 - rect.y : rect.y + rect.h;
      slot.style.height = fraction * innerHeight / (slot.currentCSSZoom || 1) + 'px';
    }
  }
  function placeElement(el, rect) {
    if (!rect || ![rect.x,rect.y,rect.w,rect.h].every(Number.isFinite) ||
        rect.w <= 0 || rect.h <= 0 || !el.getClientRects().length) {
      releaseSlot(el);
      return;
    }
    reserveSlot(el,rect);
    el.classList.add('lx-el-placed');
    // A parent with a backdrop filter can be the fixed positioning origin.
    // Measure that origin, and account for design zoom exactly once.
    const zoom = el.currentCSSZoom || 1;
    const set = (key,value) => el.style.setProperty(key,value / zoom + 'px','important');
    const w = Math.min(rect.w,1), ht = Math.min(rect.h,1);
    set('width',w * innerWidth); set('height',ht * innerHeight);
    set('left',0); set('top',0);
    const origin = el.getBoundingClientRect();
    set('left',Math.max(0,Math.min(rect.x,1-w))*innerWidth-origin.left);
    set('top',Math.max(0,Math.min(rect.y,1-ht))*innerHeight-origin.top);
  }
  function applyElementEdits() {
    if (!root) return;
    tagElements();
    const bucket = elBucket(), settings = elLoad()[shown] || {};
    for (const el of root.querySelectorAll('[data-el-id]')) {
      const cfg = settings[el.dataset.elId] || {};
      // per-element design (blur / opacity / radius)
      const d = cfg.design || {};
      const setImp = (prop, value) => value == null
        ? el.style.removeProperty(prop)
        : el.style.setProperty(prop, value, 'important');
      setImp('backdrop-filter', typeof d.blur === 'number'
        ? 'blur(' + d.blur / 100 * 40 + 'px) saturate(1.15)' : null);
      setImp('-webkit-backdrop-filter', typeof d.blur === 'number'
        ? 'blur(' + d.blur / 100 * 40 + 'px) saturate(1.15)' : null);
      setImp('background', typeof d.alpha === 'number'
        ? 'color-mix(in srgb, var(--veil,#0a1026) ' + d.alpha + '%, transparent)'
        : null);
      setImp('border-radius', typeof d.radius === 'number'
        ? d.radius + 'px' : null);
      // hidden (ghosted while editing so it can be brought back)
      if (cfg.hidden && !elEditing) {
        if (el.style.display !== 'none')
          el.dataset.elPrevDisplay = el.style.display;
        el.style.display = 'none';
        el.classList.remove('lx-el-ghost');
      } else {
        if (el.style.display === 'none')
          el.style.display = el.dataset.elPrevDisplay || '';
        el.classList.toggle('lx-el-ghost', !!cfg.hidden && elEditing);
      }
      placeElement(el,cfg.rects?.[bucket]);
      el.classList.toggle('lx-el-selected',
        elEditing && el.dataset.elId === elSelected);
    }
  }
  function elSnapshotRect(el) {
    const r = el.getBoundingClientRect();
    return {
      x: r.left / innerWidth, y: r.top / innerHeight,
      w: r.width / innerWidth,
      h: r.height / innerHeight
    };
  }
  function elStoreRect(id, rect) {
    const { data, cfg } = elCfg(id, true);
    if(!cfg.rects || typeof cfg.rects!=='object' || Array.isArray(cfg.rects)) cfg.rects={};
    cfg.rects[elBucket()] = rect;
    elSave(data);
    applyElementEdits();paintElToolbar();
  }
  function elSelect(id) {
    elSelected = id;
    // Selecting an H pane element switches to that pane; selecting the
    // G volume panel opens its popup so the panel is actually visible.
    const pane = /^h-(home|game|media|work)-/.exec(id || '');
    if (pane && shown === 'h') setHMode(pane[1]);
    const rail = root?.querySelector('.lx-rail');
    if (rail && rail.hidden === (id === 'g-volume')) rail.setOpen(id === 'g-volume');
    if (id === 'c-sensors') {
      const strip = root?.querySelector('.lx-compact-sensors');
      if (strip) strip.hidden = false;
    }
    applyElementEdits();
    paintElToolbar();
  }
  function paintElToolbar() {
    if (!elToolbar) return;
    elToolbar.querySelector('.lx-el-undo').disabled=!panelHistory.length;
    const sel = elToolbar.querySelector('.lx-el-select');
    if (sel && elSelected) sel.value = elSelected;
    const { cfg } = elCfg(elSelected || '');
    const d = cfg.design || {};
    for (const [prop, def] of [['blur', 45], ['alpha', 8], ['radius', 24]]) {
      const input = elToolbar.querySelector('[data-el-prop="' + prop + '"]');
      const out = elToolbar.querySelector('[data-el-out="' + prop + '"]');
      if (!input) continue;
      input.value = typeof d[prop] === 'number' ? d[prop] : def;
      if (out) out.textContent = input.value + (prop === 'radius' ? 'px' : '%');
    }
    const hideBtn = elToolbar.querySelector('.lx-el-hide');
    if (hideBtn) hideBtn.textContent =
      cfg.hidden ? tdText('표시') : tdText('숨기기');
  }
  function clampToolbar(x,y) {
    if (!elToolbar || (x==null && !elToolbar.style.left)) return;
    const r=elToolbar.getBoundingClientRect();
    Object.assign(elToolbar.style,{
      left:Math.max(4,Math.min(innerWidth-r.width-4,x??r.left))+'px',
      top:Math.max(4,Math.min(innerHeight-r.height-4,y??r.top))+'px',
      bottom:'auto',transform:'none'
    });
  }
  function enterElementEdit(id) {
    if (shown === 'classic' || !root || elEditing) {
      if (elEditing && id) elSelect(id);
      return;
    }
    elEditing = true;
    document.body.classList.add('lx-element-editing');
    tagElements();
    // dashed outline + name label + resize corner on every element
    for (const el of root.querySelectorAll('[data-el-id]')) {
      if (getComputedStyle(el).position === 'static') {
        el.dataset.elWasStatic = '1';
        el.style.position = 'relative';
      }
      const label = h('span', 'lx-el-label', el.dataset.elName);
      const grip = h('span', 'lx-el-resize', '↘');
      el.append(label, grip);
    }
    elToolbar = h('div', 'lx-el-toolbar');
    elToolbar.setAttribute('role', 'toolbar');
    elToolbar.setAttribute('aria-label', tdText('요소 편집'));
    const sel = h('select', 'lx-el-select');
    sel.setAttribute('aria-label', tdText('편집할 요소'));
    for (const el of root.querySelectorAll('[data-el-id]'))
      sel.add(new Option(el.dataset.elName, el.dataset.elId));
    sel.onchange = () => elSelect(sel.value);
    const elTitle = h('strong', 'lx-el-toolbar-title', tdText('요소 편집'));
    elTitle.title = tdText('끌어서 도구 모음 이동');
    let grip = null;
    elTitle.addEventListener('pointerdown', e => {
      if (e.button!==0 || !e.isPrimary || grip) return;
      const r=elToolbar.getBoundingClientRect();
      grip={x:e.clientX-r.left,y:e.clientY-r.top,id:e.pointerId};
      elTitle.setPointerCapture(e.pointerId);
    });
    elTitle.addEventListener('pointermove', e => {
      if (!grip || e.pointerId!==grip.id) return;
      clampToolbar(e.clientX-grip.x,e.clientY-grip.y);
    });
    for (const ev of ['pointerup','pointercancel','lostpointercapture'])
      elTitle.addEventListener(ev,e=>{if(e.pointerId===grip?.id)grip=null});
    elToolbar.append(elTitle, sel);
    for (const [prop, label, min, max] of [
      ['blur', '블러', 0, 100], ['alpha', '불투명도', 0, 100],
      ['radius', '둥글기', 0, 48]]) {
      const row = h('label', 'lx-el-slider');
      const input = h('input');
      input.type = 'range'; input.min = min; input.max = max; input.step = 1;
      input.dataset.elProp = prop;
      input.setAttribute('aria-label', tdText(label));
      const out = h('output');
      out.dataset.elOut = prop;
      input.oninput = () => {
        if (!elSelected) return;
        const { data, cfg } = elCfg(elSelected, true);
        if(!cfg.design || typeof cfg.design!=='object' || Array.isArray(cfg.design)) cfg.design={};
        cfg.design[prop] = Number(input.value);
        elSave(data);
        applyElementEdits();
        paintElToolbar();
      };
      row.append(h('span', '', tdText(label)), input, out);
      elToolbar.append(row);
    }
    const hideBtn = h('button', 'lx-el-btn lx-el-hide', tdText('숨기기'));
    hideBtn.onclick = () => {
      if (!elSelected) return;
      const { data, cfg } = elCfg(elSelected, true);
      cfg.hidden = !cfg.hidden;
      elSave(data);
      applyElementEdits();
      paintElToolbar();
    };
    const resetBtn = h('button', 'lx-el-btn', tdText('기본 위치·디자인'));
    resetBtn.onclick = () => {
      if (!elSelected) return;
      const { data, cfg } = elCfg(elSelected, true);
      if (cfg.rects && typeof cfg.rects==='object') delete cfg.rects[elBucket()];
      delete cfg.design;
      delete cfg.hidden;
      elSave(data);
      applyElementEdits();
      paintElToolbar();
    };
    const btnEdit = h('button', 'lx-el-btn', tdText('버튼 편집'));
    btnEdit.onclick = () => { exitElementEdit(); openButtonEditor(0); };
    const doneBtn = h('button', 'lx-el-btn lx-el-done', tdText('완료'));
    doneBtn.onclick = () => exitElementEdit();
    const undoBtn=h('button','lx-el-btn lx-el-undo',tdText('되돌리기'));
    undoBtn.onclick=undoElement;
    elToolbar.append(undoBtn, hideBtn, resetBtn, btnEdit, doneBtn);
    document.body.append(elToolbar);
    const first = id || root.querySelector('[data-el-id]')?.dataset.elId;
    elSelect(first);
    toast(tdText('요소를 끌어서 이동 · 모서리로 크기 조절'));
  }
  function exitElementEdit() {
    if (!elEditing) return;
    stopElementDrag();
    root?.querySelector('.lx-rail')?.setOpen(false);
    if(shown==='compact')paintCompactSensors();
    elEditing = false;
    panelHistory.length=0;
    elSelected = null;
    document.body.classList.remove('lx-element-editing');
    elToolbar?.remove();
    elToolbar = null;
    if (root) {
      for (const el of root.querySelectorAll('[data-el-id]')) {
        el.querySelectorAll(':scope > .lx-el-label, :scope > .lx-el-resize')
          .forEach(n => n.remove());
        if (el.dataset.elWasStatic) {
          el.style.position = '';
          delete el.dataset.elWasStatic;
        }
        el.classList.remove('lx-el-selected', 'lx-el-ghost');
      }
    }
    applyElementEdits();
  }
  // Drag / resize / select while editing; long-press + right-click to
  // enter editing from a panel, exactly like classic widgets.
  let elDrag = null, elPress = null, elSuppressClick = false;
  function stopPress() {
    if (!elPress) return;
    clearTimeout(elPress.timer);
    elPress.el.classList.remove('long-pressing');
    elPress = null;
  }
  function stopElementDrag(commit = false) {
    stopPress();
    const d = elDrag;
    if (!d) return;
    elDrag = null;
    if (d.el.hasPointerCapture(d.pointer)) d.el.releasePointerCapture(d.pointer);
    d.preview?.remove();
    if (!commit || !d.preview || !elEditing || d.bucket !== elBucket() ||
        !d.el.isConnected || d.width !== innerWidth || d.height !== innerHeight) return;
    if (!d.next) {
      toast(tdEnglish ? 'Occupied area · position unchanged' : '다른 패널과 겹쳐 원래 위치를 유지했어요');
      return;
    }
    if (['x','y','w','h'].some(k => Math.abs(d.rect[k]-d.next[k])>1e-6))
      elStoreRect(d.el.dataset.elId,d.next);
  }
  function obstacles(el) {
    // Containers intentionally enclose their own children. A hidden H pane
    // or a transient volume popup should never block a drop on the page.
    const id = el.dataset.elId;
    if (id === 'g-volume') return [];
    return [...root.querySelectorAll('[data-el-id]')].filter(other=>{
      const key = other.dataset.elId;
      if (other.contains(el) || el.contains(other) || other.classList.contains('lx-el-ghost') ||
          key === 'g-volume' || !other.getClientRects().length) return false;
      if (key === 'c-grid' && ['c-top','c-strip'].includes(id) &&
          !other.classList.contains('lx-el-placed')) return false;
      return true;
    }).map(elSnapshotRect);
  }
  document.addEventListener('pointerdown', e => {
    if (shown === 'classic' || !root || e.button !== 0 || elDrag) return;
    stopPress();
    elSuppressClick = false;
    if (!e.isPrimary || e.target.closest('.lx-el-toolbar, .lx-chrome, dialog, .lx-switcher')) return;
    const el = e.target.closest('[data-el-id]');
    if (!el) return;
    if (elEditing) {
      e.preventDefault();
      e.stopPropagation();
      const resizing = !!e.target.closest('.lx-el-resize');
      elSelect(el.dataset.elId);
      el.setPointerCapture(e.pointerId);
      elDrag = {el,resizing,pointer:e.pointerId,bucket:elBucket(),rect:elSnapshotRect(el),
        startX:e.clientX,startY:e.clientY,width:innerWidth,height:innerHeight,
        threshold:e.pointerType==='touch'?7:4};
      return;
    }
    if (e.target.closest('button, input, select, textarea, a, [data-app-index]')) return;
    const id = el.dataset.elId, x = e.clientX, y = e.clientY;
    el.classList.add('long-pressing');
    const timer = setTimeout(() => {
      stopPress();
      if (!el.isConnected || elEditing) return;
      elSuppressClick = true;
      enterElementEdit(id);
    }, 2000);
    elPress = { timer, el, x, y, pointer:e.pointerId };
  }, true);
  function moveElement(e) {
    if (elPress && e.pointerId === elPress.pointer &&
        Math.hypot(e.clientX-elPress.x,e.clientY-elPress.y)>12) stopPress();
    const d = elDrag;
    if (!d || e.pointerId !== d.pointer) return;
    if (d.width !== innerWidth || d.height !== innerHeight || !d.el.isConnected)
      return stopElementDrag();
    const dx=e.clientX-d.startX,dy=e.clientY-d.startY;
    if (!d.preview) {
      if (Math.hypot(dx,dy)<d.threshold) return;
      d.walls=obstacles(d.el);
      d.preview=h('div','lx-drop-preview');
      document.body.append(d.preview);
    }
    const r=HomeLayout.drag(d.rect,dx,dy,d.width,d.height,d.resizing,false);
    d.next=HomePlacement.limit(d.rect,r,d.walls,d.width,d.height,d.resizing,96);
    const p=d.next||r;
    d.preview.classList.toggle('blocked',!d.next);
    Object.assign(d.preview.style,{left:p.x*100+'%',top:p.y*100+'%',width:p.w*100+'%',height:p.h*100+'%'});
  }
  document.addEventListener('pointermove',moveElement,true);
  for (const ev of ['pointerup','pointercancel','lostpointercapture']) {
    document.addEventListener(ev,e=>{
      if (e.pointerId===elPress?.pointer) stopPress();
      if (e.pointerId!==elDrag?.pointer) return;
      if (ev==='pointerup') moveElement(e);
      stopElementDrag(ev==='pointerup');
    },true);
  }
  for (const ev of ['blur','resize']) window.addEventListener(ev,()=>stopElementDrag());
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stopElementDrag()});
  document.addEventListener('click', e => {
    if (elSuppressClick) {
      elSuppressClick = false;
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (!elEditing) return;
    if (e.target.closest('.lx-el-toolbar')) return;
    if (e.target.closest('.lx-chrome')) { exitElementEdit(); return; }
    e.preventDefault();
    e.stopPropagation();
  }, true);
  document.addEventListener('contextmenu', e => {
    if (shown === 'classic' || !root || elEditing) return;
    const el = e.target.closest('[data-el-id]');
    if (!el || e.target.closest('[data-app-index]')) return;
    e.preventDefault();
    enterElementEdit(el.dataset.elId);
  }, true);
  document.addEventListener('keydown', e => {
    if (elEditing && (e.ctrlKey||e.metaKey) && e.key.toLowerCase()==='z') {
      e.preventDefault();e.stopImmediatePropagation();undoElement();
    }
    if (elEditing && e.key === 'Escape') {
      if (elDrag) stopElementDrag(); else exitElementEdit();
    }
  }, true);
  window.ElementEdit = {
    enter: enterElementEdit, exit: exitElementEdit,
    apply: applyElementEdits, key: EL_KEY,
    get editing() { return elEditing; },
    get selected() { return elSelected; }
  };

  // ── chrome: layout switcher, window controls, drag/resize ───────────
  function buildChrome() {
    chrome = h('div', 'lx-chrome');
    const layoutBtn = h('button', 'lx-chrome-btn lx-layout-btn');
    layoutBtn.append(svgIcon('homeDock'), h('span', 'lx-layout-name', NAMES[mode]));
    layoutBtn.setAttribute('aria-label', tdText('레이아웃 변경'));
    layoutBtn.onclick = openSwitcher;
    const winBtn = h('button', 'lx-chrome-btn lx-window-btn');
    winBtn.append(h('span', '', tdText('창모드')));
    winBtn.setAttribute('aria-label', tdText('전체화면 / 창모드 전환'));
    winBtn.onclick = toggleWindow;
    const editBtn = h('button', 'lx-chrome-btn lx-edit-btn', tdText('편집'));
    editBtn.setAttribute('aria-label', tdText('요소 편집'));
    editBtn.title = tdText('요소 편집 (패널을 길게 누르거나 우클릭해도 열립니다)');
    editBtn.onclick = () => shown === 'classic'
      ? openButtonEditor(0)
      : elEditing ? exitElementEdit() : enterElementEdit();
    const minBtn = h('button', 'lx-chrome-btn lx-min-btn', '–');
    minBtn.setAttribute('aria-label', tdText('최소화'));
    minBtn.onclick = () => native('window_minimize').catch(() => {});
    // Compact has its own grip in its top bar; every other layout gets
    // the same visible grip beside the window controls in windowed mode.
    chrome.append(dragHandle('lx-chrome-drag'), layoutBtn, editBtn, winBtn, minBtn);

    const drag = makeDraggable(h('div', 'lx-dragbar'));
    document.body.append(drag);

    for (const dir of ['north', 'south', 'east', 'west',
      'north-east', 'north-west', 'south-east', 'south-west']) {
      const edge = h('div', 'lx-resize lx-resize-' + dir);
      edge.addEventListener('pointerdown', async e => {
        if (e.button !== 0 || !document.body.classList.contains('windowed')) return;
        e.preventDefault();
        let state = null;
        try { state = await native('window_state'); } catch {}
        const scale = state?.scale || devicePixelRatio || 1;
        const start = {
          x: e.screenX, y: e.screenY, w: innerWidth, h: innerHeight,
          left: state ? state.x / scale : screenX, top: state ? state.y / scale : screenY
        };
        let queued = null;
        const move = ev => {
          const dx = ev.screenX - start.x, dy = ev.screenY - start.y;
          let { w, h: ht, left, top } = start;
          if (dir.includes('east')) w += dx;
          if (dir.includes('west')) { w -= dx; left += dx; }
          if (dir.includes('south')) ht += dy;
          if (dir.includes('north')) { ht -= dy; top += dy; }
          w = Math.max(480, w); ht = Math.max(420, ht);
          if (dir.includes('west')) left = start.left + (start.w - w);
          if (dir.includes('north')) top = start.top + (start.h - ht);
          queued = { width: w, height: ht, x: left, y: top };
          requestAnimationFrame(() => {
            if (queued) { native('window_resize_to', queued).catch(() => {}); queued = null; }
          });
        };
        const up = () => {
          removeEventListener('pointermove', move);
          removeEventListener('pointerup', up);
          native('window_save').catch(() => {});
        };
        addEventListener('pointermove', move);
        addEventListener('pointerup', up);
      });
      document.body.append(edge);
    }
    document.body.append(chrome);
    const measureChrome = () => document.body.style.setProperty(
      '--lx-chrome-w', Math.ceil(chrome.getBoundingClientRect().width) + 'px');
    new ResizeObserver(measureChrome).observe(chrome);
    requestAnimationFrame(measureChrome);
  }

  function openSwitcher() {
    closeSwitcher();
    switcher = h('div', 'lx-switcher');
    const card = h('div', 'lx-switcher-card');
    card.append(h('h2', '', tdText('레이아웃')));
    const grid = h('div', 'lx-switcher-grid');
    for (const id of MODES) {
      const b = h('button', 'lx-switcher-item' + (mode === id ? ' active' : ''));
      const diagram = h('span', 'lx-diagram lx-diagram-' + id);
      diagram.innerHTML = '<i></i><i></i><i></i><i></i>';
      b.append(diagram, h('strong', '', NAMES[id]), h('small', '', DESCS[id]));
      b.onclick = () => { setMode(id); closeSwitcher(); };
      grid.append(b);
    }
    card.append(grid);
    const foot = h('div', 'lx-switcher-foot');
    const mkBtn = (label, fn) => {
      const b = h('button', 'lx-wide-btn', label);
      b.onclick = () => { closeSwitcher(); fn(); };
      foot.append(b);
    };
    mkBtn(tdText('설정'), () => $('options').click());
    mkBtn(tdText('버튼 편집'), () => openButtonEditor(0));
    mkBtn(tdText('앱별 볼륨'), () => Mixer.open('mixer'));
    mkBtn(tdText('상세 모니터링'), () => MonitorPanel.open());
    mkBtn(tdText('창모드') + ' / ' + tdText('전체화면'), toggleWindow);
    card.append(foot);
    const close = h('button', 'lx-switcher-close', tdText('닫기'));
    close.onclick = closeSwitcher;
    card.append(close);
    switcher.append(card);
    switcher.addEventListener('pointerdown', e => {
      if (e.target === switcher) closeSwitcher();
    });
    document.body.append(switcher);
  }
  function closeSwitcher() { switcher?.remove(); switcher = null; }

  function openButtonEditor(index) {
    // Never stack editors: if placement editing (or the button editor
    // itself) is already open, a second editor on top corrupts both.
    if (document.body.classList.contains('arranging') ||
        document.body.classList.contains('studio')) return;
    // The button editor paints on the classic grid; show classic while it
    // is open and return to the chosen layout when it closes. The editor
    // is responsive at small sizes, so the window itself does not move.
    if (shown !== 'classic') { tempClassic = true; applyShown('classic'); }
    editor.start(index);
  }

  // Placement editing needs a real canvas: from a small window it opens
  // cramped and half off-screen. Enlarge the window for the duration and
  // put it back exactly as it was (size and position) when it closes.
  async function enlargeForArranging() {
    // Edit at the current window size/layout as-is; enlarging to a
    // fullscreen-like canvas made placement impossible to judge.
    return;
    if (editRestore) return;
    try {
      const state = await native('window_state');
      if (state.fullscreen) return;
      if (innerWidth >= 1280 && innerHeight >= 800) return;
      const scale = state.scale || devicePixelRatio || 1;
      const availW = screen.availWidth || 1280, availH = screen.availHeight || 800;
      const width = Math.max(innerWidth, Math.min(1280, availW));
      const height = Math.max(innerHeight, Math.min(800, availH));
      const left = state.x != null ? state.x / scale : screenX;
      const top = state.y != null ? state.y / scale : screenY;
      editRestore = { width: innerWidth, height: innerHeight, x: left, y: top };
      editEnlarged = { width, height };
      await native('window_resize_to', {
        width, height,
        x: Math.min(Math.max(left, screen.availLeft || 0),
          Math.max(screen.availLeft || 0, (screen.availLeft || 0) + availW - width)),
        y: Math.min(Math.max(top, screen.availTop || 0),
          Math.max(screen.availTop || 0, (screen.availTop || 0) + availH - height))
      });
    } catch { editRestore = null; editEnlarged = null; }
  }
  async function restoreAfterArranging() {
    if (!editRestore) return;
    const restore = editRestore, enlarged = editEnlarged;
    editRestore = null; editEnlarged = null;
    try {
      const state = await native('window_state');
      if (state.fullscreen) return;
      // Only shrink back if the window is still the size we enlarged it
      // to; a size the user chose during editing wins.
      if (Math.abs(innerWidth - enlarged.width) <= 24 &&
          Math.abs(innerHeight - enlarged.height) <= 24)
        await native('window_resize_to', restore);
      // Persist whatever size we ended at (restored or user-chosen), and
      // keep the compact deck's remembered size in sync with it.
      if (mode === 'compact') {
        try {
          localStorage.setItem(COMPACT_SIZE_KEY, JSON.stringify({
            width: Math.abs(innerWidth - enlarged.width) <= 24 ? restore.width : innerWidth,
            height: Math.abs(innerHeight - enlarged.height) <= 24 ? restore.height : innerHeight
          }));
        } catch {}
      }
      setTimeout(() => native('window_save').catch(() => {}), 700);
    } catch {}
  }

  // ── mode application ─────────────────────────────────────────────────
  function compactSavedSize() {
    try {
      const raw = JSON.parse(localStorage.getItem(COMPACT_SIZE_KEY) || 'null');
      if (raw && raw.width >= 480 && raw.height >= 420)
        return { width: Math.round(raw.width), height: Math.round(raw.height) };
    } catch {}
    return null;
  }
  // Entering the compact deck drops to a small window once: the preset
  // (760x560) the first time, then whatever size the user left it at.
  // Leaving compact never resizes the window back.
  async function enterCompactWindow() {
    try {
      let state = await native('window_state');
      if (state.fullscreen) {
        state = await native('window_toggle');
        document.body.classList.toggle('windowed', !state.fullscreen);
        const btn = chrome?.querySelector('.lx-window-btn span');
        if (btn) btn.textContent = state.fullscreen ? tdText('창모드') : tdText('전체화면');
      }
      const size = compactSavedSize() || COMPACT_PRESET;
      const scale = state.scale || devicePixelRatio || 1;
      await native('window_resize_to', {
        width: size.width, height: size.height,
        x: state.x != null ? state.x / scale : undefined,
        y: state.y != null ? state.y / scale : undefined
      });
      native('window_save').catch(() => {});
      applyAlwaysOnTop();
    } catch {}
  }
  function setMode(next) {
    if (document.body.classList.contains('studio') ||
        document.body.classList.contains('arranging')) return;
    const prev = mode;
    mode = next;
    try { localStorage.setItem(MODE_KEY, mode); } catch {}
    tempClassic = false;
    applyShown(mode);
    if (next === 'compact' && prev !== 'compact') enterCompactWindow();
    toast(tdText('레이아웃') + ': ' + NAMES[mode]);
  }
  function cycleMode(step) {
    const idx = MODES.indexOf(mode);
    setMode(MODES[(idx + step + MODES.length) % MODES.length]);
  }
  function setHMode(next) {
    hMode = next;
    try { localStorage.setItem(H_KEY, hMode); } catch {}
    if (shown === 'h') {paintHMode();applyElementEdits()}
  }
  function paintHMode() {
    if (!root) return;
    for (const tab of root.querySelectorAll('.lx-h-tab'))
      tab.classList.toggle('active', tab.dataset.hmode === hMode);
    for (const pane of root.querySelectorAll('.lx-h-pane'))
      pane.hidden = pane.dataset.pane !== hMode;
  }
  function applyShown(next) {
    if (elEditing) exitElementEdit();
    stopPress();
    // Re-register on every layout change so the diagnostic and the
    // hook fallback always reflect the current layout, never a stale
    // registration from a previous one.
    hotkeySig = '';
    shown = next;
    document.body.dataset.layout = next;
    // Idle clock works in every layout; switching layouts re-arms the
    // timer (compact can be exempted in settings).
    if (!document.body.classList.contains('rest') &&
        typeof schedule === 'function') schedule();
    // Classic is the original v0.16.2 screen exactly as the user set it
    // up: the Aurora design layer must not touch it. It only applies to
    // the new layouts (and their shared panels while they are shown).
    const aurora = document.getElementById('auroraCss');
    if (aurora) aurora.disabled = next === 'classic';
    const nameEl = chrome?.querySelector('.lx-layout-name');
    if (nameEl) nameEl.textContent = NAMES[mode];
    root?.remove(); root = null;
    if (next === 'classic') {
      stopPolling(); syncHotkeys(); applyAlwaysOnTop(); return;
    }
    root = h('div', 'lx-root');
    root.append(next === 'g' ? buildG() : next === 'h' ? buildH()
      : next === 'compact' ? buildCompact() : buildI());
    document.body.append(root);
    if (next === 'h') paintHMode();
    if (next === 'compact') { paintCompactBg(); paintCompactSensors(); }
    tagElements();
    refreshStructure();
    applyElementEdits();
    paintClock(); paintMedia(); paintSensors(); paintAudio(true);
    startPolling(); syncHotkeys(); applyAlwaysOnTop();
  }
  function refreshStructure() {
    if (!root) return;
    for (const c of root.querySelectorAll('.lx-apps')) fillApps(c);
    for (const c of root.querySelectorAll('.lx-folders')) fillFolders(c);
    applyElementEdits();
    requestAnimationFrame(updateCompactFolderFade);
    syncHotkeys();
  }

  // ── painting ─────────────────────────────────────────────────────────
  function paintClock() {
    if (!root) return;
    const now = new Date();
    const hm = String(now.getHours()).padStart(2, '0') + ':' +
      String(now.getMinutes()).padStart(2, '0');
    const sec = String(now.getSeconds()).padStart(2, '0');
    const date = now.toLocaleDateString(tdEnglish ? 'en-US' : 'ko-KR',
      { month: 'long', day: 'numeric', weekday: 'long' });
    for (const el of root.querySelectorAll('.lx-hm')) el.textContent = hm;
    for (const el of root.querySelectorAll('.lx-sec')) el.textContent = sec;
    for (const el of root.querySelectorAll('.lx-date')) el.textContent = date;
  }
  function paintMedia() {
    if (!root) return;
    const title = $('song')?.textContent || tdText('재생 대기 중');
    const live = $('eq')?.classList.contains('live');
    for (const el of root.querySelectorAll('.lx-song')) {
      el.textContent = title; el.title = title;
    }
    for (const el of root.querySelectorAll('.lx-eq'))
      el.classList.toggle('live', !!live);
    for (const b of root.querySelectorAll('.lx-playbtn'))
      b.innerHTML = live
        ? '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>'
        : icon('play');
  }
  const fmtVal = (key, v) => {
    if (!Number.isFinite(v)) return '—';
    if (key === 'vram') return v.toFixed(1) + 'GiB';
    if (key.endsWith('temp')) return Math.round(v) + '°';
    if (key.endsWith('clock')) return Math.round(v) + 'MHz';
    if (key === 'fan') return Math.round(v) + 'RPM';
    return Math.round(v) + '%';
  };
  function paintSensors() {
    if (!root) return;
    for (const el of root.querySelectorAll('[data-sensor-val]'))
      el.textContent = fmtVal(el.dataset.sensorVal, sensors[el.dataset.sensorVal]);
    for (const el of root.querySelectorAll('[data-sensor-sub]')) {
      const key = el.dataset.sensorSub;
      el.textContent = key === 'ram' && Number.isFinite(sensors.used)
        ? sensors.used.toFixed(1) + 'GB'
        : fmtVal(key, sensors[key]) === '—' ? '' : fmtVal(key, sensors[key]) + (key.endsWith('temp') ? 'C' : '');
    }
    for (const el of root.querySelectorAll('[data-sensor-bar]')) {
      const v = sensors[el.dataset.sensorBar];
      el.style.width = (Number.isFinite(v) ? Math.min(100, Math.max(0, v)) : 0) + '%';
    }
    for (const el of root.querySelectorAll('[data-ring]')) {
      const v = sensors[el.dataset.ring];
      const c = 2 * Math.PI * 52;
      el.style.strokeDasharray = c;
      el.style.strokeDashoffset = c * (1 - (Number.isFinite(v) ? Math.min(100, v) : 0) / 100);
    }
    // Compact mini sensors: value colour follows load, temperature is a
    // small suffix that disappears when the hardware does not report it.
    for (const item of root.querySelectorAll('[data-compact-sensor]')) {
      const usage = sensors[item.dataset.compactSensor];
      const tempKey = item.dataset.compactTemp;
      const temp = tempKey ? sensors[tempKey] : null;
      const tempEl = item.querySelector('[data-compact-temp-val]');
      if (tempEl) tempEl.textContent = Number.isFinite(temp) ? Math.round(temp) + '°' : '';
      const hot = (Number.isFinite(usage) && usage >= 90) ||
        (Number.isFinite(temp) && temp >= 85);
      const warm = (Number.isFinite(usage) && usage >= 75) ||
        (Number.isFinite(temp) && temp >= 75);
      item.classList.toggle('hot', hot);
      item.classList.toggle('warm', !hot && warm);
      item.title = item.dataset.compactSensor.toUpperCase() + ' ' +
        fmtVal(item.dataset.compactSensor, usage) +
        (Number.isFinite(temp) ? ' · ' + Math.round(temp) + '°C' : '');
    }
    for (const el of root.querySelectorAll('[data-graph]')) {
      const values = history[el.dataset.graph] || [];
      const pts = values.map((v, i) =>
        (values.length === 1 ? 1000 : i * 1000 / (values.length - 1)).toFixed(1) +
        ',' + (195 - Math.min(100, Math.max(0, v)) * 1.85).toFixed(1)).join(' ');
      el.setAttribute('points', pts);
    }
  }
  function paintAudio(force) {
    if (!root) return;
    const device = audio.devices.find(d => d.active);
    for (const el of root.querySelectorAll('.lx-device-name')) {
      el.textContent = device?.name || tdText('출력 장치');
      el.title = el.textContent;
    }
    if (master) {
      for (const el of root.querySelectorAll('.lx-vol-val'))
        el.textContent = master.muted ? tdText('음소거') : master.level + '%';
      for (const el of root.querySelectorAll('.lx-volume-fab-val'))
        el.textContent = master.muted ? tdText('음소거') : master.level + '%';
    }
    if (master && !draggingSlider) {
      for (const wrap of root.querySelectorAll('.lx-master')) {
        const input = wrap.querySelector('.lx-master-input');
        const val = wrap.querySelector('.lx-master-val');
        input.value = master.level;
        val.textContent = master.muted ? tdText('음소거') : master.level + '%';
        wrap.classList.toggle('muted', !!master.muted);
      }
    }
    const sig = JSON.stringify([audio.sessions.map(s => [s.id, s.name]),
      audio.devices.map(d => [d.id, d.active])]);
    if (!force && sig === audioSig && !draggingSlider) {
      // levels may have changed elsewhere; update sliders in place
      for (const row of root.querySelectorAll('.lx-mix-row')) {
        const s = audio.sessions.find(x => x.id === row.dataset.session);
        if (!s) continue;
        const input = row.querySelector('input');
        if (document.activeElement !== input) input.value = s.level;
        row.querySelector('.lx-mix-val').textContent = s.muted ? tdText('음소거') : s.level + '%';
      }
      return;
    }
    if (draggingSlider && !force) return;
    audioSig = sig;
    for (const list of root.querySelectorAll('.lx-mixer-list')) {
      list.replaceChildren();
      if (!audio.sessions.length) {
        list.append(h('p', 'lx-empty', tdText('재생 중인 앱이 없습니다')));
        continue;
      }
      for (const s of audio.sessions) {
        const row = h('div', 'lx-mix-row');
        row.dataset.session = s.id;
        const input = h('input', 'lx-mix-input');
        input.type = 'range'; input.min = 0; input.max = 100; input.value = s.level;
        input.setAttribute('aria-label', s.name + ' ' + tdText('볼륨'));
        const val = h('span', 'lx-mix-val num', s.muted ? tdText('음소거') : s.level + '%');
        input.addEventListener('pointerdown', () => draggingSlider = true);
        input.addEventListener('pointerup', () => draggingSlider = false);
        input.oninput = () => val.textContent = input.value + '%';
        input.onchange = async () => {
          try {
            await native('audio_set', { id: s.id, level: input.valueAsNumber });
            pollAudio();
          } catch (e) { toast(String(e)); }
        };
        const mute = h('button', 'lx-mix-mute', s.muted ? tdText('해제') : tdText('음소거'));
        mute.onclick = async () => {
          try {
            await native('audio_set', { id: s.id, muted: !s.muted });
            pollAudio();
          } catch (e) { toast(String(e)); }
        };
        row.append(h('span', 'lx-mix-name', s.name), input, val, mute);
        list.append(row);
      }
    }
    for (const list of root.querySelectorAll('.lx-outputs-list')) {
      list.replaceChildren();
      if (!audio.devices.length) {
        list.append(h('p', 'lx-empty', tdText('연결된 출력 장치가 없습니다')));
        continue;
      }
      for (const d of audio.devices) {
        const b = h('button', 'lx-output' + (d.active ? ' active' : ''),
          (d.active ? '✓ ' : '') + d.name);
        b.disabled = d.active;
        b.title = d.name;
        b.onclick = async () => {
          try { await native('audio_output', { id: d.id }); pollAudio(); }
          catch (e) { toast(String(e)); }
        };
        list.append(b);
      }
    }
  }

  // ── polling ──────────────────────────────────────────────────────────
  let sensorBusy = false, audioBusy = false;
  async function pollSensors() {
    // Compact polls even with the top sensor line off: sensor buttons
    // in the grid still need live values.
    if (sensorBusy || shown === 'classic' ||
        document.body.matches('.rest,.dim') || document.hidden) return;
    sensorBusy = true;
    try {
      const [usage, gpu, ext] = await Promise.all([
        native('usage').catch(() => ({})),
        native('gpu_usage').catch(() => ({})),
        native('extended', { performance: false, net: false, thermal: true }).catch(() => ({}))
      ]);
      sensors = { ...usage, ...gpu, ...ext };
      for (const key of Object.keys(history)) {
        const v = sensors[key];
        if (Number.isFinite(v)) {
          history[key].push(v);
          if (history[key].length > 60) history[key].shift();
        }
      }
      paintSensors();
    } finally { sensorBusy = false; }
  }
  async function pollAudio() {
    if (audioBusy || shown === 'classic') return;
    audioBusy = true;
    try {
      const [list, m] = await Promise.all([
        native('audio_list').catch(() => null),
        native('audio_master', {}).catch(() => null)
      ]);
      if (list) audio = list;
      if (m) master = m;
      paintAudio(false);
    } finally { audioBusy = false; }
  }
  function startPolling() {
    stopPolling();
    pollSensors(); pollAudio();
    sensorTimer = setInterval(pollSensors, 1000);
    audioTimer = setInterval(pollAudio, 4000);
  }
  function stopPolling() {
    clearInterval(sensorTimer); clearInterval(audioTimer);
    sensorTimer = audioTimer = null;
  }

  // ── window mode ──────────────────────────────────────────────────────
  async function syncWindowState() {
    try {
      const state = await native('window_state');
      document.body.classList.toggle('windowed', !state.fullscreen);
      const btn = chrome?.querySelector('.lx-window-btn span');
      if (btn) btn.textContent = state.fullscreen ? tdText('창모드') : tdText('전체화면');
      applyAlwaysOnTop();
    } catch {}
  }
  async function toggleWindow() {
    try {
      const state = await native('window_toggle');
      document.body.classList.toggle('windowed', !state.fullscreen);
      const btn = chrome?.querySelector('.lx-window-btn span');
      if (btn) btn.textContent = state.fullscreen ? tdText('창모드') : tdText('전체화면');
      applyAlwaysOnTop();
      toast(state.fullscreen ? tdText('전체화면') : tdText('창모드'));
    } catch (e) { toast(String(e)); }
  }
  function paintSizeClass() {
    const w = innerWidth, ht = innerHeight;
    document.body.dataset.size =
      w <= 900 || w / ht < 1.05 ? 'narrow' : w <= 1500 || ht <= 900 ? 'mid' : 'wide';
  }
  let saveTimer = null;
  window.addEventListener('resize', () => {
    paintSizeClass();
    root?.querySelectorAll('.lx-el-placed').forEach(releaseSlot);
    applyElementEdits();
    clampToolbar();
    requestAnimationFrame(updateCompactFolderFade);
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      // While placement editing holds the window enlarged, do not persist
      // that temporary size as the user's window/compact size.
      if (editRestore) return;
      if (document.body.classList.contains('windowed')) {
        native('window_save').catch(() => {});
        if (shown === 'compact') {
          try {
            localStorage.setItem(COMPACT_SIZE_KEY,
              JSON.stringify({ width: innerWidth, height: innerHeight }));
          } catch {}
        }
      }
    }, 600);
  });

  // Panel opacity: panels are transparent glass by default (as they
  // originally were); the user can raise the opacity in settings.
  function panelOpacity() {
    try {
      // 0.18.8: panels looked opaque at the old 16% default, so the
      // default drops to 8% transparent glass. A stored 16 was the old
      // default/preset value; migrate it once (an explicit later 16
      // chosen on the slider is kept).
      if (!localStorage.getItem(PANEL_OPACITY_KEY + '-v2')) {
        localStorage.setItem(PANEL_OPACITY_KEY + '-v2', '1');
        if (localStorage.getItem(PANEL_OPACITY_KEY) === '16')
          localStorage.setItem(PANEL_OPACITY_KEY, '8');
      }
      const raw = localStorage.getItem(PANEL_OPACITY_KEY);
      const v = raw == null ? NaN : Number(raw);
      if (Number.isFinite(v) && v >= 0 && v <= 90) return v;
    } catch {}
    return 8;
  }
  function applyPanelOpacity() {
    document.body.style.setProperty('--lx-panel-alpha',
      String(panelOpacity() / 100));
  }

  // ── presets ──────────────────────────────────────────────────────────
  // A preset captures the look-and-feel settings shared by every layout
  // (theme/mood + classic placement, panel opacity, clear dock/media,
  // background kind/color/fit/shade, gear, sensor prefs, compact
  // toggles, hotkey display) so it can be applied from any layout and
  // carried to another PC as a JSON file. It deliberately excludes
  // personal data: button targets/paths, folder contents, the wallpaper
  // file itself, language, always-on-top and window geometry.
  const PRESETS_KEY = 'touchdeck-presets-v1';
  const PRESET_KEYS = [...Object.keys(DeckSettings.defaults),
    'homedeck.layout.desktop-v2', PANEL_OPACITY_KEY, BG_KIND_KEY,
    BG_COLOR_KEY, 'touchdeck-clearDock', 'touchdeck-clearMedia', 'shade',
    'touchdeck-gear-fade', 'touchdeck-gear-size', 'touchdeck-gear-round',
    COMPACT_BG_KEY, COMPACT_SENSORS_KEY, HOTKEY_BADGE_KEY,
    'touchdeck-art-v1', 'touchdeck-wall-fit-v1', 'touchdeck-mode-design-v1'
  ];
  function tideHomeJson() {
    const t = window.DeckHome?.tide?.();
    if (t) return JSON.stringify({ v: 1, snap: t.snap, items: t.items,
      density: t.density, design: t.design });
    return null;
  }
  // The user's own setup (thin serif clock, GPU/RAM/CPU gauges on the
  // left, translucent tiles, transparent dock/media, aqua colours) as a
  // built-in preset: the existing 물빛 placement completed with the
  // transparency/panel/background choices from that screen.
  function builtinPresets() {
    return [{
      id: 'builtin-aqua', builtin: true, name: tdText('물빛'),
      settings: {
        'homedeck.layout.desktop-v2': tideHomeJson(),
        [PANEL_OPACITY_KEY]: '8',
        [BG_KIND_KEY]: 'file', [BG_COLOR_KEY]: '#0b1026',
        'touchdeck-clearDock': 'on', 'touchdeck-clearMedia': 'on',
        shade: '12',
        'touchdeck-gear-fade': '0', 'touchdeck-gear-size': '100',
        'touchdeck-gear-round': '50',
        [COMPACT_BG_KEY]: 'on', [COMPACT_SENSORS_KEY]: 'on',
        [HOTKEY_BADGE_KEY]: 'on',
        'touchdeck-art-v1': '{}',
        'touchdeck-wall-fit-v1': JSON.stringify({ fit: 'cover', x: 50, y: 50 })
      }
    }];
  }
  function userPresets() {
    try {
      const list = JSON.parse(localStorage.getItem(PRESETS_KEY) || '[]');
      return Array.isArray(list) ? list.filter(p =>
        p && typeof p.name === 'string' && p.settings &&
        typeof p.settings === 'object') : [];
    } catch { return []; }
  }
  function saveUserPresets(list) {
    localStorage.setItem(PRESETS_KEY, JSON.stringify(list));
  }
  function capturePresetSettings() {
    const settings = {...DeckSettings.defaults};
    for (const key of PRESET_KEYS) {
      const v = localStorage.getItem(key);
      if (v != null) settings[key] = v;
    }
    // Fill effective defaults so the preset reproduces this screen on a
    // fresh PC instead of inheriting whatever that PC had.
    if (!settings['homedeck.layout.desktop-v2'])
      settings['homedeck.layout.desktop-v2'] = tideHomeJson();
    settings[PANEL_OPACITY_KEY] ??= String(panelOpacity());
    settings[BG_KIND_KEY] ??= bgKind();
    settings[BG_COLOR_KEY] ??= bgColor();
    settings['touchdeck-clearDock'] ??=
      document.body.classList.contains('clearDock') ? 'on' : 'off';
    settings['touchdeck-clearMedia'] ??=
      document.body.classList.contains('clearMedia') ? 'on' : 'off';
    settings.shade ??= document.getElementById('light')?.value || '12';
    settings['touchdeck-gear-fade'] ??= '0';
    settings['touchdeck-gear-size'] ??= '100';
    settings['touchdeck-gear-round'] ??= '50';
    settings[COMPACT_BG_KEY] ??= compactBgOn() ? 'on' : 'off';
    settings[COMPACT_SENSORS_KEY] ??= compactSensorsOn() ? 'on' : 'off';
    settings[HOTKEY_BADGE_KEY] ??= hotkeyBadgeOn() ? 'on' : 'off';
    settings['touchdeck-mode-design-v1'] ??= '{}';
    settings['touchdeck-art-v1'] ??= '{}';
    settings['touchdeck-wall-fit-v1'] ??=
      JSON.stringify({ fit: 'cover', x: 50, y: 50 });
    return settings;
  }
  function validatePresetSettings(settings) {
    if (!settings || typeof settings !== 'object' || Array.isArray(settings))
      throw new Error('bad preset');
    const clean = {};
    for (const key of PRESET_KEYS) {
      const v = settings[key];
      if (v == null) continue;
      if (typeof v !== 'string' || v.length > 262144)
        throw new Error('bad preset value');
      DeckSettings.check(key,v);clean[key] = v;
    }
    if (clean['homedeck.layout.desktop-v2']) {
      const raw = JSON.parse(clean['homedeck.layout.desktop-v2']);
      const home = HomeLayout.decode(clean['homedeck.layout.desktop-v2']);
      const design = raw.design && typeof raw.design === 'object' &&
        !Array.isArray(raw.design) ? raw.design : undefined;
      clean['homedeck.layout.desktop-v2'] = JSON.stringify({
        v: 1, snap: home.snap, items: home.items,
        buckets: home.buckets, density: home.density, design });
    }
    for (const key of ['touchdeck-art-v1', 'touchdeck-wall-fit-v1', 'touchdeck-mode-design-v1'])
      if (clean[key]) JSON.parse(clean[key]);
    return clean;
  }
  function refreshAfterPreset() {
    window.DeckHome?.reload?.();
    window.ModeDesign?.apply?.();
    for (const key of ['clearDock', 'clearMedia']) {
      const on = localStorage.getItem('touchdeck-' + key) !== 'off';
      document.body.classList.toggle(key, on);
      const input = document.getElementById(key);
      if (input) input.checked = on;
    }
    const shade = localStorage.getItem('shade') || '12';
    const light = document.getElementById('light');
    if (light) light.value = shade;
    const shadeEl = document.getElementById('shade');
    if (shadeEl) shadeEl.style.backgroundColor =
      'rgba(0,0,0,' + Number(shade) / 100 + ')';
    for (const [key, initial] of [['fade', 0], ['size', 100], ['round', 50]]) {
      const v = Number(localStorage.getItem('touchdeck-gear-' + key) ?? initial);
      document.body.style.setProperty('--gear-' + key,
        key === 'round' ? v + '%' : key === 'fade' ? 1 - v / 100 : v / 100);
      const input = document.getElementById('gear-' + key);
      if (input) { input.value = v; input.dispatchEvent(new Event('input')); }
    }
    try {
      const fit = JSON.parse(localStorage.getItem('touchdeck-wall-fit-v1') || '{}');
      const scene = document.getElementById('scene');
      if (scene && fit.fit) {
        scene.style.setProperty('--fit', fit.fit);
        scene.style.setProperty('--x', (fit.x ?? 50) + '%');
        scene.style.setProperty('--y', (fit.y ?? 50) + '%');
      }
    } catch {}
    applyPanelOpacity(); applyBackground();
    const opacity = document.getElementById('panel-opacity');
    if (opacity) {
      opacity.value = panelOpacity();
      opacity.dispatchEvent(new Event('input'));
    }
    const kindBtn = document.getElementById('pref-bg-kind');
    if (kindBtn) kindBtn.textContent = tdText('배경 종류') + ': ' +
      (bgKind() === 'solid' ? tdText('단색') : tdText('영상/이미지'));
    const picker = document.getElementById('pref-bg-color');
    if (picker) picker.value = bgColor();
    const badge = document.getElementById('pref-hotkey-badge');
    if (badge) {
      badge.setAttribute('aria-checked', String(hotkeyBadgeOn()));
      badge.textContent = tdText('단축키 표시') + ': ' +
        (hotkeyBadgeOn() ? tdText('켜짐') : tdText('꺼짐'));
    }
    // Rebuild the overlay layout so theme/transparency/toggles repaint;
    // classic repaints through DeckHome.reload above. The chosen layout
    // itself does not change: a preset applies from any layout.
    if (shown !== 'classic') applyShown(shown);
    else { paintCompactBg(); paintCompactSensors(); }
  }
  function applyPreset(preset) {
    const settings = validatePresetSettings(preset.settings);
    settings['touchdeck-mode-design-v1'] ??= '{}';
    DeckSettings.commit(Object.entries(settings));
    window.refreshSkin?.();
    refreshAfterPreset();
    toast(tdText('프리셋') + ': ' + preset.name);
  }
  function exportPreset(preset) {
    const payload = JSON.stringify({
      type: 'deckmonitor-preset', version: 1, name: preset.name,
      settings: validatePresetSettings(preset.settings)
    }, null, 2);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([payload],
      { type: 'application/json' }));
    a.download = 'DeckMonitor-preset-' +
      preset.name.replace(/[\\/:*?"<>|]/g, '-') + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  function openPresets() {
    document.querySelector('.lx-presets')?.remove();
    const dlg = h('dialog', 'lx-presets');
    dlg.setAttribute('aria-label', tdText('프리셋'));
    const head = h('div', 'lx-presets-head');
    head.append(h('h2', '', tdText('프리셋')),
      h('p', '', tdText('테마 · 배치 · 투명도를 모든 레이아웃에 적용하고 파일로 옮길 수 있습니다.')));
    const list = h('div', 'lx-presets-list');
    const saveRow = h('div', 'lx-presets-save');
    const nameInput = h('input', 'lx-presets-name');
    nameInput.placeholder = tdText('프리셋 이름');
    nameInput.setAttribute('aria-label', tdText('프리셋 이름'));
    const saveBtn = h('button', 'lx-presets-btn primary',
      tdText('현재 설정 저장'));
    const importBtn = h('button', 'lx-presets-btn', tdText('가져오기'));
    const file = h('input'); file.type = 'file'; file.accept = '.json';
    file.hidden = true;
    const closeBtn = h('button', 'lx-presets-btn', tdText('닫기'));
    saveRow.append(nameInput, saveBtn, importBtn, file, closeBtn);
    dlg.append(head, list, saveRow);
    document.body.append(dlg);
    const render = () => {
      list.replaceChildren();
      for (const preset of [...builtinPresets(), ...userPresets()]) {
        const row = h('div', 'lx-preset-row');
        row.dataset.presetName = preset.name;
        const copy = h('div', 'lx-preset-copy');
        if (preset.builtin) {
          copy.append(h('b', '', preset.name),
            h('small', '', tdText('물빛 기본 프리셋')));
        } else {
          const rename = h('input', 'lx-preset-rename');
          rename.value = preset.name;
          rename.setAttribute('aria-label', tdText('이름 변경'));
          rename.onchange = () => {
            const name = rename.value.trim();
            if (!name) { rename.value = preset.name; return; }
            const all = userPresets();
            const target = all.find(p => p.id === preset.id);
            if (target) { target.name = name; saveUserPresets(all); }
            render();
          };
          copy.append(rename, h('small', '', tdText('내 프리셋')));
        }
        const apply = h('button', 'lx-presets-btn primary', tdText('적용'));
        apply.onclick = () => { applyPreset(preset); };
        const exp = h('button', 'lx-presets-btn', tdText('내보내기'));
        exp.onclick = () => exportPreset(preset);
        row.append(copy, apply, exp);
        if (!preset.builtin) {
          const del = h('button', 'lx-presets-btn danger', tdText('삭제'));
          del.onclick = () => {
            saveUserPresets(userPresets().filter(p => p.id !== preset.id));
            render();
          };
          row.append(del);
        }
        list.append(row);
      }
    };
    saveBtn.onclick = () => {
      const name = nameInput.value.trim() ||
        tdText('내 프리셋') + ' ' + (userPresets().length + 1);
      const all = userPresets();
      all.push({ id: 'preset-' + Date.now().toString(36), name,
        settings: capturePresetSettings() });
      try { saveUserPresets(all); } catch {
        toast(tdText('프리셋을 저장하지 못했습니다')); return;
      }
      nameInput.value = '';
      render();
      toast(tdText('프리셋') + ': ' + name);
    };
    importBtn.onclick = () => file.click();
    file.onchange = async () => {
      const f = file.files[0]; file.value = '';
      if (!f) return;
      try {
        if (f.size > 524288) throw new Error('too large');
        const data = JSON.parse(await f.text());
        if (data.type !== 'deckmonitor-preset' || data.version !== 1 ||
            typeof data.name !== 'string' || !data.name.trim())
          throw new Error('bad preset file');
        const settings = validatePresetSettings(data.settings);
        const all = userPresets();
        let name = data.name.trim(), n = 2;
        while (all.some(p => p.name === name) ||
               builtinPresets().some(p => p.name === name))
          name = data.name.trim() + ' (' + n++ + ')';
        all.push({ id: 'preset-' + Date.now().toString(36), name, settings });
        saveUserPresets(all);
        render();
        toast(tdText('프리셋') + ': ' + name);
      } catch { toast(tdText('올바른 프리셋 파일을 선택하세요')); }
    };
    closeBtn.onclick = () => dlg.close();
    dlg.addEventListener('close', () => dlg.remove());
    render();
    dlg.showModal();
  }

  // ── settings gear position (user-movable) ────────────────────────────
  const GEAR_POS_KEY = 'touchdeck-gear-pos';
  const GEAR_POSITIONS = ['default', 'bottom-left', 'bottom-right',
    'top-right', 'top-left'];
  const GEAR_POS_NAMES = { default: '기본 (배치 따름)',
    'bottom-left': '좌하단', 'bottom-right': '우하단',
    'top-right': '우상단', 'top-left': '좌상단' };
  function gearPos() {
    try {
      const v = localStorage.getItem(GEAR_POS_KEY);
      return GEAR_POSITIONS.includes(v) ? v : 'default';
    } catch { return 'default'; }
  }
  function applyGearPos() { document.body.dataset.gearPos = gearPos(); }

  // ── settings entry ───────────────────────────────────────────────────
  function addSettingsEntry() {
    const menu = document.querySelector('#settings .menu');
    const rootPage = menu?.querySelector('.prefPage');
    if (!rootPage || document.getElementById('pref-layout')) return;
    const entry = h('button', 'prefEntry');
    entry.id = 'pref-layout';
    entry.style.setProperty('--accent', '#ffb37a');
    const copy = h('span', 'prefCopy');
    copy.append(h('b', '', tdText('레이아웃')),
      h('small', '', tdText('클래식') + ' · ' + tdText('리빙 월페이퍼') + ' · ' +
        tdText('모드 전환') + ' · ' + tdText('공간 대시보드') + ' · ' + tdText('컴팩트 덱')));
    copy.lastChild.textContent=tdEnglish?'Choose a workspace':'화면 구성 선택';
    entry.append(copy);
    entry.onclick = () => { $('settings').close(); openSwitcher(); };
    rootPage.prepend(entry);
    const presetEntry = h('button', 'prefEntry');
    presetEntry.id = 'pref-presets-open';
    presetEntry.style.setProperty('--accent', '#94edef');
    const presetCopy = h('span', 'prefCopy');
    presetCopy.append(h('b', '', tdText('프리셋')),
      h('small', '', tdText('물빛') + ' · ' + tdText('현재 설정 저장') +
        ' · ' + tdText('내보내기') + ' / ' + tdText('가져오기')));
    presetEntry.append(presetCopy);
    presetEntry.onclick = () => { $('settings').close(); openPresets(); };
    (window.PrefHub?.panel('presets') || rootPage).append(presetEntry);
    const opacityRow = h('div', 'prefRow');
    const opacityLabel = h('label', '', tdText('패널 불투명도'));
    const opacityInput = h('input');
    opacityInput.type = 'range'; opacityInput.min = 0; opacityInput.max = 90;
    opacityInput.step = 2; opacityInput.id = 'panel-opacity';
    opacityInput.value = panelOpacity();
    opacityInput.setAttribute('aria-label', tdText('패널 불투명도'));
    const opacityOut = h('output', '', panelOpacity() + '%');
    opacityInput.oninput = () => {
      opacityOut.textContent = opacityInput.value + '%';
      try { localStorage.setItem(PANEL_OPACITY_KEY, opacityInput.value); } catch {}
      applyPanelOpacity();
    };
    opacityLabel.append(opacityInput, opacityOut);
    opacityRow.append(opacityLabel);
    (window.PrefHub?.panel('design') || rootPage).prepend(opacityRow);
    // toggle rows: hotkey scope/badge, always-on-top (general + compact)
    const toggleRow = (id, label, isOn, onToggle) => {
      const row = h('div', 'prefRow');
      const btn = h('button');
      btn.id = id;
      btn.setAttribute('role', 'switch');
      const paint = () => {
        btn.setAttribute('aria-checked', String(isOn()));
        btn.textContent = label + ': ' + (isOn() ? tdText('켜짐') : tdText('꺼짐'));
      };
      btn.onclick = () => { onToggle(); paint(); };
      paint();
      row.append(btn);
      return row;
    };
    const store = (key, on) => {
      try { localStorage.setItem(key, on ? 'on' : 'off'); } catch {}
    };
    const hotkeyStatusRow = h('div', 'prefRow');
    const hotkeyStatusEl = h('p');
    hotkeyStatusEl.id = 'pref-hotkey-status';
    hotkeyStatusEl.setAttribute('role', 'status');
    hotkeyStatusRow.append(hotkeyStatusEl);
    const gearRow = h('div', 'prefRow');
    const gearBtn = h('button');
    gearBtn.id = 'pref-gear-pos';
    const paintGear = () => {
      gearBtn.textContent = tdText('설정 버튼 위치') + ': ' +
        tdText(GEAR_POS_NAMES[gearPos()]);
    };
    gearBtn.onclick = () => {
      const next = GEAR_POSITIONS[
        (GEAR_POSITIONS.indexOf(gearPos()) + 1) % GEAR_POSITIONS.length];
      try { localStorage.setItem(GEAR_POS_KEY, next); } catch {}
      applyGearPos(); paintGear();
    };
    paintGear();
    gearRow.append(gearBtn);
    const hotkeyScopeRow = toggleRow('pref-hotkey-scope',
        tdText('컴팩트 단축키 전역 사용 (포커스 없어도 동작)'),
        () => hotkeyScope() === 'global',
        () => {
          try {
            localStorage.setItem(HOTKEY_SCOPE_KEY,
              hotkeyScope() === 'global' ? 'app' : 'global');
          } catch {}
          hotkeySig = ''; syncHotkeys();
        });
    const hotkeyBadgeRow = toggleRow('pref-hotkey-badge', tdText('단축키 표시'),
        hotkeyBadgeOn,
        () => { store(HOTKEY_BADGE_KEY, !hotkeyBadgeOn()); refreshStructure(); });
    const aotRow = toggleRow('pref-always-on-top', tdText('항상 위에 표시'),
        alwaysOnTop,
        () => { store(AOT_KEY, !alwaysOnTop()); applyAlwaysOnTop(); });
    const compactAotRow = toggleRow('pref-compact-always-on-top',
        tdText('컴팩트 덱에서 항상 위에 표시'),
        compactAlwaysOnTop,
        () => {
          store(COMPACT_AOT_KEY, !compactAlwaysOnTop());
          applyAlwaysOnTop();
        });
    const idleCompactRow = toggleRow('pref-idle-compact',
        tdText('컴팩트 덱 자동 시계 모드'),
        () => { try {
          return localStorage.getItem('touchdeck-idle-compact') !== 'off';
        } catch { return true; } },
        () => {
          let on = true;
          try {
            on = localStorage.getItem('touchdeck-idle-compact') !== 'off';
            localStorage.setItem('touchdeck-idle-compact', on ? 'off' : 'on');
          } catch {}
          if (typeof schedule === 'function') schedule();
        });
    // Settings hub: each row lives in its tab, not dumped on the root.
    (window.PrefHub?.panel('gear') || rootPage).append(gearRow);
    // Self-test + diagnostic copy: one tap proves the in-app key path
    // and button execution, and the copied text shows registration /
    // hook / last-input state without needing a screenshot.
    const hotkeyTestRow = h('div', 'prefRow');
    const hotkeyTestBtn = h('button', '', tdText('지금 테스트 (Ctrl+Num7 실행)'));
    hotkeyTestBtn.id = 'pref-hotkey-test';
    const hotkeyCopyBtn = h('button', '', tdText('진단 정보 복사'));
    hotkeyCopyBtn.id = 'pref-hotkey-copy';
    const hotkeyTestOut = h('p');
    hotkeyTestOut.id = 'pref-hotkey-test-result';
    hotkeyTestOut.setAttribute('role', 'status');
    hotkeyTestBtn.onclick = async () => {
      $('settings').close();
      if (shown !== 'compact') setMode('compact');
      await new Promise(r => setTimeout(r, 450));
      const before = hotkeyStatus.lastPress;
      window.dispatchEvent(new KeyboardEvent('keydown', {
        key: '7', code: 'Numpad7', ctrlKey: true, bubbles: true
      }));
      await new Promise(r => setTimeout(r, 250));
      const ok = hotkeyStatus.lastPress && hotkeyStatus.lastPress !== before;
      const msg = ok
        ? tdText('테스트 성공: 단축키 실행 경로 정상') + ' · ' + hotkeyStatus.lastPress
        : tdText('테스트 실패: 실행되지 않음') + ' · ' +
          (hotkeyStatus.lastKey || tdText('키 기록 없음'));
      hotkeyTestOut.textContent = msg;
      toast(msg);
      paintHotkeyStatus();
    };
    hotkeyCopyBtn.onclick = async () => {
      paintHotkeyStatus();
      const text = [
        'DeckMonitor 0.18.8 hotkey diagnostic',
        'layout=' + shown + ' scope=' + hotkeyScope(),
        document.getElementById('pref-hotkey-status')?.textContent || '',
        hotkeyTestOut.textContent || ''
      ].join('\n');
      let copied = false;
      try { await navigator.clipboard.writeText(text); copied = true; }
      catch {
        const ta = h('textarea');
        ta.value = text;
        document.body.append(ta);
        ta.select();
        try { copied = document.execCommand('copy'); } catch {}
        ta.remove();
      }
      toast(copied ? tdText('진단 정보를 복사했습니다')
        : tdText('복사 실패 — 진단 화면을 캡처해 주세요'));
    };
    hotkeyTestRow.append(hotkeyTestBtn, hotkeyCopyBtn, hotkeyTestOut);
    (window.PrefHub?.panel('keys') || rootPage).append(
      hotkeyScopeRow, hotkeyStatusRow, hotkeyBadgeRow, hotkeyTestRow);
    // System tray residence: minimize/close hide to the tray next to
    // the clock (default on, for background hotkeys and the planned
    // mobile companion). Stored natively in tray.json.
    let trayOn = true;
    const trayRow = h('div', 'prefRow');
    const trayBtn = h('button');
    trayBtn.id = 'pref-tray';
    trayBtn.setAttribute('role', 'switch');
    const paintTray = () => {
      trayBtn.setAttribute('aria-checked', String(trayOn));
      trayBtn.textContent = tdText('트레이로 최소화 (시계 옆 아이콘)') +
        ': ' + (trayOn ? tdText('켜짐') : tdText('꺼짐'));
    };
    trayBtn.onclick = async () => {
      trayBtn.disabled=true;
      try{
        await native('tray_prefs_set',{minimizeToTray:!trayOn});
        trayOn=!trayOn;
        paintTray();
      }catch{toast(tdEnglish?'Could not save tray setting':'트레이 설정을 저장하지 못했어요')}
      finally{trayBtn.disabled=false}
    };
    paintTray();
    native('tray_prefs_get').then(v => {
      if (v && typeof v.minimizeToTray === 'boolean') {
        trayOn = v.minimizeToTray; paintTray();
      }
    }).catch(err => {
      hotkeyStatus.listener = 'error';
      hotkeyStatus.listenerError = String(err?.message || err);
      paintHotkeyStatus();
    });
    trayRow.append(trayBtn);
    (window.PrefHub?.panel('general') || rootPage).append(
      aotRow, compactAotRow, idleCompactRow, trayRow);
    paintHotkeyStatus();
    // background kind: existing file wallpaper vs solid color
    const kindRow = h('div', 'prefRow');
    const kindBtn = h('button');
    kindBtn.id = 'pref-bg-kind';
    const paintKind = () => {
      kindBtn.textContent = tdText('배경 종류') + ': ' +
        (bgKind() === 'solid' ? tdText('단색') : tdText('영상/이미지'));
    };
    kindBtn.onclick = () => {
      try {
        localStorage.setItem(BG_KIND_KEY,
          bgKind() === 'solid' ? 'file' : 'solid');
      } catch {}
      paintKind(); paintSwatches(); applyBackground();
    };
    paintKind();
    kindRow.append(kindBtn);
    const solidRow = h('div', 'solidRow');
    solidRow.append(h('span', 'solidLabel', tdText('단색 배경')));
    const presets = ['#0b1026', '#101418', '#1d2b26', '#2b1d24',
      '#26324d', '#f2ede4', '#dfe9f5'];
    const swatches = presets.map(color => {
      const b = h('button', 'swatch');
      b.style.background = color;
      b.title = color;
      b.setAttribute('aria-label', tdText('단색 배경') + ' ' + color);
      b.onclick = () => {
        try {
          localStorage.setItem(BG_COLOR_KEY, color);
          localStorage.setItem(BG_KIND_KEY, 'solid');
        } catch {}
        paintKind(); paintSwatches(); applyBackground();
      };
      solidRow.append(b);
      return b;
    });
    const picker = document.createElement('input');
    picker.type = 'color';
    picker.id = 'pref-bg-color';
    picker.value = bgColor();
    picker.title = tdText('직접 색상 선택');
    picker.oninput = () => {
      try {
        localStorage.setItem(BG_COLOR_KEY, picker.value);
        localStorage.setItem(BG_KIND_KEY, 'solid');
      } catch {}
      paintKind(); paintSwatches(); applyBackground();
    };
    solidRow.append(picker);
    function paintSwatches() {
      swatches.forEach((b, i) => b.classList.toggle('active',
        bgKind() === 'solid' &&
        presets[i].toLowerCase() === bgColor().toLowerCase()));
      picker.value = bgColor();
    }
    paintSwatches();
    (window.PrefHub?.panel('wall') || rootPage).append(kindRow, solidRow);
    const winEntry = h('button', 'prefEntry');
    winEntry.id = 'pref-window';
    winEntry.style.setProperty('--accent', '#90c7ff');
    const winCopy = h('span', 'prefCopy');
    winCopy.append(h('b', '', tdText('창모드') + ' / ' + tdText('전체화면')),
      h('small', '', tdText('창 크기와 위치는 저장되어 다음 실행 때 복원됩니다')));
    winEntry.append(winCopy);
    winEntry.onclick = () => { $('settings').close(); toggleWindow(); };
    (window.PrefHub?.panel('general') || rootPage).append(winEntry);
  }

  // ── init ─────────────────────────────────────────────────────────────
  document.addEventListener('DOMContentLoaded', () => {
    applyPanelOpacity();
    applyGearPos();
    applyBackground();
    // the wallpaper element is (re)created by loadWall: keep it paused
    // while a solid background is selected
    new MutationObserver(applyBackground)
      .observe($('scene'), { childList: true });
    addEventListener('deckmonitor-background-file', () => {
      try { localStorage.setItem(BG_KIND_KEY, 'file'); } catch {}
      applyBackground();
      const kindBtn = document.getElementById('pref-bg-kind');
      if (kindBtn) kindBtn.textContent = tdText('배경 종류') + ': ' +
        tdText('영상/이미지');
      document.querySelectorAll('.solidRow .swatch')
        .forEach(b => b.classList.remove('active'));
    });
    buildChrome();
    paintSizeClass();
    syncWindowState();
    addSettingsEntry();
    applyShown(mode);
    // Restored into the compact deck while fullscreen: drop to the small
    // window. Already windowed means the saved size was restored; keep it.
    if (mode === 'compact')
      native('window_state').then(s => { if (s.fullscreen) enterCompactWindow(); }).catch(() => {});
    setInterval(paintClock, 1000);
    // media title / playing state comes from the classic transport
    const song = $('song'), eq = $('eq');
    if (song) new MutationObserver(paintMedia)
      .observe(song, { childList: true, characterData: true, subtree: true });
    if (eq) new MutationObserver(paintMedia)
      .observe(eq, { attributes: true, attributeFilter: ['class'] });
    // folder/app changes (profile switch, dock edit, button edit) re-render
    let structureTimer = null;
    const structureChanged = () => {
      clearTimeout(structureTimer);
      structureTimer = setTimeout(refreshStructure, 60);
    };
    new MutationObserver(structureChanged)
      .observe($('grid'), { childList: true });
    new MutationObserver(structureChanged)
      .observe($('profiles'), { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    // editors paint on the classic screen: show it while they are open
    let wasArranging = false;
    new MutationObserver(() => {
      const arranging = document.body.classList.contains('arranging');
      const editing = arranging || document.body.classList.contains('studio');
      if (editing && shown !== 'classic') { tempClassic = true; applyShown('classic'); }
      else if (!editing && tempClassic) { tempClassic = false; applyShown(mode); }
      if (arranging && !wasArranging) enlargeForArranging();
      else if (!arranging && wasArranging) restoreAfterArranging();
      wasArranging = arranging;
    }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    // reveal the chrome buttons on classic fullscreen near the corner
    let chromeTimer = null;
    document.addEventListener('pointermove', e => {
      if (shown !== 'classic' || document.body.classList.contains('windowed')) return;
      if (e.clientY < 110 && e.clientX > innerWidth - 480) {
        document.body.classList.add('chrome-show');
        clearTimeout(chromeTimer);
        chromeTimer = setTimeout(() =>
          document.body.classList.remove('chrome-show'), 2600);
      }
    });
    // compact-deck shortcuts inside the app (global ones arrive as events).
    // Capture phase on window so no other handler (idle-clock, arranging,
    // editor) can swallow the key before it reaches us. Exact combos
    // match first, then aliases: NumLock-off navigation keys (with
    // NumLock off the physical Num7 key reports code Numpad7 in some
    // webviews but Home in others, and e.key becomes the navigation
    // name either way) and the Digit row for numpad-less keyboards.
    // Every key is recorded in the settings diagnostic, matched or not.
    const NAV_TO_NUMPAD = {
      Home: 'Numpad7', ArrowUp: 'Numpad8', PageUp: 'Numpad9',
      ArrowLeft: 'Numpad4', Clear: 'Numpad5', ArrowRight: 'Numpad6',
      End: 'Numpad1', ArrowDown: 'Numpad2', PageDown: 'Numpad3',
      Insert: 'Numpad0', Delete: 'NumpadDecimal'
    };
    window.addEventListener('keydown', e => {
      if (e.repeat || document.body.classList.contains('studio'))
        return;
      // A dialog or text field blocks execution, but the key is still
      // recorded below so the settings diagnostic updates live while
      // the user tests keys with the settings dialog open.
      const blocked = elEditing ||
        document.body.classList.contains('arranging') ||
        !!document.querySelector('dialog[open]') ||
        /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName || '');
      const combo = comboFromEvent(e);
      const parts = combo ? combo.split('+') : [];
      const code = parts[parts.length - 1] || e.code;
      const mods = parts.slice(0, -1);
      // Candidate combos in priority order: exact match first (so a
      // custom Digit-row or Home shortcut beats the aliases), then
      // NumLock-off navigation aliases in both directions, then the
      // Digit-row -> numpad alias for keyboards without a numpad.
      const candidates = [];
      const addCandidate = c => {
        if (c && !candidates.includes(c)) candidates.push(c);
      };
      addCandidate(combo);
      if (NAV_TO_NUMPAD[e.key] && code.startsWith('Numpad'))
        addCandidate([...mods, e.key].join('+'));
      if (NAV_TO_NUMPAD[code])
        addCandidate([...mods, NAV_TO_NUMPAD[code]].join('+'));
      if (/^Digit[0-9]$/.test(code))
        addCandidate([...mods, 'Numpad' + code.slice(5)].join('+'));
      if (/^[0-9]$/.test(e.key) && code.startsWith('Numpad'))
        addCandidate([...mods, 'Numpad' + e.key].join('+'));
      let matched = -1, matchedVia = '', matchError = null;
      try {
        editor.beginPaint();
        for (const candidate of candidates) {
          for (let i = 0; i < layout.length; i++) {
            if (effectiveHotkey(i, editor.meta(i)) === candidate) {
              matched = i;
              matchedVia = candidate === combo
                ? tdText('정확 일치')
                : tdText('별칭') + ' ' + candidate;
              break;
            }
          }
          if (matched >= 0) break;
        }
      } catch (err) {
        matchError = String(err?.message || err);
      }
      // Record every key (matched or not) for the settings diagnostic,
      // except the identity of keys typed into a password field.
      const masked =
        document.activeElement?.type === 'password';
      hotkeyStatus.lastKey = hotkeyTime() +
        ' key=' + (masked ? '•••' : e.key) +
        ' code=' + (masked ? '•••' : e.code) +
        ' ctrl=' + (e.ctrlKey ? 'on' : 'off') +
        ' alt=' + (e.altKey ? 'on' : 'off') +
        ' shift=' + (e.shiftKey ? 'on' : 'off') +
        ' win=' + (e.metaKey ? 'on' : 'off') + ' → ' +
        (matchError
          ? tdText('검사 오류') + ': ' + matchError
          : matched >= 0
            ? tdText('매칭') + ' ' + (matched + 1) + tdText('번 버튼') +
              ' (' + hotkeyDiagLabel(matched) + ', ' + matchedVia + ')' +
              (blocked
                ? ' · ' + tdText('설정 창/입력 중이라 실행 안 함')
                : '')
            : tdText('매칭 없음'));
      paintHotkeyStatus();
      if (matched >= 0 && !blocked) {
        e.preventDefault();
        e.stopPropagation();
        pressCompactButton(matched, 'app');
      }
    }, true);
    // Tauri 2 ACL: without capabilities/default.json granting
    // core:event:allow-listen this rejects and every global hotkey /
    // tray action silently dies. Surface the result in diagnostics.
    const listenReady = window.__TAURI__?.event?.listen('compact-hotkey', e =>
      pressCompactButton(e.payload));
    if (listenReady) {
      listenReady.then(() => {
        hotkeyStatus.listener = 'ok'; paintHotkeyStatus();
      }).catch(err => {
        hotkeyStatus.listener = 'error';
        hotkeyStatus.listenerError = String(err?.message || err);
        paintHotkeyStatus();
      });
    } else {
      hotkeyStatus.listener = 'error';
      hotkeyStatus.listenerError = 'event API unavailable';
    }
    // Tray menu actions from Rust: layout switch / window mode / settings.
    window.__TAURI__?.event?.listen('tray-action', e => {
      const action = String(e.payload || '');
      if (action.startsWith('layout:')) {
        const next = action.slice(7);
        if (MODES.includes(next)) setMode(next);
      } else if (action === 'toggle-window') toggleWindow();
      else if (action === 'settings') {
        const dlg = document.getElementById('settings');
        if (dlg && !dlg.open) dlg.showModal();
      }
    }).catch(() => toast('트레이 메뉴 연결 실패 · 앱을 다시 시작하세요.'));
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && switcher) closeSwitcher();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l') {
        e.preventDefault(); cycleMode(e.shiftKey ? -1 : 1);
      }
      if (e.key === 'F11') { e.preventDefault(); toggleWindow(); }
    });
  });

  window.DeckLayouts = { setMode, cycleMode, openSwitcher, openPresets,
    applyPreset, builtinPresets, userPresets, capturePresetSettings,
    get mode() { return mode; } };
})();

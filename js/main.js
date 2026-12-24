import { ChristmasScene } from './scene.js';
import { AudioEngine } from './audio.js';
import { GestureInterpreter, HandTracker, POSE_LABELS } from './gesture.js';

const $ = (id) => document.getElementById(id);
const el = {
  scene: $('scene'), intro: $('intro'), introSub: $('introSub'),
  btnStartCam: $('btnStartCam'), btnStartTouch: $('btnStartTouch'),
  loadingBox: $('loadingBox'), loadingFill: $('loadingFill'), loadingText: $('loadingText'),
  btnMusic: $('btnMusic'), btnCam: $('btnCam'), btnWish: $('btnWish'), btnShare: $('btnShare'),
  camPanel: $('camPanel'), cam: $('cam'), camOverlay: $('camOverlay'), camLabel: $('camLabel'),
  gestureToast: $('gestureToast'),
  quoteCard: $('quoteCard'), quoteText: $('quoteText'), quoteSource: $('quoteSource'), wishTag: $('wishTag'),
  dockHint: $('dockHint'),
  wishSheet: $('wishSheet'), wishForm: $('wishForm'), inputTo: $('inputTo'), inputFrom: $('inputFrom'),
  btnWishClear: $('btnWishClear'),
  toast: $('toast'), bgm: $('bgm'), saluteOverlay: $('saluteOverlay'),
};

const GESTURE_ICONS = { open: '✋', pinch: '🤏', victory: '✌️', fist: '✊', point: '☝️', other: '🖐', none: '👋' };

const LINES = {
  welcome: '雪夜很冷，但这棵树，在等你的第一个手势。',
  lights: '灯一盏一盏亮起来，像我每次见到你时，藏不住的心动。',
  wind: '风一吹，铃铛就响了；你一出现，我的心就亮了。',
  snow: '听说一起看过初雪的人，会走很远很远的路。',
  starHint: '把拇指和食指轻轻捏合，往树顶种一颗星星。',
  starTap: '每一点微光，都是我想你的证据。再点亮它一点。',
  starAlmost: '再靠近一点，星星就快听见你的愿望了。',
  starFull: '星星听见了你的愿望——它说，会替我好好爱你。',
  salute: '这一夜，致敬最可爱的人：山河无恙，如你们所愿。',
  saluteEdge: '1950 年的平安夜，他们用血肉之躯，换来了我们今天的万家灯火。',
  saluteWind: '长津湖的风雪很冷，你们的信念很热。铭记，是最好的致敬。',
};

const QUOTES = [
  { text: '雪落无声，而我在心里，把你的名字念了很多遍。', tag: 'SNOWFALL' },
  { text: '这个冬天很冷，但一想到你，就有了满树的光。', tag: 'WARMTH' },
  { text: '星星爬上树梢，是因为我把愿望，写成了你的名字。', tag: 'WISH' },
  { text: '风一吹，铃铛就响了；你一出现，我的心就亮了。', tag: 'BELLS' },
  { text: '愿所有的美好，都像今晚的星光，稳稳落在你身上。', tag: 'STARLIGHT' },
  { text: '听说在初雪点亮圣诞树的人，会一直被爱着。', tag: 'FIRST SNOW' },
  { text: 'Merry Christmas. 你比星光更早，住进我的冬天。', tag: 'MERRY CHRISTMAS' },
  { text: '想和你一起，把每一个普通夜晚，都过成平安夜。', tag: 'TOGETHER' },
  { text: '灯火会熄，雪会停，但我走向你的心，一直亮着。', tag: 'ALWAYS' },
  { text: '不用踮脚去摘星星，你抬头的时候，星星都在看你。', tag: 'FOR YOU' },
  { text: '1950 年的平安夜，他们用血肉之躯，换来了我们今天的万家灯火。', tag: '1950.12.24 · 致敬' },
  { text: '长津湖的风雪很冷，你们的信念很热。铭记，是最好的致敬。', tag: '致敬最可爱的人' },
];

const SOURCE_LABELS = {
  gesture: {
    star: '来自手势 · 捏合手指', lights: '来自手势 · 张开手掌',
    wind: '来自手势 · 左右挥手', snow: '来自手势 · 比个 V', salute: '来自手势 · 握拳致敬',
  },
  touch: {
    star: '触控魔法 · 星愿', lights: '触控魔法 · 彩灯',
    wind: '触控魔法 · 铃响', snow: '触控魔法 · 落雪', salute: '1950.12.24 · 长津湖战役胜利纪念',
  },
};

const state = {
  ready: false, entered: false,
  to: '', from: '',
  currentQuote: '', swapTimer: null, lastQuoteIndex: -1,
  nextAutoAt: 0, lastActionAt: 0,
  starSource: 'touch', rawPose: 'none', lastPinchHintAt: 0,
  camWanted: false, watchdog: null, gestureToastTimer: null, toastTimer: null, saluteTimer: null,
};

let scene = null;
let audio = null;
let interpreter = null;
let tracker = null;

// ---------- 小工具 ----------
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function sanitizeName(raw) {
  return String(raw || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 12);
}

function srcLabel(kind, source) {
  return (SOURCE_LABELS[source] && SOURCE_LABELS[source][kind]) || 'TO YOU · 2026';
}

function showToast(text, ms = 2600) {
  el.toast.textContent = text;
  el.toast.classList.add('is-visible');
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => el.toast.classList.remove('is-visible'), ms);
}

function showGestureToast(text, ms = 1600) {
  el.gestureToast.textContent = text;
  el.gestureToast.classList.add('is-visible');
  clearTimeout(state.gestureToastTimer);
  state.gestureToastTimer = setTimeout(() => el.gestureToast.classList.remove('is-visible'), ms);
}

function vibrate(pattern) {
  try { if (navigator.vibrate) navigator.vibrate(pattern); } catch (_) { /* noop */ }
}

function pulseMagic(kind) {
  const btn = document.querySelector(`.magic[data-magic="${kind}"]`);
  if (!btn) return;
  btn.classList.add('is-active');
  clearTimeout(btn._activeTimer);
  btn._activeTimer = setTimeout(() => btn.classList.remove('is-active'), 950);
}

// ---------- 情话 ----------
function setQuote(text, { source = 'TO YOU · 2026', animate = true } = {}) {
  if (!text) return;
  const apply = () => {
    el.quoteText.textContent = text;
    el.quoteSource.textContent = source;
    el.quoteCard.classList.remove('is-swapping');
  };
  state.currentQuote = text;
  clearTimeout(state.swapTimer);
  if (!animate) { apply(); return; }
  el.quoteCard.classList.add('is-swapping');
  state.swapTimer = setTimeout(apply, 250);
}

function pickAutoQuote() {
  let idx = Math.floor(Math.random() * QUOTES.length);
  if (idx === state.lastQuoteIndex) idx = (idx + 1 + Math.floor(Math.random() * (QUOTES.length - 1))) % QUOTES.length;
  state.lastQuoteIndex = idx;
  const q = QUOTES[idx];
  setQuote(q.text, { source: `TO YOU · ${q.tag}` });
}

function markAction(kind, source, toastText, quoteText, ms = 1600) {
  state.lastActionAt = Date.now();
  state.nextAutoAt = Date.now() + 13000;
  pulseMagic(kind);
  if (toastText) showGestureToast(toastText, ms);
  if (quoteText) setQuote(quoteText, { source: srcLabel(kind, source) });
}

// ---------- 长津湖 · 致敬 ----------
function dismissSalute() {
  clearTimeout(state.saluteTimer);
  el.saluteOverlay.classList.remove('is-visible');
  el.saluteOverlay.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('is-saluting');
}

function showSaluteOverlay() {
  clearTimeout(state.saluteTimer);
  el.saluteOverlay.classList.add('is-visible');
  el.saluteOverlay.setAttribute('aria-hidden', 'false');
  document.body.classList.add('is-saluting');
  state.saluteTimer = setTimeout(() => {
    el.saluteOverlay.classList.remove('is-visible');
    el.saluteOverlay.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('is-saluting');
  }, 5600);
}

function doSalute(source = 'touch') {
  if (!state.ready) return;
  audio.unlock();
  scene.magicSalute();
  if (audio.playSalute) audio.playSalute();
  state.lastActionAt = Date.now();
  state.nextAutoAt = Date.now() + 18000;
  pulseMagic('salute');
  if (source === 'gesture') showGestureToast('✊ 握拳致敬 · 山河无恙，如你们所愿', 2200);
  showSaluteOverlay();
  setQuote(LINES.salute, { source: srcLabel('salute', source) });
  vibrate([20, 40, 20, 40, 30]);
}

// ---------- 魔法动作 ----------
function doLights(source = 'touch') {
  dismissSalute();
  if (!audio) return;
  audio.unlock();
  scene.magicLights();
  audio.playSparkle();
  markAction('lights', source, '✨ 彩灯一盏一盏亮起来了', LINES.lights);
  vibrate(12);
}

function doWind(source = 'touch') {
  dismissSalute();
  if (!audio) return;
  audio.unlock();
  scene.magicWind();
  audio.playWind(2.6);
  audio.playChimes(9, 0.105);
  markAction('wind', source, '🔔 风吹过，铃铛响叮当', LINES.wind);
  vibrate(14);
}

function doSnow(source = 'touch') {
  dismissSalute();
  if (!audio) return;
  audio.unlock();
  scene.magicSnow();
  audio.playSnow();
  markAction('snow', source, '❄️ 为你下一场雪', LINES.snow);
  vibrate(10);
}

function updateStarUI() {
  if (!scene) return;
  const lvl = scene.getStarLevel();
  const pct = Math.round(Math.min(1, lvl) * 100);
  const btn = document.querySelector('.magic[data-magic="star"]');
  if (!btn) return;
  btn.style.setProperty('--p', `${pct}%`);
  btn.classList.toggle('is-max', scene.isStarFull() && lvl > 0.985);
}

function growStar(amount, source = 'touch') {
  if (!scene) return false;
  audio.unlock();
  const wasFull = scene.isStarFull();
  if (wasFull) {
    pulseMagic('star');
    setQuote(LINES.starFull, { source: srcLabel('star', source) });
    return true;
  }
  state.starSource = source;
  const full = scene.magicStar(amount);
  state.lastActionAt = Date.now();
  state.nextAutoAt = Date.now() + 13000;
  updateStarUI();
  if (full) {
    pulseMagic('star');
    showGestureToast('🌟 星星正在绽放，愿望就要成真', 1900);
  }
  return full;
}

function handleStarFull() {
  const source = state.starSource || 'touch';
  pulseMagic('star');
  showGestureToast('🌟 树顶的星星，为你亮了', 2400);
  setQuote(LINES.starFull, { source: srcLabel('star', source) });
  if (audio) audio.playStarBloom();
  vibrate([18, 40, 28]);
  updateStarUI();
}

function onStarTap() {
  if (!state.ready) return;
  dismissSalute();
  audio.unlock();
  const wasFull = scene.isStarFull();
  if (wasFull) {
    growStar(0, 'touch');
    showGestureToast('🌟 星星已经听见你的愿望啦');
    return;
  }
  const full = growStar(0.3, 'touch');
  if (!full) {
    pulseMagic('star');
    const lvl = scene.getStarLevel();
    const line = lvl > 0.52 ? LINES.starAlmost : LINES.starTap;
    setQuote(line, { source: srcLabel('star', 'touch') });
    showGestureToast(`🌟 星星长大了 ${Math.round(Math.min(1, lvl) * 100)}%`, 1300);
    vibrate(8);
  }
}

// ---------- 摄像头与手势 ----------
function cameraErrorText(err) {
  const name = (err && err.name) || '';
  const code = (err && err.code) || '';
  if (code === 'insecure') return '摄像头需要通过 HTTPS 或 localhost 打开，请使用线上链接访问';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return '摄像头权限被拒绝：请在浏览器设置里允许摄像头，再点右上角相机重试';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') return '没有找到可用的摄像头，先用下方按钮体验吧';
  if (name === 'NotReadableError' || name === 'TrackStartError') return '摄像头正被其他应用占用，关掉后再试试';
  if (code === 'nolib') return '手势识别资源加载失败，请刷新页面或先用下方按钮体验';
  return '摄像头打开失败，先用下方按钮体验吧';
}

function setCamPanel(mode, label) {
  if (mode === 'hidden') {
    el.camPanel.classList.remove('is-visible', 'is-loading', 'is-live', 'is-warn');
    return;
  }
  el.camPanel.classList.add('is-visible');
  el.camPanel.classList.toggle('is-loading', mode === 'opening' || mode === 'loading');
  el.camPanel.classList.toggle('is-live', mode === 'live');
  el.camPanel.classList.toggle('is-warn', mode === 'warn');
  if (label) el.camLabel.textContent = label;
}

function setCamLabelForPose(pose) {
  if (!el.camPanel.classList.contains('is-live')) return;
  const icon = GESTURE_ICONS[pose] || '👋';
  const text = pose === 'pinch' && scene && scene.isStarFull() ? '星星已经圆满' : (POSE_LABELS[pose] || '把手伸进镜头里');
  el.camLabel.textContent = `${icon} ${text}`;
}

function handleTrackerStatus(status) {
  if (status === 'opening') setCamPanel('opening', '正在打开摄像头…');
  else if (status === 'loading') setCamPanel('loading', '正在唤醒手势魔法…');
  else if (status === 'live') {
    setCamPanel('live', '把手伸进镜头里');
    clearTimeout(state.watchdog);
  } else if (status === 'stopped') {
    setCamPanel('hidden');
  }
}

function handleHandUpdate(res) {
  if (!interpreter || !scene) return;
  const now = performance.now();
  if (!res) {
    interpreter.noHand(now);
    state.rawPose = 'none';
    scene.setHand(0, false);
    if (tracker && tracker.running) setCamLabelForPose('none');
    return;
  }
  const prevRaw = state.rawPose;
  state.rawPose = res.gesture || 'other';
  interpreter.update(res, now);
  scene.setHand((res.palmX - 0.5) * 2.3, true);
  setCamLabelForPose(state.rawPose);

  if (state.rawPose === 'pinch' && prevRaw !== 'pinch') {
    if (Date.now() - state.lastPinchHintAt > 5500 && scene.getStarLevel() < 0.985) {
      state.lastPinchHintAt = Date.now();
      showGestureToast('🤏 捏住别松手，星星正在长大', 1700);
      if (scene.getStarLevel() < 0.55) setQuote(LINES.starHint, { source: srcLabel('star', 'gesture') });
    }
  }
}

function handleGestureAction(msg) {
  if (!state.entered) return;
  if (msg.type === 'lights') doLights('gesture');
  else if (msg.type === 'wind') doWind('gesture');
  else if (msg.type === 'snow') doSnow('gesture');
  else if (msg.type === 'salute') doSalute('gesture');
  else if (msg.type === 'pinch') {
    const full = growStar(Math.min(0.06, msg.dt) * 0.46, 'gesture');
    if (full) {
      state.starSource = 'gesture';
      setCamLabelForPose('pinch');
    }
  }
}

async function enableCamera() {
  if (!tracker || tracker.running) return;
  state.camWanted = true;
  el.btnCam.classList.add('is-loading');
  setCamPanel('opening', '正在打开摄像头…');
  try {
    await tracker.start();
    el.btnCam.classList.remove('is-loading');
    el.btnCam.classList.add('is-on');
    el.btnCam.setAttribute('aria-label', '关闭摄像头手势互动');
    el.dockHint.textContent = '对着镜头做手势，或点按下方按钮';
    interpreter.reset();
    state.rawPose = 'none';
    clearTimeout(state.watchdog);
    state.watchdog = setTimeout(() => {
      if (tracker && tracker.running && !tracker.gotResults) {
        setCamPanel('warn', '手势模型加载较慢，可先点下方按钮');
        showToast('手势模型加载较慢，可先点下方按钮体验', 3600);
      }
    }, 9000);
  } catch (err) {
    console.warn('[camera]', err);
    el.btnCam.classList.remove('is-loading', 'is-on');
    state.camWanted = false;
    setCamPanel('hidden');
    el.dockHint.textContent = '开启摄像头，用手势施法 · 或直接点按';
    showToast(cameraErrorText(err), 4200);
  }
}

function disableCamera() {
  state.camWanted = false;
  clearTimeout(state.watchdog);
  if (tracker) tracker.stop();
  el.btnCam.classList.remove('is-loading', 'is-on');
  el.btnCam.setAttribute('aria-label', '开启摄像头手势互动');
  setCamPanel('hidden');
  el.dockHint.textContent = '开启摄像头，用手势施法 · 或直接点按';
  if (interpreter) interpreter.reset();
  if (scene) scene.setHand(0, false);
  state.rawPose = 'none';
}

function warmupCameraAssets() {
  if (state.camWanted || (tracker && tracker.running)) return;
  const files = [
    'hands.js', 'hands.binarypb', 'hands_solution_packed_assets_loader.js', 'hands_solution_packed_assets.data',
    'hands_solution_simd_wasm_bin.js', 'hands_solution_simd_wasm_bin.wasm', 'hand_landmark_lite.tflite',
  ];
  files.reduce((chain, f) => chain.then(() => fetch(`vendor/mediapipe/${f}`).catch(() => {})), Promise.resolve());
}

// ---------- 进入场景 ----------
function enterScene(fromCamera) {
  if (state.entered) return;
  state.entered = true;
  document.body.classList.add('is-entered');
  audio.unlock();
  el.intro.classList.add('is-leaving');
  setTimeout(() => { el.intro.hidden = true; }, 820);
  audio.startMusic();
  scene.greet();
  audio.playGreet();
  state.nextAutoAt = Date.now() + 12000;
  state.lastActionAt = 0;
  setTimeout(() => {
    if (state.to) {
      setQuote(`致 ${state.to}：雪夜很长，但每一片雪，都替我说想你。`, {
        source: state.from ? `FROM ${state.from}` : 'A WISH FOR YOU',
      });
    } else {
      setQuote(LINES.welcome, { source: 'TO YOU · 2026' });
    }
  }, 620);
  if (fromCamera) enableCamera();
  else setTimeout(warmupCameraAssets, 1400);
}

// ---------- 专属祝福 ----------
function refreshWishUI() {
  const to = state.to; const from = state.from;
  if (to) {
    el.wishTag.hidden = false;
    el.wishTag.textContent = `致 ${to}${from ? ` · FROM ${from}` : ''}`;
    el.introSub.innerHTML = `致 ${escapeHtml(to)}：雪落在松枝上，星光落在你眼里。<br />这棵树，想为你亮一次。`;
  } else if (from) {
    el.wishTag.hidden = false;
    el.wishTag.textContent = `FROM ${from}`;
    el.introSub.innerHTML = `雪落在松枝上，星光落在你眼里。<br />${escapeHtml(from)} 想让你看看，这棵为你亮的树。`;
  } else {
    el.wishTag.hidden = true;
    el.wishTag.textContent = '';
    el.introSub.innerHTML = '雪落在松枝上，星光落在你眼里。<br />把手伸向镜头，让这棵树为你亮起来。';
  }
}

function loadWishFromUrl() {
  try {
    const p = new URLSearchParams(window.location.search);
    state.to = sanitizeName(p.get('to') || '');
    state.from = sanitizeName(p.get('from') || '');
  } catch (_) { /* noop */ }
  refreshWishUI();
}

function syncWishToUrl() {
  try {
    const url = new URL(window.location.href);
    url.search = '';
    url.hash = '';
    if (state.to) url.searchParams.set('to', state.to);
    if (state.from) url.searchParams.set('from', state.from);
    window.history.replaceState(null, '', url.toString());
  } catch (_) { /* file:// 下可能不可用，忽略 */ }
}

function openSheet() {
  el.inputTo.value = state.to;
  el.inputFrom.value = state.from;
  el.wishSheet.classList.add('is-open');
  el.wishSheet.setAttribute('aria-hidden', 'false');
  setTimeout(() => { try { el.inputTo.focus({ preventScroll: true }); } catch (_) { /* noop */ } }, 260);
}

function closeSheet() {
  el.wishSheet.classList.remove('is-open');
  el.wishSheet.setAttribute('aria-hidden', 'true');
}

function saveWish() {
  state.to = sanitizeName(el.inputTo.value);
  state.from = sanitizeName(el.inputFrom.value);
  if (!state.to && !state.from) {
    showToast('先写下 TA 的名字，或者你的署名吧');
    return;
  }
  syncWishToUrl();
  refreshWishUI();
  closeSheet();
  if (state.entered) {
    if (state.to) {
      setQuote(`致 ${state.to}：雪夜很长，但每一片雪，都替我说想你。`, {
        source: state.from ? `FROM ${state.from}` : 'A WISH FOR YOU',
      });
    } else {
      setQuote(`这份雪夜，是 ${state.from} 悄悄为你准备的。`, { source: `FROM ${state.from}` });
    }
  }
  showToast(state.to ? `已把「${state.to}」写进卡片，点右上角「分享」发给 TA` : '已写上你的署名，去分享吧', 3200);
}

function clearWish() {
  state.to = ''; state.from = '';
  el.inputTo.value = ''; el.inputFrom.value = '';
  syncWishToUrl();
  refreshWishUI();
  closeSheet();
  showToast('已清除名字');
}

function buildShareUrl() {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  if (state.to) url.searchParams.set('to', state.to);
  if (state.from) url.searchParams.set('from', state.from);
  return url.toString();
}

async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (_) { /* fallthrough */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch (_) { return false; }
}

async function shareWish() {
  if (audio) audio.unlock();
  const url = buildShareUrl();
  const title = state.to ? `${state.to}，我为你点亮了一棵圣诞树` : '我为你点亮了一棵圣诞树';
  const text = state.to
    ? `给${state.to}：雪夜、星光和想说的话，都在这棵圣诞树里。点开，用手势点亮它。`
    : '雪夜、星光和一句想说的话，都在这棵圣诞树里。点开，用手势点亮它。';
  if (navigator.share && window.isSecureContext) {
    try {
      await navigator.share({ title, text, url });
      showToast('谢谢你，把这份星光分享出去');
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }
  const ok = await copyText(`${text} ${url}`);
  showToast(ok ? '链接已复制，去发给 TA 吧' : '复制失败，请手动复制地址栏链接', 3200);
}

// ---------- 初始化 ----------
function bindUI() {
  el.btnStartCam.addEventListener('click', () => enterScene(true));
  el.btnStartTouch.addEventListener('click', () => enterScene(false));

  el.btnMusic.addEventListener('click', () => {
    audio.unlock();
    audio.toggleMusic();
  });
  el.btnCam.addEventListener('click', () => {
    if (tracker && tracker.running) disableCamera(); else enableCamera();
  });
  el.btnWish.addEventListener('click', openSheet);
  el.btnShare.addEventListener('click', shareWish);

  el.wishSheet.querySelectorAll('[data-close-sheet]').forEach((node) => node.addEventListener('click', closeSheet));
  el.wishForm.addEventListener('submit', (e) => { e.preventDefault(); saveWish(); });
  el.btnWishClear.addEventListener('click', clearWish);
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && el.wishSheet.classList.contains('is-open')) closeSheet();
  });

  document.querySelectorAll('.magic').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!state.ready) return;
      const kind = btn.dataset.magic;
      if (kind === 'star') onStarTap();
      else if (kind === 'lights') doLights('touch');
      else if (kind === 'wind') doWind('touch');
      else if (kind === 'snow') doSnow('touch');
      else if (kind === 'salute') doSalute('touch');
    });
  });

  document.addEventListener('visibilitychange', () => {
    if (audio && audio.ctx) {
      if (document.hidden) audio.ctx.suspend().catch(() => {});
      else if (audio.playing) audio.ctx.resume().catch(() => {});
    }
  });
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  if (!window.isSecureContext) return;
  // CDN 加速入口（<base href="...jsdelivr...">）下跳过本地 Service Worker
  if (document.querySelector('base[href*="jsdelivr"]')) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((err) => console.warn('[sw]', err));
  });
}

async function boot() {
  loadWishFromUrl();
  audio = new AudioEngine();
  audio.onStateChange = (playing) => {
    el.btnMusic.classList.toggle('is-playing', !!playing);
    el.btnMusic.setAttribute('aria-label', playing ? '暂停背景音乐' : '播放背景音乐');
  };
  interpreter = new GestureInterpreter({ onAction: handleGestureAction });
  tracker = new HandTracker({
    video: el.cam, canvas: el.camOverlay,
    onUpdate: handleHandUpdate, onStatus: handleTrackerStatus,
  });
  bindUI();
  registerServiceWorker();

  el.loadingFill.style.width = '8%';
  el.loadingText.textContent = '正在布置雪夜…';

  try {
    scene = new ChristmasScene(el.scene, {
      onStarFull: handleStarFull,
      onProgress: (p) => {
        const pct = 8 + p * 86;
        el.loadingFill.style.width = `${Math.round(pct)}%`;
        if (p < 0.94) el.loadingText.textContent = '正在把圣诞树搬进雪夜…';
        else if (p < 1) el.loadingText.textContent = '正在挂上星星与彩灯…';
      },
    });
    await scene.init();
  } catch (err) {
    console.error('[boot] scene init failed', err);
    el.loadingFill.style.width = '100%';
    el.loadingText.textContent = '场景加载失败，请刷新页面或更换浏览器重试';
    el.loadingBox.classList.remove('is-done');
    return;
  }

  state.ready = true;
  window.__xmas = { scene, audio, state };
  el.loadingFill.style.width = '100%';
  el.loadingText.textContent = '雪夜已就绪';
  el.btnStartCam.disabled = false;
  el.btnStartTouch.disabled = false;
  setTimeout(() => el.loadingBox.classList.add('is-done'), 420);

  // 星星成长环
  let uiLast = 0;
  const uiLoop = (now) => {
    if (now - uiLast > 110) { updateStarUI(); uiLast = now; }
    requestAnimationFrame(uiLoop);
  };
  requestAnimationFrame(uiLoop);

  // 自动轮播情话
  setInterval(() => {
    if (!state.entered) return;
    const now = Date.now();
    if (now < state.nextAutoAt) return;
    if (now - state.lastActionAt < 10500) return;
    pickAutoQuote();
    state.nextAutoAt = now + 9000;
  }, 1000);

  updateStarUI();
}

boot();

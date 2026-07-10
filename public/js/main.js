const ADJUST_SLIDERS = [
  { key: 'brightness', label: '밝기', min: -0.3, max: 0.3, step: 0.01 },
  { key: 'contrast', label: '대비', min: -0.5, max: 0.5, step: 0.01 },
  { key: 'saturation', label: '채도', min: -1, max: 1, step: 0.01 },
  { key: 'temperature', label: '색온도', min: -0.5, max: 0.5, step: 0.01 },
  { key: 'tint', label: '틴트', min: -0.5, max: 0.5, step: 0.01 },
  { key: 'fade', label: '페이드', min: 0, max: 1, step: 0.01 },
  { key: 'sharpen', label: '선명도', min: 0, max: 1, step: 0.01 },
  { key: 'vignette', label: '비네트', min: 0, max: 1, step: 0.01 },
  { key: 'grain', label: '그레인', min: 0, max: 1, step: 0.01 },
];

const FACE_SLIDERS = [
  { key: 'skinSmooth', label: '피부보정', min: 0, max: 1, step: 0.01 },
  { key: 'skinBrighten', label: '피부톤 밝게', min: 0, max: 1, step: 0.01 },
  { key: 'faceShrink', label: '얼굴 작게', min: 0, max: 1, step: 0.01 },
  { key: 'jawSlim', label: '갸름하게', min: 0, max: 1, step: 0.01 },
  { key: 'eyeEnlarge', label: '눈 크게', min: 0, max: 1, step: 0.01 },
];

const BODY_SLIDERS = [
  { key: 'slim', label: '전신 슬림', min: 0, max: 1, step: 0.01 },
  { key: 'waistSlim', label: '허리 슬림', min: 0, max: 1, step: 0.01 },
  { key: 'legSlim', label: '다리 슬림', min: 0, max: 1, step: 0.01 },
  { key: 'legStretch', label: '다리 늘리기', min: 0, max: 1, step: 0.01 },
];

const canvas = document.getElementById('glCanvas');
const engine = new GlowEngine(canvas);
let thumbEngine = null;
let sourceImage = null;
let activeFilterId = 'original';
let showingOriginal = false;
let holdTimer = null;
let currentTab = 'filter';

let faceLandmarksData = null;
let faceParams = { skinSmooth: 0, skinBrighten: 0, faceShrink: 0, jawSlim: 0, eyeEnlarge: 0 };
let bodyField = createDisplacementField();

let brushMode = '';
let brushSize = 40;
let brushStroking = false;
let brushDirty = false;
let lastBrushPoint = null;
const undoStack = [];
const UNDO_LIMIT = 20;

// 뷰(줌/팬) 상태 - CSS transform으로 표시만 확대, WebGL 렌더는 그대로.
// 브러시 좌표는 getBoundingClientRect가 transform을 반영하므로 자동으로 정확.
let zoom = 1;
let panX = 0;
let panY = 0;
let cssW = 0;
let cssH = 0;
const MIN_ZOOM = 1;
const MAX_ZOOM = 5;
const activePointers = new Map(); // pointerId -> {x, y} (client 좌표)
let gesture = null; // 'brush' | 'pan' | 'pinch'
let pinchPrev = null; // {dist, mx, my}
let panPrev = null; // {x, y}
let legLine = 0.55;
let legDragging = false;

const wrapEl = document.getElementById('canvasWrap');
const brushRing = document.getElementById('brushRing');
const legGuide = document.getElementById('legGuide');
const zoomBadge = document.getElementById('zoomBadge');

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function clampPan() {
  const scaledW = cssW * zoom;
  const scaledH = cssH * zoom;
  const wrapW = wrapEl.clientWidth;
  const wrapH = wrapEl.clientHeight;
  panX = scaledW <= wrapW ? (wrapW - scaledW) / 2 : clamp(panX, wrapW - scaledW, 0);
  panY = scaledH <= wrapH ? (wrapH - scaledH) / 2 : clamp(panY, wrapH - scaledH, 0);
}

function applyTransform() {
  canvas.style.transform = `translate(${panX}px, ${panY}px) scale(${zoom})`;
  if (zoomBadge) {
    zoomBadge.textContent = `${zoom.toFixed(1)}×`;
    zoomBadge.style.display = zoom > 1.02 ? 'block' : 'none';
  }
  updateLegGuide();
}

function resetView() {
  zoom = 1;
  clampPan();
  applyTransform();
}

function updateLegGuide() {
  if (!legGuide) return;
  if (currentTab !== 'body' || !sourceImage) {
    legGuide.style.display = 'none';
    return;
  }
  const wrapRect = wrapEl.getBoundingClientRect();
  const rect = canvas.getBoundingClientRect();
  const y = rect.top - wrapRect.top + legLine * rect.height;
  legGuide.style.display = 'block';
  legGuide.style.top = `${y}px`;
}

function updateBrushRing(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const dia = 2 * (brushSize / 600) * rect.width;
  brushRing.style.width = `${dia}px`;
  brushRing.style.height = `${dia}px`;
  brushRing.style.left = `${clientX}px`;
  brushRing.style.top = `${clientY}px`;
  brushRing.style.display = 'block';
}

function hideBrushRing() {
  brushRing.style.display = 'none';
}

function waitForFaceModule() {
  return new Promise((resolve) => {
    if (window.FaceModule) return resolve(window.FaceModule);
    window.addEventListener('facemodule-ready', () => resolve(window.FaceModule), { once: true });
  });
}

function recomputeDisplacement() {
  const combined = createDisplacementField();
  if (faceLandmarksData && faceLandmarksData.length && window.FaceModule) {
    window.FaceModule.applyFaceWarp(combined, faceLandmarksData, faceParams.jawSlim, faceParams.eyeEnlarge, faceParams.faceShrink);
  }
  for (let i = 0; i < combined.length; i++) combined[i] += bodyField[i];
  engine.setDisplacement(isFieldEmpty(combined) ? null : fieldToImageData(combined));
}

// 항목 칩을 탭하면 아래에 슬라이더 하나만 뜨는 컴팩트 방식(패널이 짧아져 사진이 커짐).
let adjustGroup = null;
let faceGroup = null;
let bodyGroup = null;

function buildParamGroup(container, sliders, getVal, setVal) {
  container.innerHTML = `
    <div class="param-chips"></div>
    <div class="param-slider">
      <div class="slider-label"><span class="pname"></span><span class="val pval">0</span></div>
      <input type="range" class="prange" />
    </div>`;
  const chipsEl = container.querySelector('.param-chips');
  const range = container.querySelector('.prange');
  const nameEl = container.querySelector('.pname');
  const valEl = container.querySelector('.pval');
  chipsEl.innerHTML = sliders
    .map((s) => `<button class="param-chip" data-key="${s.key}">${s.label}</button>`)
    .join('');
  let active = sliders[0].key;

  function selectParam(key) {
    active = key;
    const s = sliders.find((x) => x.key === key);
    chipsEl.querySelectorAll('.param-chip').forEach((c) => c.classList.toggle('active', c.dataset.key === key));
    range.min = s.min;
    range.max = s.max;
    range.step = s.step;
    const v = getVal(key);
    range.value = v;
    nameEl.textContent = s.label;
    valEl.textContent = Math.round(v * 100);
  }

  chipsEl.querySelectorAll('.param-chip').forEach((c) => {
    c.addEventListener('click', () => selectParam(c.dataset.key));
  });
  range.addEventListener('input', () => {
    const v = parseFloat(range.value);
    setVal(active, v);
    valEl.textContent = Math.round(v * 100);
  });

  selectParam(active);
  return { syncActive: () => selectParam(active) };
}

function buildFaceSliders() {
  faceGroup = buildParamGroup(
    document.getElementById('faceSliders'),
    FACE_SLIDERS,
    (k) => faceParams[k] ?? 0,
    (k, v) => {
      faceParams[k] = v;
      if (k === 'skinSmooth' || k === 'skinBrighten') {
        engine.setParams({ [k]: v });
      } else {
        recomputeDisplacement();
      }
      renderPreview();
    }
  );
}

function syncFaceSlidersUI() {
  if (faceGroup) faceGroup.syncActive();
}

function buildBodySliders() {
  bodyGroup = buildParamGroup(
    document.getElementById('bodySliders'),
    BODY_SLIDERS,
    (k) => engine.params[k] ?? 0,
    (k, v) => {
      engine.setParams({ [k]: v });
      renderPreview();
    }
  );
}

function syncBodySlidersUI() {
  if (bodyGroup) bodyGroup.syncActive();
}

function updateUndoBtn() {
  document.getElementById('undoBrushBtn').disabled = undoStack.length === 0;
}

function pushUndoSnapshot() {
  undoStack.push(bodyField.slice());
  if (undoStack.length > UNDO_LIMIT) undoStack.shift();
  updateUndoBtn();
}

document.getElementById('undoBrushBtn').addEventListener('click', () => {
  const prev = undoStack.pop();
  if (!prev) return;
  bodyField = prev;
  recomputeDisplacement();
  renderPreview();
  updateUndoBtn();
});

document.getElementById('brushChips').addEventListener('click', (e) => {
  const btn = e.target.closest('.chip');
  if (!btn) return;
  brushMode = btn.dataset.brush;
  document.querySelectorAll('#brushChips .chip').forEach((c) => c.classList.toggle('active', c === btn));
  document.getElementById('brushSizeRow').style.display = brushMode ? 'block' : 'none';
});

const brushSizeSlider = document.getElementById('slider-brushSize');
brushSizeSlider.addEventListener('input', () => {
  brushSize = parseFloat(brushSizeSlider.value);
  document.getElementById('val-brushSize').textContent = brushSize;
});

function canvasPointToUv(e) {
  const rect = canvas.getBoundingClientRect();
  const x = ((e.clientX - rect.left) / rect.width);
  const y = ((e.clientY - rect.top) / rect.height);
  return [Math.min(1, Math.max(0, x)), Math.min(1, Math.max(0, y))];
}

function brushLoop() {
  if (brushDirty) {
    recomputeDisplacement();
    renderPreview();
    brushDirty = false;
  }
  requestAnimationFrame(brushLoop);
}
requestAnimationFrame(brushLoop);

function paintBrush(uv) {
  const r = brushSize / 600;
  if (brushMode === 'push' && lastBrushPoint) {
    const vx = uv[0] - lastBrushPoint[0];
    const vy = uv[1] - lastBrushPoint[1];
    if (Math.abs(vx) > 0.0001 || Math.abs(vy) > 0.0001) {
      // 셰이더가 역매핑(uv += disp → 픽셀은 -disp로 이동)이므로 드래그 반대 부호로 적립해야
      // 손가락을 따라 픽셀이 밀린다.
      addPush(bodyField, uv[0], uv[1], -vx * 3, -vy * 3, r, 0.9);
    }
  } else if (brushMode === 'shrink') {
    // 축소: 바깥 방향 변위 → 주변부가 안으로 당겨지며 대상이 작아진다.
    addRadialPush(bodyField, uv[0], uv[1], r, 0.05, -1);
  } else if (brushMode === 'grow') {
    // 확대: 안쪽 방향 변위 → 중심부가 퍼지며 대상이 커진다.
    addRadialPush(bodyField, uv[0], uv[1], r, 0.05, 1);
  }
  lastBrushPoint = uv;
  brushDirty = true;
}

async function detectFacesAndSetup(img) {
  const statusEl = document.getElementById('faceStatus');
  const slidersEl = document.getElementById('faceSliders');
  statusEl.style.display = 'block';
  statusEl.textContent = '얼굴을 찾는 중...';
  slidersEl.style.display = 'none';
  try {
    const FaceModule = await waitForFaceModule();
    const faces = await FaceModule.detectFaces(img);
    if (sourceImage !== img) return;
    faceLandmarksData = faces;
    if (!faces.length) {
      statusEl.textContent = '얼굴을 찾지 못했어요';
      engine.setFaceMask(null);
      return;
    }
    statusEl.style.display = 'none';
    slidersEl.style.display = 'block';
    const maskCanvas = FaceModule.buildFaceMaskCanvas(faces, canvas.width, canvas.height);
    engine.setFaceMask(maskCanvas);
    faceParams.skinSmooth = 0.4;
    engine.setParams({ skinSmooth: faceParams.skinSmooth, skinBrighten: faceParams.skinBrighten });
    syncFaceSlidersUI();
    recomputeDisplacement();
    renderPreview();
  } catch (err) {
    statusEl.textContent = '얼굴 인식을 사용할 수 없어요';
    console.error(err);
  }
}

const PREVIEW_MAX = 1100; // 표시(CSS) 크기 상한
const BUFFER_MAX = 1920; // 실제 렌더 버퍼 상한 (성능 보호)
const EDIT_SRC_MAX = 2048; // 편집용 소스 텍스처 상한

const srcW = (o) => o.naturalWidth || o.width;
const srcH = (o) => o.naturalHeight || o.height;

// 편집용 소스는 항상 2D 캔버스로 만든다(잡티 제거가 픽셀을 직접 수정하기 위함).
// 큰 원본은 브라우저 고품질 축소로 미리 줄여 앨리어싱도 방지.
function prepareEditCanvas(img) {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const s = Math.min(1, EDIT_SRC_MAX / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * s));
  c.height = Math.max(1, Math.round(h * s));
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return c;
}

// --- 잡티 제거(힐링) 상태 ---
let editCanvas = null;
let editCtx = null;
let originalEditData = null;
let healOn = false;
let healStroking = false;
let healSizeVal = 18;
let lastHealPt = null;
const healUndo = [];
const HEAL_UNDO_LIMIT = 4;
const healTmp = document.createElement('canvas');

function healActive() {
  return currentTab === 'face' && healOn && !!editCanvas;
}

function updateHealUndoBtn() {
  const b = document.getElementById('healUndoBtn');
  if (b) b.disabled = healUndo.length === 0;
}

function pushHealUndo() {
  if (!editCtx) return;
  try {
    healUndo.push(editCtx.getImageData(0, 0, editCanvas.width, editCanvas.height));
    if (healUndo.length > HEAL_UNDO_LIMIT) healUndo.shift();
  } catch (e) {
    /* getImageData 실패 시 무시 */
  }
  updateHealUndoBtn();
}

// 이웃 패치 중 가장 매끄러운(분산 낮은=깨끗한 피부) 곳을 골라 잡티 위에 페더링으로 덮는다.
function patchVariance(sx, sy, r) {
  const d = editCtx.getImageData(sx - r, sy - r, r * 2, r * 2).data;
  let sum = 0, sum2 = 0, n = 0;
  for (let i = 0; i < d.length; i += 16) {
    const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    sum += l;
    sum2 += l * l;
    n++;
  }
  const mean = sum / n;
  return sum2 / n - mean * mean;
}

function healAt(uv) {
  if (!editCanvas) return;
  const W = editCanvas.width;
  const H = editCanvas.height;
  const cx = Math.round(uv[0] * W);
  const cy = Math.round(uv[1] * H);
  const dispW = Math.max(1, cssW * zoom);
  let r = Math.round(healSizeVal * (W / dispW));
  r = Math.max(5, Math.min(r, Math.floor(Math.min(W, H) / 2) - 2));
  if (cx < 0 || cy < 0 || cx >= W || cy >= H) return;

  const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]];
  const dist = Math.round(r * 2.4);
  let best = null;
  let bestVar = Infinity;
  for (const [dx, dy] of dirs) {
    const sx = cx + Math.round(dx * dist);
    const sy = cy + Math.round(dy * dist);
    if (sx - r < 0 || sy - r < 0 || sx + r >= W || sy + r >= H) continue;
    const v = patchVariance(sx, sy, r);
    if (v < bestVar) {
      bestVar = v;
      best = [sx, sy];
    }
  }
  if (!best) return;
  const [sx, sy] = best;
  const size = r * 2;
  healTmp.width = size;
  healTmp.height = size;
  const tctx = healTmp.getContext('2d');
  tctx.clearRect(0, 0, size, size);
  tctx.drawImage(editCanvas, sx - r, sy - r, size, size, 0, 0, size, size);
  tctx.globalCompositeOperation = 'destination-in';
  const g = tctx.createRadialGradient(r, r, r * 0.25, r, r, r);
  g.addColorStop(0, 'rgba(0,0,0,1)');
  g.addColorStop(0.65, 'rgba(0,0,0,0.85)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  tctx.fillStyle = g;
  tctx.fillRect(0, 0, size, size);
  tctx.globalCompositeOperation = 'source-over';
  editCtx.drawImage(healTmp, cx - r, cy - r);
  engine.loadImage(editCanvas);
  renderPreview();
}

function updateHealRing(clientX, clientY) {
  brushRing.style.width = `${healSizeVal * 2}px`;
  brushRing.style.height = `${healSizeVal * 2}px`;
  brushRing.style.left = `${clientX}px`;
  brushRing.style.top = `${clientY}px`;
  brushRing.style.display = 'block';
}

function fitCanvasToImage(imgW, imgH) {
  const inset = 16;
  const wrapW = wrapEl.clientWidth - inset * 2;
  const wrapH = wrapEl.clientHeight - inset * 2;
  const cssScale = Math.min(1, PREVIEW_MAX / Math.max(imgW, imgH), wrapW / imgW, wrapH / imgH);
  const dispW = Math.round(imgW * cssScale);
  const dispH = Math.round(imgH * cssScale);

  // 레티나/고DPR 화면에서 선명하게: 버퍼를 실제 픽셀 밀도만큼 키우되 성능 위해 상한.
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  let bufScale = dpr;
  if (Math.max(dispW, dispH) * dpr > BUFFER_MAX) {
    bufScale = BUFFER_MAX / Math.max(dispW, dispH);
  }
  const bw = Math.max(1, Math.round(dispW * bufScale));
  const bh = Math.max(1, Math.round(dispH * bufScale));

  engine.resize(bw, bh);
  cssW = dispW;
  cssH = dispH;
  canvas.style.width = `${dispW}px`;
  canvas.style.height = `${dispH}px`;
  resetView();
}

function renderPreview() {
  if (showingOriginal) {
    const saved = { ...engine.params };
    const savedDisp = engine.hasDisplacement;
    const savedMask = engine.hasFaceMask;
    engine.setParams({
      slim: 0,
      waistSlim: 0,
      legSlim: 0,
      legStretch: 0,
      skinSmooth: 0,
      skinBrighten: 0,
      brightness: 0,
      contrast: 0,
      saturation: 0,
      temperature: 0,
      tint: 0,
      fade: 0,
      vignette: 0,
      grain: 0,
      sharpen: 0,
    });
    engine.hasDisplacement = false;
    engine.hasFaceMask = false;
    engine.render();
    engine.params = saved;
    engine.hasDisplacement = savedDisp;
    engine.hasFaceMask = savedMask;
  } else {
    engine.render();
  }
}

function selectFilter(id) {
  activeFilterId = id;
  const preset = getFilterPreset(id);
  engine.setParams(preset.params);
  renderPreview();
  syncAdjustSlidersUI();
  document.querySelectorAll('.filter-thumb').forEach((el) => {
    el.classList.toggle('active', el.dataset.id === id);
  });
}

function buildFilterThumbs() {
  const row = document.getElementById('filterRow');
  row.innerHTML = FILTER_PRESETS.map(
    (f) => `
    <button class="filter-thumb ${f.id === activeFilterId ? 'active' : ''}" data-id="${f.id}">
      <span class="thumb-img"><img id="thumb-${f.id}" /></span>
      <span>${f.name}</span>
    </button>
  `
  ).join('');
  row.querySelectorAll('.filter-thumb').forEach((btn) => {
    btn.addEventListener('click', () => selectFilter(btn.dataset.id));
  });
}

function renderThumbnails() {
  if (!thumbEngine) {
    const thumbCanvas = document.createElement('canvas');
    thumbCanvas.width = 64;
    thumbCanvas.height = 64;
    thumbEngine = new GlowEngine(thumbCanvas);
  }
  thumbEngine.loadImage(sourceImage);
  FILTER_PRESETS.forEach((f) => {
    thumbEngine.setParams({ ...DEFAULT_ADJUST, ...f.params, slim: 0, legStretch: 0, skinSmooth: 0 });
    thumbEngine.render();
    const img = document.getElementById(`thumb-${f.id}`);
    if (img) img.src = thumbEngine.canvas.toDataURL('image/jpeg', 0.7);
  });
}

const DEFAULT_ADJUST = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  temperature: 0,
  tint: 0,
  fade: 0,
  vignette: 0,
  grain: 0,
  sharpen: 0,
};

function buildAdjustSliders() {
  adjustGroup = buildParamGroup(
    document.getElementById('panelAdjust'),
    ADJUST_SLIDERS,
    (k) => engine.params[k] ?? 0,
    (k, v) => {
      engine.setParams({ [k]: v });
      renderPreview();
    }
  );
}

function syncAdjustSlidersUI() {
  if (adjustGroup) adjustGroup.syncActive();
}

function switchTab(tab) {
  currentTab = tab;
  document.querySelectorAll('.editor-tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  ['filter', 'adjust', 'face', 'body'].forEach((t) => {
    document.getElementById(`panel${t[0].toUpperCase()}${t.slice(1)}`).style.display = t === tab ? 'block' : 'none';
  });
  updateLegGuide();
}

document.getElementById('editorTabs').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-tab]');
  if (btn) switchTab(btn.dataset.tab);
});

function showEditorUI() {
  document.getElementById('dropzone').style.display = 'none';
  canvas.style.display = 'block';
  document.getElementById('actionBar').style.display = 'flex';
  document.getElementById('editorTabs').style.display = 'flex';
  document.getElementById('editorPanel').style.display = 'block';
  document.getElementById('compareBtn').classList.add('visible');
  document.getElementById('navTabbar').style.display = 'none';
}

function onImageLoaded(img) {
  editCanvas = prepareEditCanvas(img);
  editCtx = editCanvas.getContext('2d', { willReadFrequently: true });
  originalEditData = editCtx.getImageData(0, 0, editCanvas.width, editCanvas.height);
  healUndo.length = 0;
  healOn = false;
  document.getElementById('healToggle').classList.remove('active');
  document.getElementById('healControls').style.display = 'none';
  updateHealUndoBtn();
  sourceImage = editCanvas;
  engine.loadImage(editCanvas);
  showEditorUI();
  fitCanvasToImage(srcW(editCanvas), srcH(editCanvas));
  activeFilterId = 'original';
  faceLandmarksData = null;
  faceParams = { skinSmooth: 0, skinBrighten: 0, faceShrink: 0, jawSlim: 0, eyeEnlarge: 0 };
  bodyField = createDisplacementField();
  engine.setFaceMask(null);
  engine.setDisplacement(null);
  engine.setPersonMask(null);
  personMaskCanvas = null;
  bgLockOn = false;
  document.getElementById('bgLockToggle').classList.remove('active');
  document.getElementById('bgLockStatus').textContent = '';
  legLine = 0.55;
  engine.setParams({ ...DEFAULT_ADJUST, slim: 0, waistSlim: 0, legSlim: 0, legStretch: 0, legLine: 0.55, skinSmooth: 0, skinBrighten: 0 });
  syncFaceSlidersUI();
  syncBodySlidersUI();
  brushMode = '';
  lastBrushPoint = null;
  undoStack.length = 0;
  updateUndoBtn();
  document.querySelectorAll('#brushChips .chip').forEach((c) => c.classList.remove('active'));
  document.getElementById('brushSizeRow').style.display = 'none';
  buildFilterThumbs();
  renderThumbnails();
  selectFilter('original');
  updateLegGuide();
  detectFacesAndSetup(sourceImage);
}

window.addEventListener('resize', () => {
  if (!sourceImage) return;
  fitCanvasToImage(srcW(sourceImage), srcH(sourceImage));
  renderPreview();
});

function loadFile(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    const img = new Image();
    img.onload = () => onImageLoaded(img);
    img.onerror = () =>
      showToast('이 사진 형식은 열 수 없어요. 다른 사진을 선택하거나 카메라로 다시 찍어 주세요');
    img.src = e.target.result;
  };
  reader.onerror = () => showToast('사진을 불러오지 못했어요. 다시 시도해 주세요');
  reader.readAsDataURL(file);
}

document.getElementById('pickBtn').addEventListener('click', () => document.getElementById('fileInput').click());
document.getElementById('newPhotoBtn').addEventListener('click', () => document.getElementById('fileInput').click());
document.getElementById('fileInput').addEventListener('change', (e) => loadFile(e.target.files[0]));

function brushActive() {
  return currentTab === 'body' && brushMode;
}

function endBrushStroke() {
  if (brushStroking) {
    brushStroking = false;
    lastBrushPoint = null;
  }
  hideBrushRing();
}

function startPinch() {
  const pts = [...activePointers.values()];
  const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  pinchPrev = { dist, mx: (pts[0].x + pts[1].x) / 2, my: (pts[0].y + pts[1].y) / 2 };
  gesture = 'pinch';
}

canvas.addEventListener('pointerdown', (e) => {
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (activePointers.size === 2) {
    endBrushStroke();
    startPinch();
  } else if (activePointers.size === 1) {
    if (healActive()) {
      gesture = 'heal';
      healStroking = true;
      pushHealUndo();
      const uv = canvasPointToUv(e);
      healAt(uv);
      lastHealPt = uv;
      updateHealRing(e.clientX, e.clientY);
    } else if (brushActive()) {
      gesture = 'brush';
      brushStroking = true;
      lastBrushPoint = null;
      pushUndoSnapshot();
      paintBrush(canvasPointToUv(e));
      updateBrushRing(e.clientX, e.clientY);
    } else if (zoom > 1.01) {
      gesture = 'pan';
      panPrev = { x: e.clientX, y: e.clientY };
    } else {
      gesture = null;
    }
  }
});

window.addEventListener('pointermove', (e) => {
  if (legDragging) {
    const rect = canvas.getBoundingClientRect();
    legLine = clamp((e.clientY - rect.top) / rect.height, 0.2, 0.95);
    engine.setParams({ legLine });
    updateLegGuide();
    renderPreview();
    return;
  }
  if (!activePointers.has(e.pointerId)) return;
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

  if (gesture === 'pinch' && activePointers.size >= 2) {
    const pts = [...activePointers.values()];
    const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    const mx = (pts[0].x + pts[1].x) / 2;
    const my = (pts[0].y + pts[1].y) / 2;
    const wrapRect = wrapEl.getBoundingClientRect();
    const fsx = mx - wrapRect.left;
    const fsy = my - wrapRect.top;
    const fsPrevX = pinchPrev.mx - wrapRect.left;
    const fsPrevY = pinchPrev.my - wrapRect.top;
    const zoom2 = clamp((zoom * dist) / pinchPrev.dist, MIN_ZOOM, MAX_ZOOM);
    const lx = (fsPrevX - panX) / zoom;
    const ly = (fsPrevY - panY) / zoom;
    panX = fsx - zoom2 * lx;
    panY = fsy - zoom2 * ly;
    zoom = zoom2;
    clampPan();
    applyTransform();
    pinchPrev = { dist, mx, my };
  } else if (gesture === 'brush') {
    paintBrush(canvasPointToUv(e));
    updateBrushRing(e.clientX, e.clientY);
  } else if (gesture === 'heal') {
    const uv = canvasPointToUv(e);
    const dispW = Math.max(1, cssW * zoom);
    const stepUv = (healSizeVal / dispW) * 0.8;
    if (!lastHealPt || Math.hypot(uv[0] - lastHealPt[0], uv[1] - lastHealPt[1]) > stepUv) {
      healAt(uv);
      lastHealPt = uv;
    }
    updateHealRing(e.clientX, e.clientY);
  } else if (gesture === 'pan') {
    panX += e.clientX - panPrev.x;
    panY += e.clientY - panPrev.y;
    panPrev = { x: e.clientX, y: e.clientY };
    clampPan();
    applyTransform();
  }
});

['pointerup', 'pointercancel'].forEach((ev) =>
  window.addEventListener(ev, (e) => {
    if (legDragging && (ev === 'pointerup' || ev === 'pointercancel')) {
      legDragging = false;
    }
    if (!activePointers.has(e.pointerId)) return;
    activePointers.delete(e.pointerId);
    if (activePointers.size === 0) {
      endBrushStroke();
      if (healStroking) {
        healStroking = false;
        lastHealPt = null;
        hideBrushRing();
      }
      gesture = null;
      pinchPrev = null;
    } else if (activePointers.size === 1) {
      pinchPrev = null;
      const only = [...activePointers.values()][0];
      if (zoom > 1.01) {
        gesture = 'pan';
        panPrev = { x: only.x, y: only.y };
      } else {
        gesture = null;
      }
    }
  })
);

// 원본 비교 - 버튼을 누르고 있는 동안만 원본 표시
const compareBtn = document.getElementById('compareBtn');
function startCompare(e) {
  e.preventDefault();
  e.stopPropagation();
  showingOriginal = true;
  compareBtn.classList.add('holding');
  renderPreview();
}
function endCompare() {
  if (!showingOriginal) return;
  showingOriginal = false;
  compareBtn.classList.remove('holding');
  renderPreview();
}
compareBtn.addEventListener('pointerdown', startCompare);
['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => compareBtn.addEventListener(ev, endCompare));

// 다리 시작선 드래그
const legHandle = document.getElementById('legHandle');
legHandle.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  e.stopPropagation();
  legDragging = true;
});

// 자동보정 - AI 없이 히스토그램·그레이월드 화이트밸런스로 밝기·대비·색·채도 자동 산출
let autoCanvas = null;
function computeAutoAdjust(img) {
  if (!autoCanvas) autoCanvas = document.createElement('canvas');
  const long = 128;
  const iw = srcW(img);
  const ih = srcH(img);
  const s = Math.min(1, long / Math.max(iw, ih));
  const w = Math.max(1, Math.round(iw * s));
  const h = Math.max(1, Math.round(ih * s));
  autoCanvas.width = w;
  autoCanvas.height = h;
  const ctx = autoCanvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;
  const n = w * h;

  const hist = new Array(256).fill(0);
  let sumR = 0, sumG = 0, sumB = 0, sumL = 0, sumChroma = 0;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    sumR += r;
    sumG += g;
    sumB += b;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    sumL += lum;
    hist[Math.round(lum)]++;
    sumChroma += (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
  }

  // 흑점/백점 (0.5% 지점) → 대비 여유 파악
  const lowCut = n * 0.005;
  let acc = 0, bp = 0, wp = 255;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= lowCut) { bp = v; break; }
  }
  acc = 0;
  for (let v = 255; v >= 0; v--) {
    acc += hist[v];
    if (acc >= lowCut) { wp = v; break; }
  }
  const bp01 = bp / 255;
  const wp01 = wp / 255;
  const spread = Math.max(0.2, wp01 - bp01);
  const meanL = sumL / n / 255;
  const avgR = sumR / n / 255;
  const avgG = sumG / n / 255;
  const avgB = sumB / n / 255;
  const avg = (avgR + avgG + avgB) / 3;
  const avgChroma = sumChroma / n;

  // 밝기: 평균을 0.52로 부드럽게 끌어옴
  const brightness = clamp((0.52 - meanL) * 0.55, -0.14, 0.14);
  // 대비: 톤 범위가 좁을수록(뿌연 사진) 더 보강
  const contrast = clamp((0.92 - spread) * 0.7, 0, 0.32);
  // 화이트밸런스(그레이월드): 색편향을 부분적으로만 완화(자연스러움 우선)
  // dR=avg-avgR, dB=avg-avgB. 따뜻하면(R과다) 시원하게, 차가우면 따뜻하게.
  const temperature = clamp(((avg - avgR) - (avg - avgB)) / 0.24 * 0.6, -0.16, 0.16);
  const tint = clamp((avg - avgG) / 0.1 * 0.4, -0.1, 0.1);
  // 채도: 칙칙할수록 더, 이미 화사하면 덜
  const saturation = clamp(0.2 - avgChroma * 0.35, 0, 0.14);

  return { ...DEFAULT_ADJUST, brightness, contrast, temperature, tint, saturation, sharpen: 0.12 };
}

function autoEnhance() {
  if (!sourceImage) return;
  const p = computeAutoAdjust(sourceImage);
  activeFilterId = 'original';
  document.querySelectorAll('.filter-thumb').forEach((el) => el.classList.toggle('active', el.dataset.id === 'original'));
  engine.setParams(p);
  syncAdjustSlidersUI();
  renderPreview();
  showToast('자동보정을 적용했어요');
}

document.getElementById('autoBtn').addEventListener('click', autoEnhance);

// 배경 고정 (인물 세그멘테이션)
let bgLockOn = false;
let personMaskCanvas = null; // 현재 사진의 인물 마스크 캐시
document.getElementById('bgLockToggle').addEventListener('click', async () => {
  const toggle = document.getElementById('bgLockToggle');
  const status = document.getElementById('bgLockStatus');
  if (!sourceImage) return;
  bgLockOn = !bgLockOn;
  toggle.classList.toggle('active', bgLockOn);
  if (!bgLockOn) {
    engine.setPersonMask(null);
    status.textContent = '';
    renderPreview();
    return;
  }
  if (personMaskCanvas) {
    engine.setPersonMask(personMaskCanvas);
    status.textContent = '';
    renderPreview();
    return;
  }
  status.textContent = '인물 분석 중...';
  try {
    const FaceModule = await waitForFaceModule();
    const mask = await FaceModule.segmentPerson(sourceImage);
    if (!bgLockOn) return; // 그새 껐으면 무시
    if (mask) {
      personMaskCanvas = mask;
      engine.setPersonMask(mask);
      status.textContent = '';
    } else {
      status.textContent = '인물을 찾지 못했어요';
      bgLockOn = false;
      toggle.classList.remove('active');
    }
    renderPreview();
  } catch (err) {
    status.textContent = '배경 고정을 쓸 수 없어요';
    bgLockOn = false;
    toggle.classList.remove('active');
    console.error(err);
  }
});

// 잡티 제거 UI
document.getElementById('healToggle').addEventListener('click', () => {
  healOn = !healOn;
  document.getElementById('healToggle').classList.toggle('active', healOn);
  document.getElementById('healControls').style.display = healOn ? 'block' : 'none';
  if (!healOn) hideBrushRing();
});

const healSizeSlider = document.getElementById('slider-healSize');
healSizeSlider.addEventListener('input', () => {
  healSizeVal = parseFloat(healSizeSlider.value);
  document.getElementById('val-healSize').textContent = healSizeVal;
});

document.getElementById('healUndoBtn').addEventListener('click', () => {
  const snap = healUndo.pop();
  if (!snap) return;
  editCtx.putImageData(snap, 0, 0);
  engine.loadImage(editCanvas);
  renderPreview();
  updateHealUndoBtn();
});

// 초기화 - 편집만 리셋(사진·뷰 유지)
document.getElementById('resetBtn').addEventListener('click', () => {
  if (!sourceImage) return;
  // 잡티 제거까지 원상복구
  if (originalEditData && editCtx) {
    editCtx.putImageData(originalEditData, 0, 0);
    engine.loadImage(editCanvas);
    healUndo.length = 0;
    updateHealUndoBtn();
  }
  faceParams.jawSlim = 0;
  faceParams.eyeEnlarge = 0;
  faceParams.faceShrink = 0;
  faceParams.skinSmooth = engine.hasFaceMask ? 0.4 : 0;
  faceParams.skinBrighten = 0;
  bodyField = createDisplacementField();
  undoStack.length = 0;
  updateUndoBtn();
  legLine = 0.55;
  engine.setParams({
    ...DEFAULT_ADJUST,
    slim: 0,
    waistSlim: 0,
    legSlim: 0,
    legStretch: 0,
    legLine: 0.55,
    skinSmooth: faceParams.skinSmooth,
    skinBrighten: 0,
  });
  syncAdjustSlidersUI();
  syncFaceSlidersUI();
  syncBodySlidersUI();
  recomputeDisplacement();
  selectFilter('original');
  updateLegGuide();
  showToast('보정을 초기화했어요');
});

function showToast(msg) {
  let toast = document.getElementById('icutToast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'icutToast';
    toast.className = 'toast';
    document.body.appendChild(toast);
  }
  toast.textContent = msg;
  toast.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => toast.classList.remove('show'), 2200);
}

const saveBtn = document.getElementById('saveBtn');
saveBtn.addEventListener('click', async () => {
  if (!sourceImage) return;
  saveBtn.disabled = true;
  saveBtn.textContent = '저장 중...';
  try {
    const blob = await engine.exportBlob(1600, 0.82);
    const filename = `icut_${activeFilterId}_${Date.now()}.jpg`;

    // 1) 폰에 저장 (아이폰=공유시트, 갤럭시=공유/다운로드) — 사용자 제스처 활성 상태에서 먼저
    const how = await saveOrShareBlob(blob, filename);

    // 2) 서버 앨범에도 항상 업로드
    const form = new FormData();
    form.append('photo', blob, filename);
    form.append('label', activeFilterId);
    const res = await fetch('/api/photos', { method: 'POST', body: form });
    if (!res.ok) throw new Error((await res.json()).error || '업로드 실패');

    if (how === 'cancelled') showToast('내 앨범에 저장했어요');
    else showToast('저장했어요. 내 앨범에서도 볼 수 있어요');
  } catch (err) {
    showToast(err.message || '저장에 실패했어요');
  } finally {
    saveBtn.disabled = false;
    saveBtn.textContent = '저장';
  }
});

document.getElementById('galleryBtn').addEventListener('click', () => (window.location.href = '/gallery.html'));
document.getElementById('adminBtn').addEventListener('click', () => (window.location.href = '/admin.html'));
document.getElementById('logoutBtn').addEventListener('click', async () => {
  await api.logout();
  window.location.href = '/login.html';
});

buildAdjustSliders();
buildFaceSliders();
buildBodySliders();

(async () => {
  const user = await requireLogin();
  if (!user) return;
  if (user.isAdmin) {
    document.getElementById('adminBtn').style.display = 'inline-flex';
    document.getElementById('navAdminTab').style.display = 'flex';
  }
})();

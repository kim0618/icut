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

// 피부보정·피부톤은 0~1(양). 얼굴/몸매 모양 보정은 -1~1 양방향(가운데 0 = 원본).
const FACE_SLIDERS = [
  { key: 'skinSmooth', label: '피부보정', min: 0, max: 1, step: 0.01 },
  { key: 'skinBrighten', label: '피부톤 밝게', min: 0, max: 1, step: 0.01 },
  { key: 'teeth', label: '치아 미백', min: 0, max: 1, step: 0.01 },
  { key: 'darkCircle', label: '다크서클', min: 0, max: 1, step: 0.01 },
  { key: 'eyeBright', label: '눈 밝게', min: 0, max: 1, step: 0.01 },
  { key: 'lipTint', label: '입술 톤', min: 0, max: 1, step: 0.01 },
  { key: 'faceShrink', label: '얼굴 크기', min: -1, max: 1, step: 0.01 },
  { key: 'jawSlim', label: '갸름하게', min: -1, max: 1, step: 0.01 },
  { key: 'eyeEnlarge', label: '눈 크기', min: -1, max: 1, step: 0.01 },
];

// 얼굴 탭에서 지오메트리(워프)를 바꾸는 키. 나머지는 색·마스크 파라미터.
const FACE_WARP_KEYS = ['faceShrink', 'jawSlim', 'eyeEnlarge'];

const BODY_SLIDERS = [
  { key: 'slim', label: '전신 슬림', min: -1, max: 1, step: 0.01 },
  { key: 'waistSlim', label: '허리 슬림', min: -1, max: 1, step: 0.01 },
  { key: 'legSlim', label: '다리 슬림', min: -1, max: 1, step: 0.01 },
  // 줄이기(음수)는 사진 아래 바깥 픽셀을 끌어와 줄무늬가 생기므로 늘리기 전용
  { key: 'legStretch', label: '다리 늘리기', min: 0, max: 1, step: 0.01 },
];

const canvas = document.getElementById('glCanvas');
const engine = new GlowEngine(canvas);
let sourceImage = null;
let activeFilterId = 'original';
let currentTab = 'filter';

let faceLandmarksData = null;
const FACE_PARAM_ZERO = {
  skinSmooth: 0, skinBrighten: 0, faceShrink: 0, jawSlim: 0, eyeEnlarge: 0,
  teeth: 0, darkCircle: 0, eyeBright: 0, lipTint: 0,
};
let faceParams = { ...FACE_PARAM_ZERO };
let bodyField = createDisplacementField();

// 되돌리기 히스토리(잡티 제거를 시간순으로 취소)
const history = [];
const HISTORY_LIMIT = 8;
function updateUndoUI() {
  const b = document.getElementById('undoBtn');
  if (b) b.style.display = history.length ? 'flex' : 'none';
}
function pushHistory(entry) {
  history.push(entry);
  if (history.length > HISTORY_LIMIT) history.shift();
  updateUndoUI();
}
function globalUndo() {
  const entry = history.pop();
  if (!entry) return;
  if (entry.kind === 'heal' && editCtx) {
    editCtx.putImageData(entry.data, 0, 0);
    engine.loadImage(editCanvas);
  }
  renderPreview();
  updateUndoUI();
}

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
let gesture = null; // 'heal' | 'pan' | 'pinch'
let pinchPrev = null; // {dist, mx, my}
let panPrev = null; // {x, y}
let legLine = 0.55;
let legDragging = false;
let compareOn = false;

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
  if (compareOn) positionCompareDivider();
  scheduleZoomRender();
}

// 줌하면 CSS 확대라 버퍼 픽셀이 그대로 늘어나 흐려진다.
// 조작이 멈추면(디바운스) 줌 배율에 맞는 고해상도로 버퍼를 다시 그려 선명하게.
// 상한은 편집 소스 해상도(EDIT_SRC_MAX) - 그 이상은 원천 디테일이 없어 의미 없음.
let zoomRenderTimer = null;
function scheduleZoomRender() {
  clearTimeout(zoomRenderTimer);
  zoomRenderTimer = setTimeout(() => {
    if (!sourceImage || !cssW || !cssH) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const srcLong = Math.max(srcW(sourceImage), srcH(sourceImage));
    const targetLong = Math.round(
      Math.min(Math.max(cssW, cssH) * dpr * zoom, srcLong, ZOOM_BUFFER_MAX)
    );
    const curLong = Math.max(engine.canvas.width, engine.canvas.height);
    if (Math.abs(targetLong - curLong) / Math.max(1, curLong) < 0.08) return;
    const aspect = cssW / cssH;
    let bw, bh;
    if (aspect >= 1) {
      bw = targetLong;
      bh = Math.max(1, Math.round(targetLong / aspect));
    } else {
      bh = targetLong;
      bw = Math.max(1, Math.round(targetLong * aspect));
    }
    engine.resize(bw, bh);
    renderPreview();
  }, 150);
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

// 항목 칩을 탭하면 아래에 해당 컨트롤(슬라이더 또는 도구 패널)이 뜨는 통일 방식.
let adjustGroup = null;
let faceGroup = null;
let bodyGroup = null;

function buildControlGroup(container, sliders, getVal, setVal, tools) {
  tools = tools || [];
  container.innerHTML = `
    <div class="param-chips"></div>
    <div class="param-slider">
      <div class="slider-label"><span class="pname"></span><span class="val pval">0</span></div>
      <input type="range" class="prange" />
    </div>`;
  const chipsEl = container.querySelector('.param-chips');
  const sliderEl = container.querySelector('.param-slider');
  const range = container.querySelector('.prange');
  const nameEl = container.querySelector('.pname');
  const valEl = container.querySelector('.pval');

  const items = [
    ...sliders.map((s) => ({ ...s, kind: 'slider' })),
    ...tools.map((t) => ({ ...t, kind: 'tool' })),
  ];
  chipsEl.innerHTML = items
    .map((c) => `<button class="param-chip" data-key="${c.key}">${c.label}</button>`)
    .join('');
  let active = null;

  function hideTools() {
    tools.forEach((t) => {
      const el = document.getElementById(t.panelId);
      if (el) el.style.display = 'none';
    });
  }

  function select(key) {
    const prev = items.find((c) => c.key === active);
    if (prev && prev.kind === 'tool' && prev.onDeselect) prev.onDeselect();
    active = key;
    const item = items.find((c) => c.key === key);
    chipsEl.querySelectorAll('.param-chip').forEach((c) => c.classList.toggle('active', c.dataset.key === key));
    if (item.kind === 'slider') {
      hideTools();
      sliderEl.style.display = 'block';
      range.min = item.min;
      range.max = item.max;
      range.step = item.step;
      const v = getVal(key);
      range.value = v;
      nameEl.textContent = item.label;
      valEl.textContent = Math.round(v * 100);
    } else {
      sliderEl.style.display = 'none';
      hideTools();
      const el = document.getElementById(item.panelId);
      if (el) el.style.display = 'block';
      if (item.onSelect) item.onSelect();
    }
  }

  chipsEl.querySelectorAll('.param-chip').forEach((c) => {
    c.addEventListener('click', () => select(c.dataset.key));
  });
  range.addEventListener('input', () => {
    const v = parseFloat(range.value);
    setVal(active, v);
    valEl.textContent = Math.round(v * 100);
  });

  select(sliders[0].key);
  return {
    syncActive: () => {
      const item = items.find((c) => c.key === active);
      if (item && item.kind === 'slider') {
        range.value = getVal(active);
        valEl.textContent = Math.round(getVal(active) * 100);
      }
    },
    reset: () => select(sliders[0].key),
  };
}

function buildFaceSliders() {
  faceGroup = buildControlGroup(
    document.getElementById('faceSliders'),
    FACE_SLIDERS,
    (k) => faceParams[k] ?? 0,
    (k, v) => {
      faceParams[k] = v;
      if (FACE_WARP_KEYS.includes(k)) {
        recomputeDisplacement();
      } else {
        engine.setParams({ [k]: v });
      }
      renderPreview();
    },
    [
      {
        key: 'heal',
        label: '🩹 잡티',
        panelId: 'healControls',
        onSelect: () => {
          healOn = true;
        },
        onDeselect: () => {
          healOn = false;
          hideBrushRing();
        },
      },
    ]
  );
}

function syncFaceSlidersUI() {
  if (faceGroup) faceGroup.syncActive();
}

function buildBodySliders() {
  bodyGroup = buildControlGroup(
    document.getElementById('bodySliders'),
    BODY_SLIDERS,
    (k) => engine.params[k] ?? 0,
    (k, v) => {
      engine.setParams({ [k]: v });
      renderPreview();
    },
    [
      {
        key: 'bglock',
        label: '🔒 배경 고정',
        panelId: 'bgLockControls',
        onSelect: () => {},
        onDeselect: () => {},
      },
    ]
  );
}

function syncBodySlidersUI() {
  if (bodyGroup) bodyGroup.syncActive();
}

function canvasPointToUv(e) {
  const rect = canvas.getBoundingClientRect();
  const x = ((e.clientX - rect.left) / rect.width);
  const y = ((e.clientY - rect.top) / rect.height);
  return [Math.min(1, Math.max(0, x)), Math.min(1, Math.max(0, y))];
}

let detectedFaceSize = 0;
function faceSizeOf(lm) {
  let minx = 1, maxx = 0, miny = 1, maxy = 0;
  for (const p of lm) {
    if (p.x < minx) minx = p.x;
    if (p.x > maxx) maxx = p.x;
    if (p.y < miny) miny = p.y;
    if (p.y > maxy) maxy = p.y;
  }
  return Math.max(maxx - minx, maxy - miny);
}

async function detectFacesAndSetup(img) {
  const statusEl = document.getElementById('faceStatus');
  statusEl.style.display = 'none';
  try {
    const FaceModule = await waitForFaceModule();
    const faces = await FaceModule.detectFaces(img);
    if (sourceImage !== img) return;
    faceLandmarksData = faces;
    if (!faces.length) {
      statusEl.style.display = 'block';
      statusEl.textContent = '얼굴을 못 찾아 피부·윤곽 보정은 제한돼요 (잡티 제거는 가능)';
      engine.setFaceMask(null);
      engine.setPartsMask(null);
      return;
    }
    // 마스크는 UV로 샘플되므로 해상도를 낮춰도 정합 유지(메모리·속도 절약).
    const maskLong = 1000;
    const ms = Math.min(1, maskLong / Math.max(canvas.width, canvas.height));
    const mw = Math.max(1, Math.round(canvas.width * ms));
    const mh = Math.max(1, Math.round(canvas.height * ms));
    engine.setFaceMask(FaceModule.buildFaceMaskCanvas(faces, mw, mh));
    // 부위 마스크(치아·입술·눈·다크서클)
    try {
      engine.setPartsMask(FaceModule.buildPartsMask(faces, mw, mh));
    } catch (e) {
      engine.setPartsMask(null);
    }
    // 스무딩 블러 반경·강도를 얼굴 크기에 맞춤(작은 얼굴이 뭉개지지 않게).
    detectedFaceSize = faceSizeOf(faces[0]);
    engine.setParams({ skinBlurScale: clamp(detectedFaceSize / 0.7, 0.12, 1) });
    faceParams.skinSmooth = detectedFaceSize > 0.35 ? 0.4 : 0.2;
    engine.setParams({ skinSmooth: faceParams.skinSmooth, skinBrighten: faceParams.skinBrighten });
    syncFaceSlidersUI();
    recomputeDisplacement();
    renderPreview();
  } catch (err) {
    statusEl.style.display = 'block';
    statusEl.textContent = '얼굴 인식을 사용할 수 없어요';
    console.error(err);
  }
}

const PREVIEW_MAX = 1100; // 표시(CSS) 크기 상한
const BUFFER_MAX = 1920; // 기본(줌 1배) 렌더 버퍼 상한
const ZOOM_BUFFER_MAX = 2560; // 줌 시 재렌더 버퍼 상한
const EDIT_SRC_MAX = 2560; // 편집용 소스 텍스처 상한(줌 디테일의 원천)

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
let healStart = null; // 탭 판정용 시작 좌표
let healMoved = false;
const healTmp = document.createElement('canvas');

function healActive() {
  return currentTab === 'face' && healOn && !!editCanvas;
}

function pushHealUndo() {
  if (!editCtx) return;
  try {
    pushHistory({ kind: 'heal', data: editCtx.getImageData(0, 0, editCanvas.width, editCanvas.height) });
  } catch (e) {
    /* getImageData 실패 시 무시 */
  }
}

// 이웃 패치의 매끄러움(분산)과 색 통계를 함께 본다.
function patchStats(sx, sy, r) {
  const d = editCtx.getImageData(sx - r, sy - r, r * 2, r * 2).data;
  let sum = 0, sum2 = 0, sr = 0, sg = 0, sb = 0, n = 0;
  for (let i = 0; i < d.length; i += 16) {
    const R = d[i], G = d[i + 1], B = d[i + 2];
    const l = 0.299 * R + 0.587 * G + 0.114 * B;
    sum += l;
    sum2 += l * l;
    sr += R;
    sg += G;
    sb += B;
    n++;
  }
  const mean = sum / n;
  return { variance: sum2 / n - mean * mean, r: sr / n, g: sg / n, b: sb / n };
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

  // 잡티 자리의 색 기준(잡티가 패치보다 작아 주변 피부색이 지배적).
  // 매끄러움만 보면 하늘·옷 같은 "더 매끄러운 다른 재질"을 집어오므로,
  // 색이 비슷한 후보 위주로 고르도록 색 거리에 큰 가중치를 준다.
  const target = patchStats(
    Math.min(Math.max(cx, r), W - r - 1),
    Math.min(Math.max(cy, r), H - r - 1),
    r
  );
  // 12방향 × 3거리로 더 촘촘히 후보 탐색, 색 일치에 큰 가중치(하늘·머리카락 등 오복사 방지).
  const dirs = [];
  for (let a = 0; a < 12; a++) {
    dirs.push([Math.cos((a * Math.PI) / 6), Math.sin((a * Math.PI) / 6)]);
  }
  let best = null;
  let bestScore = Infinity;
  for (const mult of [2.0, 2.6, 3.3]) {
    for (const [dx, dy] of dirs) {
      const sx = cx + Math.round(dx * r * mult);
      const sy = cy + Math.round(dy * r * mult);
      if (sx - r < 0 || sy - r < 0 || sx + r >= W || sy + r >= H) continue;
      const st = patchStats(sx, sy, r);
      const colorDist =
        Math.abs(st.r - target.r) + Math.abs(st.g - target.g) + Math.abs(st.b - target.b);
      // 색이 너무 다른 후보(다른 재질)는 강하게 배제
      const score = st.variance * 0.6 + colorDist * 14;
      if (score < bestScore) {
        bestScore = score;
        best = [sx, sy];
      }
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
  engine.render();
}

// 필터: 텍스트 칩 + 강도 슬라이더(다른 탭과 통일). 강도는 프리셋 값에 비율을 곱해 적용.
let filterIntensity = 1;

function highlightFilterChip() {
  document
    .querySelectorAll('#filterChips .param-chip')
    .forEach((el) => el.classList.toggle('active', el.dataset.id === activeFilterId));
}

function applyActiveFilter() {
  const preset = getFilterPreset(activeFilterId);
  const scaled = { ...DEFAULT_ADJUST };
  for (const k in preset.params) scaled[k] = preset.params[k] * filterIntensity;
  engine.setParams(scaled);
  renderPreview();
  syncAdjustSlidersUI();
}

function selectFilter(id) {
  activeFilterId = id;
  filterIntensity = 1; // 필터 고르면 100%에서 시작, 슬라이더로 다이얼 다운
  const strengthInput = document.getElementById('slider-filterStrength');
  if (strengthInput) strengthInput.value = 1;
  const strengthVal = document.getElementById('val-filterStrength');
  if (strengthVal) strengthVal.textContent = 100;
  const row = document.getElementById('filterStrengthRow');
  if (row) row.style.display = id === 'original' ? 'none' : 'block';
  highlightFilterChip();
  highlightLookChip('');
  applyActiveFilter();
}

function buildFilterChips() {
  const chips = document.getElementById('filterChips');
  chips.innerHTML = FILTER_PRESETS.map(
    (f) => `<button class="param-chip" data-id="${f.id}">${f.name}</button>`
  ).join('');
  chips.querySelectorAll('.param-chip').forEach((c) => {
    c.addEventListener('click', () => selectFilter(c.dataset.id));
  });
  const strength = document.getElementById('slider-filterStrength');
  strength.addEventListener('input', () => {
    filterIntensity = parseFloat(strength.value);
    document.getElementById('val-filterStrength').textContent = Math.round(filterIntensity * 100);
    applyActiveFilter();
  });

  // 원탭 룩
  const lookChips = document.getElementById('lookChips');
  lookChips.innerHTML = LOOK_PRESETS.map(
    (l) => `<button class="param-chip" data-look="${l.id}">${l.name}</button>`
  ).join('');
  lookChips.querySelectorAll('.param-chip').forEach((c) => {
    c.addEventListener('click', () => applyLook(c.dataset.look));
  });
}

function highlightLookChip(id) {
  document
    .querySelectorAll('#lookChips .param-chip')
    .forEach((el) => el.classList.toggle('active', el.dataset.look === id));
}

// 룩 적용: 조정(색) + 피부/부위 번들. 지오메트리(워프)는 유지.
function applyLook(id) {
  const look = LOOK_PRESETS.find((l) => l.id === id);
  if (!look || !sourceImage) return;
  activeFilterId = 'original';
  filterIntensity = 1;
  highlightFilterChip();
  const fRow = document.getElementById('filterStrengthRow');
  if (fRow) fRow.style.display = 'none';
  highlightLookChip(id);

  const sk = look.skin || {};
  const hasMask = engine.hasFaceMask;
  // 피부보정은 작은 얼굴에서 과하지 않게
  let smooth = hasMask ? (sk.skinSmooth || 0) : 0;
  if (hasMask && detectedFaceSize <= 0.3) smooth = Math.min(smooth, 0.35);
  faceParams.skinSmooth = smooth;
  faceParams.skinBrighten = hasMask ? (sk.skinBrighten || 0) : 0;
  faceParams.teeth = hasMask ? (sk.teeth || 0) : 0;
  faceParams.darkCircle = hasMask ? (sk.darkCircle || 0) : 0;
  faceParams.eyeBright = hasMask ? (sk.eyeBright || 0) : 0;
  faceParams.lipTint = hasMask ? (sk.lipTint || 0) : 0;

  engine.setParams({
    ...DEFAULT_ADJUST,
    ...look.adjust,
    skinSmooth: faceParams.skinSmooth,
    skinBrighten: faceParams.skinBrighten,
    teeth: faceParams.teeth,
    darkCircle: faceParams.darkCircle,
    eyeBright: faceParams.eyeBright,
    lipTint: faceParams.lipTint,
  });
  syncAdjustSlidersUI();
  syncFaceSlidersUI();
  renderPreview();
  showToast(`${look.name} 룩 적용`);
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
  adjustGroup = buildControlGroup(
    document.getElementById('panelAdjust'),
    ADJUST_SLIDERS,
    (k) => engine.params[k] ?? 0,
    (k, v) => {
      engine.setParams({ [k]: v });
      renderPreview();
    },
    []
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
  hideBrushRing();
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
  healOn = false;
  history.length = 0;
  updateUndoUI();
  compareOn = false;
  compareBtn.classList.remove('holding');
  compareDivider.style.display = 'none';
  engine.setParams({ splitX: -1 });
  sourceImage = editCanvas;
  engine.loadImage(editCanvas);
  showEditorUI();
  fitCanvasToImage(srcW(editCanvas), srcH(editCanvas));
  activeFilterId = 'original';
  faceLandmarksData = null;
  faceParams = { ...FACE_PARAM_ZERO };
  bodyField = createDisplacementField();
  engine.setFaceMask(null);
  engine.setPartsMask(null);
  engine.setDisplacement(null);
  engine.setPersonMask(null);
  personMaskCanvas = null;
  bgLockOn = false;
  const bgToggle = document.getElementById('bgLockToggle');
  bgToggle.classList.remove('active');
  bgToggle.textContent = '배경 고정 켜기';
  legLine = 0.55;
  detectedFaceSize = 0;
  engine.setParams({ ...DEFAULT_ADJUST, ...FACE_PARAM_ZERO, slim: 0, waistSlim: 0, legSlim: 0, legStretch: 0, legLine: 0.55, skinBlurScale: 1 });
  if (faceGroup) faceGroup.reset();
  if (bodyGroup) bodyGroup.reset();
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

function startPinch() {
  const pts = [...activePointers.values()];
  const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  pinchPrev = { dist, mx: (pts[0].x + pts[1].x) / 2, my: (pts[0].y + pts[1].y) / 2 };
  gesture = 'pinch';
}

canvas.addEventListener('pointerdown', (e) => {
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (activePointers.size === 2) {
    healStroking = false;
    hideBrushRing();
    startPinch();
  } else if (activePointers.size === 1) {
    if (healActive()) {
      // 잡티는 탭으로만 적용(드래그로 문질러지는 사고 방지) - 실제 힐링은 pointerup에서.
      gesture = 'heal';
      healStroking = true;
      healStart = { x: e.clientX, y: e.clientY };
      healMoved = false;
      updateHealRing(e.clientX, e.clientY);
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
  } else if (gesture === 'heal') {
    if (healStart && Math.hypot(e.clientX - healStart.x, e.clientY - healStart.y) > 12) {
      healMoved = true;
      if (zoom > 1.01) {
        // 확대 상태에서 드래그는 화면 이동으로 전환
        gesture = 'pan';
        healStroking = false;
        hideBrushRing();
        panPrev = { x: e.clientX, y: e.clientY };
        return;
      }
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
      // 잡티: 탭(거의 안 움직임)으로 끝났을 때만 적용
      if (gesture === 'heal' && healStroking && !healMoved) {
        pushHealUndo();
        healAt(canvasPointToUv(e));
      }
      healStroking = false;
      hideBrushRing();
      healStart = null;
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

// 잡티 커서 미리보기 - 마우스를 올리기만 해도 브러시 원이 따라다닌다.
canvas.addEventListener('pointermove', (e) => {
  if (healStroking) return; // 드래그 중엔 위 window 핸들러가 처리
  if (healActive()) updateHealRing(e.clientX, e.clientY);
  else hideBrushRing();
});
canvas.addEventListener('pointerleave', () => {
  if (!healStroking) hideBrushRing();
});

// 데스크톱: 마우스 휠로 줌(커서 기준). 폰은 두 손가락 핀치.
canvas.addEventListener(
  'wheel',
  (e) => {
    if (!sourceImage) return;
    e.preventDefault();
    const wrapRect = wrapEl.getBoundingClientRect();
    const fsx = e.clientX - wrapRect.left;
    const fsy = e.clientY - wrapRect.top;
    const zoom2 = clamp(zoom * (e.deltaY < 0 ? 1.12 : 1 / 1.12), MIN_ZOOM, MAX_ZOOM);
    const lx = (fsx - panX) / zoom;
    const ly = (fsy - panY) / zoom;
    panX = fsx - zoom2 * lx;
    panY = fsy - zoom2 * ly;
    zoom = zoom2;
    clampPan();
    applyTransform();
  },
  { passive: false }
);

// before/after 분할 비교 - 버튼 탭으로 켜고, 가운데 손잡이를 좌우로 끌어 비교
const compareBtn = document.getElementById('compareBtn');
const compareDivider = document.getElementById('compareDivider');
let compareFrac = 0.5;
let compareDragging = false;

function positionCompareDivider() {
  const rect = canvas.getBoundingClientRect();
  const wrapRect = wrapEl.getBoundingClientRect();
  const x = rect.left - wrapRect.left + compareFrac * rect.width;
  compareDivider.style.left = `${x}px`;
}

function setCompare(on) {
  compareOn = on;
  compareBtn.classList.toggle('holding', on);
  compareDivider.style.display = on ? 'block' : 'none';
  engine.setParams({ splitX: on ? compareFrac : -1 });
  if (on) positionCompareDivider();
  renderPreview();
}

compareBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  setCompare(!compareOn);
});

compareDivider.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  e.stopPropagation();
  compareDragging = true;
});
window.addEventListener('pointermove', (e) => {
  if (!compareDragging) return;
  const rect = canvas.getBoundingClientRect();
  compareFrac = clamp((e.clientX - rect.left) / rect.width, 0, 1);
  engine.setParams({ splitX: compareFrac });
  positionCompareDivider();
  renderPreview();
});
window.addEventListener('pointerup', () => {
  compareDragging = false;
});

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

  // === 부드러운 톤 보정만 반환(과교정·색튐 금지). 감성 베이스는 인물일 때만 autoEnhance에서 추가. ===
  return {
    brightness: clamp((0.54 - meanL) * 0.4, -0.1, 0.12),
    contrast: clamp((0.9 - spread) * 0.35, -0.04, 0.14),
    temperature: clamp(((avg - avgR) - (avg - avgB)) / 0.24 * 0.22, -0.07, 0.07),
    tint: clamp((avg - avgG) / 0.1 * 0.18, -0.05, 0.05),
    saturation: clamp(0.12 - avgChroma * 0.18, 0, 0.08),
  };
}

function autoEnhance() {
  if (!sourceImage) return;
  const tone = computeAutoAdjust(sourceImage);
  const hasFace = engine.hasFaceMask;

  const p = { ...DEFAULT_ADJUST, ...tone, sharpen: 0.12 };
  if (hasFace) {
    // 인물: 감성 글로우(따뜻·페이드·비네트) + 피부 매끈·톤업
    p.temperature = clamp(tone.temperature + 0.05, -0.1, 0.16);
    p.saturation = clamp(tone.saturation + 0.03, 0, 0.14);
    p.fade = 0.12;
    p.vignette = 0.08;
    p.grain = 0.04;
    faceParams.skinSmooth = detectedFaceSize > 0.35 ? 0.55 : 0.22;
    faceParams.skinBrighten = 0.22;
    engine.setParams({ skinSmooth: faceParams.skinSmooth, skinBrighten: faceParams.skinBrighten });
  } else {
    // 풍경/전신: 은은한 보정만(하늘·톤 유지, 뿌옇게 안 함)
    p.saturation = clamp(tone.saturation + 0.05, 0, 0.14);
    p.vignette = 0.04;
  }

  activeFilterId = 'original';
  filterIntensity = 1;
  const fRow = document.getElementById('filterStrengthRow');
  if (fRow) fRow.style.display = 'none';
  highlightFilterChip();
  highlightLookChip('');
  engine.setParams(p);

  syncAdjustSlidersUI();
  syncFaceSlidersUI();
  renderPreview();
  showToast(hasFace ? '자동보정 - 피부·톤·감성 적용' : '자동보정 - 톤·생기 보정 (얼굴 미인식)');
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
  toggle.textContent = bgLockOn ? '배경 고정 끄기' : '배경 고정 켜기';
  if (!bgLockOn) {
    engine.setPersonMask(null);
    status.textContent = '인물만 보정하고 배경(물·산)은 안 휘게 둬요';
    renderPreview();
    return;
  }
  if (personMaskCanvas) {
    engine.setPersonMask(personMaskCanvas);
    status.textContent = '배경 고정 켜짐';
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
      status.textContent = '배경 고정 켜짐';
    } else {
      status.textContent = '인물을 찾지 못했어요';
      bgLockOn = false;
      toggle.classList.remove('active');
      toggle.textContent = '배경 고정 켜기';
    }
    renderPreview();
  } catch (err) {
    status.textContent = '배경 고정을 쓸 수 없어요';
    bgLockOn = false;
    toggle.classList.remove('active');
    toggle.textContent = '배경 고정 켜기';
    console.error(err);
  }
});

// 잡티 제거 - 브러시 크기 슬라이더 (켜기/끄기는 얼굴 탭의 "잡티" 칩)
const healSizeSlider = document.getElementById('slider-healSize');
healSizeSlider.addEventListener('input', () => {
  healSizeVal = parseFloat(healSizeSlider.value);
  document.getElementById('val-healSize').textContent = healSizeVal;
});

// 되돌리기(통합) - 브러시·잡티 작업을 시간순으로 취소
document.getElementById('undoBtn').addEventListener('click', globalUndo);

// 초기화 - 편집만 리셋(사진·뷰 유지)
document.getElementById('resetBtn').addEventListener('click', () => {
  if (!sourceImage) return;
  // 잡티 제거까지 원상복구
  if (originalEditData && editCtx) {
    editCtx.putImageData(originalEditData, 0, 0);
    engine.loadImage(editCanvas);
  }
  history.length = 0;
  updateUndoUI();
  // 얼굴 파라미터: 얼굴 있으면 기본 피부보정만(얼굴 크기 반영), 나머지 0
  faceParams = { ...FACE_PARAM_ZERO };
  faceParams.skinSmooth = engine.hasFaceMask ? (detectedFaceSize > 0.35 ? 0.4 : 0.2) : 0;
  bodyField = createDisplacementField();
  legLine = 0.55;
  // 배경 고정 끄기
  bgLockOn = false;
  engine.setPersonMask(null);
  const bgToggle = document.getElementById('bgLockToggle');
  bgToggle.classList.remove('active');
  bgToggle.textContent = '배경 고정 켜기';
  document.getElementById('bgLockStatus').textContent = '인물만 보정하고 배경(물·산)은 안 휘게 둬요';
  const skinBlurScale = engine.hasFaceMask ? clamp(detectedFaceSize / 0.7, 0.12, 1) : 1;
  engine.setParams({
    ...DEFAULT_ADJUST,
    ...FACE_PARAM_ZERO,
    slim: 0,
    waistSlim: 0,
    legSlim: 0,
    legStretch: 0,
    legLine: 0.55,
    skinSmooth: faceParams.skinSmooth,
    skinBlurScale,
  });
  // 도구 선택 해제(잡티/배경고정 → 첫 슬라이더로)
  if (faceGroup) faceGroup.reset();
  if (bodyGroup) bodyGroup.reset();
  syncAdjustSlidersUI();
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

// ===== 자르기 / 회전 / 수평 보정 =====
let cropMode = false;
let crop90 = 0; // 90° 회전 횟수
let cropStraighten = 0; // 수평보정 각도(도)
let cropAspect = null; // null=자유, 아니면 width/height
let cropRect = { x: 0, y: 0, w: 0, h: 0 }; // 프리뷰 캔버스 px
let cropDispW = 0;
let cropDispH = 0;
let flatCanvas = null;
let cropDrag = null;

// 90*k 정회전 + 수평보정 θ(커버 스케일로 검은 모서리 방지). 결과 캔버스는 90회전 기준 크기.
function rotateAndCover(src, k, thetaDeg) {
  let base = src;
  const kk = ((k % 4) + 4) % 4;
  if (kk !== 0) {
    const swap = kk % 2 === 1;
    const bw = swap ? src.height : src.width;
    const bh = swap ? src.width : src.height;
    const c = document.createElement('canvas');
    c.width = bw;
    c.height = bh;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.translate(bw / 2, bh / 2);
    ctx.rotate((kk * Math.PI) / 2);
    ctx.drawImage(src, -src.width / 2, -src.height / 2);
    base = c;
  }
  if (Math.abs(thetaDeg) < 0.01) return base;
  const rad = (thetaDeg * Math.PI) / 180;
  const W = base.width;
  const H = base.height;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  const s = cos + Math.max(H / W, W / H) * sin; // 커버 스케일
  const out = document.createElement('canvas');
  out.width = W;
  out.height = H;
  const ctx = out.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(W / 2, H / 2);
  ctx.rotate(rad);
  ctx.scale(s, s);
  ctx.drawImage(base, -W / 2, -H / 2);
  return out;
}

function resetCropRect() {
  if (cropAspect == null) {
    cropRect = { x: 0, y: 0, w: cropDispW, h: cropDispH };
  } else {
    let w = cropDispW;
    let h = w / cropAspect;
    if (h > cropDispH) {
      h = cropDispH;
      w = h * cropAspect;
    }
    cropRect = { x: (cropDispW - w) / 2, y: (cropDispH - h) / 2, w, h };
  }
}

function clampCropRect() {
  let { x, y, w, h } = cropRect;
  w = Math.min(w, cropDispW);
  h = Math.min(h, cropDispH);
  x = clamp(x, 0, cropDispW - w);
  y = clamp(y, 0, cropDispH - h);
  cropRect = { x, y, w, h };
}

function layoutCropRect() {
  const r = document.getElementById('cropRect');
  r.style.left = `${cropRect.x}px`;
  r.style.top = `${cropRect.y}px`;
  r.style.width = `${cropRect.w}px`;
  r.style.height = `${cropRect.h}px`;
}

function renderCropPreview(resetRect) {
  const rotated = rotateAndCover(flatCanvas, crop90, cropStraighten);
  const stage = document.getElementById('cropStage');
  const pad = 44;
  const availW = Math.max(50, stage.clientWidth - pad);
  const availH = Math.max(50, stage.clientHeight - pad);
  const scale = Math.min(availW / rotated.width, availH / rotated.height, 1);
  const dw = Math.max(1, Math.round(rotated.width * scale));
  const dh = Math.max(1, Math.round(rotated.height * scale));
  const cc = document.getElementById('cropCanvas');
  cc.width = dw;
  cc.height = dh;
  cc.getContext('2d').drawImage(rotated, 0, 0, dw, dh);
  cropDispW = dw;
  cropDispH = dh;
  if (resetRect) resetCropRect();
  else clampCropRect();
  layoutCropRect();
}

function enterCrop() {
  if (!sourceImage || cropMode) return;
  cropMode = true;
  crop90 = 0;
  cropStraighten = 0;
  cropAspect = null;
  // 비교 분할 꺼서 스냅샷에 안 섞이게
  if (compareOn) {
    compareOn = false;
    compareBtn.classList.remove('holding');
    compareDivider.style.display = 'none';
    engine.setParams({ splitX: -1 });
  }
  engine.render();
  flatCanvas = document.createElement('canvas');
  flatCanvas.width = engine.canvas.width;
  flatCanvas.height = engine.canvas.height;
  flatCanvas.getContext('2d').drawImage(engine.canvas, 0, 0);
  document.getElementById('cropOverlay').style.display = 'flex';
  document.querySelectorAll('#cropAspects .chip').forEach((c, i) => c.classList.toggle('active', i === 0));
  document.getElementById('slider-straighten').value = 0;
  document.getElementById('val-straighten').textContent = '0°';
  requestAnimationFrame(() => renderCropPreview(true));
}

function exitCrop() {
  cropMode = false;
  document.getElementById('cropOverlay').style.display = 'none';
  flatCanvas = null;
}

function commitNewSource(newCanvas) {
  editCanvas = newCanvas;
  editCtx = editCanvas.getContext('2d', { willReadFrequently: true });
  originalEditData = editCtx.getImageData(0, 0, editCanvas.width, editCanvas.height);
  history.length = 0;
  updateUndoUI();
  sourceImage = editCanvas;
  engine.loadImage(editCanvas);
  fitCanvasToImage(srcW(editCanvas), srcH(editCanvas));
  // 지오메트리는 리셋(랜드마크·좌표 바뀜), 색보정(필터·조정)은 유지
  faceLandmarksData = null;
  faceParams.faceShrink = 0;
  faceParams.jawSlim = 0;
  faceParams.eyeEnlarge = 0;
  faceParams.teeth = 0;
  faceParams.darkCircle = 0;
  faceParams.eyeBright = 0;
  faceParams.lipTint = 0;
  bodyField = createDisplacementField();
  detectedFaceSize = 0;
  engine.setFaceMask(null);
  engine.setPartsMask(null);
  engine.setParams({ teeth: 0, darkCircle: 0, eyeBright: 0, lipTint: 0 });
  engine.setDisplacement(null);
  engine.setPersonMask(null);
  personMaskCanvas = null;
  bgLockOn = false;
  const bgToggle = document.getElementById('bgLockToggle');
  bgToggle.classList.remove('active');
  bgToggle.textContent = '배경 고정 켜기';
  engine.setParams({ slim: 0, waistSlim: 0, legSlim: 0, legStretch: 0 });
  syncFaceSlidersUI();
  syncBodySlidersUI();
  recomputeDisplacement();
  renderPreview();
  detectFacesAndSetup(sourceImage);
}

function applyCrop() {
  const rotated = rotateAndCover(editCanvas, crop90, cropStraighten);
  const fx = cropRect.x / cropDispW;
  const fy = cropRect.y / cropDispH;
  const fw = cropRect.w / cropDispW;
  const fh = cropRect.h / cropDispH;
  const sx = Math.round(fx * rotated.width);
  const sy = Math.round(fy * rotated.height);
  const sw = Math.max(1, Math.round(fw * rotated.width));
  const sh = Math.max(1, Math.round(fh * rotated.height));
  const out = document.createElement('canvas');
  out.width = sw;
  out.height = sh;
  out.getContext('2d', { willReadFrequently: true }).drawImage(rotated, sx, sy, sw, sh, 0, 0, sw, sh);
  exitCrop();
  commitNewSource(out);
  showToast('잘랐어요');
}

document.getElementById('cropBtn').addEventListener('click', enterCrop);
document.getElementById('cropCancel').addEventListener('click', exitCrop);
document.getElementById('cropApply').addEventListener('click', applyCrop);
document.getElementById('cropRotate90').addEventListener('click', () => {
  crop90 = (crop90 + 1) % 4;
  renderCropPreview(true);
});
document.getElementById('slider-straighten').addEventListener('input', (e) => {
  cropStraighten = parseFloat(e.target.value);
  document.getElementById('val-straighten').textContent = `${cropStraighten}°`;
  renderCropPreview(false);
});
document.getElementById('cropAspects').addEventListener('click', (e) => {
  const btn = e.target.closest('.chip');
  if (!btn) return;
  document.querySelectorAll('#cropAspects .chip').forEach((c) => c.classList.toggle('active', c === btn));
  cropAspect = btn.dataset.ar === 'free' ? null : parseFloat(btn.dataset.ar);
  renderCropPreview(true);
});

document.getElementById('cropRect').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  e.stopPropagation();
  const h = e.target.dataset.h;
  cropDrag = { mode: h || 'move', sx: e.clientX, sy: e.clientY, r: { ...cropRect } };
});
window.addEventListener('pointermove', (e) => {
  if (!cropDrag) return;
  const dx = e.clientX - cropDrag.sx;
  const dy = e.clientY - cropDrag.sy;
  const r0 = cropDrag.r;
  const mode = cropDrag.mode;
  if (mode === 'move') {
    cropRect = { x: r0.x + dx, y: r0.y + dy, w: r0.w, h: r0.h };
  } else {
    const anchorX = mode.includes('l') ? r0.x + r0.w : r0.x;
    const anchorY = mode.includes('t') ? r0.y + r0.h : r0.y;
    const curX = (mode.includes('l') ? r0.x : r0.x + r0.w) + dx;
    const curY = (mode.includes('t') ? r0.y : r0.y + r0.h) + dy;
    let nw = Math.max(44, Math.abs(curX - anchorX));
    let nh = Math.max(44, Math.abs(curY - anchorY));
    if (cropAspect) nh = nw / cropAspect;
    const nx = mode.includes('l') ? anchorX - nw : anchorX;
    const ny = mode.includes('t') ? anchorY - nh : anchorY;
    cropRect = { x: nx, y: ny, w: nw, h: nh };
  }
  clampCropRect();
  layoutCropRect();
});
window.addEventListener('pointerup', () => {
  cropDrag = null;
});

buildFilterChips();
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

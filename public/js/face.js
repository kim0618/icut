import { FaceLandmarker, FaceDetector, ImageSegmenter, FilesetResolver } from 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';

const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const DETECTOR_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite';
const SEG_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';
const WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';

const FACE_OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
const LEFT_EYE = [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246];
const RIGHT_EYE = [263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466];
const LIPS = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308];
const JAW = [172, 136, 150, 149, 176, 148, 152, 377, 400, 378, 379, 365, 397, 288, 323, 454, 234, 93];

let landmarker = null;
let landmarkerPromise = null;

async function ensureLandmarker() {
  if (landmarker) return landmarker;
  if (landmarkerPromise) return landmarkerPromise;
  landmarkerPromise = (async () => {
    const fileset = await FilesetResolver.forVisionTasks(WASM_URL);
    const opts = {
      runningMode: 'IMAGE',
      numFaces: 8,
      minFaceDetectionConfidence: 0.2,
      minFacePresenceConfidence: 0.2,
    };
    try {
      landmarker = await FaceLandmarker.createFromOptions(fileset, {
        ...opts,
        baseOptions: { modelAssetPath: MODEL_URL, delegate: 'GPU' },
      });
    } catch {
      landmarker = await FaceLandmarker.createFromOptions(fileset, {
        ...opts,
        baseOptions: { modelAssetPath: MODEL_URL, delegate: 'CPU' },
      });
    }
    return landmarker;
  })();
  return landmarkerPromise;
}

let detector = null;
let detectorPromise = null;
async function ensureDetector() {
  if (detector) return detector;
  if (detectorPromise) return detectorPromise;
  detectorPromise = (async () => {
    const fileset = await FilesetResolver.forVisionTasks(WASM_URL);
    detector = await FaceDetector.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: DETECTOR_MODEL_URL },
      runningMode: 'IMAGE',
      minDetectionConfidence: 0.3,
    });
    return detector;
  })();
  return detectorPromise;
}

async function detectFaces(imgEl) {
  const fl = await ensureLandmarker();
  const w = imgEl.naturalWidth || imgEl.width;
  const h = imgEl.naturalHeight || imgEl.height;
  const scratch = document.createElement('canvas');
  const ctx = scratch.getContext('2d');

  let faces = fl.detect(imgEl).faceLandmarks || [];
  if (faces.length) return faces;

  // 2단계: FaceDetector로 작은 얼굴 박스를 먼저 찾고, 그 부분만 크롭·확대해 랜드마커 실행.
  try {
    await new Promise((r) => setTimeout(r, 0));
    const fd = await ensureDetector();
    const dets = (fd.detect(imgEl).detections || []).slice(0, 4);
    for (const d of dets) {
      const bb = d.boundingBox;
      const pad = Math.max(bb.width, bb.height) * 0.9;
      const bx0 = Math.max(0, bb.originX - pad);
      const by0 = Math.max(0, bb.originY - pad);
      const bx1 = Math.min(w, bb.originX + bb.width + pad);
      const by1 = Math.min(h, bb.originY + bb.height + pad);
      const bw = Math.max(1, bx1 - bx0);
      const bh = Math.max(1, by1 - by0);
      const scale = Math.min(4, 480 / Math.max(bw, bh)); // 작은 박스는 확대
      scratch.width = Math.max(1, Math.round(bw * scale));
      scratch.height = Math.max(1, Math.round(bh * scale));
      ctx.drawImage(imgEl, bx0, by0, bw, bh, 0, 0, scratch.width, scratch.height);
      const found = fl.detect(scratch).faceLandmarks || [];
      if (found.length) {
        return found.map((lm) =>
          lm.map((p) => ({ x: (bx0 + p.x * bw) / w, y: (by0 + p.y * bh) / h, z: p.z }))
        );
      }
    }
  } catch (e) {
    /* 탐지기 실패 시 3단계 고정 크롭으로 폴백 */
  }

  // 3단계 폴백: 얼굴이 있을 법한 영역을 고정 격자로 잘라 확대 재탐지.
  // [x0, y0, x1, y1] (이미지 비율). 넓은 밴드 → 중앙부 촘촘한 격자 순으로 시도.
  const windows = [
    [0, 0, 1, 0.5],
    [0.1, 0.12, 0.9, 0.62],
    [0, 0, 1, 0.32],
  ];
  // 서 있는 인물의 얼굴이 있을 법한 중앙부를 잘게(28%) 겹쳐 훑는다 - 작은 얼굴을 크게 확대.
  const size = 0.28;
  for (let cy = 0.2; cy <= 0.6 + 1e-6; cy += 0.13) {
    for (let cx = 0.3; cx <= 0.7 + 1e-6; cx += 0.2) {
      windows.push([
        Math.max(0, cx - size / 2),
        Math.max(0, cy - size / 2),
        Math.min(1, cx + size / 2),
        Math.min(1, cy + size / 2),
      ]);
    }
  }
  const TARGET = 900; // 크롭을 이 크기로 확대해 작은 얼굴을 키운다
  for (const [x0, y0, x1, y1] of windows) {
    // detect()는 동기 블로킹이라, 각 크롭 사이에 이벤트 루프를 양보해 UI가 얼지 않게 한다.
    await new Promise((r) => setTimeout(r, 0));
    const sx = Math.round(x0 * w);
    const sy = Math.round(y0 * h);
    const sw = Math.max(1, Math.round((x1 - x0) * w));
    const sh = Math.max(1, Math.round((y1 - y0) * h));
    const scale = TARGET / Math.max(sw, sh);
    scratch.width = Math.max(1, Math.round(sw * scale));
    scratch.height = Math.max(1, Math.round(sh * scale));
    ctx.drawImage(imgEl, sx, sy, sw, sh, 0, 0, scratch.width, scratch.height);
    const found = fl.detect(scratch).faceLandmarks || [];
    if (found.length) {
      return found.map((lm) =>
        lm.map((p) => ({ x: x0 + p.x * (x1 - x0), y: y0 + p.y * (y1 - y0), z: p.z }))
      );
    }
  }
  return [];
}

let segmenter = null;
let segmenterPromise = null;

async function ensureSegmenter() {
  if (segmenter) return segmenter;
  if (segmenterPromise) return segmenterPromise;
  segmenterPromise = (async () => {
    const fileset = await FilesetResolver.forVisionTasks(WASM_URL);
    segmenter = await ImageSegmenter.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: SEG_MODEL_URL },
      runningMode: 'IMAGE',
      outputConfidenceMasks: true,
      outputCategoryMask: false,
    });
    return segmenter;
  })();
  return segmenterPromise;
}

// 인물 마스크(흰색=인물) 캔버스 생성. 슬림을 인물 영역에만 적용해 배경 고정.
async function segmentPerson(imgEl) {
  const seg = await ensureSegmenter();
  const result = seg.segment(imgEl);
  const mask = result.confidenceMasks && result.confidenceMasks[0];
  if (!mask) return null;
  const w = mask.width;
  const h = mask.height;
  const arr = mask.getAsFloat32Array();

  // 극성 자동 판정: 인물은 보통 중앙에 있으므로 "중앙 평균 < 테두리 평균"이면 마스크가 반대라 뒤집는다.
  let centerSum = 0, centerN = 0, borderSum = 0, borderN = 0;
  for (let y = 0; y < h; y += 4) {
    for (let x = 0; x < w; x += 4) {
      const v = arr[y * w + x];
      const inCenter = x > w * 0.3 && x < w * 0.7 && y > h * 0.3 && y < h * 0.7;
      if (inCenter) { centerSum += v; centerN++; }
      else if (x < w * 0.12 || x > w * 0.88 || y < h * 0.12 || y > h * 0.88) { borderSum += v; borderN++; }
    }
  }
  const invert = centerN && borderN && centerSum / centerN < borderSum / borderN;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const imgData = ctx.createImageData(w, h);
  for (let i = 0; i < w * h; i++) {
    let a = Math.min(1, Math.max(0, arr[i]));
    if (invert) a = 1 - a;
    const v = Math.round(a * 255);
    imgData.data[i * 4] = v;
    imgData.data[i * 4 + 1] = v;
    imgData.data[i * 4 + 2] = v;
    imgData.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(imgData, 0, 0);
  if (mask.close) mask.close();

  // 경계 부드럽게(페더링)
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const octx = out.getContext('2d');
  octx.filter = 'blur(3px)';
  octx.drawImage(canvas, 0, 0);
  return out;
}

function convexHull(points) {
  if (points.length < 3) return points;
  const pts = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper);
}

function fillHull(ctx, hull) {
  ctx.beginPath();
  hull.forEach((p, i) => (i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1])));
  ctx.closePath();
  ctx.fill();
}

function buildFaceMaskCanvas(facesLandmarks, width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, width, height);

  facesLandmarks.forEach((lm) => {
    const ovalPts = FACE_OVAL.map((i) => [lm[i].x * width, lm[i].y * height]);
    const hull = convexHull(ovalPts);
    ctx.save();
    ctx.filter = 'blur(8px)';
    ctx.fillStyle = '#fff';
    fillHull(ctx, hull);
    ctx.restore();

    ctx.save();
    ctx.filter = 'blur(5px)';
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = '#fff';
    [LEFT_EYE, RIGHT_EYE, LIPS].forEach((idxs) => {
      const pts = idxs.map((i) => [lm[i].x * width, lm[i].y * height]);
      fillHull(ctx, convexHull(pts));
    });
    ctx.restore();
  });

  return canvas;
}

const INNER_LIP = [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 415, 310, 311, 312, 13, 82, 81, 80, 191];

function centroid(pts) {
  const sum = pts.reduce((acc, p) => [acc[0] + p[0], acc[1] + p[1]], [0, 0]);
  return [sum[0] / pts.length, sum[1] / pts.length];
}

function grayMask(width, height, blur, drawFn) {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, width, height);
  ctx.filter = `blur(${blur}px)`;
  ctx.fillStyle = '#fff';
  drawFn(ctx);
  return ctx.getImageData(0, 0, width, height).data;
}

// 부위 마스크(R=치아 G=입술 B=눈 A=다크서클)를 ImageData로 반환.
function buildPartsMask(facesLandmarks, width, height) {
  const blur = Math.max(2, Math.round(Math.min(width, height) * 0.004));
  const P = (lm, idxs) => idxs.map((i) => [lm[i].x * width, lm[i].y * height]);

  const teeth = grayMask(width, height, blur, (ctx) => {
    facesLandmarks.forEach((lm) => fillHull(ctx, convexHull(P(lm, INNER_LIP))));
  });
  const lips = grayMask(width, height, blur, (ctx) => {
    facesLandmarks.forEach((lm) => fillHull(ctx, convexHull(P(lm, LIPS))));
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = '#fff';
    facesLandmarks.forEach((lm) => fillHull(ctx, convexHull(P(lm, INNER_LIP))));
    ctx.restore();
  });
  const eyes = grayMask(width, height, blur, (ctx) => {
    facesLandmarks.forEach((lm) => {
      fillHull(ctx, convexHull(P(lm, LEFT_EYE)));
      fillHull(ctx, convexHull(P(lm, RIGHT_EYE)));
    });
  });
  const undereye = grayMask(width, height, blur * 1.5, (ctx) => {
    facesLandmarks.forEach((lm) => {
      [LEFT_EYE, RIGHT_EYE].forEach((idxs) => {
        const pts = P(lm, idxs);
        const cx = centroid(pts);
        let minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9;
        for (const p of pts) {
          minx = Math.min(minx, p[0]); maxx = Math.max(maxx, p[0]);
          miny = Math.min(miny, p[1]); maxy = Math.max(maxy, p[1]);
        }
        const ew = maxx - minx, eh = maxy - miny;
        ctx.beginPath();
        ctx.ellipse(cx[0], maxy + eh * 0.55, ew * 0.5, eh * 0.7, 0, 0, Math.PI * 2);
        ctx.fill();
      });
    });
  });

  const out = new ImageData(width, height);
  for (let i = 0; i < width * height; i++) {
    out.data[i * 4] = teeth[i * 4];
    out.data[i * 4 + 1] = lips[i * 4];
    out.data[i * 4 + 2] = eyes[i * 4];
    out.data[i * 4 + 3] = undereye[i * 4];
  }
  return out;
}

// 셰이더는 역매핑(uv += disp)이라 "피처는 disp 반대로 이동"한다.
// → 작게/슬림(피처 안으로) 하려면 바깥 방향으로 적립, 크게(피처 밖으로) 하려면 안쪽으로 적립.
// 값은 -1~1 양방향: 양수=작게/슬림/크게(라벨 방향), 음수=반대.
function applyFaceWarp(field, facesLandmarks, jawSlim, eyeEnlarge, faceShrink) {
  facesLandmarks.forEach((lm) => {
    const ovalPts = FACE_OVAL.map((i) => [lm[i].x, lm[i].y]);
    const faceCenter = centroid(ovalPts);

    // 반경은 얼굴 크기에 비례해야 함(고정값이면 작은 얼굴에서 반경이 얼굴보다 커져 다 뭉개짐).
    let minx = 1, maxx = 0, miny = 1, maxy = 0;
    for (const p of ovalPts) {
      if (p[0] < minx) minx = p[0];
      if (p[0] > maxx) maxx = p[0];
      if (p[1] < miny) miny = p[1];
      if (p[1] > maxy) maxy = p[1];
    }
    const faceSize = Math.max(0.04, maxx - minx, maxy - miny);

    // 반경은 넓게(부드러운 혼합), 강도는 낮게(겹침으로 녹는 것 방지).
    if (faceShrink !== 0) {
      // 얼굴 작게(양수): 윤곽을 안으로 → 바깥 방향 적립
      const rad = faceSize * 0.16;
      FACE_OVAL.forEach((i) => {
        const p = [lm[i].x, lm[i].y];
        addPush(field, p[0], p[1], p[0] - faceCenter[0], p[1] - faceCenter[1], rad, faceShrink * 0.55);
      });
    }

    if (jawSlim !== 0) {
      // 갸름하게(양수): 턱선 안으로 → 바깥 방향 적립
      const rad = faceSize * 0.14;
      JAW.forEach((i) => {
        const p = [lm[i].x, lm[i].y];
        addPush(field, p[0], p[1], p[0] - faceCenter[0], p[1] - faceCenter[1], rad, jawSlim * 0.6);
      });
    }

    if (eyeEnlarge !== 0) {
      // 눈 크게(양수): 눈 경계 밖으로 → 눈 중심 방향(안쪽) 적립
      const rad = faceSize * 0.09;
      [LEFT_EYE, RIGHT_EYE].forEach((idxs) => {
        const pts = idxs.map((i) => [lm[i].x, lm[i].y]);
        const eyeCenter = centroid(pts);
        pts.forEach((p) => {
          addPush(field, p[0], p[1], eyeCenter[0] - p[0], eyeCenter[1] - p[1], rad, eyeEnlarge * 0.9);
        });
      });
    }
  });
}

window.FaceModule = { detectFaces, buildFaceMaskCanvas, buildPartsMask, applyFaceWarp, segmentPerson };
window.dispatchEvent(new Event('facemodule-ready'));

import { FaceLandmarker, ImageSegmenter, FilesetResolver } from 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';

const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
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
    try {
      landmarker = await FaceLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: MODEL_URL, delegate: 'GPU' },
        runningMode: 'IMAGE',
        numFaces: 8,
      });
    } catch {
      landmarker = await FaceLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: MODEL_URL, delegate: 'CPU' },
        runningMode: 'IMAGE',
        numFaces: 8,
      });
    }
    return landmarker;
  })();
  return landmarkerPromise;
}

async function detectFaces(imgEl) {
  const fl = await ensureLandmarker();
  const result = fl.detect(imgEl);
  return result.faceLandmarks || [];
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
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const imgData = ctx.createImageData(w, h);
  for (let i = 0; i < w * h; i++) {
    const v = Math.round(Math.min(1, Math.max(0, arr[i])) * 255);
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

function centroid(pts) {
  const sum = pts.reduce((acc, p) => [acc[0] + p[0], acc[1] + p[1]], [0, 0]);
  return [sum[0] / pts.length, sum[1] / pts.length];
}

function applyFaceWarp(field, facesLandmarks, jawSlim, eyeEnlarge, faceShrink) {
  facesLandmarks.forEach((lm) => {
    const ovalPts = FACE_OVAL.map((i) => [lm[i].x, lm[i].y]);
    const faceCenter = centroid(ovalPts);

    if (faceShrink > 0) {
      // 얼굴 윤곽(오벌) 전체를 중심으로 당겨 얼굴을 작게
      FACE_OVAL.forEach((i) => {
        const p = [lm[i].x, lm[i].y];
        const vx = faceCenter[0] - p[0];
        const vy = faceCenter[1] - p[1];
        addPush(field, p[0], p[1], vx, vy, 0.05, faceShrink * 1.4);
      });
    }

    if (jawSlim > 0) {
      JAW.forEach((i) => {
        const p = [lm[i].x, lm[i].y];
        const vx = faceCenter[0] - p[0];
        const vy = faceCenter[1] - p[1];
        addPush(field, p[0], p[1], vx, vy, 0.045, jawSlim * 1.6);
      });
    }

    if (eyeEnlarge > 0) {
      [LEFT_EYE, RIGHT_EYE].forEach((idxs) => {
        const pts = idxs.map((i) => [lm[i].x, lm[i].y]);
        const eyeCenter = centroid(pts);
        pts.forEach((p) => {
          const vx = eyeCenter[0] - p[0];
          const vy = eyeCenter[1] - p[1];
          addPush(field, p[0], p[1], vx, vy, 0.035, eyeEnlarge * 1.2);
        });
      });
    }
  });
}

window.FaceModule = { detectFaces, buildFaceMaskCanvas, applyFaceWarp, segmentPerson };
window.dispatchEvent(new Event('facemodule-ready'));

const VERTEX_SRC = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  // WebGL 프레임버퍼는 원점이 좌하단, 이미지/캔버스 텍스처는 좌상단 기준이라
  // vUv.y를 뒤집어 화면·저장이 정방향(상하 정상)이 되게 한다.
  // 소스/마스크/디스플레이스먼트 모두 같은 uv로 샘플되므로 정합은 유지된다.
  vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5);
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAGMENT_SRC = `
precision highp float;
varying vec2 vUv;

uniform sampler2D uSource;
uniform sampler2D uDisplacement;
uniform sampler2D uFaceMask;
uniform sampler2D uPersonMask;
uniform sampler2D uPartsMask; // R=치아 G=입술 B=눈 A=다크서클
uniform vec2 uBlurStep;

uniform float uHasDisplacement;
uniform float uHasFaceMask;
uniform float uHasPersonMask;
uniform float uHasPartsMask;
uniform float uTeeth;
uniform float uLipTint;
uniform float uEyeBright;
uniform float uDarkCircle;

uniform float uSlim;
uniform float uLegSlim;
uniform float uWaistSlim;
uniform float uLegStretch;
uniform float uLegLine;
uniform float uSkinSmooth;
uniform float uSkinBrighten;
uniform float uSkinBlurScale;

uniform float uBrightness;
uniform float uContrast;
uniform float uSaturation;
uniform float uTemperature;
uniform float uTint;
uniform float uFade;
uniform float uVignette;
uniform float uGrain;
uniform float uSharpen;
uniform float uGrainSeed;
uniform float uSplit; // -1=끔, 0~1=이 x 왼쪽은 원본(before)

// step은 이미지 비율 기준(uBlurStep)이라 프리뷰(저해상)와 저장본(고해상)에서
// 같은 비율만큼 블러돼 결과가 일치한다(WYSIWYG).
vec3 sampleBlur(sampler2D tex, vec2 uv, vec2 stepUv) {
  vec3 sum = vec3(0.0);
  float total = 0.0;
  for (int x = -2; x <= 2; x++) {
    for (int y = -2; y <= 2; y++) {
      vec2 offset = vec2(float(x), float(y)) * stepUv;
      float w = 1.0 / (1.0 + float(x * x + y * y));
      sum += texture2D(tex, uv + offset).rgb * w;
      total += w;
    }
  }
  return sum / total;
}

float rand(vec2 co) {
  return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453);
}

void main() {
  vec2 uv = vUv;

  float verticalWeight = smoothstep(0.0, 0.15, uv.y) * (1.0 - smoothstep(0.78, 1.0, uv.y));
  float squeeze = uSlim * 0.22 * verticalWeight;
  // 다리 슬림: 기준선 아래를 가로로 좁힘
  float legW = smoothstep(uLegLine - 0.04, uLegLine + 0.10, uv.y);
  squeeze += uLegSlim * 0.30 * legW;
  // 허리 슬림: 기준선 위쪽 밴드를 좁힘
  float wt = (uv.y - (uLegLine - 0.15)) / 0.10;
  float waistW = exp(-wt * wt);
  squeeze += uWaistSlim * 0.28 * waistW;
  squeeze = min(squeeze, 0.6);
  // 중앙부를 안쪽으로 당겨 얇게(슬림), 가장자리는 고정해 배경이 안 휘게.
  float edgeMask = smoothstep(0.0, 0.15, uv.x) * (1.0 - smoothstep(0.80, 1.0, uv.x));
  // 배경 고정: 인물 마스크가 있으면 슬림을 인물 영역에만 적용(배경은 그대로).
  float personFactor = 1.0;
  if (uHasPersonMask > 0.5) {
    personFactor = texture2D(uPersonMask, vUv).r;
  }
  uv.x = uv.x + (uv.x - 0.5) * squeeze * edgeMask * personFactor;

  if (uHasDisplacement > 0.5) {
    vec2 disp = (texture2D(uDisplacement, vUv).rg - 0.5) * 2.0 * 0.35;
    uv += disp;
  }

  if (uLegStretch != 0.0 && uv.y > uLegLine) {
    float t = (uv.y - uLegLine) / (1.0 - uLegLine);
    float stretched = t / (1.0 + uLegStretch * 0.5);
    uv.y = uLegLine + stretched * (1.0 - uLegLine);
  }

  vec4 srcColor = texture2D(uSource, uv);
  vec3 color = srcColor.rgb;

  if (uHasFaceMask > 0.5) {
    float maskVal = texture2D(uFaceMask, uv).r;
    if (maskVal > 0.01) {
      if (uSkinSmooth > 0.0) {
        vec3 blurred = sampleBlur(uSource, uv, uBlurStep * uSkinBlurScale);
        color = mix(color, blurred, uSkinSmooth * maskVal);
      }
      if (uSkinBrighten != 0.0) {
        color += uSkinBrighten * maskVal * 0.16;
      }
    }
  }

  // 부위별 소기능: 치아 미백·입술 톤·눈 밝게·다크서클
  if (uHasPartsMask > 0.5) {
    vec4 parts = texture2D(uPartsMask, uv);
    if (uTeeth > 0.0 && parts.r > 0.01) {
      float amt = uTeeth * parts.r;
      float l = dot(color, vec3(0.299, 0.587, 0.114));
      color = mix(color, mix(color, vec3(min(1.0, l + 0.16)), 0.65), amt);
    }
    if (uLipTint > 0.0 && parts.g > 0.01) {
      float amt = uLipTint * parts.g;
      float l = dot(color, vec3(0.299, 0.587, 0.114));
      vec3 tinted = mix(vec3(l), color, 1.2);
      tinted.r += 0.10;
      tinted.b += 0.02;
      color = mix(color, clamp(tinted, 0.0, 1.0), amt);
    }
    if (uEyeBright > 0.0 && parts.b > 0.01) {
      color += uEyeBright * parts.b * 0.14;
    }
    if (uDarkCircle > 0.0 && parts.a > 0.01) {
      color = mix(color, clamp(color + vec3(0.06, 0.05, 0.05), 0.0, 1.0), uDarkCircle * parts.a);
    }
  }

  if (uSharpen > 0.0) {
    // 얼굴 피부는 샤픈을 크게 낮춘다(작은 얼굴에서 노이즈·거친 결이 증폭되는 것 방지).
    float sh = uSharpen;
    if (uHasFaceMask > 0.5) {
      sh *= 1.0 - texture2D(uFaceMask, uv).r * 0.8;
    }
    if (sh > 0.001) {
      vec3 soft = sampleBlur(uSource, uv, uBlurStep * 0.45);
      color = color + (color - soft) * sh * 1.4;
    }
  }

  color = (color - 0.5) * (1.0 + uContrast) + 0.5;
  color += uBrightness;

  float luma = dot(color, vec3(0.299, 0.587, 0.114));
  color = mix(vec3(luma), color, 1.0 + uSaturation);

  color.r += uTemperature * 0.12;
  color.b -= uTemperature * 0.12;
  color.g += uTint * 0.1;
  color.r -= uTint * 0.05;
  color.b -= uTint * 0.05;

  color = color * (1.0 - uFade * 0.18) + vec3(uFade * 0.09, uFade * 0.085, uFade * 0.09);

  float dist = distance(vUv, vec2(0.5));
  float vig = smoothstep(0.35, 0.85, dist) * uVignette;
  color *= (1.0 - vig * 0.55);

  if (uGrain > 0.0) {
    // vUv 기준이라 해상도와 무관하게 같은 그레인 패턴이 나온다.
    float n = (rand(vUv * 900.0 + uGrainSeed) - 0.5) * uGrain * 0.12;
    color += n;
  }

  vec3 outColor = clamp(color, 0.0, 1.0);
  // before/after 분할: 왼쪽은 보정 전 원본(raw)
  if (uSplit >= 0.0 && vUv.x < uSplit) {
    outColor = texture2D(uSource, vUv).rgb;
  }
  gl_FragColor = vec4(outColor, srcColor.a);
}
`;

function compileShader(gl, type, src) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error('Shader compile error: ' + info);
  }
  return shader;
}

function createProgram(gl) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SRC);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SRC);
  const program = gl.createProgram();
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error('Program link error: ' + gl.getProgramInfoLog(program));
  }
  return program;
}

const DEFAULT_PARAMS = {
  slim: 0,
  legSlim: 0,
  waistSlim: 0,
  legStretch: 0,
  legLine: 0.55,
  skinSmooth: 0,
  skinBrighten: 0,
  skinBlurScale: 1,
  teeth: 0,
  lipTint: 0,
  eyeBright: 0,
  darkCircle: 0,
  brightness: 0,
  contrast: 0,
  saturation: 0,
  temperature: 0,
  tint: 0,
  fade: 0,
  vignette: 0,
  grain: 0,
  sharpen: 0,
  splitX: -1,
};

class GlowEngine {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl', { preserveDrawingBuffer: true }) ||
      canvas.getContext('experimental-webgl', { preserveDrawingBuffer: true });
    if (!gl) throw new Error('WebGL을 지원하지 않는 브라우저입니다.');
    this.gl = gl;
    // 파츠 마스크(RGBA, A=다크서클)가 premultiply로 RGB가 죽지 않게 명시적으로 끔.
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    this.program = createProgram(gl);
    this.params = { ...DEFAULT_PARAMS };
    this.grainSeed = Math.random ? Math.random() * 100 : 42;

    const posBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW
    );
    this.posBuffer = posBuffer;

    this.sourceTex = this._createTexture();
    this.displacementTex = this._createSolidTexture(128, 128);
    this.faceMaskTex = this._createSolidTexture(2, 2, [0, 0, 0, 255]);
    this.personMaskTex = this._createSolidTexture(2, 2, [255, 255, 255, 255]);
    this.partsMaskTex = this._createSolidTexture(2, 2, [0, 0, 0, 0]);

    this.hasDisplacement = false;
    this.hasFaceMask = false;
    this.hasPersonMask = false;
    this.hasPartsMask = false;
    this.imgWidth = 0;
    this.imgHeight = 0;
    this.blurStep = [0.006, 0.006];
  }

  _createTexture() {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return tex;
  }

  _createSolidTexture(w, h, rgba = [128, 128, 128, 255]) {
    const gl = this.gl;
    const tex = this._createTexture();
    const data = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      data[i * 4] = rgba[0];
      data[i * 4 + 1] = rgba[1];
      data[i * 4 + 2] = rgba[2];
      data[i * 4 + 3] = rgba[3];
    }
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    return tex;
  }

  loadImage(imgOrCanvas) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.sourceTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, imgOrCanvas);
    this.imgWidth = imgOrCanvas.naturalWidth || imgOrCanvas.width;
    this.imgHeight = imgOrCanvas.naturalHeight || imgOrCanvas.height;
    // 블러 반경을 이미지 긴 변의 일정 비율(≈1.2%)로 고정 → 해상도와 무관하게 동일 강도.
    // x·y를 각 축 픽셀 기준으로 등방(isotropic)하게 맞춰 비정사각 이미지에서도 안 늘어난다.
    const f = 0.012;
    const L = Math.max(this.imgWidth, this.imgHeight) || 1;
    const reachPx = (f * L) / 2;
    this.blurStep = [reachPx / (this.imgWidth || 1), reachPx / (this.imgHeight || 1)];
  }

  setDisplacement(canvasOrNull) {
    const gl = this.gl;
    if (!canvasOrNull) {
      this.hasDisplacement = false;
      return;
    }
    gl.bindTexture(gl.TEXTURE_2D, this.displacementTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvasOrNull);
    this.hasDisplacement = true;
  }

  setFaceMask(canvasOrNull) {
    const gl = this.gl;
    if (!canvasOrNull) {
      this.hasFaceMask = false;
      return;
    }
    gl.bindTexture(gl.TEXTURE_2D, this.faceMaskTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvasOrNull);
    this.hasFaceMask = true;
  }

  setPersonMask(canvasOrNull) {
    const gl = this.gl;
    if (!canvasOrNull) {
      this.hasPersonMask = false;
      return;
    }
    gl.bindTexture(gl.TEXTURE_2D, this.personMaskTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvasOrNull);
    this.hasPersonMask = true;
  }

  // ImageData(비premultiply)로 부위 마스크 업로드. R=치아 G=입술 B=눈 A=다크서클
  setPartsMask(imageDataOrNull) {
    const gl = this.gl;
    if (!imageDataOrNull) {
      this.hasPartsMask = false;
      return;
    }
    gl.bindTexture(gl.TEXTURE_2D, this.partsMaskTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, imageDataOrNull);
    this.hasPartsMask = true;
  }

  setParams(partial) {
    Object.assign(this.params, partial);
  }

  resize(w, h) {
    this.canvas.width = w;
    this.canvas.height = h;
  }

  render() {
    const gl = this.gl;
    const canvas = this.canvas;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.program);

    const p = this.params;
    const loc = (name) => gl.getUniformLocation(this.program, name);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.posBuffer);
    const aPos = gl.getAttribLocation(this.program, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sourceTex);
    gl.uniform1i(loc('uSource'), 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.displacementTex);
    gl.uniform1i(loc('uDisplacement'), 1);

    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.faceMaskTex);
    gl.uniform1i(loc('uFaceMask'), 2);

    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.personMaskTex);
    gl.uniform1i(loc('uPersonMask'), 3);

    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, this.partsMaskTex);
    gl.uniform1i(loc('uPartsMask'), 4);

    gl.uniform2f(loc('uBlurStep'), this.blurStep[0], this.blurStep[1]);
    gl.uniform1f(loc('uHasDisplacement'), this.hasDisplacement ? 1 : 0);
    gl.uniform1f(loc('uHasFaceMask'), this.hasFaceMask ? 1 : 0);
    gl.uniform1f(loc('uHasPersonMask'), this.hasPersonMask ? 1 : 0);
    gl.uniform1f(loc('uHasPartsMask'), this.hasPartsMask ? 1 : 0);
    gl.uniform1f(loc('uTeeth'), p.teeth);
    gl.uniform1f(loc('uLipTint'), p.lipTint);
    gl.uniform1f(loc('uEyeBright'), p.eyeBright);
    gl.uniform1f(loc('uDarkCircle'), p.darkCircle);

    gl.uniform1f(loc('uSlim'), p.slim);
    gl.uniform1f(loc('uLegSlim'), p.legSlim);
    gl.uniform1f(loc('uWaistSlim'), p.waistSlim);
    gl.uniform1f(loc('uLegStretch'), p.legStretch);
    gl.uniform1f(loc('uLegLine'), p.legLine);
    gl.uniform1f(loc('uSkinSmooth'), p.skinSmooth);
    gl.uniform1f(loc('uSkinBrighten'), p.skinBrighten);
    gl.uniform1f(loc('uSkinBlurScale'), p.skinBlurScale);

    gl.uniform1f(loc('uBrightness'), p.brightness);
    gl.uniform1f(loc('uContrast'), p.contrast);
    gl.uniform1f(loc('uSaturation'), p.saturation);
    gl.uniform1f(loc('uTemperature'), p.temperature);
    gl.uniform1f(loc('uTint'), p.tint);
    gl.uniform1f(loc('uFade'), p.fade);
    gl.uniform1f(loc('uVignette'), p.vignette);
    gl.uniform1f(loc('uGrain'), p.grain);
    gl.uniform1f(loc('uSharpen'), p.sharpen);
    gl.uniform1f(loc('uGrainSeed'), this.grainSeed);
    gl.uniform1f(loc('uSplit'), p.splitX);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  toBlob(quality = 0.82, mimeType = 'image/jpeg') {
    return new Promise((resolve) => {
      this.canvas.toBlob((blob) => resolve(blob), mimeType, quality);
    });
  }

  async exportBlob(maxLongEdge = 1600, quality = 0.82) {
    const prevW = this.canvas.width;
    const prevH = this.canvas.height;
    const scale = Math.min(1, maxLongEdge / Math.max(this.imgWidth, this.imgHeight));
    const w = Math.max(1, Math.round(this.imgWidth * scale));
    const h = Math.max(1, Math.round(this.imgHeight * scale));
    this.resize(w, h);
    this.render();
    const blob = await this.toBlob(quality);
    this.resize(prevW, prevH);
    this.render();
    return blob;
  }
}

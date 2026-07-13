// 메이저 앱(스노우·VSCO·인스타) 스타일의 클린한 필터 큐레이션. 전부 은은하고 실사용 가능.
const FILTER_PRESETS = [
  {
    id: 'original',
    name: '원본',
    params: { brightness: 0, contrast: 0, saturation: 0, temperature: 0, tint: 0, fade: 0, vignette: 0, grain: 0, sharpen: 0 },
  },
  {
    // 밝고 화사한 뽀샤시 - SNOW/B612 기본톤
    id: 'bright',
    name: '뽀샤시',
    params: { brightness: 0.08, contrast: -0.04, saturation: -0.02, temperature: 0.04, tint: 0.02, fade: 0.12, vignette: 0, grain: 0, sharpen: 0.06 },
  },
  {
    // 자연스러운 클린 - 살짝 또렷·따뜻, 인스타 Clarendon 라이트
    id: 'natural',
    name: '내추럴',
    params: { brightness: 0.03, contrast: 0.06, saturation: 0.07, temperature: 0.05, tint: 0, fade: 0.04, vignette: 0.04, grain: 0, sharpen: 0.16 },
  },
  {
    // 필름 감성 - 페이드+그레인
    id: 'film',
    name: '필름',
    params: { brightness: 0.02, contrast: -0.02, saturation: -0.08, temperature: 0.07, tint: -0.02, fade: 0.28, vignette: 0.14, grain: 0.18, sharpen: 0 },
  },
  {
    // 쿨 클린 - 시원한 화이트톤
    id: 'cool',
    name: '쿨',
    params: { brightness: 0.05, contrast: 0.05, saturation: 0.03, temperature: -0.13, tint: 0.03, fade: 0.05, vignette: 0, grain: 0, sharpen: 0.12 },
  },
  {
    // 따뜻하고 아늑한 웜톤
    id: 'warm',
    name: '웜',
    params: { brightness: 0.03, contrast: -0.02, saturation: 0.04, temperature: 0.16, tint: 0.03, fade: 0.1, vignette: 0.1, grain: 0, sharpen: 0.08 },
  },
  {
    // 부드러운 파스텔·꿈결 무드
    id: 'soft',
    name: '소프트',
    params: { brightness: 0.05, contrast: -0.1, saturation: -0.1, temperature: 0.05, tint: 0.03, fade: 0.32, vignette: 0, grain: 0.04, sharpen: 0 },
  },
  {
    // 쨍하고 선명한 팝 - 여행·풍경
    id: 'vivid',
    name: '선명',
    params: { brightness: 0.02, contrast: 0.14, saturation: 0.18, temperature: 0, tint: 0, fade: 0, vignette: 0.1, grain: 0, sharpen: 0.28 },
  },
  {
    // 감성 흑백
    id: 'mono',
    name: '모노',
    params: { brightness: 0.03, contrast: 0.12, saturation: -1, temperature: 0, tint: 0, fade: 0.06, vignette: 0.15, grain: 0.1, sharpen: 0.16 },
  },
];

function getFilterPreset(id) {
  return FILTER_PRESETS.find((f) => f.id === id) || FILTER_PRESETS[0];
}

// 원탭 룩: 조정(adjust) + 피부/부위(skin) 번들. 지오메트리(워프)는 안 건드림.
const LOOK_PRESETS = [
  {
    id: 'clear',
    name: '청순',
    adjust: { brightness: 0.06, contrast: 0.02, saturation: -0.02, temperature: 0.02, tint: 0.01, fade: 0.1, vignette: 0, grain: 0, sharpen: 0.1 },
    skin: { skinSmooth: 0.5, skinBrighten: 0.25, teeth: 0.35, darkCircle: 0.35, eyeBright: 0.2, lipTint: 0.1 },
  },
  {
    id: 'lovely',
    name: '러블리',
    adjust: { brightness: 0.05, contrast: -0.03, saturation: 0.05, temperature: 0.12, tint: 0.03, fade: 0.12, vignette: 0.05, grain: 0, sharpen: 0.06 },
    skin: { skinSmooth: 0.55, skinBrighten: 0.25, teeth: 0.3, darkCircle: 0.3, eyeBright: 0.15, lipTint: 0.4 },
  },
  {
    id: 'film',
    name: '필름',
    adjust: { brightness: 0.02, contrast: -0.02, saturation: -0.08, temperature: 0.07, tint: -0.02, fade: 0.28, vignette: 0.12, grain: 0.16, sharpen: 0 },
    skin: { skinSmooth: 0.45, skinBrighten: 0.15, teeth: 0.2, darkCircle: 0.25, eyeBright: 0, lipTint: 0.15 },
  },
  {
    id: 'chic',
    name: '시크',
    adjust: { brightness: 0.02, contrast: 0.1, saturation: -0.06, temperature: -0.12, tint: 0.02, fade: 0.06, vignette: 0.15, grain: 0.05, sharpen: 0.16 },
    skin: { skinSmooth: 0.4, skinBrighten: 0.1, teeth: 0.25, darkCircle: 0.3, eyeBright: 0.1, lipTint: 0 },
  },
  {
    id: 'editorial',
    name: '화보',
    adjust: { brightness: 0.03, contrast: 0.09, saturation: 0.12, temperature: 0.14, tint: 0, fade: 0.05, vignette: 0.1, grain: 0, sharpen: 0.2 },
    skin: { skinSmooth: 0.45, skinBrighten: 0.15, teeth: 0.3, darkCircle: 0.25, eyeBright: 0.12, lipTint: 0.15 },
  },
];

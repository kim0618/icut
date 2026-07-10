const FILTER_PRESETS = [
  {
    id: 'original',
    name: '원본',
    params: { brightness: 0, contrast: 0, saturation: 0, temperature: 0, tint: 0, fade: 0, vignette: 0, grain: 0, sharpen: 0 },
  },
  {
    id: 'cream',
    name: '크림',
    params: { brightness: 0.03, contrast: -0.08, saturation: -0.05, temperature: 0.18, tint: 0.02, fade: 0.35, vignette: 0.1, grain: 0.05, sharpen: 0 },
  },
  {
    id: 'rosy',
    name: '로지',
    params: { brightness: 0.05, contrast: -0.03, saturation: 0.08, temperature: 0.1, tint: 0.12, fade: 0.15, vignette: 0.05, grain: 0, sharpen: 0.1 },
  },
  {
    id: 'film',
    name: '필름',
    params: { brightness: -0.02, contrast: 0.05, saturation: -0.15, temperature: 0.08, tint: -0.03, fade: 0.3, vignette: 0.3, grain: 0.4, sharpen: 0 },
  },
  {
    id: 'fresh',
    name: '청량',
    params: { brightness: 0.06, contrast: 0.12, saturation: 0.18, temperature: -0.15, tint: -0.02, fade: 0, vignette: 0, grain: 0, sharpen: 0.25 },
  },
  {
    id: 'mint',
    name: '민트',
    params: { brightness: 0.08, contrast: 0.02, saturation: 0.05, temperature: -0.22, tint: 0.1, fade: 0.1, vignette: 0, grain: 0, sharpen: 0.1 },
  },
  {
    id: 'mocha',
    name: '모카',
    params: { brightness: -0.03, contrast: -0.1, saturation: -0.2, temperature: 0.25, tint: -0.05, fade: 0.25, vignette: 0.25, grain: 0.15, sharpen: 0 },
  },
  {
    id: 'sunset',
    name: '선셋',
    params: { brightness: 0.02, contrast: 0.05, saturation: 0.2, temperature: 0.3, tint: -0.15, fade: 0.05, vignette: 0.2, grain: 0, sharpen: 0.1 },
  },
  {
    id: 'fog',
    name: '포그',
    params: { brightness: 0.04, contrast: -0.22, saturation: -0.25, temperature: -0.08, tint: 0, fade: 0.5, vignette: 0, grain: 0.1, sharpen: 0 },
  },
  {
    id: 'cinema',
    name: '시네마',
    params: { brightness: -0.04, contrast: 0.22, saturation: -0.12, temperature: -0.1, tint: -0.05, fade: 0.08, vignette: 0.4, grain: 0.15, sharpen: 0.2 },
  },
  {
    id: 'bw',
    name: '흑백',
    params: { brightness: 0.02, contrast: 0.15, saturation: -1, temperature: 0, tint: 0, fade: 0.05, vignette: 0.2, grain: 0.2, sharpen: 0.2 },
  },
  {
    id: 'peach',
    name: '피치',
    params: { brightness: 0.06, contrast: -0.05, saturation: 0.05, temperature: 0.15, tint: 0.15, fade: 0.2, vignette: 0, grain: 0, sharpen: 0 },
  },
  {
    id: 'urban',
    name: '어반',
    params: { brightness: -0.02, contrast: 0.25, saturation: -0.1, temperature: -0.12, tint: 0, fade: 0, vignette: 0.35, grain: 0.1, sharpen: 0.3 },
  },
];

function getFilterPreset(id) {
  return FILTER_PRESETS.find((f) => f.id === id) || FILTER_PRESETS[0];
}

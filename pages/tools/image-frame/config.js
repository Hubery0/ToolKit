/**
 * 图片边框圆角 —— 工具私有配置
 */
module.exports = {
  /**
   * 预设：padding / radius 单位是「导出图片像素」，
   * bottomExtra 是拍立得底部额外留白。
   */
  presets: [
    { key: 'white', label: '朋友圈白边', padding: 44, radius: 0, color: '#ffffff' },
    { key: 'card', label: '卡片留白', padding: 64, radius: 28, color: '#ffffff' },
    { key: 'polaroid', label: '拍立得', padding: 32, radius: 2, color: '#ffffff', bottomExtra: 96 },
    { key: 'dark', label: '深色边框', padding: 28, radius: 0, color: '#14171c' },
    { key: 'round', label: '仅圆角', padding: 0, radius: 48, color: '#ffffff' }
  ],
  defaultPreset: 'white',

  padding: { min: 0, max: 140, step: 2, default: 44 },
  radius: { min: 0, max: 160, step: 2, default: 0 },

  colors: ['#ffffff', '#f4f5f7', '#14171c', '#dc3a20', '#2f7fd6', '#12968a', '#f2b01e', '#8e3fb0'],

  /** 输出限制与质量 */
  maxSide: 4096,
  maxPixels: 4096 * 4096,
  quality: 0.92,
  jpgBackground: '#ffffff'
}

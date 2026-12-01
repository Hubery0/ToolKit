/**
 * ============================================================================
 *  图片压缩 —— 工具私有配置（单工具参数写在本目录内，公共底层零改动）
 * ============================================================================
 */
module.exports = {
  /** 压缩模式（首页/工具页据此渲染，新增模式只需在此追加） */
  modes: [
    {
      key: 'smart',
      label: '智能压缩',
      desc: '自动平衡画质与体积',
      badge: '推荐'
    },
    {
      key: 'quality',
      label: '画质优先',
      desc: '自己决定压缩比例'
    },
    {
      key: 'target',
      label: '目标体积',
      desc: '压到指定大小以内'
    }
  ],
  defaultMode: 'smart',

  /** 智能压缩参数（日常分享场景的稳妥默认值） */
  smart: {
    maxSideLength: 1920, // 超过该最长边则等比缩小
    quality: 0.85 // 输出质量
  },

  /** 画质优先模式：质量百分比 */
  quality: {
    default: 80,
    min: 30,
    max: 100
  },

  /** 目标体积模式：二分逼近 */
  target: {
    defaultKB: 500,
    minKB: 30,
    maxKB: 10240,
    presets: [200, 500, 1024, 2048], // 常用预设（KB）
    maxRounds: 7, // 二分逼近最大轮数（每轮一次导出）
    minQuality: 0.25, // 质量下探下限
    minScale: 0.15, // PNG 尺寸下探下限（相对原始尺寸）
    tolerance: 0.05 // 收敛阈值
  },

  /** 输出格式策略 */
  outputFormats: [
    { key: 'origin', label: '保持原格式', desc: 'JPG 转 JPG、PNG 转 PNG' },
    { key: 'jpg', label: '统一转 JPG', desc: '体积最小，透明区填白' }
  ],
  defaultOutputFormat: 'origin',

  /** 硬限制（无论何种模式都生效，防止 Canvas 内存溢出闪退） */
  maxSideLength: 4096,
  maxPixels: 4096 * 4096,

  /** JPG 不支持透明通道，透明区域填充的底色 */
  jpgBackground: '#FFFFFF'
}

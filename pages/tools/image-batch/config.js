/**
 * 批量压缩与水印 —— 工具私有配置
 */
module.exports = {
  maxCount: 9,

  /** 单张输出上限（和单张压缩保持一致，保证输出体积可控） */
  maxSide: 1600,
  maxPixels: 1600 * 1600,

  modes: [
    { key: 'compress', label: '批量压缩', desc: '统一缩放并压缩体积' },
    { key: 'watermark', label: '批量水印', desc: '平铺或九宫格，位置颜色可调' }
  ],
  defaultMode: 'compress',

  compress: {
    quality: 80,
    min: 40,
    max: 95,
    step: 5
  },

  watermark: {
    maxLength: 24,
    defaultText: '',

    /** 默认平铺：批量外发资料时，平铺比右下角一个角标更有保护意义 */
    defaultTile: true,
    tileAngle: -30,

    /** 字号 = 图片短边 × 百分比，和分辨率无关 */
    sizePercent: { default: 4.5, min: 2, max: 12, step: 0.5 },

    /** 透明度 % */
    opacity: { default: 40, min: 10, max: 100, step: 5 },

    colors: [
      { key: 'white', value: '#FFFFFF', label: '白' },
      { key: 'black', value: '#14171C', label: '黑' },
      { key: 'red', value: '#D0341C', label: '红' },
      { key: 'blue', value: '#1F5FBF', label: '蓝' },
      { key: 'yellow', value: '#F2C11E', label: '黄' }
    ],
    defaultColor: 'red',

    /** 单个水印时的九宫格位置 */
    positions: [
      { key: 'top-left', label: '左上', row: 0, col: 0 },
      { key: 'top-center', label: '上中', row: 0, col: 1 },
      { key: 'top-right', label: '右上', row: 0, col: 2 },
      { key: 'middle-left', label: '左中', row: 1, col: 0 },
      { key: 'middle-center', label: '正中', row: 1, col: 1 },
      { key: 'middle-right', label: '右中', row: 1, col: 2 },
      { key: 'bottom-left', label: '左下', row: 2, col: 0 },
      { key: 'bottom-center', label: '下中', row: 2, col: 1 },
      { key: 'bottom-right', label: '右下', row: 2, col: 2 }
    ],
    defaultPosition: 'middle-center'
  },

  jpgQuality: 0.9,
  jpgBackground: '#ffffff'
}

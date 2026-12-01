/**
 * ============================================================================
 *  图片加水印 —— 工具私有配置
 * ----------------------------------------------------------------------------
 *  纯本机 Canvas 实现，零服务器：证件照防伪、合同标注、图片版权都能用。
 *  水印颜色必须写在 JS 里（ctx.fillStyle 需要真实色值），
 *  页面通过内联 style 渲染色块，因此不违反「WXSS 不出现硬编码色值」的约束。
 * ============================================================================
 */
module.exports = {
  defaultText: '仅供办理业务使用',
  maxTextLength: 24,
  /** 字号 = 图片短边 × 比例（与分辨率无关，小图大图观感一致） */
  sizePercent: { default: 4.5, min: 2, max: 12, step: 0.5 },

  /** 透明度 % */
  opacity: { default: 55, min: 10, max: 100, step: 5 },

  colors: [
    { key: 'white', value: '#FFFFFF', label: '白' },
    { key: 'black', value: '#14171C', label: '黑' },
    { key: 'red', value: '#D0341C', label: '红' },
    { key: 'blue', value: '#1F5FBF', label: '蓝' },
    { key: 'yellow', value: '#F2C11E', label: '黄' }
  ],
  defaultColor: 'red',

  /** 九宫格位置：row / col 各 0~2 */
  positions: [
    { key: 'top-left', row: 0, col: 0 },
    { key: 'top-center', row: 0, col: 1 },
    { key: 'top-right', row: 0, col: 2 },
    { key: 'middle-left', row: 1, col: 0 },
    { key: 'middle-center', row: 1, col: 1 },
    { key: 'middle-right', row: 1, col: 2 },
    { key: 'bottom-left', row: 2, col: 0 },
    { key: 'bottom-center', row: 2, col: 1 },
    { key: 'bottom-right', row: 2, col: 2 }
  ],
  defaultPosition: 'bottom-right',

  /** 平铺：整张图重复铺满（防盗图更狠，但会挡内容） */
  tile: { default: false, angle: -30 },

  outputs: [
    { key: 'jpg', label: 'JPG', desc: '体积小', supportsQuality: true },
    { key: 'png', label: 'PNG', desc: '无损清晰', supportsQuality: false }
  ],
  defaultOutput: 'jpg',
  defaultQuality: 92,
  minQuality: 30,

  /** 输出尺寸上限（与其它图片工具一致，防止大图撑爆 Canvas） */
  maxSideLength: 4096,
  maxPixels: 4096 * 4096
}

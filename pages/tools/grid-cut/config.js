/**
 * ============================================================================
 *  九宫格切图 —— 工具私有配置
 * ----------------------------------------------------------------------------
 *  纯本机 Canvas，零服务器：把一张图切成 N 块，用来发朋友圈九宫格 / 头图。
 *
 *  关于「正方形裁切」：朋友圈九宫格每格都是正方形，
 *  如果直接切一张长方形照片，格子就不是正方形，发出去会被二次裁切。
 *  所以默认先居中裁成正方形再切 —— 这是这类工具最容易做错的地方。
 * ============================================================================
 */
module.exports = {
  /** 宫格预设：rows 行 × cols 列 */
  grids: [
    { key: '3x3', rows: 3, cols: 3, label: '九宫格', desc: '3 × 3' },
    { key: '2x2', rows: 2, cols: 2, label: '四宫格', desc: '2 × 2' },
    { key: '3x2', rows: 3, cols: 2, label: '六宫格', desc: '3 × 2' }
  ],
  defaultGrid: '3x3',

  /** 先居中裁成正方形再切（发朋友圈建议开） */
  square: { default: true },

  outputs: [
    { key: 'jpg', label: 'JPG', desc: '体积小', supportsQuality: true },
    { key: 'png', label: 'PNG', desc: '无损清晰', supportsQuality: false }
  ],
  defaultOutput: 'jpg',
  defaultQuality: 92,
  minQuality: 30,

  /** 单块输出尺寸上限（每块独立受限制，9 块也不会撑爆内存） */
  maxSideLength: 4096,
  maxPixels: 4096 * 4096
}

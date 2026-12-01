/**
 * ============================================================================
 *  长图拼接 —— 工具私有配置
 * ----------------------------------------------------------------------------
 *  纯本机 Canvas，零服务器：把多张图上下（或左右）接成一张长图。
 *  典型场景：聊天记录截图拼接、长图分享、多张截图合成一张。
 *
 *  关于画布高度（这类工具最大的坑）：
 *    9 张 1200×800 的截图纵向拼接 = 1200×7200px，远超 Canvas 单边 4096 的上限，
 *    直接画会黑屏/失败。所以引擎会先算总尺寸，超过上限就整体等比缩小，
 *    并在结果里明确告诉用户「已按平台限制缩小」——而不是悄悄给一张糊图。
 * ============================================================================
 */
module.exports = {
  /** 至少 2 张才有拼接意义，最多 9 张（再多画布和内存都吃紧） */
  minCount: 2,
  maxCount: 9,

  directions: [
    { key: 'vertical', label: '纵向拼接', desc: '上下相接' },
    { key: 'horizontal', label: '横向拼接', desc: '左右相接' }
  ],
  defaultDirection: 'vertical',

  /** 图片之间的间距（像素） */
  gaps: [
    { key: 'none', label: '无缝', value: 0 },
    { key: 'small', label: '小间距', value: 16 },
    { key: 'large', label: '大间距', value: 40 }
  ],
  defaultGap: 'none',

  /**
   * 宽度对齐策略
   *  width  统一宽度：全部等比缩放到同一宽度（取最小宽度，避免放大变糊）
   *  origin 原始尺寸：都不缩放，按最大宽度居中留白
   */
  aligns: [
    { key: 'width', label: '统一宽度', desc: '等比对齐' },
    { key: 'origin', label: '原始尺寸', desc: '不缩放' }
  ],
  defaultAlign: 'width',

  outputs: [
    { key: 'jpg', label: 'JPG', desc: '体积小', supportsQuality: true },
    { key: 'png', label: 'PNG', desc: '无损清晰', supportsQuality: false }
  ],
  defaultOutput: 'jpg',
  defaultQuality: 92,
  minQuality: 30,

  /** 整张长图的尺寸上限（单边与总像素，双重限制） */
  maxSideLength: 4096,
  maxPixels: 4096 * 4096,

  /** 留白与间距的底色 */
  background: '#FFFFFF'
}

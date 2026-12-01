/**
 * ============================================================================
 *  图片尺寸调整 —— 工具私有配置
 * ----------------------------------------------------------------------------
 *  纯本机 Canvas，零服务器：改像素尺寸、按证件照标准尺寸输出、做头像与方图。
 *
 *  关于证件照尺寸（这是本工具最需要做对的地方）：
 *    印刷行业按毫米下单，而图片是像素 —— 两者靠 DPI 换算：px = mm ÷ 25.4 × dpi。
 *    下面每个预设都同时给出「毫米」与「300dpi 下的像素」，用户按哪种口径都能对上。
 * ============================================================================
 */
module.exports = {
  /** 印刷标准分辨率：300dpi 是证件照冲印的通用标准 */
  dpi: 300,

  /**
   * 预设尺寸
   *   mm  = [宽, 高] 毫米（null 表示不按印刷尺寸，只按像素）
   *   px  = [宽, 高] 像素（300dpi 下的换算结果，已按行业惯例取整）
   */
  presets: [
    { key: 'one', label: '一寸照', mm: [25, 35], px: [295, 413], desc: '报名证件' },
    { key: 'two', label: '二寸照', mm: [35, 49], px: [413, 579], desc: '学历考试' },
    { key: 'small2', label: '小二寸', mm: [35, 45], px: [413, 531], desc: '签证护照' },
    { key: 'big1', label: '大一寸', mm: [33, 48], px: [390, 567], desc: '部分考试' },
    { key: 'avatar', label: '头像', mm: null, px: [640, 640], desc: '社交头像' },
    { key: 'square', label: '方图', mm: null, px: [1080, 1080], desc: '发朋友圈' },
    { key: 'custom', label: '自定义', mm: null, px: [1080, 1080], desc: '自己填尺寸' }
  ],
  defaultPreset: 'one',

  /**
   * 缩放方式（这三者的区别决定了成品能不能直接用）
   *   fill    等比填充：放大到刚好铺满，多余部分裁掉 —— 证件照/方图用这个（不留白边、不变形）
   *   fit     等比适应：完整放进目标框，四周留白 —— 需要看全图时用
   *   stretch 拉伸铺满：直接拉成目标比例 —— 会变形，只在明确需要时用
   */
  modes: [
    { key: 'fill', label: '裁剪铺满', desc: '不留白边' },
    { key: 'fit', label: '完整留白', desc: '不变形' },
    { key: 'stretch', label: '拉伸变形', desc: '铺满但会变形' }
  ],
  defaultMode: 'fill',

  /** 留白模式的底色（证件照通常白底） */
  background: '#FFFFFF',

  /** 自定义尺寸的输入范围（像素） */
  custom: {
    min: 16,
    max: 4096,
    defaultWidth: 800,
    defaultHeight: 800
  },

  /** 可切换的输入单位（毫米更适合证件照，像素更适合屏幕用途） */
  units: [
    { key: 'px', label: '像素' },
    { key: 'mm', label: '毫米' }
  ],
  defaultUnit: 'px',

  outputs: [
    { key: 'jpg', label: 'JPG', desc: '体积小', supportsQuality: true },
    { key: 'png', label: 'PNG', desc: '无损清晰', supportsQuality: false }
  ],
  defaultOutput: 'jpg',
  defaultQuality: 92,
  minQuality: 30,

  /** 输出像素上限（防超大自定义尺寸撑爆画布） */
  maxSideLength: 4096,
  maxPixels: 4096 * 4096
}

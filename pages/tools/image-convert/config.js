/**
 * ============================================================================
 *  图片格式转换 —— 工具私有配置
 * ----------------------------------------------------------------------------
 *  只列出**本机真能产出**的格式。判断标准（缺一不可）：
 *    native    true → 微信 Canvas 能直接导出（目前只有 jpg / png）
 *    jsEncode  true → Canvas 出像素/PNG，再由本工具纯 JS 打包容器（bmp / ico）
 *  一个格式如果两者都是 false，就必须有后端编码器 —— 而当前没有服务器，
 *  所以那种格式**不再列出来**（挂着选不了、选了必失败，比不给更糟）。
 *
 *  已移除：WEBP
 *    微信 Canvas 的 fileType 只有 jpg / png，小程序里也没有可用的 WEBP 编码器，
 *    之前挂了个「云端」角标但选了必定失败。将来接入后端时按下面注释加回来即可。
 * ============================================================================
 */
module.exports = {
  /**
   * 支持的目标格式（全部本机产出，零服务器）
   *   native      true  → 由微信 Canvas 直接导出（平台只支持 jpg / png）
   *   jsEncode    true  → Canvas 出像素/PNG，再由本工具纯 JS 打包成目标容器
   *   savable     true  → 能直接存进相册；false 的格式用「分享文件」导出
   */
  formats: [
    {
      key: 'jpg',
      label: 'JPG',
      desc: '体积小 · 通用',
      native: true,
      savable: true,
      supportsQuality: true,
      supportsAlpha: false
    },
    {
      key: 'png',
      label: 'PNG',
      desc: '无损 · 透明',
      native: true,
      savable: true,
      supportsQuality: false,
      supportsAlpha: true
    },
    {
      key: 'bmp',
      label: 'BMP',
      desc: '无压缩位图',
      native: false,
      jsEncode: true,
      savable: false,
      supportsQuality: false,
      supportsAlpha: false,
      badge: '本机'
    },
    {
      key: 'ico',
      label: 'ICO',
      desc: '图标文件',
      native: false,
      jsEncode: true,
      savable: false,
      supportsQuality: false,
      supportsAlpha: true,
      badge: '本机'
    }
    /**
     * 将来接入后端转换服务后，可以在这里加回来（引擎已经留好了分支）：
     *   { key: 'webp', label: 'WEBP', desc: '体积最小',
     *     native: false, jsEncode: false, savable: true,
     *     supportsQuality: true, supportsAlpha: true, badge: '云端' }
     * 届时代码里唯一要改的是 onConvert 里那段"需要后端"的前置判断（已保留注释位置）。
     */
  ],

  defaultFormat: 'jpg',

  /** 压缩质量 0.1 ~ 1（仅对 jpg 这样的有损编码有效） */
  defaultQuality: 0.92,
  minQuality: 0.3,

  /** 输出尺寸上限：超过则等比缩放，防止超大图导致 Canvas 内存溢出 */
  maxSideLength: 4096,
  maxPixels: 4096 * 4096,

  /** JPG / BMP 不支持透明通道，透明区域填充的底色 */
  jpgBackground: '#FFFFFF'
}

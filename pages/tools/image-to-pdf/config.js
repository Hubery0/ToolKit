/**
 * 图片转 PDF —— 工具私有配置
 */
module.exports = {
  /** 一次最多选几张（9 页以内，生成和预览都比较稳） */
  maxCount: 9,

  /** 每页图片送进画布时的最长边（px）：太大 PDF 会很臃肿 */
  maxSide: 1600,
  /** 单页总像素上限，防止大图撑爆画布 */
  maxPixels: 1600 * 1600,

  /** 写入 PDF 的 JPEG 质量（0~1） */
  jpegQuality: 0.86,

  /** 页面尺寸模式 */
  pageModes: [
    { key: 'fit', label: '贴合图片', desc: '页面比例跟图片一致，没有白边' },
    { key: 'a4', label: 'A4 纸', desc: '适合打印，图片居中留边' }
  ],
  defaultPageMode: 'fit',

  /** A4 模式的内边距（pt） */
  a4Margin: 28
}

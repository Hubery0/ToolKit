/**
 * ============================================================================
 *  纯 JS PDF 生成器（只依赖 JPEG 图片，不引入第三方库）
 * ----------------------------------------------------------------------------
 *  为什么自己拼 PDF：
 *    · 小程序主包只有 2MB，pdf-lib 这类库光体积就 300KB+；
 *    · 图片转 PDF 的需求很单纯 —— 每页一张 JPEG，不需要字体、排版、矢量图；
 *    · 自己写一遍，包体只增加几 KB，也不会有第三方库的兼容问题。
 *
 *  生成结构：
 *    Catalog → Pages → Page × N（每页一个 Image XObject + 一个内容流）
 *    JPEG 用 /DCTDecode 原样嵌入，不解码不重压，所以又快又清晰。
 *
 *  注意：PDF 里坐标原点在左下角，绘制图片时用 cm 变换把单位正方形映射到目标矩形。
 * ============================================================================
 */

/** A4 纸尺寸（pt，1pt = 1/72 inch） */
const A4_WIDTH = 595.28
const A4_HEIGHT = 841.89
/** 「贴合图片」模式下的最长边（pt） */
const FIT_MAX_SIDE = 595.28

/* ============================ 基础工具 ============================ */

function toBytes (input) {
  if (!input) return new Uint8Array(0)
  // 各种可能的二进制载体都兼容：Uint8Array / ArrayBuffer / DataView / 跨执行环境的 ArrayBuffer
  if (ArrayBuffer.isView(input)) {
    return new Uint8Array(input.buffer, input.byteOffset || 0, input.byteLength)
  }
  if (input instanceof ArrayBuffer) return new Uint8Array(input)
  if (Object.prototype.toString.call(input) === '[object ArrayBuffer]') {
    return new Uint8Array(input)
  }
  if (input.buffer && input.byteLength) {
    return new Uint8Array(input.buffer, input.byteOffset || 0, input.byteLength)
  }
  return new Uint8Array(0)
}

/** 把 ASCII 字符串写成字节（PDF 的语法部分都是 ASCII） */
function ascii (str) {
  const s = String(str)
  const out = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0xff
  return out
}

/** 保留两位小数，去掉无意义的尾零 */
function fmt (value) {
  const rounded = Math.round((Number(value) || 0) * 100) / 100
  return String(rounded)
}

function pad10 (value) {
  let s = String(value)
  while (s.length < 10) s = '0' + s
  return s
}

/* ============================ 主流程 ============================ */

/**
 * 生成 PDF
 * @param {Object} opts
 *   pages: [{ data: ArrayBuffer, width: Number, height: Number }]  // width/height 是图片像素尺寸
 *   mode:  'fit' | 'a4'
 *   margin: A4 模式的内边距（pt）
 * @returns {ArrayBuffer}
 */
function buildPdf (opts) {
  const options = opts || {}
  const sourcePages = options.pages || []
  if (!sourcePages.length) throw new Error('NO_PAGES')

  const mode = options.mode === 'a4' ? 'a4' : 'fit'
  const margin = options.margin === undefined ? 28 : Number(options.margin) || 0

  const pages = sourcePages.map(function (item, index) {
    const pixelWidth = Math.max(1, Math.round(item.width || 1))
    const pixelHeight = Math.max(1, Math.round(item.height || 1))
    const data = toBytes(item.data)
    if (!data.length) throw new Error('EMPTY_IMAGE_' + (index + 1))

    let layout
    if (mode === 'a4') {
      const availW = A4_WIDTH - margin * 2
      const availH = A4_HEIGHT - margin * 2
      const scale = Math.min(availW / pixelWidth, availH / pixelHeight)
      const drawW = pixelWidth * scale
      const drawH = pixelHeight * scale
      layout = {
        pageW: A4_WIDTH,
        pageH: A4_HEIGHT,
        drawW: drawW,
        drawH: drawH,
        x: (A4_WIDTH - drawW) / 2,
        y: (A4_HEIGHT - drawH) / 2
      }
    } else {
      const scale = FIT_MAX_SIDE / Math.max(pixelWidth, pixelHeight)
      const drawW = pixelWidth * scale
      const drawH = pixelHeight * scale
      layout = { pageW: drawW, pageH: drawH, drawW: drawW, drawH: drawH, x: 0, y: 0 }
    }

    return {
      pixelWidth: pixelWidth,
      pixelHeight: pixelHeight,
      data: data,
      layout: layout
    }
  })

  const count = pages.length
  /** 1 Catalog、2 Pages，之后每页 3 个对象（Image / Contents / Page） */
  const objectCount = 2 + count * 3
  const imageObj = function (i) {
    return 3 + i * 3
  }
  const contentObj = function (i) {
    return 4 + i * 3
  }
  const pageObj = function (i) {
    return 5 + i * 3
  }

  const parts = []
  let length = 0
  function push (part) {
    const bytes = typeof part === 'string' ? ascii(part) : part
    parts.push(bytes)
    length += bytes.length
  }

  const offsets = new Array(objectCount + 1).fill(0)

  function beginObject (num) {
    offsets[num] = length
    push(num + ' 0 obj\n')
  }

  function endObject () {
    push('\nendobj\n')
  }

  /* ---------------- 文件头 ---------------- */
  push('%PDF-1.4\n')
  // 二进制标识：告诉工具这是二进制 PDF（四个 >127 的字节 + 换行）
  push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]))

  /* ---------------- 1. Catalog ---------------- */
  beginObject(1)
  push('<< /Type /Catalog /Pages 2 0 R >>')
  endObject()

  /* ---------------- 2. Pages ---------------- */
  const kids = []
  for (let i = 0; i < count; i++) kids.push(pageObj(i) + ' 0 R')
  beginObject(2)
  push('<< /Type /Pages /Kids [ ' + kids.join(' ') + ' ] /Count ' + count + ' >>')
  endObject()

  /* ---------------- 每一页的 Image / Contents / Page ---------------- */
  for (let i = 0; i < count; i++) {
    const item = pages[i]
    const layout = item.layout

    // Image XObject：JPEG 原样嵌入
    beginObject(imageObj(i))
    push(
      '<< /Type /XObject /Subtype /Image /Width ' + item.pixelWidth +
      ' /Height ' + item.pixelHeight +
      ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' +
      item.data.length + ' >>\nstream\n'
    )
    push(item.data)
    push('\nendstream')
    endObject()

    // Contents：把图片画到页面上
    const content =
      'q\n' +
      fmt(layout.drawW) + ' 0 0 ' + fmt(layout.drawH) + ' ' +
      fmt(layout.x) + ' ' + fmt(layout.y) + ' cm\n' +
      '/Im0 Do\nQ\n'
    const contentBytes = ascii(content)

    beginObject(contentObj(i))
    push('<< /Length ' + contentBytes.length + ' >>\nstream\n')
    push(contentBytes)
    push('endstream')
    endObject()

    // Page
    beginObject(pageObj(i))
    push(
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' +
      fmt(layout.pageW) + ' ' + fmt(layout.pageH) + ']\n' +
      '/Resources << /XObject << /Im0 ' + imageObj(i) + ' 0 R >> /ProcSet [/PDF /ImageC] >>\n' +
      '/Contents ' + contentObj(i) + ' 0 R >>'
    )
    endObject()
  }

  /* ---------------- 交叉引用表 + 文件尾 ---------------- */
  const xrefOffset = length
  push('xref\n0 ' + (objectCount + 1) + '\n')
  push('0000000000 65535 f \n')
  for (let n = 1; n <= objectCount; n++) {
    push(pad10(offsets[n]) + ' 00000 n \n')
  }
  push(
    'trailer\n<< /Size ' + (objectCount + 1) + ' /Root 1 0 R >>\n' +
    'startxref\n' + xrefOffset + '\n%%EOF\n'
  )

  /* ---------------- 合并成 ArrayBuffer ---------------- */
  const output = new Uint8Array(length)
  let cursor = 0
  for (let i = 0; i < parts.length; i++) {
    output.set(parts[i], cursor)
    cursor += parts[i].length
  }
  return output.buffer
}

module.exports = {
  buildPdf: buildPdf
}

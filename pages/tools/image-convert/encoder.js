/**
 * ============================================================================
 *  BMP / ICO 编码器（纯 JS，零依赖）—— 图片格式转换工具私有代码
 * ----------------------------------------------------------------------------
 *  为什么需要它：
 *    微信的 wx.canvasToTempFilePath 只能导出 jpg / png 两种格式（平台硬限制）。
 *    但 BMP / ICO 这两种容器结构非常简单，可以直接把画布像素打包出来，
 *    于是「本机就能导出」的格式从 2 种扩展到 4 种，不需要任何后端算力。
 *
 *  限制（如实标注）：
 *    · BMP 24 位无透明通道 → 透明区域会被填成白底（由调用方先铺底色）；
 *    · ICO 用 PNG 作为负载（Windows Vista 以后通用），单张图标；
 *    · WEBP / AVIF / HEIC 的「编码」需要真实编码器，本机做不到，
 *      所以格式列表里不提供 —— 将来接入后端通道时再加回来。
 * ============================================================================
 */

/**
 * 把画布像素编码成 24 位 BMP
 * @param {Object} imageData 画布 getImageData 的结果 { data, width, height }
 * @returns {ArrayBuffer}
 */
function encodeBmp (imageData) {
  const data = imageData.data
  const width = imageData.width
  const height = imageData.height

  // BMP 每行像素按 4 字节对齐
  const rowSize = (((width * 3 + 3) >> 2) << 2)
  const pixelSize = rowSize * height
  const offset = 54 // 14 字节文件头 + 40 字节信息头
  const fileSize = offset + pixelSize

  const buffer = new ArrayBuffer(fileSize)
  const view = new DataView(buffer)
  const bytes = new Uint8Array(buffer)

  // ---- BITMAPFILEHEADER ----
  bytes[0] = 0x42 // 'B'
  bytes[1] = 0x4d // 'M'
  view.setUint32(2, fileSize, true)
  view.setUint32(10, offset, true)

  // ---- BITMAPINFOHEADER ----
  view.setUint32(14, 40, true)
  view.setInt32(18, width, true)
  view.setInt32(22, height, true) // 正数：像素自下而上存储
  view.setUint16(26, 1, true) // planes
  view.setUint16(28, 24, true) // 24 位
  view.setUint32(30, 0, true) // BI_RGB 不压缩
  view.setUint32(34, pixelSize, true)
  view.setInt32(38, 2835, true) // 2835 px/m ≈ 72 dpi
  view.setInt32(42, 2835, true)

  // ---- 像素：自下而上，BGR 顺序 ----
  for (let y = 0; y < height; y++) {
    const srcRow = (height - 1 - y) * width * 4
    let dst = offset + y * rowSize
    for (let x = 0; x < width; x++) {
      const si = srcRow + x * 4
      bytes[dst++] = data[si + 2] // B
      bytes[dst++] = data[si + 1] // G
      bytes[dst++] = data[si] // R
    }
    // 行尾补零（ArrayBuffer 初始即为 0，无需显式填）
  }

  return buffer
}

/**
 * 把一张 PNG 包成 ICO（ICO 支持直接内嵌 PNG 负载）
 * @param {ArrayBuffer} pngBuffer PNG 文件字节
 * @param {Number} width
 * @param {Number} height
 * @returns {ArrayBuffer}
 */
function wrapIco (pngBuffer, width, height) {
  const png = new Uint8Array(pngBuffer)
  const headerSize = 6 + 16
  const buffer = new ArrayBuffer(headerSize + png.length)
  const view = new DataView(buffer)
  const bytes = new Uint8Array(buffer)

  // ---- ICONDIR ----
  view.setUint16(0, 0, true) // reserved
  view.setUint16(2, 1, true) // type: 1 = icon
  view.setUint16(4, 1, true) // 图像数量

  // ---- ICONDIRENTRY ----
  // 宽高为 0 表示 256；超过 255 一律写 0
  bytes[6] = width >= 256 ? 0 : width
  bytes[7] = height >= 256 ? 0 : height
  bytes[8] = 0 // 调色板数量
  bytes[9] = 0 // reserved
  view.setUint16(10, 1, true) // color planes
  view.setUint16(12, 32, true) // 位深
  view.setUint32(14, png.length, true)
  view.setUint32(18, headerSize, true) // 负载偏移

  bytes.set(png, headerSize)
  return buffer
}

module.exports = {
  encodeBmp: encodeBmp,
  wrapIco: wrapIco
}

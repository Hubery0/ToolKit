/**
 * ============================================================================
 *  批量处理引擎（纯 Canvas）：逐张压缩 / 加水印
 * ----------------------------------------------------------------------------
 *  统一流程：读图 → 限制最长边 1600 → 画白底 →（可选）画水印 → 导出 JPG。
 *  一次只处理一张，处理完就把画布复位，避免 9 张大图把内存撑爆。
 * ============================================================================
 */
const CFG = require('./config.js')
const util = require('../../../utils/util.js')
const fileUtil = require('../../../utils/file.js')
const canvasUtil = require('../../../utils/canvas.js')

/** 取九宫格位置 */
function getPosition (key) {
  const list = CFG.watermark.positions || []
  const found = list.filter(function (p) {
    return p.key === key
  })[0]
  return found || { key: 'middle-center', row: 1, col: 1 }
}

/** 取水印颜色 */
function getColor (key) {
  const list = CFG.watermark.colors || []
  const found = list.filter(function (c) {
    return c.key === key
  })[0]
  return found || list[0]
}

/**
 * 画文字水印
 * 支持两种排布：
 *   · 平铺：整张图倾斜重复铺满，适合资料外发、防盗图（默认）
 *   · 单个：九宫格定位，适合证件照、合同等「标注用途」
 */
function drawWatermark (ctx, width, height, opts) {
  const wm = CFG.watermark
  const options = opts || {}
  const content = String(options.text || '').trim().slice(0, wm.maxLength)
  if (!content) return

  const sizePercent = util.clamp(
    options.sizePercent || wm.sizePercent.default,
    wm.sizePercent.min,
    wm.sizePercent.max
  )
  const fontPx = Math.max(12, Math.round((Math.min(width, height) * sizePercent) / 100))
  const color = getColor(options.colorKey)

  ctx.save()
  ctx.font = 'bold ' + fontPx + 'px sans-serif'
  ctx.fillStyle = color.value
  ctx.globalAlpha = util.clamp(
    options.opacity === undefined ? wm.opacity.default / 100 : options.opacity,
    0.05,
    1
  )

  if (options.tile) {
    // 平铺：绕中心旋转后按网格重复绘制，用对角线长度保证四角也铺满
    const angle = options.angle === undefined ? wm.tileAngle : options.angle
    ctx.translate(width / 2, height / 2)
    ctx.rotate((angle * Math.PI) / 180)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'

    const textWidth = ctx.measureText(content).width
    const stepX = Math.max(textWidth + fontPx * 3, fontPx * 5)
    const stepY = fontPx * 4
    const diagonal = Math.sqrt(width * width + height * height)
    const cols = Math.ceil(diagonal / stepX) + 1
    const rows = Math.ceil(diagonal / stepY) + 1

    for (let r = -rows; r <= rows; r++) {
      for (let c = -cols; c <= cols; c++) {
        ctx.fillText(content, c * stepX, r * stepY)
      }
    }
  } else {
    const pos = getPosition(options.position)
    const pad = Math.round(Math.min(width, height) * 0.04)
    ctx.textAlign = pos.col === 0 ? 'left' : pos.col === 1 ? 'center' : 'right'
    ctx.textBaseline = pos.row === 0 ? 'top' : pos.row === 1 ? 'middle' : 'bottom'
    const x = pos.col === 0 ? pad : pos.col === 1 ? width / 2 : width - pad
    const y = pos.row === 0 ? pad : pos.row === 1 ? height / 2 : height - pad
    ctx.fillText(content, x, y)
  }

  ctx.restore()
}

/**
 * 批量处理
 * @param {Object} opts
 *   page, canvasId, files: [{path,width,height}], mode: 'compress'|'watermark',
 *   quality: 0~1, watermarkText, onProgress (index, total)
 * @returns {Promise<{ok, items:Array, failed:Number}>}
 */
async function run (opts) {
  const options = opts || {}
  const files = options.files || []
  const mode = options.mode === 'watermark' ? 'watermark' : 'compress'
  const onProgress = typeof options.onProgress === 'function' ? options.onProgress : util.noop

  if (!files.length) return { ok: false, code: 'NO_FILES', msg: '请先选择图片', items: [] }

  let ref = null
  try {
    ref = await canvasUtil.getNode(options.page, options.canvasId || '#batchCanvas')
  } catch (err) {
    util.warn('[batch] 画布初始化失败', err)
    return { ok: false, code: 'CANVAS_NOT_FOUND', msg: '画布初始化失败，请退出重进后重试', items: [] }
  }

  const canvas = ref.canvas
  const ctx = ref.ctx
  const items = []
  let failed = 0

  for (let i = 0; i < files.length; i++) {
    onProgress(i, files.length)
    const file = files[i]

    try {
      const img = await canvasUtil.loadImage(canvas, file.path)
      const naturalW = img.width || file.width || 1
      const naturalH = img.height || file.height || 1
      const size = canvasUtil.limitSize(naturalW, naturalH, CFG.maxSide, CFG.maxPixels)

      canvas.width = size.width
      canvas.height = size.height
      ctx.fillStyle = CFG.jpgBackground
      ctx.fillRect(0, 0, size.width, size.height)
      ctx.drawImage(img, 0, 0, naturalW, naturalH, 0, 0, size.width, size.height)

      if (mode === 'watermark') {
        drawWatermark(ctx, size.width, size.height, {
          text: options.watermarkText,
          tile: !!options.watermarkTile,
          position: options.watermarkPosition,
          colorKey: options.watermarkColor,
          sizePercent: options.watermarkSizePercent,
          opacity: options.watermarkOpacity,
          angle: options.watermarkAngle
        })
      }

      const quality =
        mode === 'watermark'
          ? CFG.jpgQuality
          : util.clamp(Number(options.quality) || CFG.compress.quality / 100, 0.2, 1)

      const tempFilePath = await canvasUtil.exportTempFile({
        page: options.page,
        canvas: canvas,
        width: size.width,
        height: size.height,
        fileType: 'jpg',
        quality: quality
      })
      const outSize = await fileUtil.getFileSize(tempFilePath)

      items.push({
        ok: true,
        index: i,
        path: tempFilePath,
        size: outSize,
        sizeText: util.formatBytes(outSize),
        width: size.width,
        height: size.height,
        sourceSize: file.size || 0,
        sourceSizeText: file.sizeText || util.formatBytes(file.size || 0),
        sourcePath: file.path,
        saved: false
      })
    } catch (err) {
      util.warn('[batch] 第 ' + (i + 1) + ' 张处理失败', err)
      failed++
      items.push({
        ok: false,
        index: i,
        path: '',
        msg: '处理失败',
        sourceSizeText: file.sizeText || '',
        sourcePath: file.path,
        saved: false
      })
    }
  }

  // 释放显存
  canvasUtil.release(canvas)

  return { ok: true, items: items, failed: failed }
}

module.exports = {
  run: run,
  drawWatermark: drawWatermark
}

/**
 * ============================================================================
 *  图片边框 / 圆角引擎（纯 Canvas）
 * ----------------------------------------------------------------------------
 *  画布 = 原图 + 四周留白（拍立得额外加底部留白）；
 *  先铺背景色，再用「圆角矩形」裁剪后画原图，圆角外侧自然露出背景色。
 *  全程不依赖任何图片处理库。
 * ============================================================================
 */
const CFG = require('./config.js')
const util = require('../../../utils/util.js')
const fileUtil = require('../../../utils/file.js')
const canvasUtil = require('../../../utils/canvas.js')

/** 圆角矩形路径（部分基础库没有 ctx.roundRect，这里自己画） */
function roundRectPath (ctx, x, y, w, h, r) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2))
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.lineTo(x + w - radius, y)
  ctx.arcTo(x + w, y, x + w, y + radius, radius)
  ctx.lineTo(x + w, y + h - radius)
  ctx.arcTo(x + w, y + h, x + w - radius, y + h, radius)
  ctx.lineTo(x + radius, y + h)
  ctx.arcTo(x, y + h, x, y + h - radius, radius)
  ctx.lineTo(x, y + radius)
  ctx.arcTo(x, y, x + radius, y, radius)
  ctx.closePath()
}

/**
 * 生成带边框的图片
 * @param {Object} opts
 *   page, canvasId, source, padding, radius, color, bottomExtra, onStage
 * @returns {Promise<Object>}
 */
async function apply (opts) {
  const options = opts || {}
  const page = options.page
  const source = options.source
  const onStage = typeof options.onStage === 'function' ? options.onStage : util.noop

  if (!source || !source.path) {
    return { ok: false, code: 'NO_SOURCE', msg: '请先选择图片' }
  }

  const padding = Math.max(0, Number(options.padding) || 0)
  const radius = Math.max(0, Number(options.radius) || 0)
  const bottomExtra = Math.max(0, Number(options.bottomExtra) || 0)
  const color = options.color || '#ffffff'

  let canvas = null
  try {
    onStage('正在准备画布…', 10)
    const ref = await canvasUtil.getNode(page, options.canvasId || '#frameCanvas')
    canvas = ref.canvas
    const ctx = ref.ctx

    onStage('正在读取图片…', 24)
    const img = await canvasUtil.loadImage(canvas, source.path)
    const naturalW = img.width || source.width || 1
    const naturalH = img.height || source.height || 1

    // 原图 + 留白，再按上限整体缩放（留白也一起缩放，视觉比例不变）
    const rawW = naturalW + padding * 2
    const rawH = naturalH + padding * 2 + bottomExtra
    const limit = canvasUtil.limitSize(rawW, rawH, CFG.maxSide, CFG.maxPixels)
    const scale = limit.scale
    const outW = Math.max(1, limit.width)
    const outH = Math.max(1, limit.height)
    const pad = padding * scale
    const bottom = bottomExtra * scale
    const drawW = Math.max(1, Math.round(naturalW * scale))
    const drawH = Math.max(1, Math.round(naturalH * scale))
    const outRadius = Math.min(radius * scale, drawW / 2, drawH / 2)

    canvas.width = outW
    canvas.height = outH

    // 背景色
    ctx.fillStyle = color
    ctx.fillRect(0, 0, outW, outH)

    // 圆角裁剪后画原图
    onStage('正在合成边框…', 66)
    ctx.save()
    if (outRadius > 0) {
      roundRectPath(ctx, pad, pad, drawW, drawH, outRadius)
      ctx.clip()
    }
    ctx.drawImage(img, 0, 0, naturalW, naturalH, pad, pad, drawW, drawH)
    ctx.restore()

    onStage('正在导出图片…', 88)
    const tempFilePath = await canvasUtil.exportTempFile({
      page: page,
      canvas: canvas,
      width: outW,
      height: outH,
      fileType: 'jpg',
      quality: CFG.quality
    })
    const size = await fileUtil.getFileSize(tempFilePath)

    return {
      ok: true,
      code: 'OK',
      msg: '',
      tempFilePath: tempFilePath,
      size: size,
      sizeText: util.formatBytes(size),
      width: outW,
      height: outH,
      scaled: Math.abs(scale - 1) > 0.001
    }
  } catch (err) {
    util.warn('[frame] 合成失败', err)
    return { ok: false, code: 'FRAME_FAILED', msg: '生成失败，请重试' }
  } finally {
    if (canvas) canvasUtil.release(canvas)
  }
}

module.exports = {
  apply: apply,
  roundRectPath: roundRectPath
}

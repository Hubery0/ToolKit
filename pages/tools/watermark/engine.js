/**
 * ============================================================================
 *  图片加水印引擎（纯前端 Canvas 2D）—— 工具私有代码
 * ----------------------------------------------------------------------------
 *  两种排布：
 *    single 单个水印：九宫格定位，适合证件照、合同等「标注用途」场景
 *    tile   平铺水印：整张图倾斜重复铺满，适合防盗图、样张保护
 *
 *  为什么用「短边比例」而不是固定像素：同一套参数在小图与大图上观感一致，
 *  用户不需要为不同分辨率的照片反复调字号。
 *
 *  画布取节点 / 加载图片 / 尺寸限制 / 导出都走公共层 utils/canvas.js。
 * ============================================================================
 */
const CFG = require('./config.js')
const util = require('../../../utils/util.js')
const fileUtil = require('../../../utils/file.js')
const canvasUtil = require('../../../utils/canvas.js')

/** 取位置配置（九宫格） */
function getPosition (key) {
  const list = CFG.positions || []
  const found = list.filter(function (p) {
    return p.key === key
  })[0]
  return found || { key: 'bottom-right', row: 2, col: 2 }
}

/** 取颜色配置 */
function getColor (key) {
  const list = CFG.colors || []
  const found = list.filter(function (c) {
    return c.key === key
  })[0]
  return found || list[0]
}

function getOutput (key) {
  const list = CFG.outputs || []
  const found = list.filter(function (o) {
    return o.key === key
  })[0]
  return found || list[0]
}

/**
 * 计算输出尺寸：受「最长边 + 总像素」双重硬限制
 */
function computeOutputSize (width, height) {
  const limited = canvasUtil.limitSize(width, height, CFG.maxSideLength, CFG.maxPixels)
  return { width: limited.width, height: limited.height, scale: limited.scale, scaled: limited.scaled }
}

/**
 * 把水印画到已经绘制好原图的画布上
 * @param {Object} ctx 画布上下文
 * @param {Number} w 画布宽
 * @param {Number} h 画布高
 * @param {Object} opts { text, sizePercent, opacity, color, position, tile }
 */
function drawWatermark (ctx, w, h, opts) {
  // 字号 = 图片短边 × 百分比，保证不同分辨率观感一致
  const fontPx = Math.max(10, Math.round((Math.min(w, h) * opts.sizePercent) / 100))
  const shortSide = Math.min(w, h)

  ctx.save()
  ctx.font = 'bold ' + fontPx + 'px sans-serif'
  ctx.fillStyle = opts.color
  ctx.globalAlpha = util.clamp(opts.opacity, 0.05, 1)

  if (opts.tile) {
    // 平铺：绕中心旋转后按网格重复绘制，用对角线长度保证四角也铺满
    ctx.translate(w / 2, h / 2)
    ctx.rotate(((CFG.tile && CFG.tile.angle) || -30) * Math.PI / 180)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'

    const textWidth = ctx.measureText(opts.text).width
    const stepX = Math.max(textWidth + fontPx * 3, fontPx * 5)
    const stepY = fontPx * 4
    const diagonal = Math.sqrt(w * w + h * h)
    const cols = Math.ceil(diagonal / stepX) + 1
    const rows = Math.ceil(diagonal / stepY) + 1

    for (let r = -rows; r <= rows; r++) {
      for (let c = -cols; c <= cols; c++) {
        ctx.fillText(opts.text, c * stepX, r * stepY)
      }
    }
  } else {
    const pos = getPosition(opts.position)
    const pad = Math.round(shortSide * 0.04)
    ctx.textAlign = pos.col === 0 ? 'left' : pos.col === 1 ? 'center' : 'right'
    ctx.textBaseline = pos.row === 0 ? 'top' : pos.row === 1 ? 'middle' : 'bottom'
    const x = pos.col === 0 ? pad : pos.col === 1 ? w / 2 : w - pad
    const y = pos.row === 0 ? pad : pos.row === 1 ? h / 2 : h - pad
    ctx.fillText(opts.text, x, y)
  }

  ctx.restore()
}

/**
 * 生成带水印的图片
 * @param {Object} opts
 *   page / canvasId / source{path,width,height,size,ext}
 *   text 水印文字
 *   sizePercent 字号（短边百分比）
 *   opacity 透明度 0.05~1
 *   colorKey / position / tile
 *   outputFormat 'jpg' | 'png'，quality 0~100
 *   onStage(stageText, percent)
 * @returns {Promise<{ok, code, msg, tempFilePath, size, width, height, ...}>}
 */
function apply (opts) {
  const options = opts || {}
  const onStage = typeof options.onStage === 'function' ? options.onStage : util.noop
  const text = String(options.text || '').trim()
  const output = getOutput(options.outputFormat)
  const color = getColor(options.colorKey)

  if (!text) {
    return Promise.resolve({ ok: false, code: 'NO_TEXT', msg: '请先输入水印文字' })
  }
  if (!options.source || !options.source.path) {
    return Promise.resolve({ ok: false, code: 'NO_SOURCE', msg: '请先选择图片' })
  }

  let canvasRef = null

  return canvasUtil
    .getNode(options.page, options.canvasId)
    .then(function (ref) {
      canvasRef = ref
      onStage('正在读取图片…', 30)
      return canvasUtil.loadImage(ref.canvas, options.source.path)
    })
    .then(function (img) {
      const naturalWidth = img.width || options.source.width || 1
      const naturalHeight = img.height || options.source.height || 1
      const size = computeOutputSize(naturalWidth, naturalHeight)

      onStage('正在绘制图片…', 55)

      const canvas = canvasRef.canvas
      const ctx = canvasRef.ctx

      // 设置宽高会重置上下文状态，必须在绘制前完成
      canvas.width = size.width
      canvas.height = size.height
      ctx.clearRect(0, 0, size.width, size.height)

      // JPG 不支持透明通道：先铺白底，避免透明区域变黑
      if (output.key === 'jpg') {
        ctx.fillStyle = '#FFFFFF'
        ctx.fillRect(0, 0, size.width, size.height)
      }

      ctx.drawImage(img, 0, 0, naturalWidth, naturalHeight, 0, 0, size.width, size.height)

      onStage('正在加水印…', 75)
      drawWatermark(ctx, size.width, size.height, {
        text: text,
        sizePercent: util.clamp(options.sizePercent || CFG.sizePercent.default, CFG.sizePercent.min, CFG.sizePercent.max),
        opacity: util.clamp(options.opacity || CFG.opacity.default / 100, 0.05, 1),
        color: color.value,
        position: options.position,
        tile: !!options.tile
      })

      onStage('正在导出 ' + output.label + '…', 88)

      return canvasUtil
        .exportTempFile({
          canvas: canvas,
          page: options.page,
          width: size.width,
          height: size.height,
          fileType: output.key,
          quality: util.clamp((options.quality || CFG.defaultQuality) / 100, CFG.minQuality / 100, 1)
        })
        .then(function (tempFilePath) {
          return fileUtil.getFileSize(tempFilePath).then(function (fileSize) {
            onStage('水印已生成', 100)
            return {
              ok: true,
              code: 'OK',
              msg: '',
              tempFilePath: tempFilePath,
              size: fileSize,
              sizeText: util.formatBytes(fileSize),
              width: size.width,
              height: size.height,
              naturalWidth: naturalWidth,
              naturalHeight: naturalHeight,
              scaled: size.scaled,
              format: output.key,
              formatLabel: output.label,
              text: text,
              tiled: !!options.tile
            }
          })
        })
    })
    .catch(function (err) {
      util.warn('[watermark] 生成失败', err)
      const msg = String((err && (err.errMsg || err.message)) || '')
      let code = 'MARK_FAILED'
      let text2 = '生成失败，请重试'
      if (msg.indexOf('CANVAS_NOT_FOUND') > -1 || msg.indexOf('CANVAS_CONTEXT_FAILED') > -1) {
        code = 'CANVAS_NOT_FOUND'
        text2 = '画布初始化失败，请退出重进后重试'
      } else if (msg.indexOf('IMAGE_LOAD_FAILED') > -1) {
        code = 'IMAGE_LOAD_FAILED'
        text2 = '图片读取失败，请重新选择'
      }
      return { ok: false, code: code, msg: text2 }
    })
    .then(function (result) {
      // 无论成败都回收画布显存
      if (canvasRef && canvasRef.canvas) canvasUtil.release(canvasRef.canvas)
      return result
    })
}

module.exports = {
  apply: apply,
  drawWatermark: drawWatermark,
  computeOutputSize: computeOutputSize,
  getColor: getColor,
  getOutput: getOutput,
  getPosition: getPosition,
  colors: CFG.colors,
  positions: CFG.positions,
  outputs: CFG.outputs
}

/**
 * ============================================================================
 *  长图拼接引擎（纯前端 Canvas 2D）—— 工具私有代码
 * ----------------------------------------------------------------------------
 *  流程：加载全部图片 → 算总尺寸（含超限缩放）→ 一次画到画布 → 导出
 *
 *  两个关键点：
 *   1) 画布总高度必须预先算出来再一次性设置，不能边画边扩；
 *      超过平台上限（单边 4096 / 总像素 16.7M）就整体等比缩小，并标记 scaled；
 *   2) 「统一宽度」取所有图里的**最小宽度**做基准 —— 取最大会把小图放大变糊。
 *
 *  画布取节点 / 加载图片 / 导出走公共层 utils/canvas.js。
 * ============================================================================
 */
const CFG = require('./config.js')
const util = require('../../../utils/util.js')
const fileUtil = require('../../../utils/file.js')
const canvasUtil = require('../../../utils/canvas.js')

function getDirection (key) {
  const list = CFG.directions || []
  return (
    list.filter(function (d) {
      return d.key === key
    })[0] || list[0]
  )
}

function getGap (key) {
  const list = CFG.gaps || []
  return (
    list.filter(function (g) {
      return g.key === key
    })[0] || list[0]
  )
}

function getAlign (key) {
  const list = CFG.aligns || []
  return (
    list.filter(function (a) {
      return a.key === key
    })[0] || list[0]
  )
}

function getOutput (key) {
  const list = CFG.outputs || []
  return (
    list.filter(function (o) {
      return o.key === key
    })[0] || list[0]
  )
}

/**
 * 计算拼接布局（纯函数，方便自测）
 * @param {Array} sources [{ width, height }]
 * @param {Object} opts { direction, gap, align }
 * @returns {Object} { totalWidth, totalHeight, scale, scaled, tiles:[{offsetX,offsetY,drawWidth,drawHeight}], canvasWidth, canvasHeight }
 */
function computeLayout (sources, opts) {
  const direction = opts.direction || 'vertical'
  const gap = Math.max(0, opts.gap || 0)
  const align = opts.align || 'width'
  const count = sources.length

  const sizes = sources.map(function (s) {
    return {
      width: Math.max(1, Math.round(s.width || 1)),
      height: Math.max(1, Math.round(s.height || 1))
    }
  })

  let totalWidth = 0
  let totalHeight = 0
  const tiles = []

  if (direction === 'vertical') {
    // 统一宽度：取最小宽度做基准（不放大，避免变糊）
    const targetWidth =
      align === 'width'
        ? sizes.reduce(function (min, s) {
          return Math.min(min, s.width)
        }, Infinity)
        : sizes.reduce(function (max, s) {
          return Math.max(max, s.width)
        }, 1)

    totalWidth = targetWidth
    let y = 0
    sizes.forEach(function (s, i) {
      const drawWidth = align === 'width' ? targetWidth : s.width
      const drawHeight = align === 'width' ? Math.round((s.height * targetWidth) / s.width) : s.height
      tiles.push({
        index: i,
        offsetX: Math.round((targetWidth - drawWidth) / 2),
        offsetY: y,
        drawWidth: drawWidth,
        drawHeight: drawHeight
      })
      y += drawHeight
      if (i < count - 1) y += gap
    })
    totalHeight = y
  } else {
    const targetHeight =
      align === 'width'
        ? sizes.reduce(function (min, s) {
          return Math.min(min, s.height)
        }, Infinity)
        : sizes.reduce(function (max, s) {
          return Math.max(max, s.height)
        }, 1)

    totalHeight = targetHeight
    let x = 0
    sizes.forEach(function (s, i) {
      const drawHeight = align === 'width' ? targetHeight : s.height
      const drawWidth = align === 'width' ? Math.round((s.width * targetHeight) / s.height) : s.width
      tiles.push({
        index: i,
        offsetX: x,
        offsetY: Math.round((targetHeight - drawHeight) / 2),
        drawWidth: drawWidth,
        drawHeight: drawHeight
      })
      x += drawWidth
      if (i < count - 1) x += gap
    })
    totalWidth = x
  }

  // 超限缩放：单边 + 总像素双重约束
  const limited = canvasUtil.limitSize(totalWidth, totalHeight, CFG.maxSideLength, CFG.maxPixels)
  const scale = limited.scale

  return {
    totalWidth: totalWidth,
    totalHeight: totalHeight,
    canvasWidth: limited.width,
    canvasHeight: limited.height,
    scale: scale,
    scaled: limited.scaled,
    tiles: tiles
  }
}

/**
 * 执行拼接
 * @param {Object} opts
 *   page / canvasId
 *   sources [{ path, width, height }]  按数组顺序拼接
 *   direction 'vertical' | 'horizontal'
 *   gapKey / align / outputFormat / quality
 *   onStage(stageText, percent)
 * @returns {Promise<{ok, code, msg, tempFilePath, width, height, scaled, count, ...}>}
 */
function stitch (opts) {
  const options = opts || {}
  const onStage = typeof options.onStage === 'function' ? options.onStage : util.noop
  const sources = options.sources || []
  const direction = getDirection(options.direction)
  const gap = getGap(options.gapKey)
  const align = getAlign(options.align)
  const output = getOutput(options.outputFormat)

  if (sources.length < CFG.minCount) {
    return Promise.resolve({ ok: false, code: 'TOO_FEW', msg: '至少选择 ' + CFG.minCount + ' 张图片才能拼接' })
  }

  const quality = util.clamp((options.quality || CFG.defaultQuality) / 100, CFG.minQuality / 100, 1)
  let canvasRef = null

  return canvasUtil
    .getNode(options.page, options.canvasId)
    .then(function (ref) {
      canvasRef = ref
      onStage('正在读取图片…', 15)

      const images = []
      let chain = Promise.resolve()
      sources.forEach(function (source, i) {
        chain = chain.then(function () {
          onStage('正在读取第 ' + (i + 1) + ' / ' + sources.length + ' 张…', 15 + Math.round((i / sources.length) * 30))
          return canvasUtil.loadImage(ref.canvas, source.path).then(function (img) {
            images.push({
              img: img,
              width: img.width || source.width || 1,
              height: img.height || source.height || 1
            })
          })
        })
      })
      return chain.then(function () {
        return images
      })
    })
    .then(function (images) {
      const layout = computeLayout(
        images.map(function (it) {
          return { width: it.width, height: it.height }
        }),
        { direction: direction.key, gap: gap.value, align: align.key }
      )

      onStage('正在拼接…', 60)

      const canvas = canvasRef.canvas
      const ctx = canvasRef.ctx

      // 画布尺寸必须一次性设置好
      canvas.width = layout.canvasWidth
      canvas.height = layout.canvasHeight
      ctx.clearRect(0, 0, layout.canvasWidth, layout.canvasHeight)

      // 先铺底色：间距与「原始尺寸」模式的留白都靠它
      ctx.fillStyle = CFG.background || '#FFFFFF'
      ctx.fillRect(0, 0, layout.canvasWidth, layout.canvasHeight)

      layout.tiles.forEach(function (tile) {
        const item = images[tile.index]
        ctx.drawImage(
          item.img,
          0,
          0,
          item.width,
          item.height,
          Math.round(tile.offsetX * layout.scale),
          Math.round(tile.offsetY * layout.scale),
          Math.max(1, Math.round(tile.drawWidth * layout.scale)),
          Math.max(1, Math.round(tile.drawHeight * layout.scale))
        )
      })

      onStage('正在导出 ' + output.label + '…', 85)

      return canvasUtil
        .exportTempFile({
          canvas: canvas,
          page: options.page,
          width: layout.canvasWidth,
          height: layout.canvasHeight,
          fileType: output.key,
          quality: quality
        })
        .then(function (tempFilePath) {
          return fileUtil.getFileSize(tempFilePath).then(function (fileSize) {
            onStage('拼接完成', 100)
            return {
              ok: true,
              code: 'OK',
              msg: '',
              tempFilePath: tempFilePath,
              size: fileSize,
              sizeText: util.formatBytes(fileSize),
              width: layout.canvasWidth,
              height: layout.canvasHeight,
              sourceWidth: layout.totalWidth,
              sourceHeight: layout.totalHeight,
              scaled: layout.scaled,
              scalePercent: Math.round(layout.scale * 100),
              count: images.length,
              direction: direction.key,
              directionLabel: direction.label,
              gapLabel: gap.label,
              alignLabel: align.label,
              format: output.key,
              formatLabel: output.label
            }
          })
        })
    })
    .catch(function (err) {
      util.warn('[image-stitch] 拼接失败', err)
      const msg = String((err && (err.errMsg || err.message)) || '')
      let code = 'STITCH_FAILED'
      let text = '拼接失败，请重试'
      if (msg.indexOf('CANVAS_NOT_FOUND') > -1 || msg.indexOf('CANVAS_CONTEXT_FAILED') > -1) {
        code = 'CANVAS_NOT_FOUND'
        text = '画布初始化失败，请退出重进后重试'
      } else if (msg.indexOf('IMAGE_LOAD_FAILED') > -1) {
        code = 'IMAGE_LOAD_FAILED'
        text = '有图片读取失败，请重新选择'
      }
      return { ok: false, code: code, msg: text }
    })
    .then(function (result) {
      if (canvasRef && canvasRef.canvas) canvasUtil.release(canvasRef.canvas)
      return result
    })
}

module.exports = {
  stitch: stitch,
  computeLayout: computeLayout,
  getDirection: getDirection,
  getGap: getGap,
  getAlign: getAlign,
  getOutput: getOutput,
  directions: CFG.directions,
  gaps: CFG.gaps,
  aligns: CFG.aligns,
  outputs: CFG.outputs
}

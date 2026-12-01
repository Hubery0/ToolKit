/**
 * ============================================================================
 *  九宫格切图引擎（纯前端 Canvas 2D）—— 工具私有代码
 * ----------------------------------------------------------------------------
 *  流程：读图 → （可选）居中裁成正方形 → 按 rows×cols 逐块绘制 → 逐块导出临时文件
 *
 *  两个容易做错的地方，这里都处理了：
 *   1) 绘制源坐标必须用「原图像素」，不能用限制后的尺寸 ——
 *      否则图会被放大后再裁，边缘糊掉；
 *   2) 每块都要单独过一次尺寸限制 —— 不然 2×2 切一张上万像素的图，
 *      单块就超过 Canvas 上限，直接闪退。
 *
 *  显存策略：复用同一块离屏画布，切完一块导出一次，不堆 9 块画布。
 * ============================================================================
 */
const CFG = require('./config.js')
const util = require('../../../utils/util.js')
const fileUtil = require('../../../utils/file.js')
const canvasUtil = require('../../../utils/canvas.js')

function getGrid (key) {
  const list = CFG.grids || []
  return (
    list.filter(function (g) {
      return g.key === key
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
 * 计算切图几何信息（全部使用原图像素坐标）
 * @param {Number} naturalWidth 原图宽
 * @param {Number} naturalHeight 原图高
 * @param {Object} grid { rows, cols }
 * @param {Boolean} square 是否先居中裁成正方形
 * @returns {Object} { offsetX, offsetY, baseWidth, baseHeight, tileWidth, tileHeight, rows, cols }
 */
function computeLayout (naturalWidth, naturalHeight, grid, square) {
  const nw = Math.max(1, Math.round(naturalWidth || 1))
  const nh = Math.max(1, Math.round(naturalHeight || 1))

  // 1) 是否裁成正方形：取短边，居中裁
  const baseWidth = square ? Math.min(nw, nh) : nw
  const baseHeight = square ? Math.min(nw, nh) : nh
  const offsetX = Math.round((nw - baseWidth) / 2)
  const offsetY = Math.round((nh - baseHeight) / 2)

  // 2) 逐块尺寸：用 floor 保证每块不超出裁切区域（余数留在最右/最下）
  const tileWidth = Math.max(1, Math.floor(baseWidth / grid.cols))
  const tileHeight = Math.max(1, Math.floor(baseHeight / grid.rows))

  return {
    offsetX: offsetX,
    offsetY: offsetY,
    baseWidth: baseWidth,
    baseHeight: baseHeight,
    tileWidth: tileWidth,
    tileHeight: tileHeight,
    rows: grid.rows,
    cols: grid.cols
  }
}

/**
 * 执行切图
 * @param {Object} opts
 *   page / canvasId / source{path,width,height}
 *   gridKey '3x3' | '2x2' | '3x2'
 *   square 是否先裁正方形
 *   outputFormat 'jpg' | 'png'，quality 0~100
 *   onStage(stageText, percent)
 * @returns {Promise<{ok, code, msg, tiles, ...}>}
 */
function slice (opts) {
  const options = opts || {}
  const onStage = typeof options.onStage === 'function' ? options.onStage : util.noop
  const grid = getGrid(options.gridKey)
  const output = getOutput(options.outputFormat)

  if (!options.source || !options.source.path) {
    return Promise.resolve({ ok: false, code: 'NO_SOURCE', msg: '请先选择图片' })
  }

  const quality = util.clamp((options.quality || CFG.defaultQuality) / 100, CFG.minQuality / 100, 1)
  const total = grid.rows * grid.cols
  let canvasRef = null

  return canvasUtil
    .getNode(options.page, options.canvasId)
    .then(function (ref) {
      canvasRef = ref
      onStage('正在读取图片…', 15)
      return canvasUtil.loadImage(ref.canvas, options.source.path)
    })
    .then(function (img) {
      const naturalWidth = img.width || options.source.width || 1
      const naturalHeight = img.height || options.source.height || 1

      const layout = computeLayout(naturalWidth, naturalHeight, grid, !!options.square)

      // 单块输出尺寸（每块独立受「最长边 + 总像素」限制）
      const tileOut = canvasUtil.limitSize(layout.tileWidth, layout.tileHeight, CFG.maxSideLength, CFG.maxPixels)

      const canvas = canvasRef.canvas
      const ctx = canvasRef.ctx
      const tiles = []

      // 顺序逐块处理：一次只占一块画布的内存
      let chain = Promise.resolve()
      for (let r = 0; r < grid.rows; r++) {
        for (let c = 0; c < grid.cols; c++) {
          ;(function (row, col) {
            const index = row * grid.cols + col
            chain = chain.then(function () {
              onStage(
                '正在切第 ' + (index + 1) + ' / ' + total + ' 块…',
                20 + Math.round(((index + 1) / total) * 70)
              )

              const sourceX = layout.offsetX + col * layout.tileWidth
              const sourceY = layout.offsetY + row * layout.tileHeight

              // 设置宽高会重置上下文，必须在绘制前完成
              canvas.width = tileOut.width
              canvas.height = tileOut.height
              ctx.clearRect(0, 0, tileOut.width, tileOut.height)

              if (output.key === 'jpg') {
                ctx.fillStyle = '#FFFFFF'
                ctx.fillRect(0, 0, tileOut.width, tileOut.height)
              }

              // 源区域用原图像素坐标，输出区域用限制后的尺寸
              ctx.drawImage(
                img,
                sourceX,
                sourceY,
                layout.tileWidth,
                layout.tileHeight,
                0,
                0,
                tileOut.width,
                tileOut.height
              )

              return canvasUtil
                .exportTempFile({
                  canvas: canvas,
                  page: options.page,
                  width: tileOut.width,
                  height: tileOut.height,
                  fileType: output.key,
                  quality: quality
                })
                .then(function (tempFilePath) {
                  return fileUtil.getFileSize(tempFilePath).then(function (size) {
                    tiles.push({
                      path: tempFilePath,
                      index: index,
                      /** 给界面显示的序号（从 1 开始） */
                      no: index + 1,
                      row: row + 1,
                      col: col + 1,
                      width: tileOut.width,
                      height: tileOut.height,
                      size: size,
                      sizeText: util.formatBytes(size)
                    })
                  })
                })
            })
          })(r, c)
        }
      }

      return chain.then(function () {
        onStage('切图完成', 100)
        const totalSize = tiles.reduce(function (sum, t) {
          return sum + (t.size || 0)
        }, 0)
        return {
          ok: true,
          code: 'OK',
          msg: '',
          tiles: tiles,
          count: tiles.length,
          rows: grid.rows,
          cols: grid.cols,
          gridLabel: grid.label,
          square: !!options.square,
          format: output.key,
          formatLabel: output.label,
          tileWidth: tileOut.width,
          tileHeight: tileOut.height,
          scaled: tileOut.scaled,
          dimensionText: tileOut.width + ' × ' + tileOut.height,
          totalSize: totalSize,
          totalSizeText: util.formatBytes(totalSize)
        }
      })
    })
    .catch(function (err) {
      util.warn('[grid-cut] 切图失败', err)
      const msg = String((err && (err.errMsg || err.message)) || '')
      let code = 'CUT_FAILED'
      let text = '切图失败，请重试'
      if (msg.indexOf('CANVAS_NOT_FOUND') > -1 || msg.indexOf('CANVAS_CONTEXT_FAILED') > -1) {
        code = 'CANVAS_NOT_FOUND'
        text = '画布初始化失败，请退出重进后重试'
      } else if (msg.indexOf('IMAGE_LOAD_FAILED') > -1) {
        code = 'IMAGE_LOAD_FAILED'
        text = '图片读取失败，请重新选择'
      }
      return { ok: false, code: code, msg: text }
    })
    .then(function (result) {
      if (canvasRef && canvasRef.canvas) canvasUtil.release(canvasRef.canvas)
      return result
    })
}

module.exports = {
  slice: slice,
  computeLayout: computeLayout,
  getGrid: getGrid,
  getOutput: getOutput,
  grids: CFG.grids,
  outputs: CFG.outputs
}

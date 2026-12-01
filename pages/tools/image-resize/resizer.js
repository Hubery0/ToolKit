/**
 * ============================================================================
 *  图片尺寸调整引擎（纯前端 Canvas 2D）—— 工具私有代码
 * ----------------------------------------------------------------------------
 *  三种缩放方式的核心区别（决定了成品能不能直接用）：
 *
 *   fill（裁剪铺满）  scale = max(目标宽/原宽, 目标高/原高)
 *                     → 图放大到刚好铺满，多出来的部分裁掉。不留白边、不变形
 *                     → 证件照、方图、头像都应该用这个
 *   fit（完整留白）   scale = min(...)
 *                     → 整张图完整放进去，四周留底色。不裁内容但可能有白边
 *   stretch（拉伸）   直接画进目标框
 *                     → 一定铺满，但比例失真
 *
 *  另外：输出画布严格等于用户选的像素尺寸 —— 证件照要求精确像素，差 1px 都可能被系统拒收。
 * ============================================================================
 */
const CFG = require('./config.js')
const util = require('../../../utils/util.js')
const fileUtil = require('../../../utils/file.js')
const canvasUtil = require('../../../utils/canvas.js')

/** 毫米 → 像素（按配置的 dpi） */
function mmToPx (mm, dpi) {
  return Math.round((Number(mm) || 0) / 25.4 * (dpi || CFG.dpi))
}

/** 像素 → 毫米 */
function pxToMm (px, dpi) {
  return Math.round((Number(px) || 0) / (dpi || CFG.dpi) * 25.4 * 10) / 10
}

function getPreset (key) {
  const list = CFG.presets || []
  return (
    list.filter(function (p) {
      return p.key === key
    })[0] || list[0]
  )
}

function getMode (key) {
  const list = CFG.modes || []
  return (
    list.filter(function (m) {
      return m.key === key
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
 * 计算绘制几何：源图裁哪一块、画到目标框的哪里
 * 纯函数，方便自测（这是本工具最容易算错的地方）
 * @param {Number} srcW 源图宽
 * @param {Number} srcH 源图高
 * @param {Number} dstW 目标宽
 * @param {Number} dstH 目标高
 * @param {String} mode fill | fit | stretch
 * @returns {{sx,sy,sw,sh,dx,dy,dw,dh}}
 */
function computeDrawBox (srcW, srcH, dstW, dstH, mode) {
  const sw = Math.max(1, Math.round(srcW || 1))
  const sh = Math.max(1, Math.round(srcH || 1))
  const dw = Math.max(1, Math.round(dstW || 1))
  const dh = Math.max(1, Math.round(dstH || 1))

  if (mode === 'stretch') {
    return { sx: 0, sy: 0, sw: sw, sh: sh, dx: 0, dy: 0, dw: dw, dh: dh }
  }

  const cover = mode !== 'fit'
  const scale = cover ? Math.max(dw / sw, dh / sh) : Math.min(dw / sw, dh / sh)

  // 源图上要取的区域
  const takeW = Math.min(sw, Math.round(dw / scale))
  const takeH = Math.min(sh, Math.round(dh / scale))
  const sx = Math.round((sw - takeW) / 2)
  const sy = Math.round((sh - takeH) / 2)

  // 画到目标框里的区域
  const drawW = Math.round(takeW * scale)
  const drawH = Math.round(takeH * scale)
  const dx = Math.round((dw - drawW) / 2)
  const dy = Math.round((dh - drawH) / 2)

  return { sx: sx, sy: sy, sw: takeW, sh: takeH, dx: dx, dy: dy, dw: drawW, dh: drawH }
}

/**
 * 解析用户设定的目标像素尺寸
 * @param {Object} opts { presetKey, customWidth, customHeight, unit }
 * @returns {{width, height, mm:[w,h]|null, label}}
 */
function resolveTargetSize (opts) {
  const options = opts || {}
  const preset = getPreset(options.presetKey)

  if (preset.key === 'custom') {
    const unit = options.unit === 'mm' ? 'mm' : 'px'
    const rawW = Number(options.customWidth) || CFG.custom.defaultWidth
    const rawH = Number(options.customHeight) || CFG.custom.defaultHeight
    const toPx = unit === 'mm' ? mmToPx : function (v) {
      return Math.round(v)
    }
    const width = util.clamp(toPx(rawW), CFG.custom.min, CFG.custom.max)
    const height = util.clamp(toPx(rawH), CFG.custom.min, CFG.custom.max)
    return {
      width: width,
      height: height,
      mm: unit === 'mm' ? [rawW, rawH] : [pxToMm(width), pxToMm(height)],
      label: '自定义'
    }
  }

  return {
    width: preset.px[0],
    height: preset.px[1],
    mm: preset.mm || null,
    label: preset.label
  }
}

/**
 * 执行尺寸调整
 * @param {Object} opts
 *   page / canvasId / source{path,width,height}
 *   presetKey / customWidth / customHeight / unit
 *   mode 'fill' | 'fit' | 'stretch'
 *   outputFormat 'jpg' | 'png'，quality 0~100
 *   onStage(stageText, percent)
 * @returns {Promise<{ok, code, msg, tempFilePath, width, height, ...}>}
 */
function resize (opts) {
  const options = opts || {}
  const onStage = typeof options.onStage === 'function' ? options.onStage : util.noop
  const output = getOutput(options.outputFormat)
  const mode = getMode(options.mode)

  if (!options.source || !options.source.path) {
    return Promise.resolve({ ok: false, code: 'NO_SOURCE', msg: '请先选择图片' })
  }

  const target = resolveTargetSize(options)

  // 目标像素受平台上限约束（超大自定义尺寸会撑爆画布）
  const limited = canvasUtil.limitSize(target.width, target.height, CFG.maxSideLength, CFG.maxPixels)
  const outW = limited.width
  const outH = limited.height

  const quality = util.clamp((options.quality || CFG.defaultQuality) / 100, CFG.minQuality / 100, 1)
  let canvasRef = null

  return canvasUtil
    .getNode(options.page, options.canvasId)
    .then(function (ref) {
      canvasRef = ref
      onStage('正在读取图片…', 25)
      return canvasUtil.loadImage(ref.canvas, options.source.path)
    })
    .then(function (img) {
      const naturalWidth = img.width || options.source.width || 1
      const naturalHeight = img.height || options.source.height || 1

      const box = computeDrawBox(naturalWidth, naturalHeight, outW, outH, mode.key)

      onStage('正在调整尺寸…', 60)

      const canvas = canvasRef.canvas
      const ctx = canvasRef.ctx

      // 画布严格等于目标像素：证件照差 1px 都可能被系统拒收
      canvas.width = outW
      canvas.height = outH
      ctx.clearRect(0, 0, outW, outH)

      // 留白模式或 JPG（无透明通道）先铺底色
      if (mode.key === 'fit' || output.key === 'jpg') {
        ctx.fillStyle = CFG.background || '#FFFFFF'
        ctx.fillRect(0, 0, outW, outH)
      }

      ctx.drawImage(
        img,
        box.sx,
        box.sy,
        box.sw,
        box.sh,
        box.dx,
        box.dy,
        box.dw,
        box.dh
      )

      onStage('正在导出 ' + output.label + '…', 85)

      return canvasUtil
        .exportTempFile({
          canvas: canvas,
          page: options.page,
          width: outW,
          height: outH,
          fileType: output.key,
          quality: quality
        })
        .then(function (tempFilePath) {
          return fileUtil.getFileSize(tempFilePath).then(function (fileSize) {
            onStage('尺寸调整完成', 100)
            return {
              ok: true,
              code: 'OK',
              msg: '',
              tempFilePath: tempFilePath,
              size: fileSize,
              sizeText: util.formatBytes(fileSize),
              width: outW,
              height: outH,
              naturalWidth: naturalWidth,
              naturalHeight: naturalHeight,
              /** 目标尺寸的毫米读数（证件照场景的必要信息） */
              mm: limited.scaled ? null : target.mm,
              cropped: mode.key === 'fill' && (box.sw < naturalWidth || box.sh < naturalHeight),
              modeKey: mode.key,
              modeLabel: mode.label,
              presetLabel: target.label,
              format: output.key,
              formatLabel: output.label
            }
          })
        })
    })
    .catch(function (err) {
      util.warn('[image-resize] 调整失败', err)
      const msg = String((err && (err.errMsg || err.message)) || '')
      let code = 'RESIZE_FAILED'
      let text = '调整失败，请重试'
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
  resize: resize,
  computeDrawBox: computeDrawBox,
  resolveTargetSize: resolveTargetSize,
  mmToPx: mmToPx,
  pxToMm: pxToMm,
  getPreset: getPreset,
  getMode: getMode,
  getOutput: getOutput,
  presets: CFG.presets,
  modes: CFG.modes,
  outputs: CFG.outputs,
  dpi: CFG.dpi
}

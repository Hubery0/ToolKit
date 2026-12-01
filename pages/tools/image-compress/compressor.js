/**
 * ============================================================================
 *  图片压缩引擎（纯前端 Canvas 2D）—— 工具私有代码
 * ----------------------------------------------------------------------------
 *  三种压缩策略：
 *    smart   智能压缩：限制最长边 + 固定质量，日常分享的稳妥默认值
 *    quality 画质优先：用户手动指定质量百分比
 *    target  目标体积：二分逼近（JPG 调质量 / PNG 调尺寸），压到指定大小以内
 *
 *  原理说明：
 *    JPG 有损 → 相同尺寸下「质量」与体积强相关，可二分质量逼近目标体积；
 *    PNG 无损 → 质量参数无效，只能通过缩小像素尺寸来减小体积。
 *
 *  临时文件管理：二分过程中会产生多个临时文件，仅保留最终结果，
 *                其余立即 unlink 回收，避免占用小程序临时存储。
 * ============================================================================
 */
const CFG = require('./config.js')
const util = require('../../../utils/util.js')
const fileUtil = require('../../../utils/file.js')
const canvasUtil = require('../../../utils/canvas.js')

/* ============================ 基础能力 ============================ */

/** 获取 canvas 节点（type="2d"）—— 公共能力（含取不到节点时重试一次） */
function getCanvasNode (page, selector) {
  return canvasUtil.getNode(page, selector)
}

/** 加载图片到 canvas —— 公共能力 */
function loadImage (canvas, src) {
  return canvasUtil.loadImage(canvas, src)
}

/** 导出 canvas 为临时文件，返回 { path, size } */
function exportCanvas (page, canvas, width, height, fileType, quality) {
  return canvasUtil
    .exportTempFile({
      canvas: canvas,
      page: page,
      width: width,
      height: height,
      fileType: fileType,
      quality: util.clamp(quality, 0.05, 1)
    })
    .then(function (tempFilePath) {
      return fileUtil.getFileSize(tempFilePath).then(function (size) {
        return { path: tempFilePath, size: size }
      })
    })
}

/** 删除临时文件（回收中间产物，失败忽略） */
function safeUnlink (filePath) {
  if (!filePath) return
  try {
    wx.getFileSystemManager().unlink({ filePath: filePath, success: util.noop, fail: util.noop })
  } catch (e) {
    /* 忽略 */
  }
}

/* ============================ 尺寸与格式 ============================ */

/**
 * 按「最长边 + 总像素」双重硬限制等比缩放
 * @returns {{width:Number, height:Number, scale:Number, scaled:Boolean}}
 */
function limitSize (width, height, maxSide, maxPixels) {
  const w = Math.max(1, Math.round(width || 1))
  const h = Math.max(1, Math.round(height || 1))
  let scale = 1

  if (maxSide > 0 && Math.max(w, h) > maxSide) {
    scale = maxSide / Math.max(w, h)
  }
  let outW = Math.round(w * scale)
  let outH = Math.round(h * scale)

  const pixels = outW * outH
  if (maxPixels > 0 && pixels > maxPixels) {
    const s = Math.sqrt(maxPixels / pixels)
    // 使用 floor 而非 round：保证缩放后像素数一定不超过上限
    outW = Math.max(1, Math.floor(outW * s))
    outH = Math.max(1, Math.floor(outH * s))
    scale = scale * s
  }

  return {
    width: outW,
    height: outH,
    scale: scale,
    scaled: Math.abs(scale - 1) > 0.001
  }
}

/** 解析输出格式：origin = PNG 保持 PNG、其余统一 JPG（WEBP 无法在端内编码） */
function resolveOutputFormat (sourceExt, outputFormat) {
  if (outputFormat === 'jpg') return 'jpg'
  return String(sourceExt || '').toLowerCase() === 'png' ? 'png' : 'jpg'
}

/** 绘制到画布（设置宽高会重置上下文，故每次重画都要重新填底色） */
function draw (canvas, ctx, img, srcW, srcH, outW, outH, background) {
  canvas.width = outW
  canvas.height = outH
  ctx.clearRect(0, 0, outW, outH)
  if (background) {
    ctx.fillStyle = background
    ctx.fillRect(0, 0, outW, outH)
  }
  ctx.drawImage(img, 0, 0, srcW, srcH, 0, 0, outW, outH)
}

/* ============================ 目标体积：二分逼近 ============================ */

/**
 * JPG 场景：画布只绘制一次，反复调整质量导出，二分逼近目标体积
 * @returns {{best:Object|null, last:Object, rounds:Number, reached:Boolean, quality:Number}}
 */
async function searchByQuality (page, canvas, base, targetBytes, onStage) {
  const tcfg = CFG.target
  const maxRounds = tcfg.maxRounds

  // 先以最高质量试一次：若已达标则完全不需要损失画质
  const first = await exportCanvas(page, canvas, base.width, base.height, 'jpg', 1)
  let rounds = 1
  if (first.size <= targetBytes) {
    onStage('原图已小于目标体积，直接输出', 95)
    return { best: first, last: first, rounds: rounds, reached: true, quality: 1 }
  }

  let lo = tcfg.minQuality
  let hi = 1
  let best = null
  let bestQuality = 0
  let last = first
  let lastQuality = 1

  while (rounds < maxRounds && hi - lo > tcfg.tolerance) {
    const mid = (lo + hi) / 2
    const out = await exportCanvas(page, canvas, base.width, base.height, 'jpg', mid)
    rounds++
    onStage('正在逼近目标体积…（第 ' + rounds + ' 次尝试）', Math.min(94, 55 + rounds * 6))

    if (out.size <= targetBytes) {
      // 达标：替换掉之前的最优解
      if (best && best.path !== out.path) safeUnlink(best.path)
      if (last && last !== first && last.path !== out.path) {
        safeUnlink(last.path)
        last = null
      }
      best = out
      bestQuality = mid
      lo = mid
    } else {
      // 未达标：保留为「最接近的结果」候选，回收上一个同类候选
      if (last && last !== first && last.path !== out.path) safeUnlink(last.path)
      last = out
      lastQuality = mid
      hi = mid
    }
  }

  if (best) {
    if (last && last.path !== best.path) safeUnlink(last.path)
    if (first.path !== best.path) safeUnlink(first.path)
    return { best: best, last: best, rounds: rounds, reached: true, quality: bestQuality }
  }

  // 即使压到最低质量仍未达标：返回最接近的结果，并如实标记未达标
  if (first.path !== last.path) safeUnlink(first.path)
  return { best: null, last: last, rounds: rounds, reached: false, quality: lastQuality }
}

/**
 * PNG 场景：无损格式无法靠质量压缩，改为二分像素尺寸
 * @returns {{best:Object|null, last:Object, rounds:Number, reached:Boolean, size:Object}}
 */
async function searchByScale (page, canvas, ctx, img, naturalW, naturalH, targetBytes, background, onStage) {
  const tcfg = CFG.target
  const maxRounds = tcfg.maxRounds

  const base = limitSize(naturalW, naturalH, CFG.maxSideLength, CFG.maxPixels)

  draw(canvas, ctx, img, naturalW, naturalH, base.width, base.height, background)
  const first = await exportCanvas(page, canvas, base.width, base.height, 'png')
  let rounds = 1
  if (first.size <= targetBytes) {
    onStage('原图已小于目标体积，直接输出', 95)
    return {
      best: first,
      last: first,
      rounds: rounds,
      reached: true,
      size: { width: base.width, height: base.height, scaled: base.scaled }
    }
  }

  let lo = tcfg.minScale
  let hi = 1
  let best = null
  let bestSize = null
  let last = first
  let lastSize = { width: base.width, height: base.height, scaled: true }

  while (rounds < maxRounds && hi - lo > tcfg.tolerance) {
    const mid = (lo + hi) / 2
    const w = Math.max(16, Math.round(base.width * mid))
    const h = Math.max(16, Math.round(base.height * mid))

    draw(canvas, ctx, img, naturalW, naturalH, w, h, background)
    const out = await exportCanvas(page, canvas, w, h, 'png')
    rounds++
    onStage('正在逼近目标体积…（第 ' + rounds + ' 次尝试）', Math.min(94, 55 + rounds * 6))

    const sizeInfo = { width: w, height: h, scaled: true }
    if (out.size <= targetBytes) {
      if (best && best.path !== out.path) safeUnlink(best.path)
      if (last && last !== first && last.path !== out.path) {
        safeUnlink(last.path)
        last = null
      }
      best = out
      bestSize = sizeInfo
      lo = mid
    } else {
      if (last && last !== first && last.path !== out.path) safeUnlink(last.path)
      last = out
      lastSize = sizeInfo
      hi = mid
    }
  }

  if (best) {
    if (last && last.path !== best.path) safeUnlink(last.path)
    if (first.path !== best.path) safeUnlink(first.path)
    return { best: best, last: best, rounds: rounds, reached: true, size: bestSize }
  }

  if (first.path !== last.path) safeUnlink(first.path)
  return { best: null, last: last, rounds: rounds, reached: false, size: lastSize }
}

/* ============================ 对外主入口 ============================ */

/**
 * 压缩图片
 * @param {Object} opts
 *   page         页面实例
 *   canvasId     canvas 选择器，默认 '#compressCanvas'
 *   source       { path, ext, size, width, height }
 *   mode         smart | quality | target
 *   quality      0.05 ~ 1（quality 模式使用）
 *   targetKB     目标体积 KB（target 模式使用）
 *   outputFormat origin | jpg
 *   onStage      (stageText, percent) => void
 * @returns {Promise<Object>}
 */
async function compress (opts) {
  const options = opts || {}
  const onStage = typeof options.onStage === 'function' ? options.onStage : util.noop
  const source = options.source
  const mode = options.mode || CFG.defaultMode
  const outputFormat = options.outputFormat || CFG.defaultOutputFormat

  if (!source || !source.path) {
    return { ok: false, code: 'NO_SOURCE', msg: '请先选择图片' }
  }

  const outFormat = resolveOutputFormat(source.ext, outputFormat)
  const background = outFormat === 'jpg' ? CFG.jpgBackground : ''

  let ref = null
  try {
    onStage('正在准备画布…', 8)
    ref = await getCanvasNode(options.page, options.canvasId || '#compressCanvas')
  } catch (err) {
    util.warn('[compressor] 画布获取失败', err)
    return { ok: false, code: 'CANVAS_NOT_FOUND', msg: '画布初始化失败，请退出重进后重试' }
  }

  const canvas = ref.canvas
  const ctx = ref.ctx

  let img = null
  try {
    onStage('正在读取图片…', 20)
    img = await loadImage(canvas, source.path)
  } catch (err) {
    util.warn('[compressor] 图片读取失败', err)
    return { ok: false, code: 'IMAGE_LOAD_FAILED', msg: '图片读取失败，可能格式不受支持或文件已损坏' }
  }

  const naturalW = img.width || source.width || 1
  const naturalH = img.height || source.height || 1

  try {
    /* ---------------- 模式 1：智能压缩 ---------------- */
    if (mode === 'smart') {
      const base = limitSize(naturalW, naturalH, CFG.smart.maxSideLength, CFG.maxPixels)
      onStage('正在压缩…', 60)
      draw(canvas, ctx, img, naturalW, naturalH, base.width, base.height, background)
      const out = await exportCanvas(options.page, canvas, base.width, base.height, outFormat, CFG.smart.quality)
      return buildResult(out, base, outFormat, CFG.smart.quality, 1, true, mode)
    }

    /* ---------------- 模式 2：画质优先 ---------------- */
    if (mode === 'quality') {
      const base = limitSize(naturalW, naturalH, CFG.maxSideLength, CFG.maxPixels)
      const quality = util.clamp(
        typeof options.quality === 'number' ? options.quality : CFG.quality.default / 100,
        0.05,
        1
      )
      onStage('正在压缩…', 60)
      draw(canvas, ctx, img, naturalW, naturalH, base.width, base.height, background)
      const out = await exportCanvas(options.page, canvas, base.width, base.height, outFormat, quality)
      const result = buildResult(out, base, outFormat, quality, 1, true, mode)
      result.qualityIgnored = outFormat === 'png'
      return result
    }

    /* ---------------- 模式 3：目标体积 ---------------- */
    if (mode === 'target') {
      const targetKB = util.clamp(
        options.targetKB || CFG.target.defaultKB,
        CFG.target.minKB,
        CFG.target.maxKB
      )
      const targetBytes = targetKB * 1024
      onStage('正在分析原图…', 35)

      if (outFormat === 'jpg') {
        const base = limitSize(naturalW, naturalH, CFG.maxSideLength, CFG.maxPixels)
        draw(canvas, ctx, img, naturalW, naturalH, base.width, base.height, background)
        const search = await searchByQuality(options.page, canvas, base, targetBytes, onStage)
        const result = buildResult(search.last, base, outFormat, search.quality, search.rounds, search.reached, mode)
        result.targetKB = targetKB
        return result
      }

      // PNG：只能靠缩小尺寸逼近
      const search = await searchByScale(
        options.page,
        canvas,
        ctx,
        img,
        naturalW,
        naturalH,
        targetBytes,
        background,
        onStage
      )
      const result = buildResult(
        search.last,
        search.size || { width: naturalW, height: naturalH, scaled: true },
        outFormat,
        1,
        search.rounds,
        search.reached,
        mode
      )
      result.targetKB = targetKB
      result.qualityIgnored = true
      return result
    }

    return { ok: false, code: 'BAD_MODE', msg: '不支持的压缩模式：' + mode }
  } catch (err) {
    util.warn('[compressor] 压缩失败', err)
    const msg = String((err && (err.errMsg || err.message)) || '')
    if (msg.indexOf('exceed') > -1) {
      return { ok: false, code: 'SIZE_EXCEED', msg: '图片尺寸过大，请尝试更小的目标尺寸' }
    }
    return { ok: false, code: 'COMPRESS_FAILED', msg: '压缩失败，请重试' }
  } finally {
    // 回收画布显存
    try {
      canvas.width = 1
      canvas.height = 1
    } catch (e) {
      /* 忽略 */
    }
  }
}

/** 统一组装返回结构 */
function buildResult (out, size, format, quality, rounds, reachedTarget, mode) {
  return {
    ok: true,
    code: 'OK',
    msg: '',
    tempFilePath: out.path,
    size: out.size,
    sizeText: util.formatBytes(out.size),
    width: size.width,
    height: size.height,
    scaled: !!size.scaled,
    format: format,
    quality: quality,
    qualityText: format === 'png' ? '无损' : Math.round(quality * 100) + '%',
    rounds: rounds,
    reachedTarget: !!reachedTarget,
    mode: mode
  }
}

module.exports = {
  compress: compress,
  limitSize: limitSize,
  resolveOutputFormat: resolveOutputFormat,
  modes: CFG.modes
}

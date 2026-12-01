/**
 * ============================================================================
 *  图片格式转换引擎（纯前端 Canvas 2D，无后端算力）
 *  —— 属于「单工具业务代码」，与本工具页面放在同一目录，完全解耦。
 * ----------------------------------------------------------------------------
 *  当前能做的（全部本机产出，零服务器）：
 *    JPG ⇄ PNG              ✅ 原生导出（wx.canvasToTempFilePath 的 fileType 只有 jpg / png）
 *    任意 → BMP             ✅ 读画布像素，纯 JS 打包 24 位 BMP
 *    任意 → ICO             ✅ 先出 PNG，再纯 JS 塞进 ICO 容器
 *    WEBP → JPG / PNG       ✅ 能读（系统解码 WEBP），只是不能"写出" WEBP
 *
 *  当前不能做的（因此格式列表里不提供）：
 *    任意 → WEBP / AVIF / HEIC  ❌ 小程序没有这些编码器，必须走后端；
 *                                  没有服务器时不挂这个选项，避免"选了必定失败"
 * ============================================================================
 */
const CFG = require('./config.js') // 工具私有配置（放在本目录内，公共配置零改动）
const util = require('../../../utils/util.js')
const fileUtil = require('../../../utils/file.js')
const canvasUtil = require('../../../utils/canvas.js')
const encoder = require('./encoder.js')

/** 获取格式配置 */
function getFormat (key) {
  const list = CFG.formats || []
  return (
    list.filter(function (f) {
      return f.key === key
    })[0] || null
  )
}

/**
 * 该格式能否「本机直接产出」（原生导出 或 JS 打包）
 *
 * 返回 false 说明必须走后端编码器 —— 当前格式列表里没有这种格式
 * （WEBP 已移除），但判断逻辑与下方的 NEED_BACKEND 分支都保留着，
 * 将来接入后端并把 WEBP 加回配置即可生效，引擎不用改。
 */
function isDirectFormat (key) {
  const fmt = getFormat(key)
  return !!(fmt && (fmt.native || fmt.jsEncode))
}

/** 兼容旧调用名：是否由微信 Canvas 原生导出 */
function isNativeFormat (key) {
  const fmt = getFormat(key)
  return !!(fmt && fmt.native)
}

/** 是否支持透明通道（决定要不要先铺底色） */
function startsWithAlpha (key) {
  const fmt = getFormat(key)
  return !!(fmt && fmt.supportsAlpha)
}

/**
 * 计算输出尺寸
 * 始终受「最大边」与「最大像素」硬限制约束，防止超大图导致 Canvas 内存溢出闪退
 * @param {Number} width
 * @param {Number} height
 * @param {Boolean} keepOriginalSize 是否尽量保持原始尺寸
 */
function computeOutputSize (width, height, keepOriginalSize) {
  const w = Math.max(1, Math.round(width || 1))
  const h = Math.max(1, Math.round(height || 1))

  const maxSide = CFG.maxSideLength
  const maxPixels = CFG.maxPixels

  let scale = 1
  if (Math.max(w, h) > maxSide && !keepOriginalSize) {
    scale = maxSide / Math.max(w, h)
  }
  let outW = Math.round(w * scale)
  let outH = Math.round(h * scale)

  let pixels = outW * outH
  if (pixels > maxPixels) {
    const s = Math.sqrt(maxPixels / pixels)
    // 使用 floor 而非 round：保证缩放后像素数一定不超过上限
    outW = Math.max(1, Math.floor(outW * s))
    outH = Math.max(1, Math.floor(outH * s))
    scale = scale * s
  }

  return {
    width: outW,
    height: outH,
    scaled: Math.abs(scale - 1) > 0.001,
    scale: scale
  }
}

/**
 * 获取 canvas 节点（type="2d"）—— 直接用公共能力（含取不到节点时重试一次）
 */
function getCanvasNode (page, selector) {
  return canvasUtil.getNode(page, selector)
}

/**
 * 加载图片到 canvas —— 公共能力
 */
function loadImage (canvas, src) {
  return canvasUtil.loadImage(canvas, src)
}

/**
 * 导出 canvas 为临时文件 —— 公共能力
 * @param {Object} opts { canvas, page, width, height, fileType, quality }
 */
function canvasToTempFile (opts) {
  return canvasUtil.exportTempFile({
    canvas: opts.canvas,
    page: opts.page,
    width: opts.width,
    height: opts.height,
    fileType: opts.fileType,
    quality: typeof opts.quality === 'number' ? opts.quality : CFG.defaultQuality
  })
}

/**
 * BMP / ICO：Canvas 出像素或 PNG，再由纯 JS 打包成目标容器
 * @param {Object} fmt 格式配置
 * @param {Object} info { canvas, ctx, page, width, height }
 * @returns {Promise<String>} 本地产出的文件路径
 */
function encodeByJs (fmt, info) {
  const stamp = Date.now()

  if (fmt.key === 'bmp') {
    // 直接读画布像素，按 24 位 BMP 打包
    const imageData = info.ctx.getImageData(0, 0, info.width, info.height)
    const buffer = encoder.encodeBmp({
      data: imageData.data,
      width: imageData.width,
      height: imageData.height
    })
    return fileUtil.writeFile(wx.env.USER_DATA_PATH + '/toolkit_' + stamp + '.bmp', buffer)
  }

  // ICO：先导出一张 PNG，再把 PNG 作为负载内嵌进 ICO 容器
  return canvasToTempFile({
    canvas: info.canvas,
    page: info.page,
    width: info.width,
    height: info.height,
    fileType: 'png'
  }).then(function (pngPath) {
    return fileUtil.readFile(pngPath).then(function (pngBuffer) {
      const buffer = encoder.wrapIco(pngBuffer, info.width, info.height)
      return fileUtil.writeFile(wx.env.USER_DATA_PATH + '/toolkit_' + stamp + '.ico', buffer)
    })
  })
}

/**
 * 核心：转换图片
 * @param {Object} opts
 *   page              页面/组件实例（用于 createSelectorQuery）
 *   canvasId          canvas 选择器，如 '#convertCanvas'
 *   source            { path, width, height, size, ext }
 *   targetFormat      'jpg' | 'png' | 'bmp' | 'ico'（当前可用的四种，全部本机产出）
 *   quality           0.1 ~ 1（仅对有损编码有效）
 *   keepOriginalSize  是否尽量保持原始尺寸
 *   onStage           (stageText, percent) => void 进度回调
 * @returns {Promise<{ok:Boolean, code:String, msg:String, ...}>}
 */
function convert (opts) {
  const options = opts || {}
  const onStage = typeof options.onStage === 'function' ? options.onStage : util.noop
  const targetFormat = String(options.targetFormat || CFG.defaultFormat).toLowerCase()
  const fmt = getFormat(targetFormat)

  if (!fmt) {
    return Promise.resolve({ ok: false, code: 'BAD_FORMAT', msg: '不支持的目标格式：' + targetFormat })
  }
  if (!isDirectFormat(targetFormat)) {
    // 预留分支：当前没有这种格式（WEBP 已下线），接上后端编码器后即可生效
    return Promise.resolve({
      ok: false,
      code: 'NEED_BACKEND',
      msg: fmt.label + ' 的编码需要云端转换服务，本机做不到'
    })
  }
  if (!options.source || !options.source.path) {
    return Promise.resolve({ ok: false, code: 'NO_SOURCE', msg: '请先选择图片' })
  }

  let canvasRef = null

  onStage('正在准备画布…', 10)

  return getCanvasNode(options.page, options.canvasId || '#convertCanvas')
    .then(function (ref) {
      canvasRef = ref
      onStage('正在读取图片…', 30)
      return loadImage(ref.canvas, options.source.path)
    })
    .then(function (img) {
      // 以图片解码后的实际尺寸为准（不同平台对 EXIF 方向的处理不同，见 README 说明）
      const naturalWidth = img.width || options.source.width || 1
      const naturalHeight = img.height || options.source.height || 1

      const size = computeOutputSize(naturalWidth, naturalHeight, !!options.keepOriginalSize)

      onStage('正在绘制图片…', 55)

      const canvas = canvasRef.canvas
      const ctx = canvasRef.ctx

      // 注意：设置宽高会重置画布上下文状态，必须在绘制前完成
      canvas.width = size.width
      canvas.height = size.height
      ctx.clearRect(0, 0, size.width, size.height)

      // JPG 无透明通道：先铺底色，避免透明区域变黑
      if (!fmt.supportsAlpha) {
        ctx.fillStyle = CFG.jpgBackground || '#FFFFFF'
        ctx.fillRect(0, 0, size.width, size.height)
      }

      ctx.drawImage(img, 0, 0, naturalWidth, naturalHeight, 0, 0, size.width, size.height)

      onStage('正在导出 ' + fmt.label + '…', 80)

      const quality = util.clamp(
        typeof options.quality === 'number' ? options.quality : CFG.defaultQuality,
        CFG.minQuality,
        1
      )

      // ---------- 需要 JS 打包的容器（BMP / ICO）：先出像素或 PNG，再自己封容器 ----------
      if (fmt.jsEncode) {
        return encodeByJs(fmt, {
          canvas: canvas,
          ctx: ctx,
          page: options.page,
          width: size.width,
          height: size.height
        }).then(function (tempFilePath) {
          return {
            tempFilePath: tempFilePath,
            size: size,
            naturalWidth: naturalWidth,
            naturalHeight: naturalHeight,
            quality: 1,
            jsEncoded: true
          }
        })
      }

      // ---------- 原生导出（JPG / PNG）与后端通道（WEBP） ----------
      return canvasToTempFile({
        canvas: canvas,
        page: options.page,
        width: size.width,
        height: size.height,
        fileType: fmt.key === 'jpg' ? 'jpg' : fmt.key,
        quality: quality
      }).then(function (tempFilePath) {
        return { tempFilePath: tempFilePath, size: size, naturalWidth: naturalWidth, naturalHeight: naturalHeight, quality: quality }
      })
    })
    .then(function (res) {
      onStage('正在读取结果…', 92)
      return fileUtil.getFileSize(res.tempFilePath).then(function (fileSize) {
        onStage('转换完成', 100)
        return {
          ok: true,
          code: 'OK',
          msg: '',
          tempFilePath: res.tempFilePath,
          width: res.size.width,
          height: res.size.height,
          scaled: res.size.scaled,
          naturalWidth: res.naturalWidth,
          naturalHeight: res.naturalHeight,
          size: fileSize,
          sizeText: util.formatBytes(fileSize),
          format: targetFormat,
          quality: res.quality,
          /** 是否由本工具纯 JS 打包（BMP / ICO）—— 页面据此显示「无损打包」 */
          jsEncoded: !!res.jsEncoded,
          fromBackend: !!res.fromBackend
        }
      })
    })
    .catch(function (err) {
      util.warn('[converter] 转换失败', err)
      const msg = String((err && (err.errMsg || err.message)) || '')
      let code = 'CONVERT_FAILED'
      let text = '转换失败，请重试'
      if (msg.indexOf('CANVAS_NOT_FOUND') > -1) {
        code = 'CANVAS_NOT_FOUND'
        text = '画布初始化失败，请退出重进后重试'
      } else if (msg.indexOf('IMAGE_LOAD_FAILED') > -1) {
        code = 'IMAGE_LOAD_FAILED'
        text = '图片读取失败，可能格式不受支持或文件已损坏'
      } else if (msg.indexOf('exceed') > -1 || msg.indexOf('size') > -1) {
        code = 'SIZE_EXCEED'
        text = '图片尺寸过大，请关闭「保持原始尺寸」后重试'
      }
      return { ok: false, code: code, msg: text }
    })
    .then(function (result) {
      // 回收画布显存，避免连续转换导致内存增长
      if (canvasRef && canvasRef.canvas) {
        try {
          canvasRef.canvas.width = 1
          canvasRef.canvas.height = 1
        } catch (e) {
          /* 忽略 */
        }
      }
      return result
    })
}

module.exports = {
  getFormat: getFormat,
  isNativeFormat: isNativeFormat,
  isDirectFormat: isDirectFormat,
  computeOutputSize: computeOutputSize,
  convert: convert,
  formats: CFG.formats
}

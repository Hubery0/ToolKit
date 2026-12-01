/**
 * ============================================================================
 *  工具：图片格式转换（JPG / PNG / BMP / ICO，全部本机产出）
 *  —— 单工具业务代码，目录完全独立，公共底层零改动
 * ----------------------------------------------------------------------------
 *  严格遵循变现闭环：
 *    进入工具 → 校验剩余次数
 *      ├─ 有次数 → 直接转换
 *      └─ 无次数 → 广告解锁弹窗 → 完整看完广告 → 服务端发次数 → 允许转换
 *    → 前端 Canvas 原生转换 → 预览 / 保存相册
 *    → 转换「成功后」才服务端扣减次数（失败不扣费）
 *
 *  次数校验、广告解锁、扣减逻辑全部来自 utils/page.js 公共 Mixin，
 *  本页面只关心「图片转换」这一件事。
 * ============================================================================
 */
const { createToolkitPage } = require('../../../utils/page.js')
const config = require('../../../config.js')
const CFG = require('./config.js') // 工具私有配置（放在本目录内，公共配置零改动）
const util = require('../../../utils/util.js')
const dialog = require('../../../utils/dialog.js')
const fileUtil = require('../../../utils/file.js')
const request = require('../../../utils/request.js')
const converter = require('./converter.js')

const TOOL_ID = 'image-convert'
const CANVAS_ID = '#convertCanvas'

/** 构建格式列表（当前所有格式都是本机产出，所以直接透传配置） */
function buildFormats () {
  return (CFG.formats || []).map(function (f) {
    return Object.assign({}, f, {
      /** 是否本机可直接产出（原生导出 或 纯 JS 打包）—— 语义上不再依赖后端 */
      local: !!f.native || !!f.jsEncode
    })
  })
}

Page(
  createToolkitPage({
    data: {
      toolId: TOOL_ID,

      /* ---- 源文件 ---- */
      source: null,

      /* ---- 目标格式 ---- */
      formats: [],
      targetFormat: CFG.defaultFormat,
      /** 目标格式的展示名（读数用，避免在模板里做转换） */
      targetFormatLabel: '',
      qualityVisible: true,
      qualityPercent: Math.round(CFG.defaultQuality * 100),
      minQualityPercent: Math.round(CFG.minQuality * 100),

      /* ---- 尺寸策略 ---- */
      keepOriginalSize: false,
      maxSideLength: CFG.maxSideLength,
      maxSizeText: util.formatBytes(config.file.maxSize),

      /* ---- 执行状态 ---- */
      converting: false,
      stageText: '',
      percent: 0,

      /* ---- 结果 ---- */
      result: null
    },

    onLoad () {
      const defaultFmt = converter.getFormat(CFG.defaultFormat) || {}
      this.setData({
        formats: buildFormats(),
        qualityVisible: this.isQualityVisible(CFG.defaultFormat),
        targetFormatLabel: defaultFmt.label || String(CFG.defaultFormat).toUpperCase()
      })
    },

    onUnload () {
      // 释放结果文件引用，避免内存驻留
      this.setData({ source: null, result: null })
    },

    /* ==================== 格式与参数 ==================== */

    /** 该格式是否允许调节压缩质量 */
    isQualityVisible (formatKey) {
      const fmt = converter.getFormat(formatKey)
      return !!(fmt && fmt.supportsQuality)
    },

    onSelectFormat (e) {
      const key = e.currentTarget.dataset.key
      const fmt = converter.getFormat(key)
      if (!fmt) return

      /**
       * 只有"本机产不出"的格式才需要提醒去开后端（例如将来加回来的 WEBP）。
       * ⚠️ 这里不能用 !fmt.native 判断：BMP / ICO 也不是原生导出，
       *    它们是本工具用纯 JS 打包的，本机完全能产出 ——
       *    用 native 判断会让用户选 BMP 时看到一句"需要后端服务"的假警告。
       */
      if (!converter.isDirectFormat(key)) {
        dialog.toast(fmt.label + ' 导出需要后端转换服务')
      }

      this.setData({
        targetFormat: key,
        targetFormatLabel: fmt.label || String(key).toUpperCase(),
        qualityVisible: this.isQualityVisible(key),
        result: null
      })
    },

    onQualityChanging (e) {
      this.setData({ qualityPercent: e.detail.value })
    },

    onQualityChange (e) {
      this.setData({ qualityPercent: e.detail.value, result: null })
    },

    onKeepSizeChange (e) {
      this.setData({ keepOriginalSize: e.detail.value, result: null })
    },

    /* ==================== 选择图片 ==================== */

    onChooseImage () {
      const that = this
      fileUtil
        .chooseImage({ count: 1 })
        .then(function (files) {
          if (!files || !files.length) return null
          const file = files[0]

          // 1) 体积 / 格式前置校验
          const check = fileUtil.validateImage(file)
          if (!check.ok) {
            dialog.toast(check.msg)
            return null
          }
          if (check.warn) {
            dialog.toast('图片较大（' + file.sizeText + '），转换可能需要几秒')
          }

          // 2) 读取宽高信息
          return fileUtil.getImageInfo(file.path).then(function (info) {
            return Object.assign({}, file, {
              width: info.width,
              height: info.height,
              imageType: info.type,
              orientation: info.orientation
            })
          })
        })
        .then(function (source) {
          if (!source) return
          that.setData({ source: source, result: null })
        })
        .catch(function (err) {
          // 用户主动取消不提示
          const msg = String((err && err.errMsg) || '')
          if (msg.indexOf('cancel') > -1) return
          util.warn('[image-convert] 选择图片失败', err)
          dialog.toast('选择图片失败，请重试')
        })
    },

    /* ==================== 核心：开始转换 ==================== */

    async onConvert () {
      if (this.data.converting) return

      const source = this.data.source
      if (!source) {
        dialog.toast('请先选择图片')
        return
      }

      let targetFormat = this.data.targetFormat

      /**
       * 预留：后端编码格式的前置判断
       * ------------------------------------------------------------------
       * 当前格式列表（JPG / PNG / BMP / ICO）全部由本机产出，走不到这里。
       * 将来接入后端并加回 WEBP 之类的格式时，在这里加一段：
       *   if (!converter.isDirectFormat(targetFormat)) { ...提示开启后端，或改用 JPG... }
       * 引擎侧的 NEED_BACKEND 分支一直保留着，接上后端即可生效。
       */

      // ---------- 2) BMP 体积预警（无压缩格式，一张 1200 万像素照片约 36MB） ----------
      if (targetFormat === 'bmp' && source.width && source.height) {
        const rowSize = (((source.width * 3 + 3) >> 2) << 2)
        const estimate = 54 + rowSize * source.height
        if (estimate > 10 * 1024 * 1024) {
          const goOn = await dialog.confirm({
            title: 'BMP 会变得很大',
            content:
              'BMP 不做压缩，这张图会变成约 ' + util.formatBytes(estimate) +
              '，可能无法转发。想要小体积建议改用 JPG 或 PNG。',
            confirmText: '仍要 BMP',
            cancelText: '换 JPG'
          })
          if (!goOn) return
        }
      }

      // ---------- 3) 次数拦截（不足会自动弹出广告解锁） ----------
      const granted = await this.requireQuota()
      if (!granted) return

      // ---------- 4) 执行转换 ----------
      const that = this
      this.setData({ converting: true, stageText: '正在准备…', percent: 5, result: null })

      try {
        const output = converter.isDirectFormat(targetFormat)
          ? await converter.convert({
            page: this,
            canvasId: CANVAS_ID,
            source: source,
            targetFormat: targetFormat,
            quality: this.data.qualityPercent / 100,
            keepOriginalSize: this.data.keepOriginalSize,
            onStage: function (stageText, percent) {
              that.setData({ stageText: stageText, percent: percent })
            }
          })
          : await this.runBackendConvert(targetFormat)

        if (!output.ok) {
          dialog.toast(output.msg || '转换失败，请重试')
          return
        }

        // ---------- 5) 展示结果 ----------
        this.setData({ result: this.buildResult(output, source, targetFormat) })
        dialog.toast('转换成功', 'success', 1200)

        // ---------- 5) 转换成功后才扣减次数（失败不扣费） ----------
        await this.consumeQuota({ toolId: TOOL_ID, requestId: util.uuid('imgconv') })
      } catch (err) {
        util.warn('[image-convert] 转换异常', err)
        dialog.error(err, '转换失败，请重试')
      } finally {
        this.setData({ converting: false, stageText: '', percent: 0 })
      }
    },

    /** 组织结果展示数据 */
    buildResult (output, source, targetFormat) {
      const fmt = converter.getFormat(targetFormat) || {}
      const oldSize = source.size || 0
      const newSize = output.size || 0
      let ratioText = ''
      let ratioType = ''

      if (oldSize && newSize) {
        const diff = oldSize - newSize
        const percent = Math.abs(Math.round((diff / oldSize) * 100))
        if (diff > 0) {
          ratioText = '体积减少 ' + percent + '%'
          ratioType = 'down'
        } else if (diff < 0) {
          ratioText = '体积增加 ' + percent + '%'
          ratioType = 'up'
        } else {
          ratioText = '体积基本持平'
          ratioType = 'same'
        }
      }

      return {
        path: output.tempFilePath,
        size: newSize,
        sizeText: util.formatBytes(newSize),
        width: output.width || 0,
        height: output.height || 0,
        /** 输出尺寸文案（走后端转换时前端拿不到宽高） */
        dimensionText: output.width && output.height ? output.width + '×' + output.height : '见云端结果',
        format: targetFormat,
        formatLabel: fmt.label || targetFormat.toUpperCase(),
        /** 画质读数：无损/JS 打包的格式没有画质概念；后端转换由云端决定 */
        qualityText: output.fromBackend
          ? '云端输出'
          : output.jsEncoded
            ? '无损打包'
            : fmt.supportsQuality
              ? Math.round((output.quality || CFG.defaultQuality) * 100) + '%'
              : '无损',
        scaled: !!output.scaled,
        fromBackend: !!output.fromBackend,
        jsEncoded: !!output.jsEncoded,
        /** 能否直接存相册；不能的（BMP / ICO）改走「分享文件」 */
        savable: fmt.savable !== false,
        shareable: fmt.savable === false,
        shareFileName: 'converted_' + Date.now() + '.' + targetFormat,
        /** 部分机型 <image> 渲染不了 BMP/ICO，失败后改展示文件信息 */
        previewBroken: false,
        dimensionTextOld: source.width && source.height ? source.width + '×' + source.height : '--',
        sizeTextOld: util.formatBytes(oldSize),
        ratioText: ratioText,
        ratioType: ratioType,
        /** 刻度尺填充比例：转换后体积占原体积的百分比（越小越好，最小留 4% 便于看见） */
        rulerPercent: oldSize && newSize ? util.clamp(Math.round((newSize / oldSize) * 100), 4, 100) : 100,
        saved: false
      }
    },

    /**
     * 后端转换通道（预留 Python / 云函数模式）
     * 页面代码无需为「切换后端」做任何改动，只依赖 request.convertFile 的统一返回
     */
    runBackendConvert (targetFormat) {
      const that = this
      const source = this.data.source

      return request
        .convertFile({
          filePath: source.path,
          targetFormat: targetFormat,
          sourceFormat: source.ext,
          options: {
            quality: this.data.qualityPercent / 100,
            keepOriginalSize: this.data.keepOriginalSize
          },
          onProgress: function (p) {
            that.setData({
              stageText: '正在上传…',
              percent: Math.max(5, Math.round((p.progress || 0) * 0.8))
            })
          }
        })
        .then(function (res) {
          if (!res.ok) {
            return { ok: false, code: res.code, msg: res.msg || '云端转换失败' }
          }
          that.setData({ stageText: '正在处理结果…', percent: 92 })
          return fileUtil.getFileSize(res.tempFilePath).then(function (size) {
            return {
              ok: true,
              code: 'OK',
              tempFilePath: res.tempFilePath,
              size: size,
              format: targetFormat,
              fromBackend: true,
              scaled: false
            }
          })
        })
    },

    /* ==================== 结果操作 ==================== */

    onPreviewSource () {
      if (!this.data.source) return
      fileUtil.previewImage([this.data.source.path])
    },

    onPreviewResult () {
      if (!this.data.result) return
      fileUtil.previewImage([this.data.result.path])
    },

    /** 主操作：能存相册的存相册，不能的（BMP / ICO）转发到微信聊天 */
    async onSaveToAlbum () {
      const result = this.data.result
      if (!result) return

      if (!result.savable) {
        const shared = await fileUtil.shareFile(result.path, result.shareFileName)
        if (shared) dialog.toast('已发送到聊天', 'success')
        return
      }

      const saved = await fileUtil.saveImageToAlbum(result.path)
      if (saved) {
        this.setData({ 'result.saved': true })
      }
    },

    /** BMP / ICO 在部分机型上 <image> 渲染不了：标记后用文件信息代替预览 */
    onResultImageError () {
      util.warn('[image-convert] 结果图片无法预览，改为展示文件信息')
      this.setData({ 'result.previewBroken': true })
    },

    /** 清空，重新开始（不消耗次数） */
    onReset () {
      this.setData({ source: null, result: null, percent: 0, stageText: '' })
    },

    /** 复制 / 分享 */
    onShareAppMessage () {
      return {
        title: '图片格式转换｜JPG、PNG、BMP、ICO 免费互转',
        path: '/pages/index/index'
      }
    }
  })
)

/**
 * ============================================================================
 *  工具：图片压缩（纯前端 Canvas，无后端算力）
 *  —— 单工具业务代码，目录完全独立，公共底层零改动
 * ----------------------------------------------------------------------------
 *  与「图片格式转换」工具一样，次数校验 / 广告解锁 / 成功扣减
 *  全部来自 utils/page.js 公共 Mixin，本页面只关心压缩本身。
 *
 *  三种压缩策略（详见本目录 config.js）：
 *    smart   智能压缩：最长边限制 + 固定质量
 *    quality 画质优先：用户指定质量
 *    target  目标体积：二分逼近到指定 KB 以内
 * ============================================================================
 */
const { createToolkitPage } = require('../../../utils/page.js')
const config = require('../../../config.js')
const CFG = require('./config.js')
const util = require('../../../utils/util.js')
const dialog = require('../../../utils/dialog.js')
const fileUtil = require('../../../utils/file.js')
const compressor = require('./compressor.js')

const TOOL_ID = 'image-compress'
const CANVAS_ID = '#compressCanvas'

Page(
  createToolkitPage({
    data: {
      toolId: TOOL_ID,

      /* ---- 源文件 ---- */
      source: null,

      /* ---- 压缩模式 ---- */
      modes: CFG.modes,
      mode: CFG.defaultMode,
      /** 当前模式的展示名（读数用，避免在模板里做查找） */
      modeLabel: (CFG.modes[0] && CFG.modes[0].label) || '',

      /* ---- 画质优先 ---- */
      qualityPercent: CFG.quality.default,
      qualityMin: CFG.quality.min,
      qualityMax: CFG.quality.max,

      /* ---- 目标体积 ---- */
      targetKB: CFG.target.defaultKB,
      targetMinKB: CFG.target.minKB,
      targetMaxKB: CFG.target.maxKB,
      presets: CFG.target.presets,

      /* ---- 输出格式 ---- */
      outputFormats: CFG.outputFormats,
      outputFormat: CFG.defaultOutputFormat,

      /* ---- 智能模式说明值 ---- */
      smartSide: CFG.smart.maxSideLength,
      smartQuality: Math.round(CFG.smart.quality * 100),

      /* ---- 执行状态 ---- */
      running: false,
      stageText: '',
      percent: 0,

      /* ---- 结果 ---- */
      result: null,

      maxSizeText: util.formatBytes(config.file.maxSize)
    },

    onUnload () {
      this.setData({ source: null, result: null })
    },

    /* ==================== 选择图片 ==================== */

    onChooseImage () {
      const that = this
      fileUtil
        .chooseImage({ count: 1 })
        .then(function (files) {
          if (!files || !files.length) return null
          const file = files[0]

          const check = fileUtil.validateImage(file)
          if (!check.ok) {
            dialog.toast(check.msg)
            return null
          }
          if (check.warn) {
            dialog.toast('图片较大（' + file.sizeText + '），压缩可能需要几秒')
          }

          return fileUtil.getImageInfo(file.path).then(function (info) {
            return Object.assign({}, file, {
              width: info.width,
              height: info.height,
              imageType: info.type
            })
          })
        })
        .then(function (source) {
          if (!source) return
          that.setData({ source: source, result: null })
        })
        .catch(function (err) {
          const msg = String((err && err.errMsg) || '')
          if (msg.indexOf('cancel') > -1) return
          util.warn('[image-compress] 选择图片失败', err)
          dialog.toast('选择图片失败，请重试')
        })
    },

    /* ==================== 参数交互 ==================== */

    onSelectMode (e) {
      const key = e.currentTarget.dataset.key
      if (!key || key === this.data.mode) return
      const picked = CFG.modes.filter(function (m) {
        return m.key === key
      })[0]
      this.setData({ mode: key, modeLabel: (picked && picked.label) || '', result: null })
    },

    onQualityChanging (e) {
      this.setData({ qualityPercent: e.detail.value })
    },

    onQualityChange (e) {
      this.setData({ qualityPercent: e.detail.value, result: null })
    },

    /** 目标体积输入：只保留数字，失焦时做区间修正 */
    onTargetInput (e) {
      const digits = String(e.detail.value || '').replace(/[^\d]/g, '').slice(0, 6)
      this.setData({ targetKB: digits ? Number(digits) : '', result: null })
    },

    onTargetBlur () {
      const kb = util.clamp(this.data.targetKB || CFG.target.defaultKB, CFG.target.minKB, CFG.target.maxKB)
      this.setData({ targetKB: kb })
    },

    onSelectPreset (e) {
      this.setData({ targetKB: Number(e.currentTarget.dataset.kb), result: null })
    },

    onSelectOutputFormat (e) {
      const key = e.currentTarget.dataset.key
      if (!key || key === this.data.outputFormat) return
      this.setData({ outputFormat: key, result: null })
    },

    /* ==================== 核心：开始压缩 ==================== */

    async onCompress () {
      if (this.data.running) return

      const source = this.data.source
      if (!source) {
        dialog.toast('请先选择图片')
        return
      }

      // 1) 次数拦截（不足时自动弹出广告解锁弹窗）
      const granted = await this.requireQuota()
      if (!granted) return

      // 2) 执行压缩
      const that = this
      this.setData({ running: true, stageText: '正在准备…', percent: 5, result: null })

      try {
        const output = await compressor.compress({
          page: this,
          canvasId: CANVAS_ID,
          source: source,
          mode: this.data.mode,
          quality: this.data.qualityPercent / 100,
          targetKB: this.data.targetKB || CFG.target.defaultKB,
          outputFormat: this.data.outputFormat,
          onStage: function (stageText, percent) {
            that.setData({ stageText: stageText, percent: percent })
          }
        })

        if (!output.ok) {
          dialog.toast(output.msg || '压缩失败，请重试')
          return
        }

        const result = this.buildResult(output, source)
        this.setData({ result: result })

        // 3) 体积没有变小：给出可执行建议
        if (result.larger) {
          await dialog.alert({
            title: '体积没有变小',
            content:
              '压缩后体积为 ' + result.sizeText + '，比原图 ' + result.sizeTextOld +
              ' 更大（原图可能已被优化过）。建议改用「目标体积」模式，或把输出格式切换为「统一转 JPG」。',
            confirmText: '我知道了'
          })
          return
        }

        if (output.mode === 'target' && output.reachedTarget === false) {
          dialog.toast('已尽可能压缩，未能完全达到目标体积')
        } else {
          dialog.toast('压缩完成', 'success', 1200)
        }

        // 4) 压缩成功后才扣减次数（失败不扣费）
        await this.consumeQuota({ toolId: TOOL_ID, requestId: util.uuid('imgzip') })
      } catch (err) {
        util.warn('[image-compress] 压缩异常', err)
        dialog.error(err, '压缩失败，请重试')
      } finally {
        this.setData({ running: false, stageText: '', percent: 0 })
      }
    },

    /** 组装结果展示数据 */
    buildResult (output, source) {
      const oldSize = source.size || 0
      const newSize = output.size || 0
      const saved = oldSize - newSize
      const savedPercent = oldSize ? Math.round((saved / oldSize) * 100) : 0

      return {
        path: output.tempFilePath,
        size: newSize,
        sizeText: util.formatBytes(newSize),
        sizeTextOld: util.formatBytes(oldSize),
        width: output.width || 0,
        height: output.height || 0,
        dimensionText: output.width && output.height ? output.width + '×' + output.height : '--',
        dimensionTextOld: source.width && source.height ? source.width + '×' + source.height : '--',
        format: output.format,
        formatLabel: String(output.format || '').toUpperCase(),
        qualityText: output.qualityText || '',
        savedBytes: Math.abs(saved),
        savedText: util.formatBytes(Math.abs(saved)),
        savedPercent: Math.abs(savedPercent),
        /** 压缩后反而更大 */
        larger: oldSize > 0 && newSize >= oldSize,
        scaled: !!output.scaled,
        qualityIgnored: !!output.qualityIgnored,
        reachedTarget: output.reachedTarget !== false,
        targetKB: output.targetKB || 0,
        rounds: output.rounds || 1,
        /** 本次使用的压缩模式（模板据此展示不同说明文案） */
        mode: output.mode || this.data.mode,
        /** 刻度尺填充比例：压缩后体积占原体积的百分比（最小留 4% 便于看见） */
        rulerPercent: oldSize && newSize ? util.clamp(Math.round((newSize / oldSize) * 100), 4, 100) : 100,
        saved: false
      }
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

    async onSaveToAlbum () {
      const result = this.data.result
      if (!result) return
      const saved = await fileUtil.saveImageToAlbum(result.path)
      if (saved) this.setData({ 'result.saved': true })
    },

    onReset () {
      this.setData({ source: null, result: null, percent: 0, stageText: '' })
    },

    onShareAppMessage () {
      return {
        title: '图片压缩｜一键压到指定大小，保持清晰',
        path: '/pages/index/index'
      }
    }
  })
)

/**
 * ============================================================================
 *  图片尺寸调整
 * ----------------------------------------------------------------------------
 *  纯本机 Canvas，零服务器：一寸/二寸证件照、头像、方图、自定义尺寸。
 *
 *  两个关键设计：
 *   1) 同时显示「毫米」与「像素」—— 印刷店按毫米下单，系统上传按像素校验，两边都要给准；
 *   2) 切单位时自动换算数值 —— 从"800 像素"切到"毫米"应该变成 67.7，而不是仍显示 800。
 * ============================================================================
 */
const { createToolkitPage } = require('../../../utils/page.js')
const util = require('../../../utils/util.js')
const dialog = require('../../../utils/dialog.js')
const fileUtil = require('../../../utils/file.js')
const CFG = require('./config.js')
const resizer = require('./resizer.js')

const TOOL_ID = 'image-resize'
const CANVAS_ID = '#resizeCanvas'

Page(
  createToolkitPage({
    data: {
      toolId: TOOL_ID,

      source: null,

      presets: CFG.presets,
      presetKey: CFG.defaultPreset,
      modes: CFG.modes,
      mode: CFG.defaultMode,
      units: CFG.units,
      unit: CFG.defaultUnit,
      customWidth: CFG.custom.defaultWidth,
      customHeight: CFG.custom.defaultHeight,
      customMin: CFG.custom.min,
      customMax: CFG.custom.max,

      /** 目标尺寸读数（实时展示，用户不用自己算） */
      targetPxText: '',
      targetMmText: '',
      targetLabel: '',
      /** 是否自定义模式（决定要不要显示输入框） */
      isCustom: false,

      outputs: CFG.outputs,
      outputFormat: CFG.defaultOutput,
      quality: CFG.defaultQuality,
      qualityMin: CFG.minQuality,
      qualityVisible: true,

      resizing: false,
      stageText: '',
      percent: 0,
      result: null
    },

    onLoad () {
      this.refreshTarget()
    },

    /** 重算目标尺寸读数 */
    refreshTarget () {
      const target = resizer.resolveTargetSize({
        presetKey: this.data.presetKey,
        customWidth: this.data.customWidth,
        customHeight: this.data.customHeight,
        unit: this.data.unit
      })
      this.setData({
        isCustom: this.data.presetKey === 'custom',
        targetLabel: target.label,
        targetPxText: target.width + ' × ' + target.height + ' px',
        targetMmText: target.mm ? target.mm[0] + ' × ' + target.mm[1] + ' mm' : '不按印刷尺寸'
      })
    },

    /* ==================== 选择图片 ==================== */

    onChoose () {
      const that = this
      return fileUtil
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
            dialog.toast('图片较大（' + file.sizeText + '），处理可能需要几秒')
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
          util.warn('[image-resize] 选择图片失败', err)
          dialog.toast('选择图片失败，请重试')
        })
    },

    /* ==================== 参数交互 ==================== */

    onPresetTap (e) {
      this.setData({ presetKey: e.currentTarget.dataset.key, result: null })
      this.refreshTarget()
    },

    onModeTap (e) {
      this.setData({ mode: e.currentTarget.dataset.key, result: null })
    },

    /** 切换单位时把已有数值换算过去，避免"800 毫米"这种明显不合理的输入 */
    onUnitTap (e) {
      const next = e.currentTarget.dataset.key
      if (next === this.data.unit) return
      const fromMm = this.data.unit === 'mm'
      const convert = fromMm ? resizer.mmToPx : resizer.pxToMm
      this.setData({
        unit: next,
        customWidth: convert(this.data.customWidth),
        customHeight: convert(this.data.customHeight),
        result: null
      })
      this.refreshTarget()
    },

    onWidthInput (e) {
      this.setData({ customWidth: Number(e.detail.value) || 0 })
      this.refreshTarget()
    },

    onHeightInput (e) {
      this.setData({ customHeight: Number(e.detail.value) || 0 })
      this.refreshTarget()
    },

    onOutputTap (e) {
      const key = e.currentTarget.dataset.key
      const output = resizer.getOutput(key)
      this.setData({
        outputFormat: key,
        qualityVisible: !!(output && output.supportsQuality),
        result: null
      })
    },

    onQualityChange (e) {
      this.setData({ quality: e.detail.value, result: null })
    },

    /* ==================== 调整 ==================== */

    async onResize () {
      if (this.data.resizing) return

      if (!this.data.source) {
        dialog.toast('请先选择图片')
        return
      }

      // 次数拦截（不限次数模式下会直接放行）
      const granted = await this.requireQuota()
      if (!granted) return

      const that = this
      this.setData({ resizing: true, stageText: '正在准备…', percent: 5, result: null })

      const output = await resizer.resize({
        page: this,
        canvasId: CANVAS_ID,
        source: this.data.source,
        presetKey: this.data.presetKey,
        customWidth: this.data.customWidth,
        customHeight: this.data.customHeight,
        unit: this.data.unit,
        mode: this.data.mode,
        outputFormat: this.data.outputFormat,
        quality: this.data.quality,
        onStage: function (stageText, percent) {
          that.setData({ stageText: stageText, percent: percent })
        }
      })

      if (!output.ok) {
        this.setData({ resizing: false, stageText: '', percent: 0 })
        dialog.toast(output.msg || '调整失败，请重试')
        return
      }

      await this.consumeQuota({ toolId: TOOL_ID, requestId: util.uuid('resize') })

      this.setData({
        resizing: false,
        stageText: '',
        percent: 100,
        result: {
          tempFilePath: output.tempFilePath,
          sizeText: output.sizeText,
          width: output.width,
          height: output.height,
          dimensionText: output.width + ' × ' + output.height,
          mmText: output.mm ? output.mm[0] + ' × ' + output.mm[1] + ' mm' : '',
          originalText: output.naturalWidth + ' × ' + output.naturalHeight,
          modeLabel: output.modeLabel,
          presetLabel: output.presetLabel,
          cropped: output.cropped,
          formatLabel: output.formatLabel,
          saved: false
        }
      })
      dialog.toast('已调整为 ' + output.width + ' × ' + output.height, 'success', 1200)
    },

    /* ==================== 结果操作 ==================== */

    onPreviewSource () {
      if (!this.data.source) return
      fileUtil.previewImage([this.data.source.path])
    },

    onPreviewResult () {
      if (!this.data.result) return
      fileUtil.previewImage([this.data.result.tempFilePath])
    },

    async onSaveToAlbum () {
      const result = this.data.result
      if (!result) return
      const saved = await fileUtil.saveImageToAlbum(result.tempFilePath)
      if (saved) this.setData({ 'result.saved': true })
    },

    onShareAppMessage () {
      return {
        title: '图片尺寸调整｜一寸二寸证件照、头像方图一键生成',
        path: '/pages/index/index'
      }
    }
  })
)

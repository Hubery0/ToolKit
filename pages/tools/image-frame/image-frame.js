/**
 * ============================================================================
 *  工具：图片边框圆角（纯 Canvas）
 * ----------------------------------------------------------------------------
 *  预设：朋友圈白边 / 卡片留白 / 拍立得 / 深色边框 / 仅圆角
 *  可调：留白宽度、圆角半径、背景色
 * ============================================================================
 */
const { createToolkitPage } = require('../../../utils/page.js')
const util = require('../../../utils/util.js')
const dialog = require('../../../utils/dialog.js')
const fileUtil = require('../../../utils/file.js')
const CFG = require('./config.js')
const frame = require('./frame.js')

const TOOL_ID = 'image-frame'
const CANVAS_ID = '#frameCanvas'

/** 从预设里取默认值 */
function presetValues (key) {
  const found = CFG.presets.filter(function (p) {
    return p.key === key
  })[0]
  return found || CFG.presets[0]
}

Page(
  createToolkitPage({
    data: {
      toolId: TOOL_ID,

      source: null,
      presets: CFG.presets,
      presetKey: CFG.defaultPreset,

      padding: CFG.padding.default,
      paddingMin: CFG.padding.min,
      paddingMax: CFG.padding.max,
      paddingStep: CFG.padding.step,

      radius: CFG.radius.default,
      radiusMin: CFG.radius.min,
      radiusMax: CFG.radius.max,
      radiusStep: CFG.radius.step,

      bottomExtra: 0,
      colors: CFG.colors,
      color: '#ffffff',

      previewStyle: '',
      imageStyle: '',

      generating: false,
      stageText: '',
      percent: 0,
      result: null
    },

    onLoad () {
      this.applyPreset(CFG.defaultPreset, false)
    },

    /* ==================== 选择图片 ==================== */

    onChoose () {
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
          return fileUtil.getImageInfo(file.path).then(function (info) {
            return Object.assign({}, file, { width: info.width, height: info.height })
          })
        })
        .then(function (source) {
          if (!source) return
          that.setData({ source: source, result: null })
        })
        .catch(function (err) {
          const msg = String((err && err.errMsg) || '')
          if (msg.indexOf('cancel') > -1) return
          util.warn('[image-frame] 选择图片失败', err)
          dialog.toast('选择图片失败，请重试')
        })
    },

    /* ==================== 参数 ==================== */

    applyPreset (key, clearResult) {
      const that = this
      const preset = presetValues(key)
      this.setData(
        {
          presetKey: preset.key,
          padding: preset.padding,
          radius: preset.radius,
          color: preset.color,
          bottomExtra: preset.bottomExtra || 0,
          result: clearResult === false ? this.data.result : null
        },
        function () {
          that.updatePreview()
        }
      )
    },

    onPresetTap (e) {
      this.applyPreset(e.currentTarget.dataset.key)
    },

    onPaddingChanging (e) {
      this.setData({ padding: e.detail.value, presetKey: '' })
      this.updatePreview()
    },

    onPaddingChange (e) {
      this.setData({ padding: e.detail.value, presetKey: '', result: null })
      this.updatePreview()
    },

    onRadiusChanging (e) {
      this.setData({ radius: e.detail.value, presetKey: '' })
      this.updatePreview()
    },

    onRadiusChange (e) {
      this.setData({ radius: e.detail.value, presetKey: '', result: null })
      this.updatePreview()
    },

    onColorTap (e) {
      this.setData({ color: e.currentTarget.dataset.color, presetKey: '', result: null })
      this.updatePreview()
    },

    /**
     * 实时预览：把导出像素近似换算成 rpx（1px ≈ 2rpx），
     * 只求比例直观，最终以生成结果为准。
     */
    updatePreview () {
      const pad = Math.round((this.data.padding || 0) * 0.5)
      const bottom = Math.round(((this.data.padding || 0) + (this.data.bottomExtra || 0)) * 0.5)
      const radius = Math.round((this.data.radius || 0) * 0.5)
      this.setData({
        previewStyle: 'background:' + this.data.color + ';padding:' + pad + 'rpx ' + pad + 'rpx ' + bottom + 'rpx;',
        imageStyle: 'border-radius:' + radius + 'rpx;'
      })
    },

    /* ==================== 生成 ==================== */

    async onGenerate () {
      if (this.data.generating) return

      const source = this.data.source
      if (!source) {
        dialog.toast('请先选择图片')
        return
      }

      const granted = await this.requireQuota()
      if (!granted) return

      const that = this
      this.setData({ generating: true, stageText: '正在准备…', percent: 5, result: null })

      try {
        const output = await frame.apply({
          page: this,
          canvasId: CANVAS_ID,
          source: source,
          padding: this.data.padding,
          radius: this.data.radius,
          color: this.data.color,
          bottomExtra: this.data.bottomExtra,
          onStage: function (stageText, percent) {
            that.setData({ stageText: stageText, percent: percent })
          }
        })

        if (!output.ok) {
          dialog.toast(output.msg || '生成失败，请重试')
          return
        }

        this.setData({
          result: {
            path: output.tempFilePath,
            sizeText: output.sizeText,
            dimensionText: output.width + ' × ' + output.height,
            scaled: output.scaled,
            saved: false
          },
          stageText: '完成',
          percent: 100
        })

        dialog.toast('已生成', 'success', 1200)
        await this.consumeQuota({ toolId: TOOL_ID, requestId: util.uuid('frame') })
      } catch (err) {
        util.warn('[image-frame] 生成失败', err)
        dialog.error(err, '生成失败，请重试')
      } finally {
        this.setData({ generating: false })
      }
    },

    /* ==================== 结果 ==================== */

    onPreviewResult () {
      if (!this.data.result) return
      fileUtil.previewImage([this.data.result.path])
    },

    async onSave () {
      const result = this.data.result
      if (!result) return
      const saved = await fileUtil.saveImageToAlbum(result.path)
      if (saved) this.setData({ 'result.saved': true })
    },

    onReset () {
      this.setData({ source: null, result: null })
    },

    onShareAppMessage () {
      return {
        title: '图片边框圆角｜白边、拍立得、圆角一键出图',
        path: '/pages/index/index'
      }
    }
  })
)

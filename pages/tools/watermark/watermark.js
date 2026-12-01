/**
 * ============================================================================
 *  图片加水印
 * ----------------------------------------------------------------------------
 *  纯本机 Canvas 合成，零服务器：选图 → 调文字/字号/颜色/透明度/位置 → 生成 → 存相册。
 *  当前是普通工具页（从工具箱网格进入，用 navigateTo），不是 Tab 页。
 * ============================================================================
 */
const { createToolkitPage } = require('../../../utils/page.js')
const util = require('../../../utils/util.js')
const dialog = require('../../../utils/dialog.js')
const fileUtil = require('../../../utils/file.js')
const secCheck = require('../../../utils/sec-check.js')
const CFG = require('./config.js')
const engine = require('./engine.js')

const TOOL_ID = 'image-watermark'
const CANVAS_ID = '#markCanvas'

/** 九宫格位置的中文名（纯 UI 文案，所以放在页面里） */
const POSITION_LABEL = {
  'top-left': '左上角',
  'top-center': '顶部居中',
  'top-right': '右上角',
  'middle-left': '左侧居中',
  'middle-center': '正中间',
  'middle-right': '右侧居中',
  'bottom-left': '左下角',
  'bottom-center': '底部居中',
  'bottom-right': '右下角'
}

Page(
  createToolkitPage({
    data: {
      toolId: TOOL_ID,

      source: null,

      text: CFG.defaultText,
      maxTextLength: CFG.maxTextLength,
      sizePercent: CFG.sizePercent.default,
      sizeMin: CFG.sizePercent.min,
      sizeMax: CFG.sizePercent.max,
      sizeStep: CFG.sizePercent.step,

      opacity: CFG.opacity.default,
      opacityMin: CFG.opacity.min,
      opacityMax: CFG.opacity.max,
      opacityStep: CFG.opacity.step,

      colors: CFG.colors,
      colorKey: CFG.defaultColor,
      positions: CFG.positions,
      position: CFG.defaultPosition,
      positionLabel: POSITION_LABEL[CFG.defaultPosition],

      tile: CFG.tile.default,

      outputs: CFG.outputs,
      outputFormat: CFG.defaultOutput,
      quality: CFG.defaultQuality,
      qualityMin: CFG.minQuality,
      qualityVisible: true,

      converting: false,
      stageText: '',
      percent: 0,
      result: null
    },

    onLoad () {
      this.setData({ positionLabel: POSITION_LABEL[this.data.position] })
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
          if (check.warn) {
            dialog.toast('图片较大（' + file.sizeText + '），生成可能需要几秒')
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
          util.warn('[watermark] 选择图片失败', err)
          dialog.toast('选择图片失败，请重试')
        })
    },

    /* ==================== 参数交互 ==================== */

    onTextInput (e) {
      this.setData({ text: e.detail.value, result: null })
    },

    onSizeChange (e) {
      this.setData({ sizePercent: e.detail.value, result: null })
    },

    onOpacityChange (e) {
      this.setData({ opacity: e.detail.value, result: null })
    },

    onQualityChange (e) {
      this.setData({ quality: e.detail.value, result: null })
    },

    onColorTap (e) {
      this.setData({ colorKey: e.currentTarget.dataset.key, result: null })
    },

    onPositionTap (e) {
      const key = e.currentTarget.dataset.key
      this.setData({ position: key, positionLabel: POSITION_LABEL[key] || key, result: null })
    },

    onTileChange (e) {
      this.setData({ tile: e.detail.value, result: null })
    },

    onOutputTap (e) {
      const key = e.currentTarget.dataset.key
      const output = engine.getOutput(key)
      this.setData({
        outputFormat: key,
        qualityVisible: !!(output && output.supportsQuality),
        result: null
      })
    },

    /* ==================== 生成 ==================== */

    async onGenerate () {
      if (this.data.converting) return

      if (!this.data.source) {
        dialog.toast('请先选择图片')
        return
      }
      const text = String(this.data.text || '').trim()
      if (!text) {
        dialog.toast('请先输入水印文字')
        return
      }

      // 内容安全：水印文字会随图片一起被保存/转发，属于用户发布内容，生成前必须过审。
      // 审核口径：只说「含违规信息」，不解释命中了哪个类别。
      const textCheck = await secCheck.checkText(text)
      if (!textCheck.ok) {
        dialog.toast(textCheck.msg || secCheck.riskyTextTip())
        return
      }

      // 次数拦截（不足会自动弹出广告解锁）
      const granted = await this.requireQuota()
      if (!granted) return

      const that = this
      this.setData({ converting: true, stageText: '正在准备…', percent: 5, result: null })

      const output = await engine.apply({
        page: this,
        canvasId: CANVAS_ID,
        source: this.data.source,
        text: this.data.text,
        sizePercent: this.data.sizePercent,
        opacity: this.data.opacity / 100,
        colorKey: this.data.colorKey,
        position: this.data.position,
        tile: this.data.tile,
        outputFormat: this.data.outputFormat,
        quality: this.data.quality,
        onStage: function (stageText, percent) {
          that.setData({ stageText: stageText, percent: percent })
        }
      })

      if (!output.ok) {
        this.setData({ converting: false, stageText: '', percent: 0 })
        dialog.toast(output.msg || '生成失败，请重试')
        return
      }

      // 成功才扣次数
      await this.consumeQuota({ toolId: TOOL_ID, requestId: util.uuid('mark') })

      this.setData({
        converting: false,
        stageText: '',
        percent: 100,
        result: {
          tempFilePath: output.tempFilePath,
          sizeText: output.sizeText,
          formatLabel: output.formatLabel,
          text: output.text,
          tiled: output.tiled,
          scaled: output.scaled,
          dimensionText: output.width + ' × ' + output.height,
          saved: false
        }
      })
      dialog.toast('水印已生成', 'success', 1200)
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
        title: '图片加水印｜本机合成，图片不留存',
        path: '/pages/index/index'
      }
    }
  })
)

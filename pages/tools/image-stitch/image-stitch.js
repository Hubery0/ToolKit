/**
 * ============================================================================
 *  长图拼接
 * ----------------------------------------------------------------------------
 *  纯本机 Canvas，零服务器：选多张图 → 调顺序 → 拼接 → 存相册。
 *  典型场景：聊天记录截图拼接、长图分享。
 *
 *  顺序很重要，所以每张都能上移/下移/删除；次数按「一次拼接」扣 1 次。
 * ============================================================================
 */
const { createToolkitPage } = require('../../../utils/page.js')
const util = require('../../../utils/util.js')
const dialog = require('../../../utils/dialog.js')
const fileUtil = require('../../../utils/file.js')
const CFG = require('./config.js')
const stitcher = require('./stitcher.js')

const TOOL_ID = 'image-stitch'
const CANVAS_ID = '#stitchCanvas'

Page(
  createToolkitPage({
    data: {
      toolId: TOOL_ID,

      /** 待拼接的图片（数组顺序 = 拼接顺序） */
      sources: [],
      minCount: CFG.minCount,
      maxCount: CFG.maxCount,

      directions: CFG.directions,
      direction: CFG.defaultDirection,
      gaps: CFG.gaps,
      gapKey: CFG.defaultGap,
      aligns: CFG.aligns,
      align: CFG.defaultAlign,

      outputs: CFG.outputs,
      outputFormat: CFG.defaultOutput,
      quality: CFG.defaultQuality,
      qualityMin: CFG.minQuality,
      qualityVisible: true,

      stitching: false,
      stageText: '',
      percent: 0,
      result: null
    },

    /* ==================== 选择与管理图片 ==================== */

    /** 给列表重新编号（1、2、3…），顺序就是拼接顺序 */
    renumber (list) {
      return list.map(function (item, i) {
        return Object.assign({}, item, { no: i + 1 })
      })
    },

    onChoose () {
      const that = this
      const remain = CFG.maxCount - this.data.sources.length
      if (remain <= 0) {
        dialog.toast('最多拼接 ' + CFG.maxCount + ' 张')
        return
      }

      // 返回 promise：外部（含自测）可以 await 到选择流程真正结束
      return fileUtil
        .chooseImage({ count: remain })
        .then(function (files) {
          if (!files || !files.length) return []

          const valid = []
          files.forEach(function (file) {
            const check = fileUtil.validateImage(file)
            if (check.ok) valid.push(file)
            else util.warn('[image-stitch] 跳过不合法的图片', check.msg)
          })
          if (!valid.length) {
            dialog.toast('所选图片都不符合要求')
            return []
          }

          // 逐张取真实尺寸（并发请求，失败的跳过而不是整批失败）
          return Promise.all(
            valid.map(function (file) {
              return fileUtil
                .getImageInfo(file.path)
                .then(function (info) {
                  return Object.assign({}, file, {
                    width: info.width,
                    height: info.height,
                    imageType: info.type
                  })
                })
                .catch(function () {
                  return null
                })
            })
          ).then(function (list) {
            return list.filter(Boolean)
          })
        })
        .then(function (list) {
          if (!list.length) return
          const merged = that.data.sources.concat(list).slice(0, CFG.maxCount)
          that.setData({ sources: that.renumber(merged), result: null })
        })
        .catch(function (err) {
          const msg = String((err && err.errMsg) || '')
          if (msg.indexOf('cancel') > -1) return
          util.warn('[image-stitch] 选择图片失败', err)
          dialog.toast('选择图片失败，请重试')
        })
    },

    onMoveUp (e) {
      const i = Number(e.currentTarget.dataset.index)
      if (!(i > 0)) return
      const list = this.data.sources.slice()
      const tmp = list[i - 1]
      list[i - 1] = list[i]
      list[i] = tmp
      this.setData({ sources: this.renumber(list), result: null })
    },

    onMoveDown (e) {
      const i = Number(e.currentTarget.dataset.index)
      const list = this.data.sources.slice()
      if (!(i < list.length - 1)) return
      const tmp = list[i + 1]
      list[i + 1] = list[i]
      list[i] = tmp
      this.setData({ sources: this.renumber(list), result: null })
    },

    onRemove (e) {
      const i = Number(e.currentTarget.dataset.index)
      const list = this.data.sources.slice()
      list.splice(i, 1)
      this.setData({ sources: this.renumber(list), result: null })
    },

    onClear () {
      const that = this
      dialog
        .confirm({ title: '清空图片', content: '确定要移除全部 ' + this.data.sources.length + ' 张图片吗？' })
        .then(function (ok) {
          if (ok) that.setData({ sources: [], result: null })
        })
    },

    onPreviewSource (e) {
      const i = Number(e.currentTarget.dataset.index)
      const item = this.data.sources[i]
      if (item) fileUtil.previewImage([item.path])
    },

    /* ==================== 参数交互 ==================== */

    onDirectionTap (e) {
      this.setData({ direction: e.currentTarget.dataset.key, result: null })
    },

    onGapTap (e) {
      this.setData({ gapKey: e.currentTarget.dataset.key, result: null })
    },

    onAlignTap (e) {
      this.setData({ align: e.currentTarget.dataset.key, result: null })
    },

    onOutputTap (e) {
      const key = e.currentTarget.dataset.key
      const output = stitcher.getOutput(key)
      this.setData({
        outputFormat: key,
        qualityVisible: !!(output && output.supportsQuality),
        result: null
      })
    },

    onQualityChange (e) {
      this.setData({ quality: e.detail.value, result: null })
    },

    /* ==================== 拼接 ==================== */

    async onStitch () {
      if (this.data.stitching) return

      if (this.data.sources.length < CFG.minCount) {
        dialog.toast('至少选择 ' + CFG.minCount + ' 张图片')
        return
      }

      // 次数拦截（不足会自动弹出广告解锁）
      const granted = await this.requireQuota()
      if (!granted) return

      const that = this
      this.setData({ stitching: true, stageText: '正在准备…', percent: 5, result: null })

      const output = await stitcher.stitch({
        page: this,
        canvasId: CANVAS_ID,
        sources: this.data.sources,
        direction: this.data.direction,
        gapKey: this.data.gapKey,
        align: this.data.align,
        outputFormat: this.data.outputFormat,
        quality: this.data.quality,
        onStage: function (stageText, percent) {
          that.setData({ stageText: stageText, percent: percent })
        }
      })

      if (!output.ok) {
        this.setData({ stitching: false, stageText: '', percent: 0 })
        dialog.toast(output.msg || '拼接失败，请重试')
        return
      }

      // 成功才扣 1 次
      await this.consumeQuota({ toolId: TOOL_ID, requestId: util.uuid('stitch') })

      this.setData({
        stitching: false,
        stageText: '',
        percent: 100,
        result: {
          tempFilePath: output.tempFilePath,
          sizeText: output.sizeText,
          width: output.width,
          height: output.height,
          dimensionText: output.width + ' × ' + output.height,
          sourceDimensionText: output.sourceWidth + ' × ' + output.sourceHeight,
          scaled: output.scaled,
          scalePercent: output.scalePercent,
          count: output.count,
          directionLabel: output.directionLabel,
          alignLabel: output.alignLabel,
          gapLabel: output.gapLabel,
          formatLabel: output.formatLabel,
          saved: false
        }
      })
      dialog.toast('已拼接 ' + output.count + ' 张', 'success', 1200)
    },

    /* ==================== 结果操作 ==================== */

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
        title: '长图拼接｜聊天记录一键接成长图',
        path: '/pages/index/index'
      }
    }
  })
)

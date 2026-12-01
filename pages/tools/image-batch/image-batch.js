/**
 * ============================================================================
 *  工具：批量压缩与水印
 * ----------------------------------------------------------------------------
 *  一次最多 9 张：统一压缩到最长边 1600，或给每张加同一段文字水印。
 *  处理前后都能单独保存，也可以一键全部存相册。
 *  水印文字属于用户内容，处理前会走 msgSecCheck。
 * ============================================================================
 */
const { createToolkitPage } = require('../../../utils/page.js')
const util = require('../../../utils/util.js')
const dialog = require('../../../utils/dialog.js')
const fileUtil = require('../../../utils/file.js')
const secCheck = require('../../../utils/sec-check.js')
const CFG = require('./config.js')
const batch = require('./batch.js')

const TOOL_ID = 'image-batch'
const CANVAS_ID = '#batchCanvas'

Page(
  createToolkitPage({
    data: {
      toolId: TOOL_ID,

      files: [],
      maxCount: CFG.maxCount,
      totalSizeText: '0 B',

      modes: CFG.modes,
      mode: CFG.defaultMode,

      quality: CFG.compress.quality,
      qualityMin: CFG.compress.min,
      qualityMax: CFG.compress.max,
      qualityStep: CFG.compress.step,

      watermarkText: CFG.watermark.defaultText,
      watermarkMax: CFG.watermark.maxLength,

      /** 平铺 / 单个位置 */
      watermarkTile: CFG.watermark.defaultTile,
      watermarkPositions: CFG.watermark.positions,
      watermarkPosition: CFG.watermark.defaultPosition,

      /** 颜色 */
      watermarkColors: CFG.watermark.colors,
      watermarkColor: CFG.watermark.defaultColor,

      /** 字号（短边百分比） */
      watermarkSize: CFG.watermark.sizePercent.default,
      watermarkSizeMin: CFG.watermark.sizePercent.min,
      watermarkSizeMax: CFG.watermark.sizePercent.max,
      watermarkSizeStep: CFG.watermark.sizePercent.step,

      /** 透明度 % */
      opacity: CFG.watermark.opacity.default,
      opacityMin: CFG.watermark.opacity.min,
      opacityMax: CFG.watermark.opacity.max,
      opacityStep: CFG.watermark.opacity.step,

      processing: false,
      stageText: '',
      percent: 0,

      results: [],
      resultSummary: null,
      savingAll: false
    },

    onUnload () {
      this.setData({ files: [], results: [] })
    },

    /* ==================== 选择 / 移除 ==================== */

    onChoose () {
      const remain = CFG.maxCount - this.data.files.length
      if (remain <= 0) {
        dialog.toast('最多 ' + CFG.maxCount + ' 张，请先移除几张')
        return
      }

      const that = this
      fileUtil
        .chooseImage({ count: remain })
        .then(function (files) {
          if (!files || !files.length) return null
          const tasks = files.map(function (file) {
            const check = fileUtil.validateImage(file)
            if (!check.ok) {
              dialog.toast(check.msg)
              return Promise.resolve(null)
            }
            return fileUtil.getImageInfo(file.path).then(function (info) {
              return Object.assign({}, file, { width: info.width, height: info.height })
            })
          })
          return Promise.all(tasks)
        })
        .then(function (list) {
          if (!list) return
          const next = that.data.files.concat(list.filter(Boolean)).slice(0, CFG.maxCount)
          that.applyFiles(next)
        })
        .catch(function (err) {
          const msg = String((err && err.errMsg) || '')
          if (msg.indexOf('cancel') > -1) return
          util.warn('[image-batch] 选择图片失败', err)
          dialog.toast('选择图片失败，请重试')
        })
    },

    applyFiles (files) {
      const total = (files || []).reduce(function (sum, f) {
        return sum + (f.size || 0)
      }, 0)
      this.setData({
        files: files || [],
        totalSizeText: util.formatBytes(total),
        results: [],
        resultSummary: null
      })
    },

    onRemove (e) {
      const index = Number(e.currentTarget.dataset.index)
      const files = this.data.files.slice()
      files.splice(index, 1)
      this.applyFiles(files)
    },

    /* ==================== 参数 ==================== */

    onSelectMode (e) {
      const key = e.currentTarget.dataset.key
      if (!key || key === this.data.mode) return
      this.setData({ mode: key, results: [], resultSummary: null })
    },

    onQualityChanging (e) {
      this.setData({ quality: e.detail.value })
    },

    onQualityChange (e) {
      this.setData({ quality: e.detail.value, results: [], resultSummary: null })
    },

    onWatermarkInput (e) {
      const value = String(e.detail.value || '').slice(0, CFG.watermark.maxLength)
      this.setData({ watermarkText: value, results: [], resultSummary: null })
    },

    /** 平铺 / 单个位置 */
    onWatermarkLayout (e) {
      const tile = e.currentTarget.dataset.tile === '1'
      if (tile === this.data.watermarkTile) return
      this.setData({ watermarkTile: tile, results: [], resultSummary: null })
    },

    onPositionTap (e) {
      this.setData({
        watermarkPosition: e.currentTarget.dataset.key,
        results: [],
        resultSummary: null
      })
    },

    onColorTap (e) {
      this.setData({
        watermarkColor: e.currentTarget.dataset.key,
        results: [],
        resultSummary: null
      })
    },

    onWatermarkSizeChanging (e) {
      this.setData({ watermarkSize: e.detail.value })
    },

    onWatermarkSizeChange (e) {
      this.setData({ watermarkSize: e.detail.value, results: [], resultSummary: null })
    },

    onOpacityChanging (e) {
      this.setData({ opacity: e.detail.value })
    },

    onOpacityChange (e) {
      this.setData({ opacity: e.detail.value, results: [], resultSummary: null })
    },

    /* ==================== 开始处理 ==================== */

    async onRun () {
      if (this.data.processing) return
      if (!this.data.files.length) {
        dialog.toast('请先选择图片')
        return
      }

      const mode = this.data.mode
      const text = String(this.data.watermarkText || '').trim()
      if (mode === 'watermark' && !text) {
        dialog.toast('请先输入水印文字')
        return
      }

      const granted = await this.requireQuota()
      if (!granted) return

      if (mode === 'watermark') {
        // 水印文字会随图片一起被保存/转发，先过内容安全
        const textCheck = await secCheck.checkText(text)
        if (!textCheck.ok) {
          dialog.toast(textCheck.msg || secCheck.riskyTextTip())
          return
        }
      }

      const that = this
      this.setData({
        processing: true,
        stageText: '正在准备…',
        percent: 3,
        results: [],
        resultSummary: null
      })

      try {
        const output = await batch.run({
          page: this,
          canvasId: CANVAS_ID,
          files: this.data.files,
          mode: mode,
          quality: this.data.quality / 100,
          watermarkText: text,
          watermarkTile: this.data.watermarkTile,
          watermarkPosition: this.data.watermarkPosition,
          watermarkColor: this.data.watermarkColor,
          watermarkSizePercent: this.data.watermarkSize,
          watermarkOpacity: this.data.opacity / 100,
          watermarkAngle: CFG.watermark.tileAngle,
          onProgress: function (index, total) {
            that.setData({
              stageText: '正在处理第 ' + (index + 1) + ' / ' + total + ' 张…',
              percent: Math.round(4 + (index / total) * 88)
            })
          }
        })

        if (!output.ok) {
          dialog.toast(output.msg || '处理失败，请重试')
          return
        }

        const okCount = output.items.filter(function (item) {
          return item.ok
        }).length

        this.setData({
          results: output.items,
          resultSummary: { okCount: okCount, failed: output.failed },
          stageText: '完成',
          percent: 100
        })

        if (output.failed) {
          dialog.toast('完成 ' + okCount + ' 张，' + output.failed + ' 张失败')
        } else {
          dialog.toast('全部处理完成', 'success', 1200)
        }

        if (okCount > 0) {
          await this.consumeQuota({ toolId: TOOL_ID, requestId: util.uuid('batch') })
        }
      } catch (err) {
        util.warn('[image-batch] 处理失败', err)
        dialog.error(err, '处理失败，请重试')
      } finally {
        this.setData({ processing: false })
      }
    },

    /* ==================== 结果操作 ==================== */

    onPreviewItem (e) {
      const index = Number(e.currentTarget.dataset.index)
      const item = this.data.results[index]
      if (item && item.ok) fileUtil.previewImage([item.path])
    },

    async onSaveItem (e) {
      const index = Number(e.currentTarget.dataset.index)
      const item = this.data.results[index]
      if (!item || !item.ok || item.saved) return
      const saved = await fileUtil.saveImageToAlbum(item.path, { silent: true })
      if (saved) this.markSaved(index)
    },

    async onSaveAll () {
      if (this.data.savingAll) return
      const list = this.data.results.filter(function (item) {
        return item.ok && !item.saved
      })
      if (!list.length) {
        dialog.toast('没有待保存的图片')
        return
      }

      this.setData({ savingAll: true })
      let savedCount = 0
      for (let i = 0; i < list.length; i++) {
        const item = list[i]
        // eslint-disable-next-line no-await-in-loop
        const saved = await fileUtil.saveImageToAlbum(item.path, { silent: true })
        if (saved) {
          savedCount++
          let index = -1
          for (let j = 0; j < this.data.results.length; j++) {
            if (this.data.results[j].path === item.path) {
              index = j
              break
            }
          }
          if (index > -1) this.markSaved(index)
        }
      }
      this.setData({ savingAll: false })
      dialog.toast(savedCount ? '已保存 ' + savedCount + ' 张' : '保存失败，请检查相册权限', savedCount ? 'success' : 'none', 1400)
    },

    /** 标记某张已保存（用 setData 的路径写法，避免整表重渲染） */
    markSaved (index) {
      const patch = {}
      patch['results[' + index + '].saved'] = true
      this.setData(patch)
    },

    onReset () {
      this.setData({ files: [], results: [], resultSummary: null, percent: 0, stageText: '' })
    },

    onShareAppMessage () {
      return {
        title: '批量压缩与水印｜一次处理多张图片',
        path: '/pages/index/index'
      }
    }
  })
)

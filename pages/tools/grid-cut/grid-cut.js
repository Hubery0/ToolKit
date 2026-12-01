/**
 * ============================================================================
 *  九宫格切图
 * ----------------------------------------------------------------------------
 *  纯本机 Canvas，零服务器：选一张图 → 选宫格 → 先裁正方形（可选）→ 切成 N 块。
 *  结果页用 N 宫格拼回原图展示，让用户一眼确认「切对了、顺序对」。
 *  次数按「一次切图」扣 1 次，不是按块数扣。
 * ============================================================================
 */
const { createToolkitPage } = require('../../../utils/page.js')
const util = require('../../../utils/util.js')
const dialog = require('../../../utils/dialog.js')
const fileUtil = require('../../../utils/file.js')
const CFG = require('./config.js')
const cutter = require('./cutter.js')

const TOOL_ID = 'grid-cut'
const CANVAS_ID = '#cutCanvas'

/** 生成用于「小格示意」的下标数组（纯 UI，让用户一眼看出切几块） */
function makeCells (count) {
  const cells = []
  for (let i = 1; i <= count; i++) cells.push(i)
  return cells
}

Page(
  createToolkitPage({
    data: {
      toolId: TOOL_ID,

      source: null,

      grids: CFG.grids.map(function (g) {
        return Object.assign({}, g, { cells: makeCells(g.rows * g.cols) })
      }),
      gridKey: CFG.defaultGrid,
      rows: 3,
      cols: 3,

      square: CFG.square.default,

      outputs: CFG.outputs,
      outputFormat: CFG.defaultOutput,
      quality: CFG.defaultQuality,
      qualityMin: CFG.minQuality,
      qualityVisible: true,

      cutting: false,
      stageText: '',
      percent: 0,
      result: null,
      /** 保存进度文案 */
      savingText: ''
    },

    onLoad () {
      this.applyGrid(CFG.defaultGrid)
    },

    /** 同步 rows / cols，并给出「正方形」建议 */
    applyGrid (key) {
      const grid = cutter.getGrid(key)
      this.setData({
        gridKey: key,
        rows: grid.rows,
        cols: grid.cols,
        result: null
      })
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
            dialog.toast('图片较大（' + file.sizeText + '），切图可能需要几秒')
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
          util.warn('[grid-cut] 选择图片失败', err)
          dialog.toast('选择图片失败，请重试')
        })
    },

    /* ==================== 参数交互 ==================== */

    onGridTap (e) {
      this.applyGrid(e.currentTarget.dataset.key)
    },

    onSquareChange (e) {
      this.setData({ square: e.detail.value, result: null })
    },

    onOutputTap (e) {
      const key = e.currentTarget.dataset.key
      const output = cutter.getOutput(key)
      this.setData({
        outputFormat: key,
        qualityVisible: !!(output && output.supportsQuality),
        result: null
      })
    },

    onQualityChange (e) {
      this.setData({ quality: e.detail.value, result: null })
    },

    /* ==================== 切图 ==================== */

    async onCut () {
      if (this.data.cutting) return

      if (!this.data.source) {
        dialog.toast('请先选择图片')
        return
      }

      // 次数拦截（不足会自动弹出广告解锁）
      const granted = await this.requireQuota()
      if (!granted) return

      const that = this
      this.setData({ cutting: true, stageText: '正在准备…', percent: 5, result: null })

      const output = await cutter.slice({
        page: this,
        canvasId: CANVAS_ID,
        source: this.data.source,
        gridKey: this.data.gridKey,
        square: this.data.square,
        outputFormat: this.data.outputFormat,
        quality: this.data.quality,
        onStage: function (stageText, percent) {
          that.setData({ stageText: stageText, percent: percent })
        }
      })

      if (!output.ok) {
        this.setData({ cutting: false, stageText: '', percent: 0 })
        dialog.toast(output.msg || '切图失败，请重试')
        return
      }

      // 成功才扣 1 次（按「一次切图」算，不按块数）
      await this.consumeQuota({ toolId: TOOL_ID, requestId: util.uuid('cut') })

      this.setData({
        cutting: false,
        stageText: '',
        percent: 100,
        result: {
          tiles: output.tiles,
          count: output.count,
          rows: output.rows,
          cols: output.cols,
          gridLabel: output.gridLabel,
          square: output.square,
          formatLabel: output.formatLabel,
          dimensionText: output.dimensionText,
          totalSizeText: output.totalSizeText,
          scaled: output.scaled,
          savedCount: 0
        }
      })
      dialog.toast('已切成 ' + output.count + ' 块', 'success', 1200)
    },

    /* ==================== 结果操作 ==================== */

    onPreviewSource () {
      if (!this.data.source) return
      fileUtil.previewImage([this.data.source.path])
    },

    /** 单块预览（合成图用 tap 打开系统预览） */
    onPreviewTile (e) {
      const index = Number(e.currentTarget.dataset.index)
      const result = this.data.result
      if (!result) return
      const tile = result.tiles.filter(function (t) {
        return t.index === index
      })[0]
      if (tile) fileUtil.previewImage([tile.path])
    },

    /**
     * 全部保存到相册
     * 相册权限只申请一次，然后顺序保存（并发保存容易被系统限流）
     */
    async onSaveAll () {
      const result = this.data.result
      if (!result || !result.tiles.length) return

      const granted = await fileUtil.ensureAlbumAuth()
      if (!granted) return

      this.setData({ savingText: '正在保存…' })

      let saved = 0
      for (let i = 0; i < result.tiles.length; i++) {
        const tile = result.tiles[i]
        const ok = await fileUtil.saveImageToAlbum(tile.path, { silent: true })
        if (ok) saved++
        this.setData({ 'result.savedCount': saved, savingText: '已保存 ' + (i + 1) + ' / ' + result.tiles.length })
      }

      this.setData({ savingText: '' })
      if (saved === result.tiles.length) {
        dialog.toast('已保存 ' + saved + ' 张到相册', 'success', 1500)
      } else {
        dialog.toast('保存了 ' + saved + ' / ' + result.tiles.length + ' 张，请检查相册权限')
      }
    },

    /** 单块另存 */
    onSaveTile (e) {
      const index = Number(e.currentTarget.dataset.index)
      const result = this.data.result
      if (!result) return
      const tile = result.tiles.filter(function (t) {
        return t.index === index
      })[0]
      if (!tile) return
      fileUtil.saveImageToAlbum(tile.path).then(function (ok) {
        if (ok) dialog.toast('第 ' + tile.no + ' 块已保存', 'success')
      })
    },

    onShareAppMessage () {
      return {
        title: '九宫格切图｜发朋友圈一键切好',
        path: '/pages/index/index'
      }
    }
  })
)

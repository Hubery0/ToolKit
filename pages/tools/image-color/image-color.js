/**
 * ============================================================================
 *  工具：图片取色器
 * ----------------------------------------------------------------------------
 *  点图片任意位置取色，显示 HEX / RGB / HSL，并自动提取一组主要配色。
 *  全在本机 Canvas 上完成，不做上传。
 * ============================================================================
 */
const { createToolkitPage } = require('../../../utils/page.js')
const util = require('../../../utils/util.js')
const dialog = require('../../../utils/dialog.js')
const fileUtil = require('../../../utils/file.js')
const color = require('./color.js')

const TOOL_ID = 'image-color'

Page(
  createToolkitPage({
    data: {
      toolId: TOOL_ID,

      source: null,
      ready: false,
      picked: null,
      palette: []
    },

    onUnload () {
      this.__colorInfo = null
    },

    /* ==================== 选择图片 ==================== */

    async onChoose () {
      let files = []
      try {
        files = await fileUtil.chooseImage({ count: 1 })
      } catch (err) {
        const msg = String((err && err.errMsg) || '')
        if (msg.indexOf('cancel') > -1) return
        util.warn('[image-color] 选择图片失败', err)
        dialog.toast('选择图片失败，请重试')
        return
      }
      if (!files || !files.length) return

      const file = files[0]
      const check = fileUtil.validateImage(file)
      if (!check.ok) {
        dialog.toast(check.msg)
        return
      }

      this.__colorInfo = null
      this.setData({ source: file, ready: false, picked: null, palette: [] })
      wx.showLoading({ title: '正在准备…', mask: true })

      try {
        // 等画布节点渲染完成再取节点
        await util.sleep(80)
        const info = await color.mount(this, '#colorCanvas', file.path)
        this.__colorInfo = info

        const center = color.pickAt(info, info.rect.x + info.rect.w / 2, info.rect.y + info.rect.h / 2)
        this.setData({
          ready: true,
          picked: center,
          palette: info.palette || []
        })
      } catch (err) {
        util.warn('[image-color] 画布准备失败', err)
        dialog.toast('图片读取失败，请换一张试试')
        this.setData({ source: null })
      } finally {
        wx.hideLoading()
      }
    },

    /* ==================== 取色 ==================== */

    onPick (e) {
      const info = this.__colorInfo
      if (!info) return
      const touch = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0])
      if (!touch) return

      const picked = color.pickAt(info, touch.x, touch.y)
      if (picked) this.setData({ picked: picked })
    },

    onPaletteTap (e) {
      const index = Number(e.currentTarget.dataset.index)
      const picked = this.data.palette[index]
      if (!picked) return
      this.setData({ picked: picked })
      this.copyText(picked.hex)
    },

    onCopyHex () {
      if (!this.data.picked) return
      this.copyText(this.data.picked.hex)
    },

    copyText (text) {
      wx.setClipboardData({
        data: text,
        success: function () {
          dialog.toast('已复制 ' + text, 'success', 1200)
        }
      })
    },

    onReset () {
      this.__colorInfo = null
      this.setData({ source: null, ready: false, picked: null, palette: [] })
    },

    onShareAppMessage () {
      return {
        title: '图片取色器｜点一下就能拿到 HEX 色值',
        path: '/pages/index/index'
      }
    }
  })
)

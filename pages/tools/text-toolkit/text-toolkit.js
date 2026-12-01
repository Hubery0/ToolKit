/**
 * ============================================================================
 *  工具：文本工具箱（JSON / 时间戳 / Base64 / URL / 统计）
 * ----------------------------------------------------------------------------
 *  纯本机字符串处理，不联网、不上传。
 * ============================================================================
 */
const { createToolkitPage } = require('../../../utils/page.js')
const dialog = require('../../../utils/dialog.js')
const util = require('../../../utils/util.js')
const text = require('./text.js')

const TOOL_ID = 'text-toolkit'

Page(
  createToolkitPage({
    data: {
      toolId: TOOL_ID,
      tab: 'json',

      /* JSON */
      jsonInput: '',
      jsonOutput: '',
      jsonError: '',

      /* 时间戳 */
      tsInput: '',
      tsUnit: 's',
      tsResult: null,
      tsError: '',
      dateInput: '',
      dateResult: null,
      dateError: '',

      /* Base64 */
      b64Input: '',
      b64Output: '',
      b64Error: '',

      /* URL */
      urlInput: '',
      urlOutput: '',
      urlError: '',

      /* 统计 */
      statsInput: '',
      statsRows: []
    },

    onLoad () {
      this.refreshStats('')
    },

    onTabTap (e) {
      const tab = e.currentTarget.dataset.tab
      if (!tab || tab === this.data.tab) return
      this.setData({ tab: tab })
    },

    /* ==================== JSON ==================== */

    onJsonInput (e) {
      this.setData({ jsonInput: e.detail.value })
    },

    onJsonFormat () {
      this.applyJson(true)
    },

    onJsonMinify () {
      this.applyJson(false)
    },

    applyJson (pretty) {
      const res = text.formatJson(this.data.jsonInput, pretty)
      if (!res.ok) {
        this.setData({ jsonError: res.msg, jsonOutput: '' })
        return
      }
      this.setData({ jsonError: '', jsonOutput: res.value })
      dialog.toast(pretty ? '已格式化' : '已压缩', 'success', 900)
    },

    onJsonClear () {
      this.setData({ jsonInput: '', jsonOutput: '', jsonError: '' })
    },

    onCopyJson () {
      this.copy(this.data.jsonOutput, 'JSON')
    },

    /* ==================== 时间戳 ==================== */

    onTsInput (e) {
      this.setData({ tsInput: e.detail.value, tsError: '' })
    },

    onTsUnitTap (e) {
      const unit = e.currentTarget.dataset.unit
      if (!unit || unit === this.data.tsUnit) return
      this.setData({ tsUnit: unit, tsResult: null, tsError: '' })
    },

    onTsConvert () {
      const res = text.timestampToDate(this.data.tsInput, this.data.tsUnit)
      if (!res.ok) {
        this.setData({ tsError: res.msg, tsResult: null })
        return
      }
      this.setData({ tsError: '', tsResult: res })
    },

    onTsNow () {
      const that = this
      const now = Date.now()
      const value = this.data.tsUnit === 'ms' ? now : Math.floor(now / 1000)
      this.setData({ tsInput: String(value), tsError: '' }, function () {
        that.onTsConvert()
      })
    },

    onCopyTimestamp () {
      if (!this.data.tsResult) return
      this.copy(String(this.data.tsUnit === 'ms' ? this.data.tsResult.ms : this.data.tsResult.seconds), '时间戳')
    },

    onDateInput (e) {
      this.setData({ dateInput: e.detail.value, dateError: '' })
    },

    onDateToTs () {
      const res = text.dateToTimestamp(this.data.dateInput, this.data.tsUnit)
      if (!res.ok) {
        this.setData({ dateError: res.msg, dateResult: null })
        return
      }
      this.setData({ dateError: '', dateResult: res })
    },

    onCopyDateTs () {
      if (!this.data.dateResult) return
      this.copy(String(this.data.tsUnit === 'ms' ? this.data.dateResult.ms : this.data.dateResult.seconds), '时间戳')
    },

    /* ==================== Base64 ==================== */

    onB64Input (e) {
      this.setData({ b64Input: e.detail.value, b64Error: '' })
    },

    onB64Encode () {
      try {
        const out = text.base64Encode(this.data.b64Input)
        this.setData({ b64Output: out, b64Error: '' })
        dialog.toast('已编码', 'success', 900)
      } catch (err) {
        this.setData({ b64Error: (err && err.message) || '编码失败' })
      }
    },

    onB64Decode () {
      try {
        const out = text.base64Decode(this.data.b64Input)
        this.setData({ b64Output: out, b64Error: '' })
        dialog.toast('已解码', 'success', 900)
      } catch (err) {
        this.setData({ b64Output: '', b64Error: (err && err.message) || '解码失败' })
      }
    },

    onB64Clear () {
      this.setData({ b64Input: '', b64Output: '', b64Error: '' })
    },

    onCopyB64 () {
      this.copy(this.data.b64Output, '结果')
    },

    /* ==================== URL ==================== */

    onUrlInput (e) {
      this.setData({ urlInput: e.detail.value, urlError: '' })
    },

    onUrlEncode () {
      try {
        this.setData({ urlOutput: text.urlEncode(this.data.urlInput), urlError: '' })
        dialog.toast('已编码', 'success', 900)
      } catch (err) {
        this.setData({ urlError: (err && err.message) || '编码失败' })
      }
    },

    onUrlDecode () {
      try {
        this.setData({ urlOutput: text.urlDecode(this.data.urlInput), urlError: '' })
        dialog.toast('已解码', 'success', 900)
      } catch (err) {
        this.setData({ urlOutput: '', urlError: (err && err.message) || '解码失败' })
      }
    },

    onUrlClear () {
      this.setData({ urlInput: '', urlOutput: '', urlError: '' })
    },

    onCopyUrl () {
      this.copy(this.data.urlOutput, '结果')
    },

    /* ==================== 统计 ==================== */

    onStatsInput (e) {
      this.refreshStats(e.detail.value)
    },

    refreshStats (value) {
      const s = text.textStats(value)
      this.setData({
        statsInput: value,
        statsRows: [
          { k: '字符数（含换行）', v: s.chars },
          { k: '字符数（不含空白）', v: s.charsNoSpace },
          { k: '行数', v: s.lines },
          { k: '中文字符', v: s.cjk },
          { k: '英文单词', v: s.words },
          { k: 'UTF-8 字节', v: s.bytes }
        ]
      })
    },

    onStatsClear () {
      this.refreshStats('')
    },

    /* ==================== 公共 ==================== */

    copy (value, label) {
      const data = String(value || '')
      if (!data) {
        dialog.toast('还没有可复制的内容')
        return
      }
      wx.setClipboardData({
        data: data,
        success: function () {
          dialog.toast('已复制' + (label || ''), 'success', 900)
        },
        fail: function (err) {
          util.warn('[text-toolkit] 复制失败', err)
          dialog.toast('复制失败，请重试')
        }
      })
    },

    onShareAppMessage () {
      return {
        title: '文本工具箱｜JSON、时间戳、Base64、URL、字数统计',
        path: '/pages/index/index'
      }
    }
  })
)

/**
 * ============================================================================
 *  工具：随机密码生成
 * ----------------------------------------------------------------------------
 *  可调长度 8~32，可分别开关小写/大写/数字/符号，可排除易混淆字符。
 *  使用浏览器/小程序环境的 Math.random（不是加密级随机），
 *  适合日常账号密码，不建议用于根证书、钱包助记词等场景。
 * ============================================================================
 */
const { createToolkitPage } = require('../../../utils/page.js')
const dialog = require('../../../utils/dialog.js')
const util = require('../../../utils/util.js')

const TOOL_ID = 'password-generator'

const POOLS = {
  lower: 'abcdefghijklmnopqrstuvwxyz',
  lowerSafe: 'abcdefghijkmnopqrstuvwxyz',
  upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  upperSafe: 'ABCDEFGHJKLMNPQRSTUVWXYZ',
  digits: '0123456789',
  digitsSafe: '23456789',
  symbols: '!@#$%^&*()-_=+[]{};:,.?/'
}

Page(
  createToolkitPage({
    data: {
      toolId: TOOL_ID,

      length: 16,
      lengthMin: 8,
      lengthMax: 32,

      useLower: true,
      useUpper: true,
      useDigits: true,
      useSymbols: false,
      excludeAmbiguous: true,

      password: '',
      strength: { bits: 0, label: '', percent: 0, level: 'weak' }
    },

    onLoad () {
      this.generate()
    },

    /* ==================== 参数 ==================== */

    onLengthChanging (e) {
      this.setData({ length: e.detail.value })
    },

    onLengthChange (e) {
      const that = this
      this.setData({ length: e.detail.value }, function () {
        that.generate()
      })
    },

    onToggle (e) {
      const key = e.currentTarget.dataset.key
      if (!key) return
      const that = this
      const patch = {}
      patch[key] = e.detail.value
      this.setData(patch, function () {
        that.generate()
      })
    },

    /* ==================== 生成 ==================== */

    generate () {
      const pools = []
      const ambiguous = this.data.excludeAmbiguous

      if (this.data.useLower) pools.push(ambiguous ? POOLS.lowerSafe : POOLS.lower)
      if (this.data.useUpper) pools.push(ambiguous ? POOLS.upperSafe : POOLS.upper)
      if (this.data.useDigits) pools.push(ambiguous ? POOLS.digitsSafe : POOLS.digits)
      if (this.data.useSymbols) pools.push(POOLS.symbols)

      if (!pools.length) {
        this.setData({ password: '', strength: { bits: 0, label: '请至少选择一种字符', percent: 0, level: 'weak' } })
        return
      }

      const length = util.clamp(Number(this.data.length) || 16, 8, 32)
      const all = pools.join('')

      // 先保证每种选中的字符至少出现一次，再随机补足
      const chars = pools.map(function (pool) {
        return pool.charAt(Math.floor(Math.random() * pool.length))
      })
      while (chars.length < length) {
        chars.push(all.charAt(Math.floor(Math.random() * all.length)))
      }

      // Fisher–Yates 打乱
      for (let i = chars.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1))
        const tmp = chars[i]
        chars[i] = chars[j]
        chars[j] = tmp
      }

      const password = chars.join('')
      this.setData({ password: password, strength: strengthOf(length, all.length) })
    },

    /* ==================== 结果 ==================== */

    onCopy () {
      if (!this.data.password) return
      wx.setClipboardData({
        data: this.data.password,
        success: function () {
          dialog.toast('密码已复制', 'success', 1000)
        },
        fail: function (err) {
          util.warn('[password-generator] 复制失败', err)
          dialog.toast('复制失败，请重试')
        }
      })
    },

    onShareAppMessage () {
      return {
        title: '随机密码生成｜可调长度与字符集',
        path: '/pages/index/index'
      }
    }
  })
)

/** 估算强度（熵 = 长度 × log2(字符集大小)） */
function strengthOf (length, poolSize) {
  const bits = Math.round(length * Math.log(poolSize) / Math.LN2)
  let label = '弱'
  let level = 'weak'
  if (bits >= 80) {
    label = '很强'
    level = 'strong'
  } else if (bits >= 60) {
    label = '强'
    level = 'strong'
  } else if (bits >= 40) {
    label = '中等'
    level = 'medium'
  }
  return {
    bits: bits,
    label: label,
    level: level,
    percent: Math.min(100, Math.round(bits / 100 * 100))
  }
}

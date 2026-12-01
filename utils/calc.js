/**
 * ============================================================================
 *  计算器框架 —— 公共底层
 * ----------------------------------------------------------------------------
 *  计算类工具（成绩、工资、房贷、倒计时、日期）的流程完全一样：
 *      「一堆输入项 → 一个公式 → 一组读数」
 *  所以把流程抽到这里，每个计算器只需要写一份 config.js：
 *      { id, title, intro, fields: [...], compute(values), tips: [...] }
 *  页面代码由 createCalcPage() 生成，组件由 <calc-form> 渲染。
 *
 *  两个刻意的取舍：
 *   1) 输入即算（live）—— 计算器要的就是即时反馈，不设「开始计算」按钮；
 *   2) 不消耗使用次数 —— 纯本机数学运算，不产生服务器成本，按次收费没有道理。
 *
 *  日期计算一律用 UTC 归一到"日界"再相减：直接拿时间戳除 86400000 会在
 *  夏令时或时区边界上算出 0.99 天这类误差，日期类工具最忌讳差一天。
 * ============================================================================
 */
const util = require('./util.js')

/* ============================================================================
 *  一、日期与数值的纯函数工具（考试倒计时、日期计算共用）
 * ========================================================================== */

/** 'YYYY-MM-DD' 或 Date → 归一到 UTC 日界的时间戳（当天 00:00） */
function dayAnchor (input) {
  if (input instanceof Date) {
    return Date.UTC(input.getFullYear(), input.getMonth(), input.getDate())
  }
  const p = parseDate(input)
  if (!p) return NaN
  return Date.UTC(p.y, p.m - 1, p.d)
}

/** 解析 'YYYY-MM-DD' / 'YYYY/MM/DD' → { y, m, d }，非法返回 null */
function parseDate (str) {
  const s = String(str || '').trim()
  const m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/)
  if (!m) return null
  const y = Number(m[1])
  const mo = Number(m[2])
  const d = Number(m[3])
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null
  // 校验真实存在（例如 2 月 30 日要挡掉）
  const probe = new Date(Date.UTC(y, mo - 1, d))
  if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== mo - 1 || probe.getUTCDate() !== d) return null
  return { y: y, m: mo, d: d }
}

/** Date → 'YYYY-MM-DD'（本地日期） */
function formatDate (date) {
  const d = date instanceof Date ? date : new Date()
  return [d.getFullYear(), pad2(d.getMonth() + 1), pad2(d.getDate())].join('-')
}

/** 今天（设备本地日期） */
function today () {
  return formatDate(new Date())
}

/** 两个日期相差天数（b - a，正数表示 b 在后） */
function daysBetween (a, b) {
  const ta = dayAnchor(a)
  const tb = dayAnchor(b)
  if (isNaN(ta) || isNaN(tb)) return NaN
  return Math.round((tb - ta) / 86400000)
}

/** 日期加（减）N 天 → 'YYYY-MM-DD' */
function addDays (str, n) {
  const t = dayAnchor(str)
  if (isNaN(t)) return ''
  const d = new Date(t + Math.round(Number(n) || 0) * 86400000)
  return [d.getUTCFullYear(), pad2(d.getUTCMonth() + 1), pad2(d.getUTCDate())].join('-')
}

const WEEKDAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六']

/** 星期几（中文） */
function weekday (str) {
  const t = dayAnchor(str)
  if (isNaN(t)) return ''
  return WEEKDAYS[new Date(t).getUTCDay()]
}

/** 年份（用于"2027 年高考"这类文案） */
function yearOf (str) {
  const p = parseDate(str)
  return p ? p.y : 0
}

function pad2 (n) {
  return n < 10 ? '0' + n : String(n)
}

/* ============================================================================
 *  二、数值格式化
 * ========================================================================== */

/** 保留 digits 位小数（默认 2），返回字符串 */
function fmt (n, digits) {
  const v = Number(n)
  if (!isFinite(v)) return '--'
  const d = digits === undefined ? 2 : digits
  return v.toFixed(d)
}

/** 千分位金额（两位小数） */
function fmtMoney (n) {
  const v = Number(n)
  if (!isFinite(v)) return '--'
  const neg = v < 0
  const s = Math.abs(v).toFixed(2)
  const parts = s.split('.')
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return (neg ? '-' : '') + parts.join('.')
}

/** 取整并加千分位（用于天数、月数这类整数） */
function fmtInt (n) {
  const v = Math.round(Number(n) || 0)
  return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

/** 百分比（输入 0~1 或 0~100 由调用方决定） */
function fmtPercent (n, digits) {
  return fmt(n, digits === undefined ? 1 : digits) + '%'
}

/**
 * 宽松转数字（供各计算器的 compute 使用）
 * 输入框里存的是用户原始字符串，空串 / 半截输入（"1."）都要能安全处理
 * @param {*} v
 * @param {Number} [fallback=0] 无法转换时的返回值
 */
function num (v, fallback) {
  if (v === '' || v === null || v === undefined) return fallback === undefined ? 0 : fallback
  const n = Number(String(v).trim())
  return isFinite(n) ? n : fallback === undefined ? 0 : fallback
}

/** 判断某个字段当前是否应当显示（支持 showIf 条件字段） */
function isVisible (field, values) {
  if (typeof field.showIf !== 'function') return true
  try {
    return !!field.showIf(values)
  } catch (e) {
    return true
  }
}

/* ============================================================================
 *  三、计算器页面工厂
 * ========================================================================== */

/**
 * 生成一个计算器页面配置（直接交给 Page()）
 * @param {Object} spec
 *   id      工具标识
 *   title   页面标题
 *   intro   顶部一句话说明
 *   fields  字段定义数组（见下方 applyField 支持的 type）
 *   compute(values) → { primary, rows, notes, warning, ok, msg }
 *   tips    底部说明条目
 *   defaults 额外初始值（可选）
 */
function createCalcPage (spec) {
  const config = spec || {}
  const fields = config.fields || []

  /** 取字段初值（支持 defaultFn 以便"默认明年高考日期"这类动态默认值） */
  function initialValues () {
    const values = Object.assign({}, config.defaults || {})
    fields.forEach(function (f) {
      if (typeof f.defaultFn === 'function') {
        values[f.key] = f.defaultFn()
      } else if (f.default !== undefined) {
        values[f.key] = f.default
      } else if (f.type === 'rows') {
        values[f.key] = []
      } else {
        values[f.key] = ''
      }
    })
    return values
  }

  return {
    /** 原始 spec 挂在页面上：自测可以直接跑公式，不必绕界面 */
    __spec: config,

    data: {
      toolId: config.id,
      pageTitle: config.title,
      intro: config.intro || '',
      fields: fields,
      values: {},
      result: null,
      tips: config.tips || [],
      /** 结果是否已复制过（按钮文案反馈） */
      copied: false
    },

    onLoad () {
      this.setData({ values: initialValues() })
      this.recompute()
    },

    /** 回到页面时重算：倒计时这类结果会随时间变化，不能只在 onLoad 算一次 */
    onShow () {
      this.recompute()
    },

    /* ---------------- 输入事件（由 <calc-form> 抛出） ---------------- */

    /** 普通字段变化 */
    onFieldChange (e) {
      const d = (e && e.detail) || {}
      if (!d.key) return
      const values = Object.assign({}, this.data.values)
      values[d.key] = d.value

      // 联动钩子：某些字段变化会牵动别的字段
      // （例如"单位换算"换了类别，起止单位要跟着换成该类别的默认单位）
      let patch = null
      if (typeof config.onChange === 'function') {
        try {
          patch = config.onChange(values, d.key, d.value)
        } catch (err) {
          util.warn('[calc] onChange 异常', config.id, err)
        }
      }
      if (patch && typeof patch === 'object') {
        Object.keys(patch).forEach(function (k) {
          values[k] = patch[k]
        })
      }

      this.setData({ values: values, copied: false })
      this.recompute()
    },

    /** 动态行内某列变化 */
    onRowChange (e) {
      const d = (e && e.detail) || {}
      if (!d.key) return
      const list = (this.data.values[d.key] || []).slice()
      const row = Object.assign({}, list[d.index] || {})
      row[d.sub] = d.value
      list[d.index] = row
      this.setData({ ['values.' + d.key]: list, copied: false })
      this.recompute()
    },

    /** 追加一行 */
    onRowAdd (e) {
      const key = (e && e.detail && e.detail.key) || ''
      const field = findField(fields, key)
      if (!field) return
      const list = (this.data.values[key] || []).slice()
      const max = (field.rows && field.rows.max) || 30
      if (list.length >= max) {
        util.warn('[calc] 行数已达上限', key, max)
        return
      }
      list.push(Object.assign({}, (field.rows && field.rows.defaults) || {}))
      this.setData({ ['values.' + key]: list, copied: false })
      this.recompute()
    },

    /**
     * 删除一行
     * 动态行的初始状态就是 0 行，所以不能强制「至少保留一行」，
     * 否则刚添加的第一行会永远删不掉（GPA / 加权成绩都踩过）。
     */
    onRowRemove (e) {
      const d = (e && e.detail) || {}
      const list = (this.data.values[d.key] || []).slice()
      const index = Number(d.index)
      if (!list.length || index < 0 || index >= list.length) return
      list.splice(index, 1)
      this.setData({ ['values.' + d.key]: list, copied: false })
      this.recompute()
    },

    /** 恢复默认值 */
    onReset () {
      this.setData({ values: initialValues(), copied: false })
      this.recompute()
      util.log('[calc] 已恢复默认', config.id)
    },

    /* ---------------- 计算 ---------------- */

    /** 跑一遍公式并写入结果（frame 用于避免无意义的重算） */
    recompute () {
      if (typeof config.compute !== 'function') return null

      const values = this.data.values

      // 条件字段：按当前值决定显示哪些（例如"日期推算"模式不需要第二个日期）
      // optionsFn：选项随其它字段变化的字段（例如"单位换算"的单位列表取决于类别）
      const visible = fields
        .filter(function (f) {
          return isVisible(f, values)
        })
        .map(function (f) {
          let next = f
          if (typeof f.optionsFn === 'function') {
            let options = []
            try {
              options = f.optionsFn(values) || []
            } catch (err) {
              util.warn('[calc] optionsFn 异常', config.id, f.key, err)
            }
            next = Object.assign({}, f, { options: options })
          }
          // picker 需要知道"当前选中第几项"和"显示什么文案"
          if (next.type === 'picker') {
            const options = next.options || []
            let index = -1
            for (let i = 0; i < options.length; i++) {
              if (options[i].key === values[f.key]) {
                index = i
                break
              }
            }
            // 值不在当前选项里（例如换了类别）：退回第一项，避免选择器显示空白
            if (index < 0 && options.length) index = 0
            next = Object.assign({}, next, {
              selectedIndex: index < 0 ? 0 : index,
              selectedLabel: index < 0 ? '请选择' : options[index].label
            })
          }
          return next
        })

      let result = null
      try {
        result = config.compute(values, { today: today() })
      } catch (err) {
        util.warn('[calc] 计算异常', config.id, err)
        result = { ok: false, msg: '计算出错，请检查输入' }
      }
      this.setData({ result: result || null, fields: visible })
      return result
    },

    /* ---------------- 结果操作 ---------------- */

    /** 复制结果文本（计算器最常用的"带走结果"方式） */
    onCopyResult () {
      const text = buildCopyText(this.data.result, config.title)
      if (!text) {
        util.log('[calc] 无可复制的结果')
        return
      }
      const that = this
      wx.setClipboardData({
        data: text,
        success: function () {
          that.setData({ copied: true })
        },
        fail: function () {
          wx.showToast({ title: '复制失败', icon: 'none' })
        }
      })
    },

    onShareAppMessage () {
      return {
        title: config.title + '｜工具百宝囊',
        path: '/pages/index/index'
      }
    }
  }
}

/** 拼出可复制的纯文本结果（手机备忘录里能直接看懂的形式） */
function buildCopyText (result, title) {
  if (!result || result.ok === false || !result.primary) return ''
  const lines = [title]
  lines.push(result.primary.label + '：' + result.primary.value + (result.primary.unit ? ' ' + result.primary.unit : ''))
  ;(result.rows || []).forEach(function (r) {
    lines.push(r.k + '：' + r.v + (r.unit ? ' ' + r.unit : ''))
  })
  return lines.join('\n')
}

function findField (fields, key) {
  return (fields || []).filter(function (f) {
    return f.key === key
  })[0]
}

module.exports = {
  createCalcPage: createCalcPage,
  buildCopyText: buildCopyText,
  // 日期与数值工具（计算器 config 里会用到，也方便自测）
  parseDate: parseDate,
  formatDate: formatDate,
  today: today,
  daysBetween: daysBetween,
  addDays: addDays,
  weekday: weekday,
  yearOf: yearOf,
  fmt: fmt,
  fmtMoney: fmtMoney,
  fmtInt: fmtInt,
  fmtPercent: fmtPercent,
  num: num,
  isVisible: isVisible
}

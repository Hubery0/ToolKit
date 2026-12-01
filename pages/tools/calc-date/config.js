/**
 * ============================================================================
 *  日期计算器 —— 工具配置
 * ----------------------------------------------------------------------------
 *  两种最常被搜的日期问题：
 *    ① 两个日期相差多少天（算工龄、算恋爱天数、算项目周期、算诉讼时效）
 *    ② 从某天往后推 N 天是哪天（算还款日、算交期、算假期结束）
 *
 *  日期差一律先把两端归一到"日界"再相减，不直接用时间戳差值 ÷ 86400000，
 *  否则会出现 0.999 天被四舍五入成 1 天、或跨时区差一天的问题。
 * ============================================================================
 */
const calc = require('../../../utils/calc.js')

function compute (values, ctx) {
  const today = (ctx && ctx.today) || calc.today()
  const mode = values.mode || 'between'

  /* ---------------- 模式一：相差多少天 ---------------- */
  if (mode === 'between') {
    const from = values.from || today
    const to = values.to || today

    if (!calc.parseDate(from) || !calc.parseDate(to)) {
      return { ok: false, msg: '选上起始与结束日期，相差天数会立刻显示' }
    }

    const diff = calc.daysBetween(from, to)
    const absDays = Math.abs(diff)
    const later = diff >= 0 ? to : from
    const earlier = diff >= 0 ? from : to

    const notes = []
    if (absDays === 0) {
      notes.push('两个日期是同一天。')
    } else {
      notes.push('「' + earlier + '」到「' + later + '」共 ' + calc.fmtInt(absDays) + ' 天（不含起始当天）。')
      notes.push('如果要把起始当天也算进去（比如算工龄），用 ' + calc.fmtInt(absDays + 1) + ' 天。')
    }

    return {
      ok: true,
      primary: {
        label: absDays === 0 ? '两个日期相同' : '相差',
        value: calc.fmtInt(absDays),
        unit: absDays === 0 ? '' : '天'
      },
      rows: [
        { k: '约合周数', v: calc.fmt(absDays / 7, 1), unit: '周' },
        { k: '约合月数', v: calc.fmt(absDays / 30.44, 1), unit: '个月' },
        { k: '约合年数', v: calc.fmt(absDays / 365.25, 2), unit: '年' },
        { k: '含起始当天', v: calc.fmtInt(absDays + 1), unit: '天' },
        { k: '起始日期', v: earlier + ' ' + calc.weekday(earlier) },
        { k: '结束日期', v: later + ' ' + calc.weekday(later) }
      ],
      notes: notes
    }
  }

  /* ---------------- 模式二：往后推 N 天 ---------------- */
  const from = values.from || today
  if (!calc.parseDate(from)) {
    return { ok: false, msg: '选一个起始日期' }
  }

  const offset = calc.num(values.offset, 0)
  const result = calc.addDays(from, offset)
  const absOffset = Math.abs(Math.round(offset))
  const dirText = offset >= 0 ? '往后' : '往前'

  return {
    ok: true,
    primary: {
      label: dirText + ' ' + calc.fmtInt(absOffset) + ' 天是',
      value: result,
      unit: calc.weekday(result)
    },
    rows: [
      { k: '起始日期', v: from + ' ' + calc.weekday(from) },
      { k: '推算天数', v: (offset >= 0 ? '+' : '') + calc.fmtInt(offset), unit: '天' },
      { k: '相差周数', v: calc.fmt(absOffset / 7, 1), unit: '周' }
    ],
    notes: [
      '按自然日推进，跨越的周末与法定假日不跳过。',
      '想往前推就把天数填成负数（例如 -30）。'
    ]
  }
}

module.exports = calc.createCalcPage({
  id: 'calc-date',
  title: '日期计算器',
  intro: '算两个日期相差多少天，或者从某天往后推 N 天是哪天。',
  defaults: { mode: 'between', offset: 100 },
  fields: [
    {
      key: 'mode',
      type: 'select',
      label: '计算方式',
      default: 'between',
      options: [
        { key: 'between', label: '相差天数', desc: '两个日期' },
        { key: 'add', label: '日期推算', desc: '往后推 N 天' }
      ]
    },
    {
      key: 'from',
      type: 'date',
      label: '起始日期',
      defaultFn: function () {
        return calc.today()
      }
    },
    {
      key: 'to',
      type: 'date',
      label: '结束日期',
      defaultFn: function () {
        return calc.today()
      },
      showIf: function (values) {
        return (values.mode || 'between') === 'between'
      }
    },
    {
      key: 'offset',
      type: 'number',
      label: '推算天数',
      unit: '天',
      default: 100,
      placeholder: '100',
      showIf: function (values) {
        return values.mode === 'add'
      },
      hint: '正数往后推，负数往前推'
    }
  ],
  compute: compute,
  tips: [
    '相差天数按「不含起始当天」计算（日期相减的通行口径）；含起始当天的结果也一并列出。',
    '月数与年数按平均长度换算（一个月 30.44 天、一年 365.25 天），不是日历月。',
    '纯本机计算，不联网。'
  ]
})

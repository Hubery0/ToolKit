/**
 * ============================================================================
 *  考试倒计时 —— 工具配置（默认高考）
 * ----------------------------------------------------------------------------
 *  默认日期取「下一个 6 月 7 日」：高考首日多数省份是 6 月 7 日。
 *  日期可在选择器里改成任意考试（考研、中考、四六级、面试……）。
 *
 *  关键实现：今天从 ctx.today 注入，不在 compute 里读 Date。
 *  这样公式是纯函数，可以拿固定日期做断言（"距 2027-06-07 还有多少天"必须每次都一样），
 *  否则跨天跑测试就会飘。
 * ============================================================================
 */
const calc = require('../../../utils/calc.js')

/** 下一个 6 月 7 日（若今年还没到就用今年，否则用明年） */
function nextGaokaoDate () {
  const today = calc.today()
  const year = calc.yearOf(today)
  const thisYear = year + '-06-07'
  return calc.daysBetween(today, thisYear) >= 0 ? thisYear : year + 1 + '-06-07'
}

/** 当年的 6 月 7 日与次年的，供快捷选择 */
function gaokaoQuickDates () {
  const next = nextGaokaoDate()
  const year = calc.yearOf(next)
  return [
    { label: year + ' 年高考', value: next },
    { label: year + 1 + ' 年高考', value: year + 1 + '-06-07' }
  ]
}

function compute (values, ctx) {
  const today = (ctx && ctx.today) || calc.today()
  const target = values.date

  if (!calc.parseDate(target)) {
    return { ok: false, msg: '选一个考试日期，倒计时会立刻显示' }
  }

  const days = calc.daysBetween(today, target)
  const year = calc.yearOf(target)
  const targetWeekday = calc.weekday(target)
  const notes = []

  // 今天就是考试日
  if (days === 0) {
    return {
      ok: true,
      primary: { label: '就是今天', value: '高考加油', unit: '' },
      rows: [
        { k: '考试日期', v: target },
        { k: '今天', v: today + ' ' + calc.weekday(today) }
      ],
      notes: ['放平心态，正常发挥就是最好的结果。']
    }
  }

  // 已经过了（提示改成下一场）
  if (days < 0) {
    const passed = Math.abs(days)
    return {
      ok: true,
      primary: { label: '这场考试已过去', value: calc.fmtInt(passed), unit: '天' },
      rows: [
        { k: '考试日期', v: target + ' ' + targetWeekday },
        { k: '今天', v: today }
      ],
      notes: ['把日期改成下一场考试（比如 ' + (year + 1) + '-06-07），倒计时会重新开始。']
    }
  }

  // 正常倒计时
  const weeks = days / 7
  const months = days / 30.44
  const notes2 = notes
  notes2.push('按自然日计算，含周末与假期，不含考试当天。')

  if (days <= 30) {
    notes2.push('最后一个月：比刷更多题更重要的，是把作息和心态调稳。')
  } else if (days <= 100) {
    notes2.push('进入百日冲刺阶段：优先补最薄弱、最容易提分的那一科。')
  }

  return {
    ok: true,
    primary: {
      label: '距离 ' + year + ' 年考试还有',
      value: calc.fmtInt(days),
      unit: '天'
    },
    rows: [
      { k: '约合周数', v: calc.fmt(weeks, 1), unit: '周' },
      { k: '约合月数', v: calc.fmt(months, 1), unit: '个月' },
      { k: '考试日期', v: target + ' ' + targetWeekday },
      { k: '今天', v: today + ' ' + calc.weekday(today) }
    ],
    notes: notes2
  }
}

module.exports = calc.createCalcPage({
  id: 'calc-gaokao',
  title: '考试倒计时',
  intro: '默认是高考（多数省份 6 月 7 日首考），也可以改成考研、中考等任意日期。',
  fields: [
    {
      key: 'date',
      type: 'date',
      label: '考试日期',
      defaultFn: nextGaokaoDate,
      quickDates: gaokaoQuickDates(),
      hint: '默认已选下一个 6 月 7 日'
    }
  ],
  compute: compute,
  tips: [
    '倒计时按自然日计算，每天 0 点自动更新（重新进入页面即刷新）。',
    '「已过去」说明这场考试日期已经过了，改成下一场即可。',
    '纯本机计算，不联网、不上传。'
  ]
})

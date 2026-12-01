/**
 * ============================================================================
 *  年龄与工龄 —— 工具配置
 * ----------------------------------------------------------------------------
 *  精确到「X 岁 Y 个月 Z 天」：不能只用 (今天 − 生日) / 365，那样会差几天。
 *  正确做法是按年月日逐级借位（month/day 不够就向前借），下面就是这个算法。
 *
 *  不做的部分：
 *    · 虚岁、生肖 —— 都要按农历算，没有农历数据算不准，宁可不给（会给错的就是错的）
 *    · 星座可以算，因为它只依赖公历月日
 * ============================================================================
 */
const calc = require('../../../utils/calc.js')

/** 星座区间（公历） */
const ZODIAC = [
  { key: 'capricorn', label: '摩羯座', from: [12, 22], to: [1, 19] },
  { key: 'aquarius', label: '水瓶座', from: [1, 20], to: [2, 18] },
  { key: 'pisces', label: '双鱼座', from: [2, 19], to: [3, 20] },
  { key: 'aries', label: '白羊座', from: [3, 21], to: [4, 19] },
  { key: 'taurus', label: '金牛座', from: [4, 20], to: [5, 20] },
  { key: 'gemini', label: '双子座', from: [5, 21], to: [6, 21] },
  { key: 'cancer', label: '巨蟹座', from: [6, 22], to: [7, 22] },
  { key: 'leo', label: '狮子座', from: [7, 23], to: [8, 22] },
  { key: 'virgo', label: '处女座', from: [8, 23], to: [9, 22] },
  { key: 'libra', label: '天秤座', from: [9, 23], to: [10, 23] },
  { key: 'scorpio', label: '天蝎座', from: [10, 24], to: [11, 22] },
  { key: 'sagittarius', label: '射手座', from: [11, 23], to: [12, 21] }
]

function zodiacOf (m, d) {
  const found = ZODIAC.filter(function (z) {
    const [fm, fd] = z.from
    const [tm, td] = z.to
    if (fm <= tm) return (m === fm && d >= fd) || (m === tm && d <= td)
    // 跨年（摩羯）
    return (m === fm && d >= fd) || (m === tm && d <= td)
  })[0]
  return found ? found.label : ''
}

/**
 * 按年月日逐级借位，算出精确的「X 年 Y 月 Z 天」
 * @returns {{years, months, days, totalDays}}
 */
function ageBetween (fromStr, toStr) {
  const a = calc.parseDate(fromStr)
  const b = calc.parseDate(toStr)
  if (!a || !b) return null

  let years = b.y - a.y
  let months = b.m - a.m
  let days = b.d - a.d

  if (days < 0) {
    months -= 1
    // 借上一个月的天数：优先用结束日所在月的前一个月的实际天数
    const prevMonth = new Date(Date.UTC(b.y, b.m - 1, 0)) // 上个月最后一天
    days += prevMonth.getUTCDate()
  }
  if (months < 0) {
    years -= 1
    months += 12
  }

  const totalDays = calc.daysBetween(fromStr, toStr)
  return { years: years, months: months, days: days, totalDays: totalDays }
}

/** 下一个生日（把生日平移到今年/明年） */
function nextBirthday (birthStr, todayStr) {
  const b = calc.parseDate(birthStr)
  const t = calc.parseDate(todayStr)
  if (!b || !t) return null

  const thisYear = t.y + '-' + pad2(b.m) + '-' + pad2(b.d)
  // 2 月 29 日出生：平年没有这天，按 3 月 1 日算（并说明）
  const exists = calc.parseDate(thisYear) !== null
  const candidate = exists ? thisYear : t.y + '-03-01'
  const diff = calc.daysBetween(todayStr, candidate)
  if (diff >= 0) return { date: candidate, days: diff, adjusted: !exists }
  const nextYear = t.y + 1 + '-' + pad2(b.m) + '-' + pad2(b.d)
  const exists2 = calc.parseDate(nextYear) !== null
  const candidate2 = exists2 ? nextYear : t.y + 1 + '-03-01'
  return { date: candidate2, days: calc.daysBetween(todayStr, candidate2), adjusted: !exists2 }
}

function pad2 (n) {
  return n < 10 ? '0' + n : String(n)
}

function compute (values, ctx) {
  const today = (ctx && ctx.today) || calc.today()
  const start = values.startDate
  const end = values.endDate || today
  const mode = values.mode || 'age'

  if (!calc.parseDate(start)) {
    return { ok: false, msg: '选上出生日期（或入职日期），结果会自动算出来' }
  }
  if (!calc.parseDate(end)) {
    return { ok: false, msg: '结束日期不合法' }
  }

  const days = calc.daysBetween(start, end)
  if (days < 0) {
    return {
      ok: false,
      msg: '结束日期早于起始日期。想算"从今天到某天还有多久"，请用「日期计算器」或「考试倒计时」。'
    }
  }

  const age = ageBetween(start, end)
  const isAge = mode === 'age'
  const startParsed = calc.parseDate(start)

  const notes = []
  if (isAge) {
    notes.push('周岁按公历精确到天（year/month/day 逐级借位），与派出所登记口径一致。')
    notes.push('不提供虚岁与生肖：两者都按农历计算，没有农历数据会算错，宁可不给。')
  } else {
    notes.push('工龄/司龄按自然日计算；入职当天是否计入请按公司口径（含当天即 ' + calc.fmtInt(days + 1) + ' 天）。')
  }

  const rows = [
    { k: '总天数', v: calc.fmtInt(days), unit: '天' },
    { k: '约合月数', v: calc.fmt(days / 30.44, 1), unit: '个月' }
  ]

  if (isAge) {
    const next = nextBirthday(start, end)
    if (next) {
      rows.push({ k: '下一个生日', v: next.date + ' ' + calc.weekday(next.date) })
      rows.push({ k: '距生日还有', v: next.days === 0 ? '就是今天' : calc.fmtInt(next.days) + ' 天' })
      if (next.adjusted) notes.push('2 月 29 日出生，平年按 3 月 1 日过生日。')
    }
    rows.push({ k: '星座', v: zodiacOf(startParsed.m, startParsed.d) })
  }

  return {
    ok: true,
    primary: {
      label: isAge ? '周岁' : '工龄 / 时长',
      value: age.years + ' 年 ' + age.months + ' 个月 ' + age.days + ' 天',
      small: true
    },
    rows: rows,
    notes: notes
  }
}

module.exports = calc.createCalcPage({
  id: 'calc-age',
  title: '年龄与工龄',
  intro: '按日期精确算出周岁（几岁几个月零几天），也能算工龄、恋爱天数、项目周期。',
  defaults: { mode: 'age' },
  fields: [
    {
      key: 'mode',
      type: 'select',
      label: '算哪一种',
      default: 'age',
      options: [
        { key: 'age', label: '周岁', desc: '出生日期' },
        { key: 'work', label: '工龄时长', desc: '入职日期' }
      ]
    },
    {
      key: 'startDate',
      type: 'date',
      label: '起始日期',
      defaultFn: function () {
        return calc.addDays(calc.today(), -365 * 25)
      },
      hint: '出生日期或入职日期'
    },
    {
      key: 'endDate',
      type: 'date',
      label: '截止日期',
      defaultFn: function () {
        return calc.today()
      },
      hint: '默认到今天'
    }
  ],
  compute: compute,
  tips: [
    '周岁按公历精确到天，算法是年月日逐级借位，不是简单除以 365。',
    '不提供虚岁与生肖：都需要农历数据，没有把握算准就不给。',
    '工龄是否含入职当天因公司而异，结果里把两种口径都列了出来。',
    '纯本机计算，不联网。'
  ]
})

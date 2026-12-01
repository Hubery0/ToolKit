/**
 * 年终奖个税（全年一次性奖金单独计税）
 * ----------------------------------------------------------------------------
 *  规则（财政部 税务总局公告 2023 年第 30 号，延续至 2027-12-31）：
 *    · 奖金 ÷ 12 找到适用税率与速算扣除数；
 *    · 应纳税额 = 奖金 × 税率 − 速算扣除数；
 *    · 当月工资低于 5000 元时，先用奖金补足差额，再按剩余部分计税。
 *
 *  这里只算「单独计税」，不合并综合所得。两种方式哪个更省，需要结合全年收入，
 *  本工具不替用户做这个判断。
 * ============================================================================
 */
const calc = require('../../../utils/calc.js')

/** 月度税率表（全年一次性奖金按月均额查表） */
const BRACKETS = [
  { upTo: 3000, rate: 0.03, deduct: 0 },
  { upTo: 12000, rate: 0.1, deduct: 210 },
  { upTo: 25000, rate: 0.2, deduct: 1410 },
  { upTo: 35000, rate: 0.25, deduct: 2660 },
  { upTo: 55000, rate: 0.3, deduct: 4410 },
  { upTo: 80000, rate: 0.35, deduct: 7160 },
  { upTo: Infinity, rate: 0.45, deduct: 15160 }
]

function bracketOf (monthly) {
  return (
    BRACKETS.filter(function (b) {
      return monthly <= b.upTo
    })[0] || BRACKETS[BRACKETS.length - 1]
  )
}

function compute (values) {
  const bonus = calc.num(values.bonus, 0)
  const salary = calc.num(values.salary, 0)

  if (bonus <= 0) return { ok: false, msg: '填上年终奖金额（元）' }
  if (bonus > 100000000) return { ok: false, msg: '金额过大，请检查输入' }
  if (salary < 0) return { ok: false, msg: '当月工资不能为负数' }

  // 当月工资低于 5000 时，先用奖金补差
  const gap = salary < 5000 ? 5000 - salary : 0
  const taxableBonus = Math.max(0, bonus - gap)
  const monthly = taxableBonus / 12
  const bracket = bracketOf(monthly)
  const tax = Math.max(0, taxableBonus * bracket.rate - bracket.deduct)
  const net = bonus - tax
  const burden = bonus ? (tax / bonus) * 100 : 0

  const rows = [
    { k: '应纳税所得额', v: calc.fmtMoney(taxableBonus), unit: '元' },
    { k: '月均（÷12）', v: calc.fmtMoney(monthly), unit: '元' },
    { k: '适用税率', v: calc.fmt(bracket.rate * 100, 0), unit: '%' },
    { k: '速算扣除数', v: calc.fmtMoney(bracket.deduct), unit: '元' },
    { k: '应纳税额', v: calc.fmtMoney(tax), unit: '元' },
    { k: '实际税负率', v: calc.fmt(burden, 2), unit: '%' }
  ]

  if (gap > 0) {
    rows.unshift({ k: '工资低于 5000 的差额', v: calc.fmtMoney(gap), unit: '元' })
  }

  const notes = [
    '单独计税：奖金 ÷ 12 查月度税率表，再用「奖金 × 税率 − 速算扣除数」计算。',
    '该优惠政策延续至 2027 年 12 月 31 日，且一个纳税年度内只能用一次。',
    '未考虑专项附加扣除、三险一金等，实际到手以单位申报为准。'
  ]

  return {
    ok: true,
    primary: { label: '税后到手', value: calc.fmtMoney(net), unit: '元' },
    rows: rows,
    notes: notes,
    warning: '年终奖也可以选择并入综合所得计税，哪种更省取决于全年收入，本工具只算单独计税。'
  }
}

module.exports = calc.createCalcPage({
  id: 'calc-bonus-tax',
  title: '年终奖个税',
  intro: '按全年一次性奖金单独计税，算清年终奖要交多少税、到手多少。',
  defaults: { bonus: 30000, salary: 10000 },
  fields: [
    {
      key: 'bonus',
      type: 'number',
      label: '年终奖',
      unit: '元',
      default: 30000,
      placeholder: '30000',
      hint: '税前金额'
    },
    {
      key: 'salary',
      type: 'number',
      label: '当月工资',
      unit: '元',
      default: 10000,
      placeholder: '10000',
      hint: '低于 5000 元时，会用奖金补足差额后再计税'
    }
  ],
  compute: compute,
  tips: [
    '只计算「单独计税」，不合并全年综合所得。',
    '政策延续至 2027-12-31，一个纳税年度只能用一次。',
    '未考虑专项附加扣除与三险一金，结果仅供参考。',
    '纯本机计算，金额不上传。'
  ]
})

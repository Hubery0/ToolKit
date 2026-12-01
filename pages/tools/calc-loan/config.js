/**
 * ============================================================================
 *  房贷计算器 —— 工具配置
 * ----------------------------------------------------------------------------
 *  两种还款方式的差别，很多人是签了合同才搞明白：
 *
 *   等额本息：每月还的钱一样多。前期利息占比高、本金还得慢，总利息更多。
 *             月供 = P·i·(1+i)^n ÷ ((1+i)^n − 1)
 *   等额本金：每月还的本金一样多，利息逐月减少，所以月供逐月递减。
 *             首月 = P/n + P·i，第 k 月利息 = i·(P − (k−1)·P/n)
 *             总利息 = P·i·(n+1)/2（等差数列求和，不用逐月累加）
 *
 *  P = 贷款本金，i = 月利率 = 年利率/12，n = 还款月数
 * ============================================================================
 */
const calc = require('../../../utils/calc.js')

/** 等额本息：每月固定还款额 */
function equalInstallment (P, i, n) {
  if (i <= 0) return P / n
  const pow = Math.pow(1 + i, n)
  return (P * i * pow) / (pow - 1)
}

/** 等额本金：首月月供（之后逐月递减） */
function equalPrincipalFirst (P, i, n) {
  return P / n + P * i
}

/** 等额本金：末月月供 */
function equalPrincipalLast (P, i, n) {
  const principal = P / n
  return principal + principal * i
}

/** 等额本金：总利息（等差数列求和） */
function equalPrincipalInterest (P, i, n) {
  return (P * i * (n + 1)) / 2
}

function compute (values) {
  const amount = calc.num(values.amount, 0) // 万元
  const rate = calc.num(values.rate, 0) // 年利率 %
  const years = calc.num(values.years, 0)
  const mode = values.mode || 'equal'

  if (amount <= 0) {
    return { ok: false, msg: '填上贷款金额与年限，结果会自动算出来' }
  }
  if (years <= 0) {
    return { ok: false, msg: '贷款年限要大于 0 年' }
  }

  const P = amount * 10000
  const i = rate / 100 / 12
  const n = Math.round(years * 12)

  let primary
  let totalInterest
  let rows
  const notes = []

  if (mode === 'principal') {
    // 等额本金
    const first = equalPrincipalFirst(P, i, n)
    const last = equalPrincipalLast(P, i, n)
    totalInterest = equalPrincipalInterest(P, i, n)
    primary = { label: '首月月供', value: calc.fmtMoney(first), unit: '元' }
    rows = [
      { k: '末月月供', v: calc.fmtMoney(last), unit: '元' },
      { k: '每月递减', v: calc.fmtMoney((P / n) * i), unit: '元' },
      { k: '还款月数', v: n + ' 期' },
      { k: '总利息', v: calc.fmtMoney(totalInterest), unit: '元' }
    ]
    notes.push('等额本金：每月还的本金相同，利息逐月减少，所以月供逐月递减。')
  } else {
    // 等额本息
    const monthly = equalInstallment(P, i, n)
    totalInterest = monthly * n - P
    primary = { label: '每月月供', value: calc.fmtMoney(monthly), unit: '元' }
    rows = [
      { k: '还款月数', v: n + ' 期' },
      { k: '总利息', v: calc.fmtMoney(totalInterest), unit: '元' }
    ]
    notes.push('等额本息：每月还款额固定，前期利息占比高、本金还得慢。')
  }

  const total = P + totalInterest
  rows.push({ k: '总还款', v: calc.fmtMoney(total), unit: '元' })
  rows.push({ k: '贷款本金', v: calc.fmtMoney(P), unit: '元' })
  rows.push({
    k: '利息占本金',
    v: calc.fmt((totalInterest / P) * 100, 1),
    unit: '%'
  })

  const warning = []
  if (i <= 0) {
    warning.push('年利率填了 0，按无息贷款计算。')
  } else {
    notes.push('月利率 = 年利率 ÷ 12 = ' + calc.fmt(i * 100, 4) + '%，共 ' + n + ' 期。')
  }
  notes.push('未考虑利率调整（LPR 浮动）、提前还款与手续费，实际以银行还款计划表为准。')

  return {
    ok: true,
    primary: primary,
    rows: rows,
    notes: notes,
    warning: warning.join(' ')
  }
}

module.exports = calc.createCalcPage({
  id: 'calc-loan',
  title: '房贷计算器',
  intro: '算月供与总利息，等额本息和等额本金可以对比着看。',
  defaults: { mode: 'equal', years: 30, rate: 3.5, amount: 100 },
  fields: [
    {
      key: 'amount',
      type: 'number',
      label: '贷款金额',
      unit: '万元',
      placeholder: '100',
      default: 100,
      slider: true,
      min: 1,
      max: 1000,
      step: 1
    },
    {
      key: 'rate',
      type: 'number',
      label: '年利率',
      unit: '%',
      placeholder: '3.5',
      default: 3.5,
      chips: [
        { value: 3.1, label: '3.1%' },
        { value: 3.5, label: '3.5%' },
        { value: 4.2, label: '4.2%' },
        { value: 4.9, label: '4.9%' }
      ],
      hint: '首套房常见 3%~4%；公积金贷款更低，按实际合同填'
    },
    {
      key: 'years',
      type: 'number',
      label: '贷款年限',
      unit: '年',
      placeholder: '30',
      default: 30,
      slider: true,
      min: 1,
      max: 30,
      step: 1
    },
    {
      key: 'mode',
      type: 'select',
      label: '还款方式',
      default: 'equal',
      options: [
        { key: 'equal', label: '等额本息', desc: '每月一样' },
        { key: 'principal', label: '等额本金', desc: '逐月递减' }
      ],
      hint: '等额本息月供固定但总利息多；等额本金总利息少但前期压力大'
    }
  ],
  compute: compute,
  tips: [
    '等额本息总利息更多但月供固定；等额本金总利息更少但前几年月供高，适合有提前还款打算的人。',
    '「每月递减」只对等额本金有意义：每月少还这么多利息。',
    '利率按合同固定计算，未考虑 LPR 浮动、提前还款与手续费。',
    '计算在你手机上完成，不上传任何数据。'
  ]
})

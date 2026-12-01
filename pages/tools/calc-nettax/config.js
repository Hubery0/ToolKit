/**
 * ============================================================================
 *  个税反算（税后 → 税前） —— 工具配置
 * ----------------------------------------------------------------------------
 *  面试谈薪最常见的问题："我想每月到手 15000，税前该要多少？"
 *
 *  正算（税前→税后）是确定的分段函数；反算没有现成公式（累计预扣使分段更多），
 *  所以用**二分法求根**：到手是税前的严格单调增函数（最高边际税率 45% < 100%），
 *  二分 80 次后精度远小于 1 分钱，而且不会在税率档边界上算错。
 *  求完再做一次正算复核，把残差也显示出来 —— 用户能看到"确实对得上"。
 *
 *  同样支持五险一金 / 六险二金两种方案：六险二金的年金个人缴费会减少到手，
 *  但其中不超 4% 的部分又能少缴税，两种情况都要算对。
 * ============================================================================
 */
const calc = require('../../../utils/calc.js')
const tax = require('../../../utils/china-tax.js')

const HOUSING_OPTIONS = [
  { key: 5, label: '5%' },
  { key: 7, label: '7%' },
  { key: 12, label: '12%' },
  { key: 0, label: '不缴' }
]

function compute (values) {
  const target = calc.num(values.targetNet, 0)
  if (target <= 0) {
    return { ok: false, msg: '填上你想到手的月工资，税前会自动反推出来' }
  }
  if (target > 500000) {
    return { ok: false, msg: '目标到手金额过大（超过 50 万/月），请确认是否填错' }
  }

  const opts = {
    plan: values.plan,
    housingRate: calc.num(values.housingFund, 12),
    supplementMedical: calc.num(values.supplementMedical, 0),
    annuityPersonal: calc.num(values.annuityPersonal, 0),
    special: calc.num(values.special, 0)
  }
  const plan = tax.grossFromNet(target, opts)

  if (!plan || !isFinite(plan.gross)) {
    return { ok: false, msg: '反推失败，请检查输入' }
  }

  const isFull = plan.isFullPlan
  const rows = [
    { k: '目标到手', v: calc.fmtMoney(target), unit: '元/月' },
    { k: '正算复核到手', v: calc.fmtMoney(plan.averageNet), unit: '元/月' },
    { k: '复核残差', v: calc.fmt(plan.residual, 3), unit: '元' },
    { k: isFull ? '每月个人缴费合计' : '每月五险一金', v: calc.fmtMoney(plan.insurance.total), unit: '元' }
  ]
  if (isFull) {
    const annuity = plan.insurance.items.filter(function (i) {
      return i.key === 'annuity'
    })[0]
    if (annuity) rows.push({ k: '其中：企业年金（个人）', v: calc.fmtMoney(annuity.amount), unit: '元' })
    rows.push({ k: '其中：可税前扣除', v: calc.fmtMoney(plan.taxDeductible), unit: '元' })
  }
  rows.push(
    { k: '全年个税', v: calc.fmtMoney(plan.yearTax), unit: '元' },
    { k: '全年税前', v: calc.fmtMoney(plan.yearGross), unit: '元' },
    { k: '全年到手', v: calc.fmtMoney(plan.yearNet), unit: '元' },
    { k: '税负率（个税 ÷ 税前）', v: calc.fmt(plan.taxRate * 100, 1), unit: '%' }
  )

  const notes = [
    '反推用二分法求根：到手是税前的单调递增函数，所以能唯一定出税前金额。',
    '这里的"到手"是全年平均口径 —— 累计预扣预缴会让前几个月到手偏多、后几个月偏少。',
    '假设社保基数等于税前工资；若公司按最低基数缴，实际税前会与结果不同。'
  ]
  if (isFull) {
    notes.push('六险二金口径：企业年金个人缴费中不超计税基数 4% 的部分可税前扣除，超出部分并入当月工资计税。')
  }

  const warning = []
  if (Math.abs(plan.residual) > 0.05) {
    warning.push('复核残差 ' + calc.fmt(plan.residual, 2) + ' 元，结果可能不够精确。')
  }

  return {
    ok: true,
    primary: {
      label: '税前月薪（约）',
      value: calc.fmtMoney(plan.gross),
      unit: '元'
    },
    rows: rows,
    notes: notes,
    warning: warning.join(' ')
  }
}

module.exports = calc.createCalcPage({
  id: 'calc-nettax',
  title: '个税反算',
  intro: '知道想到手多少，反推税前工资该谈多少。支持五险一金与六险二金两种方案。',
  defaults: { targetNet: 15000, housingFund: 12, plan: 'basic', annuityPersonal: 2, supplementMedical: 0, special: 0 },
  fields: [
    {
      key: 'targetNet',
      type: 'number',
      label: '想到手的月工资',
      unit: '元',
      default: 15000,
      placeholder: '15000',
      hint: '按全年平均口径（累计预扣下每月到手会略有差异）'
    },
    tax.planSelectorField(),
    {
      key: 'housingFund',
      type: 'select',
      label: '公积金比例',
      default: 12,
      options: HOUSING_OPTIONS
    }
  ]
    .concat(tax.planExtraFields())
    .concat([
      {
        key: 'special',
        type: 'number',
        label: '专项附加扣除',
        unit: '元/月',
        default: 0,
        placeholder: '0',
        hint: '子女教育、房贷利息、赡养老人等每月可抵扣的合计金额'
      }
    ]),
  compute: compute,
  tips: [
    '结果已做正算复核：用反推出的税前再算一遍到手，应当与目标一致（残差小于 1 分钱）。',
    '六险二金会把企业年金个人缴费算进去：它减少当月到手，但其中不超 4% 的部分可少缴个税。',
    '谈薪时税前通常按整千取整，可以往上取一点留出余量。',
    '不含年终奖与各地社保基数差异。'
  ]
})

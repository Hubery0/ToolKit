/**
 * ============================================================================
 *  社保公积金明细（五险一金 / 六险二金） —— 工具配置
 * ----------------------------------------------------------------------------
 *  工资计算器只给一个"每月个人缴费"总额，这个工具把它拆开，并支持两种方案：
 *
 *    五险一金：养老 8% + 医疗 2% + 失业 0.5% + 公积金，工伤与生育个人不缴
 *    六险二金：上面这些 + 补充医疗保险 + 企业年金
 *
 *  单位侧也一并列出（这才是你的真实用人成本）：
 *    五险一金：养老 16% + 医疗 9.5% + 失业 0.5% + 工伤 0.2% + 公积金
 *    六险二金：再加 企业年金单位缴费（不超工资总额 8%，单位+个人合计不超 12%）
 * ============================================================================
 */
const calc = require('../../../utils/calc.js')
const tax = require('../../../utils/china-tax.js')

/** 公积金档位（各地常见 5% / 7% / 12%） */
const HOUSING_OPTIONS = [
  { key: 5, label: '5%' },
  { key: 7, label: '7%' },
  { key: 12, label: '12%' },
  { key: 0, label: '不缴' }
]

function compute (values) {
  const base = calc.num(values.base, 0)
  if (base <= 0) {
    return { ok: false, msg: '填上缴费基数（一般是税前工资），明细会立刻算出来' }
  }

  const opts = {
    plan: values.plan,
    housingRate: calc.num(values.housingFund, 12),
    supplementMedical: calc.num(values.supplementMedical, 0),
    annuityPersonal: calc.num(values.annuityPersonal, 0),
    annuityEmployer: calc.num(values.annuityEmployer, 4)
  }
  const isFull = tax.isFullPlan(opts.plan)

  const personal = tax.personalContributions(base, opts)
  const employer = tax.employerContributions(base, opts)

  const rows = personal.items.map(function (item) {
    const rateText = item.fixed ? '固定' : item.rate + '%'
    return { k: item.label + '（' + rateText + '）', v: calc.fmtMoney(item.amount), unit: '元' }
  })
  rows.push({ k: '个人合计', v: calc.fmtMoney(personal.total), unit: '元' })

  if (isFull) {
    rows.push({ k: '其中可税前扣除', v: calc.fmtMoney(personal.taxDeductible), unit: '元' })
    if (personal.annuityExcess > 0) {
      rows.push({ k: '年金超 4% 需计税', v: calc.fmtMoney(personal.annuityExcess), unit: '元' })
    }
  }

  employer.items.forEach(function (item) {
    rows.push({ k: '单位 ' + item.label + '（' + item.rate + '%）', v: calc.fmtMoney(item.amount), unit: '元' })
  })
  rows.push({ k: '单位合计', v: calc.fmtMoney(employer.total), unit: '元' })
  rows.push({ k: '单位用人成本（基数 + 单位部分）', v: calc.fmtMoney(base + employer.total), unit: '元' })
  rows.push({ k: '个人 + 单位合计进账户', v: calc.fmtMoney(personal.total + employer.total), unit: '元' })

  const notes = [
    '工伤与生育保险由单位缴纳，个人不承担 —— 记错这一项的人很多。',
    '住房公积金个人与单位同比例缴纳，两部分都进你的公积金账户。',
    '单位比例按通用口径估算（工伤按 0.2%，行业间浮动 0.2%~1.9%），各地差异较大。'
  ]

  if (isFull) {
    notes.push('六险二金 = 五险一金 + 补充医疗保险 + 企业年金。')
    notes.push('企业年金个人缴费中，不超过本人缴费工资计税基数 4% 的部分可税前扣除；单位缴费计入个人账户时暂不缴个税，领取时再计。')
    notes.push('企业年金是强制储蓄：钱在你自己账户里，退休或符合条件离职时可领取。')
  } else {
    notes.push('如果公司提供补充医疗或企业年金，把「缴费方案」切成六险二金再算一次。')
  }

  const warning = []
  if (tax.normalizePlan(opts).housingRate === 0) warning.push('公积金比例填了 0，即不缴公积金。')
  if (isFull && opts.annuityEmployer > 8) warning.push('单位年金缴费超过工资总额 8% 的上限，请确认。')
  if (isFull && opts.annuityPersonal + opts.annuityEmployer > 12) {
    warning.push('单位与个人年金合计超过 12% 的政策上限，请确认。')
  }
  warning.push('社保基数有上下限（多为当地社平工资的 60%~300%），请按实际缴费基数填写。')

  return {
    ok: true,
    primary: {
      label: '个人每月扣除',
      value: calc.fmtMoney(personal.total),
      unit: '元'
    },
    rows: rows,
    notes: notes,
    warning: warning.join(' ')
  }
}

module.exports = calc.createCalcPage({
  id: 'calc-insurance',
  title: '社保公积金明细',
  intro: '五险一金或六险二金，逐项拆开看每月扣多少，顺便算算单位为你缴了多少。',
  defaults: { base: 20000, housingFund: 12, plan: 'basic', annuityPersonal: 2, annuityEmployer: 4, supplementMedical: 0 },
  fields: [
    {
      key: 'base',
      type: 'number',
      label: '缴费基数',
      unit: '元',
      default: 20000,
      placeholder: '20000',
      hint: '一般是税前工资；有上下限（当地社平工资的 60%~300%）'
    },
    tax.planSelectorField(),
    {
      key: 'housingFund',
      type: 'select',
      label: '公积金比例',
      default: 12,
      options: HOUSING_OPTIONS,
      hint: '单位与个人各缴一份，个人部分就是工资里扣的那笔'
    }
  ]
    // 六险二金才显示的项（含单位侧年金比例）
    .concat(tax.planExtraFields({ withEmployer: true })),
  compute: compute,
  tips: [
    '个人缴纳比例：养老 8% + 医疗 2% + 失业 0.5% = 10.5%，公积金另算；工伤与生育个人不缴。',
    '六险二金多出两项：补充医疗保险（多数由单位全额缴，个人为 0）与企业年金（个人常见 1%~4%）。',
    '企业年金个人缴费不超过计税基数 4% 的部分可税前扣除，超出部分要并入当月工资计税。',
    '单位比例各地差异大（尤其工伤按行业浮动），「单位缴纳」仅供了解用人成本。',
    '纯本机计算，工资数据不上传。'
  ]
})

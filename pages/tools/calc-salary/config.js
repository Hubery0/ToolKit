/**
 * ============================================================================
 *  工资计算器 —— 工具配置
 * ----------------------------------------------------------------------------
 *  算「税前 → 税后到手」：
 *    · 五险一金个人部分（养老 8% + 医疗 2% + 失业 0.5% + 公积金）
 *    · 个税按**累计预扣预缴法**：前几个月税少、后几个月税多
 *
 *  税率与比例都放在公共层 utils/china-tax.js，与「五险一金明细」「个税反算」
 *  共用同一套口径 —— 三处各写一份税率表迟早会打架。
 *
 *  不做的部分（都会在说明里讲清楚，不装作能算）：
 *    · 年终奖单独计税：政策与算法独立，混进来会让结果失真
 *    · 各地社保基数上下限：需要当地社平工资，只有用户自己知道
 * ============================================================================
 */
const calc = require('../../../utils/calc.js')
const tax = require('../../../utils/china-tax.js')

const HOUSING_CHIPS = [
  { value: 5, label: '5%' },
  { value: 7, label: '7%' },
  { value: 12, label: '12%' },
  { value: 0, label: '不缴' }
]

function compute (values) {
  const gross = calc.num(values.gross, 0)
  if (gross <= 0) {
    return { ok: false, msg: '填上月薪（税前），结果会自动算出来' }
  }

  // 社保基数默认等于税前工资；有上下限的公司/城市请自行填实际基数
  const baseInput = calc.num(values.base, 0)
  const plan = tax.salaryPlan({
    gross: gross,
    base: baseInput > 0 ? baseInput : gross,
    plan: values.plan,
    housingRate: calc.num(values.housingFund, 12),
    supplementMedical: calc.num(values.supplementMedical, 0),
    annuityPersonal: calc.num(values.annuityPersonal, 0),
    special: calc.num(values.special, 0)
  })

  const isFull = plan.isFullPlan
  const rows = [
    { k: '全年到手合计', v: calc.fmtMoney(plan.yearNet), unit: '元' },
    { k: '首月到手', v: calc.fmtMoney(plan.firstNet), unit: '元' },
    { k: '末月到手', v: calc.fmtMoney(plan.lastNet), unit: '元' },
    { k: isFull ? '每月个人缴费合计' : '每月五险一金', v: calc.fmtMoney(plan.insurance.total), unit: '元' }
  ]

  // 六险二金：把年金与补充医疗单独列出来，用户才知道钱去哪了
  if (isFull) {
    const annuity = plan.insurance.items.filter(function (i) {
      return i.key === 'annuity'
    })[0]
    const supplement = plan.insurance.items.filter(function (i) {
      return i.key === 'supplement'
    })[0]
    if (annuity) {
      rows.push({ k: '其中：企业年金（个人）', v: calc.fmtMoney(annuity.amount), unit: '元' })
    }
    if (supplement) {
      rows.push({ k: '其中：补充医疗（个人）', v: calc.fmtMoney(supplement.amount), unit: '元' })
    }
    rows.push({ k: '其中：可税前扣除', v: calc.fmtMoney(plan.taxDeductible), unit: '元' })
    if (plan.annuityExcess > 0) {
      rows.push({ k: '年金超 4% 需计税部分', v: calc.fmtMoney(plan.annuityExcess), unit: '元' })
    }
  }

  rows.push(
    { k: '全年个税', v: calc.fmtMoney(plan.yearTax), unit: '元' },
    { k: '全年个人缴费', v: calc.fmtMoney(plan.yearInsurance), unit: '元' },
    { k: '全年税前', v: calc.fmtMoney(plan.yearGross), unit: '元' },
    { k: '税负率（个税 ÷ 税前）', v: calc.fmt(plan.taxRate * 100, 1), unit: '%' }
  )

  const notes = [
    '个税按「累计预扣预缴」计算：前几个月税少、后几个月税多，所以每月到手不是固定值。',
    '五险个人比例按 养老 8% + 医疗 2% + 失业 0.5% = 10.5% 计算；工伤与生育保险个人不缴。'
  ]
  const warning = []

  if (isFull) {
    notes.push('六险二金口径：年金个人缴费中不超过计税基数 4% 的部分可税前扣除，超出部分并入当月工资计税。')
    notes.push('企业年金是**强制储蓄**不是花掉了：钱进了你的个人账户，退休或离职时可按规定领取。')
  }
  if (baseInput === 0) {
    warning.push('社保基数按税前工资计算；实际有上下限（多为当地社平工资的 60%~300%），可手动改。')
  }
  if (plan.taxablePerMonth <= 0) {
    notes.push('月应纳税所得额 ≤ 0，全年不需要缴个税。')
  }
  if (plan.housingRate === 0) {
    notes.push('公积金比例填了 0，即不计公积金。')
  }
  notes.push('未包含年终奖（单独计税规则不同）与各地社保基数差异。')

  return {
    ok: true,
    primary: {
      label: '平均每月到手',
      value: calc.fmtMoney(plan.averageNet),
      unit: '元'
    },
    rows: rows,
    notes: notes,
    warning: warning.join(' ')
  }
}

module.exports = calc.createCalcPage({
  id: 'calc-salary',
  title: '工资计算器',
  intro: '算税前工资扣完五险一金（或六险二金）和个人所得税后，实际到手多少。',
  defaults: { housingFund: 12, plan: 'basic', annuityPersonal: 2, supplementMedical: 0 },
  fields: [
    {
      key: 'gross',
      type: 'number',
      label: '税前月薪',
      unit: '元',
      placeholder: '20000',
      default: 20000
    },
    {
      key: 'base',
      type: 'number',
      label: '社保公积金基数',
      unit: '元',
      placeholder: '默认等于税前',
      default: 0,
      hint: '一般是税前工资；如果公司按最低基数缴，或当地有上下限，填实际基数'
    },
    tax.planSelectorField(),
    {
      key: 'housingFund',
      type: 'select',
      label: '公积金比例',
      default: 12,
      options: HOUSING_CHIPS.map(function (c) {
        return { key: c.value, label: c.label }
      }),
      hint: '单位与个人各缴一份，这里填个人比例'
    }
  ]
    // 六险二金才显示的两项
    .concat(tax.planExtraFields())
    .concat([
      {
        key: 'special',
        type: 'number',
        label: '专项附加扣除',
        unit: '元/月',
        placeholder: '0',
        default: 0,
        hint: '子女教育、房贷利息、赡养老人等合计（每月可抵扣的金额）'
      }
    ]),
  compute: compute,
  tips: [
    '个税用「累计预扣预缴法」：全年税额一样，但前几个月税少、后几个月税多。',
    '五险个人比例按 养老 8% + 医疗 2% + 失业 0.5% 计算，工伤与生育保险个人不缴纳。',
    '六险二金在五险一金基础上多了补充医疗保险与企业年金：年金个人缴费不超计税基数 4% 的部分可税前扣除。',
    '不含年终奖（单独计税）与各地社保基数差异，实际到手以工资条为准。',
    '想知道各项拆开是多少，用「社保公积金明细」；想反推税前，用「个税反算」。'
  ]
})

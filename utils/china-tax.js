/**
 * ============================================================================
 *  中国大陆工资税费口径 —— 公共底层
 * ----------------------------------------------------------------------------
 *  工资计算器、五险一金明细、个税反算三个工具共用这一套规则，
 *  放在公共层是为了避免"同一个税率在三个文件里各写一遍"。
 *
 *  一、五险一金（个人缴纳部分）
 *      养老 8% + 医疗 2% + 失业 0.5% = 10.5%，公积金 5%~12%（单位与个人同比例）。
 *      ⚠️ 工伤与生育保险**个人不缴**，只有单位缴。
 *  二、个人所得税（居民个人工资薪金，累计预扣预缴）
 *      月应纳税所得额 = 税前 − 5000 − 五险一金个人部分 − 专项附加扣除
 *      累计应纳税额 = 累计所得额 × 税率 − 速算扣除数（按年度综合所得税率表）
 *      当月税额 = 累计应纳税额 − 上月累计已缴
 *
 *  各地社保基数上下限、单位缴纳比例（尤其工伤按行业浮动）差异较大，
 *  这里的比例是通用口径，工具里都会写明"以当地社保局与工资条为准"。
 * ============================================================================
 */

/** 起征点（元/月） */
const THRESHOLD = 5000

/** 个人缴纳比例（%），不含公积金 */
const PERSONAL_RATES = {
  pension: 8, // 养老
  medical: 2, // 医疗
  unemployment: 0.5 // 失业
}

/** 个人五险合计比例（%） */
const PERSONAL_RATE = PERSONAL_RATES.pension + PERSONAL_RATES.medical + PERSONAL_RATES.unemployment

/**
 * 单位缴纳比例（%），仅作参考 —— 各城市差异大，工伤还按行业浮动
 * 列出来是为了让用户看到"公司实际为你花了多少"，不代表精确值
 */
const EMPLOYER_RATES = {
  pension: 16,
  medical: 9.5, // 多数地区含生育保险
  unemployment: 0.5,
  injury: 0.2 // 行业浮动 0.2% ~ 1.9%
}

/** 年度综合所得税率表（累计预扣预缴） */
const TAX_BRACKETS = [
  { upTo: 36000, rate: 0.03, deduct: 0, label: '不超过 3.6 万' },
  { upTo: 144000, rate: 0.1, deduct: 2520, label: '3.6 万 ~ 14.4 万' },
  { upTo: 300000, rate: 0.2, deduct: 16920, label: '14.4 万 ~ 30 万' },
  { upTo: 420000, rate: 0.25, deduct: 31920, label: '30 万 ~ 42 万' },
  { upTo: 660000, rate: 0.3, deduct: 52920, label: '42 万 ~ 66 万' },
  { upTo: 960000, rate: 0.35, deduct: 85920, label: '66 万 ~ 96 万' },
  { upTo: Infinity, rate: 0.45, deduct: 181920, label: '超过 96 万' }
]

const MONTHS = 12

/* ============================================================================
 *  缴费方案：五险一金 / 六险二金
 * ----------------------------------------------------------------------------
 *  五险一金 = 养老 + 医疗 + 失业 + 工伤 + 生育，加住房公积金
 *  六险二金 = 上面这些 + 补充医疗保险 + 企业年金
 *
 *  两者的算法差别（这是本模块存在的意义）：
 *    1) 个人扣款多了两项：补充医疗（个人部分，多数公司由单位全额缴，个人为 0）
 *                          企业年金（个人缴费比例，常见 1%~4%）
 *    2) 个税口径不同：五险一金个人部分可全额税前扣除；
 *       企业年金个人缴费**只有不超过本人缴费工资计税基数 4% 的部分**可扣除
 *       （财税〔2013〕103号），超出部分要并入当月工资计税。
 *    3) 单位成本多了 企业年金单位缴费（不超过工资总额 8%，单位+个人合计不超过 12%）。
 * ========================================================================== */

/** 企业年金个人缴费的税前扣除上限比例（%） */
const ANNUITY_DEDUCT_LIMIT = 4

/** 缴费方案定义 */
const PLANS = [
  { key: 'basic', label: '五险一金', desc: '最常见' },
  { key: 'full', label: '六险二金', desc: '含年金' }
]

/** 是否六险二金 */
function isFullPlan (plan) {
  return plan === 'full'
}

/** 归一化方案参数（两个字段名都接受，避免少写一个词就静默变算法） */
function normalizePlan (opts) {
  const o = opts || {}
  const rateInput = o.housingRate !== undefined ? o.housingRate : o.housingFund
  return {
    plan: isFullPlan(o.plan) ? 'full' : 'basic',
    housingRate: Math.max(0, Number(rateInput) || 0),
    /** 补充医疗个人缴费（元/月，固定金额） */
    supplementMedical: Math.max(0, Number(o.supplementMedical) || 0),
    /** 企业年金个人缴费比例（%） */
    annuityPersonal: Math.max(0, Number(o.annuityPersonal) || 0),
    /** 企业年金单位缴费比例（%） */
    annuityEmployer: Math.max(0, Number(o.annuityEmployer) || 0)
  }
}

/** 找到累计所得额落在的税率档 */
function bracketOf (cumulative) {
  if (cumulative <= 0) return TAX_BRACKETS[0]
  return (
    TAX_BRACKETS.filter(function (b) {
      return cumulative <= b.upTo
    })[0] || TAX_BRACKETS[TAX_BRACKETS.length - 1]
  )
}

/** 累计所得额 → 累计应纳税额 */
function taxOf (cumulative) {
  if (cumulative <= 0) return 0
  const b = bracketOf(cumulative)
  return cumulative * b.rate - b.deduct
}

/**
 * 全年 12 个月的税额（累计预扣预缴的体现：前几个月少、后几个月多）
 * @param {Number} taxablePerMonth 月应纳税所得额
 * @returns {Array<Number>} 12 个月的税额
 */
function monthlyTaxes (taxablePerMonth) {
  const list = []
  let prev = 0
  for (let m = 1; m <= MONTHS; m++) {
    const cum = taxOf(taxablePerMonth * m)
    list.push(Math.max(0, cum - prev))
    prev = cum
  }
  return list
}

/**
 * 五险一金（个人部分）—— 兼容旧签名
 * @param {Number} base 缴费基数
 * @param {Number} housingRate 公积金比例（%）
 */
function insuranceOf (base, housingRate) {
  const p = personalContributions(base, { plan: 'basic', housingRate: housingRate })
  return { items: p.items, total: p.total }
}

/**
 * 个人缴费明细（按方案）
 * @param {Number} base 缴费基数
 * @param {Object} opts { plan, housingRate, supplementMedical, annuityPersonal }
 * @returns {{ items: Array, total: Number, taxDeductible: Number, annuityDeductible: Number, annuityExcess: Number }}
 *   total           个人实际扣款合计
 *   taxDeductible   可税前扣除的合计（五险一金全额 + 年金中不超 4% 的部分）
 */
function personalContributions (base, opts) {
  const b = Math.max(0, Number(base) || 0)
  const p = normalizePlan(opts)

  const items = [
    { key: 'pension', label: '养老保险', rate: PERSONAL_RATES.pension, amount: (b * PERSONAL_RATES.pension) / 100 },
    { key: 'medical', label: '医疗保险', rate: PERSONAL_RATES.medical, amount: (b * PERSONAL_RATES.medical) / 100 },
    { key: 'unemployment', label: '失业保险', rate: PERSONAL_RATES.unemployment, amount: (b * PERSONAL_RATES.unemployment) / 100 },
    { key: 'housing', label: '住房公积金', rate: p.housingRate, amount: (b * p.housingRate) / 100 }
  ]

  const basicTotal = items.reduce(function (a, x) {
    return a + x.amount
  }, 0)

  // 五险一金部分可全额税前扣除
  let taxDeductible = basicTotal
  let annuityDeductible = 0
  let annuityExcess = 0

  if (isFullPlan(p.plan)) {
    // 补充医疗：个人缴费，税前不可扣除（税优型健康险另有年 2400 元限额，本工具不单独处理）
    if (p.supplementMedical > 0) {
      items.push({
        key: 'supplement',
        label: '补充医疗保险',
        rate: 0,
        amount: p.supplementMedical,
        fixed: true
      })
    }
    // 企业年金：个人缴费按基数比例，其中不超 4% 的部分可税前扣除
    if (p.annuityPersonal > 0) {
      const amount = (b * p.annuityPersonal) / 100
      const limit = (b * ANNUITY_DEDUCT_LIMIT) / 100
      annuityDeductible = Math.min(amount, limit)
      annuityExcess = Math.max(0, amount - limit)
      items.push({
        key: 'annuity',
        label: '企业年金',
        rate: p.annuityPersonal,
        amount: amount
      })
      taxDeductible += annuityDeductible
    }
  }

  const total = items.reduce(function (a, x) {
    return a + x.amount
  }, 0)

  return {
    items: items,
    total: total,
    basicTotal: basicTotal,
    taxDeductible: taxDeductible,
    annuityDeductible: annuityDeductible,
    annuityExcess: annuityExcess,
    plan: p.plan
  }
}

/**
 * 单位缴纳部分（参考值，工伤按 0.2% 估算）
 * 六险二金时额外包含 企业年金单位缴费
 */
function employerContributions (base, opts) {
  const b = Math.max(0, Number(base) || 0)
  const p = normalizePlan(opts)
  const items = [
    { key: 'pension', label: '养老保险', rate: EMPLOYER_RATES.pension, amount: (b * EMPLOYER_RATES.pension) / 100 },
    { key: 'medical', label: '医疗（含生育）', rate: EMPLOYER_RATES.medical, amount: (b * EMPLOYER_RATES.medical) / 100 },
    { key: 'unemployment', label: '失业保险', rate: EMPLOYER_RATES.unemployment, amount: (b * EMPLOYER_RATES.unemployment) / 100 },
    { key: 'injury', label: '工伤保险', rate: EMPLOYER_RATES.injury, amount: (b * EMPLOYER_RATES.injury) / 100 },
    { key: 'housing', label: '住房公积金', rate: p.housingRate, amount: (b * p.housingRate) / 100 }
  ]
  if (isFullPlan(p.plan) && p.annuityEmployer > 0) {
    items.push({
      key: 'annuity',
      label: '企业年金',
      rate: p.annuityEmployer,
      amount: (b * p.annuityEmployer) / 100
    })
  }
  return {
    items: items,
    total: items.reduce(function (a, x) {
      return a + x.amount
    }, 0)
  }
}

/** 旧的单位侧签名（兼容） */
function employerInsuranceOf (base, housingRate) {
  return employerContributions(base, { plan: 'basic', housingRate: housingRate })
}

/**
 * 完整的"税前 → 税后"测算
 * @param {Object} opts { gross, base, housingRate, special }
 * @returns {Object} 全年与逐月结果
 */
function salaryPlan (opts) {
  const o = opts || {}
  const gross = Math.max(0, Number(o.gross) || 0)
  const base = Number(o.base) > 0 ? Number(o.base) : gross
  const p = normalizePlan(o)
  const special = Math.max(0, Number(o.special) || 0)

  // 个人缴费按方案算（六险二金会多出补充医疗与企业年金两项）
  const personal = personalContributions(base, o)
  // 税前扣除用 taxDeductible（年金超出 4% 的部分不在此列），而不是个人扣款总额
  const taxablePerMonth = gross - THRESHOLD - personal.taxDeductible - special
  const taxes = monthlyTaxes(taxablePerMonth)
  const nets = taxes.map(function (t) {
    return gross - personal.total - t
  })

  const yearTax = taxes.reduce(function (a, b) {
    return a + b
  }, 0)
  const yearNet = nets.reduce(function (a, b) {
    return a + b
  }, 0)

  return {
    plan: p.plan,
    isFullPlan: isFullPlan(p.plan),
    gross: gross,
    base: base,
    housingRate: p.housingRate,
    special: p.special === undefined ? special : special,
    supplementMedical: p.supplementMedical,
    annuityPersonal: p.annuityPersonal,
    annuityEmployer: p.annuityEmployer,
    /** 个人扣款明细与合计 */
    insurance: { items: personal.items, total: personal.total },
    /** 可税前扣除的合计（五险一金全额 + 年金不超 4% 的部分） */
    taxDeductible: personal.taxDeductible,
    annuityDeductible: personal.annuityDeductible,
    /** 年金超出 4% 扣除上限、需并入计税的部分 */
    annuityExcess: personal.annuityExcess,
    taxablePerMonth: taxablePerMonth,
    taxes: taxes,
    nets: nets,
    yearGross: gross * MONTHS,
    yearInsurance: personal.total * MONTHS,
    yearTax: yearTax,
    yearNet: yearNet,
    averageNet: yearNet / MONTHS,
    firstNet: nets[0],
    lastNet: nets[MONTHS - 1],
    /** 税负率（个税 ÷ 税前） */
    taxRate: gross > 0 ? yearTax / (gross * MONTHS) : 0
  }
}

/** 单月到手（用于反算时的快速评估：按"平均税"口径） */
function averageMonthlyNet (opts) {
  return salaryPlan(opts).averageNet
}

/**
 * 由「目标平均每月到手」反推税前月薪（个税反算）
 *
 * 到手是税前的不减函数且严格单调（税率最高 45% < 100%），所以用二分法求根，
 * 比按 7 个税率档分类讨论稳得多，也不容易在某档边界上算错。
 * 求完之后再做一次正算复核，确保 round-trip 一致。
 *
 * @param {Number} targetNet 目标平均每月到手
 * @param {Object} opts { housingRate, special, baseEqualsGross }
 * @returns {Object|null} 与 salaryPlan 同结构，附带 iterations 与 residual
 */
function grossFromNet (targetNet, opts) {
  const o = opts || {}
  const target = Number(targetNet)
  if (!isFinite(target) || target <= 0) return null

  const planOf = function (gross) {
    // 反算时默认社保基数等于税前（用户通常只知道"我想拿到手多少"）
    return salaryPlan({
      gross: gross,
      base: o.base && o.base > 0 ? o.base : gross,
      plan: o.plan,
      housingRate: o.housingRate !== undefined ? o.housingRate : o.housingFund,
      supplementMedical: o.supplementMedical,
      annuityPersonal: o.annuityPersonal,
      special: o.special
    })
  }

  // 到手一定小于税前；上限放到 3 倍 + 1 万，覆盖最高税率档
  let lo = target
  let hi = target * 3 + 10000
  let plan = planOf(hi)
  let iterations = 0

  // 若上界仍不够（极端参数），继续抬高
  while (plan.averageNet < target && iterations < 60) {
    hi *= 1.5
    plan = planOf(hi)
    iterations++
  }

  for (let k = 0; k < 80; k++) {
    const mid = (lo + hi) / 2
    const p = planOf(mid)
    if (p.averageNet < target) lo = mid
    else hi = mid
    plan = p
    iterations++
    if (hi - lo < 0.005) break
  }

  const gross = (lo + hi) / 2
  const result = planOf(gross)
  return Object.assign(result, {
    iterations: iterations,
    /** 正算复核的残差（元），应当接近 0 */
    residual: result.averageNet - target
  })
}

/* ============================================================================
 *  表单字段（供三个工具复用）
 * ----------------------------------------------------------------------------
 *  字段定义放在这里，是为了「工资计算器 / 社保明细 / 个税反算」三处永远一致 ——
 *  分散在各 config.js 里，迟早会有一个工具漏掉企业年金，用户就会算错。
 * ========================================================================== */

/** 「缴费方案」选择器字段 */
function planSelectorField () {
  return {
    key: 'plan',
    type: 'select',
    label: '缴费方案',
    default: 'basic',
    options: PLANS,
    hint: '六险二金 = 五险一金 + 补充医疗保险 + 企业年金'
  }
}

/**
 * 六险二金才需要填的附加字段（选了五险一金会自动隐藏）
 * @param {Object} [opts] { withEmployer: Boolean 是否包含单位侧的年金比例 }
 */
function planExtraFields (opts) {
  const o = opts || {}
  const fields = [
    {
      key: 'supplementMedical',
      type: 'number',
      label: '补充医疗（个人）',
      unit: '元/月',
      default: 0,
      placeholder: '0',
      showIf: function (v) {
        return isFullPlan(v.plan)
      },
      hint: '多数公司的补充医疗由单位全额缴纳，个人不缴就填 0'
    },
    {
      key: 'annuityPersonal',
      type: 'chips',
      label: '企业年金（个人）',
      default: 2,
      showIf: function (v) {
        return isFullPlan(v.plan)
      },
      options: [
        { key: 1, label: '1%' },
        { key: 2, label: '2%' },
        { key: 4, label: '4%' }
      ],
      hint: '不超过计税基数 4% 的部分可税前扣除，超出部分要并入当月工资计税'
    }
  ]
  if (o.withEmployer) {
    fields.push({
      key: 'annuityEmployer',
      type: 'chips',
      label: '企业年金（单位）',
      default: 4,
      showIf: function (v) {
        return isFullPlan(v.plan)
      },
      options: [
        { key: 4, label: '4%' },
        { key: 5, label: '5%' },
        { key: 8, label: '8%' }
      ],
      hint: '单位缴费每年不超过工资总额的 8%，单位与个人合计不超过 12%'
    })
  }
  return fields
}

module.exports = {
  THRESHOLD: THRESHOLD,
  MONTHS: MONTHS,
  PLANS: PLANS,
  ANNUITY_DEDUCT_LIMIT: ANNUITY_DEDUCT_LIMIT,
  PERSONAL_RATES: PERSONAL_RATES,
  PERSONAL_RATE: PERSONAL_RATE,
  EMPLOYER_RATES: EMPLOYER_RATES,
  TAX_BRACKETS: TAX_BRACKETS,
  bracketOf: bracketOf,
  taxOf: taxOf,
  monthlyTaxes: monthlyTaxes,
  insuranceOf: insuranceOf,
  personalContributions: personalContributions,
  employerContributions: employerContributions,
  employerInsuranceOf: employerInsuranceOf,
  isFullPlan: isFullPlan,
  normalizePlan: normalizePlan,
  salaryPlan: salaryPlan,
  averageMonthlyNet: averageMonthlyNet,
  grossFromNet: grossFromNet,
  planSelectorField: planSelectorField,
  planExtraFields: planExtraFields
}

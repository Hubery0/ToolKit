/**
 * ============================================================================
 *  BMI 与健康指标 —— 工具配置
 * ----------------------------------------------------------------------------
 *  ⚠️ 分级标准用**中国标准**（超重 24、肥胖 28），不是世界卫生组织的 25/30。
 *     中国人同样的 BMI 更容易出现腹型肥胖与代谢问题，所以国内标准更严。
 *     给中国用户用 WHO 标准，会把一批需要关注的人判成"正常"。
 *
 *  BMI = 体重(kg) ÷ 身高(m)²
 *
 *  不做的部分：体脂率（需要额外测量数据，靠身高体重估出来的误差极大）、
 *  BMI 对孕妇/运动员/未成年人都不适用 —— 这些都在说明里讲清楚。
 * ============================================================================
 */
const calc = require('../../../utils/calc.js')

/** 中国成人 BMI 分级 */
const LEVELS = [
  { key: 'thin', label: '偏瘦', upTo: 18.5, color: 'blue' },
  { key: 'normal', label: '正常', upTo: 24, color: 'green' },
  { key: 'over', label: '超重', upTo: 28, color: 'amber' },
  { key: 'obese', label: '肥胖', upTo: Infinity, color: 'rose' }
]

/** 正常范围的边界（用于算标准体重区间） */
const NORMAL_MIN = 18.5
const NORMAL_MAX = 24

function levelOf (bmi) {
  return (
    LEVELS.filter(function (l) {
      return bmi < l.upTo
    })[0] || LEVELS[LEVELS.length - 1]
  )
}

function compute (values) {
  const heightCm = calc.num(values.height, 0)
  const weightKg = calc.num(values.weight, 0)

  if (heightCm <= 0) return { ok: false, msg: '填上身高（厘米）' }
  if (weightKg <= 0) return { ok: false, msg: '填上体重（千克）' }
  if (heightCm < 80 || heightCm > 250) return { ok: false, msg: '身高请在 80 ~ 250 厘米之间' }
  if (weightKg < 10 || weightKg > 400) return { ok: false, msg: '体重请在 10 ~ 400 千克之间' }

  const m = heightCm / 100
  const bmi = weightKg / (m * m)
  const level = levelOf(bmi)

  const minNormal = NORMAL_MIN * m * m
  const maxNormal = NORMAL_MAX * m * m
  const toNormal = weightKg > maxNormal ? weightKg - maxNormal : weightKg < minNormal ? weightKg - minNormal : 0

  const rows = [
    { k: '分级（中国标准）', v: level.label },
    { k: '正常体重范围', v: calc.fmt(minNormal, 1) + ' ~ ' + calc.fmt(maxNormal, 1), unit: 'kg' }
  ]

  if (toNormal > 0.05) {
    rows.push({ k: '距离正常范围上限', v: '需减少 ' + calc.fmt(toNormal, 1), unit: 'kg' })
  } else if (toNormal < -0.05) {
    rows.push({ k: '距离正常范围下限', v: '需增加 ' + calc.fmt(-toNormal, 1), unit: 'kg' })
  } else {
    rows.push({ k: '与正常范围', v: '已在范围内' })
  }
  rows.push({ k: '身高体重', v: heightCm + ' cm / ' + weightKg + ' kg' })

  const notes = [
    '分级用中国成人标准：偏瘦 <18.5，正常 18.5~24，超重 24~28，肥胖 ≥28。',
    'WHO 国际标准的分界是 25 与 30，比国内宽松 —— 中国人同样 BMI 更容易出现腹型肥胖，所以国内标准更严。'
  ]

  const warning = []
  if (bmi >= 28) warning.push('已进入肥胖区间，建议咨询医生做进一步评估，不要只看 BMI 就下结论。')
  warning.push('BMI 只是初筛指标，不适用于孕妇、运动员、健身增肌人群与未成年人；也不能反映脂肪分布。')

  return {
    ok: true,
    primary: { label: 'BMI', value: calc.fmt(bmi, 1), unit: level.label },
    rows: rows,
    notes: notes,
    warning: warning.join(' ')
  }
}

module.exports = calc.createCalcPage({
  id: 'calc-bmi',
  title: 'BMI 计算',
  intro: '按中国成人标准算 BMI 与正常体重范围。结果仅供初筛参考，不能当诊断。',
  defaults: { height: 172, weight: 70 },
  fields: [
    {
      key: 'height',
      type: 'number',
      label: '身高',
      unit: '厘米',
      default: 172,
      placeholder: '172',
      slider: true,
      min: 120,
      max: 220,
      step: 1
    },
    {
      key: 'weight',
      type: 'number',
      label: '体重',
      unit: '千克',
      default: 70,
      placeholder: '70',
      slider: true,
      min: 30,
      max: 150,
      step: 0.5
    }
  ],
  compute: compute,
  tips: [
    '分级按中国成人标准（超重 24、肥胖 28），比 WHO 国际标准的 25/30 更严。',
    'BMI 不适用于孕妇、运动员、健身增肌人群与未成年人，也不能反映脂肪长在哪里。',
    '结果只是初筛参考，健康判断请咨询医生。',
    '纯本机计算，身高体重不上传。'
  ]
})

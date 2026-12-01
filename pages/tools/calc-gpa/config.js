/**
 * GPA / 绩点计算
 * ----------------------------------------------------------------------------
 *  加权平均绩点 = Σ(绩点 × 学分) ÷ Σ学分
 *
 *  各校的 4.0 / 4.5 / 5.0 制和百分制换算表都不同，这里只做「按学分加权」，
 *  不把百分制分数自动换算成绩点 —— 通用公式算出来的数字看着精确，实际上会误导人。
 * ============================================================================
 */
const calc = require('../../../utils/calc.js')

function parseRows (raw) {
  return (raw || []).map(function (r) {
    return {
      credit: calc.num(r && r.credit, NaN),
      gpa: calc.num(r && r.gpa, NaN)
    }
  })
}

function compute (values) {
  const rows = parseRows(values.rows)
  const valid = rows.filter(function (r) {
    return isFinite(r.credit) && r.credit > 0 && isFinite(r.gpa) && r.gpa >= 0
  })

  if (!valid.length) {
    return {
      ok: false,
      msg: '填上「学分」与「绩点」，结果会自动算出来\n没有学分的科目，学分填 1'
    }
  }

  let sumCredit = 0
  let sumWeighted = 0
  let sumGpa = 0
  let maxGpa = -Infinity
  let minGpa = Infinity
  let overflow = false
  const scale = calc.num(values.scale, 4)

  valid.forEach(function (r) {
    sumCredit += r.credit
    sumWeighted += r.gpa * r.credit
    sumGpa += r.gpa
    if (r.gpa > maxGpa) maxGpa = r.gpa
    if (r.gpa < minGpa) minGpa = r.gpa
    if (r.gpa > scale) overflow = true
  })

  const weighted = sumWeighted / sumCredit
  const simple = sumGpa / valid.length

  const notes = [
    '加权平均绩点 = Σ(绩点 × 学分) ÷ Σ学分。',
    '各校的绩点制与百分制换算表不同，本工具不做自动换算，避免给出误导性结果。'
  ]
  if (rows.length > valid.length) {
    notes.push('有 ' + (rows.length - valid.length) + ' 行没填完整（已忽略）。')
  }

  return {
    ok: true,
    primary: { label: '加权平均绩点', value: calc.fmt(weighted, 2) },
    rows: [
      { k: '总学分', v: calc.fmt(sumCredit, 1) },
      { k: '计入科目数', v: valid.length + ' 门' },
      { k: '简单平均（不看学分）', v: calc.fmt(simple, 2) },
      { k: '最高绩点', v: calc.fmt(maxGpa, 2) },
      { k: '最低绩点', v: calc.fmt(minGpa, 2) },
      { k: '所选绩点制', v: calc.fmt(scale, 1), unit: '分制' }
    ],
    notes: notes,
    warning: overflow ? '有单科绩点超过所选绩点制上限，请检查输入或切换绩点制。' : ''
  }
}

module.exports = calc.createCalcPage({
  id: 'calc-gpa',
  title: 'GPA 绩点计算',
  intro: '按学分加权计算平均绩点，适合核对成绩单、估算保研/留学用的 GPA。',
  defaults: { scale: '4.0' },
  fields: [
    {
      key: 'scale',
      type: 'select',
      label: '绩点制',
      default: '4.0',
      options: [
        { key: '4.0', label: '4.0 制', desc: '常见于国内高校' },
        { key: '4.5', label: '4.5 制', desc: '部分高校' },
        { key: '5.0', label: '5.0 制', desc: '部分高校' }
      ]
    },
    {
      key: 'rows',
      type: 'rows',
      label: '课程与绩点',
      hint: '没有学分的科目，学分填 1；留空的行不计入',
      rows: {
        addLabel: '添加课程',
        max: 40,
        defaults: { credit: '', gpa: '' },
        columns: [
          { key: 'credit', label: '学分', placeholder: '3' },
          { key: 'gpa', label: '绩点', placeholder: '3.7' }
        ]
      }
    }
  ],
  compute: compute,
  tips: [
    '只做加权平均，不把百分制分数自动换算成绩点。',
    '各校绩点制与换算规则不同，请以学校教务系统的结果为准。',
    '纯本机计算，成绩不上传。'
  ]
})

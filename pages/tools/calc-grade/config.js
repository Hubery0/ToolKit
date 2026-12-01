/**
 * ============================================================================
 *  加权平均成绩 —— 工具配置
 * ----------------------------------------------------------------------------
 *  加权平均 = Σ(分数 × 学分) ÷ Σ学分
 *
 *  同时给出「等权平均」做对比：很多人算完才发现自己把学分当空气，
 *  两门 4 学分的专业课和一门 0.5 学分的选修课，权重完全不是一回事。
 *
 *  不提供"绩点(GPA)"换算：各校 4.0 / 4.5 / 5.0 制与换算表都不同，
 *  凭一个通用公式算出来的数字看着精确但会误导人，宁可不给。
 * ============================================================================
 */
const calc = require('../../../utils/calc.js')

/** 一行 = 一门课 */
function parseRows (raw) {
  return (raw || []).map(function (r) {
    return {
      score: calc.num(r && r.score, NaN),
      weight: calc.num(r && r.weight, NaN)
    }
  })
}

function compute (values) {
  const rows = parseRows(values.rows)
  // 只有分数与学分都填了、且学分 > 0 的行才计入
  const valid = rows.filter(function (r) {
    return isFinite(r.score) && isFinite(r.weight) && r.weight > 0
  })

  if (!valid.length) {
    return {
      ok: false,
      msg: '填上「分数」与「学分」，结果会自动算出来\n没有学分的科目，学分填 1'
    }
  }

  let sumWeight = 0
  let sumWeighted = 0
  let sumScore = 0
  let maxScore = -Infinity
  let minScore = Infinity

  valid.forEach(function (r) {
    sumWeight += r.weight
    sumWeighted += r.score * r.weight
    sumScore += r.score
    if (r.score > maxScore) maxScore = r.score
    if (r.score < minScore) minScore = r.score
  })

  const weighted = sumWeighted / sumWeight
  const simple = sumScore / valid.length
  const diff = weighted - simple

  const notes = ['加权平均 = Σ(分数 × 学分) ÷ Σ学分']

  if (valid.length > 1 && Math.abs(diff) >= 0.05) {
    notes.push(
      '与等权平均相差 ' +
        (diff > 0 ? '+' : '') +
        calc.fmt(diff, 2) +
        ' 分：' +
        (diff > 0 ? '学分高的科目分数更好，拉高了平均' : '学分高的科目分数偏低，拖低了平均')
    )
  }
  if (rows.length > valid.length) {
    notes.push('有 ' + (rows.length - valid.length) + ' 行没填完整（已忽略）')
  }

  return {
    ok: true,
    primary: {
      label: '加权平均分',
      value: calc.fmt(weighted, 2),
      unit: '分'
    },
    rows: [
      { k: '等权平均（不看学分）', v: calc.fmt(simple, 2), unit: '分' },
      { k: '总学分', v: calc.fmt(sumWeight, 1) },
      { k: '计入科目数', v: valid.length + ' 门' },
      { k: '最高分', v: calc.fmt(maxScore, 1) },
      { k: '最低分', v: calc.fmt(minScore, 1) }
    ],
    notes: notes
  }
}

module.exports = calc.createCalcPage({
  id: 'calc-grade',
  title: '加权平均成绩',
  intro: '按学分权重算加权平均分：学分越高的科目，对总分影响越大。',
  fields: [
    {
      key: 'rows',
      type: 'rows',
      label: '科目成绩',
      hint: '没有学分的科目，学分填 1；留空的行不计入',
      rows: {
        addLabel: '添加科目',
        max: 30,
        defaults: { score: '', weight: '' },
        columns: [
          { key: 'score', label: '分数', placeholder: '85' },
          { key: 'weight', label: '学分', placeholder: '3' }
        ]
      }
    }
  ],
  compute: compute,
  tips: [
    '分数可以是百分制，也可以是小数（如 4.5 分制的绩点），公式只做加权平均。',
    '不提供绩点(GPA)换算：各校的 4.0 / 4.5 / 5.0 制与换算表都不同，通用公式算出来的数字会误导人。',
    '所有计算在你手机上完成，不上传服务器。'
  ]
})

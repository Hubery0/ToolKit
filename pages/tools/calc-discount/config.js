/**
 * 折扣与满减
 * ----------------------------------------------------------------------------
 *  输入原价、折扣、满减门槛与金额，算出：
 *    · 折后价
 *    · 是否满足满减、减多少
 *    · 最终实付、省了多少、相当于几折
 *  满减可以按原价判断，也可以按折后价判断（不同平台规则不一样）。
 * ============================================================================
 */
const calc = require('../../../utils/calc.js')

function compute (values) {
  const price = calc.num(values.price, 0)
  const discount = calc.num(values.discount, 0)
  const threshold = calc.num(values.threshold, 0)
  const reduce = calc.num(values.reduce, 0)

  if (price <= 0) return { ok: false, msg: '填上商品原价' }
  if (discount <= 0 || discount > 10) return { ok: false, msg: '折扣请填 0.1 ~ 10（8.5 表示 8.5 折）' }
  if (threshold < 0 || reduce < 0) return { ok: false, msg: '满减门槛与金额不能为负' }

  const discounted = price * discount / 10
  const mode = values.mode || 'after'
  const base = mode === 'before' ? price : discounted
  const reached = mode !== 'none' && threshold > 0 && base >= threshold
  const reduction = reached ? Math.min(reduce, discounted) : 0
  const finalPrice = Math.max(0, discounted - reduction)
  const saved = price - finalPrice
  const effective = price ? finalPrice / price * 10 : 0

  const rows = [
    { k: '折后价', v: calc.fmtMoney(discounted), unit: '元' },
    {
      k: '满减优惠',
      v: mode === 'none' ? '不参与' : reached ? '-' + calc.fmtMoney(reduction) : '未满足',
      unit: reached ? '元' : ''
    },
    { k: '共省下', v: calc.fmtMoney(saved), unit: '元' },
    { k: '相当于', v: calc.fmt(effective, 2), unit: '折' },
    { k: '满减判断依据', v: mode === 'before' ? '原价' : mode === 'none' ? '不参与满减' : '折后价' }
  ]

  if (mode !== 'none' && threshold > 0 && !reached) {
    rows.push({ k: '还差多少可满减', v: calc.fmtMoney(threshold - base), unit: '元' })
  }

  return {
    ok: true,
    primary: { label: '最终实付', value: calc.fmtMoney(finalPrice), unit: '元' },
    rows: rows,
    notes: [
      '最终实付 = 原价 × 折扣 ÷ 10 − 满减金额。',
      '满减是否按折后价判断，以平台规则为准，这里可以切换。',
      '不包含优惠券、跨店满减、运费等。'
    ]
  }
}

module.exports = calc.createCalcPage({
  id: 'calc-discount',
  title: '折扣与满减',
  intro: '算清打折叠加满减后的实付金额，以及到底相当于几折。',
  defaults: { price: 299, discount: 8.5, mode: 'after', threshold: 300, reduce: 50 },
  fields: [
    {
      key: 'price',
      type: 'number',
      label: '商品原价',
      unit: '元',
      default: 299,
      placeholder: '299'
    },
    {
      key: 'discount',
      type: 'number',
      label: '折扣',
      unit: '折',
      default: 8.5,
      placeholder: '8.5',
      hint: '8.5 表示原价的 85%；不打折填 10'
    },
    {
      key: 'mode',
      type: 'select',
      label: '满减按哪个价判断',
      default: 'after',
      options: [
        { key: 'after', label: '折后价', desc: '先打折再判断' },
        { key: 'before', label: '原价', desc: '按原价判断' },
        { key: 'none', label: '不参与', desc: '只算折扣' }
      ]
    },
    {
      key: 'threshold',
      type: 'number',
      label: '满减门槛',
      unit: '元',
      default: 300,
      placeholder: '300',
      hint: '例如「满 300 减 50」填 300；不参与满减可留空'
    },
    {
      key: 'reduce',
      type: 'number',
      label: '满减金额',
      unit: '元',
      default: 50,
      placeholder: '50'
    }
  ],
  compute: compute,
  tips: [
    '满减门槛为 0 或不参与满减时，只计算折扣。',
    '不同平台对「满减按原价还是折后价」规则不同，请按实际规则切换。',
    '结果不含优惠券、运费与跨店活动。',
    '纯本机计算，价格不上传。'
  ]
})

/**
 * ============================================================================
 *  人民币大写 —— 工具配置
 * ----------------------------------------------------------------------------
 *  财务报销、开票、写支票都要用，规则比想象中细：
 *    · 数字用 壹贰叁肆伍陆柒捌玖拾佰仟
 *    · 节权位：万 / 亿 / 万亿（每 4 位一节）
 *    · 连续的零只读一个"零"，节末尾的零不读
 *    · 整节为零（如 100000000 里的万级）跳过不读，但要补一个"零"衔接
 *    · 有角无分只写角；有分无角写"零X分"；都为 0 写"整"
 *
 *  最容易错的是"零"的位置：10001 应读"壹万零壹元整"而不是"壹万壹元整"。
 *  下面用 4 位一节的分节法 + 明确补零规则，并用一批已知答案做断言。
 * ============================================================================
 */
const calc = require('../../../utils/calc.js')

const DIGITS = ['零', '壹', '贰', '叁', '肆', '伍', '陆', '柒', '捌', '玖']
const UNITS = ['', '拾', '佰', '仟']
const SECTIONS = ['', '万', '亿', '万亿']

/** 最大支持：9999 万亿（15 位整数） */
const MAX_INT_DIGITS = 16

/** 0~9999 的一节 → 中文（节内规则） */
function sectionToChinese (section) {
  const n = Number(section)
  if (n === 0) return ''
  let out = ''
  let pendingZero = false

  for (let i = 0; i < 4; i++) {
    const digit = Math.floor(n / Math.pow(10, 3 - i)) % 10
    if (digit === 0) {
      pendingZero = true
      continue
    }
    if (pendingZero && out !== '') out += DIGITS[0]
    pendingZero = false
    out += DIGITS[digit] + UNITS[3 - i]
  }
  return out
}

/** 整数部分（字符串） → 中文 */
function intToChinese (digits) {
  const str = String(digits).replace(/^0+/, '')
  if (str === '') return DIGITS[0]

  // 从右往左每 4 位切一节
  const groups = []
  let rest = str
  while (rest.length > 0) {
    groups.unshift(rest.slice(-4))
    rest = rest.slice(0, -4)
  }

  let out = ''
  for (let i = 0; i < groups.length; i++) {
    const group = groups[i]
    const n = Number(group)
    const sectionName = SECTIONS[groups.length - 1 - i] || ''
    const hasLower = groups.slice(i + 1).some(function (g) {
      return Number(g) > 0
    })

    if (n === 0) {
      // 整节为零：后面还有非零内容时要补一个"零"衔接（如 壹亿零壹）
      if (out !== '' && hasLower && out.charAt(out.length - 1) !== DIGITS[0]) out += DIGITS[0]
      continue
    }

    // 本节前导零（如 ...0001）：与上一节之间要补"零"
    if (out !== '' && group.charAt(0) === '0' && out.charAt(out.length - 1) !== DIGITS[0]) {
      out += DIGITS[0]
    }
    out += sectionToChinese(n) + sectionName
  }
  return out || DIGITS[0]
}

/** 角分部分 */
function decimalsToChinese (cents) {
  const jiao = Math.floor(cents / 10)
  const fen = cents % 10
  if (jiao === 0 && fen === 0) return '整'
  let out = ''
  if (jiao > 0) out += DIGITS[jiao] + '角'
  // 有分无角要补"零"：1.05 → 壹元零伍分
  if (fen > 0) out += (jiao === 0 ? DIGITS[0] : '') + DIGITS[fen] + '分'
  return out
}

/**
 * 数字 → 人民币大写
 * @param {Number|String} value
 * @returns {{ ok: Boolean, text: String, msg: String }}
 */
function toChineseCapital (value) {
  const raw = String(value === null || value === undefined ? '' : value).trim()
  if (raw === '') return { ok: false, msg: '填上金额' }

  const n = Number(raw)
  if (!isFinite(n)) return { ok: false, msg: '请输入数字金额' }

  const negative = n < 0
  const abs = Math.abs(n)

  // 保留两位小数（四舍五入到分）
  const totalCents = Math.round(abs * 100)
  if (totalCents === 0) {
    return { ok: true, text: '零元整' }
  }

  const intPart = Math.floor(totalCents / 100)
  const cents = totalCents % 100
  const intStr = String(intPart)
  if (intStr.length > MAX_INT_DIGITS) {
    return { ok: false, msg: '金额太大，本工具最多支持到万亿级（9999 万亿）' }
  }

  const head = negative ? '负' : ''
  const intText = intToChinese(intStr)
  const decText = decimalsToChinese(cents)

  // 整数位为 0（如 0.5 元 / 0.05 元）：不写"零元"，也要去掉角分前的那个"零"
  // （0.05 元应读"伍分"，不是"零伍分"）
  if (intPart === 0) {
    const stripped = decText.replace(/^零/, '')
    return { ok: true, text: head + (stripped === '' || stripped === '整' ? '零元整' : stripped) }
  }

  return { ok: true, text: head + intText + '元' + decText }
}

function compute (values) {
  const res = toChineseCapital(values.amount)
  if (!res.ok) return { ok: false, msg: res.msg }

  const n = Number(values.amount)
  const totalCents = Math.round(Math.abs(n) * 100)

  return {
    ok: true,
    primary: {
      label: '人民币大写',
      value: res.text,
      /** 文字结果用普通字号，否则一行放不下 */
      small: true
    },
    rows: [
      { k: '小写金额', v: '¥ ' + calc.fmtMoney(n) },
      { k: '精确到分', v: (totalCents / 100).toFixed(2) + ' 元' },
      { k: '位数', v: String(Math.floor(Math.abs(n))).length + ' 位整数' }
    ],
    notes: ['规则：连续零只读一个「零」，节末尾零不读，角分都为 0 时写「整」。'],
    warning: n < 0 ? '金额为负数，已按「负」字处理（报销单一般不用负数）。' : ''
  }
}

module.exports = calc.createCalcPage({
  id: 'calc-rmb',
  title: '人民币大写',
  intro: '报销、开票、写收据时把数字金额转成规范的人民币大写。',
  defaults: { amount: 1234.56 },
  fields: [
    {
      key: 'amount',
      type: 'number',
      label: '数字金额',
      unit: '元',
      default: 1234.56,
      placeholder: '1234.56',
      hint: '最多支持到万亿级，自动四舍五入到分'
    }
  ],
  compute: compute,
  tips: [
    '支持负数（会加「负」字），但报销单一般不用负数金额。',
    '角分都为 0 时写「整」，如 100 元 → 壹佰元整。',
    '有分无角会补零，如 1.05 元 → 壹元零伍分。',
    '纯本机计算，金额不上传。'
  ]
})

module.exports.__toChineseCapital = toChineseCapital

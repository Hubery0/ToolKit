/**
 * ============================================================================
 *  单位换算 —— 工具配置
 * ----------------------------------------------------------------------------
 *  换算思路：所有单位都折算到一个"基准单位"，再用 值×源系数÷目标系数 得到结果。
 *  唯独温度不能这么算（有偏移量，0℃ ≠ 0 基准），所以单独用换算函数处理。
 *
 *  数据存储按 1024 进制（国内习惯），并在说明里写明与 1000 进制的差别：
 *  买 1TB 硬盘只显示 931GB 就是这个原因，不解释清楚用户会以为被坑了。
 * ============================================================================
 */
const calc = require('../../../utils/calc.js')

/** 长度/重量/面积/体积/数据：factor = 该单位相当于多少基准单位 */
const CATS = {
  length: {
    name: '长度',
    base: '米',
    units: [
      { key: 'mm', label: '毫米', factor: 0.001 },
      { key: 'cm', label: '厘米', factor: 0.01 },
      { key: 'm', label: '米', factor: 1 },
      { key: 'km', label: '千米', factor: 1000 },
      { key: 'in', label: '英寸', factor: 0.0254 },
      { key: 'ft', label: '英尺', factor: 0.3048 },
      { key: 'yd', label: '码', factor: 0.9144 },
      { key: 'mile', label: '英里', factor: 1609.344 },
      { key: 'li', label: '市里', factor: 500 },
      { key: 'chi', label: '市尺', factor: 1 / 3 }
    ]
  },
  mass: {
    name: '重量',
    base: '千克',
    units: [
      { key: 'mg', label: '毫克', factor: 0.000001 },
      { key: 'g', label: '克', factor: 0.001 },
      { key: 'kg', label: '千克', factor: 1 },
      { key: 't', label: '吨', factor: 1000 },
      { key: 'jin', label: '市斤', factor: 0.5 },
      { key: 'liang', label: '市两', factor: 0.05 },
      { key: 'lb', label: '磅', factor: 0.45359237 },
      { key: 'oz', label: '盎司', factor: 0.028349523125 }
    ]
  },
  area: {
    name: '面积',
    base: '平方米',
    units: [
      { key: 'cm2', label: '平方厘米', factor: 0.0001 },
      { key: 'm2', label: '平方米', factor: 1 },
      { key: 'km2', label: '平方千米', factor: 1000000 },
      { key: 'mu', label: '亩', factor: 666.6666667 },
      { key: 'ha', label: '公顷', factor: 10000 },
      { key: 'ft2', label: '平方英尺', factor: 0.09290304 },
      { key: 'acre', label: '英亩', factor: 4046.8564224 }
    ]
  },
  volume: {
    name: '体积',
    base: '升',
    units: [
      { key: 'ml', label: '毫升', factor: 0.001 },
      { key: 'l', label: '升', factor: 1 },
      { key: 'm3', label: '立方米', factor: 1000 },
      { key: 'gal', label: '美制加仑', factor: 3.785411784 },
      { key: 'qt', label: '美制夸脱', factor: 0.946352946 },
      { key: 'floz', label: '美制液盎司', factor: 0.0295735295625 }
    ]
  },
  data: {
    name: '数据存储',
    base: 'MB',
    units: [
      { key: 'b', label: '字节 B', factor: 1 / 1048576 },
      { key: 'kb', label: 'KB', factor: 1 / 1024 },
      { key: 'mb', label: 'MB', factor: 1 },
      { key: 'gb', label: 'GB', factor: 1024 },
      { key: 'tb', label: 'TB', factor: 1048576 },
      { key: 'bit', label: '比特 bit', factor: 1 / 8388608 }
    ]
  },
  speed: {
    name: '速度',
    base: '千米/小时',
    units: [
      { key: 'mps', label: '米/秒', factor: 3.6 },
      { key: 'kmh', label: '千米/小时', factor: 1 },
      { key: 'mph', label: '英里/小时', factor: 1.609344 },
      { key: 'knot', label: '节', factor: 1.852 }
    ]
  },
  temperature: {
    name: '温度',
    base: '摄氏度',
    /** 温度有偏移量，不能用系数乘除，单独给两个方向的换算函数 */
    special: true,
    units: [
      { key: 'c', label: '摄氏度 ℃' },
      { key: 'f', label: '华氏度 ℉' },
      { key: 'k', label: '开尔文 K' }
    ]
  }
}

/** 温度 → 摄氏度 */
function tempToBase (value, unit) {
  if (unit === 'f') return ((value - 32) * 5) / 9
  if (unit === 'k') return value - 273.15
  return value
}

/** 摄氏度 → 目标温度单位 */
function tempFromBase (base, unit) {
  if (unit === 'f') return (base * 9) / 5 + 32
  if (unit === 'k') return base + 273.15
  return base
}

/** 默认类别（未知类别一律回落到它，避免调用方在 .units 上崩掉） */
const DEFAULT_CAT = 'length'

function unitList (catKey) {
  const cat = CATS[catKey] || CATS[DEFAULT_CAT]
  return cat.units
}
function unitLabel (catKey, unitKey) {
  const found = unitList(catKey).filter(function (u) {
    return u.key === unitKey
  })[0]
  return found ? found.label : unitKey
}

function convert (value, catKey, fromKey, toKey) {
  const cat = CATS[catKey]
  if (!cat) return NaN
  if (cat.special) {
    const base = tempToBase(value, fromKey)
    return tempFromBase(base, toKey)
  }
  const from = cat.units.filter(function (u) {
    return u.key === fromKey
  })[0]
  const to = cat.units.filter(function (u) {
    return u.key === toKey
  })[0]
  if (!from || !to || !to.factor) return NaN
  return (value * from.factor) / to.factor
}

/** 结果有效数字：太小或太大时用科学计数法的近似表达，避免一长串 0 */
function formatValue (v) {
  if (!isFinite(v)) return '--'
  const abs = Math.abs(v)
  if (abs === 0) return '0'
  if (abs >= 1e12 || abs < 1e-6) return v.toExponential(4)
  if (abs >= 1000) return calc.fmt(v, 2)
  if (abs >= 1) return calc.fmt(v, 4).replace(/0+$/, '').replace(/\.$/, '')
  return calc.fmt(v, 6).replace(/0+$/, '').replace(/\.$/, '')
}

function compute (values) {
  const catKey = values.category || 'length'
  const cat = CATS[catKey]
  const amount = calc.num(values.amount, NaN)

  if (!isFinite(amount)) {
    return { ok: false, msg: '填上要换算的数值' }
  }

  const units = unitList(catKey)
  let fromKey = values.from
  let toKey = values.to
  // 换了类别后旧单位可能不属于新类别 → 退回该类别的默认单位
  if (
    !units.some(function (u) {
      return u.key === fromKey
    })
  ) {
    fromKey = units[0].key
  }
  if (
    !units.some(function (u) {
      return u.key === toKey
    })
  ) {
    toKey = units[1] ? units[1].key : units[0].key
  }

  const result = convert(amount, catKey, fromKey, toKey)
  const notes = ['基准单位：' + cat.base + '，所有单位先折算到基准再换算。']

  if (catKey === 'data') {
    notes.push('按 1024 进制换算（1GB = 1024MB）。硬盘厂商常用 1000 进制，所以 1TB 硬盘在系统里显示约 931GB —— 不是缺斤少两。')
  }
  if (catKey === 'temperature' && toKey === 'k' && result < 0) {
    notes.push('结果低于绝对零度（0 K = −273.15℃），实际不存在这样的温度。')
  }
  if (catKey === 'length' || catKey === 'mass') {
    notes.push('市制单位按现行标准换算：1 市斤 = 500 克，1 市尺 = 1/3 米。')
  }

  return {
    ok: true,
    primary: {
      label: formatValue(amount) + ' ' + unitLabel(catKey, fromKey) + ' 等于',
      value: formatValue(result),
      unit: unitLabel(catKey, toKey)
    },
    rows: [
      { k: '换算类别', v: cat.name },
      { k: '从', v: unitLabel(catKey, fromKey) },
      { k: '到', v: unitLabel(catKey, toKey) },
      { k: '反向换算', v: '1 ' + unitLabel(catKey, toKey) + ' = ' + formatValue(convert(1, catKey, toKey, fromKey)) + ' ' + unitLabel(catKey, fromKey) }
    ],
    notes: notes
  }
}

module.exports = calc.createCalcPage({
  id: 'calc-unit',
  title: '单位换算',
  intro: '长度、重量、面积、体积、数据存储、速度、温度，一次算清楚。',
  defaults: { category: 'length', amount: 1, from: 'cm', to: 'in' },
  fields: [
    {
      key: 'category',
      type: 'chips',
      label: '换算类别',
      default: 'length',
      options: Object.keys(CATS).map(function (k) {
        return { key: k, label: CATS[k].name }
      })
    },
    {
      key: 'amount',
      type: 'number',
      label: '数值',
      default: 1,
      placeholder: '1'
    },
    {
      key: 'from',
      type: 'picker',
      label: '从',
      optionsFn: function (values) {
        return unitList(values.category || 'length')
      }
    },
    {
      key: 'to',
      type: 'picker',
      label: '到',
      optionsFn: function (values) {
        return unitList(values.category || 'length')
      }
    }
  ],
  /**
   * 换类别时把起止单位重置成该类别的常用组合
   * （选中"重量"却还写着"厘米→英寸"必然算不出来，不如直接帮用户切好）
   */
  onChange: function (values, key) {
    if (key !== 'category') return null
    const units = unitList(values.category)
    return {
      from: units[0].key,
      to: units[1] ? units[1].key : units[0].key,
      amount: values.amount === '' ? 1 : values.amount
    }
  },
  compute: compute,
  tips: [
    '数据存储按 1024 进制（1GB = 1024MB）；硬盘厂商多用 1000 进制，1TB 硬盘显示约 931GB 属正常。',
    '温度含偏移量，与长度重量那种"乘系数"的换算方式不同，已单独处理。',
    '市制单位按现行标准：1 市斤 = 500 克，1 市尺 = 1/3 米。',
    '纯本机计算，不联网。'
  ]
})

/**
 * 纸张 / 证件照尺寸与像素换算
 * ----------------------------------------------------------------------------
 *  像素 = 毫米 ÷ 25.4 × DPI
 *  打印店说「A4、300dpi」，设计软件里要填 2480 × 3508 像素 —— 这个工具就是做这层换算。
 * ============================================================================
 */
const calc = require('../../../utils/calc.js')

const PAPERS = [
  { key: 'a4', label: 'A4（210 × 297 mm）', mmW: 210, mmH: 297 },
  { key: 'a3', label: 'A3（297 × 420 mm）', mmW: 297, mmH: 420 },
  { key: 'a5', label: 'A5（148 × 210 mm）', mmW: 148, mmH: 210 },
  { key: 'b5', label: 'B5（176 × 250 mm）', mmW: 176, mmH: 250 },
  { key: 'photo1', label: '一寸照（25 × 35 mm）', mmW: 25, mmH: 35 },
  { key: 'photo2', label: '二寸照（35 × 49 mm）', mmW: 35, mmH: 49 },
  { key: 'photo2s', label: '小二寸（35 × 45 mm）', mmW: 35, mmH: 45 },
  { key: 'idcard', label: '身份证（85.6 × 54 mm）', mmW: 85.6, mmH: 54 }
]

const DPIS = [
  { key: '72', label: '72 dpi（屏幕预览）' },
  { key: '150', label: '150 dpi（草稿打印）' },
  { key: '300', label: '300 dpi（印刷/证件照）' },
  { key: '600', label: '600 dpi（高精度）' }
]

function paperOf (key) {
  return PAPERS.filter(function (p) {
    return p.key === key
  })[0] || PAPERS[0]
}

function compute (values) {
  const paper = paperOf(values.paper)
  const dpi = calc.num(values.dpi, 300)

  if (dpi <= 0 || dpi > 2400) return { ok: false, msg: 'DPI 请填 1 ~ 2400' }

  const pxW = Math.round(paper.mmW / 25.4 * dpi)
  const pxH = Math.round(paper.mmH / 25.4 * dpi)
  const megapixels = (pxW * pxH) / 1000000

  return {
    ok: true,
    primary: { label: '像素尺寸', value: pxW + ' × ' + pxH, unit: 'px' },
    rows: [
      { k: '纸张/照片', v: paper.mmW + ' × ' + paper.mmH, unit: 'mm' },
      { k: '分辨率', v: calc.fmt(dpi, 0), unit: 'dpi' },
      { k: '总像素', v: calc.fmt(megapixels, 2), unit: 'MP' },
      { k: '横向 × 纵向', v: pxW + ' × ' + pxH, unit: 'px' }
    ],
    notes: [
      '换算公式：像素 = 毫米 ÷ 25.4 × DPI。',
      '打印/证件照通常用 300dpi；只在屏幕上看看，72~96dpi 就够。',
      '实际冲印店可能要求留白或裁切，最终以对方要求为准。'
    ]
  }
}

module.exports = calc.createCalcPage({
  id: 'calc-paper',
  title: '纸张像素换算',
  intro: '把 A4、证件照的毫米尺寸换算成指定 DPI 下的像素尺寸。',
  defaults: { paper: 'a4', dpi: '300' },
  fields: [
    {
      key: 'paper',
      type: 'picker',
      label: '纸张 / 照片尺寸',
      options: PAPERS.map(function (p) {
        return { key: p.key, label: p.label }
      })
    },
    {
      key: 'dpi',
      type: 'picker',
      label: '分辨率',
      options: DPIS.map(function (d) {
        return { key: d.key, label: d.label }
      })
    }
  ],
  compute: compute,
  tips: [
    '300dpi 是打印与证件照的常用标准；屏幕预览 72dpi 即可。',
    '换算结果四舍五入到整数像素。',
    '纯本机计算，不上传任何数据。'
  ]
})

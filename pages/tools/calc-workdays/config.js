/**
 * 工作日计算
 * ----------------------------------------------------------------------------
 *  统计两个日期之间有多少个工作日（周一至周五）。
 *  不内置每年的法定节假日/调休表（每年都会变，硬编码反而容易错），
 *  需要时手动填「法定节假日天数」，从工作日里扣掉。
 * ============================================================================
 */
const calc = require('../../../utils/calc.js')

/** 某一天的星期（0=周日） */
function weekdayIndex (dateStr) {
  const p = calc.parseDate(dateStr)
  if (!p) return -1
  return new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay()
}

function compute (values) {
  const start = String(values.start || '')
  const end = String(values.end || '')
  const holidays = calc.num(values.holidays, 0)

  if (!calc.parseDate(start)) return { ok: false, msg: '选择开始日期' }
  if (!calc.parseDate(end)) return { ok: false, msg: '选择结束日期' }
  if (calc.daysBetween(start, end) < 0) return { ok: false, msg: '结束日期不能早于开始日期' }
  if (calc.daysBetween(start, end) > 366 * 20) return { ok: false, msg: '日期范围太大，请控制在 20 年以内' }

  const totalDays = calc.daysBetween(start, end) + 1
  let workdays = 0
  let weekends = 0
  let cursor = start
  let guard = 0

  while (guard < 7320) {
    const day = weekdayIndex(cursor)
    if (day === 0 || day === 6) weekends++
    else workdays++
    if (cursor === end) break
    cursor = calc.addDays(cursor, 1)
    guard++
  }

  if (cursor !== end) {
    return { ok: false, msg: '日期范围太大，请控制在 20 年以内' }
  }

  const actualWorkdays = Math.max(0, workdays - Math.round(holidays))

  return {
    ok: true,
    primary: { label: '工作日', value: calc.fmtInt(actualWorkdays), unit: '天' },
    rows: [
      { k: '总天数（含起止）', v: calc.fmtInt(totalDays), unit: '天' },
      { k: '周末', v: calc.fmtInt(weekends), unit: '天' },
      { k: '按周一至周五', v: calc.fmtInt(workdays), unit: '天' },
      { k: '节假日调整（可负）', v: calc.fmtInt(Math.round(holidays)), unit: '天' }
    ],
    notes: [
      '工作日 = 周一至周五的天数 − 节假日调整天数（调休上班可填负数补回）。',
      '未内置节假日与调休表：遇到调休上班的周末，把「节假日调整」填成负数抵消。',
      '起止日期都计入。'
    ]
  }
}

module.exports = calc.createCalcPage({
  id: 'calc-workdays',
  title: '工作日计算',
  intro: '算两个日期之间有多少个工作日，适合排工期、算交付时间。',
  fields: [
    {
      key: 'start',
      type: 'date',
      label: '开始日期',
      defaultFn: function () {
        return calc.today()
      }
    },
    {
      key: 'end',
      type: 'date',
      label: '结束日期',
      defaultFn: function () {
        return calc.addDays(calc.today(), 30)
      }
    },
    {
      key: 'holidays',
      type: 'number',
      label: '节假日调整',
      unit: '天',
      default: 0,
      placeholder: '0',
      hint: '区间内的法定节假日填正数；调休上班的周末填负数'
    }
  ],
  compute: compute,
  tips: [
    '只按周一至周五统计，不内置每年变化的节假日/调休表。',
    '遇到调休上班的周末，可把「法定节假日」填成负数来抵消。',
    '起止日期都计入；纯本机计算。'
  ]
})

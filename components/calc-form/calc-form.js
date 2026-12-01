/**
 * ============================================================================
 *  计算器表单（公共组件）—— 纯展示 + 抛事件
 * ----------------------------------------------------------------------------
 *  组件不认识任何具体公式，只负责：
 *    按 fields 定义渲染输入项 → 把用户动作抛给页面 → 把页面算好的 result 显示出来
 *  公式在各自工具的 config.js 里，页面逻辑在 utils/calc.js 的 createCalcPage 里。
 *
 *  一个刻意的做法：数值输入**原样保留用户输入的字符串**（不在这里 Number()）。
 *  否则用户输入 "1." 或 "0.05" 的中间状态会被规范化成 1，小数点直接消失。
 *  真正的数值转换由各工具的 compute() 用 num() 完成。
 * ============================================================================
 */
Component({
  options: {
    addGlobalClass: true
  },

  properties: {
    /** 顶部说明 */
    intro: { type: String, value: '' },
    /** 字段定义数组 */
    fields: { type: Array, value: [] },
    /** 当前值（键为字段 key） */
    values: { type: Object, value: {} },
    /** 计算结果：{ ok, primary, rows, notes, warning, msg } */
    result: { type: Object, value: null },
    /** 底部说明 */
    tips: { type: Array, value: [] },
    /** 结果是否已复制 */
    copied: { type: Boolean, value: false }
  },

  data: {
    /** 展开的说明（点问号看公式） */
    openHint: ''
  },

  methods: {
    /** 数值输入：抛原始字符串 */
    onNumberInput (e) {
      this.triggerEvent('fieldchange', {
        key: e.currentTarget.dataset.key,
        value: e.detail.value
      })
    },

    /** 快捷值（如公积金 5% / 7% / 12%） */
    onChipTap (e) {
      const ds = e.currentTarget.dataset
      this.triggerEvent('fieldchange', { key: ds.key, value: ds.value })
    },

    /** 分段选择 */
    onSelectTap (e) {
      const ds = e.currentTarget.dataset
      this.triggerEvent('fieldchange', { key: ds.key, value: ds.value })
    },

    /** 原生选择器：把下标换成选项的 key 抛出去 */
    onPickerChange (e) {
      const ds = e.currentTarget.dataset
      const field = (this.data.fields || []).filter(function (f) {
        return f.key === ds.key
      })[0]
      const options = (field && field.options) || []
      const picked = options[Number(e.detail.value)]
      this.triggerEvent('fieldchange', {
        key: ds.key,
        value: picked ? picked.key : ds.key
      })
    },

    /** 日期选择 */
    onDateChange (e) {
      this.triggerEvent('fieldchange', {
        key: e.currentTarget.dataset.key,
        value: e.detail.value
      })
    },

    /** 动态行：某一列变化 */
    onRowInput (e) {
      const ds = e.currentTarget.dataset
      this.triggerEvent('rowchange', {
        key: ds.key,
        index: Number(ds.index),
        sub: ds.sub,
        value: e.detail.value
      })
    },

    onRowAdd (e) {
      this.triggerEvent('rowadd', { key: e.currentTarget.dataset.key })
    },

    onRowRemove (e) {
      const ds = e.currentTarget.dataset
      this.triggerEvent('rowremove', { key: ds.key, index: Number(ds.index) })
    },

    /** 展开/收起某个字段的说明 */
    onToggleHint (e) {
      const key = e.currentTarget.dataset.key
      this.setData({ openHint: this.data.openHint === key ? '' : key })
    },

    onCopy () {
      this.triggerEvent('copy')
    },

    onReset () {
      this.triggerEvent('reset')
    }
  }
})

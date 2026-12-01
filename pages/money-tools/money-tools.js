/**
 * ============================================================================
 *  更多钱与工资工具
 * ----------------------------------------------------------------------------
 *  首页「全部」里钱与工资分类只放 6 个基础工具，点分类标题右侧「更多」进到这里，
 *  可以看到全部 7 个（含折扣与满减）。列表由 config/tools.js 驱动。
 * ============================================================================
 */
const toolRegistry = require('../../config/tools.js')
const dialog = require('../../utils/dialog.js')

Page({
  data: {
    tools: [],
    count: 0,
    basicCount: 0
  },

  onLoad () {
    const tools = toolRegistry.getToolsByCategory('money')
    this.setData({
      tools: tools,
      count: tools.length,
      basicCount: tools.filter(function (t) {
        return t.showInAll !== false
      }).length
    })
  },

  onToolTap (e) {
    const id = e.currentTarget.dataset.id
    const tool = toolRegistry.getToolById(id)
    if (!tool) return
    if (tool.status !== 'online') {
      dialog.toast('功能准备中，敬请期待')
      return
    }
    wx.navigateTo({
      url: tool.path,
      fail: function () {
        dialog.toast('打开失败，请稍后重试')
      }
    })
  },

  onShareAppMessage () {
    return {
      title: '钱与工资工具合集｜个税、社保、房贷、年终奖',
      path: '/pages/index/index'
    }
  }
})

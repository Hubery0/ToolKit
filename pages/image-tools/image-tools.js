/**
 * ============================================================================
 *  更多图片工具
 * ----------------------------------------------------------------------------
 *  首页「全部」里图片分类只放 6 个基础工具，点分类标题右侧「更多」进到这里，
 *  可以看到全部图片工具（含转 PDF、EXIF、边框、批量、取色）。
 *  列表完全由 config/tools.js 驱动，新增工具不用改本页。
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
    const tools = toolRegistry.getToolsByCategory('image')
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
      title: '图片工具合集｜转换、压缩、PDF、水印、取色',
      path: '/pages/index/index'
    }
  }
})

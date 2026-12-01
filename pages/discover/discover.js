/**
 * ============================================================================
 *  清单 —— 全部功能的列表
 * ----------------------------------------------------------------------------
 *  这里是「工具箱」的一句话索引：一屏看完所有工具，点任意一条直接进工具。
 *
 *  曾经还放着「远期方向（需要服务器、当前不做）」和「当前阶段：只做零服务器成本的工具」
 *  两块说明，以及页脚版本号 —— 都按产品决定移除了：
 *  清单就是清单，用户来这里是为了看「有哪些工具、点哪个」，
 *  不需要读产品规划，也不需要知道我们为什么不做什么。
 *  （远期方向的数据仍保留在 config/tools.js 的 roadmap 里，只是不再展示。）
 *
 *  纯静态页，不涉及次数与广告，因此不用公共 Mixin。
 * ============================================================================
 */
const toolRegistry = require('../../config/tools.js')

Page({
  data: {
    /** 已上线工具（来自 config/tools.js 的注册表） */
    onlineTools: []
  },

  onLoad () {
    this.setData({
      onlineTools: toolRegistry.getOnlineTools()
    })
  },

  /** 打开工具（普通页面与 tabBar 页面各走各的，并互相兜底）；未上线只提示 */
  onToolTap (e) {
    const dataset = e.currentTarget.dataset || {}
    if (!dataset.id) return
    const tool = toolRegistry.getToolById(dataset.id)
    if (!tool) return
    if (tool.status !== 'online') {
      wx.showToast({ title: '「' + tool.name + '」正在开发中', icon: 'none' })
      return
    }
    const onFail = function () {
      wx.showToast({ title: '打开失败，请稍后重试', icon: 'none' })
    }
    if (tool.isTab) {
      wx.switchTab({
        url: tool.path,
        fail: function () {
          wx.navigateTo({ url: tool.path, fail: onFail })
        }
      })
      return
    }
    wx.navigateTo({
      url: tool.path,
      fail: function () {
        wx.switchTab({ url: tool.path, fail: onFail })
      }
    })
  },

  onGoTools () {
    // 回工具箱：它有 tabBar 时用 switchTab；当前没有 tabBar（已停用），
    // 而本页是从工具箱 navigateTo 进来的，所以退回上一页即可
    wx.switchTab({
      url: '/pages/index/index',
      fail: function () {
        const pages = getCurrentPages ? getCurrentPages() : []
        if (pages && pages.length > 1) {
          wx.navigateBack({ delta: 1 })
        } else {
          wx.redirectTo({
            url: '/pages/index/index',
            fail: function () {
              wx.showToast({ title: '打开失败，请稍后重试', icon: 'none' })
            }
          })
        }
      }
    })
  },

  /**
   * 去「设置与使用说明」页
   * 开发版会显示「云环境 → 内容安全自检」；体验版/正式版会隐藏云环境面板。
   */
  onGoSettings () {
    wx.navigateTo({
      url: '/pages/more/more',
      fail: function () {
        wx.showToast({ title: '打开失败，请稍后重试', icon: 'none' })
      }
    })
  },

  onShareAppMessage () {
    return { title: '工具百宝囊｜图片处理与实用小工具', path: '/pages/index/index' }
  }
})

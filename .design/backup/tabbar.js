/**
 * ============================================================================
 *  底部 Tab 栏配置（当前**已停用**，接入广告后再打开）
 * ----------------------------------------------------------------------------
 *  为什么现在没有底部栏：
 *    微信规定 tabBar.list 最少 2 项、最多 5 项，**不能只留一项**。
 *    而「我的」页当前主要是使用次数与广告相关的内容（无广告时没有意义），
 *    所以选择整个去掉 tabBar，只保留工具箱一个入口。
 *
 *  怎么恢复（接入流量广告后）：
 *    1) 把下面 RESTORE_TABBAR 这个对象原样贴回 app.json（新增一个 "tabBar" 字段）；
 *    2) 确认 assets/tabbar/ 下的 8 个图标还在（一直留在包里，没有删）；
 *    3) 重新编译。tabBar 图标索引在"打开项目"时构建，必要时关闭项目重新打开一次。
 *
 *  代码侧不用改：utils/page.js 的 goTab() 会先试 switchTab、失败再退回 navigateTo，
 *  所以"有 tabBar / 没 tabBar"两种配置下跳转都能正常工作。
 * ============================================================================
 */

/** 恢复时把这段贴进 app.json（键名与微信官方一致） */
const RESTORE_TABBAR = {
  color: '#8a9099',
  selectedColor: '#dc3a20',
  backgroundColor: '#ffffff',
  borderStyle: 'black',
  list: [
    {
      pagePath: 'pages/index/index',
      text: '工具箱',
      iconPath: '/assets/tabbar/tool.png',
      selectedIconPath: '/assets/tabbar/tool-active.png'
    },
    {
      pagePath: 'pages/more/more',
      text: '我的',
      iconPath: '/assets/tabbar/more.png',
      selectedIconPath: '/assets/tabbar/more-active.png'
    }
  ]
}

/** 曾经用过的 4 项版本（工具箱 / 加水印 / 发现 / 我的），需要时也能参考 */
const LEGACY_TABBAR_4 = {
  color: '#8a9099',
  selectedColor: '#dc3a20',
  backgroundColor: '#ffffff',
  borderStyle: 'black',
  list: [
    { pagePath: 'pages/index/index', text: '工具箱', iconPath: '/assets/tabbar/tool.png', selectedIconPath: '/assets/tabbar/tool-active.png' },
    { pagePath: 'pages/tools/watermark/watermark', text: '加水印', iconPath: '/assets/tabbar/watermark.png', selectedIconPath: '/assets/tabbar/watermark-active.png' },
    { pagePath: 'pages/discover/discover', text: '发现', iconPath: '/assets/tabbar/discover.png', selectedIconPath: '/assets/tabbar/discover-active.png' },
    { pagePath: 'pages/more/more', text: '我的', iconPath: '/assets/tabbar/more.png', selectedIconPath: '/assets/tabbar/more-active.png' }
  ]
}

module.exports = {
  /** 当前是否启用底部 Tab 栏（app.json 里已经没有 tabBar 字段，所以是 false） */
  enabled: false,
  /** 恢复用的配置 */
  RESTORE_TABBAR: RESTORE_TABBAR,
  LEGACY_TABBAR_4: LEGACY_TABBAR_4
}

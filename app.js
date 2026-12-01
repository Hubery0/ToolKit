/**
 * ============================================================================
 *  小程序入口 —— 公共底层
 *  职责：初始化云开发、暴露全局数据、预拉取用户次数、全局异常上报
 *  ⚠️ 新增工具时无需修改本文件。
 * ============================================================================
 */
const config = require('./config.js')
const cloudUtil = require('./utils/cloud.js')
const quota = require('./utils/quota.js')
const util = require('./utils/util.js')

App({
  /** 全局数据（页面通过 getApp().globalData 读取） */
  globalData: {
    /** 全局配置引用，便于页面统一访问 */
    config: config,
    /** 云开发是否初始化成功 */
    cloudReady: false,
    /** 系统信息（一次性获取并缓存，避免各页面重复调用） */
    systemInfo: null,
    /** 启动参数（场景值、分享参数等） */
    launchOptions: null,
    /** 最近一次用户次数快照 */
    quotaState: null
  },

  onLaunch (options) {
    this.globalData.launchOptions = options || null
    this.globalData.systemInfo = util.getSystemInfo()

    // 1) 初始化云开发（未配置 envId 时返回 false，开发版会自动降级为本地模拟次数）
    this.globalData.cloudReady = cloudUtil.init()
    if (!this.globalData.cloudReady) {
      util.log('[app] 云开发未就绪：请在 config.js 中填写 cloud.envId')
    }

    // 2) 静默预拉取次数，缩短首页/工具页首次展示等待时间
    const that = this
    quota
      .fetch({ force: true })
      .then(function (res) {
        that.globalData.quotaState = res.state
      })
      .catch(function (err) {
        util.log('[app] 预拉取次数失败', err)
      })
  },

  onShow () {
    // 从后台切回前台时，次数可能已被其他端消耗，标记缓存过期
    quota.markStale()
  },

  /** 全局异常捕获，便于排查线上问题 */
  onError (err) {
    console.error('[app onError]', err)
  },

  /** 未处理的 Promise 异常 */
  onUnhandledRejection (res) {
    console.error('[app onUnhandledRejection]', res && res.reason)
  },

  /** 页面不存在兜底 */
  onPageNotFound (res) {
    console.warn('[app onPageNotFound]', res)
    wx.reLaunch({ url: '/pages/index/index' })
  }
})

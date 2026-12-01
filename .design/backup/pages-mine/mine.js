/**
 * ============================================================================
 *  我的 —— 用户中心（次数补充的唯一入口）
 * ----------------------------------------------------------------------------
 *  设计说明：
 *   「看广告增加次数」集中在本页，首页与各工具页不再常驻展示广告按钮，
 *   保持工具页干净；工具页在次数不足时仍会按需弹出解锁弹窗（闭环必需）。
 *
 *   本页复用 utils/page.js Mixin 的 watchAdForReward()：
 *   播放激励视频 → 云函数发放次数 → 同步剩余次数，全程无需重复写变现逻辑。
 * ============================================================================
 */
const { createToolkitPage } = require('../../utils/page.js')
const config = require('../../config.js')
const util = require('../../utils/util.js')
const ad = require('../../utils/ad.js')
const toolRegistry = require('../../config/tools.js')

Page(
  createToolkitPage({
    data: {
      /** 版本号 */
      version: config.version,
      /** 已上线 / 即将上线工具数量 */
      onlineToolCount: toolRegistry.getOnlineCount(),
      comingToolCount: toolRegistry.tools.filter(function (t) {
        return t.status === 'coming'
      }).length,
      /** 每日免费次数 */
      dailyFree: config.quota.dailyFree,
      /** 单次广告奖励次数 */
      rewardPerAd: config.quota.rewardPerAd,
      /** 广告次数是否不限（adMaxPerDay <= 0 表示不限） */
      adUnlimited: config.quota.adMaxPerDay <= 0,
      /** 业务日期（用于说明「今日」口径） */
      today: util.todayKey()
    },

    onLoad () {
      // 预加载激励视频，缩短点击后的等待时间
      if (ad.isConfigured()) ad.preload()
    },

    onShow () {
      // 从工具页切回时刷新一次，保证次数显示实时（Mixin 已自动处理，这里仅补充日期）
      this.setData({ today: util.todayKey() })
    },

    /**
     * 看视频领次数（本页核心动作）
     * 直接播放广告，不再二次确认；完整播放后由服务端发放次数
     */
    async onWatchAd () {
      if (this.data.adModal.loading) return
      const ok = await this.watchAdForReward()
      util.log('[mine] 看广告领次数结果：', ok)
    },

    /** 去工具箱 */
    onGoTools () {
      this.goHome()
    },

    /** 分享 */
    onShareAppMessage () {
      return {
        title: '万能工具箱｜图片转换、压缩全免费',
        path: '/pages/index/index'
      }
    },

    onShareTimeline () {
      return { title: '万能工具箱｜免费图片格式转换与压缩' }
    }
  })
)

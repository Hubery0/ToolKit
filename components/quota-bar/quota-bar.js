/**
 * ============================================================================
 *  次数读数行（公共组件，全局已注册，工具页直接用）
 * ----------------------------------------------------------------------------
 *  纯展示：把「今日剩余 / 免费 / 奖励」做成一行刻线读数，而不是一张卡片。
 *  「看广告增加次数」统一收敛到「更多资源」页；次数为 0 时本行变警示色并提供跳转。
 *
 *  用法：
 *    <quota-bar remaining="{{quotaState.remaining}}" free="{{quotaState.free}}"
 *               bonus="{{quotaState.bonus}}" loading="{{quotaState.loading}}"
 *               available="{{quotaState.available}}" />
 * ============================================================================
 */
Component({
  options: {
    addGlobalClass: true
  },

  /**
   * 不限次数模式（config.quota.enforce = false）自动切换展示，
   * 页面不必逐个传参 —— 与 ad-unlock-modal 的做法一致
   */
  attached () {
    const config = require('../../config.js')
    if (config.quota && config.quota.enforce === false) this.setData({ unlimited: true })
  },

  properties: {
    /** 剩余总次数 */
    remaining: { type: Number, value: 0 },
    /** 免费次数 */
    free: { type: Number, value: 0 },
    /** 广告奖励次数 */
    bonus: { type: Number, value: 0 },
    /** 是否加载中 */
    loading: { type: Boolean, value: false },
    /** 是否已拿到服务端数据 */
    available: { type: Boolean, value: false },
    /** 是否不限次数（不传则由组件自己按配置判断） */
    unlimited: { type: Boolean, value: false }
  },

  data: {
    /** 次数是否已用完 */
    exhausted: false,
    /** 数值占位（未取到数据时显示 --） */
    pending: true
  },

  observers: {
    'remaining, available, loading, unlimited': function (remaining, available, loading, unlimited) {
      const pending = !available && !!loading
      this.setData({
        // 不限次数时永远不是"已用完"
        exhausted: !unlimited && !!available && remaining <= 0,
        pending: pending && !unlimited
      })
    }
  },

  methods: {
    /** 次数用完时点整行可跳「我的」页补充（纯导航，不是广告入口） */
    onTapBar () {
      if (!this.data.exhausted) return
      // 先试 switchTab（有 tabBar 时的唯一可行方式），失败再退回 navigateTo
      // （当前项目已停用 tabBar，走的是后者）
      wx.switchTab({
        url: '/pages/more/more',
        fail: function () {
          wx.navigateTo({
            url: '/pages/more/more',
            fail: function () {
              /* 打开失败就静默忽略：这只是个补充入口，不该打断用户 */
            }
          })
        }
      })
    }
  }
})

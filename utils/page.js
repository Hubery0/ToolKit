/**
 * ============================================================================
 *  工具页面公共 Mixin —— 公共底层（复用变现闭环的关键）
 * ----------------------------------------------------------------------------
 *  解决的问题：让「新增工具 = 只写工具自己的业务逻辑」成为现实。
 *  使用方式（工具页面 js）：
 *
 *    const { createToolkitPage } = require('../../../utils/page.js')
 *    const quota = require('../../../utils/quota.js')
 *
 *    Page(createToolkitPage({
 *      // 1) 工具自己的 data（会与公共 data 合并）
 *      data: { xxx: 1 },
 *      // 2) 工具自己的生命周期（公共逻辑执行后自动调用）
 *      onLoad(options) {},
 *      onShow() {},
 *      // 3) 工具自己的方法
 *      async onConvert() {
 *        if (!(await this.requireQuota())) return   // ← 次数拦截（不足自动弹广告解锁）
 *        ... 执行工具逻辑 ...
 *        if (success) await this.consumeQuota({ requestId })   // ← 成功后扣减
 *      }
 *    }))
 *
 *  页面 wxml 只需要两行（全局已注册组件，无需再写 json）：
 *    <quota-bar remaining="{{quotaState.remaining}}" free="{{quotaState.free}}"
 *               bonus="{{quotaState.bonus}}" loading="{{quotaState.loading}}"
 *               available="{{quotaState.available}}" />   <!-- 纯展示，无需绑定事件 -->
 *    <ad-unlock-modal id="adUnlockModal" visible="{{adModal.visible}}" loading="{{adModal.loading}}"
 *        title="{{adModal.title}}" content="{{adModal.content}}"
 *        bind:confirm="onAdUnlockConfirm" bind:cancel="onAdUnlockCancel" />
 *
 *  注意：用户主动「看广告补充次数」的入口统一在「我的」页（pages/more/more），
 *       工具页只在次数不足时由 requireQuota() 弹一次解锁弹窗，不常驻广告按钮。
 *
 *  Mixin 注入的能力：
 *    data.quotaState / data.adModal
 *    refreshQuota(force)             刷新次数
 *    requireQuota()                  Promise<Boolean> 次数拦截（不足时自动走广告解锁）
 *    consumeQuota({requestId,cost})  Promise 扣减次数（工具执行成功后调用）
 *    openAdUnlockModal()             主动打开广告解锁弹窗（返回 Promise<Boolean>）
 *    watchAdForReward()              播放广告 + 服务端发次数（「更多资源」页直接调用）
 *    onAdUnlockConfirm / onAdUnlockCancel   （解锁弹窗的 WXML 绑定用）
 *    goMine() / goHome()             切换 tabBar 页面（内部使用 wx.switchTab）
 *    applyQuotaState(state)          手动同步次数
 * ============================================================================
 */
const config = require('../config.js')
const quota = require('./quota.js')
const ad = require('./ad.js')
const dialog = require('./dialog.js')
const util = require('./util.js')

/** 广告解锁弹窗组件在页面中的 id（约定，不要修改） */
const AD_MODAL_ID = '#adUnlockModal'

const TEXTS = config.ad.texts

/** 构建弹窗文案（奖励次数来自配置，避免硬编码） */
function buildModalContent (reward) {
  const rewardNum = reward || config.quota.rewardPerAd
  return String(TEXTS.unlockContent).replace('{reward}', rewardNum)
}

/**
 * 广告尚未接入时的弹窗文案：只讲规则与恢复时间
 * 不能承诺「看视频领次数」——用户点了没反应比没有按钮更糟
 */
function buildPendingContent () {
  return String(TEXTS.pendingContent || '每天赠送 {dailyFree} 次免费次数，明天 0 点自动恢复。').replace(
    '{dailyFree}',
    config.quota.dailyFree
  )
}

/**
 * 包装页面配置，注入公共变现闭环能力
 * @param {Object} options 原生 Page 配置对象
 * @returns {Object} 可直接传给 Page() 的配置对象
 */
function createToolkitPage (options) {
  const user = options || {}
  const page = Object.assign({}, user)

  /* ---------------- 1. 合并 data ---------------- */
  page.data = Object.assign(
    {
      /** 次数状态（组件与页面统一读取） */
      quotaState: Object.assign({}, quota.DEFAULT_STATE, { loading: true }),
      /** 广告解锁弹窗状态 */
      adModal: {
        visible: false,
        loading: false,
        /** 'reward' 看视频领次数 | 'notice' 仅告知（广告尚未接入） */
        mode: 'reward',
        title: TEXTS.unlockTitle,
        content: buildModalContent(),
        confirmText: TEXTS.unlockConfirm,
        cancelText: TEXTS.unlockCancel,
        tips: '',
        rewardPerAd: config.quota.rewardPerAd
      }
    },
    user.data || {}
  )

  /* ---------------- 2. 生命周期包装（公共逻辑先执行，再执行用户逻辑） ---------------- */
  const userOnLoad = user.onLoad
  const userOnShow = user.onShow
  const userOnHide = user.onHide
  const userOnUnload = user.onUnload
  const userOnPullDownRefresh = user.onPullDownRefresh
  const userOnQuotaChange = user.onQuotaChange

  page.onLoad = function (query) {
    // 实例级状态（不放在 data 中，避免 setData 开销）
    this.__pendingQuotaResolve = null
    this.__quotaRefreshing = null

    // 静默预加载广告，缩短用户点击后的等待
    if (ad.isConfigured()) ad.preload()

    this.refreshQuota(false)
    if (typeof userOnLoad === 'function') userOnLoad.call(this, query)
  }

  page.onShow = function () {
    // 每次进入页面校验一次次数（命中缓存则不产生网络请求）
    this.refreshQuota(false)
    if (typeof userOnShow === 'function') userOnShow.call(this)
  }

  page.onHide = function () {
    if (typeof userOnHide === 'function') userOnHide.call(this)
  }

  page.onUnload = function () {
    // 释放未闭环的等待，防止 Promise 悬挂
    this.finishQuotaPending(false)
    if (typeof userOnUnload === 'function') userOnUnload.call(this)
  }

  page.onPullDownRefresh = function () {
    const that = this
    this.refreshQuota(true).then(function () {
      wx.stopPullDownRefresh()
      if (typeof userOnPullDownRefresh === 'function') userOnPullDownRefresh.call(that)
    })
  }

  /* ---------------- 3. 注入方法（这些方法名由公共层保留，工具页勿覆盖） ---------------- */

  /**
   * 刷新次数
   * @param {Boolean} force 是否强制走网络
   * @returns {Promise<{ok, code, msg, state}>}
   */
  page.refreshQuota = function (force) {
    const that = this
    if (this.__quotaRefreshing) return this.__quotaRefreshing

    this.__quotaRefreshing = quota
      .fetch({ force: !!force })
      .then(function (res) {
        that.__quotaRefreshing = null
        that.applyQuotaState(res.state)
        that.setData({ 'quotaState.loading': false, 'quotaState.available': !!res.ok && res.state.available })
        return res
      })
      .catch(function (err) {
        that.__quotaRefreshing = null
        that.setData({ 'quotaState.loading': false })
        util.warn('[page] refreshQuota 异常', err)
        return { ok: false, code: 'UNKNOWN', msg: '次数获取失败', state: quota.getState() }
      })

    return this.__quotaRefreshing
  }

  /**
   * 同步次数到视图，并触发用户的 onQuotaChange 钩子
   * @param {Object} state
   */
  page.applyQuotaState = function (state) {
    const next = Object.assign({}, quota.DEFAULT_STATE, state || {}, { loading: false })
    this.setData({ quotaState: next })
    if (typeof userOnQuotaChange === 'function') {
      try {
        userOnQuotaChange.call(this, next)
      } catch (e) {
        util.warn('[page] onQuotaChange 异常', e)
      }
    }
    return next
  }

  /**
   * 次数拦截（所有工具使用前的统一入口）
   *   - 有次数：直接放行（返回 true）
   *   - 无次数：弹出广告解锁弹窗，用户完整看完广告并成功领取后放行（返回 true）
   *   - 用户放弃 / 广告未看完 / 发奖失败：返回 false，工具逻辑不应执行
   * @param {Object} [opts] { title, content }
   * @returns {Promise<Boolean>}
   */
  page.requireQuota = function (opts) {
    const that = this
    return this.refreshQuota(true).then(function (res) {
      if (!res.ok) {
        dialog.toast(res.msg || '次数校验失败，请检查网络后重试')
        return false
      }
      // 不限次数模式（config.quota.enforce = false）：直接放行
      if (res.state.unlimited) return true
      if (res.state.remaining > 0) return true

      // 次数不足：进入广告解锁流程
      return that.openAdUnlockModal(opts)
    })
  }

  /**
   * 打开广告解锁弹窗
   * @param {Object} [opts] { title, content }
   * @returns {Promise<Boolean>} 是否成功解锁
   */
  page.openAdUnlockModal = function (opts) {
    const that = this
    const options = opts || {}
    /** 广告能不能真的用：不能用时只告知规则，不承诺看视频 */
    const adUsable = ad.isUsable()

    return new Promise(function (resolve) {
      that.__pendingQuotaResolve = resolve

      const title = options.title || (adUsable ? TEXTS.unlockTitle : TEXTS.pendingTitle || '今天的次数用完了')
      const content = options.content || (adUsable ? buildModalContent(config.quota.rewardPerAd) : buildPendingContent())

      const component = that.selectComponent && that.selectComponent(AD_MODAL_ID)
      if (component) {
        that.setData({
          adModal: {
            visible: true,
            loading: false,
            mode: adUsable ? 'reward' : 'notice',
            title: title,
            content: content,
            confirmText: adUsable ? TEXTS.unlockConfirm : TEXTS.pendingConfirm || '知道了',
            cancelText: adUsable ? TEXTS.unlockCancel : '',
            tips: adUsable ? '' : TEXTS.pendingTips || '',
            rewardPerAd: config.quota.rewardPerAd
          }
        })
      } else {
        // 兜底：页面未引入 <ad-unlock-modal> 时使用系统弹窗，保证流程不断
        dialog
          .adUnlockConfirm({
            title: title,
            content: content,
            confirmText: adUsable ? TEXTS.unlockConfirm : TEXTS.pendingConfirm || '知道了',
            cancelText: adUsable ? TEXTS.unlockCancel : ''
          })
          .then(function (yes) {
            if (yes && adUsable) {
              that.watchAdForReward().then(function (ok) {
                that.finishQuotaPending(ok)
              })
            } else {
              that.finishQuotaPending(false)
            }
          })
      }
    })
  }

  /** 结束等待中的次数拦截 Promise */
  page.finishQuotaPending = function (value) {
    const resolve = this.__pendingQuotaResolve
    this.__pendingQuotaResolve = null
    if (typeof resolve === 'function') resolve(!!value)
  }

  /**
   * 播放激励视频 → 服务端发放奖励次数
   * @returns {Promise<Boolean>} 是否成功获得次数
   */
  page.watchAdForReward = function () {
    const that = this
    this.setData({ 'adModal.loading': true })

    return ad
      .show()
      .then(function (adRes) {
        if (!adRes.ok) {
          that.setData({ 'adModal.loading': false })
          dialog.toast(adRes.msg || TEXTS.notFinished)
          return false
        }
        // 广告已完整播放 → 由服务端发放次数（服务端会再做防刷校验）
        return quota.reward().then(function (res) {
          that.setData({ 'adModal.loading': false, 'adModal.visible': false })
          if (!res.ok) {
            dialog.toast(res.msg || '奖励发放失败，请稍后重试')
            return false
          }
          that.applyQuotaState(res.state)
          dialog.toast(String(TEXTS.rewarded).replace('{reward}', res.state.rewardPerAd), 'success', 1600)
          return true
        })
      })
      .catch(function (err) {
        that.setData({ 'adModal.loading': false })
        util.warn('[page] watchAdForReward 异常', err)
        dialog.toast(TEXTS.failed)
        return false
      })
  }

  /**
   * 通用「看广告解锁」点击处理器
   * 说明：次数条组件已改为纯展示，本方法供自定义按钮（如页面自己画的补充入口）绑定使用
   */
  page.onAdUnlock = function () {
    this.openAdUnlockModal({})
  }

  /** 弹窗内主按钮：广告可用时看视频，不可用时就是「知道了」 */
  page.onAdUnlockConfirm = function () {
    const that = this
    if (!ad.isUsable()) {
      this.setData({ 'adModal.visible': false, 'adModal.loading': false })
      this.finishQuotaPending(false)
      return
    }
    this.watchAdForReward().then(function (ok) {
      that.finishQuotaPending(ok)
    })
  }

  /** 弹窗关闭 / 取消 */
  page.onAdUnlockCancel = function () {
    this.setData({ 'adModal.visible': false, 'adModal.loading': false })
    this.finishQuotaPending(false)
  }

  /* ---------------- 页面跳转（兼容"有 tabBar / 没 tabBar"两种配置） ---------------- */

  /**
   * 跳到一个"可能是 tabBar 页"的地址
   *
   * 先试 switchTab：目标确实是 tabBar 页时这是唯一可行的方式（navigateTo 会直接失败）。
   * 失败再退回 navigateTo：当前项目已停用 tabBar（微信要求 tabBar 至少 2 项，
   * 想只留工具箱就只能整个去掉），此时页面是普通页面，必须用 navigateTo。
   *
   * 这样两种配置下调用方都不用改 —— 以后接入广告恢复「我的」Tab，这里无需调整。
   * @param {String} url
   */
  page.goTab = function (url) {
    if (!url) return
    const fallback = function (err) {
      util.warn('[page] switchTab 不可用，改用 navigateTo', url, err)
      wx.navigateTo({
        url: url,
        fail: function (err2) {
          util.warn('[page] navigateTo 也失败', url, err2)
        }
      })
    }
    wx.switchTab({
      url: url,
      fail: fallback
    })
  }

  /** 去「我的」页（当前不是 Tab，但调用方无需关心） */
  page.goMine = function () {
    this.goTab('/pages/more/more')
  }

  /** 兼容旧名（历史代码/文档里可能还写着 goMore） */
  page.goMore = page.goMine

  /** 回工具箱首页（可能是 tabBar 页，也可能不是） */
  page.goHome = function () {
    this.goTab('/pages/index/index')
  }

  /**
   * 扣减次数（⚠️ 必须在「工具执行成功」之后调用，失败不扣费）
   * @param {Object} opts { toolId, requestId, cost }
   * @returns {Promise<{ok, code, msg, state}>}
   */
  page.consumeQuota = function (opts) {
    const that = this
    const options = Object.assign({ toolId: 'unknown' }, opts || {})
    if (!options.requestId) options.requestId = util.uuid('use')

    return quota.consume(options).then(function (res) {
      that.applyQuotaState(res.state)
      if (!res.ok) {
        // 扣费失败不阻断用户（图片已转换成功），仅记录并提示
        util.warn('[page] 扣减次数失败', res.code, res.msg)
        if (res.code === 'NO_QUOTA' || res.code === 'DAILY_LIMIT') {
          dialog.toast(res.msg)
        }
      }
      return res
    })
  }

  return page
}

module.exports = {
  createToolkitPage: createToolkitPage,
  AD_MODAL_ID: AD_MODAL_ID,
  buildModalContent: buildModalContent
}

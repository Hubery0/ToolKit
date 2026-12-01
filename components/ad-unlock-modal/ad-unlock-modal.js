/**
 * ============================================================================
 *  广告解锁弹窗（公共组件，全局已注册，工具页直接用）
 * ----------------------------------------------------------------------------
 *  纯展示组件：不直接调用广告与云函数，
 *  点击「看视频领次数」只派发 confirm 事件，由 utils/page.js 统一编排
 *  「播放广告 → 服务端发次数 → 放行工具」的完整流程。
 * ============================================================================
 */
Component({
  options: {
    addGlobalClass: true
  },

  /**
   * 广告未接入时自动切到 notice 模式（不展示「+N 次」、不显示「看视频」）
   * 页面可以用 mode 属性显式覆盖
   */
  attached () {
    const ad = require('../../utils/ad.js')
    if (!ad.isUsable()) this.setData({ mode: 'notice' })
  },

  properties: {
    /** 是否显示 */
    visible: { type: Boolean, value: false },
    /**
     * 模式：
     *   'reward' 看视频领次数（广告已接入）
     *   'notice' 只告知规则（广告尚未接入，不承诺看视频）
     */
    mode: { type: String, value: 'reward' },
    /** 标题 */
    title: { type: String, value: '免费次数已用完' },
    /** 说明文案 */
    content: { type: String, value: '' },
    /** 本次可获得的次数（用于文案与按钮展示） */
    rewardPerAd: { type: Number, value: 1 },
    /** 是否处理中（广告播放中 / 发奖中） */
    loading: { type: Boolean, value: false },
    /** 确认按钮文案 */
    confirmText: { type: String, value: '看视频领次数' },
    /** 取消按钮文案 */
    cancelText: { type: String, value: '稍后再说' },
    /** 底部补充说明 */
    tips: { type: String, value: '完整观看广告后自动到账，中途关闭不发放；也可在「更多资源」页随时补充次数' }
  },

  methods: {
    /** 点击遮罩关闭 */
    onMaskTap () {
      if (this.data.loading) return
      this.triggerEvent('cancel')
    },

    /** 阻止卡片区域冒泡 */
    noop () {},

    /** 确认：去观看广告 */
    onConfirm () {
      if (this.data.loading) return
      this.triggerEvent('confirm')
    },

    /** 取消 */
    onCancel () {
      if (this.data.loading) return
      this.triggerEvent('cancel')
    }
  }
})

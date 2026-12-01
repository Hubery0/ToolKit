/**
 * ============================================================================
 *  弹窗工具类 —— 公共底层
 *  统一封装：轻提示 / 加载态 / 确认框 / 原生弹窗，全部返回 Promise 便于链式调用
 *  新增工具直接 require 使用，禁止各页面重复写 wx.showModal。
 * ============================================================================
 */
const util = require('./util.js')

/** 防止 loading 叠加 */
let loadingCount = 0

/**
 * 轻提示
 * @param {String} title
 * @param {String} [icon] none | success | error | loading
 * @param {Number} [duration]
 */
function toast (title, icon, duration) {
  wx.showToast({
    title: String(title || ''),
    icon: icon || 'none',
    duration: duration || 1800,
    mask: false
  })
}

/** 显示加载中 */
function loading (title) {
  loadingCount++
  wx.showLoading({
    title: title || '处理中…',
    mask: true
  })
}

/** 关闭加载中 */
function hideLoading () {
  loadingCount = Math.max(0, loadingCount - 1)
  if (loadingCount === 0) {
    wx.hideLoading()
  }
}

/** 强制关闭所有加载态（异常兜底） */
function resetLoading () {
  loadingCount = 0
  try {
    wx.hideLoading()
  } catch (e) {
    /* 忽略 */
  }
}

/**
 * 确认框（Promise 化）
 * @param {Object} opts { title, content, confirmText, cancelText, showCancel }
 * @returns {Promise<Boolean>} 是否点击了确定
 */
function confirm (opts) {
  const options = opts || {}
  return new Promise(function (resolve) {
    wx.showModal({
      title: options.title || '提示',
      content: options.content || '',
      confirmText: options.confirmText || '确定',
      cancelText: options.cancelText || '取消',
      showCancel: options.showCancel !== false,
      confirmColor: options.confirmColor || '#3b6bff',
      cancelColor: options.cancelColor || '#646a73',
      success: function (res) {
        resolve(!!res.confirm)
      },
      fail: function () {
        resolve(false)
      }
    })
  })
}

/**
 * 提示框（只有一个确定按钮）
 * @param {Object} opts { title, content, confirmText }
 * @returns {Promise<Boolean>} 恒为 true
 */
function alert (opts) {
  const options = Object.assign({}, opts, { showCancel: false, confirmText: (opts && opts.confirmText) || '我知道了' })
  return confirm(options)
}

/**
 * 引导弹窗：用于「功能未上线 / 需开启权限」等说明场景
 * @param {Object} opts { title, content, confirmText }
 */
function guide (opts) {
  return alert({
    title: (opts && opts.title) || '提示',
    content: (opts && opts.content) || '',
    confirmText: (opts && opts.confirmText) || '我知道了'
  })
}

/**
 * 操作菜单
 * @param {Array<String>} itemList
 * @returns {Promise<Number>} 选中下标，取消为 -1
 */
function actionSheet (itemList) {
  return new Promise(function (resolve) {
    wx.showActionSheet({
      itemList: itemList || [],
      success: function (res) {
        resolve(res.tapIndex)
      },
      fail: function () {
        resolve(-1)
      }
    })
  })
}

/**
 * 次数不足 → 广告解锁确认弹窗（系统弹窗兜底方案）
 * 说明：页面若已引入 <ad-unlock-modal> 组件，将优先使用自定义弹窗（见 utils/page.js）
 * @param {Object} opts { title, content, confirmText, cancelText }
 * @returns {Promise<Boolean>} 用户是否选择「看视频领次数」
 */
function adUnlockConfirm (opts) {
  const options = opts || {}
  return confirm({
    title: options.title || '免费次数已用完',
    content: options.content || '',
    confirmText: options.confirmText || '看视频领次数',
    cancelText: options.cancelText || '稍后再说'
  })
}

/**
 * 带倒计时的结果提示（例如「已获得 1 次机会」）
 */
function success (title) {
  toast(title, 'success', 1500)
}

/** 统一错误提示：优先展示后端返回的可读文案 */
function error (err, fallback) {
  const msg = typeof err === 'string' ? err : (err && (err.msg || err.errMsg || err.message)) || fallback || '操作失败，请重试'
  toast(msg)
  util.log('[dialog error]', msg, err)
}

module.exports = {
  toast: toast,
  loading: loading,
  hideLoading: hideLoading,
  resetLoading: resetLoading,
  confirm: confirm,
  alert: alert,
  guide: guide,
  actionSheet: actionSheet,
  adUnlockConfirm: adUnlockConfirm,
  success: success,
  error: error
}

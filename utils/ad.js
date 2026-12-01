/**
 * ============================================================================
 *  广告工具类（激励视频） —— 公共底层
 * ----------------------------------------------------------------------------
 *  统一封装：加载、播放、成功/失败/关闭回调、重试、预加载。
 *  防白嫖原则（前端层）：
 *    只有 onClose 回调中 isEnded === true（完整播放）才 resolve 成功，
 *    中途关闭、加载失败、播放异常一律 resolve 失败，不发放次数。
 *  防白嫖原则（服务端层）：
 *    最终是否发次数由云函数 quota(reward) 二次校验（每日上限 + 最小间隔 + 额外次数上限），
 *    即使前端被篡改也无法无限刷次数。
 *
 *  对外方法：
 *    preload()       预加载（进入工具页时调用，缩短等待）
 *    show()          Promise<{ok, code, msg, mock}> 完整看完才 ok:true
 *    isConfigured()  广告位是否已配置
 * ============================================================================
 */
const config = require('../config.js')
const util = require('./util.js')
const dialog = require('./dialog.js')

const TEXTS = config.ad.texts

/** 广告实例（全局单例，避免重复创建导致多次回调） */
let adInstance = null
/** 等待广告结果的 resolve 队列 */
let pending = []
/** 是否正在播放 */
let showing = false
/** 上次点击时间（防连点） */
let lastClickAt = 0
/** 播放看门狗定时器 */
let watchdog = null

/** 广告功能总开关：流量主还没开通前保持 false，全站按「暂不可用」处理 */
function isEnabled () {
  return !!(config.ad && config.ad.enabled)
}

/** 广告位是否已配置（未配置时走开发期模拟） */
function isConfigured () {
  const id = config.ad.rewardedVideoAdUnitId
  return !!id && String(id).indexOf('adunit-0000') !== 0
}

/** 是否允许模拟广告：仅开发版/体验版 + 开关打开，正式版强制关闭 */
function canMock () {
  if (util.isRelease()) return false
  return !!(config.ad && config.ad.mockInDev)
}

/**
 * 广告现在能不能真的用（决定全站文案：是「看视频领次数」还是「功能准备中」）
 * 正式版要求：总开关打开 + 广告位已配置，二者缺一即视为不可用，
 * 避免给用户一个点了没反应的按钮。
 */
function isUsable () {
  if (!isEnabled()) return false
  if (isConfigured()) return true
  return canMock()
}

/** 清空等待队列 */
function flush (result) {
  const list = pending
  pending = []
  showing = false
  if (watchdog) {
    clearTimeout(watchdog)
    watchdog = null
  }
  list.forEach(function (resolve) {
    try {
      resolve(result)
    } catch (e) {
      util.warn('[ad] resolve 异常', e)
    }
  })
}

/** 创建/获取广告实例 */
function getInstance () {
  if (adInstance) return adInstance
  if (typeof wx.createRewardedVideoAd !== 'function') {
    util.warn('[ad] 当前基础库不支持激励视频广告')
    return null
  }
  adInstance = wx.createRewardedVideoAd({
    adUnitId: config.ad.rewardedVideoAdUnitId,
    multiton: false
  })

  adInstance.onLoad(function () {
    util.log('[ad] 广告加载完成')
  })

  adInstance.onError(function (err) {
    util.warn('[ad] 广告错误', err)
    // 加载/播放出错时，若仍有等待中的请求，则判定为失败
    if (pending.length) {
      flush({ ok: false, code: 'AD_ERROR', msg: TEXTS.failed })
    }
    // 出错后重新预加载，提升下次成功率
    preload()
  })

  adInstance.onClose(function (res) {
    /**
     * 兼容说明：
     * 基础库 2.1.0 之前 onClose 回调无 res 参数，微信官方建议视作「已完整播放」；
     * 2.1.0 及以上必须判断 res.isEnded，中途关闭不发放奖励。
     */
    const ended = res && typeof res.isEnded !== 'undefined' ? res.isEnded === true : true
    util.log('[ad] 广告关闭，是否完整播放：', ended)
    if (ended) {
      flush({ ok: true, code: 'OK', msg: '' })
    } else {
      flush({ ok: false, code: 'NOT_FINISHED', msg: TEXTS.notFinished })
    }
    preload()
  })

  return adInstance
}

/** 预加载 */
function preload () {
  if (!isConfigured()) return Promise.resolve(false)
  const ad = getInstance()
  if (!ad) return Promise.resolve(false)
  return ad
    .load()
    .then(function () {
      return true
    })
    .catch(function (err) {
      util.log('[ad] 预加载失败', err)
      return false
    })
}

/** 模拟广告（开发期，云环境/广告位未就绪时保证闭环可跑通） */
function mockShow () {
  util.warn('[ad] 广告位未配置，使用模拟播放（仅开发版/体验版生效）')
  dialog.toast(TEXTS.notConfigured, 'none', 1500)
  return new Promise(function (resolve) {
    setTimeout(function () {
      resolve({ ok: true, code: 'OK', msg: '', mock: true })
    }, 1500)
  })
}

/**
 * 播放激励视频
 * @returns {Promise<{ok:Boolean, code:String, msg:String, mock:Boolean}>}
 *          ok === true 仅代表「广告已完整播放」，是否真的发放次数由服务端决定
 */
function show () {
  const now = Date.now()
  if (now - lastClickAt < (config.ad.minClickInterval || 1200)) {
    return Promise.resolve({ ok: false, code: 'TOO_FREQUENT', msg: TEXTS.busy })
  }
  lastClickAt = now

  if (showing) {
    return Promise.resolve({ ok: false, code: 'AD_BUSY', msg: TEXTS.busy })
  }

  if (!isConfigured()) {
    if (canMock()) return mockShow()
    return Promise.resolve({
      ok: false,
      code: 'AD_NOT_CONFIGURED',
      msg: '广告位未配置，请在 config.js 中填写 ad.rewardedVideoAdUnitId'
    })
  }

  const ad = getInstance()
  if (!ad) {
    return Promise.resolve({ ok: false, code: 'AD_UNSUPPORTED', msg: '当前微信版本不支持激励视频广告' })
  }

  showing = true

  return new Promise(function (resolve) {
    pending.push(resolve)

    // 看门狗：异常情况下（既不回调 success 也不回调 fail）兜底释放
    watchdog = setTimeout(function () {
      if (pending.length) {
        flush({ ok: false, code: 'AD_TIMEOUT', msg: TEXTS.failed })
      }
    }, 3 * 60 * 1000)

    const play = function () {
      ad.show().catch(function (err) {
        util.log('[ad] show 失败，尝试重新加载', err)
        return ad
          .load()
          .then(function () {
            return ad.show()
          })
          .catch(function (err2) {
            util.warn('[ad] 播放失败', err2)
            flush({ ok: false, code: 'AD_PLAY_FAILED', msg: TEXTS.failed })
          })
      })
    }

    // 先尝试主动 load，确保首次播放成功率（load 失败不影响后续 show 的重试链路）
    ad.load()
      .then(play)
      .catch(function () {
        play()
      })
  })
}

module.exports = {
  preload: preload,
  show: show,
  isEnabled: isEnabled,
  isConfigured: isConfigured,
  isUsable: isUsable,
  canMock: canMock,
  texts: TEXTS
}

/**
 * ============================================================================
 *  次数（用户权益）工具类 —— 公共底层
 * ----------------------------------------------------------------------------
 *  设计原则：轻前端、重云校验。
 *   - 前端只做「展示」与「预判」，所有次数的真实增减都在云函数中完成；
 *   - 前端无法直接写入数据库（集合权限为「仅管理端可读写」）；
 *   - 扣减接口带 requestId 幂等，防止重复点击导致多次扣费。
 *
 *  对外方法：
 *   fetch({force})                  获取次数（带本地缓存）
 *   consume({toolId,requestId})     使用成功后扣减次数
 *   reward()                        广告完整播放后发放奖励次数
 *   getState()                      同步读取缓存快照
 *   markStale()/clearCache()        缓存控制
 *   DEFAULT_STATE                   默认状态（页面 data 初始化用）
 * ============================================================================
 */
const config = require('../config.js')
const cloud = require('./cloud.js')
const util = require('./util.js')

/** 默认状态：页面 data 初始化直接使用，保证首屏不出现 undefined */
const DEFAULT_STATE = {
  free: 0,
  bonus: 0,
  remaining: 0,
  dailyFree: config.quota.dailyFree,
  rewardPerAd: config.quota.rewardPerAd,
  adMaxPerDay: config.quota.adMaxPerDay,
  adCountToday: 0,
  todayUsed: 0,
  dailyMaxUse: config.quota.dailyMaxUse,
  date: util.todayKey(),
  /** 是否已成功从服务端获得过数据 */
  available: false,
  /** 是否处于本地模拟模式（开发版） */
  mock: false,
  /** 是否不限次数（config.quota.enforce = false 时为 true） */
  unlimited: false
}

/**
 * 是否启用次数限制
 * 默认（未配置）视为启用，保证"配置缺失"时不会变成无限免费
 */
function isEnforced () {
  return !(config.quota && config.quota.enforce === false)
}

/** 不限次数时的状态（不发网络请求，展示用） */
function unlimitedState () {
  return Object.assign({}, DEFAULT_STATE, {
    unlimited: true,
    available: true,
    loading: false,
    mock: false
  })
}

let cache = {
  state: null,
  at: 0
}

/** 归一化后端返回结构（前端统一使用驼峰字段） */
function normalize (data) {
  const d = data || {}
  return {
    free: Number(d.free) || 0,
    bonus: Number(d.bonus) || 0,
    remaining: Number(d.remaining) || (Number(d.free) || 0) + (Number(d.bonus) || 0),
    dailyFree: Number(d.dailyFree) || config.quota.dailyFree,
    rewardPerAd: Number(d.rewardPerAd) || config.quota.rewardPerAd,
    adMaxPerDay: Number(d.adMaxPerDay) || config.quota.adMaxPerDay,
    adCountToday: Number(d.adCountToday) || 0,
    todayUsed: Number(d.todayUsed) || 0,
    dailyMaxUse: Number(d.dailyMaxUse) || config.quota.dailyMaxUse,
    date: d.date || util.todayKey(),
    available: true,
    mock: !!d.mock
  }
}

/** 同步读取缓存快照（未请求过则返回默认值） */
function getState () {
  return cache.state ? Object.assign({}, cache.state) : Object.assign({}, DEFAULT_STATE)
}

/** 缓存是否仍然有效 */
function isValid () {
  if (!cache.state) return false
  const dateChanged = cache.state.date !== util.todayKey()
  if (dateChanged) return false
  return Date.now() - cache.at < (config.quota.cacheTtl || 30000)
}

/** 标记缓存过期（下次 fetch 会重新请求） */
function markStale () {
  cache.at = 0
}

/** 清空缓存 */
function clearCache () {
  cache.state = null
  cache.at = 0
}

/** 写入缓存 */
function setCache (state) {
  cache.state = state
  cache.at = Date.now()
  return state
}

/** 是否存在可用次数 */
function hasQuota () {
  const state = getState()
  return state.available && state.remaining > 0
}

/**
 * 获取次数
 * @param {Object} [options] { force: Boolean }
 * @returns {Promise<{ok:Boolean, code:String, msg:String, state:Object, fromCache:Boolean}>}
 */
function fetch (options) {
  const opts = options || {}

  // 不限次数：直接返回本地状态，不调用云函数（省钱也更快）
  if (!isEnforced()) {
    return Promise.resolve({ ok: true, code: 'UNLIMITED', msg: '', state: setCache(unlimitedState()), fromCache: true })
  }

  if (!opts.force && isValid()) {
    return Promise.resolve({
      ok: true,
      code: 'OK',
      msg: '',
      state: getState(),
      fromCache: true
    })
  }

  return cloud
    .callFunction(config.cloud.functions.quota, { action: 'init' })
    .then(function (res) {
      if (!res || !res.success) {
        return {
          ok: false,
          code: (res && res.code) || 'UNKNOWN',
          msg: (res && res.msg) || '次数获取失败',
          state: getState(),
          fromCache: false
        }
      }
      return { ok: true, code: 'OK', msg: '', state: setCache(normalize(res.data)), fromCache: false }
    })
    .catch(function (err) {
      util.warn('[quota] fetch 异常', err)
      return { ok: false, code: 'NETWORK', msg: '网络异常，请稍后重试', state: getState(), fromCache: false }
    })
}

/**
 * 扣减次数（必须在「工具执行成功」之后调用）
 * @param {Object} opts { toolId, requestId, cost }
 */
function consume (opts) {
  const options = opts || {}

  // 不限次数：不扣减、不调用云函数，但保持返回结构一致，调用方无需特判
  if (!isEnforced()) {
    return Promise.resolve({ ok: true, code: 'UNLIMITED', msg: '', state: setCache(unlimitedState()), unlimited: true })
  }

  const payload = {
    action: 'use',
    toolId: options.toolId || 'unknown',
    requestId: options.requestId || util.uuid('use'),
    cost: Math.max(1, Number(options.cost) || 1)
  }
  return cloud.callFunction(config.cloud.functions.quota, payload).then(function (res) {
    if (res && res.success) {
      return { ok: true, code: 'OK', msg: '', state: setCache(normalize(res.data)), duplicated: !!res.data.duplicated }
    }
    // 失败时刷新一次真实状态，避免前端展示与实际不一致
    if (res && (res.code === 'NO_QUOTA' || res.code === 'DAILY_LIMIT')) {
      markStale()
      fetch({ force: true })
    }
    return {
      ok: false,
      code: (res && res.code) || 'UNKNOWN',
      msg: (res && res.msg) || '次数扣减失败',
      state: getState()
    }
  })
}

/**
 * 广告奖励：仅在「激励视频完整播放完成」后调用
 * 服务端会再次校验每日广告次数上限、最小间隔等防刷规则
 */
function reward () {
  // 不限次数时没有"领取"的必要，如实告知而不是假装发奖成功
  if (!isEnforced()) {
    return Promise.resolve({
      ok: false,
      code: 'UNLIMITED',
      msg: '当前不限制使用次数，无需领取',
      state: unlimitedState()
    })
  }

  return cloud.callFunction(config.cloud.functions.quota, { action: 'reward' }).then(function (res) {
    if (res && res.success) {
      return { ok: true, code: 'OK', msg: '', state: setCache(normalize(res.data)) }
    }
    return {
      ok: false,
      code: (res && res.code) || 'UNKNOWN',
      msg: (res && res.msg) || '奖励发放失败，请稍后重试',
      state: getState()
    }
  })
}

/** 仅供开发调试：重置本地模拟数据 */
function resetMock () {
  if (util.isRelease()) return
  try {
    require('./local-mock.js').clear()
  } catch (e) {
    /* 忽略 */
  }
  clearCache()
}

/**
 * 重置「我自己」的次数（仅开发调试用）
 * 免费版只能建 1 个环境，开发时反复测试会把免费次数用光；
 * 云端只在非正式版接受该请求（release 会返回 FORBIDDEN_IN_RELEASE）。
 * @returns {Promise<Object>}
 */
function resetMine () {
  return cloud
    .callFunction(config.cloud.functions.quota, { action: 'resetMine', envVersion: cloud.getEnvVersion() }, { allowMock: true })
    .then(function (res) {
      clearCache()
      return res
    })
}

module.exports = {
  DEFAULT_STATE: DEFAULT_STATE,
  fetch: fetch,
  consume: consume,
  reward: reward,
  getState: getState,
  hasQuota: hasQuota,
  isValid: isValid,
  markStale: markStale,
  clearCache: clearCache,
  normalize: normalize,
  resetMock: resetMock,
  resetMine: resetMine,
  /** 是否启用次数限制（config.quota.enforce === false 时为 false） */
  isEnforced: isEnforced,
  /** 不限次数时对外展示的状态 */
  unlimitedState: unlimitedState
}

/**
 * ============================================================================
 *  本地次数模拟器（仅开发版 / 体验版生效） —— 公共底层
 * ----------------------------------------------------------------------------
 *  作用：在「云环境未配置」或「云函数未部署」时，让完整变现闭环仍可本地跑通，
 *        方便开发调试与 UI 验收。
 *  ⚠️ 安全约束：
 *     1) 只有在 util.isDev() 为 true 时才允许调用；
 *     2) 正式版（release）下 utils/cloud.js 会直接拒绝走此分支；
 *     3) 规则与 cloudfunctions/quota/config.js 保持一致，仅用于开发期模拟。
 * ============================================================================
 */
const config = require('../config.js')
const util = require('./util.js')

const STORAGE_KEY = 'toolkit_mock_quota_v1'
const RULES = config.quota

let warned = false

/** 读取模拟状态 */
function readState () {
  let state = null
  try {
    state = wx.getStorageSync(STORAGE_KEY) || null
  } catch (e) {
    state = null
  }
  if (!state || typeof state !== 'object') {
    state = {
      free: RULES.dailyFree,
      bonus: 0,
      todayUsed: 0,
      adCountToday: 0,
      totalUsed: 0,
      date: util.todayKey(),
      lastAdAt: 0
    }
  }
  // 每日重置（与云端规则一致）
  if (state.date !== util.todayKey()) {
    state = Object.assign({}, state, {
      free: RULES.dailyFree,
      bonus: RULES.bonusExpireDaily === false ? state.bonus : 0,
      todayUsed: 0,
      adCountToday: 0,
      date: util.todayKey()
    })
  }
  return state
}

/** 写入模拟状态 */
function writeState (state) {
  try {
    wx.setStorageSync(STORAGE_KEY, state)
  } catch (e) {
    /* 忽略存储失败 */
  }
  return state
}

/** 生成对外返回结构（与云函数完全一致） */
function payload (state, extra) {
  return Object.assign(
    {
      free: state.free,
      bonus: state.bonus,
      remaining: state.free + state.bonus,
      dailyFree: RULES.dailyFree,
      rewardPerAd: RULES.rewardPerAd,
      adMaxPerDay: RULES.adMaxPerDay,
      adCountToday: state.adCountToday,
      todayUsed: state.todayUsed,
      dailyMaxUse: RULES.dailyMaxUse,
      date: state.date,
      mock: true
    },
    extra || {}
  )
}

function ok (state, extra) {
  return { success: true, code: 'OK', msg: 'ok(mock)', data: payload(state, extra) }
}

function fail (code, msg, state) {
  return { success: false, code: code, msg: msg, data: state ? payload(state) : {} }
}

/**
 * 处理动作（与云函数 action 一一对应）
 * @param {Object} event { action, toolId, cost, requestId }
 */
function call (event) {
  const e = event || {}
  const action = e.action || 'init'

  if (!warned) {
    warned = true
    console.warn(
      '[toolkit] ⚠️ 正在使用【本地模拟次数】。该能力仅在开发版/体验版生效，' +
        '上线前请在 config.js 配置 cloud.envId 并部署 cloudfunctions/quota 云函数。'
    )
  }

  let state = readState()

  switch (action) {
    case 'init': {
      writeState(state)
      return ok(state)
    }

    case 'use': {
      const cost = Math.max(1, Number(e.cost) || 1)
      const total = state.free + state.bonus
      if (total < cost) {
        return fail('NO_QUOTA', '今日使用次数已用完', state)
      }
      if (RULES.dailyMaxUse > 0 && state.todayUsed + cost > RULES.dailyMaxUse) {
        return fail('DAILY_LIMIT', '今日使用次数已达上限', state)
      }
      const useFree = Math.min(state.free, cost)
      state = writeState(
        Object.assign({}, state, {
          free: state.free - useFree,
          bonus: state.bonus - (cost - useFree),
          todayUsed: state.todayUsed + cost,
          totalUsed: (state.totalUsed || 0) + cost
        })
      )
      return ok(state, { cost: cost })
    }

    case 'reward': {
      const now = Date.now()
      if (RULES.adMaxPerDay > 0 && state.adCountToday >= RULES.adMaxPerDay) {
        return fail('AD_LIMIT', '今日广告奖励次数已达上限', state)
      }
      if (state.lastAdAt && now - state.lastAdAt < RULES.minAdIntervalSec * 1000) {
        return fail('AD_TOO_FREQUENT', '操作过于频繁，请稍后再试', state)
      }
      if (RULES.maxBonus > 0 && state.bonus + RULES.rewardPerAd > RULES.maxBonus) {
        return fail('BONUS_LIMIT', '额外次数已达上限', state)
      }
      state = writeState(
        Object.assign({}, state, {
          bonus: state.bonus + RULES.rewardPerAd,
          adCountToday: state.adCountToday + 1,
          lastAdAt: now
        })
      )
      return ok(state, { reward: RULES.rewardPerAd })
    }

    case 'reset': {
      state = writeState(
        Object.assign({}, state, {
          free: RULES.dailyFree,
          bonus: RULES.bonusExpireDaily === false ? state.bonus : 0,
          todayUsed: 0,
          adCountToday: 0,
          date: util.todayKey()
        })
      )
      return ok(state)
    }

    default:
      return fail('UNKNOWN_ACTION', '未知操作：' + action, state)
  }
}

/** 清空模拟数据（开发者工具控制台可调用 require('./utils/local-mock.js').clear()） */
function clear () {
  try {
    wx.removeStorageSync(STORAGE_KEY)
  } catch (e) {
    /* 忽略 */
  }
}

module.exports = {
  call: call,
  clear: clear,
  STORAGE_KEY: STORAGE_KEY
}

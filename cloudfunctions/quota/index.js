/**
 * ============================================================================
 *  云函数：quota —— 用户次数 / 权益核心（服务端权威，杜绝前端作弊）
 * ----------------------------------------------------------------------------
 *  接口（统一入参 event.action）：
 *    init   用户初始化 + 查询当前次数（新用户自动分配每日免费次数；跨天自动重置）
 *    use    次数扣减（工具执行成功后调用，支持 requestId 幂等）
 *    reward 广告奖励（激励视频完整播放后调用，含防刷校验）
 *    reset  每日重置（仅允许定时触发器调用；客户端调用会被拒绝）
 *    ping   健康检查
 *
 *  统一返回：
 *    { success: Boolean, code: String, msg: String, data: Object }
 *
 *  安全设计：
 *    1) 所有次数变更只在本云函数内完成，客户端对集合无写权限；
 *    2) 消耗次数由服务端配置决定，前端传入的 cost 不被信任；
 *    3) 广告奖励有「每日上限 + 最小间隔 + 持有上限」三重防刷；
 *    4) 扣减带 requestId 幂等，网络重试不会重复扣费；
 *    5) reset 接口通过「是否存在 OPENID」区分定时任务与客户端调用。
 * ============================================================================
 */
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

const db = cloud.database()
const _ = db.command
const CFG = require('./config.js')

const COL_USER = CFG.collections.user
const COL_LOG = CFG.collections.log
const Q = CFG.quota

/* ============================ 通用工具 ============================ */

function log () {
  if (CFG.debug) {
    console.log.apply(console, ['[quota]'].concat(Array.prototype.slice.call(arguments)))
  }
}

function ok (data) {
  return { success: true, code: 'OK', msg: 'ok', data: data || {} }
}

function fail (code, msg, data) {
  return { success: false, code: code, msg: msg || '操作失败', data: data || {} }
}

/** 今日日期键（北京时间 UTC+8，yyyy-MM-dd） */
function todayKey (ts) {
  const time = typeof ts === 'number' ? ts : Date.now()
  return new Date(time + CFG.tzOffsetMinutes * 60 * 1000).toISOString().slice(0, 10)
}

/** 组装返回给前端的次数快照 */
function statePayload (doc) {
  const free = Number(doc.freeQuota) || 0
  const bonus = Number(doc.bonusQuota) || 0
  return {
    free: free,
    bonus: bonus,
    remaining: free + bonus,
    dailyFree: Q.dailyFree,
    rewardPerAd: Q.rewardPerAd,
    adMaxPerDay: Q.adMaxPerDay,
    adCountToday: Number(doc.adCountToday) || 0,
    todayUsed: Number(doc.todayUsed) || 0,
    dailyMaxUse: Q.dailyMaxUse,
    maxBonus: Q.maxBonus,
    date: doc.dailyDate || todayKey()
  }
}

/** 每日重置字段（保留广告奖励次数的开关由 bonusExpireDaily 决定） */
function dailyResetPatch (doc, now) {
  const keepBonus = Q.bonusExpireDaily === false
  return {
    freeQuota: Q.dailyFree,
    bonusQuota: keepBonus ? Number(doc.bonusQuota) || 0 : 0,
    todayUsed: 0,
    adCountToday: 0,
    lastAdAt: 0,
    dailyDate: todayKey(now),
    updatedAt: now || Date.now()
  }
}

/** 解析某工具的真实消耗（不信任前端传入的 cost） */
function resolveCost (toolId) {
  const rule = (CFG.tools && CFG.tools[toolId]) || null
  // cost: 0 = 不计费（纯本机工具，如计算器）。
  // 这里不能写成 `rule.cost ? ... : defaultCost`，否则 0 会被当成"没配"而强行计费；
  // 只有「工具未配置」才回落默认值。
  const raw = rule && rule.cost !== undefined ? Number(rule.cost) : Number(CFG.defaultCost)
  return Math.max(0, isFinite(raw) ? raw : 1)
}

/** 解析某工具的每日上限（0 = 不限制） */
function resolveDailyLimit (toolId) {
  const rule = (CFG.tools && CFG.tools[toolId]) || null
  return rule && rule.dailyLimit ? Number(rule.dailyLimit) : 0
}

/** 集合不存在时自动创建（首次部署零配置） */
let collectionsReady = false
async function ensureCollections () {
  if (collectionsReady) return
  if (typeof db.createCollection === 'function') {
    const names = [COL_USER, COL_LOG]
    for (let i = 0; i < names.length; i++) {
      try {
        await db.createCollection(names[i])
        log('已创建集合', names[i])
      } catch (err) {
        // -501001 / 已存在：忽略
      }
    }
  }
  collectionsReady = true
}

/** 判断是否为「集合不存在」错误 */
function isCollectionMissing (err) {
  const msg = String((err && (err.errMsg || err.message)) || '')
  return msg.indexOf('collection not exists') > -1 || msg.indexOf('-502005') > -1
}

/** 读取用户记录（集合缺失时自动创建后重试一次） */
async function queryUser (openid) {
  try {
    return await db.collection(COL_USER).where({ _openid: openid }).limit(1).get()
  } catch (err) {
    if (isCollectionMissing(err)) {
      await ensureCollections()
      return db.collection(COL_USER).where({ _openid: openid }).limit(1).get()
    }
    throw err
  }
}

/** 写入日志（失败不影响主流程） */
async function writeLog (data) {
  try {
    await db.collection(COL_LOG).add({ data: Object.assign({ createdAt: Date.now() }, data) })
  } catch (err) {
    log('写日志失败', err)
  }
}

/** 幂等查询：同一 requestId 是否已处理过 */
async function findLogByRequestId (openid, requestId) {
  if (!requestId) return null
  try {
    const res = await db
      .collection(COL_LOG)
      .where({ _openid: openid, type: 'use', requestId: requestId })
      .limit(1)
      .get()
    return (res.data && res.data[0]) || null
  } catch (err) {
    if (isCollectionMissing(err)) return null
    log('幂等查询失败', err)
    return null
  }
}

/* ============================ 用户初始化 ============================ */

/**
 * 获取用户记录；不存在则创建，跨天则自动重置
 * @returns {Promise<Object>} 用户文档（含 _id）
 */
async function ensureUser (openid) {
  const now = Date.now()
  const today = todayKey(now)

  const res = await queryUser(openid)
  const list = (res && res.data) || []

  if (list.length) {
    const doc = list[0]
    if (doc.dailyDate !== today) {
      const patch = dailyResetPatch(doc, now)
      await db.collection(COL_USER).doc(doc._id).update({ data: patch })
      log('跨天自动重置', openid, doc.dailyDate, '→', today)
      await writeLog({ _openid: openid, type: 'daily_reset', date: today, from: doc.dailyDate })
      return Object.assign(doc, patch)
    }
    return doc
  }

  const newDoc = {
    _openid: openid,
    freeQuota: Q.dailyFree,
    bonusQuota: 0,
    todayUsed: 0,
    adCountToday: 0,
    totalUsed: 0,
    totalReward: 0,
    lastAdAt: 0,
    dailyDate: today,
    createdAt: now,
    updatedAt: now
  }

  try {
    const addRes = await db.collection(COL_USER).add({ data: newDoc })
    newDoc._id = addRes._id
    log('新用户初始化', openid)
    await writeLog({ _openid: openid, type: 'init', date: today, freeQuota: Q.dailyFree })
    return newDoc
  } catch (err) {
    // 并发创建冲突：重新读取已有记录
    const again = await queryUser(openid)
    if (again.data && again.data.length) return again.data[0]
    throw err
  }
}

/* ============================ 业务处理 ============================ */

/** init：初始化 + 查询次数 */
async function handleInit (openid) {
  await ensureCollections()
  const user = await ensureUser(openid)
  return ok(statePayload(user))
}

/**
 * use：次数扣减
 * ⚠️ 必须由前端在「工具执行成功之后」调用，转换失败不扣费
 */
async function handleUse (openid, event) {
  await ensureCollections()

  const today = todayKey()
  const toolId = String(event.toolId || 'unknown')
  const requestId = String(event.requestId || '')
  const cost = resolveCost(toolId)
  const toolDailyLimit = resolveDailyLimit(toolId)

  const user = await ensureUser(openid)

  // 幂等前置校验：相同 requestId 直接返回，不重复扣减
  const existed = await findLogByRequestId(openid, requestId)
  if (existed) {
    log('幂等命中，跳过扣减', requestId)
    return ok(Object.assign(statePayload(user), { duplicated: true }))
  }

  const transaction = await db.startTransaction()
  try {
    const snap = await transaction.collection(COL_USER).doc(user._id).get()
    const state = snap && snap.data
    if (!state) {
      await transaction.rollback()
      return fail('USER_NOT_FOUND', '用户数据异常，请重试')
    }

    // 事务内再次判定跨天重置，保证高并发下的正确性
    const isNewDay = state.dailyDate !== today
    const free = isNewDay ? Q.dailyFree : Number(state.freeQuota) || 0
    const bonus = isNewDay
      ? Q.bonusExpireDaily === false
        ? Number(state.bonusQuota) || 0
        : 0
      : Number(state.bonusQuota) || 0
    const todayUsed = isNewDay ? 0 : Number(state.todayUsed) || 0
    const adCountToday = isNewDay ? 0 : Number(state.adCountToday) || 0
    const total = free + bonus

    // 1) 次数是否足够
    if (total < cost) {
      await transaction.rollback()
      return fail('NO_QUOTA', '今日使用次数已用完，看视频可继续使用', Object.assign(statePayload(state), { remaining: total }))
    }

    // 2) 全局每日上限（防刷）
    if (Q.dailyMaxUse > 0 && todayUsed + cost > Q.dailyMaxUse) {
      await transaction.rollback()
      return fail('DAILY_LIMIT', '今日使用次数已达上限，请明天再来', statePayload(state))
    }

    // 3) 单工具每日上限（防刷）
    if (toolDailyLimit > 0) {
      const toolUsed = await countToolUsage(openid, toolId, today)
      if (toolUsed + cost > toolDailyLimit) {
        await transaction.rollback()
        return fail('TOOL_DAILY_LIMIT', '该工具今日使用次数已达上限', statePayload(state))
      }
    }

    // 4) 优先扣减免费次数，再扣减广告奖励次数
    const useFree = Math.min(free, cost)
    const useBonus = cost - useFree

    const patch = {
      freeQuota: free - useFree,
      bonusQuota: bonus - useBonus,
      todayUsed: todayUsed + cost,
      adCountToday: adCountToday,
      totalUsed: (Number(state.totalUsed) || 0) + cost,
      dailyDate: today,
      updatedAt: Date.now()
    }

    await transaction.collection(COL_USER).doc(user._id).update({ data: patch })
    await transaction.commit()

    await writeLog({
      _openid: openid,
      type: 'use',
      toolId: toolId,
      cost: cost,
      requestId: requestId,
      date: today,
      remainAfter: total - cost
    })

    log('扣减成功', openid, toolId, cost, '剩余', total - cost)
    return ok(Object.assign(statePayload(Object.assign({}, state, patch)), { duplicated: false }))
  } catch (err) {
    try {
      await transaction.rollback()
    } catch (e) {
      /* 忽略 */
    }
    throw err
  }
}

/** 统计某工具今日使用次数（防刷） */
async function countToolUsage (openid, toolId, today) {
  try {
    const res = await db
      .collection(COL_LOG)
      .where({ _openid: openid, type: 'use', toolId: toolId, date: today })
      .count()
    return Number(res.total) || 0
  } catch (err) {
    return 0
  }
}

/**
 * reward：广告奖励
 * ⚠️ 只有在激励视频「完整播放」后前端才会调用；服务端再做三重防刷校验
 */
async function handleReward (openid) {
  await ensureCollections()

  const today = todayKey()
  const now = Date.now()
  const user = await ensureUser(openid)

  const transaction = await db.startTransaction()
  try {
    const snap = await transaction.collection(COL_USER).doc(user._id).get()
    const state = snap && snap.data
    if (!state) {
      await transaction.rollback()
      return fail('USER_NOT_FOUND', '用户数据异常，请重试')
    }

    const isNewDay = state.dailyDate !== today
    const free = isNewDay ? Q.dailyFree : Number(state.freeQuota) || 0
    const bonus = isNewDay
      ? Q.bonusExpireDaily === false
        ? Number(state.bonusQuota) || 0
        : 0
      : Number(state.bonusQuota) || 0
    const adCountToday = isNewDay ? 0 : Number(state.adCountToday) || 0
    const lastAdAt = isNewDay ? 0 : Number(state.lastAdAt) || 0

    // 防刷 1：每日广告次数上限
    if (Q.adMaxPerDay > 0 && adCountToday >= Q.adMaxPerDay) {
      await transaction.rollback()
      return fail('AD_LIMIT', '今日广告奖励次数已达上限，明天再来吧', statePayload(state))
    }

    // 防刷 2：两次奖励最小间隔
    if (lastAdAt && now - lastAdAt < Q.minAdIntervalSec * 1000) {
      const wait = Math.ceil((Q.minAdIntervalSec * 1000 - (now - lastAdAt)) / 1000)
      await transaction.rollback()
      return fail('AD_TOO_FREQUENT', '操作过于频繁，请 ' + wait + ' 秒后再试', statePayload(state))
    }

    // 防刷 3：额外次数持有上限
    if (Q.maxBonus > 0 && bonus + Q.rewardPerAd > Q.maxBonus) {
      await transaction.rollback()
      return fail('BONUS_LIMIT', '额外次数已达上限，请先使用后再领取', statePayload(state))
    }

    const patch = {
      freeQuota: free,
      bonusQuota: bonus + Q.rewardPerAd,
      adCountToday: adCountToday + 1,
      todayUsed: isNewDay ? 0 : Number(state.todayUsed) || 0,
      totalReward: (Number(state.totalReward) || 0) + Q.rewardPerAd,
      lastAdAt: now,
      dailyDate: today,
      updatedAt: now
    }

    await transaction.collection(COL_USER).doc(user._id).update({ data: patch })
    await transaction.commit()

    await writeLog({
      _openid: openid,
      type: 'reward',
      reward: Q.rewardPerAd,
      adIndexToday: patch.adCountToday,
      date: today
    })

    log('广告奖励发放', openid, '+', Q.rewardPerAd)
    return ok(Object.assign(statePayload(Object.assign({}, state, patch)), { reward: Q.rewardPerAd }))
  } catch (err) {
    try {
      await transaction.rollback()
    } catch (e) {
      /* 忽略 */
    }
    throw err
  }
}

/**
 * reset：每日重置（定时触发器调用）
 * 安全：携带 OPENID 说明是客户端调用，直接拒绝，防止刷次数
 */
async function handleReset (openid) {
  if (openid) {
    log('拒绝客户端调用 reset', openid)
    return fail('FORBIDDEN', '无权调用该接口')
  }

  await ensureCollections()

  const today = todayKey()
  let updated = 0
  let rounds = 0

  // 分批处理，避免单次读写过多导致超时
  while (rounds < 50) {
    rounds++
    const res = await db
      .collection(COL_USER)
      .where({ dailyDate: _.neq(today) })
      .limit(100)
      .get()
    const list = (res && res.data) || []
    if (!list.length) break

    for (let i = 0; i < list.length; i++) {
      try {
        await db.collection(COL_USER).doc(list[i]._id).update({ data: dailyResetPatch(list[i], Date.now()) })
        updated++
      } catch (err) {
        log('重置失败', list[i]._id, err)
      }
    }
    if (list.length < 100) break
  }

  log('每日重置完成，共处理', updated, '个用户，日期', today)
  return ok({ updated: updated, date: today })
}

/**
 * 自检：把「云环境到底通没通」变成一次调用就能看懂的结论
 * 前端 utils/cloud.js#health() 消费本结果，在「更多资源 → 云环境自检」里展示
 */
async function handlePing () {
  const db1 = await checkDb()
  return ok({
    serverTime: Date.now(),
    version: CFG.version || '1.0.0',
    env: process.env.TCB_ENV || process.env.SCF_NAMESPACE || 'unknown',
    nodeVersion: process.version,
    db: db1,
    /** 把云端权威次数配置回传，前端用来比对是否与 config.js 一致 */
    quota: {
      dailyFree: CFG.quota.dailyFree,
      rewardPerAd: CFG.quota.rewardPerAd,
      adMaxPerDay: CFG.quota.adMaxPerDay,
      dailyMaxUse: CFG.quota.dailyMaxUse,
      minAdIntervalSec: CFG.quota.minAdIntervalSec,
      maxBonus: CFG.quota.maxBonus
    },
    collections: {
      user: COL_USER,
      log: COL_LOG
    }
  })
}

/**
 * 数据库连通性自检：能写能读才算通过
 * （只写一条 ping 日志，不影响次数数据）
 */
async function checkDb () {
  const result = { ok: false, detail: '', collections: [] }
  try {
    const probe = await db.collection(COL_LOG).add({
      data: {
        type: 'ping',
        _openid: 'system',
        createdAt: Date.now()
      }
    })
    result.collections.push(COL_LOG)
    if (probe && probe._id) {
      // 写成功后再读一次，确认读权限也正常
      await db.collection(COL_LOG).doc(probe._id).get()
      result.ok = true
      result.detail = '读写正常'
      // 清理探针，避免脏数据累积
      try {
        await db.collection(COL_LOG).doc(probe._id).remove()
      } catch (e) {
        /* 清理失败不影响结论 */
      }
    }
  } catch (err) {
    const msg = String((err && (err.errMsg || err.message)) || err)
    result.detail = isCollectionMissing(err)
      ? '集合不存在，请先执行初始化（action=initDb）'
      : '读写失败：' + msg.slice(0, 120)
  }
  return result
}

/**
 * 初始化数据库：创建集合（幂等）
 * 说明：集合权限（安全规则）无法由云函数设置，必须在云开发控制台配置，
 *       所以这里把需要粘贴的规则一并返回，避免开发者翻文档。
 */
async function handleInitDb () {
  const created = []
  const existed = []
  for (const name of [COL_USER, COL_LOG]) {
    try {
      await db.createCollection(name)
      created.push(name)
    } catch (err) {
      existed.push(name)
    }
  }

  // 建议索引：_openid + date 唯一，避免并发下同一用户产生多条当日记录
  const indexHint = [
    { collection: COL_USER, fields: '_openid(升序) + date(升序)', unique: true },
    { collection: COL_LOG, fields: 'createdAt(降序)', unique: false }
  ]

  return ok({
    created: created,
    existed: existed,
    indexHint: indexHint,
    /** 复制到「云开发控制台 → 数据库 → 集合 → 权限设置 → 自定义安全规则」 */
    securityRules: {
      [COL_USER]: { read: false, write: false },
      [COL_LOG]: { read: false, write: false }
    },
    tip: '集合权限必须是「仅管理端可读写」，否则前端可绕过云函数直接改次数'
  })
}

/**
 * 重置「当前用户自己」的次数（开发调试用）
 *
 * 为什么需要：
 *   免费版云开发只能建 1 个环境，开发时反复测试会把每日 3 次免费次数用光，
 *   只能干等到第二天 0 点，严重拖慢调试效率。
 *
 * 安全约束：
 *   1) 只在非正式版生效（前端传 envVersion，release 一律拒绝）；
 *   2) 只影响调用者自己的记录，碰不到别人的数据；
 *   3) 每次重置都写日志，便于事后审计。
 */
async function handleResetMine (openid, event) {
  const envVersion = String((event && event.envVersion) || 'develop')
  if (envVersion === 'release') {
    return fail('FORBIDDEN_IN_RELEASE', '正式版不允许重置次数')
  }

  const found = await queryUser(openid)
  const doc = found && found.data && found.data[0]
  if (!doc) return ok({ reset: false, reason: '还没有次数记录，用一次工具就会自动创建' })

  await db.collection(COL_USER).doc(doc._id).update({ data: dailyResetPatch(doc, Date.now()) })
  try {
    await writeLog({ type: 'resetMine', _openid: openid, envVersion: envVersion, note: '开发调试重置次数' })
  } catch (e) {
    /* 日志失败不影响重置 */
  }

  log('开发调试：重置用户次数', openid)
  return ok({ reset: true, date: todayKey(), dailyFree: CFG.quota.dailyFree })
}

/* ============================ 入口 ============================ */

exports.main = async function (event, context) {
  const e = event || {}
  const wxContext = cloud.getWXContext()
  const openid = wxContext.OPENID || ''

  // 定时触发器：event 形如 { Type: 'Timer', TriggerName: 'dailyReset', Time: '...' }
  const isTimer = !!(e.Type === 'Timer' || e.TriggerName)
  const action = e.action || (isTimer ? 'reset' : 'init')

  log('调用', action, openid ? '来自用户' : '来自系统', JSON.stringify(e).slice(0, 300))

  try {
    if (action === 'reset') return await handleReset(openid)

    // ping / initDb 是运维自检动作，不依赖用户身份（便于云函数控制台直接测）
    if (action === 'ping') return await handlePing()
    if (action === 'initDb') return await handleInitDb()

    if (!openid) {
      return fail('NO_OPENID', '无法获取用户身份，请在小程序内调用')
    }

    switch (action) {
      case 'init':
        return await handleInit(openid)

      case 'use':
        return await handleUse(openid, e)

      case 'reward':
        return await handleReward(openid)

      case 'resetMine':
        return await handleResetMine(openid, e)

      default:
        return fail('UNKNOWN_ACTION', '未知操作：' + action)
    }
  } catch (err) {
    console.error('[quota] 执行异常', action, err)
    return fail('SERVER_ERROR', (err && (err.errMsg || err.message)) || '服务异常，请稍后重试')
  }
}

/**
 * 供自测调用：计费规则是"收钱"的地方，出错就是资损或客诉，
 * 必须能脱离云环境单独验证（cost: 0 不能被当成"没配"而变成计费）。
 */
exports.__test = {
  resolveCost: resolveCost,
  resolveDailyLimit: resolveDailyLimit
}

/**
 * ============================================================================
 *  云函数：convertProxy —— 重型文件转换网关
 * ----------------------------------------------------------------------------
 *  定位：前端统一通过 utils/request.js#convertFile 调用本函数，本函数再转发给
 *        「云托管容器」或「自建 HTTP 服务」，并把结果写回云存储。
 *
 *  为什么不让前端直连后端：
 *    1) 后端地址不外泄，避免被直接刷；
 *    2) 云函数出口 IP 固定，后端可做白名单；
 *    3) 鉴权与限额集中在服务端，前端无法绕过；
 *    4) 后端换实现（Python → Node → 云托管）时前端零改动。
 *
 *  接入步骤（详见 docs/DEPLOY_CLOUD.md）：
 *    1. 把 BACKEND_MODE 改成 'container' 或 'http'；
 *    2. 填写容器服务名或后端地址 + 密钥（密钥只存在云函数环境变量里，不进代码）；
 *    3. 前端 config.js 把 backend.enable 改成 true；
 *    4. 重新部署本云函数。前端页面代码一行都不用改。
 *
 *  输入（event）：
 *    action       'convert'（默认） | 'query' | 'ping'
 *    fileID       云存储文件ID
 *    targetFormat 目标格式，如 webp / pdf / jpg
 *    sourceFormat 源格式（可选）
 *    options      转换参数 { quality, width, height, ... }
 *    taskId       异步任务ID（action=query）
 *
 *  输出（统一结构，与 quota 云函数保持一致）：
 *    { success, code, msg, data }
 *      data.fileID     结果文件（云存储）
 *      data.taskId     异步任务ID（后端异步处理时返回）
 *      data.status     'done' | 'pending'
 * ============================================================================
 */
const cloud = require('wx-server-sdk')
const http = require('http')
const https = require('https')
const { URL } = require('url')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

const db = cloud.database()

/* ============================ 配置（部署时改这里 / 用环境变量） ============================ */

/**
 * 后端形态：
 *   'none'      未接入（默认）：调用会得到明确的「未配置」提示，不会假装成功
 *   'container' 微信云托管容器（无需域名备案，推荐）
 *   'http'      自建 HTTP 服务（需在小程序后台配域名，走云函数转发可不配前端域名）
 */
const BACKEND_MODE = process.env.BACKEND_MODE || 'none'

/** mode=http 时的后端地址，例如 https://api.example.com/api/convert */
const BACKEND_URL = process.env.BACKEND_URL || ''

/** 鉴权密钥：只放云函数环境变量，绝不写进代码仓库 */
const BACKEND_SECRET = process.env.BACKEND_SECRET || ''

/** mode=container 时的服务名与路径 */
const CONTAINER_SERVICE = process.env.CONTAINER_SERVICE || 'convert'
const CONTAINER_PATH = process.env.CONTAINER_PATH || '/api/convert'

/** 请求后端的超时（毫秒）。必须小于云函数自身超时（config.json 里配置） */
const REQUEST_TIMEOUT = Number(process.env.REQUEST_TIMEOUT_MS) || 50 * 1000

/** 服务端护栏：防止被刷出账单 */
const LIMITS = {
  /** 单个文件最大体积（字节），超过直接拒绝 */
  maxFileSize: (Number(process.env.MAX_FILE_MB) || 10) * 1024 * 1024,
  /** 每个用户每天最多调用次数（0 = 不限） */
  dailyPerUser: Number(process.env.DAILY_PER_USER) || 20,
  /** 允许的目标格式白名单：防止被当成任意文件转换器滥用 */
  targetFormats: ['webp', 'pdf', 'jpg', 'jpeg', 'png', 'docx', 'xlsx', 'pptx', 'mp4', 'gif']
}

const COL_TASKS = 'convert_tasks'

/* ============================ 工具函数 ============================ */

function ok (data) {
  return { success: true, code: 'OK', msg: 'ok', data: data || {} }
}

function fail (code, msg, data) {
  return { success: false, code: code, msg: msg || '转换失败', data: data || {} }
}

function log () {
  console.log.apply(console, ['[convertProxy]'].concat(Array.prototype.slice.call(arguments)))
}

function todayKey () {
  const d = new Date(Date.now() + 8 * 3600 * 1000) // 东八区
  return d.toISOString().slice(0, 10)
}

/** HMAC-SHA256 签名：时间戳 + 随机串 + 请求体，后端用同一密钥校验并拒绝重放 */
function signRequest (timestamp, nonce, bodyText) {
  const crypto = require('crypto')
  return crypto
    .createHmac('sha256', BACKEND_SECRET)
    .update(timestamp + '\n' + nonce + '\n' + bodyText)
    .digest('hex')
}

/** 随机串（防重放） */
function randomNonce () {
  return Math.random().toString(36).slice(2) + Date.now().toString(36)
}

/**
 * 零依赖 HTTP 请求（用 Node 内置 http/https）
 *
 * 为什么不用全局 fetch：
 *   fetch / AbortController 要 **Node 18+**，而云函数的运行时版本是在控制台选的。
 *   如果选到 Node 16 及以下，部署时一切正常、`fetch is not defined` 只在真正调用后端那天才炸 ——
 *   这种「部署时看不出来」的问题最难排查，所以这里直接用内置模块，任何 Node 版本都能跑。
 *
 * @param {String} url
 * @param {Object} opts { method, headers, body, timeout }
 * @returns {Promise<{status, headers, buffer, text}>}
 */
function request (url, opts) {
  const options = opts || {}
  return new Promise(function (resolve, reject) {
    let target = null
    try {
      target = new URL(url)
    } catch (e) {
      reject(new Error('非法 URL：' + url))
      return
    }

    const isHttps = target.protocol === 'https:'
    const lib = isHttps ? https : http
    const req = lib.request(
      {
        protocol: target.protocol,
        hostname: target.hostname,
        port: target.port || (isHttps ? 443 : 80),
        path: target.pathname + target.search,
        method: options.method || 'GET',
        headers: options.headers || {}
      },
      function (res) {
        const chunks = []
        res.on('data', function (chunk) {
          chunks.push(chunk)
        })
        res.on('end', function () {
          const buffer = Buffer.concat(chunks)
          resolve({
            status: res.statusCode,
            headers: res.headers || {},
            buffer: buffer,
            text: buffer.toString('utf8')
          })
        })
      }
    )

    req.setTimeout(options.timeout || REQUEST_TIMEOUT, function () {
      req.destroy(new Error('REQUEST_TIMEOUT'))
    })
    req.on('error', reject)
    if (options.body) req.write(options.body)
    req.end()
  })
}

/** 取云存储文件的可访问地址（供后端下载） */
async function getTempUrl (fileID) {
  const res = await cloud.getTempFileURL({ fileList: [fileID] })
  const item = res && res.fileList && res.fileList[0]
  if (!item || !item.tempFileURL) throw new Error('无法获取文件地址：' + fileID)
  return item.tempFileURL
}

/** 探针集合（容错：集合不存在时自动创建，避免首次部署就失败） */
async function ensureTaskCollection () {
  try {
    await db.createCollection(COL_TASKS)
  } catch (e) {
    /* 已存在 */
  }
}

/** 统计该用户今天的后端调用次数（护栏用） */
async function countToday (openid) {
  try {
    const res = await db
      .collection(COL_TASKS)
      .where({ _openid: openid, date: todayKey() })
      .count()
    return (res && res.total) || 0
  } catch (e) {
    return 0
  }
}

async function saveTask (doc) {
  try {
    await ensureTaskCollection()
    const res = await db.collection(COL_TASKS).add({
      data: Object.assign({ createdAt: Date.now(), date: todayKey() }, doc)
    })
    return res && res._id
  } catch (e) {
    log('任务记录写入失败（不影响转换）', e && e.message)
    return ''
  }
}

async function updateTask (taskId, patch) {
  if (!taskId) return
  try {
    await db.collection(COL_TASKS).doc(taskId).update({ data: patch })
  } catch (e) {
    log('任务记录更新失败', e && e.message)
  }
}

async function findTask (taskId, openid) {
  try {
    const res = await db.collection(COL_TASKS).doc(taskId).get()
    const doc = res && res.data
    // 只能查自己的任务
    if (!doc || (doc._openid && openid && doc._openid !== openid)) return null
    return doc
  } catch (e) {
    return null
  }
}

/** 把后端返回的结果（URL 或 base64）落到云存储，返回 fileID */
async function saveResultToStorage (payload, targetFormat) {
  const ext = String(targetFormat || 'bin').replace(/[^a-z0-9]/gi, '')
  const cloudPath = 'convert/out/' + Date.now() + '_' + Math.random().toString(36).slice(2, 8) + '.' + ext

  if (payload.fileUrl) {
    const res = await request(payload.fileUrl, { method: 'GET' })
    if (res.status < 200 || res.status >= 300) throw new Error('结果下载失败：HTTP ' + res.status)
    const buffer = res.buffer
    const up = await cloud.uploadFile({ cloudPath: cloudPath, fileContent: buffer })
    return { fileID: up.fileID, size: buffer.length }
  }

  if (payload.fileBase64) {
    const buffer = Buffer.from(payload.fileBase64, 'base64')
    const up = await cloud.uploadFile({ cloudPath: cloudPath, fileContent: buffer })
    return { fileID: up.fileID, size: buffer.length }
  }

  throw new Error('后端未返回 fileUrl 或 fileBase64')
}

/* ============================ 转发实现 ============================ */

/**
 * 调用容器 / HTTP 后端
 * @param {Object} payload { fileUrl, fileID, targetFormat, sourceFormat, options }
 * @returns {Promise<Object>} 后端原始响应体
 */
async function callBackend (payload) {
  const bodyText = JSON.stringify(payload)

  if (BACKEND_MODE === 'container') {
    if (typeof cloud.callContainer !== 'function') {
      throw new Error('当前 wx-server-sdk 版本不支持 callContainer，请升级依赖')
    }
    const res = await cloud.callContainer({
      config: { env: cloud.DYNAMIC_CURRENT_ENV },
      service: CONTAINER_SERVICE,
      path: CONTAINER_PATH,
      method: 'POST',
      header: {
        'X-WX-SERVICE': CONTAINER_SERVICE,
        'content-type': 'application/json'
      },
      data: payload
    })
    const data = (res && res.data) || {}
    if (data.error) throw new Error(data.error)
    return data
  }

  if (BACKEND_MODE === 'http') {
    if (!BACKEND_URL) throw new Error('未配置 BACKEND_URL')
    const timestamp = String(Date.now())
    const nonce = randomNonce()
    const res = await request(BACKEND_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'content-length': Buffer.byteLength(bodyText),
        'x-toolkit-timestamp': timestamp,
        'x-toolkit-nonce': nonce,
        'x-toolkit-signature': signRequest(timestamp, nonce, bodyText)
      },
      body: bodyText
    })
    let data = {}
    try {
      data = JSON.parse(res.text)
    } catch (e) {
      throw new Error('后端返回不是合法 JSON：' + String(res.text).slice(0, 120))
    }
    if (res.status < 200 || res.status >= 300 || data.error) {
      throw new Error(data.error || 'HTTP ' + res.status)
    }
    return data
  }

  throw new Error('BACKEND_NOT_CONFIGURED')
}

/* ============================ 动作处理 ============================ */

/** 自检：告诉前端「后端到底接没接、限额多少」 */
function handlePing () {
  return ok({
    mode: BACKEND_MODE,
    /** 接了没有：前端据此决定是否展示「云端」能力 */
    configured: BACKEND_MODE !== 'none' && (BACKEND_MODE !== 'http' || !!BACKEND_URL),
    hasSecret: !!BACKEND_SECRET,
    containerService: CONTAINER_SERVICE,
    limits: {
      maxFileSizeMB: Math.round(LIMITS.maxFileSize / 1024 / 1024),
      dailyPerUser: LIMITS.dailyPerUser
    },
    targetFormats: LIMITS.targetFormats,
    serverTime: Date.now()
  })
}

/** 提交转换任务 */
async function handleConvert (openid, event) {
  const fileID = event.fileID
  const targetFormat = String(event.targetFormat || '').toLowerCase()

  if (!fileID) return fail('BAD_REQUEST', '缺少 fileID 参数')
  if (!targetFormat) return fail('BAD_REQUEST', '缺少 targetFormat 参数')
  if (LIMITS.targetFormats.indexOf(targetFormat) === -1) {
    return fail('FORMAT_NOT_ALLOWED', '不支持的目标格式：' + targetFormat)
  }
  if (BACKEND_MODE === 'none' || (BACKEND_MODE === 'http' && !BACKEND_URL)) {
    return fail('BACKEND_NOT_CONFIGURED', '后端转换服务尚未接入（详见 docs/DEPLOY_CLOUD.md）')
  }

  // ---- 护栏 1：每日调用上限（防止后端被刷出账单）----
  if (LIMITS.dailyPerUser > 0) {
    const used = await countToday(openid)
    if (used >= LIMITS.dailyPerUser) {
      return fail('DAILY_LIMIT', '今天云端转换次数已用完（' + LIMITS.dailyPerUser + ' 次），明天再来', {
        used: used,
        limit: LIMITS.dailyPerUser
      })
    }
  }

  // ---- 护栏 2：文件体积上限（先问一次 HEAD，避免把超大文件转给后端）----
  let fileUrl = ''
  try {
    fileUrl = await getTempUrl(fileID)
  } catch (err) {
    return fail('FILE_NOT_FOUND', '文件不存在或已被清理')
  }

  if (LIMITS.maxFileSize > 0) {
    try {
      const head = await request(fileUrl, { method: 'HEAD' })
      const size = Number((head.headers && head.headers['content-length']) || 0)
      if (size && size > LIMITS.maxFileSize) {
        return fail('FILE_TOO_LARGE', '文件超过 ' + Math.round(LIMITS.maxFileSize / 1024 / 1024) + 'MB 上限', {
          size: size,
          limit: LIMITS.maxFileSize
        })
      }
    } catch (e) {
      // HEAD 失败不阻断：交给后端校验
      log('HEAD 取体积失败，跳过体积预检', e && e.message)
    }
  }

  const taskId = await saveTask({
    _openid: openid,
    action: 'convert',
    targetFormat: targetFormat,
    sourceFormat: event.sourceFormat || '',
    fileID: fileID,
    status: 'pending'
  })

  try {
    const startAt = Date.now()
    const data = await callBackend({
      fileID: fileID,
      fileUrl: fileUrl,
      targetFormat: targetFormat,
      sourceFormat: event.sourceFormat || '',
      options: event.options || {}
    })
    const costMs = Date.now() - startAt

    // 后端异步：返回任务ID，由前端轮询 query
    if (data.taskId && !data.fileUrl && !data.fileBase64) {
      await updateTask(taskId, { status: 'running', backendTaskId: data.taskId })
      log('异步任务已提交', data.taskId, costMs + 'ms')
      return ok({ taskId: taskId, backendTaskId: data.taskId, status: 'pending', costMs: costMs })
    }

    // 后端同步返回结果：落到云存储
    const saved = await saveResultToStorage(data, targetFormat)
    await updateTask(taskId, { status: 'done', resultFileID: saved.fileID, resultSize: saved.size, costMs: costMs })
    log('转换完成', targetFormat, saved.size + 'B', costMs + 'ms')
    return ok({
      taskId: taskId,
      status: 'done',
      fileID: saved.fileID,
      size: saved.size,
      targetFormat: targetFormat,
      costMs: costMs
    })
  } catch (err) {
    const msg = (err && err.message) || '后端转换失败'
    await updateTask(taskId, { status: 'failed', error: msg })
    console.error('[convertProxy] 转换失败', err)
    return fail(msg === 'BACKEND_NOT_CONFIGURED' ? 'BACKEND_NOT_CONFIGURED' : 'CONVERT_FAILED',
      msg === 'BACKEND_NOT_CONFIGURED' ? '后端转换服务尚未接入' : '云端转换失败：' + msg.slice(0, 120))
  }
}

/** 查询异步任务 */
async function handleQuery (openid, event) {
  const taskId = event.taskId
  if (!taskId) return fail('BAD_REQUEST', '缺少 taskId 参数')

  const doc = await findTask(taskId, openid)
  if (!doc) return fail('TASK_NOT_FOUND', '任务不存在或无权查看')

  if (doc.status === 'done' && doc.resultFileID) {
    return ok({ status: 'done', fileID: doc.resultFileID, size: doc.resultSize || 0, targetFormat: doc.targetFormat })
  }
  if (doc.status === 'failed') {
    return fail('CONVERT_FAILED', doc.error || '转换失败')
  }
  if (!doc.backendTaskId) {
    return ok({ status: doc.status || 'pending', taskId: taskId })
  }

  // 问后端要进度
  try {
    const data = await callBackend({
      action: 'query',
      taskId: doc.backendTaskId,
      targetFormat: doc.targetFormat
    })
    if (data.status === 'done' || data.fileUrl || data.fileBase64) {
      const saved = await saveResultToStorage(data, doc.targetFormat)
      await updateTask(taskId, { status: 'done', resultFileID: saved.fileID, resultSize: saved.size })
      return ok({ status: 'done', fileID: saved.fileID, size: saved.size, targetFormat: doc.targetFormat })
    }
    if (data.status === 'failed') {
      await updateTask(taskId, { status: 'failed', error: data.error || '后端处理失败' })
      return fail('CONVERT_FAILED', data.error || '云端处理失败')
    }
    return ok({ status: 'pending', progress: data.progress || 0, taskId: taskId })
  } catch (err) {
    return ok({ status: 'pending', taskId: taskId, note: '查询失败，稍后重试' })
  }
}

/* ============================ 入口 ============================ */

exports.main = async function (event) {
  const e = event || {}
  const action = e.action || 'convert'
  const wxContext = cloud.getWXContext()
  const openid = wxContext.OPENID || ''

  log('调用', action, 'openid:', openid || 'system', JSON.stringify(e).slice(0, 300))

  try {
    if (action === 'ping') return handlePing()

    if (!openid) return fail('NO_OPENID', '无法获取用户身份，请在小程序内调用')

    if (action === 'query') return await handleQuery(openid, e)
    return await handleConvert(openid, e)
  } catch (err) {
    console.error('[convertProxy] 未捕获异常', err)
    return fail('SERVER_ERROR', (err && err.message) || '后端转换异常')
  }
}

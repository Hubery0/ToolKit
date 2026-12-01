/**
 * ============================================================================
 *  云开发调用封装 —— 公共底层
 * ----------------------------------------------------------------------------
 *  职责：
 *   1) 统一初始化 wx.cloud（环境ID 来自 config.js，禁止硬编码）；
 *   2) 统一 callFunction / uploadFile / downloadFile 的错误处理与日志；
 *   3) 云环境未配置或云函数未部署时，开发版自动降级到「本地模拟次数」，
 *      正式版（release）强制不走模拟，保证线上权益校验真实有效。
 * ============================================================================
 */
const config = require('../config.js')
const util = require('./util.js')
const mock = require('./local-mock.js')

/** 判断环境ID是否为占位符 */
function isPlaceholderEnv (envId) {
  return !envId || String(envId).indexOf(config.PLACEHOLDER_PREFIX) === 0 || String(envId).trim() === ''
}

/**
 * 当前小程序版本类型：develop（开发版）| trial（体验版）| release（正式版）
 * 用于「开发/生产环境隔离」，避免调试数据写进线上库
 */
function getEnvVersion () {
  try {
    const info = wx.getAccountInfoSync && wx.getAccountInfoSync()
    return (info && info.miniProgram && info.miniProgram.envVersion) || 'develop'
  } catch (e) {
    return 'develop'
  }
}

/**
 * 解析当前应使用的云环境ID
 * 优先取 envMap[当前版本]，未配置则回落到 cloud.envId
 */
function getEnvId () {
  const cloudCfg = config.cloud || {}
  const map = cloudCfg.envMap || {}
  const mapped = map[getEnvVersion()]
  if (!isPlaceholderEnv(mapped)) return mapped
  return cloudCfg.envId
}

/** 当前环境是否已配置（未配置时前端会降级为本地模拟） */
function isConfigured () {
  return !isPlaceholderEnv(getEnvId())
}

let ready = false

/** 同一种未就绪原因只提示一次，避免日志刷屏 */
const warned = {}
function warnOnce (key, message) {
  if (warned[key]) return
  warned[key] = true
  util.warn(message)
}

/**
 * 初始化云开发
 * @returns {Boolean} 是否可用
 */
function init () {
  if (ready) return true
  if (!wx.cloud) {
    warnOnce('no-cloud', '[cloud] 当前基础库不支持云开发，请升级微信版本')
    return false
  }
  const envId = getEnvId()
  if (isPlaceholderEnv(envId)) {
    warnOnce('no-env', '[cloud] 未配置云环境ID（config.js → cloud.envId 或 cloud.envMap）')
    return false
  }
  try {
    wx.cloud.init({
      env: envId,
      traceUser: config.cloud.traceUser !== false
    })
    ready = true
    util.log('[cloud] 云开发初始化成功：', envId, '(' + getEnvVersion() + ')')
  } catch (err) {
    ready = false
    util.warn('[cloud] 云开发初始化失败：', err)
  }
  return ready
}

/** 云开发是否已就绪 */
function isReady () {
  return ready || init()
}

/**
 * 给 promise 加超时：云函数冷启动或网络异常时不能让用户一直转圈
 * @param {Promise} promise
 * @param {Number} ms
 * @param {String} code
 */
function withTimeout (promise, ms, code) {
  const timeout = Number(ms) || 10000
  return new Promise(function (resolve) {
    let settled = false
    const timer = setTimeout(function () {
      if (settled) return
      settled = true
      resolve({ success: false, code: code || 'CLOUD_TIMEOUT', msg: '请求超时，请检查网络后重试', data: {} })
    }, timeout)

    promise.then(
      function (value) {
        if (settled) return
        settled = true
        clearTimeout(timer)
        resolve(value)
      },
      function (err) {
        if (settled) return
        settled = true
        clearTimeout(timer)
        resolve({ success: false, code: 'CLOUD_CALL_FAILED', msg: (err && err.errMsg) || '调用失败', data: {}, raw: err })
      }
    )
  })
}

/**
 * 是否允许本地模拟降级：
 * 仅开发版/体验版 + 开启开关 + 正式版强制关闭（双重保险）
 */
function canMock () {
  if (util.isRelease()) return false
  return !!(config.debug && config.debug.localMockQuota)
}

/** 判断是否为「云函数不存在 / 环境不存在」类错误，可安全降级 */
function isFunctionMissing (err) {
  const msg = String((err && (err.errMsg || err.message)) || '')
  return (
    msg.indexOf('FUNCTION_NOT_FOUND') > -1 ||
    msg.indexOf('function not found') > -1 ||
    msg.indexOf('-501000') > -1 ||
    msg.indexOf('Environment not found') > -1 ||
    msg.indexOf('env not exists') > -1
  )
}

/**
 * 调用云函数（统一入口）
 * @param {String} name 云函数名
 * @param {Object} data 参数（约定包含 action 字段）
 * @param {Object} [options] { allowMock: Boolean }
 * @returns {Promise<Object>} 统一结构 { success, code, msg, data }
 */
function callFunction (name, data, options) {
  const opts = options || {}
  const allowMock = opts.allowMock !== false
  const isQuotaFn = name === config.cloud.functions.quota
  const mockable = allowMock && isQuotaFn && canMock()

  if (!init()) {
    if (mockable) return Promise.resolve(mock.call(data))
    return Promise.resolve({
      success: false,
      code: 'CLOUD_NOT_READY',
      msg: '云开发环境未配置，请先在 config.js 中填写 cloud.envId',
      data: {}
    })
  }

  util.log('[cloud] callFunction:', name, data)
  const call = wx.cloud
    .callFunction({ name: name, data: data || {} })
    .then(function (res) {
      const result = res && res.result
      if (!result) {
        return { success: false, code: 'EMPTY_RESULT', msg: '云函数无返回内容', data: {} }
      }
      return result
    })
    .catch(function (err) {
      util.warn('[cloud] callFunction 失败：', name, err)
      const missing = isFunctionMissing(err)
      if (mockable && missing) {
        util.warn('[cloud] 云函数未部署，已降级为本地模拟次数（仅开发版）')
        return mock.call(data)
      }
      /**
       * 必须区分「函数没部署」和「网络不通」：
       * 这两种情况用户要做的事完全不同 —— 混成一句「网络异常」会让人去查网络，
       * 而不是去部署云函数，白白浪费排查时间。
       */
      return {
        success: false,
        code: missing ? 'FUNCTION_NOT_FOUND' : 'CLOUD_CALL_FAILED',
        msg: missing
          ? '云函数「' + name + '」未部署或名称不一致，请在开发者工具里右键「上传并部署」'
          : '网络异常，请稍后重试',
        data: {},
        raw: err
      }
    })

  // 超时保护：云函数冷启动 / 网络异常时不能让用户一直转圈
  // 允许调用方覆盖（例如内容安全检测需要更宽的超时，避免冷启动+大图检测被误判为失败）
  const timeout = (opts && opts.timeout) || (config.cloud && config.cloud.callTimeout) || 10000
  return withTimeout(call, timeout)
}

/**
 * 调用云托管容器（wx.cloud.callContainer）
 * 用途：后续 PDF / Office / 视频这类重算力服务，无需域名备案
 * @param {Object} opts { service, path, method, data, header, timeout }
 */
function callContainer (opts) {
  const options = opts || {}
  if (!init()) {
    return Promise.resolve({ success: false, code: 'CLOUD_NOT_READY', msg: '云开发环境未配置', data: {} })
  }
  if (typeof wx.cloud.callContainer !== 'function') {
    return Promise.resolve({
      success: false,
      code: 'CONTAINER_UNSUPPORTED',
      msg: '当前基础库不支持云托管调用，请升级微信版本',
      data: {}
    })
  }

  const containerCfg = (config.backend && config.backend.container) || {}
  const call = new Promise(function (resolve) {
    wx.cloud.callContainer({
      config: { env: containerCfg.envId || getEnvId() },
      service: options.service || containerCfg.service,
      path: options.path || containerCfg.path,
      method: options.method || 'POST',
      header: Object.assign({ 'X-WX-SERVICE': options.service || containerCfg.service }, options.header || {}),
      data: options.data || {},
      success: function (res) {
        resolve({ success: true, code: 'OK', msg: 'ok', data: (res && res.data) || {}, raw: res })
      },
      fail: function (err) {
        resolve({ success: false, code: 'CONTAINER_CALL_FAILED', msg: (err && err.errMsg) || '云托管调用失败', data: {}, raw: err })
      }
    })
  })

  return withTimeout(call, options.timeout || (config.backend && config.backend.timeout) || 60000, 'CONTAINER_TIMEOUT')
}

/**
 * 云环境自检：把「部署是否成功」变成手机上 10 秒能看完的清单
 * 每一步都返回可读结论，而不是让开发者去云开发控制台翻日志
 * @returns {Promise<Object>} { ok, envId, envVersion, mock, steps: [{ key, label, ok, detail }] }
 */
function health () {
  const steps = []
  const envId = getEnvId()
  const envVersion = getEnvVersion()

  // 1) 基础库能力
  const hasCloud = !!wx.cloud
  steps.push({
    key: 'sdk',
    label: '基础库支持云开发',
    ok: hasCloud,
    detail: hasCloud ? 'wx.cloud 可用' : '请升级微信 / 开发者工具基础库到 2.2.3 以上'
  })

  // 2) 环境ID 配置
  const configured = !isPlaceholderEnv(envId)
  steps.push({
    key: 'env',
    label: '云环境ID 已配置',
    ok: configured,
    detail: configured
      ? envId + '（' + envVersion + '）'
      : 'config.js → cloud.envId 仍是占位符，请填入云开发环境ID'
  })

  // 3) 初始化
  const inited = configured && hasCloud ? init() : false
  steps.push({
    key: 'init',
    label: 'wx.cloud 初始化成功',
    ok: inited,
    detail: inited ? '已按当前版本选择环境' : '未初始化（前两项通过后才有意义）'
  })

  if (!inited) {
    return Promise.resolve(finish())
  }

  // 4~6) 云函数 + 数据库 + 前后端配置一致性（都来自 quota 的一次 ping）
  return callFunction(config.cloud.functions.quota, { action: 'ping' }, { allowMock: false }).then(function (res) {
    const data = (res && res.data) || {}

    steps.push({
      key: 'function',
      label: '次数云函数可达',
      ok: !!(res && res.success),
      detail: res && res.success ? 'quota v' + (data.version || '?') : (res && res.msg) || '云函数未部署或名称不一致'
    })

    steps.push({
      key: 'db',
      label: '云数据库可读写',
      ok: !!(res && res.success && data.db && data.db.ok),
      detail:
        res && res.success && data.db
          ? data.db.detail || (data.db.ok ? '连接正常' : '读写失败')
          : '云函数不可达，无法判断'
    })

    if (res && res.success && data.quota) {
      const front = config.quota || {}
      const back = data.quota || {}
      const diffs = ['dailyFree', 'rewardPerAd', 'adMaxPerDay', 'dailyMaxUse'].filter(function (k) {
        return front[k] !== undefined && back[k] !== undefined && front[k] !== back[k]
      })
      steps.push({
        key: 'config',
        label: '前后端次数配置一致',
        ok: diffs.length === 0,
        detail: diffs.length ? '不一致字段：' + diffs.join('、') + '（以云端为准）' : '一致'
      })
    }

    steps.push({
      key: 'mock',
      label: '未处于本地模拟模式',
      ok: !canMock() || !!(res && res.success),
      detail: canMock() ? '开发版可降级为本地模拟；线上以云函数为准' : '正式版强制走云函数'
    })

    // 7) 内容安全云函数：审核强制项，必须部署且云调用权限生效
    return callFunction(config.cloud.functions.secCheck, { action: 'ping' }, { allowMock: false }).then(function (sec) {
      const sdata = (sec && sec.data) || {}
      const apis = sdata.apis || {}
      steps.push({
        key: 'seccheck',
        label: '内容安全云函数可达',
        ok: !!(sec && sec.success),
        detail:
          sec && sec.success
            ? 'v' + (sdata.version || '?') + ' · ' + (apis.text || 'msgSecCheck') + ' / ' + (apis.image || 'imgSecCheck') + ' 已接入'
            : (sec && sec.msg) || '未部署：审核会以「未接入内容安全 API」驳回，必须部署 secCheck'
      })

      // 8) 转换网关：软检查（当前 5 个工具不需要它，未部署不影响使用）
      return callFunction(config.cloud.functions.convertProxy, { action: 'ping' }, { allowMock: false }).then(function (gate) {
        const gdata = (gate && gate.data) || {}
        steps.push({
          key: 'gateway',
          label: '转换网关（重型工具用）',
          soft: true,
          ok: !!(gate && gate.success),
          detail:
            gate && gate.success
              ? '已部署 · 后端模式 ' + (gdata.mode || 'none') + (gdata.configured ? '（已接后端）' : '（未接后端，正常，不产生费用）')
              : '未部署或名称不一致（当前 5 个工具不需要它，可忽略）'
        })
        return finish()
      })
    })
  })

  function finish () {
    // 软检查项（soft: true）只做提示，不影响整体结论
    // 例如转换网关：当前工具用不到它，没部署也不该让自检报红
    const ok = steps.every(function (s) {
      return s.soft || s.ok
    })
    return {
      ok: ok,
      envId: envId,
      envVersion: envVersion,
      configured: configured,
      mock: canMock(),
      steps: steps
    }
  }
}

/**
 * 上传文件到云存储
 * @param {Object} opts { filePath, cloudPath, onProgress }
 * @returns {Promise<{fileID:String, cloudPath:String}>}
 */
function uploadFile (opts) {
  const options = opts || {}
  return new Promise(function (resolve, reject) {
    if (!init()) {
      reject(new Error('云开发环境未配置，无法上传文件'))
      return
    }
    const task = wx.cloud.uploadFile({
      filePath: options.filePath,
      cloudPath: options.cloudPath,
      success: function (res) {
        resolve(res)
      },
      fail: function (err) {
        reject(err)
      }
    })
    if (task && typeof task.onProgressUpdate === 'function' && typeof options.onProgress === 'function') {
      const report = util.throttle(function (p) {
        options.onProgress(p)
      }, config.backend.progressThrottle || 120)
      task.onProgressUpdate(function (res) {
        report({
          progress: res.progress || 0,
          sentBytes: res.totalBytesSent,
          totalBytes: res.totalBytesExpectedToSend
        })
      })
    }
  })
}

/**
 * 下载云存储文件到本地临时路径
 * @param {String} fileID
 * @returns {Promise<{tempFilePath:String}>}
 */
function downloadFile (fileID) {
  return new Promise(function (resolve, reject) {
    if (!init()) {
      reject(new Error('云开发环境未配置，无法下载文件'))
      return
    }
    wx.cloud.downloadFile({
      fileID: fileID,
      success: function (res) {
        resolve(res)
      },
      fail: function (err) {
        reject(err)
      }
    })
  })
}

/**
 * 删除云存储文件（清理临时中转文件，避免占用配额）
 * @param {Array<String>} fileList
 */
function deleteFiles (fileList) {
  if (!fileList || !fileList.length || !init()) return Promise.resolve(false)
  return wx.cloud
    .deleteFile({ fileList: fileList })
    .then(function () {
      return true
    })
    .catch(function () {
      return false
    })
}

module.exports = {
  init: init,
  isReady: isReady,
  isConfigured: isConfigured,
  canMock: canMock,
  isPlaceholderEnv: isPlaceholderEnv,
  getEnvId: getEnvId,
  getEnvVersion: getEnvVersion,
  callFunction: callFunction,
  callContainer: callContainer,
  health: health,
  uploadFile: uploadFile,
  downloadFile: downloadFile,
  deleteFiles: deleteFiles
}

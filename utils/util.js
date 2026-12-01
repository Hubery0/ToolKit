/**
 * ============================================================================
 *  通用基础工具 —— 公共底层
 *  无任何业务耦合，可被任意页面/工具/云函数复用（云函数内为独立副本）
 * ============================================================================
 */
const config = require('../config.js')

/** 是否打印调试日志 */
function log () {
  if (config.debug && config.debug.log) {
    console.log.apply(console, ['[toolkit]'].concat(Array.prototype.slice.call(arguments)))
  }
}

/** 警告日志（始终输出，便于线上排查） */
function warn () {
  console.warn.apply(console, ['[toolkit]'].concat(Array.prototype.slice.call(arguments)))
}

/** 空函数 */
function noop () {}

/**
 * 生成唯一请求ID（用于云函数幂等去重，防止重复扣减）
 * @param {String} prefix
 * @returns {String}
 */
function uuid (prefix) {
  const rand = Math.random().toString(36).slice(2, 10)
  return (prefix ? prefix + '_' : '') + Date.now().toString(36) + '_' + rand
}

/**
 * 字节数格式化
 * @param {Number} bytes
 * @returns {String} 例如 1.24 MB
 */
function formatBytes (bytes) {
  const num = Number(bytes)
  if (!num || num < 0 || isNaN(num)) return '0 B'
  if (num < 1024) return num + ' B'
  if (num < 1024 * 1024) return (num / 1024).toFixed(1) + ' KB'
  return (num / 1024 / 1024).toFixed(2) + ' MB'
}

/**
 * 获取「今日」日期键（yyyy-MM-dd），统一使用北京时间 UTC+8
 * 云函数与本方法保持一致，避免跨时区导致的每日重置错乱
 * @param {Number} [ts] 时间戳
 * @returns {String}
 */
function todayKey (ts) {
  const time = typeof ts === 'number' ? ts : Date.now()
  const utc8 = new Date(time + 8 * 60 * 60 * 1000)
  return utc8.toISOString().slice(0, 10)
}

/**
 * 时间格式化
 * @param {Number|Date} ts
 * @param {String} [fmt] 默认 'yyyy-MM-dd HH:mm'
 */
function formatTime (ts, fmt) {
  const d = ts instanceof Date ? ts : new Date(ts || Date.now())
  const pad = function (n) {
    return n < 10 ? '0' + n : '' + n
  }
  const map = {
    yyyy: d.getFullYear(),
    MM: pad(d.getMonth() + 1),
    dd: pad(d.getDate()),
    HH: pad(d.getHours()),
    mm: pad(d.getMinutes()),
    ss: pad(d.getSeconds())
  }
  const pattern = fmt || 'yyyy-MM-dd HH:mm'
  return pattern.replace(/yyyy|MM|dd|HH|mm|ss/g, function (key) {
    return map[key]
  })
}

/** 延时 */
function sleep (ms) {
  return new Promise(function (resolve) {
    setTimeout(resolve, ms)
  })
}

/** 数值区间限制 */
function clamp (value, min, max) {
  const v = Number(value)
  if (isNaN(v)) return min
  return Math.min(Math.max(v, min), max)
}

/** 百分比（保留整数） */
function percent (part, total) {
  if (!total) return 0
  return Math.round((part / total) * 100)
}

/**
 * 获取文件名（含扩展名）
 * @param {String} path
 */
function getFileName (path) {
  const clean = String(path || '').split('?')[0]
  const parts = clean.split('/')
  return parts[parts.length - 1] || ''
}

/**
 * 获取扩展名（小写，不含点）
 * @param {String} pathOrName
 */
function getExt (pathOrName) {
  const name = getFileName(pathOrName)
  const idx = name.lastIndexOf('.')
  return idx > -1 ? name.slice(idx + 1).toLowerCase() : ''
}

/** 去掉扩展名 */
function stripExt (name) {
  const idx = String(name || '').lastIndexOf('.')
  return idx > -1 ? String(name).slice(0, idx) : String(name || '')
}

/** 安全 JSON 解析 */
function safeParse (str, def) {
  try {
    const v = JSON.parse(str)
    return v === undefined || v === null ? def : v
  } catch (e) {
    return def
  }
}

/**
 * 系统信息（一次性获取并缓存，兼容新旧基础库）
 */
let systemInfoCache = null
function getSystemInfo () {
  if (systemInfoCache) return systemInfoCache
  let info = {}
  try {
    info = (wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()) || {}
  } catch (e) {
    info = {}
  }
  try {
    const device = wx.getDeviceInfo ? wx.getDeviceInfo() : {}
    const appBase = wx.getAppBaseInfo ? wx.getAppBaseInfo() : {}
    info = Object.assign({}, info, device, appBase)
  } catch (e) {
    /* 忽略：低版本基础库不支持 */
  }
  systemInfoCache = info
  return systemInfoCache
}

/**
 * 运行环境版本：develop（开发版）/ trial（体验版）/ release（正式版）
 * 用于「本地模拟次数」「模拟广告」等仅开发环境生效的降级逻辑
 */
function getEnvVersion () {
  try {
    const info = wx.getAccountInfoSync ? wx.getAccountInfoSync() : null
    return (info && info.miniProgram && info.miniProgram.envVersion) || 'develop'
  } catch (e) {
    return 'develop'
  }
}

/** 是否正式版（正式版下所有模拟/降级能力强制关闭） */
function isRelease () {
  return getEnvVersion() === 'release'
}

/** 是否开发/体验环境 */
function isDev () {
  return !isRelease()
}

/** 节流：同一时间窗口内只执行一次 */
function throttle (fn, wait) {
  let last = 0
  return function () {
    const now = Date.now()
    if (now - last < (wait || 500)) return
    last = now
    return fn.apply(this, arguments)
  }
}

/** 防抖 */
function debounce (fn, wait) {
  let timer = null
  return function () {
    const args = arguments
    const that = this
    if (timer) clearTimeout(timer)
    timer = setTimeout(function () {
      timer = null
      fn.apply(that, args)
    }, wait || 300)
  }
}

module.exports = {
  log: log,
  warn: warn,
  noop: noop,
  uuid: uuid,
  formatBytes: formatBytes,
  todayKey: todayKey,
  formatTime: formatTime,
  sleep: sleep,
  clamp: clamp,
  percent: percent,
  getFileName: getFileName,
  getExt: getExt,
  stripExt: stripExt,
  safeParse: safeParse,
  getSystemInfo: getSystemInfo,
  getEnvVersion: getEnvVersion,
  isRelease: isRelease,
  isDev: isDev,
  throttle: throttle,
  debounce: debounce
}

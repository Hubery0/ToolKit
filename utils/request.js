/**
 * ============================================================================
 *  统一后端请求封装（预留 Python 后端适配位） —— 公共底层
 * ----------------------------------------------------------------------------
 *  核心思想：业务页面只调用 convertFile / request 这一层，
 *            底层走「微信云函数」还是「独立 Python(FastAPI) 服务」由 config.js 决定。
 *            后续接入 Python 后端时：改 config.js（backend.enable / mode / pythonBaseUrl），
 *            工具页面代码零改动。
 *
 *  三种模式：
 *    local  —— 前端本地能力（首期图片转换走这里，不经过本文件）
 *    cloud  —— 微信云函数代理（convertProxy），由云函数再去调用 Python 或 Node 处理
 *    python —— 小程序直连独立 Python 服务（需在后台配置合法域名）
 *
 *  统一返回：{ ok, code, msg, data, tempFilePath }
 * ============================================================================
 */
const config = require('../config.js')
const util = require('./util.js')
const cloud = require('./cloud.js')
const fileUtil = require('./file.js')

/** 是否启用后端转换 */
function isBackendEnabled () {
  return !!(config.backend && config.backend.enable)
}

/** 当前后端模式 */
function getMode () {
  return (config.backend && config.backend.mode) || 'cloud'
}

/** 拼接 Python 服务地址 */
function buildUrl (pathKey) {
  const base = String(config.backend.pythonBaseUrl || '').replace(/\/+$/, '')
  const path = (config.backend.paths && config.backend.paths[pathKey]) || ''
  if (/^https?:\/\//.test(path)) return path
  return base + (path.indexOf('/') === 0 ? path : '/' + path)
}

/**
 * 通用 JSON 请求（Python 服务模式，用于任务查询等）
 * @param {Object} opts { pathKey|url, method, data, header, timeout }
 * @returns {Promise<Object>} 服务端返回体
 */
function request (opts) {
  const options = opts || {}
  const url = options.url || buildUrl(options.pathKey || 'taskQuery')
  return new Promise(function (resolve, reject) {
    wx.request({
      url: url,
      method: options.method || 'GET',
      data: options.data || {},
      header: Object.assign({ 'content-type': 'application/json' }, options.header || {}),
      timeout: options.timeout || config.backend.timeout,
      success: function (res) {
        util.log('[request]', url, res.statusCode, res.data)
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(res.data)
        } else {
          reject(new Error('服务异常（HTTP ' + res.statusCode + '）'))
        }
      },
      fail: function (err) {
        reject(err)
      }
    })
  })
}

/**
 * 上传到微信云存储
 * @param {String} filePath
 * @param {Function} [onProgress]
 */
function uploadToCloud (filePath, onProgress) {
  const ext = util.getExt(filePath) || 'bin'
  const cloudPath = ['convert', util.todayKey(), util.uuid('f') + '.' + ext].join('/')
  return cloud.uploadFile({ filePath: filePath, cloudPath: cloudPath, onProgress: onProgress })
}

/**
 * 云函数模式转换：上传 → 云函数处理 → 下载结果
 * @param {Object} opts
 * @returns {Promise<Object>}
 */
function convertByCloud (opts) {
  const options = opts || {}
  return uploadToCloud(options.filePath, options.onProgress).then(function (up) {
    return cloud
      .callFunction(config.cloud.functions.convertProxy, {
        fileID: up.fileID,
        targetFormat: options.targetFormat,
        sourceFormat: options.sourceFormat || util.getExt(options.filePath),
        options: options.options || {}
      })
      .then(function (res) {
        if (!res || !res.success) {
          return {
            ok: false,
            code: (res && res.code) || 'CONVERT_FAILED',
            msg: (res && res.msg) || '转换失败，请稍后重试'
          }
        }
        const outFileID = res.data && (res.data.fileID || res.data.fileUrl)
        if (!outFileID) {
          return { ok: false, code: 'NO_RESULT', msg: '转换结果为空' }
        }
        if (String(outFileID).indexOf('cloud://') === 0) {
          return cloud
            .downloadFile(outFileID)
            .then(function (down) {
              // 清理中转文件，避免占用云存储配额
              cloud.deleteFiles([up.fileID, outFileID])
              return { ok: true, code: 'OK', msg: '', tempFilePath: down.tempFilePath, data: res.data }
            })
            .catch(function (err) {
              return { ok: false, code: 'DOWNLOAD_FAILED', msg: '结果下载失败：' + ((err && err.errMsg) || '') }
            })
        }
        // 后端直接返回可下载 URL
        return fileUtil
          .downloadFile(outFileID)
          .then(function (down) {
            cloud.deleteFiles([up.fileID])
            return { ok: true, code: 'OK', msg: '', tempFilePath: down.tempFilePath, data: res.data }
          })
          .catch(function (err) {
            return { ok: false, code: 'DOWNLOAD_FAILED', msg: '结果下载失败：' + ((err && err.errMsg) || '') }
          })
      })
  })
}

/**
 * Python 服务模式转换：上传 → 解析响应 → 下载结果
 * @param {Object} opts
 * @returns {Promise<Object>}
 */
function convertByPython (opts) {
  const options = opts || {}
  const url = buildUrl('convert')
  return fileUtil
    .uploadFile({
      url: url,
      filePath: options.filePath,
      name: 'file',
      formData: {
        targetFormat: options.targetFormat,
        sourceFormat: options.sourceFormat || util.getExt(options.filePath),
        options: JSON.stringify(options.options || {})
      },
      onProgress: options.onProgress
    })
    .then(function (res) {
      let body = {}
      try {
        body = typeof res.data === 'string' ? JSON.parse(res.data) : res.data || {}
      } catch (e) {
        body = {}
      }
      util.log('[request] python convert 返回', body)
      if (res.statusCode !== 200 || (body.code !== undefined && body.code !== 0) || body.success === false) {
        return { ok: false, code: body.code || 'CONVERT_FAILED', msg: body.msg || '转换失败，请稍后重试' }
      }
      const result = body.data || body
      const fileUrl = result.fileUrl || result.url || result.downloadUrl
      if (!fileUrl) {
        return { ok: false, code: 'NO_RESULT', msg: '转换结果为空' }
      }
      return fileUtil
        .downloadFile(fileUrl)
        .then(function (down) {
          return { ok: true, code: 'OK', msg: '', tempFilePath: down.tempFilePath, data: result }
        })
        .catch(function (err) {
          return { ok: false, code: 'DOWNLOAD_FAILED', msg: '结果下载失败：' + ((err && err.errMsg) || '') }
        })
    })
}

/**
 * 统一文件转换入口（重型工具 / 原生不支持格式的唯一出口）
 * @param {Object} opts
 *   filePath      本地文件路径（必填）
 *   targetFormat  目标格式 jpg/png/webp/pdf/docx...
 *   sourceFormat  源格式（可选）
 *   options       转换参数 { quality, width, height, ... }
 *   onProgress    上传进度回调 ({progress, sentBytes, totalBytes})
 * @returns {Promise<{ok:Boolean, code:String, msg:String, tempFilePath:String, data:Object}>}
 */
function convertFile (opts) {
  const options = opts || {}
  if (!options.filePath) {
    return Promise.resolve({ ok: false, code: 'NO_FILE', msg: '未选择文件' })
  }
  if (!isBackendEnabled()) {
    return Promise.resolve({
      ok: false,
      code: 'BACKEND_DISABLED',
      msg: '该格式需要后端转换服务，请先在 config.js 中开启 backend.enable'
    })
  }
  const mode = getMode()
  util.log('[request] convertFile', mode, options.targetFormat)
  if (mode === 'python') return convertByPython(options)
  return convertByCloud(options)
}

/**
 * 异步任务查询（预留：视频等长耗时转换）
 * @param {String} taskId
 */
function queryTask (taskId) {
  if (getMode() === 'python') {
    return request({ pathKey: 'taskQuery', method: 'GET', data: { taskId: taskId } })
  }
  return cloud.callFunction(config.cloud.functions.convertProxy, { action: 'query', taskId: taskId })
}

module.exports = {
  isBackendEnabled: isBackendEnabled,
  getMode: getMode,
  buildUrl: buildUrl,
  request: request,
  convertFile: convertFile,
  queryTask: queryTask
}

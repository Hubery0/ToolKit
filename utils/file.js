/**
 * ============================================================================
 *  文件公共工具类 —— 公共底层
 * ----------------------------------------------------------------------------
 *  统一封装：选择文件、体积/格式校验、图片信息、预览、保存相册（含权限处理）、
 *           临时路径处理、上传（可选）。
 *  前端本地转换与后端（云函数 / Python）转换两种模式共用同一套文件能力，
 *  后续新增 PDF / Office / 视频工具时直接复用。
 * ============================================================================
 */
const config = require('../config.js')
const util = require('./util.js')
const dialog = require('./dialog.js')
const secCheck = require('./sec-check.js')

/* ============================ 选择文件 ============================ */

/**
 * 选择图片（对外入口）
 * ----------------------------------------------------------------------------
 * 选完图后**必须先过内容安全检测**（审核强制要求），只有通过的图才交给工具处理。
 * 检测不通过的图直接丢弃，不会进入任何工具，也不会被保存/转发。
 * @param {Object} [opts] { count, sourceType, sizeType, mediaType }
 * @returns {Promise<Array<{path,size,name,ext,type}>>} 已归一化的文件数组（可能为空）
 */
function chooseImage (opts) {
  return pickImage(opts).then(applyContentCheck)
}

/**
 * 内容安全检测（图片）
 * 策略：
 *   · 全部通过 → 原样返回
 *   · 部分违规 → 丢弃违规的，提示"部分图片含违规信息"，其余照常可用
 *   · 全部违规 / 检测服务不可用（fail-closed）→ 返回空数组，调用方按"没选到图"处理
 * 这里自己弹提示，是因为各工具页的 catch 只做通用提示，
 * 把具体原因留在这里才能让用户看懂为什么图没进来。
 */
/** 开发版「检测服务未就绪、临时放行」只提示一次，避免每次选图都弹 */
let degradedWarned = false

function applyContentCheck (files) {
  const list = files || []
  if (!list.length || !secCheck.isEnabled()) return list

  return secCheck.checkImages(list).then(function (res) {
    if (res.degraded && !degradedWarned) {
      degradedWarned = true
      dialog.toast('内容安全服务未就绪，已临时放行；请部署 secCheck 云函数', 'none', 3000)
      util.warn('[file] 内容安全服务未就绪，开发版临时放行；提审前请部署 secCheck 云函数')
    }

    if (res.kept.length) {
      if (res.rejected.length) {
        dialog.toast('有 ' + res.rejected.length + ' 张图片含违规信息，已忽略')
      }
      return res.kept
    }
    // 一张都没进来：违规或检测服务不可用
    dialog.toast(res.msg || secCheck.riskyImageTip())
    util.log('[file] 选图未通过内容安全检测', res.error ? 'service-error' : 'risky')
    return []
  })
}

/**
 * 拉起系统选图（不含内容安全检测，内部用）
 * 优先使用 wx.chooseMedia，低版本基础库自动降级 wx.chooseImage
 */
function pickImage (opts) {
  const options = opts || {}
  const count = Math.max(1, Number(options.count) || config.file.mediaCount || 1)
  const sourceType = options.sourceType || config.file.sourceType
  const sizeType = options.sizeType || config.file.sizeType

  if (typeof wx.chooseMedia === 'function') {
    return new Promise(function (resolve, reject) {
      wx.chooseMedia({
        count: count,
        mediaType: options.mediaType || ['image'],
        sourceType: sourceType,
        sizeType: sizeType,
        camera: 'back',
        success: function (res) {
          const files = (res.tempFiles || []).map(function (f) {
            return normalizeFile(f.tempFilePath, f.size, f.fileType)
          })
          resolve(files)
        },
        fail: function (err) {
          reject(err)
        }
      })
    })
  }

  // 低版本降级
  return new Promise(function (resolve, reject) {
    wx.chooseImage({
      count: count,
      sourceType: sourceType,
      sizeType: sizeType,
      success: function (res) {
        const paths = res.tempFilePaths || []
        const sizes = res.tempFiles || []
        resolve(
          paths.map(function (p, i) {
            return normalizeFile(p, sizes[i] && sizes[i].size)
          })
        )
      },
      fail: function (err) {
        reject(err)
      }
    })
  })
}

/**
 * 归一化文件结构
 * @param {String} path
 * @param {Number} [size]
 * @param {String} [type]
 */
function normalizeFile (path, size, type) {
  const name = util.getFileName(path) || 'file'
  return {
    path: path,
    name: name,
    ext: util.getExt(path),
    size: Number(size) || 0,
    sizeText: util.formatBytes(size),
    type: type || 'image'
  }
}

/* ============================ 校验 ============================ */

/**
 * 校验文件是否满足配置限制
 * @param {Object} file { path, size, ext }
 * @param {Object} [opts] { maxSize, exts }
 * @returns {{ok:Boolean, code:String, msg:String, warn:Boolean}}
 */
function validateImage (file, opts) {
  const options = opts || {}
  if (!file || !file.path) {
    return { ok: false, code: 'NO_FILE', msg: '未选择文件' }
  }
  const maxSize = options.maxSize || config.file.maxSize
  const exts = options.exts || config.file.allowedImageExts
  const ext = file.ext || util.getExt(file.path)

  if (ext && exts.indexOf(ext) === -1) {
    return { ok: false, code: 'BAD_EXT', msg: '不支持的文件格式：.' + ext }
  }
  if (file.size && file.size > maxSize) {
    return {
      ok: false,
      code: 'TOO_LARGE',
      msg: '文件过大（' + util.formatBytes(file.size) + '），请选择小于 ' + util.formatBytes(maxSize) + ' 的图片'
    }
  }
  if (file.size && file.size > config.file.warningSize) {
    return { ok: true, code: 'OK', msg: '', warn: true }
  }
  return { ok: true, code: 'OK', msg: '' }
}

/* ============================ 图片信息 ============================ */

/**
 * 获取图片信息（宽高、格式、方向）
 * @param {String} src
 * @returns {Promise<{width,height,type,orientation,path}>}
 */
function getImageInfo (src) {
  return new Promise(function (resolve, reject) {
    wx.getImageInfo({
      src: src,
      success: function (res) {
        resolve({
          width: res.width,
          height: res.height,
          type: (res.type || '').toLowerCase(),
          orientation: res.orientation || 'up',
          path: res.path || src
        })
      },
      fail: function (err) {
        reject(err)
      }
    })
  })
}

/**
 * 获取本地文件体积（字节）
 * @param {String} filePath
 * @returns {Promise<Number>}
 */
function getFileSize (filePath) {
  return new Promise(function (resolve) {
    try {
      const fs = wx.getFileSystemManager()
      fs.getFileInfo({
        filePath: filePath,
        success: function (res) {
          resolve(Number(res.size) || 0)
        },
        fail: function () {
          resolve(0)
        }
      })
    } catch (e) {
      resolve(0)
    }
  })
}

/* ============================ 预览 / 保存 ============================ */

/**
 * 预览图片
 * @param {String|Array} urls
 * @param {String} [current]
 */
function previewImage (urls, current) {
  const list = Array.isArray(urls) ? urls : [urls]
  if (!list.length) return
  wx.previewImage({
    urls: list,
    current: current || list[0]
  })
}

/**
 * 保存图片到相册（含权限引导，Promise 化）
 * @param {String} filePath 本地临时路径
 * @param {Object} [options] { silent: true } 批量保存时不要每张都弹 toast
 * @returns {Promise<Boolean>}
 */
function saveImageToAlbum (filePath, options) {
  const opts = options || {}
  return ensureAlbumAuth().then(function (granted) {
    if (!granted) {
      if (!opts.silent) dialog.toast('未获得相册权限，无法保存')
      return false
    }
    return new Promise(function (resolve) {
      wx.saveImageToPhotosAlbum({
        filePath: filePath,
        success: function () {
          if (!opts.silent) dialog.toast('已保存到相册', 'success')
          resolve(true)
        },
        fail: function (err) {
          const msg = (err && err.errMsg) || ''
          if (msg.indexOf('auth deny') > -1 || msg.indexOf('authorize') > -1) {
            openSettingGuide()
          } else if (msg.indexOf('cancel') === -1 && !opts.silent) {
            dialog.toast(config.file.saveAlbumTip)
          }
          resolve(false)
        }
      })
    })
  })
}

/** 检查并申请相册写入权限 */
function ensureAlbumAuth () {
  return new Promise(function (resolve) {
    wx.getSetting({
      success: function (res) {
        const auth = res.authSetting || {}
        if (auth['scope.writePhotosAlbum'] === true) {
          resolve(true)
          return
        }
        if (auth['scope.writePhotosAlbum'] === false) {
          // 用户曾拒绝，只能引导去设置页手动打开
          openSettingGuide().then(resolve)
          return
        }
        wx.authorize({
          scope: 'scope.writePhotosAlbum',
          success: function () {
            resolve(true)
          },
          fail: function () {
            openSettingGuide().then(resolve)
          }
        })
      },
      fail: function () {
        resolve(false)
      }
    })
  })
}

/** 引导用户前往设置页开启权限 */
function openSettingGuide () {
  return dialog
    .confirm({
      title: '需要相册权限',
      content: '保存图片需要你授权「添加到相册」，是否前往设置开启？',
      confirmText: '去设置'
    })
    .then(function (yes) {
      if (!yes) return false
      return new Promise(function (resolve) {
        wx.openSetting({
          success: function (res) {
            resolve(!!(res.authSetting && res.authSetting['scope.writePhotosAlbum']))
          },
          fail: function () {
            resolve(false)
          }
        })
      })
    })
}

/* ============================ 上传（后端转换模式下使用） ============================ */

/**
 * 上传文件到指定地址（Python/自建服务模式，预留）
 * @param {Object} opts { url, filePath, name, formData, header, onProgress, timeout }
 * @returns {Promise<{statusCode:Number, data:String}>}
 */
function uploadFile (opts) {
  const options = opts || {}
  return new Promise(function (resolve, reject) {
    const task = wx.uploadFile({
      url: options.url,
      filePath: options.filePath,
      name: options.name || 'file',
      formData: options.formData || {},
      header: options.header || {},
      timeout: options.timeout || config.backend.timeout,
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
        report({ progress: res.progress || 0, sentBytes: res.totalBytesSent, totalBytes: res.totalBytesExpectedToSend })
      })
    }
  })
}

/**
 * 下载网络文件到本地临时路径（后端转换结果下载）
 * @param {String} url
 * @param {Object} [opts] { onProgress, timeout, header }
 * @returns {Promise<{tempFilePath:String, statusCode:Number}>}
 */
function downloadFile (url, opts) {
  const options = opts || {}
  return new Promise(function (resolve, reject) {
    const task = wx.downloadFile({
      url: url,
      header: options.header || {},
      timeout: options.timeout || config.backend.timeout,
      success: function (res) {
        if (res.statusCode === 200) {
          resolve(res)
        } else {
          reject(new Error('下载失败，状态码：' + res.statusCode))
        }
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
        report({ progress: res.progress || 0, receivedBytes: res.totalBytesWritten, totalBytes: res.totalBytesExpectedToWrite })
      })
    }
  })
}

/**
 * 把二进制数据写入本地文件（纯 JS 编码出 BMP / ICO 时使用）
 * @param {String} filePath 目标路径（建议放在 wx.env.USER_DATA_PATH 下）
 * @param {ArrayBuffer} arrayBuffer
 * @returns {Promise<String>} 写入后的路径
 */
function writeFile (filePath, arrayBuffer) {
  return new Promise(function (resolve, reject) {
    try {
      wx.getFileSystemManager().writeFile({
        filePath: filePath,
        data: arrayBuffer,
        success: function () {
          resolve(filePath)
        },
        fail: function (err) {
          reject(err)
        }
      })
    } catch (err) {
      reject(err)
    }
  })
}

/**
 * 读取本地文件为 ArrayBuffer
 * @param {String} filePath
 * @returns {Promise<ArrayBuffer>}
 */
function readFile (filePath) {
  return new Promise(function (resolve, reject) {
    try {
      wx.getFileSystemManager().readFile({
        filePath: filePath,
        success: function (res) {
          resolve(res.data)
        },
        fail: function (err) {
          reject(err)
        }
      })
    } catch (err) {
      reject(err)
    }
  })
}

/**
 * 把文件转发到微信聊天（BMP / ICO 这类无法存相册的格式用它导出）
 * @param {String} filePath
 * @param {String} fileName 例如 'converted.bmp'
 * @returns {Promise<Boolean>} 用户是否完成了转发
 */
function shareFile (filePath, fileName) {
  return new Promise(function (resolve) {
    if (typeof wx.shareFileMessage !== 'function') {
      dialog.toast('当前微信版本不支持转发文件，请升级微信')
      resolve(false)
      return
    }
    wx.shareFileMessage({
      filePath: filePath,
      fileName: fileName || util.getFileName(filePath),
      success: function () {
        resolve(true)
      },
      fail: function (err) {
        const msg = String((err && err.errMsg) || '')
        if (msg.indexOf('cancel') === -1) {
          util.warn('[file] 转发文件失败', err)
          dialog.toast('转发失败，请重试')
        }
        resolve(false)
      }
    })
  })
}

module.exports = {
  chooseImage: chooseImage,
  normalizeFile: normalizeFile,
  validateImage: validateImage,
  getImageInfo: getImageInfo,
  getFileSize: getFileSize,
  previewImage: previewImage,
  saveImageToAlbum: saveImageToAlbum,
  ensureAlbumAuth: ensureAlbumAuth,
  openSettingGuide: openSettingGuide,
  uploadFile: uploadFile,
  downloadFile: downloadFile,
  writeFile: writeFile,
  readFile: readFile,
  shareFile: shareFile,
  formatBytes: util.formatBytes
}

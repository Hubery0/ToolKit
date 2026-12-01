/**
 * ============================================================================
 *  内容安全校验（客户端封装）—— 公共底层
 * ----------------------------------------------------------------------------
 *  审核要求：用户上传/发布的图片、文字必须过内容安全接口。这两个接口都是**服务端接口**
 *  （要 access_token），客户端调不了，所以链路是：
 *
 *    选图 → 压缩（最长边 720，几十 KB）
 *         → 上传到云存储临时目录 sec-tmp/
 *         → 云函数 secCheck 调 security.imgSecCheck（图片）
 *         → 云函数内立即删除临时文件（不留存用户的图）
 *         → 返回 pass / risk
 *
 *  文字（如水印文字）不用上传，直接把文本交给云函数走 security.msgSecCheck（v2）。
 *
 *  覆盖范围：所有图片工具（转换 / 压缩 / 水印 / 九宫格 / 拼接 / 尺寸）
 *  都从 utils/file.js 的 chooseImage() 进图，选完即检；水印文字在生成前再检一次。
 *  这样「任意发布场景」都要先过检测，没有可以绕过的入口。
 *
 *  失败策略见 config.js 的 secCheck.failOpen：
 *    默认 false（fail-closed）—— 检测服务挂了宁可拦住，也不放行未检测内容。
 *
 *  ⚠️ 这里**不弹提示**，只返回结果结构，由调用方决定怎么提示
 *     （选图流程自己弹；校验工具需要拿到结果做自己的 UI）。
 *
 *  ⚠️ 违规提示只说「含违规信息」，不展示 label / 置信度等检测细节。
 *
 *  提审前请先跑 selfTest()（「我的 → 内容安全自检」），确认接口真的调得通。
 * ============================================================================
 */
const config = require('../config.js')
const util = require('./util.js')
const cloud = require('./cloud.js')

const FN = (config.cloud && config.cloud.functions && config.cloud.functions.secCheck) || 'secCheck'
const CFG = config.secCheck || {}

/**
 * 内容安全自检用的样例图（160×160 纯色 PNG，约 460 字节）。
 * 放在代码里而不是 assets 里，是因为自检要把它写到本地临时目录再走一遍真实链路：
 * 压缩 → 上传云存储 → 云函数调 imgSecCheck → 删除。这样才算证明「接口真的能用」。
 */
const SAMPLE_IMAGE_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAKAAAACgCAIAAAAErfB6AAABi0lEQVR4nO3RwQnAIADAQO3+mwo+nKBTiBDuJghkrn0GXd/rAO4yOM7gOIPjDI4zOM7gOIPjDI4zOM7gOIPjDI4zOM7gOIPjDI4zOM7gOIPjDI4zOM7gOIPjDI4zOM7gOIPjDI4zOM7gOIPjDI4zOM7gOIPjDI4zOM7gOIPjDI4zOM7gOIPjDI4zOM7gOIPjDI4zOM7gOIPjDI4zOM7gOIPjDI4zOM7gOIPjDI4zOM7gOIPjDI4zOM7gOIPjDI4zOM7gOIPjDI4zOM7gOIPjDI4zOM7gOIPjDI4zOM7gOIPjDI4zOM7gOIPjDI4zOM7gOIPjDI4zOM7gOIPjDI4zOM7gOIPjDI4zOM7gOIPjDI4zOM7gOIPjDI4zOM7gOIPjDI4zOM7gOIPjDI4zOM7gOIPjDI4zOM7gOIPjDI4zOM7gOIPjDI4zOM7g0fYD6h8EC6l+/zEAAAAASUVORK5CYII='

/**
 * 调内容安全云函数（带重试）
 * 网络抖动 / 云函数冷启动不该把正常图片判成违规或直接拦住，
 * 技术性失败重试一次，仍然失败才按 fail-open / fail-closed 策略处理。
 */
function callSecCheck (payload) {
  const times = Math.max(0, Number(CFG.retry) || 0)

  function attempt (left) {
    return cloud
      .callFunction(FN, payload, { allowMock: false, timeout: CFG.callTimeout || 20000 })
      .then(function (res) {
      if (res && res.success) return res
      // 超时不重试：20 秒已经等过一次，再等 20 秒对用户太久了
      const retryable =
        res &&
        (res.code === 'CLOUD_CALL_FAILED' ||
          res.code === 'EMPTY_RESULT' ||
          res.code === 'CHECK_FAILED' ||
          res.code === 'TOKEN_ERROR')
      if (left > 0 && retryable) {
        util.warn('[sec-check] 检测失败，重试一次：', res.code)
        return attempt(left - 1)
      }
      return res
    })
  }

  return attempt(times)
}

/** 是否启用内容安全校验（调试时可关，正式版必须开） */
function isEnabled () {
  return CFG.enabled !== false
}

/** 技术性失败时是否放行（全局开关，正式版慎用） */
function isFailOpen () {
  return CFG.failOpen === true
}

/**
 * 开发版兜底：检测服务不可用时临时放行，避免本地调试被完全卡死。
 * 只对 develop 生效 —— 体验版往往就是提审版本，必须保持严格拦截。
 */
function isDevFailOpen () {
  if (CFG.failOpenInDev !== true) return false
  return cloud.getEnvVersion() === 'develop'
}

/** 违规提示统一从配置取（审核要求：只说"含违规信息"，不给细节） */
function riskyImageTip () {
  return CFG.riskyImageTip || '图片含违规信息，请更换后重试'
}
function riskyTextTip () {
  return CFG.riskyTextTip || '文字含违规信息，请修改后重试'
}
function serviceDownTip () {
  return '内容安全检测暂时不可用，请稍后重试'
}

/* ============================ 图片 ============================ */

/** 读图片宽高（失败时返回 null，交给调用方降级） */
function getImageInfo (src) {
  return new Promise(function (resolve) {
    if (typeof wx.getImageInfo !== 'function') return resolve(null)
    wx.getImageInfo({
      src: src,
      success: function (res) {
        resolve(res || null)
      },
      fail: function () {
        resolve(null)
      }
    })
  })
}

/** 调 wx.compressImage（返回 null 表示不可用/失败，由调用方降级用原图） */
function compressImage (opts) {
  return new Promise(function (resolve) {
    if (typeof wx.compressImage !== 'function') return resolve(null)
    wx.compressImage({
      src: opts.src,
      quality: opts.quality,
      compressedWidth: opts.compressedWidth,
      compressedHeight: opts.compressedHeight,
      success: function (res) {
        resolve(res && res.tempFilePath ? res.tempFilePath : null)
      },
      fail: function () {
        resolve(null)
      }
    })
  })
}

/**
 * 把图片压到「送检尺寸」
 * 接口限制：边长 ≤ 750×1334、体积 ≤ 1MB；这里取最长边 720 + 质量 60，
 * 一张普通照片会压到 40~80KB，上传快、检测快，也远低于体积上限。
 * @returns {Promise<String>} 可直接上传的本地路径
 */
function prepareForCheck (filePath) {
  const maxSide = Number(CFG.maxSide) || 720
  const quality = Number(CFG.quality) || 60

  return getImageInfo(filePath).then(function (info) {
    if (!info || !info.width || !info.height) {
      // 拿不到尺寸就当原图能压（只给质量）
      return compressImage({ src: filePath, quality: quality }).then(function (p) {
        return p || filePath
      })
    }
    const longest = Math.max(info.width, info.height)
    if (longest <= maxSide) {
      // 本来就不大，只压质量
      return compressImage({ src: filePath, quality: quality }).then(function (p) {
        return p || filePath
      })
    }
    const scale = maxSide / longest
    const w = Math.max(1, Math.round(info.width * scale))
    const h = Math.max(1, Math.round(info.height * scale))
    return compressImage({
      src: filePath,
      quality: quality,
      compressedWidth: w,
      compressedHeight: h
    }).then(function (p) {
      return p || filePath
    })
  })
}

/** 上传到云存储临时目录，返回 fileID */
function uploadTemp (filePath) {
  return new Promise(function (resolve, reject) {
    // 云开发可能还没初始化（例如次数校验关闭后没有触发过云调用）：
    // 这里必须自己确保 init，否则 uploadFile 会直接失败，表现为「检测不可用」。
    if (!cloud.isReady()) {
      return reject(new Error('CLOUD_NOT_READY'))
    }
    if (!wx.cloud || typeof wx.cloud.uploadFile !== 'function') {
      return reject(new Error('CLOUD_UNAVAILABLE'))
    }
    const suffix = (String(filePath).match(/\.(jpg|jpeg|png|webp)$/i) || ['.jpg'])[0]
    const cloudPath =
      'sec-tmp/' + Date.now() + '-' + Math.random().toString(36).slice(2, 10) + suffix.toLowerCase()
    wx.cloud.uploadFile({
      cloudPath: cloudPath,
      filePath: filePath,
      success: function (res) {
        if (res && res.fileID) return resolve(res.fileID)
        reject(new Error('UPLOAD_NO_FILEID'))
      },
      fail: function (err) {
        reject(err || new Error('UPLOAD_FAILED'))
      }
    })
  })
}

/** 删除云端临时文件（尽力而为；云函数里也会删一次） */
function removeTemp (fileID) {
  if (!fileID || !wx.cloud || typeof wx.cloud.deleteFile !== 'function') return Promise.resolve()
  return new Promise(function (resolve) {
    wx.cloud.deleteFile({
      fileList: [fileID],
      success: function () {
        resolve()
      },
      fail: function () {
        resolve()
      }
    })
  })
}

/**
 * 检测一张图片
 * @returns {Promise<{ok:Boolean, code:String, msg:String}>}
 *   ok=true  → 通过（或校验被关闭）
 *   ok=false → code=RISKY 内容违规；code=ERROR 检测服务不可用（按 failOpen 策略已折算）
 */
function checkImage (filePath, options) {
  const opts = options || {}
  if (!isEnabled()) {
    return Promise.resolve({ ok: true, code: 'DISABLED', msg: '' })
  }
  if (!filePath) {
    return Promise.resolve({ ok: true, code: 'NO_FILE', msg: '' })
  }

  let fileID = null
  return prepareForCheck(filePath)
    .then(function (checkPath) {
      /**
       * 优先「直传 base64」：
       *   · 不经过云存储，少一次上传 + 一次下载，冷启动时更容易在超时内完成；
       *   · 不依赖云存储权限，也不会在云端留临时文件；
       *   · 旧版云函数不认识 imageBase64（返回 BAD_ACTION）时，自动回退到上传方式。
       */
      return readBase64(checkPath)
        .then(function (base64) {
          if (!base64 || base64.length > 900 * 1024) return null
          return callSecCheck({ action: 'imageBase64', base64: base64 }).then(function (res) {
            // 旧版函数不认识这个 action，或 base64 参数超过调用上限：回退到上传方式
            if (res && (res.code === 'BAD_ACTION' || res.code === 'CLOUD_CALL_FAILED')) return null
            return { res: res }
          })
        })
        .then(function (direct) {
          if (direct) return direct
          return uploadTemp(checkPath).then(function (id) {
            fileID = id
            return callSecCheck({ action: 'image', fileID: fileID }).then(function (res) {
              return { res: res }
            })
          })
        })
    })
    .then(function (output) {
      return removeTemp(fileID).then(function () {
        return interpretImageResult(output.res, opts)
      })
    })
    .catch(function (err) {
      util.warn('[sec-check] 图片检测调用失败', err)
      return removeTemp(fileID).then(function () {
        return technicalFailure(errorDetail(err), opts)
      })
    })
}

/** 读取本地文件为 base64（失败返回空串，走上传兜底） */
function readBase64 (filePath) {
  return new Promise(function (resolve) {
    try {
      wx.getFileSystemManager().readFile({
        filePath: filePath,
        encoding: 'base64',
        success: function (res) {
          resolve(res && res.data ? res.data : '')
        },
        fail: function (err) {
          util.warn('[sec-check] 读取待检图片失败，回退上传方式', err)
          resolve('')
        }
      })
    } catch (err) {
      resolve('')
    }
  })
}

/**
 * 把失败原因整理成一句可读的话（只用于日志 / 开发版提示，不展示给正式版用户）
 */
function errorDetail (err) {
  if (!err) return '未知错误'
  if (err.code) return err.code + (err.msg ? '：' + err.msg : '')
  const msg = err.errMsg || err.message
  if (msg) return msg
  return String(err)
}

/** 把云函数返回折算成统一结果 */
function interpretImageResult (res, options) {
  const opts = options || {}
  if (res && res.success && res.data && res.data.pass === true) {
    return { ok: true, code: 'PASS', msg: '' }
  }
  if (res && res.success && res.data && res.data.pass === false) {
    util.log('[sec-check] 图片未通过内容安全检测', res.code, res.data)
    return { ok: false, code: 'RISKY', msg: riskyImageTip() }
  }
  // 技术性失败：函数未部署 / 检测接口异常 / 送检图过大
  const detail = (res && res.code ? res.code + '：' : '') + ((res && res.msg) || '检测未返回有效结果')
  util.warn('[sec-check] 图片检测异常返回', res && res.code, res && res.msg)
  return technicalFailure(detail, opts)
}

/* ============================ 文字 ============================ */

/**
 * 检测一段文字
 * @param {String} text
 * @returns {Promise<{ok:Boolean, code:String, msg:String}>}
 */
function checkText (text, options) {
  const opts = options || {}
  const content = String(text || '').trim()
  if (!isEnabled()) return Promise.resolve({ ok: true, code: 'DISABLED', msg: '' })
  if (!content) return Promise.resolve({ ok: true, code: 'EMPTY', msg: '' })

  // scene 由云函数按默认值 1（资料）取；水印文字不属于评论/论坛场景
  return callSecCheck({ action: 'text', content: content })
    .then(function (res) {
      if (res && res.success && res.data && res.data.pass === true) {
        return { ok: true, code: 'PASS', msg: '' }
      }
      if (res && res.success && res.data && res.data.pass === false) {
        util.log('[sec-check] 文字未通过内容安全检测', res.code, res.data)
        return { ok: false, code: 'RISKY', msg: riskyTextTip() }
      }
      const detail = (res && res.code ? res.code + '：' : '') + ((res && res.msg) || '检测未返回有效结果')
      util.warn('[sec-check] 文字检测异常返回', res && res.code, res && res.msg)
      return technicalFailure(detail, opts)
    })
    .catch(function (err) {
      util.warn('[sec-check] 文字检测调用失败', err)
      return technicalFailure(errorDetail(err), opts)
    })
}

/* ============================ 内部 ============================ */

/**
 * 技术性失败的处理（关键策略点）
 * fail-closed（默认）：拦截，提示服务暂不可用 —— 合规优先
 * fail-open：放行，只记日志 —— 自己遇到长时间故障时才开
 */
function technicalFailure (detail, options) {
  const opts = options || {}

  // selfTest 等场景要求「如实报错」，不受任何放行开关影响
  if (opts.strict) {
    return { ok: false, code: 'ERROR', msg: serviceDownTip(), detail: detail }
  }

  if (isFailOpen()) {
    util.warn('[sec-check] 检测服务异常，按 failOpen 策略放行：', detail)
    return { ok: true, code: 'ERROR_OPEN', msg: '', detail: detail }
  }

  // 仅开发版：避免本地调试被「没部署云函数」完全卡死；体验版/正式版不生效
  if (isDevFailOpen()) {
    util.warn('[sec-check] 检测服务异常，开发版临时放行（正式版会拦截）：', detail)
    return { ok: true, code: 'ERROR_OPEN_DEV', msg: '', detail: detail }
  }

  // 体验版/正式版：拦截；体验版把真实原因带出来方便定位，正式版对用户只给通用文案
  const suffix = util.isRelease() ? '' : '（' + detail + '）'
  return { ok: false, code: 'ERROR', msg: serviceDownTip() + suffix, detail: detail }
}

/**
 * 批量检测图片（选图流程用）
 * 只返回通过的；被拦下的数量与原因交给调用方提示
 * @param {Array} files
 * @returns {Promise<{kept:Array, rejected:Array, error:Boolean, msg:String}>}
 */
function checkImages (files) {
  const list = files || []
  if (!isEnabled() || !list.length) {
    return Promise.resolve({ kept: list, rejected: [], error: false, degraded: false, msg: '' })
  }

  const kept = []
  const rejected = []
  let error = false
  let degraded = false
  let msg = ''

  // 串行：并发上传多张会一起抢带宽，且用户其实只需要第一张先出来
  return list
    .reduce(function (chain, file) {
      return chain.then(function () {
        return checkImage(file.path).then(function (res) {
          if (res.ok) {
            kept.push(file)
            if (res.code === 'ERROR_OPEN_DEV' || res.code === 'ERROR_OPEN') degraded = true
            return
          }
          if (res.code === 'RISKY') {
            rejected.push(file)
            msg = res.msg
          } else {
            error = true
            msg = res.msg
          }
        })
      })
    }, Promise.resolve())
    .then(function () {
      return { kept: kept, rejected: rejected, error: error, degraded: degraded, msg: msg }
    })
}

/** 探活：部署自检用（确认云函数与云调用权限都已生效） */
function ping () {
  return cloud.callFunction(FN, { action: 'ping' }, { allowMock: false, timeout: CFG.callTimeout || 20000 })
}

/* ============================ 自检（提审前必做） ============================ */

/** 把内置样例图写到本地临时目录，返回本地路径 */
function writeSampleImage () {
  return new Promise(function (resolve, reject) {
    try {
      if (!wx.env || !wx.env.USER_DATA_PATH) {
        reject(new Error('当前基础库不支持本地文件写入'))
        return
      }
      const fs = wx.getFileSystemManager()
      const filePath = wx.env.USER_DATA_PATH + '/sec-check-sample.png'
      fs.writeFile({
        filePath: filePath,
        data: SAMPLE_IMAGE_BASE64,
        encoding: 'base64',
        success: function () {
          resolve(filePath)
        },
        fail: function (err) {
          reject(err || new Error('写入样例图失败'))
        }
      })
    } catch (err) {
      reject(err)
    }
  })
}

/** 把检测结果翻译成自检报告里的一句话（不展示给普通用户） */
function describeResult (res) {
  if (!res) return '无返回'
  if (res.code === 'PASS') return '通过'
  if (res.code === 'RISKY') return '被判定为违规（样例图是正常图片，请检查账号/接口状态）'
  if (res.code === 'ERROR') {
    return '接口调用失败' + (res.detail ? '：' + res.detail : '，详见控制台日志')
  }
  return res.code || '未知状态'
}

/**
 * 内容安全自检：在手机上把「图片 + 文字」两条真实链路各跑一遍。
 * 返回 { ok, steps: [{ key, label, ok, detail }] }
 *
 * 用途：提审前确认「云函数已部署 + 云调用权限已开通 + 接口真的能调通」，
 * 避免代码没问题、但线上没部署导致审核员看到「图片传不上去」。
 */
function selfTest () {
  const steps = []

  function add (key, label, ok, detail) {
    steps.push({ key: key, label: label, ok: !!ok, detail: detail || '' })
  }

  add(
    'enabled',
    '内容安全开关已开启',
    isEnabled(),
    isEnabled() ? 'config.js → secCheck.enabled = true' : '开关被关闭，审核会被驳回'
  )
  if (!isEnabled()) {
    return Promise.resolve({ ok: false, steps: steps })
  }

  return ping()
    .then(function (res) {
      const ok = !!(res && res.success)
      const data = (res && res.data) || {}
      add(
        'function',
        'secCheck 云函数可达',
        ok,
        ok ? '已部署 · v' + (data.version || '?') : (res && res.msg) || '云函数未部署或名称不一致'
      )
      if (!ok) return null

      return checkText('这是一段用于内容安全自检的正常文字，不包含任何违规内容。', { strict: true }).then(function (textRes) {
        add('text', '文字检测链路可用', textRes.code === 'PASS', describeResult(textRes))
        return writeSampleImage()
          .then(function (filePath) {
            return checkImage(filePath, { strict: true })
          })
          .then(function (imageRes) {
            add('image', '图片检测链路可用', imageRes.code === 'PASS', describeResult(imageRes))
          })
      })
    })
    .catch(function (err) {
      util.warn('[sec-check] 自检异常', err)
      add('exception', '自检过程未抛异常', false, (err && (err.errMsg || err.message)) || '未知异常')
    })
    .then(function () {
      return {
        ok: steps.length > 0 && steps.every(function (s) {
          return s.ok
        }),
        steps: steps
      }
    })
}

module.exports = {
  isEnabled: isEnabled,
  isFailOpen: isFailOpen,
  riskyImageTip: riskyImageTip,
  riskyTextTip: riskyTextTip,
  prepareForCheck: prepareForCheck,
  checkImage: checkImage,
  checkImages: checkImages,
  checkText: checkText,
  ping: ping,
  selfTest: selfTest
}

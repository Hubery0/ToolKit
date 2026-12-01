/**
 * ============================================================================
 *  内容安全校验云函数（审核强制要求）
 * ----------------------------------------------------------------------------
 *  为什么必须是云函数：
 *    security.msgSecCheck / security.imgSecCheck 都是**服务端接口**（要 access_token），
 *    小程序端没有权限调用。云开发里用「云调用」直接调，不用自己维护 token。
 *
 *  支持的动作用途：
 *    ping   —— 探活（部署自检 / 内容安全自检用）
 *    image  —— 图片违规检测（入参 fileID；客户端已压缩并上传到云存储临时目录）
 *    text   —— 文字违规检测（入参 content；例如水印文字）
 *
 *  返回值统一结构：{ success, code, msg, data }
 *    data.pass = true   内容正常
 *    data.pass = false  内容违规
 *
 *  ⚠️ 审核要求：返回给用户的提示**只说「内容含违规信息」**，
 *     不要把 label / 置信度 / 命中的策略（色情、暴恐等）回传或展示，
 *     这些细节只写云函数日志，便于自己排查。
 *
 *  ⚠️ 图片检测接口限制：边长 ≤ 750×1334、体积 ≤ 1MB。
 *     客户端（utils/sec-check.js）会先压缩到最长边 720、质量 60 再上传，
 *     所以正常不会触发这两个限制。
 * ============================================================================
 */
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

const VERSION = '1.2.0'

/** 文本接口上限 2500 字 */
const MAX_TEXT_LENGTH = 2500
/** 图片接口上限 1MB */
const MAX_IMAGE_BYTES = 1024 * 1024

/** 违规错误码（v1 风格：违规直接抛 87014） */
const ERR_RISKY = 87014

/**
 * 错误码 → 内部故障类型（只用于日志与自检，不展示给用户）
 */
function mapErrorCode (err) {
  const code = Number((err && err.errCode) || 0)
  if (code === 45009) return 'QUOTA_LIMIT' // 接口调用超过限额
  if (code === 48001 || code === -604101) return 'API_UNAUTHORIZED' // 接口未授权 / 云调用权限未声明
  if (code === 40001 || code === 42001 || code === 40014) return 'TOKEN_ERROR' // access_token 异常
  if (code === 40004) return 'MEDIA_INVALID' // 媒体文件无效
  return 'CHECK_FAILED'
}

/** 是否属于「内容违规」 */
function isRiskyError (err) {
  if (!err) return false
  const code = Number(err.errCode || 0)
  if (code === ERR_RISKY) return true
  const msg = String(err.errMsg || err.message || '')
  if (msg.indexOf(String(ERR_RISKY)) > -1) return true
  const result = err.result || (err.data && err.data.result)
  return !!(result && (result.suggest === 'risky' || result.suggest === 'review'))
}

/**
 * 由图片二进制头判断真实 MIME。
 * 之前固定传 image/jpeg，用户选 PNG / WEBP 时会被接口当成坏图，
 * 结果就是「检测失败 → fail-closed 拦截」，正常图片也用不了。
 */
function detectContentType (buffer) {
  if (!buffer || !buffer.length) return 'image/jpeg'
  const b0 = buffer[0]
  const b1 = buffer[1]
  if (b0 === 0xff && b1 === 0xd8) return 'image/jpeg'
  if (b0 === 0x89 && b1 === 0x50) return 'image/png'
  if (b0 === 0x47 && b1 === 0x49) return 'image/gif'
  if (
    buffer.length > 12 &&
    buffer.slice(0, 4).toString('ascii') === 'RIFF' &&
    buffer.slice(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp'
  }
  return 'image/jpeg'
}

/**
 * 文字检测（msgSecCheck v2）
 * v2 不再用「抛错表示违规」，而是返回 result.suggest：pass / review / risky。
 * 老的基础库/账号可能仍走 v1（违规时抛 errCode 87014），两种都要处理。
 * @param {Object} event { content, scene }
 */
async function checkText (event) {
  const content = String(event.content || '').trim().slice(0, MAX_TEXT_LENGTH)
  if (!content) {
    return { success: true, code: 'EMPTY', msg: '空内容无需检测', data: { pass: true } }
  }

  const scene = Number(event.scene) || 1 // 1资料 2评论 3论坛 4社交日志
  const wxContext = cloud.getWXContext()
  const openid = wxContext && wxContext.OPENID

  try {
    const res = await cloud.openapi.security.msgSecCheck({
      content: content,
      version: 2,
      scene: scene,
      openid: openid
    })
    const result = (res && res.result) || {}
    const suggest = result.suggest

    // v2 正常返回：suggest = pass / review / risky
    if (suggest === 'pass') {
      return { success: true, code: 'PASS', msg: '', data: { pass: true } }
    }
    // review 同样按违规处理（审核口径：宁可拦下）
    console.log('[secCheck] 文字命中风险', { suggest: suggest, label: result.label })
    return { success: true, code: 'RISKY_TEXT', msg: '内容含违规信息', data: { pass: false } }
  } catch (err) {
    if (isRiskyError(err)) {
      console.log('[secCheck] 文字违规（v1 风格）', err && err.errCode)
      return { success: true, code: 'RISKY_TEXT', msg: '内容含违规信息', data: { pass: false } }
    }
    const failure = mapErrorCode(err)
    console.error('[secCheck] 文字检测失败', failure, err && (err.errMsg || err.message))
    return {
      success: false,
      code: failure,
      msg: '内容安全检测失败',
      data: { error: Number((err && err.errCode) || -1) }
    }
  }
}

/**
 * 对一段图片二进制做内容安全检测
 * 图片违规时接口抛 errCode 87014；正常返回即通过。
 * @param {Buffer} buffer
 */
async function runImageCheck (buffer) {
  if (!buffer || !buffer.length) {
    return { success: false, code: 'EMPTY_FILE', msg: '待检测图片为空', data: {} }
  }
  // 接口限制 1MB，超了直接判失败（客户端已压缩，正常不会到这一步）
  if (buffer.length > MAX_IMAGE_BYTES) {
    return {
      success: false,
      code: 'FILE_TOO_LARGE',
      msg: '送检图片超过 1MB',
      data: { size: buffer.length }
    }
  }

  const contentType = detectContentType(buffer)

  try {
    await cloud.openapi.security.imgSecCheck({
      media: {
        contentType: contentType,
        value: buffer
      }
    })
    return { success: true, code: 'PASS', msg: '', data: { pass: true } }
  } catch (err) {
    if (isRiskyError(err)) {
      console.log('[secCheck] 图片违规', err && err.errCode)
      return { success: true, code: 'RISKY_IMAGE', msg: '内容含违规信息', data: { pass: false } }
    }
    const failure = mapErrorCode(err)
    console.error('[secCheck] 图片检测失败', failure, err && (err.errMsg || err.message))
    return {
      success: false,
      code: failure,
      msg: '内容安全检测失败',
      data: { error: Number((err && err.errCode) || -1) }
    }
  }
}

/**
 * 图片检测（上传方式，兼容旧客户端）
 * @param {Object} event { fileID }
 */
async function checkImage (event) {
  const fileID = event.fileID
  if (!fileID) {
    return { success: false, code: 'NO_FILE', msg: '缺少图片 fileID', data: {} }
  }

  let buffer = null
  try {
    const file = await cloud.downloadFile({ fileID: fileID })
    buffer = file && file.fileContent
  } catch (err) {
    console.error('[secCheck] 读取待检测图片失败', err && (err.errMsg || err.message))
    return { success: false, code: 'DOWNLOAD_FAILED', msg: '读取待检测图片失败', data: {} }
  }

  try {
    return await runImageCheck(buffer)
  } finally {
    // 无论检测成功失败，都清掉云端临时文件
    try {
      await cloud.deleteFile({ fileList: [fileID] })
    } catch (e) {
      console.warn('[secCheck] 删除临时文件失败', fileID, e && e.errMsg)
    }
  }
}

/**
 * 图片检测（直传方式，推荐）
 * 客户端把压缩后的图片转成 base64 直接放进云函数参数：
 *   · 不经过云存储，少一次上传 + 一次下载；
 *   · 不依赖云存储权限，也不会在云端留临时文件。
 * @param {Object} event { base64 }
 */
async function checkImageBase64 (event) {
  const base64 = String(event.base64 || '')
  if (!base64) {
    return { success: false, code: 'NO_FILE', msg: '缺少图片内容', data: {} }
  }

  let buffer = null
  try {
    buffer = Buffer.from(base64, 'base64')
  } catch (err) {
    return { success: false, code: 'DECODE_FAILED', msg: '图片内容解码失败', data: {} }
  }

  return runImageCheck(buffer)
}

exports.main = async function (event) {
  const action = (event && event.action) || 'ping'

  if (action === 'ping') {
    return {
      success: true,
      code: 'PONG',
      msg: '',
      data: {
        version: VERSION,
        scene: 'secCheck',
        apis: {
          text: 'security.msgSecCheck',
          image: 'security.imgSecCheck'
        },
        images: {
          upload: true,
          base64: true
        },
        limit: {
          maxTextLength: MAX_TEXT_LENGTH,
          maxImageBytes: MAX_IMAGE_BYTES
        }
      }
    }
  }
  if (action === 'text') return checkText(event)
  if (action === 'image') return checkImage(event)
  if (action === 'imageBase64') return checkImageBase64(event)

  return { success: false, code: 'BAD_ACTION', msg: '未知操作：' + action, data: {} }
}

// 便于本地自测（不影响云函数运行）
exports.__test = { checkText, checkImage, detectContentType, VERSION }

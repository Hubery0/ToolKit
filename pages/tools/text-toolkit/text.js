/**
 * ============================================================================
 *  文本工具箱引擎（纯 JS）
 * ----------------------------------------------------------------------------
 *  JSON 格式化/压缩、时间戳与日期互转、Base64、URL 编解码、文本统计。
 *  所有逻辑不碰 wx API，可在 Node 里直接自测。
 * ============================================================================
 */

/* ============================ JSON ============================ */

function formatJson (text, pretty) {
  const input = String(text || '').trim()
  if (!input) return { ok: false, msg: '请先粘贴 JSON' }
  try {
    const parsed = JSON.parse(input)
    return {
      ok: true,
      value: pretty ? JSON.stringify(parsed, null, 2) : JSON.stringify(parsed)
    }
  } catch (err) {
    return { ok: false, msg: 'JSON 格式有误：' + (err && err.message ? err.message : '解析失败') }
  }
}

/* ============================ 时间戳 ============================ */

function pad2 (n) {
  return n < 10 ? '0' + n : String(n)
}

function formatLocal (date) {
  return (
    date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate()) +
    ' ' + pad2(date.getHours()) + ':' + pad2(date.getMinutes()) + ':' + pad2(date.getSeconds())
  )
}

const WEEKDAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六']

/**
 * 时间戳 → 日期
 * @param {String|Number} input
 * @param {String} unit 's' | 'ms'
 */
function timestampToDate (input, unit) {
  const raw = String(input === undefined || input === null ? '' : input).trim()
  if (!/^-?\d+$/.test(raw)) return { ok: false, msg: '请输入整数时间戳' }

  const n = Number(raw)
  const ms = unit === 'ms' ? n : n * 1000
  const date = new Date(ms)
  if (isNaN(date.getTime())) return { ok: false, msg: '时间戳超出可解析范围' }

  return {
    ok: true,
    ms: ms,
    seconds: Math.floor(ms / 1000),
    local: formatLocal(date),
    weekday: WEEKDAYS[date.getDay()],
    iso: date.toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, ' UTC'),
    relative: relativeText(ms)
  }
}

/** 日期字符串 → 时间戳 */
function dateToTimestamp (input, unit) {
  const raw = String(input || '').trim()
  if (!raw) return { ok: false, msg: '请输入日期时间，如 2025-01-01 12:00:00' }

  // iOS 对 'YYYY-MM-DD HH:mm:ss' 支持不好，换成 '/' 分隔
  const normalized = raw.replace(/-/g, '/')
  const date = new Date(normalized)
  if (isNaN(date.getTime())) return { ok: false, msg: '日期格式无法识别' }

  const ms = date.getTime()
  return {
    ok: true,
    ms: ms,
    seconds: Math.floor(ms / 1000),
    unit: unit || 's',
    local: formatLocal(date)
  }
}

function relativeText (ms) {
  const diff = Date.now() - ms
  const abs = Math.abs(diff)
  const suffix = diff >= 0 ? '前' : '后'
  if (abs < 60 * 1000) return Math.round(abs / 1000) + ' 秒' + suffix
  if (abs < 60 * 60 * 1000) return Math.round(abs / 60000) + ' 分钟' + suffix
  if (abs < 24 * 60 * 60 * 1000) return Math.round(abs / 3600000) + ' 小时' + suffix
  return Math.round(abs / 86400000) + ' 天' + suffix
}

/* ============================ Base64（UTF-8） ============================ */

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

function utf8Bytes (str) {
  const bytes = []
  const text = String(str || '')
  for (let i = 0; i < text.length; i++) {
    let code = text.codePointAt(i)
    if (code > 0xffff) i++
    if (code < 0x80) bytes.push(code)
    else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f))
    } else if (code < 0x10000) {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f))
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      )
    }
  }
  return bytes
}

function bytesToUtf8 (bytes) {
  let out = ''
  for (let i = 0; i < bytes.length;) {
    const b = bytes[i++]
    if (b < 0x80) {
      out += String.fromCharCode(b)
    } else if (b < 0xe0) {
      const b2 = bytes[i++]
      out += String.fromCharCode(((b & 0x1f) << 6) | (b2 & 0x3f))
    } else if (b < 0xf0) {
      const b2 = bytes[i++]
      const b3 = bytes[i++]
      out += String.fromCharCode(((b & 0x0f) << 12) | ((b2 & 0x3f) << 6) | (b3 & 0x3f))
    } else {
      const b2 = bytes[i++]
      const b3 = bytes[i++]
      const b4 = bytes[i++]
      let code = ((b & 0x07) << 18) | ((b2 & 0x3f) << 12) | ((b3 & 0x3f) << 6) | (b4 & 0x3f)
      if (code > 0xffff) {
        code -= 0x10000
        out += String.fromCharCode(0xd800 + (code >> 10), 0xdc00 + (code & 0x3ff))
      } else {
        out += String.fromCharCode(code)
      }
    }
  }
  return out
}

function base64Encode (text) {
  const bytes = utf8Bytes(text)
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i]
    const b1 = bytes[i + 1]
    const b2 = bytes[i + 2]
    out += B64_CHARS[b0 >> 2]
    out += B64_CHARS[((b0 & 3) << 4) | ((b1 || 0) >> 4)]
    out += b1 === undefined ? '=' : B64_CHARS[((b1 & 15) << 2) | ((b2 || 0) >> 6)]
    out += b2 === undefined ? '=' : B64_CHARS[b2 & 63]
  }
  return out
}

function base64Decode (text) {
  const clean = String(text || '').replace(/[\s\r\n]/g, '')
  if (!clean) throw new Error('请先输入 Base64 内容')
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(clean) || clean.length % 4 === 1) {
    throw new Error('不是合法的 Base64')
  }

  let bits = 0
  let value = 0
  const bytes = []
  for (let i = 0; i < clean.length; i++) {
    const ch = clean.charAt(i)
    if (ch === '=') break
    const idx = B64_CHARS.indexOf(ch)
    if (idx < 0) throw new Error('包含非法字符：' + ch)
    value = (value << 6) | idx
    bits += 6
    if (bits >= 8) {
      bits -= 8
      bytes.push((value >> bits) & 0xff)
    }
  }
  return bytesToUtf8(bytes)
}

/* ============================ URL ============================ */

function urlEncode (text) {
  return encodeURIComponent(String(text || ''))
}

function urlDecode (text) {
  const raw = String(text || '')
  if (!raw) throw new Error('请先输入要解码的内容')
  try {
    return decodeURIComponent(raw)
  } catch (err) {
    throw new Error('不是合法的 URL 编码（可能含有未转义的 %）')
  }
}

/* ============================ 文本统计 ============================ */

function textStats (text) {
  const str = String(text || '')
  if (!str) {
    return { chars: 0, charsNoSpace: 0, lines: 0, cjk: 0, words: 0, bytes: 0 }
  }

  let chars = 0
  for (let i = 0; i < str.length; i++) {
    const code = str.codePointAt(i)
    if (code > 0xffff) i++
    chars++
  }

  const noSpace = str.replace(/\s/g, '')
  let charsNoSpace = 0
  for (let i = 0; i < noSpace.length; i++) {
    const code = noSpace.codePointAt(i)
    if (code > 0xffff) i++
    charsNoSpace++
  }

  const cjkMatches = str.match(/[\u3400-\u9fff]/g)
  const wordMatches = str.match(/[A-Za-z]+(?:['-][A-Za-z]+)*/g)

  return {
    chars: chars,
    charsNoSpace: charsNoSpace,
    lines: str.split(/\r\n|\r|\n/).length,
    cjk: cjkMatches ? cjkMatches.length : 0,
    words: wordMatches ? wordMatches.length : 0,
    bytes: utf8Bytes(str).length
  }
}

module.exports = {
  formatJson: formatJson,
  timestampToDate: timestampToDate,
  dateToTimestamp: dateToTimestamp,
  formatLocal: formatLocal,
  base64Encode: base64Encode,
  base64Decode: base64Decode,
  urlEncode: urlEncode,
  urlDecode: urlDecode,
  textStats: textStats
}

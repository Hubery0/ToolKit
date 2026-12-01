/**
 * ============================================================================
 *  EXIF 解析与元数据清除（纯 JS，不依赖第三方库）
 * ----------------------------------------------------------------------------
 *  支持：
 *    · JPEG：读取 APP1 Exif（相机、时间、曝光、GPS、方向等）
 *    · PNG ：读取 eXIf 块里的 Exif（部分手机截图/导出会带）
 *  清除：
 *    · JPEG 直接删掉 Exif / XMP 的 APP1 段，**像素数据原样保留**（不重新压缩）
 *    · PNG 直接删掉 eXIf 与 tEXt/iTXt/zTXt 块，**无损**
 *    · 其他格式由页面用 Canvas 重新编码兜底
 * ============================================================================
 */

const TAG_LABELS = {
  0x010f: '相机品牌',
  0x0110: '相机型号',
  0x0112: '方向',
  0x0131: '拍摄软件',
  0x0132: '修改时间',
  0x829a: '曝光时间',
  0x829d: '光圈',
  0x8827: 'ISO',
  0x9003: '拍摄时间',
  0x9004: '数字化时间',
  0x9209: '闪光灯',
  0x920a: '焦距',
  0xa002: '像素宽',
  0xa003: '像素高',
  0xa434: '镜头型号'
}

const ORIENTATION_TEXT = {
  1: '正常',
  2: '水平翻转',
  3: '旋转 180°',
  4: '垂直翻转',
  5: '顺时针 90° + 翻转',
  6: '顺时针 90°',
  7: '逆时针 90° + 翻转',
  8: '逆时针 90°'
}

const FLASH_TEXT = {
  0: '未使用',
  1: '使用',
  5: '使用（未检测到反光）',
  7: '使用（检测到反光）',
  9: '强制开启',
  16: '关闭',
  24: '自动',
  25: '自动（未闪光）'
}

const TYPE_SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 }

/* ============================ 基础读取 ============================ */

function readU16 (view, offset, little) {
  return view.getUint16(offset, little)
}

function readU32 (view, offset, little) {
  return view.getUint32(offset, little)
}

function bytesToAscii (bytes) {
  let out = ''
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] === 0) break
    out += String.fromCharCode(bytes[i])
  }
  return out
}

/** 读取 IFD 条目里的值 */
function readValue (view, entryOffset, tiffBase, little) {
  const type = readU16(view, entryOffset + 2, little)
  const count = readU32(view, entryOffset + 4, little)
  const unit = TYPE_SIZE[type]
  if (!unit || count < 0 || count > 100000) return null

  const total = unit * count
  const dataOffset = total <= 4 ? entryOffset + 8 : tiffBase + readU32(view, entryOffset + 8, little)
  if (dataOffset < 0 || dataOffset + total > view.byteLength) return null

  if (type === 2) return bytesToAscii(new Uint8Array(view.buffer, view.byteOffset + dataOffset, Math.min(total, 512)))
  if (type === 1 || type === 7) return new Uint8Array(view.buffer, view.byteOffset + dataOffset, total)

  const values = []
  for (let i = 0; i < count; i++) {
    const at = dataOffset + i * unit
    if (type === 3) values.push(readU16(view, at, little))
    else if (type === 4) values.push(readU32(view, at, little))
    else if (type === 9) values.push(view.getInt32(at, little))
    else if (type === 5) {
      const den = readU32(view, at + 4, little)
      values.push(den ? readU32(view, at, little) / den : 0)
    } else if (type === 10) {
      const den = view.getInt32(at + 4, little)
      values.push(den ? view.getInt32(at, little) / den : 0)
    }
  }
  return values
}

/** 读一个 IFD，把 tag → value 收进 out */
function readIfd (view, tiffBase, ifdOffset, little, out) {
  if (ifdOffset < 0 || ifdOffset + 2 > view.byteLength) return
  const count = readU16(view, ifdOffset, little)
  if (count < 0 || count > 512) return

  for (let i = 0; i < count; i++) {
    const entry = ifdOffset + 2 + i * 12
    if (entry + 12 > view.byteLength) break
    const tag = readU16(view, entry, little)
    const value = readValue(view, entry, tiffBase, little)
    if (value !== null && value !== undefined) out[tag] = value
  }
}

/* ============================ Exif 组装 ============================ */

function dmsToDecimal (dms) {
  if (!dms || !dms.length) return null
  const d = Number(dms[0]) || 0
  const m = Number(dms[1]) || 0
  const s = Number(dms[2]) || 0
  return d + m / 60 + s / 3600
}

/** RATIONAL 解析出来是数组，取第一个数；非数字返回 NaN */
function firstNumber (value) {
  let v = value
  if (Array.isArray(v)) v = v[0]
  const num = Number(v)
  return isFinite(num) ? num : NaN
}

/**
 * 曝光/光圈/焦距这类「一个分数」的标签：
 * 标准 EXIF 用 RATIONAL（已经算成小数，数组里只有 1 个数）；
 * 但少数 App 会写成 SHORT/LONG 的两个整数（分子、分母），这里兼容一下。
 */
function rationalNumber (value) {
  if (Array.isArray(value) && value.length === 2) {
    const a = Number(value[0])
    const b = Number(value[1])
    if (isFinite(a) && isFinite(b) && b !== 0) return a / b
  }
  return firstNumber(value)
}

function formatNumber (value, digits, suffix) {
  const num = firstNumber(value)
  if (!isFinite(num)) return ''
  const text = digits === 0 ? String(Math.round(num)) : num.toFixed(digits).replace(/\.?0+$/, '')
  return text + (suffix || '')
}

/** 把原始 tag 表整理成可展示的 [{ key, label, value }] */
function buildTagList (tags) {
  const rows = []
  const order = [0x010f, 0x0110, 0x9003, 0x0132, 0x0112, 0x829a, 0x829d, 0x8827, 0x920a, 0x9209, 0xa434, 0xa002, 0xa003]

  order.forEach(function (tag) {
    if (tags[tag] === undefined) return
    let value = tags[tag]
    if (tag === 0x0112) value = ORIENTATION_TEXT[Number(value)] || ('方向值 ' + value)
    else if (tag === 0x9209) value = FLASH_TEXT[Number(value)] || ('闪光灯值 ' + value)
    else if (tag === 0x829a) {
      const seconds = rationalNumber(value)
      value = seconds >= 1
        ? formatNumber(seconds, 1, ' 秒')
        : (isFinite(seconds) && seconds > 0 ? '1/' + Math.round(1 / seconds) + ' 秒' : '')
    }
    else if (tag === 0x829d) value = 'f/' + formatNumber(rationalNumber(value), 1)
    else if (tag === 0x8827) value = formatNumber(value, 0, '')
    else if (tag === 0x920a) value = formatNumber(rationalNumber(value), 1, ' mm')
    else if (tag === 0xa002 || tag === 0xa003) value = formatNumber(value, 0, ' px')
    else if (value instanceof Uint8Array) value = '（二进制 ' + value.length + ' 字节）'
    else if (Array.isArray(value)) value = value.join(', ')
    else value = String(value)

    rows.push({ key: String(tag), label: TAG_LABELS[tag] || ('标签 ' + tag), value: value })
  })
  return rows
}

function buildGps (tags) {
  const lat = dmsToDecimal(tags[0x0002])
  const lng = dmsToDecimal(tags[0x0004])
  if (lat === null || lng === null) return null

  const latRef = String(tags[0x0001] || 'N').toUpperCase()
  const lngRef = String(tags[0x0003] || 'E').toUpperCase()
  const latitude = latRef === 'S' ? -lat : lat
  const longitude = lngRef === 'W' ? -lng : lng
  const altitude = tags[0x0006] !== undefined ? Number(tags[0x0006]) : null
  const belowSea = Number(tags[0x0005]) === 1

  return {
    latitude: latitude,
    longitude: longitude,
    altitude: altitude === null ? null : (belowSea ? -altitude : altitude),
    text: Math.abs(latitude).toFixed(4) + '°' + latRef + ', ' + Math.abs(longitude).toFixed(4) + '°' + lngRef
  }
}

/** 解析 TIFF 结构的 Exif 数据 */
function parseTiff (view, base) {
  if (base + 8 > view.byteLength) return null
  const order = readU16(view, base, false)
  let little = false
  if (order === 0x4949) little = true
  else if (order === 0x4d4d) little = false
  else return null

  if (readU16(view, base + 2, little) !== 0x002a) return null
  const ifd0 = base + readU32(view, base + 4, little)
  if (ifd0 < base || ifd0 + 2 > view.byteLength) return null

  const tags = {}
  readIfd(view, base, ifd0, little, tags)

  if (tags[0x8769] !== undefined) {
    readIfd(view, base, base + Number(tags[0x8769]), little, tags)
  }

  let gps = null
  if (tags[0x8825] !== undefined) {
    const gpsTags = {}
    readIfd(view, base, base + Number(tags[0x8825]), little, gpsTags)
    gps = buildGps(gpsTags)
  }

  return { tags: buildTagList(tags), gps: gps }
}

/* ============================ JPEG / PNG 入口 ============================ */

/** 找 JPEG 的 APP1 Exif 段 */
function parseJpeg (view) {
  const len = view.byteLength
  let offset = 2

  while (offset + 4 <= len) {
    if (view.getUint8(offset) !== 0xff) {
      offset++
      continue
    }
    let marker = view.getUint8(offset + 1)
    // 跳过填充的 0xFF
    while (marker === 0xff && offset + 2 < len) {
      offset++
      marker = view.getUint8(offset + 1)
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2
      continue
    }
    if (marker === 0xd9 || marker === 0xda) break
    if (offset + 4 > len) break
    const size = view.getUint16(offset + 2)
    if (size < 2) break

    if (marker === 0xe1) {
      const start = offset + 4
      if (
        start + 6 <= len &&
        view.getUint32(start) === 0x45786966 &&
        view.getUint16(start + 4) === 0
      ) {
        const parsed = parseTiff(view, start + 6)
        return {
          hasExif: true,
          bytes: size + 2,
          tags: (parsed && parsed.tags) || [],
          gps: (parsed && parsed.gps) || null
        }
      }
    }
    offset += 2 + size
  }

  return { hasExif: false, bytes: 0, tags: [], gps: null }
}

/** 找 PNG 的 eXIf / 文本块 */
function parsePng (view, bytes) {
  let offset = 8
  let exifBytes = 0
  let textBytes = 0
  let exif = null

  while (offset + 8 <= bytes.length) {
    const len = view.getUint32(offset)
    const type = String.fromCharCode(bytes[offset + 4], bytes[offset + 5], bytes[offset + 6], bytes[offset + 7])
    const dataStart = offset + 8
    const end = dataStart + len + 4
    if (end > bytes.length || len < 0 || len > 10 * 1024 * 1024) break

    if (type === 'eXIf' && len > 8) {
      exifBytes += len + 12
      const tiffBase = dataStart
      const parsed = parseTiff(view, tiffBase)
      if (parsed) exif = parsed
    } else if (type === 'tEXt' || type === 'iTXt' || type === 'zTXt') {
      textBytes += len + 12
    }

    offset = end
    if (type === 'IEND') break
  }

  return {
    hasExif: !!exif || exifBytes > 0 || textBytes > 0,
    bytes: exifBytes + textBytes,
    tags: (exif && exif.tags) || [],
    gps: (exif && exif.gps) || null
  }
}

/**
 * 解析图片元数据
 * @param {ArrayBuffer} buffer
 * @returns {{ok, type, hasExif, bytes, tags, gps}}
 */
function parse (buffer) {
  const bytes = new Uint8Array(buffer)
  const view = new DataView(buffer)

  if (bytes.length < 4) return { ok: false, type: 'unknown', hasExif: false, bytes: 0, tags: [], gps: null }

  // JPEG：FF D8
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    return Object.assign({ ok: true, type: 'jpeg' }, parseJpeg(view, bytes))
  }

  // PNG：89 50 4E 47
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return Object.assign({ ok: true, type: 'png' }, parsePng(view, bytes))
  }

  return { ok: true, type: 'unknown', hasExif: false, bytes: 0, tags: [], gps: null }
}

/* ============================ 清除元数据 ============================ */

function concat (parts) {
  const total = parts.reduce(function (sum, p) {
    return sum + p.length
  }, 0)
  const out = new Uint8Array(total)
  let cursor = 0
  parts.forEach(function (p) {
    out.set(p, cursor)
    cursor += p.length
  })
  return out
}

/** 删掉 JPEG 的 Exif / XMP APP1 段（像素数据完全不动） */
function stripJpeg (buffer) {
  const bytes = new Uint8Array(buffer)
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null

  const parts = [bytes.subarray(0, 2)]
  let offset = 2
  let removed = 0

  while (offset < bytes.length) {
    if (bytes[offset] !== 0xff) {
      parts.push(bytes.subarray(offset))
      break
    }
    const marker = bytes[offset + 1]

    if (marker === 0xd8) {
      parts.push(bytes.subarray(offset, offset + 2))
      offset += 2
      continue
    }
    if (marker === 0xd9) {
      parts.push(bytes.subarray(offset, offset + 2))
      offset += 2
      break
    }
    if (marker === 0xda) {
      // 图像扫描数据从这里开始，整段照抄
      parts.push(bytes.subarray(offset))
      break
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      parts.push(bytes.subarray(offset, offset + 2))
      offset += 2
      continue
    }
    if (offset + 4 > bytes.length) {
      parts.push(bytes.subarray(offset))
      break
    }

    const size = (bytes[offset + 2] << 8) | bytes[offset + 3]
    if (size < 2) {
      parts.push(bytes.subarray(offset))
      break
    }
    const end = offset + 2 + size
    if (end > bytes.length) {
      parts.push(bytes.subarray(offset))
      break
    }

    let drop = false
    if (marker === 0xe1) {
      const payload = bytes.subarray(offset + 4, end)
      const head = bytesToAscii(payload.subarray(0, Math.min(64, payload.length)))
      drop = head.indexOf('Exif') === 0 || head.indexOf('http://ns.adobe.com/xap/') === 0
    }

    if (drop) removed++
    else parts.push(bytes.subarray(offset, end))
    offset = end
  }

  return { data: concat(parts).buffer, removed: removed }
}

/** 删掉 PNG 的 eXIf / 文本块（无损） */
function stripPng (buffer) {
  const bytes = new Uint8Array(buffer)
  const view = new DataView(buffer)
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  for (let i = 0; i < 8; i++) {
    if (bytes[i] !== signature[i]) return null
  }

  const parts = [bytes.subarray(0, 8)]
  let offset = 8
  let removed = 0

  while (offset + 8 <= bytes.length) {
    const len = view.getUint32(offset)
    const type = String.fromCharCode(bytes[offset + 4], bytes[offset + 5], bytes[offset + 6], bytes[offset + 7])
    const end = offset + 12 + len
    if (end > bytes.length) break

    const drop = type === 'eXIf' || type === 'tEXt' || type === 'iTXt' || type === 'zTXt'
    if (drop) removed++
    else parts.push(bytes.subarray(offset, end))

    offset = end
    if (type === 'IEND') break
  }

  if (!removed) return { data: buffer, removed: 0 }
  return { data: concat(parts).buffer, removed: removed }
}

/**
 * 清除元数据
 * @param {ArrayBuffer} buffer
 * @param {String} ext 文件扩展名（jpg / png / …）
 * @returns {{data:ArrayBuffer, removed:Number, lossless:Boolean}|null} null = 不支持无损清除
 */
function strip (buffer, ext) {
  const e = String(ext || '').toLowerCase()
  if (e === 'jpg' || e === 'jpeg') {
    const out = stripJpeg(buffer)
    return out ? Object.assign(out, { lossless: true }) : null
  }
  if (e === 'png') {
    const out = stripPng(buffer)
    return out ? Object.assign(out, { lossless: true }) : null
  }
  return null
}

module.exports = {
  parse: parse,
  strip: strip,
  parseTiff: parseTiff
}

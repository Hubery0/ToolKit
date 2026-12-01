/**
 * ============================================================================
 *  图片取色器引擎（纯 Canvas）
 * ----------------------------------------------------------------------------
 *  · 把图片按「完整显示（aspectFit）」画到画布，记录实际绘制区域；
 *  · 手指点按/滑动 → 取该像素颜色；
 *  · 按 4bit 量化统计出现最多的颜色，得到一组配色板。
 *  画布内部尺寸 = 屏幕上的 CSS 尺寸（不乘 dpr），这样触点坐标可以直接当像素坐标用。
 * ============================================================================
 */
const util = require('../../../utils/util.js')

/* ============================ 颜色换算 ============================ */

function clampByte (value) {
  return Math.max(0, Math.min(255, Math.round(Number(value) || 0)))
}

function rgbToHex (r, g, b) {
  const toHex = function (v) {
    const s = clampByte(v).toString(16)
    return s.length < 2 ? '0' + s : s
  }
  return ('#' + toHex(r) + toHex(g) + toHex(b)).toUpperCase()
}

function rgbToHsl (r, g, b) {
  const rn = clampByte(r) / 255
  const gn = clampByte(g) / 255
  const bn = clampByte(b) / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const l = (max + min) / 2
  let h = 0
  let s = 0

  if (max !== min) {
    const d = max - min
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0)
    else if (max === gn) h = (bn - rn) / d + 2
    else h = (rn - gn) / d + 4
    h = h / 6
  }

  return {
    h: Math.round(h * 360),
    s: Math.round(s * 100),
    l: Math.round(l * 100)
  }
}

/** 统一整理成页面用的颜色对象 */
function formatColor (r, g, b) {
  const R = clampByte(r)
  const G = clampByte(g)
  const B = clampByte(b)
  const hsl = rgbToHsl(R, G, B)
  return {
    hex: rgbToHex(R, G, B),
    rgbText: R + ', ' + G + ', ' + B,
    hslText: hsl.h + '°, ' + hsl.s + '%, ' + hsl.l + '%',
    /** 用于色块背景 */
    css: 'rgb(' + R + ', ' + G + ', ' + B + ')'
  }
}

/* ============================ 画布 ============================ */

function getCanvas (page, selector) {
  const query = function () {
    return new Promise(function (resolve, reject) {
      wx.createSelectorQuery()
        .in(page)
        .select(selector)
        .fields({ node: true, size: true })
        .exec(function (res) {
          const item = res && res[0]
          if (!item || !item.node || !item.width || !item.height) {
            reject(new Error('CANVAS_NOT_FOUND'))
            return
          }
          const canvas = item.node
          const ctx = canvas.getContext('2d')
          if (!ctx) {
            reject(new Error('CANVAS_CONTEXT_FAILED'))
            return
          }
          resolve({ canvas: canvas, ctx: ctx, width: item.width, height: item.height })
        })
    })
  }

  // 部分机型画布节点稍晚完成布局，等一帧再试一次
  return query().catch(function (err) {
    return util.sleep(80).then(query).catch(function () {
      throw err
    })
  })
}

/**
 * 把图片画到画布（完整显示，留白）
 * @returns {Promise<Object>} 画布信息（页面保存到实例上，供取色复用）
 */
async function mount (page, selector, src) {
  const ref = await getCanvas(page, selector)
  const canvas = ref.canvas
  const ctx = ref.ctx

  // 内部尺寸 = CSS 尺寸，保证触点坐标 = 画布坐标
  canvas.width = Math.round(ref.width)
  canvas.height = Math.round(ref.height)

  const img = await loadImage(canvas, src)
  const naturalW = img.width || 1
  const naturalH = img.height || 1
  const scale = Math.min(canvas.width / naturalW, canvas.height / naturalH)
  const drawW = naturalW * scale
  const drawH = naturalH * scale
  const drawX = (canvas.width - drawW) / 2
  const drawY = (canvas.height - drawH) / 2

  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(img, drawX, drawY, drawW, drawH)

  const info = {
    canvas: canvas,
    ctx: ctx,
    width: canvas.width,
    height: canvas.height,
    rect: { x: drawX, y: drawY, w: drawW, h: drawH }
  }

  info.palette = extractPalette(info, 6)
  return info
}

function loadImage (canvas, src) {
  return new Promise(function (resolve, reject) {
    const img = canvas.createImage()
    img.onload = function () {
      resolve(img)
    }
    img.onerror = function () {
      reject(new Error('IMAGE_LOAD_FAILED'))
    }
    img.src = src
  })
}

/** 取某个点（CSS 坐标）的颜色；点在留白区域返回 null */
function pickAt (info, x, y) {
  if (!info || !info.ctx) return null
  const rect = info.rect
  if (x < rect.x || y < rect.y || x > rect.x + rect.w || y > rect.y + rect.h) return null

  const px = Math.max(0, Math.min(info.width - 1, Math.round(x)))
  const py = Math.max(0, Math.min(info.height - 1, Math.round(y)))
  try {
    const data = info.ctx.getImageData(px, py, 1, 1).data
    return formatColor(data[0], data[1], data[2])
  } catch (err) {
    util.warn('[color] 取色失败', err)
    return null
  }
}

/** 统计出现最多的颜色（4bit 量化，最多采样约 4000 个点） */
function extractPalette (info, count) {
  const rect = info.rect
  const w = Math.max(1, Math.floor(rect.w))
  const h = Math.max(1, Math.floor(rect.h))

  let data = null
  try {
    data = info.ctx.getImageData(Math.floor(rect.x), Math.floor(rect.y), w, h).data
  } catch (err) {
    util.warn('[color] 读取像素失败', err)
    return []
  }

  const step = Math.max(1, Math.floor(Math.sqrt((w * h) / 4000)))
  const buckets = {}
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      const i = (y * w + x) * 4
      if (data[i + 3] < 128) continue
      const r = data[i]
      const g = data[i + 1]
      const b = data[i + 2]
      const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)
      if (!buckets[key]) buckets[key] = { r: 0, g: 0, b: 0, n: 0 }
      buckets[key].r += r
      buckets[key].g += g
      buckets[key].b += b
      buckets[key].n++
    }
  }

  return Object.keys(buckets)
    .map(function (key) {
      return buckets[key]
    })
    .sort(function (a, b) {
      return b.n - a.n
    })
    .slice(0, count || 6)
    .map(function (item) {
      return formatColor(item.r / item.n, item.g / item.n, item.b / item.n)
    })
}

module.exports = {
  mount: mount,
  pickAt: pickAt,
  extractPalette: extractPalette,
  formatColor: formatColor,
  rgbToHex: rgbToHex,
  rgbToHsl: rgbToHsl
}

/**
 * ============================================================================
 *  Canvas 2D 公共能力 —— 公共底层
 * ----------------------------------------------------------------------------
 *  所有「图片类工具」都要用到的四件事：取画布节点、加载图片、限制输出尺寸、
 *  导出临时文件。抽到这里以后，新增图片工具不用再抄一遍，
 *  也保证重试、显存回收这些细节在各工具里表现一致。
 *
 *  注意：这里只放与业务无关的能力，具体怎么画、画什么由各工具自己决定。
 * ============================================================================
 */
const util = require('./util.js')

/**
 * 取 canvas 节点（type="2d"）
 * 首次取不到时等一帧重试一次 —— 部分机型上离屏画布会稍晚完成布局
 * @param {Object} page 页面实例
 * @param {String} selector 例如 '#convertCanvas'
 * @returns {Promise<{canvas, ctx}>}
 */
function getNode (page, selector) {
  const query = function () {
    return new Promise(function (resolve, reject) {
      wx.createSelectorQuery()
        .in(page)
        .select(selector)
        .fields({ node: true, size: true })
        .exec(function (res) {
          const item = res && res[0]
          if (!item || !item.node) {
            reject(new Error('CANVAS_NOT_FOUND'))
            return
          }
          const canvas = item.node
          const ctx = canvas.getContext('2d')
          if (!ctx) {
            reject(new Error('CANVAS_CONTEXT_FAILED'))
            return
          }
          resolve({ canvas: canvas, ctx: ctx })
        })
    })
  }

  return query().catch(function (err) {
    return util.sleep(60).then(query).catch(function () {
      throw err
    })
  })
}

/**
 * 把图片加载进画布（canvas 2d 必须用 canvas.createImage）
 * @param {Object} canvas
 * @param {String} src
 * @returns {Promise<Object>} image 对象（含 width / height）
 */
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

/**
 * 按「最长边 + 总像素」双重限制等比缩放（硬限制，防止大图把 Canvas 撑爆）
 * @returns {{width, height, scale, scaled}}
 */
function limitSize (width, height, maxSide, maxPixels) {
  const w = Math.max(1, Math.round(width || 1))
  const h = Math.max(1, Math.round(height || 1))
  let scale = 1

  if (maxSide > 0 && Math.max(w, h) > maxSide) {
    scale = maxSide / Math.max(w, h)
  }
  let outW = Math.round(w * scale)
  let outH = Math.round(h * scale)

  const pixels = outW * outH
  if (maxPixels > 0 && pixels > maxPixels) {
    const s = Math.sqrt(maxPixels / pixels)
    // 用 floor 而非 round：保证缩放后像素数一定不超过上限
    outW = Math.max(1, Math.floor(outW * s))
    outH = Math.max(1, Math.floor(outH * s))
    scale = scale * s
  }

  return { width: outW, height: outH, scale: scale, scaled: Math.abs(scale - 1) > 0.001 }
}

/**
 * 导出画布为临时文件
 * @param {Object} opts { page, canvas, width, height, fileType, quality }
 * @returns {Promise<String>} 临时文件路径
 */
function exportTempFile (opts) {
  return new Promise(function (resolve, reject) {
    const params = {
      canvas: opts.canvas,
      x: 0,
      y: 0,
      width: opts.width,
      height: opts.height,
      destWidth: opts.width,
      destHeight: opts.height,
      fileType: opts.fileType,
      success: function (res) {
        resolve(res.tempFilePath)
      },
      fail: function (err) {
        reject(err)
      }
    }
    // quality 只对有损编码有效（png 传了也会被忽略，这里按格式显式传递）
    if (opts.fileType === 'jpg' || opts.fileType === 'webp') {
      params.quality = typeof opts.quality === 'number' ? opts.quality : 0.92
    }
    // 第二个参数为组件实例，页面场景传 page 即可（兼容自定义组件内调用）
    wx.canvasToTempFilePath(params, opts.page)
  })
}

/**
 * 回收画布显存（连续处理多张图时防止内存增长）
 * @param {Object} canvas
 */
function release (canvas) {
  if (!canvas) return
  try {
    canvas.width = 1
    canvas.height = 1
  } catch (e) {
    /* 忽略 */
  }
}

module.exports = {
  getNode: getNode,
  loadImage: loadImage,
  limitSize: limitSize,
  exportTempFile: exportTempFile,
  release: release
}

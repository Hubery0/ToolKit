/**
 * ============================================================================
 *  工具：图片转 PDF（纯前端，无后端）
 * ----------------------------------------------------------------------------
 *  链路：选多张图 → 逐张画到 Canvas（限最长边 1600）→ 导出 JPEG
 *        → 交给 ./pdf.js 拼成 PDF → 写入本地临时目录 → 预览 / 转发。
 *
 *  为什么每页先转 JPEG：PDF 里直接嵌 JPEG 用 /DCTDecode，不用重新编码，
 *  生成速度快，文件也小；PNG 会先铺白底再转 JPEG（PDF 不支持透明）。
 * ============================================================================
 */
const { createToolkitPage } = require('../../../utils/page.js')
const util = require('../../../utils/util.js')
const dialog = require('../../../utils/dialog.js')
const fileUtil = require('../../../utils/file.js')
const canvasUtil = require('../../../utils/canvas.js')
const CFG = require('./config.js')
const pdf = require('./pdf.js')

const TOOL_ID = 'image-to-pdf'
const CANVAS_ID = '#pdfCanvas'

Page(
  createToolkitPage({
    data: {
      toolId: TOOL_ID,

      files: [],
      maxCount: CFG.maxCount,
      totalSizeText: '0 B',

      pageModes: CFG.pageModes,
      pageMode: CFG.defaultPageMode,

      generating: false,
      stageText: '',
      percent: 0,
      result: null,
      /** 开发者工具里不支持「发送到聊天」，用提示引导到真机 / 菜单转发 */
      isDev: false
    },

    onLoad () {
      try {
        const info = wx.getAccountInfoSync && wx.getAccountInfoSync()
        const envVersion = (info && info.miniProgram && info.miniProgram.envVersion) || 'develop'
        this.setData({ isDev: envVersion !== 'release' })
      } catch (e) {
        /* 忽略 */
      }
    },

    onUnload () {
      this.setData({ files: [], result: null })
    },

    /* ==================== 选择 / 排序 ==================== */

    onChoose () {
      const remain = CFG.maxCount - this.data.files.length
      if (remain <= 0) {
        dialog.toast('最多 ' + CFG.maxCount + ' 张，请先移除几张')
        return
      }

      const that = this
      fileUtil
        .chooseImage({ count: remain })
        .then(function (files) {
          if (!files || !files.length) return null
          const tasks = files.map(function (file) {
            const check = fileUtil.validateImage(file)
            if (!check.ok) {
              dialog.toast(check.msg)
              return Promise.resolve(null)
            }
            return fileUtil.getImageInfo(file.path).then(function (info) {
              return Object.assign({}, file, { width: info.width, height: info.height })
            })
          })
          return Promise.all(tasks)
        })
        .then(function (list) {
          if (!list) return
          const next = that.data.files.concat(list.filter(Boolean)).slice(0, CFG.maxCount)
          that.applyFiles(next)
        })
        .catch(function (err) {
          const msg = String((err && err.errMsg) || '')
          if (msg.indexOf('cancel') > -1) return
          util.warn('[image-to-pdf] 选择图片失败', err)
          dialog.toast('选择图片失败，请重试')
        })
    },

    applyFiles (files) {
      const total = (files || []).reduce(function (sum, f) {
        return sum + (f.size || 0)
      }, 0)
      this.setData({ files: files || [], totalSizeText: util.formatBytes(total), result: null })
    },

    onRemove (e) {
      const index = Number(e.currentTarget.dataset.index)
      const files = this.data.files.slice()
      files.splice(index, 1)
      this.applyFiles(files)
    },

    onMove (e) {
      const dataset = e.currentTarget.dataset
      const index = Number(dataset.index)
      const dir = Number(dataset.dir)
      const target = index + dir
      const files = this.data.files.slice()
      if (target < 0 || target >= files.length) return
      const tmp = files[index]
      files[index] = files[target]
      files[target] = tmp
      this.applyFiles(files)
    },

    onSelectPageMode (e) {
      const key = e.currentTarget.dataset.key
      if (!key || key === this.data.pageMode) return
      this.setData({ pageMode: key, result: null })
    },

    /* ==================== 生成 PDF ==================== */

    async onGenerate () {
      if (this.data.generating) return
      if (!this.data.files.length) {
        dialog.toast('请先选择图片')
        return
      }

      const granted = await this.requireQuota()
      if (!granted) return

      const that = this
      const files = this.data.files
      this.setData({ generating: true, stageText: '正在准备…', percent: 3, result: null })

      let ref = null
      try {
        try {
          ref = await canvasUtil.getNode(this, CANVAS_ID)
        } catch (err) {
          util.warn('[image-to-pdf] 画布初始化失败', err)
          throw new Error('画布初始化失败，请退出重进后重试')
        }

        const pages = []
        for (let i = 0; i < files.length; i++) {
          that.setData({
            stageText: '正在处理第 ' + (i + 1) + ' / ' + files.length + ' 张…',
            percent: Math.round(6 + (i / files.length) * 72)
          })

          const rendered = await renderPage(that, ref.canvas, ref.ctx, files[i])
          if (!rendered.ok) {
            throw new Error('第 ' + (i + 1) + ' 张：' + (rendered.msg || '图片处理失败'))
          }
          util.log(
            '[image-to-pdf] 第 ' + (i + 1) + ' 张就绪：' +
            rendered.width + '×' + rendered.height + '，' +
            (rendered.data && rendered.data.byteLength) + ' 字节'
          )
          pages.push({ data: rendered.data, width: rendered.width, height: rendered.height })

          // 中间 JPEG 用完即删，避免临时目录堆积
          safeUnlink(rendered.path)
        }

        that.setData({ stageText: '正在生成 PDF…', percent: 86 })
        const buffer = pdf.buildPdf({
          pages: pages,
          mode: that.data.pageMode,
          margin: CFG.a4Margin
        })

        const fileName = '图片转PDF-' + pages.length + '页.pdf'
        const filePath = wx.env.USER_DATA_PATH + '/images-to-pdf-' + Date.now() + '.pdf'
        await fileUtil.writeFile(filePath, buffer)

        const size = await fileUtil.getFileSize(filePath)
        that.setData({
          result: {
            path: filePath,
            name: fileName,
            size: size,
            sizeText: util.formatBytes(size),
            pageCount: pages.length
          },
          stageText: '完成',
          percent: 100
        })

        dialog.toast('PDF 已生成', 'success', 1200)
        await that.consumeQuota({ toolId: TOOL_ID, requestId: util.uuid('topdf') })
      } catch (err) {
        util.warn('[image-to-pdf] 生成失败', err)
        dialog.error(err, 'PDF 生成失败，请重试')
      } finally {
        if (ref && ref.canvas) canvasUtil.release(ref.canvas)
        this.setData({ generating: false })
      }
    },

    /* ==================== 结果操作 ==================== */

    onPreviewPdf () {
      this.openPdfForForward(true)
    },

    /**
     * 发送到聊天。
     * wx.shareFileMessage 在开发者工具、部分旧基础库/平台上不可用，
     * 失败时不静默吞掉，改为打开 PDF 并提示用右上角菜单转发。
     */
    onSharePdf () {
      const result = this.data.result
      if (!result) return

      if (typeof wx.shareFileMessage !== 'function') {
        dialog.toast('当前环境不支持直接转发，已打开 PDF，请用右上角菜单转发', 'none', 2600)
        this.openPdfForForward(false)
        return
      }

      const that = this
      wx.shareFileMessage({
        filePath: result.path,
        fileName: result.name,
        success: function () {
          dialog.toast('已发送', 'success', 1200)
        },
        fail: function (err) {
          const msg = String((err && err.errMsg) || '')
          if (msg.indexOf('cancel') > -1) return
          util.warn('[image-to-pdf] 直接转发失败，改为打开预览', err)
          dialog.toast('直接转发不可用，已打开 PDF，请用右上角菜单转发', 'none', 2600)
          that.openPdfForForward(false)
        }
      })
    },

    /** 打开 PDF；提示语由调用方决定是否显示 */
    openPdfForForward (silentTip) {
      const result = this.data.result
      if (!result) return
      wx.openDocument({
        filePath: result.path,
        fileType: 'pdf',
        showMenu: true,
        success: function () {
          if (silentTip) return
          dialog.toast('点右上角「…」可转发给朋友', 'none', 2600)
        },
        fail: function (err) {
          util.warn('[image-to-pdf] 打开 PDF 失败', err)
          dialog.toast('当前环境无法打开 PDF，请到真机上重试')
        }
      })
    },

    onReset () {
      this.setData({ files: [], result: null, percent: 0, stageText: '', totalSizeText: '0 B' })
    },

    onShareAppMessage () {
      return {
        title: '图片转 PDF｜多张照片合成一个 PDF，本机生成',
        path: '/pages/index/index'
      }
    }
  })
)

/**
 * 把一张图片画到画布并导出 JPEG
 * @returns {Promise<{ok:Boolean, data?:ArrayBuffer, width?, height?, path?, msg?}>}
 */
function renderPage (page, canvas, ctx, file) {
  return canvasUtil
    .loadImage(canvas, file.path)
    .then(function (img) {
      const naturalW = img.width || file.width || 1
      const naturalH = img.height || file.height || 1
      const size = canvasUtil.limitSize(naturalW, naturalH, CFG.maxSide, CFG.maxPixels)

      /** 重试时也要能重画（只重置尺寸不重绘会得到空白画布） */
      function draw () {
        canvas.width = size.width
        canvas.height = size.height
        // PDF 不支持透明：统一铺白底
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, size.width, size.height)
        ctx.drawImage(img, 0, 0, naturalW, naturalH, 0, 0, size.width, size.height)
      }

      draw()

      // 刚画完立刻导出，部分机型会拿到 0 字节文件：等一帧再导出，并校验文件内容
      return waitFrame(canvas)
        .then(function () {
          return exportJpeg(page, canvas, size.width, size.height, draw)
        })
        .then(function (output) {
          return {
            ok: true,
            data: output.data,
            width: size.width,
            height: size.height,
            path: output.path
          }
        })
    })
    .catch(function (err) {
      util.warn('[image-to-pdf] 图片处理失败', err)
      return { ok: false, msg: (err && (err.message || err.errMsg)) || '图片读取失败，可能格式不受支持' }
    })
}

/** 等画布真正完成一帧绘制（requestAnimationFrame 不可用时退回定时器） */
function waitFrame (canvas) {
  return new Promise(function (resolve) {
    let done = false
    function finish () {
      if (done) return
      done = true
      resolve()
    }
    try {
      if (canvas && typeof canvas.requestAnimationFrame === 'function') {
        canvas.requestAnimationFrame(finish)
        // 兜底：个别环境 rAF 不回调，最多等 150ms
        setTimeout(finish, 150)
      } else {
        setTimeout(finish, 50)
      }
    } catch (e) {
      setTimeout(finish, 50)
    }
  })
}

/**
 * 导出 JPEG，并校验读出来的内容不是 0 字节。
 * 失败时重绘再试，最多 3 次 —— 直接读内容判断，避免 getFileInfo 对临时路径误报 0。
 * @returns {Promise<{path:String, data:ArrayBuffer}>}
 */
function exportJpeg (page, canvas, width, height, redraw) {
  let attempt = 0

  function run () {
    if (attempt > 0 && typeof redraw === 'function') redraw()
    return canvasUtil
      .exportTempFile({
        page: page,
        canvas: canvas,
        width: width,
        height: height,
        fileType: 'jpg',
        quality: CFG.jpegQuality
      })
      .then(function (tempFilePath) {
        return readArrayBuffer(tempFilePath).then(function (data) {
          if (data && data.byteLength) return { path: tempFilePath, data: data }
          safeUnlink(tempFilePath)
          attempt++
          if (attempt >= 3) throw new Error('图片导出为空（已重试 3 次）')
          return util.sleep(120 * attempt).then(run)
        })
      })
  }

  return run()
}

/**
 * 显式按 base64 读文件再转 ArrayBuffer。
 * 不依赖 readFile 默认返回值类型，避免拿到字符串/空数据时 PDF 里出现 0 字节图片。
 */
function readArrayBuffer (filePath) {
  return new Promise(function (resolve, reject) {
    const fs = wx.getFileSystemManager()
    fs.readFile({
      filePath: filePath,
      encoding: 'base64',
      success: function (res) {
        const base64 = (res && res.data) || ''
        if (!base64) {
          resolve(new ArrayBuffer(0))
          return
        }
        try {
          if (typeof wx.base64ToArrayBuffer === 'function') {
            resolve(wx.base64ToArrayBuffer(base64))
          } else {
            resolve(fileUtil.readFile(filePath))
          }
        } catch (err) {
          reject(err)
        }
      },
      fail: reject
    })
  })
}

/** 删除中间临时文件（失败忽略） */
function safeUnlink (filePath) {
  if (!filePath) return
  try {
    wx.getFileSystemManager().unlink({ filePath: filePath, success: util.noop, fail: util.noop })
  } catch (e) {
    /* 忽略 */
  }
}

/**
 * ============================================================================
 *  工具：图片信息与隐私（EXIF 查看 / 一键清除）
 * ----------------------------------------------------------------------------
 *  · 查看：读取 JPEG APP1 / PNG eXIf，列出相机、时间、曝光、GPS、方向等
 *  · 清除：JPG / PNG 直接删除元数据段（像素原样保留，不重新压缩）
 *          其他格式用 Canvas 重新编码兜底
 *  · 全程本机处理，不读取、不上传任何内容
 * ============================================================================
 */
const { createToolkitPage } = require('../../../utils/page.js')
const util = require('../../../utils/util.js')
const dialog = require('../../../utils/dialog.js')
const fileUtil = require('../../../utils/file.js')
const canvasUtil = require('../../../utils/canvas.js')
const CFG = require('./config.js')
const exif = require('./exif.js')

const TOOL_ID = 'image-exif'
const CANVAS_ID = '#exifCanvas'

Page(
  createToolkitPage({
    data: {
      toolId: TOOL_ID,

      source: null,
      meta: null,
      reading: false,

      cleaning: false,
      result: null
    },

    /* ==================== 选择与解析 ==================== */

    async onChoose () {
      if (this.data.reading) return
      let files = []
      try {
        files = await fileUtil.chooseImage({ count: 1 })
      } catch (err) {
        const msg = String((err && err.errMsg) || '')
        if (msg.indexOf('cancel') > -1) return
        util.warn('[image-exif] 选择图片失败', err)
        dialog.toast('选择图片失败，请重试')
        return
      }
      if (!files || !files.length) return

      const file = files[0]
      const check = fileUtil.validateImage(file)
      if (!check.ok) {
        dialog.toast(check.msg)
        return
      }

      this.setData({ reading: true, result: null })
      wx.showLoading({ title: '正在读取…', mask: true })

      try {
        const info = await fileUtil.getImageInfo(file.path)
        const source = Object.assign({}, file, {
          width: info.width,
          height: info.height,
          imageType: info.type
        })

        const buffer = await fileUtil.readFile(file.path)
        const meta = exif.parse(buffer)

        this.setData({
          source: source,
          meta: Object.assign({}, meta, {
            bytesText: util.formatBytes(meta.bytes || 0),
            typeLabel: meta.type === 'jpeg' ? 'JPEG' : meta.type === 'png' ? 'PNG' : '其他格式'
          })
        })
      } catch (err) {
        util.warn('[image-exif] 解析失败', err)
        dialog.toast('图片读取失败，可能格式不支持')
        this.setData({ source: null, meta: null })
      } finally {
        wx.hideLoading()
        this.setData({ reading: false })
      }
    },

    /* ==================== 清除元数据 ==================== */

    async onClean () {
      if (this.data.cleaning) return

      const source = this.data.source
      if (!source) {
        dialog.toast('请先选择图片')
        return
      }

      const granted = await this.requireQuota()
      if (!granted) return

      this.setData({ cleaning: true, result: null })

      try {
        const buffer = await fileUtil.readFile(source.path)
        const ext = String(source.ext || '').toLowerCase()

        let output = exif.strip(buffer, ext)
        let lossless = !!output
        let outExt = ext === 'jpeg' ? 'jpg' : ext

        if (lossless && output.removed === 0) {
          dialog.toast('这张图片没有可清除的元数据')
          return
        }

        if (!output) {
          // 其他格式（WEBP / HEIC / BMP…）走画布重编码兜底
          output = await reencode(this, source)
          lossless = false
          outExt = 'jpg'
        }

        const fileName = 'clean-' + Date.now() + '.' + outExt
        const filePath = wx.env.USER_DATA_PATH + '/' + fileName
        await fileUtil.writeFile(filePath, output.data)

        const size = await fileUtil.getFileSize(filePath)
        this.setData({
          result: {
            path: filePath,
            name: fileName,
            ext: outExt,
            size: size,
            sizeText: util.formatBytes(size),
            sizeBeforeText: source.sizeText,
            savedText: util.formatBytes(Math.max(0, (source.size || 0) - size)),
            removed: output.removed || 0,
            lossless: lossless,
            saved: false
          }
        })

        dialog.toast(lossless ? '元数据已清除' : '已重新编码并清除元数据', 'success', 1400)
        await this.consumeQuota({ toolId: TOOL_ID, requestId: util.uuid('exif') })
      } catch (err) {
        util.warn('[image-exif] 清除失败', err)
        dialog.error(err, '清除失败，请重试')
      } finally {
        this.setData({ cleaning: false })
      }
    },

    /* ==================== 结果操作 ==================== */

    async onSaveToAlbum () {
      const result = this.data.result
      if (!result) return
      const saved = await fileUtil.saveImageToAlbum(result.path)
      if (saved) this.setData({ 'result.saved': true })
    },

    onShare () {
      const result = this.data.result
      if (!result) return
      fileUtil.shareFile(result.path, result.name)
    },

    onPreview () {
      const source = this.data.source
      if (!source) return
      fileUtil.previewImage([source.path])
    },

    onReset () {
      this.setData({ source: null, meta: null, result: null })
    },

    onShareAppMessage () {
      return {
        title: '图片信息与隐私｜查看并清除照片里的拍摄地点',
        path: '/pages/index/index'
      }
    }
  })
)

/** 兜底：重新编码为 JPG（会同时丢掉元数据） */
async function reencode (page, source) {
  const ref = await canvasUtil.getNode(page, CANVAS_ID)
  const canvas = ref.canvas
  const ctx = ref.ctx
  const img = await canvasUtil.loadImage(canvas, source.path)
  const naturalW = img.width || source.width || 1
  const naturalH = img.height || source.height || 1
  const size = canvasUtil.limitSize(naturalW, naturalH, CFG.reencodeMaxSide, CFG.reencodeMaxPixels)

  canvas.width = size.width
  canvas.height = size.height
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, size.width, size.height)
  ctx.drawImage(img, 0, 0, naturalW, naturalH, 0, 0, size.width, size.height)

  const tempFilePath = await canvasUtil.exportTempFile({
    page: page,
    canvas: canvas,
    width: size.width,
    height: size.height,
    fileType: 'jpg',
    quality: CFG.reencodeQuality
  })
  const data = await fileUtil.readFile(tempFilePath)
  return { data: data, removed: 0, lossless: false }
}

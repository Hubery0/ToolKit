/**
 * ============================================================================
 *  我的 —— 使用说明 + 工具情况 + 云环境自检 + 关于
 * ----------------------------------------------------------------------------
 *  这里曾经是「次数读数窗 + 看广告补次数」的入口。当前策略是**全部免费、不限次数**，
 *  所以整块变现 UI 都撤掉了，页面只保留真正对用户有用的东西：
 *  本地处理说明、工具数量、云环境自检、版本与反馈。
 *
 *  次数与广告的代码并没有删：它完整地留在 utils/quota.js、utils/ad.js、
 *  components/quota-bar、components/ad-unlock-modal 里，由 config.js 的
 *  quota.enforce 开关控制。以后 UV 起来了要做次数限制，把开关打开、
 *  再把读数窗挂回页面即可，不需要重写逻辑。
 * ============================================================================
 */
const { createToolkitPage } = require('../../utils/page.js')
const config = require('../../config.js')
const util = require('../../utils/util.js')
const dialog = require('../../utils/dialog.js')
const cloud = require('../../utils/cloud.js')
const secCheck = require('../../utils/sec-check.js')
const toolRegistry = require('../../config/tools.js')

Page(
  createToolkitPage({
    data: {
      version: config.version,
      onlineToolCount: toolRegistry.getOnlineCount(),
      /** 涉及后端服务的工具数量（当前应为 0：只做零服务器成本的工具） */
      backendToolCount: toolRegistry.getBackendTools().length,
      /** 云环境状态（部署自检用） */
      cloudConfigured: false,
      cloudEnvId: '',
      cloudEnvVersion: 'develop',
      /** 是否开发版/体验版（开发提示只在非正式版显示） */
      isDev: false,
      /** 云环境/内容安全自检只在开发版显示，体验版与正式版用户看不到 */
      isDevelop: false
    },

    onLoad () {
      this.refreshCloudStatus()
    },

    onShow () {
      this.refreshCloudStatus()
    },

    /** 刷新云环境展示状态（只读本地配置，不发请求） */
    refreshCloudStatus () {
      const envVersion = cloud.getEnvVersion()
      this.setData({
        cloudConfigured: cloud.isConfigured(),
        cloudEnvId: cloud.getEnvId() || '（未填写）',
        cloudEnvVersion: envVersion,
        isDev: envVersion !== 'release',
        isDevelop: envVersion === 'develop'
      })
    },

    /**
     * 云环境自检：逐项检查「基础库 / 环境ID / 初始化 / 云函数 / 数据库 / 配置一致性」
     * 目的是把「部署到底成没成功」变成手机上 10 秒能看完的清单
     */
    async onCloudCheck () {
      wx.showLoading({ title: '正在自检…', mask: true })
      let report = null
      try {
        report = await cloud.health()
      } catch (err) {
        util.warn('[more] 自检异常', err)
      }
      wx.hideLoading()

      if (!report) {
        wx.showModal({ title: '自检失败', content: '自检过程出现异常，请查看控制台日志', showCancel: false })
        return
      }

      const lines = report.steps.map(function (s) {
        return (s.ok ? '✅ ' : '❌ ') + s.label + '\n　　' + s.detail
      })
      wx.showModal({
        title: report.ok ? '云环境一切正常' : '云环境还有待处理项',
        content: lines.join('\n\n') + (report.ok ? '' : '\n\n详见 docs/DEPLOY_CLOUD.md'),
        showCancel: false,
        confirmText: '知道了'
      })
      this.refreshCloudStatus()
    },

    /**
     * 内容安全自检：把「图片 + 文字」两条检测链路各跑一遍。
     * 提审前在真机上点一次，确认云函数已部署、云调用权限已生效；
     * 结果里若出现 ❌，先按 docs/CONTENT_SECURITY.md 处理，再提交审核。
     */
    async onSecCheck () {
      wx.showLoading({ title: '正在检测…', mask: true })
      let report = null
      try {
        report = await secCheck.selfTest()
      } catch (err) {
        util.warn('[more] 内容安全自检异常', err)
      }
      wx.hideLoading()

      if (!report) {
        wx.showModal({
          title: '自检失败',
          content: '自检过程出现异常，请查看控制台日志',
          showCancel: false
        })
        return
      }

      const lines = report.steps.map(function (s) {
        return (s.ok ? '✅ ' : '❌ ') + s.label + '\n　　' + s.detail
      })
      wx.showModal({
        title: report.ok ? '内容安全检测正常' : '内容安全检测还有问题',
        content: lines.join('\n\n') + (report.ok ? '' : '\n\n详见 docs/CONTENT_SECURITY.md'),
        showCancel: false,
        confirmText: '知道了'
      })
    },

    /** 去工具箱 */
    onGoTools () {
      this.goHome()
    },

    /** 去「发现」看工具路线图（发现已不是 Tab，从我的进入） */
    onGoDiscover () {
      wx.navigateTo({
        url: '/pages/discover/discover',
        fail: function () {
          dialog.toast('打开失败，请稍后重试')
        }
      })
    },

    onShareAppMessage () {
      return {
        title: '工具百宝囊｜图片转换、压缩、加水印，好用的小工具集合',
        path: '/pages/index/index'
      }
    },

    onShareTimeline () {
      return { title: '工具百宝囊｜图片处理与实用小工具' }
    }
  })
)

/**
 * ============================================================================
 *  工具箱首页（Tab1）
 * ----------------------------------------------------------------------------
 *  结构：搜索框 → 分类标签（横向滑动）→ 推荐位 → 2 列彩色工具卡片
 *  数据：全部来自 config/tools.js 的注册表，新增工具不用改本页代码
 *        · 搜索：按名称 / 说明 / 短名 / 标签匹配
 *        · 标签：只显示真有工具的分类
 *        · 推荐位：推荐最新上线的工具（有筛选时自动隐藏，避免与列表重复）
 * ============================================================================
 */
const { createToolkitPage } = require('../../utils/page.js')
const util = require('../../utils/util.js')
const dialog = require('../../utils/dialog.js')
const cloud = require('../../utils/cloud.js')
const toolRegistry = require('../../config/tools.js')

/** 分类中文名（注册表里已有，这里取一份用于标签） */
function getCategoryName (key) {
  const found = (toolRegistry.categories || []).filter(function (c) {
    return c.key === key
  })[0]
  return found ? found.name : key
}

Page(
  createToolkitPage({
    data: {
      /** 搜索关键词 */
      keyword: '',
      /** 当前选中的分类（'' = 全部） */
      activeCat: '',
      /** 分类标签（只包含真有工具的分类） */
      chips: [],
      /** 当前展示的工具卡片（筛选时为平铺结果） */
      list: [],
      /** 分组展示（「全部」视图按类别分节） */
      groups: [],
      /** 热门推荐轮播（4 个功能工具，配置在 config/tools.js 的 hot 数组） */
      hot: [],
      /** 当前轮播到第几屏（自定义指示点用） */
      hotIndex: 0,
      /** 区块标题 */
      sectTitle: '热门工具',
      /** 是否处于筛选状态 */
      filtering: false,
      /** 云环境是否就绪（未就绪时给出配置提示，便于开发调试） */
      cloudReady: false,
      /**
       * 是否开发版/体验版
       * 首页那句「云环境未配置，上线前请…」是给开发者看的，
       * **正式版绝不能出现**（真实用户看到"上线前请配置"只会觉得这是个半成品）。
       */
      isDev: false
    },

    onLoad () {
      const app = getApp()
      this.setData({
        cloudReady: !!(app && app.globalData.cloudReady),
        isDev: cloud.getEnvVersion() !== 'release',
        /** 轮播内容是静态的，载入时取一次即可 */
        hot: toolRegistry.getHotTools()
      })
      this.refreshList()
    },

    /**
     * 按「关键词 + 分类」重算要展示的列表
     * 全部是纯数据运算，不涉及网络，输入即时响应
     */
    refreshList () {
      const all = toolRegistry.getDisplayTools()
      const keyword = String(this.data.keyword || '').trim().toLowerCase()
      const activeCat = this.data.activeCat
      const filtering = !!keyword || !!activeCat

      // 分类标签：只列出真有工具的分类（数量随注册表自动变化）
      const chips = []
      ;(toolRegistry.categories || []).forEach(function (cat) {
        const count = all.filter(function (t) {
          return t.category === cat.key
        }).length
        if (count > 0) chips.push({ key: cat.key, name: cat.name, count: count })
      })

      /**
       * 热门推荐由顶部轮播位展示（配置在 config/tools.js 的 hot 数组）。
       * 注意：**不把推荐工具从下面的分类列表里剔除** —— 4 个推荐里 3 个是图片工具，
       * 剔除会让「图片工具」分类少掉大半，反而显得残缺。
       * 轮播是额外的高亮，不替代分类列表。
       */
      let list = all

      // 分类筛选
      if (activeCat) {
        list = list.filter(function (t) {
          return t.category === activeCat
        })
      }

      // 关键词筛选：名称 / 短名 / 说明 / 标签 命中任一即可
      if (keyword) {
        list = list.filter(function (t) {
          const hay = [t.name, t.shortName, t.desc, t.tagLine].join(' ').toLowerCase()
          return hay.indexOf(keyword) > -1
        })
      }

      /**
       * 分组：「全部」视图按类别分节展示（图片工具 / 钱与工资 / …）
       * 一旦有筛选就切成平铺列表 —— 筛完还分节会让结果显得零碎。
       */
      let groups = []
      if (!filtering) {
        const catOrder = {}
        const catMeta = {}
        ;(toolRegistry.categories || []).forEach(function (c) {
          catOrder[c.key] = c.order || 99
          catMeta[c.key] = c
        })
        /**
         * 「全部」视图只放每个分类的基础工具（getHomeTools 过滤掉 showInAll:false 的），
         * 图片分类多出来的 5 个新工具走「更多」页，避免首页越铺越长。
         */
        const bucket = {}
        toolRegistry.getHomeTools().forEach(function (t) {
          ;(bucket[t.category] = bucket[t.category] || []).push(t)
        })
        groups = Object.keys(bucket)
          .sort(function (a, b) {
            return (catOrder[a] || 99) - (catOrder[b] || 99)
          })
          .map(function (key) {
            const meta = catMeta[key] || { name: key, desc: '' }
            return {
              key: key,
              name: meta.name,
              desc: meta.desc || '',
              count: bucket[key].length,
              /** 图片 / 钱与工资有独立的「更多」页；其余分类点标题仍是筛选 */
              more: key === 'image' || key === 'money',
              tools: bucket[key]
            }
          })
      }

      this.setData({
        chips: chips,
        list: list,
        groups: groups,
        filtering: filtering,
        sectTitle: filtering ? '找到 ' + list.length + ' 个工具' : '全部工具'
      })
    },

    /* ==================== 搜索与筛选 ==================== */

    onSearchInput (e) {
      this.setData({ keyword: e.detail.value })
      this.refreshList()
    },

    onClearSearch () {
      this.setData({ keyword: '' })
      this.refreshList()
    },

    onChipTap (e) {
      const key = e.currentTarget.dataset.key || ''
      this.setData({ activeCat: key === this.data.activeCat ? '' : key })
      this.refreshList()
    },

    /** 分类标题点击：图片 / 钱与工资去「更多」页，其余仍是筛选 */
    onSectTap (e) {
      const key = e.currentTarget.dataset.key || ''
      if (key === 'image') {
        this.onMoreImageTools()
        return
      }
      if (key === 'money') {
        this.onMoreMoneyTools()
        return
      }
      this.setData({ activeCat: key === this.data.activeCat ? '' : key })
      this.refreshList()
    },

    /** 打开「更多图片工具」 */
    onMoreImageTools () {
      wx.navigateTo({
        url: '/pages/image-tools/image-tools',
        fail: function () {
          dialog.toast('打开失败，请稍后重试')
        }
      })
    },

    /** 打开「更多钱与工资工具」 */
    onMoreMoneyTools () {
      wx.navigateTo({
        url: '/pages/money-tools/money-tools',
        fail: function () {
          dialog.toast('打开失败，请稍后重试')
        }
      })
    },

    onResetFilter () {
      this.setData({ keyword: '', activeCat: '' })
      this.refreshList()
    },

    /* ==================== 跳转 ==================== */

    /** 点轮播里的推荐工具 */
    onHotTap (e) {
      const tool = toolRegistry.getToolById(e.currentTarget.dataset.id)
      this.openTool(tool)
    },

    /** 轮播翻页：同步自定义指示点 */
    onHotChange (e) {
      this.setData({ hotIndex: e.detail.current })
    },

    /** 点工具卡片 */
    onToolTap (e) {
      const dataset = e.currentTarget.dataset || {}
      const tool = toolRegistry.getToolById(dataset.id)
      this.openTool(
        tool || {
          name: dataset.name,
          status: dataset.status,
          path: dataset.path,
          isTab: dataset.isTab
        }
      )
    },

    /** 统一的工具打开逻辑（含未上线提示、tabBar 兼容与失败兜底） */
    openTool (tool) {
      if (!tool) return
      if (tool.status !== 'online') {
        dialog.toast('「' + tool.name + '」正在开发中，敬请期待')
        return
      }
      if (!tool.path) {
        dialog.toast('工具地址未配置')
        return
      }
      util.log('[index] 打开工具', tool.id, tool.path)

      const onFail = function (err) {
        util.warn('[index] 打开工具失败', tool.path, err)
        dialog.toast('打开失败，请稍后重试')
      }

      /**
       * 两种页面要用不同的打开方式，顺序反过来就会失败：
       *   · 普通页面：navigateTo 可用，switchTab 会失败
       *   · tabBar 页面：switchTab 可用，navigateTo 会失败
       * 所以先按注册表里的 isTab 选主路径，再互相兜底 ——
       * 这样"有 tabBar / 没 tabBar"两种配置下都能打开。
       */
      if (tool.isTab) {
        wx.switchTab({
          url: tool.path,
          fail: function () {
            wx.navigateTo({ url: tool.path, fail: onFail })
          }
        })
        return
      }

      wx.navigateTo({
        url: tool.path,
        fail: function () {
          wx.switchTab({ url: tool.path, fail: onFail })
        }
      })
    },

    /** 去看工具路线图 */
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
        title: '工具百宝囊｜图片格式转换、压缩、加水印、九宫格全免费',
        path: '/pages/index/index'
      }
    },

    onShareTimeline () {
      return { title: '工具百宝囊｜免费图片工具箱' }
    }
  })
)

# 新增一个工具（公共底层零改动）

本项目的核心设计目标是：**新增工具 = 新增一个独立目录 + 注册一行配置**。
广告、次数、权限拦截、弹窗、文件能力、后端适配全部由公共底层提供，不需要重复开发，也**不允许**修改公共代码。

> **两个已完成范例，建议先照着看**：
> - [`pages/tools/image-convert/`](../pages/tools/image-convert/image-convert.js) —— 最简单形态，含「原生不支持格式走后端」的预留分支；
> - [`pages/tools/image-compress/`](../pages/tools/image-compress/image-compress.js) —— 含多模式参数 UI 与工具私有 `config.js`，引擎在 [`compressor.js`](../pages/tools/image-compress/compressor.js)。

---

## 第 1 步：新建独立工具目录

```
pages/tools/<你的工具名>/
├── <你的工具名>.js        # 页面逻辑（用 createToolkitPage 包装）
├── <你的工具名>.wxml      # 页面结构
├── <你的工具名>.wxss      # 页面样式
├── <你的工具名>.json      # 页面配置（通常只需 usingComponents: {}）
├── config.js             # 工具私有配置（模式列表、默认参数、阈值）
└── engine.js             # （可选）工具私有的算法/转换引擎
```

> 目录内部想怎么组织都可以，公共层不关心；但**不要把工具逻辑写进 `utils/`**。
>
> **配置放哪里**：全局通用能力（云环境、广告位、次数阈值、文件大小限制、后端模式）在根目录 `config.js`；
> **工具自身的参数一律放在工具目录的 `config.js`**（参考 [`../pages/tools/image-compress/config.js`](../pages/tools/image-compress/config.js)），
> 这样新增工具时不会与其他人改同一个配置文件、也不会互相影响。

## 第 2 步：注册到 app.json

在 `app.json` 的 `pages` 数组中追加页面路径（放在最后即可，不影响首页）：

```json
"pages": [
  "pages/index/index",
  "pages/tools/image-convert/image-convert",
  "pages/tools/your-tool/your-tool"
]
```

## 第 3 步：编写页面（模板直接复制）

### `<你的工具名>.js`

```js
/**
 * 工具：XXX
 * 单工具业务代码，公共变现逻辑由 utils/page.js 注入
 */
const { createToolkitPage } = require('../../../utils/page.js')
const config = require('../../../config.js')
const util = require('../../../utils/util.js')
const dialog = require('../../../utils/dialog.js')

const TOOL_ID = 'your-tool' // ⚠️ 必须与 config/tools.js 中的 id 一致

Page(
  createToolkitPage({
    data: {
      // 工具自己的数据（会与公共 quotaState / adModal 合并）
      running: false,
      result: null
    },

    onLoad () {
      // 公共层已自动完成：次数预取 + 广告预加载
    },

    /** 工具主流程：次数拦截 → 执行 → 成功后扣减 */
    async onRun () {
      if (this.data.running) return

      // ① 次数拦截：不足时自动弹出广告解锁弹窗，用户看完广告并领取成功后返回 true
      const granted = await this.requireQuota()
      if (!granted) return

      this.setData({ running: true })
      try {
        // ② 执行工具逻辑（本地算法 / Canvas / 或 request.convertFile 走后端）
        const output = await doSomething()
        if (!output.ok) {
          dialog.toast(output.msg || '处理失败')
          return // 失败不扣次数
        }

        this.setData({ result: output })

        // ③ 成功后扣减次数（requestId 用于幂等，防止重复点击/网络重试重复扣费）
        await this.consumeQuota({ toolId: TOOL_ID, requestId: util.uuid('yourtool') })
      } catch (err) {
        dialog.error(err, '处理失败，请重试')
      } finally {
        this.setData({ running: false })
      }
    },

    onShareAppMessage () {
      return { title: 'XXX 工具', path: '/pages/index/index' }
    }
  })
)
```

### `<你的工具名>.wxml`

```html
<navigation-bar title="XXX 工具" back="{{true}}"></navigation-bar>

<scroll-view class="scrollarea" scroll-y enhanced show-scrollbar="{{false}}">
  <view class="page-body">
    <!-- ① 剩余次数（公共组件，全局已注册，无需改 json；纯展示，不需要绑定事件） -->
    <quota-bar
      remaining="{{quotaState.remaining}}"
      free="{{quotaState.free}}"
      bonus="{{quotaState.bonus}}"
      loading="{{quotaState.loading}}"
      available="{{quotaState.available}}"
    />

    <!-- ② 工具自己的 UI -->
    <view class="card">
      <view class="card-title">工具区域</view>
      <button class="btn-primary" disabled="{{running}}" bindtap="onRun">
        {{running ? '处理中…' : '开始处理'}}
      </button>
    </view>
  </view>
</scroll-view>

<!-- ③ 广告解锁弹窗（公共组件，id 固定为 adUnlockModal）
     只在次数不足、需要放行时由 requireQuota() 弹起，工具页不要自己加广告按钮 -->
<ad-unlock-modal
  id="adUnlockModal"
  visible="{{adModal.visible}}"
  loading="{{adModal.loading}}"
  title="{{adModal.title}}"
  content="{{adModal.content}}"
  reward-per-ad="{{adModal.rewardPerAd}}"
  bind:confirm="onAdUnlockConfirm"
  bind:cancel="onAdUnlockCancel"
/>
```

> **注意**：本工具页**不需要**写「看广告 +1」按钮。用户主动补充次数的入口统一在
> 「我的」页（[`pages/more/more`](../pages/more/more.js)）；工具页只在次数不足时弹一次解锁弹窗，
> 这样工具页保持干净，也避免用户误点广告。

### `<你的工具名>.json`

```json
{
  "usingComponents": {},
  "navigationStyle": "custom",
  "backgroundColor": "#f5f6fa"
}
```

### `<你的工具名>.wxss`

```css
page {
  height: 100vh;
  display: flex;
  flex-direction: column;
}
.scrollarea {
  flex: 1;
  overflow-y: hidden;
}
/* 其余样式：直接复用 app.wxss 里的通用件 */
```

> **设计规范（新增工具必须遵守，否则风格会散）**
> 1. **不许写硬编码色值**：颜色一律用 `app.wxss` 里的 CSS 变量（`var(--c-signal)` 等）。
>    工程自检会扫描页面/组件 WXSS，出现 `#xxxxxx` 直接报错。唯一例外是 `slider`/`switch`
>    的颜色只能写在 WXML 属性里（组件属性不支持 CSS 变量）。
> 2. **字号只用六档阶梯**：`--fs-readout / --fs-title / --fs-body / --fs-sub / --fs-note`，
>    不要再写 21rpx、23rpx 这类碎值。
> 3. **圆角三档**：小件 `var(--radius-s)`、卡片与图标块 `var(--radius)`、主按钮 `var(--radius-pill)`。
> 4. **不用阴影、不用边框、不用渐变**：白卡片落在浅灰台面上，靠色差分层；
>    卡片内部的分隔才用 1rpx 刻线（`var(--c-rule)`）。
> 5. **品牌红只给四件事**：主行动、当前选中、激活 Tab、刻度指示。不要拿它做装饰。
> 6. **直接复用的通用件**：`.panel` `.panel-head`（含 `__idx` / `__title` / `__meta` / `__icon`）、
>    `.frame` + 四角（取景框）、`.ruler`（刻度尺）、`.readout-bar`（前后对比读数）、
>    `.spec`（键值规格行）、`.tip-list`（刻线说明列表）、`.btn-primary` / `.btn-quiet`、
>    `.tag`、`.readout`（tabular 数字）、`.module` / `.grid` / `.grid__item` / `.grid__tile`（首页模块网格）。
> 7. **数值必须带单位、tabular 对齐**：工具页的数字都要能逐位比较。
> 8. **图标**：不要用 emoji，也不要用图片。图标库在 [`assets/icons.wxss`](../assets/icons.wxss)
>    （由 `.design/gen-icons.js` 生成，20 个矢量图标，掩膜实现可任意染色）：
>    ```html
>    <view class="icon icon-format icon--lg icon--image"></view>
>    ```
>    尺寸 `.icon--sm(32) / 默认(40) / --lg(56) / --xl(72)`；
>    染色 `.icon--ink / --etch / --faint / --signal / --image / --document / --media / --utility / --mute / --white`。
>    新增图标：在 `.design/gen-icons.js` 的 `ICONS` 里加一条 24×24 的 SVG 路径，跑 `node .design/gen-icons.js`。
> 9. **新增工具时在 `config/tools.js` 里给它 `icon`（图标库里的名字）、`category`、`shortName`（4 字以内，
>    首页 4 列网格只有 1/4 屏宽）**，首页会自动渲染成「圆角图标块 + 名称」，颜色随分类走。
>
> 完整设计说明见 [`.design/DESIGN_PLAN.md`](../.design/DESIGN_PLAN.md)。

## 第 4 步：注册到工具注册表（首页自动出现入口）

编辑 `config/tools.js`，在 `tools` 数组追加：

```js
{
  id: 'your-tool',                       // ⚠️ 与页面 TOOL_ID 一致
  name: 'XXX 工具',                       // 完整名称（发现页、结果页用）
  shortName: 'XXX',                      // 首页 4 列网格用，4 字以内
  desc: '一句话介绍',
  icon: 'format',                        // 图标库里的名字（assets/icons.wxss）
  path: '/pages/tools/your-tool/your-tool',
  category: 'utility',                   // 对应 categories 中的 key，决定图标块配色
  status: 'online',                      // 开发中填 coming（首页网格里降透明度）
  engine: 'local',                       // local | cloud | python
  cost: 1,                               // 单次消耗次数
  hot: false,                            // true 则同时出现在首页「热门工具」模块
  tags: ['标签1'],
  order: 10,
  showInAll: false                       // 可选：false 时只在「更多」页展示，不在首页「全部」里
}
```

首页会**自动渲染**新工具（分类模块 + 4 列网格都是数据驱动），无需修改 `pages/index/*` 任何代码。

## 第 5 步：登记云端消耗规则

编辑 `cloudfunctions/quota/config.js` 的 `tools`：

```js
tools: {
  'your-tool': { cost: 1, dailyLimit: 0 }   // dailyLimit: 0 表示不限制
}
```

改完后 **重新上传部署云函数 `quota`**。否则未登记的工具会使用 `defaultCost`（默认 1 次）。

---

## 公共能力速查（工具页可直接用）

| 能力 | 用法 | 来源 |
| --- | --- | --- |
| 次数拦截（含广告解锁） | `await this.requireQuota()` → `Boolean` | `utils/page.js` |
| 扣减次数 | `await this.consumeQuota({ toolId, requestId })` | `utils/page.js` |
| 刷新次数 | `await this.refreshQuota(true)` | `utils/page.js` |
| 主动弹出广告解锁 | `this.openAdUnlockModal()` → `Promise<Boolean>` | `utils/page.js` |
| 跳转「我的」/ 首页 | `this.goMine()` / `this.goHome()`（tabBar 必须用 switchTab） | `utils/page.js` |
| 次数变化监听 | 页面定义 `onQuotaChange(state) {}` | `utils/page.js` |
| 轻提示 / 确认框 / 加载 | `dialog.toast()` `dialog.confirm()` `dialog.loading()` | `utils/dialog.js` |
| 选择图片 / 校验 / 预览 / 保存相册 | `file.chooseImage()` `file.validateImage()` `file.previewImage()` `file.saveImageToAlbum()` | `utils/file.js` |
| 文件体积 / 图片宽高 | `file.getFileSize(path)` `file.getImageInfo(src)` | `utils/file.js` |
| 后端转换（PDF/Office/视频） | `request.convertFile({ filePath, targetFormat })` | `utils/request.js` |
| 上传进度 / 结果下载 | `file.uploadFile()` `file.downloadFile()` | `utils/file.js` |
| 通用工具 | `util.formatBytes()` `util.uuid()` `util.todayKey()` `util.throttle()` | `utils/util.js` |

---

## 两种引擎模式的写法差异

**A. 前端本地算力（如 Canvas 图片处理）**

```js
const output = await myEngine.convert({ ... })   // 工具私有 engine.js
```

**B. 后端算力（PDF / Office / 视频等）**

```js
const request = require('../../../utils/request.js')

if (!request.isBackendEnabled()) {
  dialog.guide({ title: '功能准备中', content: '该功能需要云端转换服务，敬请期待' })
  return
}
const output = await request.convertFile({
  filePath: source.path,
  targetFormat: 'pdf',
  onProgress: (p) => this.setData({ percent: p.progress })
})
```

两种模式都使用**同一套** `requireQuota()` / `consumeQuota()` 变现逻辑，切换后端时前端业务代码不用改。

---

## 开发规范红线

1. ❌ 不要在工具页直接 `wx.cloud.callFunction` 操作次数——必须走 `utils/quota.js`；
2. ❌ 不要在前端判断「够不够次数就放行」——`requireQuota()` 内部会强制走服务端校验；
3. ❌ 不要在工具执行前扣减次数——必须「成功后才扣减」，失败不扣费；
4. ❌ 不要把工具逻辑写进 `utils/` 或 `components/`——那会破坏「公共底层零改动」的架构；
5. ❌ 不要硬编码广告位、次数阈值、文件上限——一律走 `config.js`；
6. ✅ 新工具默认写入 `status: 'coming'` 先行联调，验收通过后再改为 `'online'`。

<div align="center">
  <img src="logo/a-toolbox-512.png" width="108" alt="工具百宝囊 Logo">
  <h1>工具百宝囊 · ToolKit</h1>
  <p><b>29 个随手可用的小工具，绝大多数的处理都在你手机本地完成</b><br>
  微信原生小程序（WXML / WXSS / JS）+ 微信云开发 · 导入即可编译 · 前端零第三方依赖</p>

  <p>
    <img src="https://img.shields.io/badge/微信小程序-原生-07C160?logo=wechat&logoColor=white" alt="微信原生小程序">
    <img src="https://img.shields.io/badge/工具-29-2563EB" alt="29 个工具">
    <img src="https://img.shields.io/badge/前端依赖-0-16A34A" alt="前端零依赖">
    <img src="https://img.shields.io/badge/云开发-CloudBase-FF6A00" alt="微信云开发">
  </p>
</div>

---

## 简介

一个用 **微信原生技术栈**写成的多功能工具箱小程序：图片处理、工资社保计算、学习考试、日期时间、生活单位换算、文本与密码，一共 **29 个工具**。

设计目标是「**零服务器算力成本**」：

- **11 个图片工具**全部在手机本地用 Canvas 2D 与纯 JavaScript 完成，不经过服务器（BMP / ICO / PDF 都是自己打包的编码器）；
- **16 个计算工具 + 2 个文本工具**是纯本机数学运算，秒出结果；
- 云端只承担两件事：**内容安全检测**（微信审核强制项）与**可选的次数 / 激励视频广告体系**（当前默认关闭，全站免费不限次）。

整个项目**没有前端 npm 依赖、没有构建步骤**，用微信开发者工具打开目录即可编译运行。

## 目录

[工具清单](#工具清单29) · [快速开始](#快速开始) · [项目结构](#项目结构) · [架构分层](#架构分层) · [关键机制](#关键机制) · [能力与边界](#能力与边界) · [配置速查](#配置速查) · [新增工具](#新增一个工具) · [文档索引](#文档索引)

---

## 工具清单（29）

### 图片工具 · 11

| 工具 | 核心能力 |
| --- | --- |
| [图片格式转换](pages/tools/image-convert/image-convert.js) | JPG / PNG / BMP / ICO 互转，画质可调；BMP 与 ICO 由纯 JS 编码器打包 |
| [图片压缩](pages/tools/image-compress/image-compress.js) | 智能压缩 / 指定画质 / 压到目标体积（二分逼近） |
| [图片加水印](pages/tools/watermark/watermark.js) | 文字水印、字号颜色透明度、九宫格定位、平铺防盗 |
| [九宫格切图](pages/tools/grid-cut/grid-cut.js) | 一张图切九块，正方形居中裁切，逐块保存 |
| [长图拼接](pages/tools/image-stitch/image-stitch.js) | 多图纵向 / 横向拼接，间距对齐可调，超长自动缩放 |
| [图片尺寸调整](pages/tools/image-resize/image-resize.js) | 证件照 / 头像 / 方图 / 自定义，毫米↔像素按 300dpi 换算，三种缩放方式 |
| [图片转 PDF](pages/tools/image-to-pdf/image-to-pdf.js) | 多图合成 PDF，按选择顺序排页，贴合图片 / A4 两种页面 |
| [图片信息与隐私](pages/tools/image-exif/image-exif.js) | 查看 EXIF（相机 / 时间 / 曝光 / GPS），JPG、PNG 无损清除元数据 |
| [图片边框圆角](pages/tools/image-frame/image-frame.js) | 白边 / 卡片 / 拍立得 / 深色边框 / 圆角，留白与背景色可调 |
| [批量压缩与水印](pages/tools/image-batch/image-batch.js) | 一次 9 张，批量压缩或批量加水印，逐张 / 全部保存 |
| [图片取色器](pages/tools/image-color/image-color.js) | 点图取色，HEX / RGB / HSL，自动提取主要配色 |

### 计算工具 · 16

一套共享的配置驱动框架（[`components/calc-form`](components/calc-form/calc-form.js) + [`utils/calc.js`](utils/calc.js)），每个工具只需要写一份 `config.js`。

| 分类 | 工具 | 核心能力 |
| --- | --- | --- |
| 钱与工资 | [工资计算器](pages/tools/calc-salary/config.js) | 五险一金 / 六险二金 + 累计预扣预缴个税 → 月均到手、全年到手、税负率 |
| 钱与工资 | [社保公积金明细](pages/tools/calc-insurance/config.js) | 逐项拆开养老 / 医疗 / 失业 / 公积金 / 补充医疗 / 企业年金，并算单位缴纳 |
| 钱与工资 | [个税反算](pages/tools/calc-nettax/config.js) | 想到手多少 → 二分法反推税前（带正算复核） |
| 钱与工资 | [房贷计算器](pages/tools/calc-loan/config.js) | 等额本息 / 等额本金对比：月供、总利息、总还款 |
| 钱与工资 | [人民币大写](pages/tools/calc-rmb/config.js) | 报销开票用的规范大写金额，「零」的位置按财务规则处理 |
| 钱与工资 | [年终奖个税](pages/tools/calc-bonus-tax/config.js) | 全年一次性奖金单独计税：月均查表、速算扣除、税后到手 |
| 钱与工资 | [折扣与满减](pages/tools/calc-discount/config.js) | 折扣叠加满减后的实付金额、省多少、相当于几折 |
| 学习考试 | [加权平均成绩](pages/tools/calc-grade/config.js) | 按学分加权平均分，同时给出等权平均做对比 |
| 学习考试 | [GPA 绩点](pages/tools/calc-gpa/config.js) | 学分加权平均绩点，支持 4.0 / 4.5 / 5.0 制 |
| 学习考试 | [考试倒计时](pages/tools/calc-gaokao/config.js) | 默认下一个 6 月 7 日（高考），可改成任意考试日期 |
| 日期时间 | [日期计算器](pages/tools/calc-date/config.js) | 两日期相差天数（含 / 不含起始当天）、往后推 N 天 |
| 日期时间 | [年龄与工龄](pages/tools/calc-age/config.js) | 精确到天的周岁 / 工龄、下一个生日、星座 |
| 日期时间 | [工作日计算](pages/tools/calc-workdays/config.js) | 两日期之间的工作日与周末天数，可手动扣减节假日 |
| 生活常用 | [单位换算](pages/tools/calc-unit/config.js) | 长度 / 重量 / 面积 / 体积 / 数据 / 速度 / 温度，含市制单位 |
| 生活常用 | [BMI 计算](pages/tools/calc-bmi/config.js) | BMI 与正常体重范围，分级用中国标准（24 / 28） |
| 生活常用 | [纸张像素换算](pages/tools/calc-paper/config.js) | A4 / A3 / 证件照在指定 DPI 下对应多少像素 |

### 文本工具 · 2

| 工具 | 核心能力 |
| --- | --- |
| [文本工具箱](pages/tools/text-toolkit/text-toolkit.js) | JSON 格式化 / 压缩、时间戳与日期互转、Base64、URL 编解码、字数统计 |
| [随机密码生成](pages/tools/password-generator/password-generator.js) | 8~32 位，可选大小写 / 数字 / 符号，排除易混淆字符，显示强度 |

> **首页只展示每个分类的前 6 个基础工具**，其余收在分类标题右侧的「更多 ›」里
> （[`pages/image-tools`](pages/image-tools/image-tools.js)、[`pages/money-tools`](pages/money-tools/money-tools.js)），
> 避免首页越铺越长。这是注册表里 `showInAll: false` 控制的，不是硬编码。

---

## 快速开始

> 只需要微信开发者工具，**不需要装任何前端依赖**。

### 1. 导入项目

微信开发者工具 → 导入项目 → 选择本目录 → 填入**你自己的小程序 AppID**。

同时把 [`project.config.json`](project.config.json) 里的 `appid` 改成你的（仓库里是作者的 AppID）。

> ⚠️ 必须是**小程序** AppID，不能用小游戏 AppID，否则会报 `game.json 不存在` 且看不到自定义导航栏。

### 2. 开通云开发，填环境 ID

开发者工具 → 云开发 → 开通 → 复制「环境 ID」，填入 [`config.js`](config.js)：

```js
cloud: { envId: '你的云环境ID' }
```

### 3. 部署云函数

在「资源管理器 → cloudfunctions」里，对以下三个目录分别右键 →
**上传并部署：云端安装依赖**：

| 云函数 | 作用 | 是否必需 |
| --- | --- | --- |
| [`quota`](cloudfunctions/quota/index.js) | 次数与权益（初始化 / 扣减 / 广告奖励 / 每日重置） | 当前停用，建议先部署，避免调用报错 |
| [`secCheck`](cloudfunctions/secCheck/index.js) | 内容安全检测（`imgSecCheck` / `msgSecCheck`） | **提审必部署**，否则选图会失败 |
| [`convertProxy`](cloudfunctions/convertProxy/index.js) | 重型转换后端网关（对接 Python） | 首期不启用，建议部署占位 |

`secCheck` 部署后在云开发控制台把**超时时间调到 20 秒**（默认 3 秒，冷启动很容易超时）。

### 4. 配置数据库安全规则（防作弊关键）

集合 `user_quota`、`quota_logs` 首次调用时会自动创建，接着把它们的安全规则都设为：

```json
{ "read": false, "write": false }
```

即「仅云函数（管理端）可读写」。详见 [`database/README.md`](database/README.md)。

### 5. 声明隐私接口（**审核必做**）

微信公众平台 → 设置 → 服务内容声明 → 用户隐私保护指引，声明：

- 「相册（仅写入）权限」—— 保存处理后的图片到相册；
- 「选中的照片或视频信息」—— 读取用户选择的图片进行处理。

未声明会导致相关接口在真机上直接失败。

### 6.（可选）接入激励视频广告

拿到流量主与广告位 ID 后，改 [`config.js`](config.js) 两处，并重新部署 `quota`：

```js
ad:    { enabled: true, rewardedVideoAdUnitId: 'adunit-你的广告位ID' },
quota: { enforce: true }   // 打开后才会出现次数 UI 与解锁弹窗
```

> **前 5 步没做完也能跑**：云环境未配置时，开发版 / 体验版会自动降级为「本地模拟次数 + 模拟广告」，
> 方便先验收 UI 与交互；正式版强制关闭模拟（见 [`utils/cloud.js`](utils/cloud.js) 的 `canMock`）。

---

## 项目结构

```
ToolKit/
├── app.js / app.json / app.wxss        # 入口 / 页面注册 / 全局样式与设计 token
├── config.js                           # ⭐ 全局可配置项（云环境、广告、次数、文件上限、后端开关）
├── project.config.json                 # 开发者工具项目配置（记得换成自己的 AppID）
├── .eslintrc.js / sitemap.json
│
├── config/
│   └── tools.js                        # ⭐ 工具注册表：29 个工具 + 6 个分类 + 热门位
│
├── pages/
│   ├── index/                          # 首页：搜索 + 分类标签 + 热门轮播 + 分组卡片
│   ├── discover/                       # 「清单」页：全部工具、开发中、设置入口
│   ├── more/                           # 设置与云环境自检（开发版可见）
│   ├── image-tools/  money-tools/      # 分类「更多」页
│   └── tools/                          # 29 个工具页，一个工具一个自包含目录
│       ├── image-convert/              #   config.js + encoder.js + converter.js + 4 个页面文件
│       ├── image-compress/             #   config.js + compressor.js + 页面文件
│       ├── calc-salary/                #   只有 config.js（计算框架复用）
│       └── ...
│
├── components/                         # 全局公共组件（app.json 已注册）
│   ├── navigation-bar/                 # 自定义导航栏
│   ├── calc-form/                      # 计算器表单：按字段定义渲染六种输入
│   ├── quota-bar/                      # 剩余次数读数条（次数关闭时不渲染）
│   └── ad-unlock-modal/                # 次数不足时的广告解锁弹窗
│
├── utils/                              # ⭐ 公共底层：业务无关，新增工具零修改
│   ├── cloud.js      # 云开发封装（含开发期本地降级）
│   ├── quota.js      # 次数校验（获取 / 扣减 / 广告奖励）
│   ├── ad.js         # 激励视频加载、播放、回调、防白嫖
│   ├── file.js       # 选图 / 校验 / 预览 / 保存 / 上传（统一入口，接内容安全）
│   ├── sec-check.js  # 图片与文字内容安全检测
│   ├── dialog.js     # 提示 / 确认 / 加载 / 解锁弹窗
│   ├── page.js       # 工具页 Mixin：把变现与文件能力注入页面
│   ├── calc.js       # 计算器页面工厂 + 日期数值工具
│   ├── china-tax.js  # 五险一金 / 六险二金口径与个税算法（三处工具共用）
│   ├── canvas.js     # Canvas 绘制与导出公共函数
│   ├── request.js    # 统一后端请求（预留 Python 后端适配位）
│   └── util.js / local-mock.js
│
├── cloudfunctions/
│   ├── quota/                          # 次数与权益核心（服务端权威）
│   ├── secCheck/                       # 内容安全（云调用 imgSecCheck / msgSecCheck）
│   └── convertProxy/                   # 重型转换网关（container / http 两种后端模式）
│
├── assets/                             # icons.wxss（掩膜矢量图标）+ 工具页公共样式
├── database/                           # 集合、索引与安全规则说明
├── docs/                               # 部署、新增工具、内容安全、Python 后端文档
└── .design/                            # 设计语言与预览生成器（已排除出小程序包）
```

---

## 架构分层

| 层 | 位置 | 职责 |
| --- | --- | --- |
| **公共底层** | `config.js`、`utils/`、`components/` | 广告、次数、弹窗、文件、内容安全、云函数调用、后端适配。新增工具**零修改** |
| **前端交互层** | 各工具页的 `*.wxml` / `*.wxss` | 只做界面与交互 |
| **本地算力层** | 工具目录内的 `*.js`（如 `converter.js`） | Canvas、纯 JS 编码 / 解码等本机计算 |
| **服务端层** | `cloudfunctions/` | 次数与权益校验、内容安全检测，客户端无法绕过 |

新增工具时**不要**改公共底层；页面 js 用 `createToolkitPage({...})` 包一层，就自动获得
次数校验、文件选择、内容安全与云函数降级能力。

---

## 关键机制

### 1. 内容安全（审核强制项）

所有图片工具统一从 [`utils/file.js`](utils/file.js) 的 `chooseImage()` 入口进图，**选完即检**；
水印文字在生成前再检一次，没有旁路入口。

- 送检图片压缩到最长边 720px、质量 60（约 40~80KB），上传 `sec-tmp/` 后**检测完立即删除**；
- 检测不通过时界面只提示「图片 / 文字含违规信息」，不展示命中类别与置信度（细节只写云函数日志）；
- 检测服务本身出错时默认 **fail-closed**（宁可提示不可用，也不放行未检内容），
  开发版可用 `secCheck.failOpenInDev` 临时放行。

详见 [`docs/CONTENT_SECURITY.md`](docs/CONTENT_SECURITY.md)。

### 2. 次数与广告（默认关闭，代码保留）

当前 [`config.js`](config.js) 里 `quota.enforce = false`、`ad.enabled = false`，
**全站免费、不限次数**：次数读数条整行不渲染，解锁弹窗不会触发，「我的」页里的看广告入口也不出现。

代码没有删，只是不展示 —— 打开上面两个开关即可恢复完整闭环：

```
看激励视频 → 完整播放（isEnded）→ 云函数 quota(reward) 发放
工具执行成功 → 云函数 quota(use) 扣减 1 次（失败不扣、requestId 幂等）
```

防作弊要点：集合禁客户端读写、`cost` 由服务端决定、`requestId` 幂等、
奖励最小间隔与持有上限、每日使用上限兜底、`reset` 接口拒绝客户端调用。

### 3. 云函数接口（`quota`）

统一返回 `{ success, code, msg, data }`。

| action | 说明 |
| --- | --- |
| `init` | 初始化用户并查询次数（跨天惰性重置） |
| `use` | 扣减次数（工具执行成功后调用，带 `requestId` 幂等） |
| `reward` | 激励视频奖励 |
| `reset` | 每日重置（仅定时触发器，客户端调用返回 `FORBIDDEN`） |
| `ping` | 健康检查 |

### 4. 隐私接口

`wx.chooseMedia` 与 `wx.saveImageToPhotosAlbum` 属于隐私接口，必须在小程序后台声明后才会生效，
见[快速开始第 5 步](#5-声明隐私接口审核必做)。

---

## 能力与边界

### 输出格式

| 格式 | 实现方式 | 保存到相册 | 说明 |
| --- | --- | --- | --- |
| **JPG** | 微信 Canvas 原生编码 | ✅ | 有损，画质可调 |
| **PNG** | 微信 Canvas 原生编码 | ✅ | 无损，支持透明 |
| **BMP** | 纯 JS 编码（[`encoder.js`](pages/tools/image-convert/encoder.js)） | ⚠️ 走「发送给朋友」 | 24 位无压缩位图 |
| **ICO** | 纯 JS 编码（PNG 内嵌） | ⚠️ 走「发送给朋友」 | 单张图标，支持透明 |
| **WEBP** | — | — | 微信 Canvas 只能导出 JPG / PNG，本机无编码器，暂不提供 |

**输入**：JPG / PNG / WEBP / BMP / GIF / ICO 主流机型都能解码（GIF 只取第一帧）；
HEIC / HEIF 视机型而定；TIFF / AVIF 多数机型不支持，会明确提示失败。

### 超大图保护

默认输出最长边 **4096px**、总像素不超过 4096×4096；超限时自动等比缩小并在结果区提示，
避免 Canvas 内存溢出闪退。硬限制始终生效，「保持原始尺寸」开关只影响非必要缩放。

### 压缩策略

| 模式 | 原理 | 适用场景 |
| --- | --- | --- |
| 智能压缩 | 最长边 1920px + 质量 85% | 发朋友圈、发群聊 |
| 画质优先 | 指定质量，尺寸不变 | 需要控制画质损失 |
| 目标体积 | JPG 二分质量（最多 7 轮）、PNG 二分尺寸 | 有明确体积要求（如 500KB 内） |

压完反而变大时不扣次数并提示改用目标体积模式；压不到目标时如实提示，不静默失败。

### 渲染器

使用 **WebView 渲染器**（`app.json` 未声明 `renderer`），兼容性最好。
如需启用 Skyline，加回 `"renderer": "skyline"` 后必须回归测试 Canvas 与自定义导航栏。

---

## 配置速查

全部可调项集中在 [`config.js`](config.js)，工具私有参数放在各自目录的 `config.js` 里。

| 配置 | 默认值 | 说明 |
| --- | --- | --- |
| `cloud.envId` | 占位符 | 云开发环境 ID |
| `cloud.functions.*` | `quota` / `secCheck` / `convertProxy` | 云函数名 |
| `secCheck.enabled` | `true` | 内容安全总开关（关掉等于放弃审核合规） |
| `secCheck.failOpen` | `false` | 检测服务异常时是否放行（默认拦截） |
| `secCheck.maxSide` / `quality` | `720` / `60` | 送检图片压缩参数 |
| `ad.enabled` | `false` | 是否接入激励视频 |
| `ad.rewardedVideoAdUnitId` | 占位符 | 广告位 ID |
| `quota.enforce` | `false` | 是否启用次数限制 |
| `quota.dailyFree` | `10` | 每日免费次数（仅 `enforce = true` 生效） |
| `quota.rewardPerAd` | `1` | 看一次广告奖励次数 |
| `quota.adMaxPerDay` | `0` | 每日看广告次数上限，`0` = 不限 |
| `quota.dailyMaxUse` | `100` | 每日使用上限（防脚本刷量，`0` = 不限） |
| `file.maxSize` | `20MB` | 单文件体积上限 |
| `backend.enable` | `false` | 是否启用后端重型转换 |

> ⚠️ 次数规则的**权威值**在 [`cloudfunctions/quota/config.js`](cloudfunctions/quota/config.js)，
> 前端 `config.js` 的同名配置只用于展示与预判；改规则请改云端并重新部署。

---

## 新增一个工具

三步，公共底层零改动（详见 [`docs/ADD_NEW_TOOL.md`](docs/ADD_NEW_TOOL.md)）：

1. 新建目录 `pages/tools/<工具名>/`，写 `js / wxml / wxss / json` 四个文件；
2. 页面 js 用 `createToolkitPage({...})` 包一层，即可使用 `this.requireQuota()` 与 `this.consumeQuota()`；
3. 在 [`config/tools.js`](config/tools.js) 的 `tools` 数组追加一条记录 → 首页自动出现入口。

```js
const { createToolkitPage } = require('../../../utils/page.js')

createToolkitPage({
  data: { /* 工具自己的状态 */ },
  onStart() {
    this.requireQuota().then(() => {
      // 执行工具……
      this.consumeQuota() // 仅在成功时扣减
    })
  }
})
```

**新增计算工具更简单**：只需要写一份 `config.js`（字段定义 + `compute` 函数），
页面文件永远是同一行 `Page(require('./config.js'))`。详见 [`docs/ADD_CALC.md`](docs/ADD_CALC.md)。

---

## 文档索引

| 文档 | 内容 |
| --- | --- |
| [`docs/DEPLOY.md`](docs/DEPLOY.md) | 部署与配置详细步骤 |
| [`docs/DEPLOY_CLOUD.md`](docs/DEPLOY_CLOUD.md) | 云端部署完整路径、排查表、成本说明 |
| [`docs/ADD_NEW_TOOL.md`](docs/ADD_NEW_TOOL.md) | 新增工具的完整模板与规范 |
| [`docs/ADD_CALC.md`](docs/ADD_CALC.md) | 新增计算工具（只写 config.js） |
| [`docs/CONTENT_SECURITY.md`](docs/CONTENT_SECURITY.md) | 内容安全接入与提审排查 |
| [`docs/PYTHON_BACKEND.md`](docs/PYTHON_BACKEND.md) | 接入 Python 后端（PDF / Office / 视频） |
| [`docs/RELEASE.md`](docs/RELEASE.md) | 发布流程与上线检查清单 |
| [`database/README.md`](database/README.md) | 云数据库集合、索引与安全规则 |
| [`.design/DESIGN_PLAN.md`](.design/DESIGN_PLAN.md) | 设计语言、色板、字阶与评审记录 |

---

## 说明

- 仓库中的 **AppID（`project.config.json`）与云环境 ID（`config.js`）属于作者**，部署前请替换成你自己的，
  否则会连到别人的云环境并直接报错。
- 部分工具涉及证件照、身份证件、工资等个人信息，**所有计算与图片处理都在本机完成**，
  只有「选图时的内容安全检测」会把压缩后的临时图片上传一次并立即删除。
- 上线前的合规动作（内容安全云函数、隐私指引声明、数据库安全规则）缺一不可，
  否则容易被审核驳回。

# 内容安全（审核强制项）接入说明

> 适用场景：小程序审核被驳回，理由为
> 「【图片上传】功能在进行内容安全验证时存在信息安全风险，请完善内容机制」。
>
> 本文对应代码：`utils/sec-check.js`（客户端）、`cloudfunctions/secCheck/`（云函数）、
> `config.js → secCheck`（开关与文案）。

---

## 一、审核到底在查什么

| 审核要求 | 本项目的落实方式 |
| --- | --- |
| 已接入内容安全 API | 云函数 `secCheck` 调 `security.imgSecCheck`（图片）与 `security.msgSecCheck`（文字） |
| 任意发布场景都生效 | 所有图片工具统一从 `utils/file.js → chooseImage()` 进图，选完即检；水印文字在生成前再检一次，没有绕过入口 |
| 检测结果只提示「含违规信息」 | 界面只显示「图片/文字含违规信息」，不展示命中类别、label、置信度等细节；细节只写云函数日志 |
| 不留存用户内容 | 送检图压缩后上传到 `sec-tmp/`，云函数检测完**立即删除**；文字不落库 |

> ⚠️ 最常见的驳回原因不是代码，而是**云函数没部署**：
> 代码里调 `secCheck` 云函数，但开发者工具里只部署了 `quota` / `convertProxy`，
> 线上调用直接 `FUNCTION_NOT_FOUND`，审核员一测就是「图片传不上去 / 没有检测」。
> 所以下面第 2 步必须做，并且要做第 3 步的真机自检。

---

## 二、部署（3 步，约 5 分钟）

### 1. 确认环境 ID

`config.js → cloud.envId` 必须是**当前小程序 AppID 对应的云开发环境**。
历史环境 `cloudbase-d2g4qs3nf22b01d7f` 属于另一个小游戏 AppID，已作废。

### 2. 部署 `secCheck` 云函数

开发者工具左侧文件树 → 右键 `cloudfunctions/secCheck` →
**「上传并部署：云端安装依赖（不上传 node_modules）」**。

部署后在「云开发控制台 → 云函数」里应能看到 `secCheck`，运行时 Node 16/18 均可，
云函数 → 配置 → **超时时间调到 20 秒**（默认 3 秒偏紧，冷启动 + 检测接口很容易超时，
超时后会直接表现为「内容安全检测暂时不可用」）。

`cloudfunctions/secCheck/config.json` 已声明云调用权限，不要删：

```json
{
  "permissions": {
    "openapi": ["security.imgSecCheck", "security.msgSecCheck"]
  }
}
```

### 3. 真机自检（提审前必做）

打开小程序 →「我的 / 更多」→ 云环境：

| 自检项 | 期望结果 |
| --- | --- |
| 运行云环境自检 | 「内容安全云函数可达」为 ✅ |
| 内容安全自检（仅开发版/体验版显示） | 文字、图片两条链路都是 ✅ |

「内容安全自检」会真实走一遍：**写样例图 → 压缩 → 直传 base64 → 云函数调 `imgSecCheck`**，
并调一次 `msgSecCheck`。全部 ✅ 才说明「审核员在真机上看到的检测」是真的能跑通的。

> 自检代码位置：`pages/more/more.js → onSecCheck`、`utils/sec-check.js → selfTest()`。

---

## 三、代码链路（审核员实际会走到的路径）

```
用户点「选择图片」
  → utils/file.js  chooseImage()
  → utils/sec-check.js  checkImages()
      → 压缩到最长边 720 / 质量 60（几十 KB）
      → 优先把图片转 base64 直传云函数（action=imageBase64）
      → 旧版云函数不识别时自动回退：上传云存储 sec-tmp/ → action=image → 删除临时文件
      → 云函数 cloud.openapi.security.imgSecCheck
      → pass  → 图片进入工具
      → risky → 丢弃，提示「图片含违规信息」
      → 异常  → 正式版 fail-closed 拦截；开发版/体验版临时放行并提示去部署

水印工具点「生成」
  → utils/sec-check.js checkText(水印文字)
  → 云函数 secCheck action=text → security.msgSecCheck（version=2, scene=3）
  → 不通过则提示「文字含违规信息」，不生成、不扣次数
```

### 关键配置（`config.js → secCheck`）

| 配置 | 默认 | 说明 |
| --- | --- | --- |
| `enabled` | `true` | **提审/线上必须为 true**；关掉等于放弃检测 |
| `failOpen` | `false` | 检测服务异常时拦截（合规优先）。改成 true 等于放行未检测内容，不建议 |
| `failOpenInDev` | `true` | **只在开发版**、检测服务不可用时临时放行，避免本地调试被卡死；体验版/正式版永远不生效 |
| `callTimeout` | `20000` | 内容安全云函数调用超时（毫秒） |
| `retry` | `1` | 网络抖动自动重试一次，避免正常图片被误拦 |
| `riskyImageTip` / `riskyTextTip` | 含违规信息 | 审核口径：只说「含违规信息」，不要写具体违规类型 |

---

## 四、提交审核时的补充说明（可直接复制）

> 本次已按审核意见完善内容安全机制：
>
> 1. 已接入微信内容安全接口：图片走 `security.imgSecCheck`，用户输入的水印文字走
>    `security.msgSecCheck`（version=2），均为服务端接口，经云函数 `secCheck` 调用。
> 2. 覆盖全部图片入口：格式转换、压缩、加水印、九宫格切图、长图拼接、尺寸调整、
>    图片转 PDF、EXIF 清理、边框圆角、批量处理、取色，统一在选图完成后检测；
>    水印文字/批量水印文字在生成前再走一次文本检测，不通过则不生成、不保存、不转发。
> 3. 检测结果提示统一为「内容含违规信息」，不展示具体检测类别或细节。
> 4. 送检图片仅用于检测，云函数检测完成后立即删除，不做留存。
>
> 自检路径：我的 → 云环境 → 运行云环境自检 / 内容安全自检（均为 ✅）。

建议同时上传 2 张截图：云环境自检结果、内容安全自检结果。

---

## 五、常见问题

### Q0. 所有图片都提示「内容安全检测暂时不可用」

按这个顺序排查，基本能定位：

1. **`secCheck` 云函数没部署**（最常见）。开发者工具 → 右键 `cloudfunctions/secCheck` →
   「上传并部署：云端安装依赖」。
2. **云函数超时时间还是默认 3 秒**。到云开发控制台 → 云函数 → `secCheck` → 配置，
   把超时调到 **20 秒**。
3. **云调用权限没生效**（错误码 `-604101` / `48001`）。确认
   `cloudfunctions/secCheck/config.json` 里的 `permissions.openapi` 没被删，
   然后重新上传部署，权限缓存约 10 分钟后生效。
4. **云环境 ID 不对**。`config.js → cloud.envId` 必须是当前小程序 AppID 下的环境，
   可以在「我的 → 云环境自检」里看到具体哪一项 ❌。
5. **内容安全接口当日额度用完**（`45009`）。等次日恢复。

> 开发版现在已经做了兜底：检测服务不可用时不会把选图流程完全卡死，
> 会提示「已临时放行（仅开发版）」。**体验版和正式版不会放行**，
> 所以提审前必须按上面 1~5 步把检测跑通，并在「内容安全自检」里看到全 ✅。

### Q1. 报 `FUNCTION_NOT_FOUND` / 「云函数未部署」

`secCheck` 没上传，或上传到了别的环境。按「二、部署」第 2 步重做；
确认 `config.js → cloud.envId` 与控制台环境 ID 一致。

### Q2. 报 `API_UNAUTHORIZED`（errCode 48001）

云调用权限没生效：

1. 确认 `cloudfunctions/secCheck/config.json` 里的 `permissions.openapi` 没被删；
2. 重新「上传并部署」一次（权限声明是随函数配置一起上传的）；
3. 确认小程序没有被限制使用内容安全接口（如有违规处罚记录，接口会被停用）。

### Q3. 报 `QUOTA_LIMIT`（errCode 45009）

内容安全接口当日调用量超限。等次日恢复；`selfTest()` 每次会消耗 2 次调用，不要反复点。

### Q4. 正常图片也被判违规？

先看云函数日志里的 `suggest` / `label`；如果 `label` 是 100 但 `suggest=risky`，属于接口误判，
可让用户换图重试。**不要**为了体验把 `failOpen` 打开，也不要吞掉违规结果。

### Q5. 审核员说「只提示含违规信息即可」

检查是否在弹窗/页面里展示了「色情」「暴恐」「敏感人物」等具体类别，或展示了
`label`、置信度、检测策略。本项目已统一为 `config.js` 中的
`riskyImageTip` / `riskyTextTip`，只保留「含违规信息」。

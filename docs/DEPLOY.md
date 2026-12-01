# 部署与配置指南

从零到上线，按顺序执行即可。**第 6 步之前所有功能都能在开发版跑通（自动降级为本地模拟）。**

---

## 1. 导入项目

- 微信开发者工具 → 导入项目 → 目录选择本项目根目录
- AppID 填写你自己的**小程序** AppID（不要用小游戏 AppID，两者不可互转）

> 项目里 `project.config.json` 的 `compileType` 必须是 `"miniprogram"`。
> 如果你换了 AppID 后工具把它改成了 `"game"`，说明那个 AppID 是小游戏账号，需要换小程序 AppID。

## 2. 开通云开发

1. 开发者工具顶部 → **云开发** → 开通（选择按量付费或免费额度）
2. 云开发控制台 → **设置 → 环境 ID** → 复制环境 ID
3. 填入 `config.js`：

```js
cloud: {
  envId: '你的环境ID',   // 例如 toolkit-3g8xxxxx
  traceUser: true
}
```

## 3. 部署云函数

在开发者工具「资源管理器」中找到 `cloudfunctions/`：

| 云函数 | 操作 | 说明 |
| --- | --- | --- |
| `quota` | 右键 → **上传并部署：云端安装依赖** | 次数核心，必须部署 |
| `convertProxy` | 右键 → 同上 | 首期不启用，建议部署避免报错 |

部署完成后可自测：

```js
// 开发者工具 Console
wx.cloud.callFunction({ name: 'quota', data: { action: 'ping' } }).then(console.log)
// 期望输出：{ success: true, code: 'OK', data: { serverTime: ..., version: '1.0.0' } }
```

### 定时触发器（每日重置）

`cloudfunctions/quota/config.json` 已内置：

```json
{
  "triggers": [{ "name": "dailyReset", "type": "timer", "config": "0 0 0 * * * *" }]
}
```

`0 0 0 * * * *` = 每天 00:00:00（7 位 Cron：秒 分 时 日 月 周 年）。
上传部署后可在「云开发 → 云函数 → quota → 触发器」中确认。

> 即使定时器偶发失败也不影响正确性：每次用户请求都会做一次「跨天惰性重置」。

## 4. 数据库安全规则

云开发 → 数据库 → 创建/确认集合 `user_quota`、`quota_logs`（云函数首次调用会自动创建），
然后分别设置「权限设置 → 自定义安全规则」：

```json
{ "read": false, "write": false }
```

**这一步不做，用户可以直接改自己的次数，等于变现逻辑失效。**

索引建议见 [`../database/README.md`](../database/README.md)。

## 5. 配置广告位

1. 微信公众平台 → 左侧「流量主」（需先满足开通条件：累计独立访客 ≥ 1000）
2. 广告位管理 → 新建广告位 → 类型选择 **激励视频**
3. 复制广告位 ID（形如 `adunit-xxxxxxxxxxxxxxxx`）填入 `config.js`：

```js
ad: { rewardedVideoAdUnitId: 'adunit-xxxxxxxxxxxxxxxx' }
```

> 广告位与 AppID 强绑定：开发者工具中的测试 AppID / 未开通流量主时，广告无法加载。
> 此阶段会走「模拟广告」（仅开发版/体验版），方便先验收交互。

## 6. 隐私协议声明（审核必做）

微信公众平台 → 设置 → 服务内容声明 → **用户隐私保护指引**，声明以下权限：

| 接口 | 需声明的权限 |
| --- | --- |
| `wx.chooseMedia`（选择图片） | 选中的照片或视频信息 |
| `wx.saveImageToPhotosAlbum`（保存到相册） | 相册（仅写入）权限 |

未声明会导致真机上相关接口直接失败（开发者工具中通常不报错，**必须真机验证**）。

## 7. 真机回归清单

| 场景 | 预期 |
| --- | --- |
| 底部导航栏 | 显示「工具箱 / 我的」两个 Tab，图标、选中色、切换正常 |
| 首次进入首页 | 显示剩余 3 次（`dailyFree`），工具页与首页**不出现**看广告按钮 |
| 我的 → 看视频 | 点「看视频 +N 次」→ 播完 → 剩余次数 +1、「今日已看」+1（次数不限） |
| 我的 → 看视频（中途关闭） | 提示「未完整观看」，不发放次数 |
| 我的 → 工具库 | 切换到「工具箱」Tab 正常 |
| 连做 3 次转换/压缩 | 每次成功后剩余次数 -1，第 4 次弹出广告解锁弹窗（工具页唯一的广告触点） |
| 次数为 0 时的次数条 | 变红并显示「去补充」，点击跳转到「我的」Tab |
| 解锁弹窗看完广告 | 次数 +1，弹窗自动关闭，工具立即放行 |
| 广告中途关闭（弹窗内） | 提示「未完整观看」，不发放次数，工具不放行 |
| 处理失败（如超大图） | 提示失败，**不扣次数** |
| 保存相册 | 首次弹权限申请；拒绝后再次保存引导去设置页 |
| 跨天 | 次数恢复为 `dailyFree`，广告奖励次数按配置清零 |
| 断网操作 | 提示网络异常，不出现卡死或空白 |

## 8. 常见问题

**Q：提示「云开发环境未配置，请先在 config.js 中填写 cloud.envId」？**
A：第 2 步未完成，或 `envId` 仍为占位符。开发版仍可用本地模拟次数，但正式版必须配置。

**Q：控制台出现 `[toolkit] ⚠️ 正在使用【本地模拟次数】`？**
A：说明云环境/云函数未就绪，走了开发期降级。正式版不会出现该行为。

**Q：广告一直加载失败？**
A：常见原因：未开通流量主、广告位 ID 与 AppID 不匹配、广告位类型不是激励视频、
广告库存不足（真机测试时偶尔会出现，重试即可）。开发阶段可用 `ad.mockInDev` 先跑通流程。

**Q：转换 / 压缩大图闪退？**
A：调小工具目录内的配置：`pages/tools/image-convert/config.js` 的 `maxSideLength` / `maxPixels`，
`pages/tools/image-compress/config.js` 的 `maxSideLength` / `smart.maxSideLength`；
并在工具页引导用户关闭「保持原始尺寸」。

**Q：`wx.canvasToTempFilePath` 报错？**
A：确认 `<canvas type="2d" id="convertCanvas">`（压缩工具为 `id="compressCanvas"`）存在于页面中
（本项目已离屏放置在页面底部），不要用 `display: none` 隐藏画布，否则部分机型取不到节点。

**Q：次数扣减与实际不一致？**
A：检查 `cloudfunctions/quota/config.js`（权威值）与前端 `config.js`（展示值）是否一致；
前端配置修改后需要重新编译，云端配置修改后需要重新部署云函数。

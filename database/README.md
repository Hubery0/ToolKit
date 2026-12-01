# 云数据库配置说明（安全规则 + 集合结构）

> 本目录仅为「配置参考」，不需要在小程序中引用。
> 真正生效的权限规则需要在 **微信开发者工具 → 云开发 → 数据库 → 权限设置 → 自定义安全规则** 中粘贴保存。

---

## 一、集合列表

| 集合名 | 用途 | 客户端权限 | 说明 |
| --- | --- | --- | --- |
| `user_quota` | 每个用户的次数账户（免费次数 / 广告奖励次数 / 防刷计数） | **禁读禁写** | 仅云函数（管理端）可读写 |
| `quota_logs` | 次数流水（使用 / 广告奖励 / 每日重置），用于幂等与防刷统计 | **禁读禁写** | 仅云函数可读写 |

> 首次部署时无需手动建集合：云函数 `quota` 在首次调用时会自动尝试创建（`db.createCollection`）。
> 若自动创建失败（权限/版本问题），请在控制台手动新建同名集合。

---

## 二、安全规则（复制粘贴）

对 `user_quota` 与 `quota_logs` **都**设置为「自定义安全规则」，内容如下：

```json
{
  "read": false,
  "write": false
}
```

**为什么必须禁读写：**

1. 次数是变现的核心权益，客户端可写就意味着用户能自己改次数（作弊刷次数）；
2. 所有次数变更都在云函数 `quota` 内完成，云函数使用管理端权限，不受该规则限制；
3. 前端只通过 `wx.cloud.callFunction` 获取次数，永远不直接访问集合。

> 如需在控制台排查数据，请使用「云开发 → 数据库 → 控制台」，控制台不受安全规则限制。

---

## 三、集合字段说明

### user_quota（一个用户一条记录）

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `_openid` | String | 用户唯一标识（云函数写入） |
| `freeQuota` | Number | 今日剩余免费次数 |
| `bonusQuota` | Number | 今日剩余广告奖励次数 |
| `todayUsed` | Number | 今日已使用次数（防刷） |
| `adCountToday` | Number | 今日已看广告次数（防刷） |
| `totalUsed` | Number | 累计使用次数（统计） |
| `totalReward` | Number | 累计获得奖励次数（统计） |
| `lastAdAt` | Number | 上次发放广告奖励的时间戳（防连刷） |
| `dailyDate` | String | 归属日期 `yyyy-MM-dd`（UTC+8），用于判定跨天重置 |
| `createdAt` / `updatedAt` | Number | 时间戳 |

### quota_logs（流水）

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `_openid` | String | 用户标识 |
| `type` | String | `init` / `use` / `reward` / `daily_reset` |
| `toolId` | String | 工具 id（type=use 时有值） |
| `cost` | Number | 消耗次数 |
| `reward` | Number | 奖励次数 |
| `requestId` | String | 幂等标识（同一次转换请求唯一） |
| `date` | String | 业务日期 `yyyy-MM-dd`（UTC+8） |
| `remainAfter` | Number | 本次操作后剩余次数 |
| `createdAt` | Number | 时间戳 |

---

## 四、建议索引（数据量大时提升查询性能）

在控制台「数据库 → 对应集合 → 索引管理」中新建：

1. `quota_logs`：组合索引 `_openid`(升序) + `requestId`(升序) —— 幂等查询
2. `quota_logs`：组合索引 `_openid`(升序) + `type`(升序) + `date`(升序) —— 防刷统计
3. `user_quota`：索引 `_openid`(升序) —— 用户查询（唯一）
4. `user_quota`：索引 `dailyDate`(升序) —— 定时任务批量重置

---

## 五、数据清理建议

`quota_logs` 会随使用量增长，建议定期清理 90 天前的记录：

- 方式一：云开发控制台「数据库 → 高级操作」按 `createdAt` 条件删除；
- 方式二：在 `cloudfunctions/quota/index.js` 的 `handleReset` 中追加清理逻辑（预留位置）。

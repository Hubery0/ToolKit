/**
 * ============================================================================
 *  云函数配置（服务端权威配置） —— 与前端 config.js 分离
 * ----------------------------------------------------------------------------
 *  ⚠️ 重要：次数的真实规则以本文件为准。
 *     前端 config.js 中的 quota 配置仅用于展示与预判，修改前端配置不会影响真实权益，
 *     修改次数规则请同时更新本文件并重新部署云函数。
 * ============================================================================
 */
module.exports = {
  /** 版本号（与前端 config.js 的 version 对齐，便于排查线上问题） */
  version: '1.0.0',

  /** 数据库集合名（需与云开发控制台中的集合一致） */
  collections: {
    user: 'user_quota',
    log: 'quota_logs'
  },

  /** 次数规则（权威值） */
  quota: {
    /**
     * 每日免费次数
     * ⚠️ 广告未接入期间（前端 config.js 的 ad.enabled = false）刻意给得宽一些；
     *    广告上线后改回 3，并同步前端 config.js（两端必须一致，否则会出现「显示与实扣不符」）。
     */
    dailyFree: 10,
    rewardPerAd: 1, // 完整看完 1 次激励视频奖励次数
    /** 每日可看广告次数上限：0 = 不限制（当前策略为不限次数） */
    adMaxPerDay: 0,
    /** 每日最大使用次数：0 = 不限制；这里保留一个宽松上限，防止脚本恶意刷量 */
    dailyMaxUse: 100,
    bonusExpireDaily: true, // 广告奖励次数是否当日清零
    minAdIntervalSec: 15, // 两次广告奖励最小间隔秒数（防刷）
    maxBonus: 20 // 额外次数持有上限（防刷）
  },

  /**
   * 各工具的次数规则（toolId 需与 config/tools.js 中的 id 一致）
   *  cost       单次消耗次数
   *  dailyLimit 该工具每日使用上限（0 = 不限制）
   */
  tools: {
    'image-convert': { cost: 1, dailyLimit: 0 },
    'image-compress': { cost: 1, dailyLimit: 0 },
    'image-watermark': { cost: 1, dailyLimit: 0 },
    'grid-cut': { cost: 1, dailyLimit: 0 },
    'image-stitch': { cost: 1, dailyLimit: 0 },
    'image-resize': { cost: 1, dailyLimit: 0 },
    'image-to-pdf': { cost: 1, dailyLimit: 0 },
    'image-exif': { cost: 1, dailyLimit: 0 },
    'image-frame': { cost: 1, dailyLimit: 0 },
    'image-batch': { cost: 1, dailyLimit: 0 },
    'image-color': { cost: 0, dailyLimit: 0 },
    // 计算类工具：纯本机数学运算，前端根本不会调用扣减接口。
    // 这里仍然登记，是为了让服务端对 toolId 有完整认知（cost: 0 = 不计费）。
    'calc-grade': { cost: 0, dailyLimit: 0 },
    'calc-salary': { cost: 0, dailyLimit: 0 },
    'calc-loan': { cost: 0, dailyLimit: 0 },
    'calc-gaokao': { cost: 0, dailyLimit: 0 },
    'calc-date': { cost: 0, dailyLimit: 0 },
    'calc-insurance': { cost: 0, dailyLimit: 0 },
    'calc-nettax': { cost: 0, dailyLimit: 0 },
    'calc-rmb': { cost: 0, dailyLimit: 0 },
    'calc-age': { cost: 0, dailyLimit: 0 },
    'calc-unit': { cost: 0, dailyLimit: 0 },
    'calc-bmi': { cost: 0, dailyLimit: 0 },
    'calc-bonus-tax': { cost: 0, dailyLimit: 0 },
    'calc-discount': { cost: 0, dailyLimit: 0 },
    'calc-gpa': { cost: 0, dailyLimit: 0 },
    'calc-workdays': { cost: 0, dailyLimit: 0 },
    'calc-paper': { cost: 0, dailyLimit: 0 },
    'text-toolkit': { cost: 0, dailyLimit: 0 },
    'password-generator': { cost: 0, dailyLimit: 0 },
    // 以下为重型工具：接入后端后按算力成本收紧每日上限
    'pdf-convert': { cost: 1, dailyLimit: 10 },
    'office-convert': { cost: 1, dailyLimit: 10 },
    'video-compress': { cost: 1, dailyLimit: 3 }
  },

  /** 未在 tools 中登记的工具的默认消耗 */
  defaultCost: 1,

  /** 时区偏移（分钟）：统一按北京时间 UTC+8 判定「今天」，避免每日重置错乱 */
  tzOffsetMinutes: 480,

  /** 是否打印调试日志 */
  debug: true
}

# 新增一个「计算工具」

计算类工具（成绩、工资、房贷、倒计时、日期……）共用一套框架，
**新增一个只需要写一份 `config.js`**：字段定义 + 一个 `compute` 函数。
页面文件永远是同一行，不需要改任何公共代码。

---

## 一、三步走

### 1. 建目录与 config.js

```
pages/tools/calc-<名字>/
├── config.js                     ← 唯一的业务文件（字段 + 公式）
└── calc-<名字>.{js,wxml,wxss,json}  ← 与其他计算器完全相同，直接复制
```

`config.js` 骨架：

```js
const calc = require('../../../utils/calc.js')

function compute (values, ctx) {
  const a = calc.num(values.a)          // 输入框里是字符串，用 num() 安全转数字
  if (a <= 0) return { ok: false, msg: '填上 A，结果会自动算出来' }

  return {
    ok: true,
    primary: { label: '主要结果', value: calc.fmt(a * 2, 2), unit: '元' },
    rows: [
      { k: '明细一', v: calc.fmt(a, 2), unit: '元' },
      { k: '明细二', v: '42' }
    ],
    notes: ['公式说明写在这里，用户看得懂才敢信'],
    warning: ''   // 数据可能不合理时的提醒（可选）
  }
}

module.exports = calc.createCalcPage({
  id: 'calc-xxx',                 // 与注册表 tools 里的 id 一致
  title: 'XX 计算器',              // 导航栏标题
  intro: '一句话说明这个工具算什么。',
  fields: [ /* 见下方字段类型 */ ],
  compute: compute,
  tips: ['底部说明条目', '公式口径、不包含什么、数据是否上传']
})
```

### 2. 复制 4 个页面文件

从任意现有计算器复制，**内容完全不用改**（标题由 `pageTitle` 动态提供）：

```
cp pages/tools/calc-grade/calc-grade.js   pages/tools/calc-xxx/calc-xxx.js
cp pages/tools/calc-grade/calc-grade.wxml pages/tools/calc-xxx/calc-xxx.wxml
cp pages/tools/calc-grade/calc-grade.wxss pages/tools/calc-xxx/calc-xxx.wxss
cp pages/tools/calc-grade/calc-grade.json pages/tools/calc-xxx/calc-xxx.json
```

### 3. 注册（两处）

- `config/tools.js` 的 `tools` 数组加一条（`category: 'calc'`、`cost: 0`），
  并在 `TINTS` 里给它挑一个专属色（可用：`teal / blue / indigo / violet / rose / orange / amber / lime / cyan / pink / slate`）
- `app.json` 的 `pages` 数组加上 `pages/tools/calc-xxx/calc-xxx`

图标还没画？在 `.design/gen-icons.js` 的 `ICONS` 里加一个 24×24 的线性图形，然后
`node .design/gen-icons.js` 重新生成 `assets/icons.wxss`。

---

## 二、字段类型

`fields` 是数组，每项支持：

| type | 用途 | 关键属性 |
| --- | --- | --- |
| `number` | 数值输入（右对齐大字读数） | `unit` `placeholder` `default` `hint` `chips: [{value,label}]`（快捷档位）`slider: true` + `min/max/step` |
| `select` | 多选一（底部红线标记选中，选项 ≤4 个时用） | `options: [{key,label,desc}]` `default` |
| `chips` | 多选一（胶囊标签，**选项多、需要换行时用**，如单位类别） | `options` `default` |
| `picker` | 原生选择器（**选项很多时用**，如几十个单位） | `options` 或 `optionsFn(values)` |
| `date` | 日期选择器 | `defaultFn` `quickDates: [{label,value}]` `start/end` |
| `rows` | 可增删的动态行（如"科目：分数 + 学分"） | `rows: { columns: [{key,label,placeholder,unit}], addLabel, defaults, max }` |

要点：

- **`default` 是静态默认值，`defaultFn` 是函数**（用于"默认下一个 6 月 7 日"这类动态默认值）。
- **`optionsFn(values)`**：选项随其它字段变化时用（单位换算的"从/到"单位取决于选了哪个类别）。
  picker 会自动算出当前选中第几项与显示文案；值不在选项里（换了类别）会回落到第一项。
- **`onChange(values, key, value)`**：字段联动钩子，返回一个"要一起改掉的字段"对象。
  例：单位换算换了类别，起止单位要跟着换成该类别的默认单位，否则界面还写着"厘米→英寸"却选了重量。
- **条件字段**：加 `showIf(values)`，返回 `false` 时该字段自动隐藏（如"日期推算"模式不需要结束日期）。
- **输入框存的是用户原始字符串**，不是数字。这样用户输入 `1.`、`0.05` 的中间状态不会被规范化掉。
  公式里统一用 `calc.num(v)` 转换，空串与非法输入都不会算出 `NaN`。
- **每一行都要能被忽略**：像成绩那样"没填完的行不计入"，不要让空行把结果算成 0。
- **`primary.small: true`**：主结果是一段文字而非数字时用（如人民币大写），避免用读数那么大字号。

## 三、`compute(values, ctx)` 返回什么

```js
{
  ok: true,                                    // false 时只显示 msg
  msg: '',                                     // ok:false 时给用户看的话（说清缺什么，别只说"无结果"）
  primary: { label, value, unit },             // 主读数（大字）
  rows: [{ k, v, unit }],                      // 明细读数
  notes: ['...'],                              // 结果下方解释（公式口径、不包含什么）
  warning: ''                                  // 醒目提醒（数据可能不合理时）
}
```

`ctx.today` 是**注入的今天**（`YYYY-MM-DD`）。日期相关的计算请用它，不要在 `compute` 里直接 `new Date()` ——
那样公式就不是纯函数了，跨天跑测试会飘。

## 四、可用的工具函数（`utils/calc.js`）

| 函数 | 说明 |
| --- | --- |
| `num(v, fallback)` | 宽松转数字，空串/非法返回 fallback（默认 0） |
| `fmt(n, digits)` | 保留小数位，默认 2 |
| `fmtMoney(n)` | 千分位金额（两位小数），如 `1,234,567.89` |
| `fmtInt(n)` | 取整 + 千分位 |
| `parseDate(str)` | `'YYYY-MM-DD'` → `{y,m,d}`，非法（含 2 月 30 日）返回 `null` |
| `daysBetween(a, b)` | 相差天数（UTC 归一到日界，不受时区影响） |
| `addDays(str, n)` | 日期加减 N 天 |
| `weekday(str)` | 中文星期 |
| `today()` / `formatDate(date)` / `yearOf(str)` | 常用日期取值 |

## 四之二、工资税费类工具请用公共口径（`utils/china-tax.js`）

凡是涉及工资、社保、个税的工具，**不要自己写税率表和比例**，直接用公共层：

| 用法 | 说明 |
| --- | --- |
| `tax.planSelectorField()` | 「缴费方案」字段（五险一金 / 六险二金），三处必须一致 |
| `tax.planExtraFields({ withEmployer })` | 六险二金才显示的附加字段（补充医疗、年金个人/单位比例），已带 `showIf` |
| `tax.salaryPlan({ gross, base, plan, housingRate, supplementMedical, annuityPersonal, special })` | 完整测算：逐月个税、到手、五险一金明细、税负率 |
| `tax.personalContributions(base, opts)` | 个人缴费明细 + `taxDeductible`（可税前扣除的合计） |
| `tax.employerContributions(base, opts)` | 单位缴费明细（六险二金含企业年金） |
| `tax.grossFromNet(targetNet, opts)` | 由目标到手反推税前（二分法 + 正算复核） |

**别把 `taxDeductible` 写成个人扣款总额**：企业年金个人缴费只有不超计税基数 4% 的部分可税前扣除，
超出部分要并入当月工资计税 —— 这是本模块最容易算错的一处，已有专门测试守着。

## 五、自测要求（重要）

计算类工具的错误用户看不出来，所以**每个新计算器都要有手算标准答案**：

1. 用已知输入算出期望值（自己在纸上算一遍，别用同一个公式反推）；
2. 用**恒等式**独立复核（例：等额本息的年金现值必须等于本金；个税全年累计必须等于最后一个月按年度税率表算出的税额）；
3. 边界：空输入、0、负数、越界、非法日期都要有确定行为；
4. 表驱动写法：把用例写成数组，一眼能看出覆盖了哪些情况。

参考 `checkCalc.js` 的写法（跑完即删，不进最终代码）。

## 六、红线

- 计算器**不消耗使用次数**（`cost: 0`），不要加扣减调用 —— 纯本机数学没有成本，按次收费说不通。
- 算不了的就说清楚不做什么（如"未包含年终奖""各校绩点算法不同，不做换算"），
  给一个看着精确但错的数字，比不给更糟。
- 涉钱/涉法的计算必须在 `tips` 里写明口径与局限。

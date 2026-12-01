/**
 * ============================================================================
 *  工具注册表 —— 公共底层（首页据此自动渲染，新增工具只需在此追加一项）
 * ----------------------------------------------------------------------------
 *  新增工具流程（详见 docs/ADD_NEW_TOOL.md）：
 *   1) 在 pages/tools/<工具目录>/ 下新建独立页面；
 *   2) 在本文件 tools 数组追加一条记录；
 *   3) 首页自动出现入口，公共底层代码零修改。
 *
 *  字段说明：
 *   id       唯一标识（同时作为云函数扣减次数时的 toolId，务必唯一且不要随意修改）
 *   name     工具名称
 *   desc     一句话介绍
 *   icon     图标（使用 emoji / 文本，避免引入图片资源以控制包体积）
 *   path     页面路径，必须以 / 开头
 *   category 分类 key，对应 categories
 *   status   online=已上线 | coming=即将上线（灰色不可点） | offline=下线
 *   engine   转换引擎：local=前端本地 | cloud=微信云函数 | python=独立Python服务
 *   cost     单次使用消耗次数（需与 cloudfunctions/quota/config.js 保持一致）
 *   badge    角标文案（可选，如「新」「热门」）
 *   tags     能力标签（可选）
 *   order    排序，越小越靠前
 *   showInAll 是否进入首页「全部」视图（默认 true；false 只出现在「更多」页）
 * ============================================================================
 */

/** 分类（首页按分类分组渲染） */
const categories = [
  { key: 'image', name: '图片工具', desc: '编辑・转换・压缩', order: 1 },
  { key: 'money', name: '钱与工资', desc: '工资・社保・贷款', order: 2 },
  { key: 'study', name: '学习考试', desc: '成绩・倒计时', order: 3 },
  { key: 'datetime', name: '日期时间', desc: '日期・年龄工龄', order: 4 },
  { key: 'life', name: '生活常用', desc: '单位・健康', order: 5 },
  { key: 'text', name: '文本工具', desc: 'JSON・编码・密码', order: 6 }
]

/** 工具列表
 *  shortName 供首页 4 列网格使用（网格宽度只有 1/4 屏，名字要短）
 *  hot       是否进入「热门工具」模块
 */
const tools = [
  {
    id: 'image-convert',
    name: '图片格式转换',
    shortName: '格式转换',
    desc: 'JPG / PNG / BMP / ICO 互转，支持压缩画质',
    icon: 'format',
    path: '/pages/tools/image-convert/image-convert',
    category: 'image',
    status: 'online',
    engine: 'local',
    cost: 1,
    badge: '新',
    hot: true,
    tags: ['JPG', 'PNG', 'BMP', 'ICO'],
    order: 1
  },
  {
    id: 'image-compress',
    name: '图片压缩',
    shortName: '图片压缩',
    desc: '智能压缩 / 指定画质 / 压到目标体积',
    icon: 'compress',
    path: '/pages/tools/image-compress/image-compress',
    category: 'image',
    status: 'online',
    engine: 'local',
    cost: 1,
    hot: true,
    tags: ['智能压缩', '目标体积'],
    order: 2
  },
  {
    id: 'image-watermark',
    name: '图片加水印',
    shortName: '加水印',
    desc: '文字水印 / 平铺防盗 / 九宫格定位',
    icon: 'mark',
    path: '/pages/tools/watermark/watermark',
    category: 'image',
    status: 'online',
    engine: 'local',
    cost: 1,
    hot: true,
    tags: ['加水印', '防盗图'],
    order: 3
  },
  {
    id: 'grid-cut',
    name: '九宫格切图',
    shortName: '九宫格',
    desc: '一张图切成九块，发朋友圈不被裁',
    icon: 'grid9',
    path: '/pages/tools/grid-cut/grid-cut',
    category: 'image',
    status: 'online',
    engine: 'local',
    cost: 1,
    hot: true,
    tags: ['九宫格', '朋友圈'],
    order: 4
  },
  {
    id: 'image-stitch',
    name: '长图拼接',
    shortName: '长图拼接',
    desc: '多张图接成一张长图，聊天记录也能拼',
    icon: 'stitch',
    path: '/pages/tools/image-stitch/image-stitch',
    category: 'image',
    status: 'online',
    engine: 'local',
    cost: 1,
    hot: true,
    tags: ['聊天记录', '长图'],
    order: 5
  },
  {
    id: 'image-resize',
    name: '图片尺寸调整',
    shortName: '尺寸调整',
    desc: '一寸二寸证件照、头像、方图、自定义',
    icon: 'resize',
    path: '/pages/tools/image-resize/image-resize',
    category: 'image',
    status: 'online',
    engine: 'local',
    cost: 1,
    hot: true,
    tags: ['证件照', '改尺寸'],
    order: 6
  },
  /**
   * 以下 5 个图片工具只在「更多图片工具」页展示（showInAll: false），
   * 首页「全部」里图片分类固定保留上面 6 个基础工具，避免一屏铺太长。
   */
  {
    id: 'image-to-pdf',
    name: '图片转 PDF',
    shortName: '转 PDF',
    desc: '多张图片合成一个 PDF，可预览、可转发',
    icon: 'doc',
    path: '/pages/tools/image-to-pdf/image-to-pdf',
    category: 'image',
    status: 'online',
    engine: 'local',
    cost: 1,
    tags: ['PDF', '多图', '打印'],
    order: 7,
    showInAll: false
  },
  {
    id: 'image-exif',
    name: '图片信息与隐私',
    shortName: '图片信息',
    desc: '查看 EXIF，一键清除拍摄地点与设备信息',
    icon: 'shield',
    path: '/pages/tools/image-exif/image-exif',
    category: 'image',
    status: 'online',
    engine: 'local',
    cost: 1,
    tags: ['EXIF', '隐私', '定位'],
    order: 8,
    showInAll: false
  },
  {
    id: 'image-frame',
    name: '图片边框圆角',
    shortName: '边框圆角',
    desc: '白边、拍立得、圆角，一键出图',
    icon: 'frame',
    path: '/pages/tools/image-frame/image-frame',
    category: 'image',
    status: 'online',
    engine: 'local',
    cost: 1,
    tags: ['白边', '圆角', '拍立得'],
    order: 9,
    showInAll: false
  },
  {
    id: 'image-batch',
    name: '批量压缩与水印',
    shortName: '批量处理',
    desc: '一次处理多张：压缩或加水印',
    icon: 'layers',
    path: '/pages/tools/image-batch/image-batch',
    category: 'image',
    status: 'online',
    engine: 'local',
    cost: 1,
    tags: ['批量压缩', '批量水印'],
    order: 10,
    showInAll: false
  },
  {
    id: 'image-color',
    name: '图片取色器',
    shortName: '图片取色',
    desc: '点图取色，自动提取一组配色',
    icon: 'palette',
    path: '/pages/tools/image-color/image-color',
    category: 'image',
    status: 'online',
    engine: 'local',
    cost: 0,
    tags: ['取色', 'HEX', '配色'],
    order: 11,
    showInAll: false
  },
  {
    id: 'calc-bonus-tax',
    name: '年终奖个税',
    shortName: '年终奖税',
    desc: '单独计税，算清年终奖到手多少',
    icon: 'ticket',
    path: '/pages/tools/calc-bonus-tax/calc-bonus-tax',
    category: 'money',
    status: 'online',
    engine: 'local',
    cost: 0,
    tags: ['年终奖', '个税', '到手'],
    order: 15
  },
  {
    id: 'calc-discount',
    name: '折扣与满减',
    shortName: '折扣满减',
    desc: '打折 + 满减后实付多少、相当于几折',
    icon: 'receipt',
    path: '/pages/tools/calc-discount/calc-discount',
    category: 'money',
    status: 'online',
    engine: 'local',
    cost: 0,
    tags: ['折扣', '满减', '实付'],
    order: 16,
    showInAll: false
  },
  {
    id: 'calc-gpa',
    name: 'GPA 绩点计算',
    shortName: 'GPA',
    desc: '按学分加权，算平均绩点',
    icon: 'chart',
    path: '/pages/tools/calc-gpa/calc-gpa',
    category: 'study',
    status: 'online',
    engine: 'local',
    cost: 0,
    tags: ['绩点', 'GPA', '学分'],
    order: 22
  },
  {
    id: 'calc-workdays',
    name: '工作日计算',
    shortName: '工作日',
    desc: '两个日期之间有多少个工作日',
    icon: 'calendar',
    path: '/pages/tools/calc-workdays/calc-workdays',
    category: 'datetime',
    status: 'online',
    engine: 'local',
    cost: 0,
    tags: ['工作日', '周末', '工期'],
    order: 32
  },
  {
    id: 'calc-paper',
    name: '纸张像素换算',
    shortName: '纸张像素',
    desc: 'A4 / 证件照在指定 DPI 下是多少像素',
    icon: 'ruler',
    path: '/pages/tools/calc-paper/calc-paper',
    category: 'life',
    status: 'online',
    engine: 'local',
    cost: 0,
    tags: ['A4', 'DPI', '打印'],
    order: 42
  },
  {
    id: 'text-toolkit',
    name: '文本工具箱',
    shortName: '文本工具',
    desc: 'JSON 格式化、时间戳、Base64、URL、字数统计',
    icon: 'doc',
    path: '/pages/tools/text-toolkit/text-toolkit',
    category: 'text',
    status: 'online',
    engine: 'local',
    cost: 0,
    tags: ['JSON', 'Base64', '时间戳', '字数'],
    order: 50
  },
  {
    id: 'password-generator',
    name: '随机密码生成',
    shortName: '密码生成',
    desc: '可选长度与字符集，生成强密码',
    icon: 'shield',
    path: '/pages/tools/password-generator/password-generator',
    category: 'text',
    status: 'online',
    engine: 'local',
    cost: 0,
    tags: ['密码', '随机', '安全'],
    order: 51
  },
  {
    id: 'calc-salary',
    name: '工资计算器',
    shortName: '工资计算',
    desc: '五险一金与个税，算税后到手',
    icon: 'wallet',
    path: '/pages/tools/calc-salary/calc-salary',
    category: 'money',
    status: 'online',
    engine: 'local',
    cost: 0,
    tags: ['个税', '五险一金', '六险二金', '到手'],
    order: 10
  },
  {
    id: 'calc-insurance',
    name: '社保公积金明细',
    shortName: '社保明细',
    desc: '五险一金 / 六险二金逐项拆开看',
    icon: 'shield',
    path: '/pages/tools/calc-insurance/calc-insurance',
    category: 'money',
    status: 'online',
    engine: 'local',
    cost: 0,
    tags: ['五险一金', '六险二金', '企业年金', '公积金'],
    order: 11
  },
  {
    id: 'calc-nettax',
    name: '个税反算',
    shortName: '个税反算',
    desc: '想拿到手多少，反推税前该谈多少',
    icon: 'scale',
    path: '/pages/tools/calc-nettax/calc-nettax',
    category: 'money',
    status: 'online',
    engine: 'local',
    cost: 0,
    tags: ['税前', '到手', '谈薪', '六险二金'],
    order: 12
  },
  {
    id: 'calc-loan',
    name: '房贷计算器',
    shortName: '房贷计算',
    desc: '等额本息 / 等额本金对比',
    icon: 'home',
    path: '/pages/tools/calc-loan/calc-loan',
    category: 'money',
    status: 'online',
    engine: 'local',
    cost: 0,
    tags: ['月供', '利息'],
    order: 13
  },
  {
    id: 'calc-rmb',
    name: '人民币大写',
    shortName: '金额大写',
    desc: '报销开票用的规范大写金额',
    icon: 'receipt',
    path: '/pages/tools/calc-rmb/calc-rmb',
    category: 'money',
    status: 'online',
    engine: 'local',
    cost: 0,
    tags: ['报销', '开票'],
    order: 14
  },
  {
    id: 'calc-grade',
    name: '加权平均成绩',
    shortName: '成绩计算',
    desc: '按学分权重算加权平均分',
    icon: 'chart',
    path: '/pages/tools/calc-grade/calc-grade',
    category: 'study',
    status: 'online',
    engine: 'local',
    cost: 0,
    tags: ['学分', '平均分'],
    order: 20
  },
  {
    id: 'calc-gaokao',
    name: '考试倒计时',
    shortName: '倒计时',
    desc: '高考等考试日期倒计时',
    icon: 'hourglass',
    path: '/pages/tools/calc-gaokao/calc-gaokao',
    category: 'study',
    status: 'online',
    engine: 'local',
    cost: 0,
    tags: ['高考', '倒计时'],
    order: 21
  },
  {
    id: 'calc-date',
    name: '日期计算器',
    shortName: '日期计算',
    desc: '相差多少天 / 往后推多少天',
    icon: 'calendar',
    path: '/pages/tools/calc-date/calc-date',
    category: 'datetime',
    status: 'online',
    engine: 'local',
    cost: 0,
    tags: ['天数', '推算'],
    order: 30
  },
  {
    id: 'calc-age',
    name: '年龄与工龄',
    shortName: '年龄工龄',
    desc: '精确到天的周岁与工龄',
    icon: 'cake',
    path: '/pages/tools/calc-age/calc-age',
    category: 'datetime',
    status: 'online',
    engine: 'local',
    cost: 0,
    tags: ['周岁', '司龄'],
    order: 31
  },
  {
    id: 'calc-unit',
    name: '单位换算',
    shortName: '单位换算',
    desc: '长度重量面积体积数据温度',
    icon: 'ruler',
    path: '/pages/tools/calc-unit/calc-unit',
    category: 'life',
    status: 'online',
    engine: 'local',
    cost: 0,
    tags: ['换算', '长度'],
    order: 40
  },
  {
    id: 'calc-bmi',
    name: 'BMI 计算',
    shortName: 'BMI',
    desc: '按中国标准算 BMI 与正常体重',
    icon: 'heart',
    path: '/pages/tools/calc-bmi/calc-bmi',
    category: 'life',
    status: 'online',
    engine: 'local',
    cost: 0,
    tags: ['健康', '体重'],
    order: 41
  }
]

/**
 * ============================================================================
 *  远期扩展方向（不是工具，不占工具位、不出现在工具箱里）
 * ----------------------------------------------------------------------------
 *  这些都需要自建后端或容器（LibreOffice / ffmpeg / 图像修复模型），
 *  当前没有服务器预算，所以不做列表里的"计划中工具"，避免给用户空期待。
 *
 *  但**接口已经预留**：cloudfunctions/convertProxy 就是为此准备的网关
 *  （支持 container / http 两种后端模式、签名鉴权、文件大小与每日额度限制），
 *  将来接上后端时，前端只需把 config.js 的 backend.enable 打开，页面代码不用改。
 * ==========================================================================
 */
const roadmap = [
  {
    id: 'pdf-convert',
    name: 'PDF 与图片互转',
    icon: 'doc',
    tint: 'rose',
    why: '需要 PDF 渲染工具链，必须跑在服务器或容器里'
  },
  {
    id: 'office-convert',
    name: 'Office 转 PDF',
    icon: 'sheet',
    tint: 'lime',
    why: '需要 LibreOffice，镜像体积与内存都不小'
  },
  {
    id: 'video-compress',
    name: '视频压缩转码',
    icon: 'video',
    tint: 'amber',
    why: '需要 ffmpeg，且算力与带宽成本高'
  },
  {
    id: 'text-toolkit',
    name: '文本工具合集',
    icon: 'doc',
    tint: 'blue',
    why: 'JSON 格式化、正则测试、时间戳转换等，纯前端就能做，不需要后端'
  }
]

/** 工具的展示字段（网格、列表都从这里取） */
function decorate (t) {
  return Object.assign({}, t, {
    /** 网格里显示的短名 */
    shortName: t.shortName || t.name,
    /** 例如 'JPG / PNG / WEBP' */
    tagLine: (t.tags || []).join(' / '),
    /** 类别 key：决定图标块的标识色（旧版分类色，保留兼容） */
    catKey: t.category,
    /** 专属色 key：决定首页卡片图标的底色与字形色 */
    tintKey: resolveTint(t),
    /** 是否已上线（未上线在网格里降透明度） */
    available: t.status === 'online'
  })
}

/**
 * 每个工具的专属色（9 组任选，token 在 app.wxss 的 --t-* 里）
 * 新增工具时在这里挑一个颜色即可；忘了配也有兜底，不会出现没有颜色的卡片。
 */
const TINTS = {
  // 图片工具
  'image-convert': 'teal',
  'image-compress': 'blue',
  'image-watermark': 'violet',
  'grid-cut': 'orange',
  'image-stitch': 'indigo',
  'image-resize': 'cyan',
  'image-to-pdf': 'rose',
  'image-exif': 'slate',
  'image-frame': 'mint',
  'image-batch': 'amber',
  'image-color': 'pink',
  // 钱与工资
  'calc-salary': 'amber',
  'calc-insurance': 'mint',
  'calc-nettax': 'lime',
  'calc-loan': 'pink',
  'calc-rmb': 'rose',
  'calc-bonus-tax': 'amber',
  'calc-discount': 'orange',
  // 学习考试
  'calc-grade': 'teal',
  'calc-gaokao': 'violet',
  'calc-gpa': 'teal',
  // 日期时间
  'calc-date': 'slate',
  'calc-age': 'indigo',
  'calc-workdays': 'indigo',
  // 生活常用
  'calc-unit': 'cyan',
  'calc-bmi': 'blue',
  'calc-paper': 'cyan',
  // 文本工具
  'text-toolkit': 'blue',
  'password-generator': 'violet'
}

/** 可选色板顺序（兜底时按 id 稳定分配，保证同一个工具每次颜色一致） */
const TINT_KEYS = [
  'teal', 'blue', 'indigo', 'violet', 'rose', 'orange',
  'amber', 'lime', 'cyan', 'pink', 'mint', 'slate'
]

function resolveTint (t) {
  if (t.tint) return t.tint
  if (TINTS[t.id]) return TINTS[t.id]
  // 兜底：按 id 字符和取模，保证稳定（不同工具大概率不同色）
  let sum = 0
  const id = String(t.id || '')
  for (let i = 0; i < id.length; i++) sum += id.charCodeAt(i)
  return TINT_KEYS[sum % TINT_KEYS.length]
}

/**
 * 首页热门推荐（轮播位，4 个）
 * ============================================================================
 * ⚠️ 命名注意：这里的 `hot` 是**首页顶部轮播的配置**；
 *    工具条目上的 `hot: true` 是更早的分类模块标记（只有 getModules() 在读，
 *    而首页现在改用 categories 分组，那个函数已无调用方）。两者互不相关。
 *
 * 只有 4 个位置，挑选标准是「用户真的会为它打开这个小程序」，而不是均匀分配：
 *   1. 图片压缩     —— 最高频的刚需：照片太大，微信发不出去
 *   2. 证件照尺寸   —— 尺寸类里搜索量最大的需求（一寸 / 二寸报名照）
 *   3. 九宫格切图   —— 传播性最强，切完就发朋友圈
 *   4. 工资计算器   —— 非图片类的代表：五险一金与个税，人人要算
 *
 * · **只放功能工具**（用户来工具箱是办事的）
 * · 顺序 = 轮播顺序；想换推荐只改这个数组，页面代码一行都不用动
 * · blurb 是轮播位上的说明文案，比卡片上的 desc 长，要说清「能解决什么问题」
 *   （界面里限两行，建议 16~26 个字）
 */
const hot = [
  { id: 'image-compress', blurb: '照片压到几百 KB，微信发得出去、画质几乎不变' },
  { id: 'image-resize', blurb: '一寸 / 二寸 / 小二寸报名照，按 300dpi 直接出图' },
  { id: 'grid-cut', blurb: '一张图切成九宫格，按 1~9 顺序选中发朋友圈' },
  { id: 'calc-salary', blurb: '五险一金 + 专项附加扣除，算清每月到手工资' }
]

/**
 * 取首页轮播要用的推荐工具（已装饰：带 tintKey / icon / available）
 * 自动过滤掉「不存在」或「未上线」的条目，避免轮播出现点不动的空位
 * @returns {Array} 长度可能少于 hot.length（配置写错时不会崩，只是少一张）
 */
function getHotTools () {
  return hot
    .map(function (item) {
      const found = tools.filter(function (t) {
        return t.id === item.id
      })[0]
      if (!found || found.status !== 'online') return null
      return Object.assign(decorate(found), { blurb: item.blurb || found.desc })
    })
    .filter(function (t) {
      return !!t
    })
}

/**
 * 首页的分类模块
 *   - 第一个模块固定是「热门工具」（注册表里 hot: true 的工具）
 *   - 之后按 categories 顺序输出有工具的分类（含开发中的，未上线会降透明度）
 * @returns {Array<{key,name,tools:Array}>}
 */
function getModules () {
  const all = tools
    .filter(function (t) {
      // planned = 需要后端服务（PDF/Office/视频），当前阶段不做，不放进首页网格，
      // 否则用户会看到一堆点不动的灰格子
      return t.status !== 'planned'
    })
    .sort(function (a, b) {
      return (a.order || 999) - (b.order || 999)
    })
    .map(decorate)

  const modules = []

  const hotTools = all.filter(function (t) {
    return !!t.hot
  })
  if (hotTools.length) {
    modules.push({ key: 'hot', name: '热门工具', tools: hotTools })
  }

  categories
    .slice()
    .sort(function (a, b) {
      return (a.order || 999) - (b.order || 999)
    })
    .forEach(function (cat) {
      const list = all.filter(function (t) {
        return t.category === cat.key
      })
      if (list.length) modules.push({ key: cat.key, name: cat.name, tools: list })
    })

  return modules
}

/**
 * 扁平的工具列表（首页卡片、搜索结果都用它）
 * 排除 planned（需要后端、当前不做的），保留 coming（开发中降透明度展示）
 * @returns {Array}
 */
function getDisplayTools () {
  return tools
    .filter(function (t) {
      return t.status !== 'planned'
    })
    .sort(function (a, b) {
      return (a.order || 999) - (b.order || 999)
    })
    .map(decorate)
}

/**
 * 已上线工具
 * @returns {Array}
 */
function getOnlineTools () {
  return tools
    .filter(function (t) {
      return t.status === 'online'
    })
    .sort(function (a, b) {
      return (a.order || 999) - (b.order || 999)
    })
    .map(decorate)
}

/**
 * 按分类取已上线工具（「更多图片工具」页用）
 * @param {String} category
 * @returns {Array} 已装饰
 */
function getToolsByCategory (category) {
  return tools
    .filter(function (t) {
      return t.category === category && t.status === 'online'
    })
    .sort(function (a, b) {
      return (a.order || 999) - (b.order || 999)
    })
    .map(decorate)
}

/**
 * 首页「全部」视图要展示的工具：
 * 带 showInAll: false 的新工具只在「更多」页出现，避免首页每个分类越铺越长。
 * @returns {Array}
 */
function getHomeTools () {
  return getDisplayTools().filter(function (t) {
    return t.showInAll !== false
  })
}

/** 开发中的工具 */
function getComingTools () {
  return tools
    .filter(function (t) {
      return t.status === 'coming'
    })
    .sort(function (a, b) {
      return (a.order || 999) - (b.order || 999)
    })
    .map(decorate)
}

/**
 * 是否需要后端服务的工具（当前阶段一个都不做）
 * 保留这个函数是为了让"删除后端依赖工具"这件事可验证：
 * 工具箱里不该出现任何 engine !== 'local' 的工具。
 */
function getBackendTools () {
  return tools.filter(function (t) {
    return t.engine && t.engine !== 'local'
  })
}

/**
 * 远期方向（不是工具，不给用户"即将上线"的承诺）
 * 当前没有服务器预算，所以这些只作为扩展说明展示。
 */
function getRoadmap () {
  return roadmap.slice()
}

/**
 * 根据 id 获取工具
 * 返回**已装饰**的完整对象（含 tintKey / available / shortName / tagLine），
 * 这样任何调用方拿到的都是可直接渲染的数据，不会漏字段
 * @param {String} id
 */
function getToolById (id) {
  const found = tools.filter(function (t) {
    return t.id === id
  })[0]
  return found ? decorate(found) : null
}

/** 已上线工具数量 */
function getOnlineCount () {
  return tools.filter(function (t) {
    return t.status === 'online'
  }).length
}

module.exports = {
  categories: categories,
  tools: tools,
  roadmap: roadmap,
  /** 首页热门推荐配置（只改这里就能换轮播内容） */
  hot: hot,
  getHotTools: getHotTools,
  getModules: getModules,
  getDisplayTools: getDisplayTools,
  getHomeTools: getHomeTools,
  getToolsByCategory: getToolsByCategory,
  getOnlineTools: getOnlineTools,
  getComingTools: getComingTools,
  getBackendTools: getBackendTools,
  getRoadmap: getRoadmap,
  getToolById: getToolById,
  getOnlineCount: getOnlineCount,
  /** 色板 key（供调试/校验用） */
  TINT_KEYS: TINT_KEYS
}

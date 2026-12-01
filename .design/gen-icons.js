/**
 * 图标生成器（设计工具，产物 assets/icons.wxss，会被打进小程序包）
 *
 * 做法：把 24×24 的线性 SVG 图标转成 data-URI 掩膜（-webkit-mask-image），
 *       颜色由 CSS 变量控制 —— 一套图标任意染色、矢量清晰、零图片文件。
 * 体积优化：公共描边属性集中写在 <g> 上，且只输出 -webkit- 前缀
 *          （微信各端渲染内核都是 WebKit 系，官方模板的导航栏也是这么写的）。
 * 注意：SVG 里不写 '#'（用 black / none），既省编码也让设计系统色值检查能通过。
 */
const fs = require('fs')
const path = require('path')

/** 公共描边属性（写在 <g> 上，子元素自动继承） */
const S = "fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'"
/** 实心元素覆盖 */
const F = "fill='black' stroke='none'"

/** 九宫格：3×3 的小方块（线性版与实心版共用同一套坐标） */
const NINE_RECTS = (function () {
  let out = ''
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      out += `<rect x='${3 + c * 6.5}' y='${3 + r * 6.5}' width='5.5' height='5.5' rx='1.4'/>`
    }
  }
  return out
})()

/** 图标定义：key → SVG 内层标记（无需重复写描边属性） */
const ICONS = {
  // 工具箱（品牌）
  toolbox:
    `<rect x='3' y='7.5' width='18' height='12.5' rx='2.5'/>` +
    `<path d='M9 7.5V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1.5'/>` +
    `<path d='M3 12.5h18'/>`,
  // 图片格式转换：照片 + 转换标记（右下角圆形徽标里带箭头）
  format:
    `<rect x='3' y='4' width='12.5' height='12.5' rx='2.5'/>` +
    `<path d='M3 13l3.4-3.4 2.6 2.6 2.5-2.5 3.5 3.5'/>` +
    `<circle cx='7.6' cy='8.6' r='1.3'/>`,
  // 图片压缩：两个向内收拢的实心三角
  // （描边版本在小尺寸下两条尖角会交叉成 ✕，必须用实心形状才读得准）
  compress:
    `<polygon points='3.5,6 11.5,12 3.5,18' ${F}/>` +
    `<polygon points='20.5,6 12.5,12 20.5,18' ${F}/>`,
  // 目标体积：刻度尺
  target: `<path d='M3 8h18v8H3z'/>` + `<path d='M7 8v3M11 8v4.5M15 8v3M19 8v4.5'/>`,
  // 加水印：照片 + 两条斜向水印笔画
  mark:
    `<rect x='3.5' y='4.5' width='17' height='15' rx='2.5'/>` +
    `<path d='M7 15.5l4-4.5'/>` +
    `<path d='M12.5 15.5l4-4.5'/>`,
  // 九宫格切图：3×3 方块
  grid9: NINE_RECTS,
  // 长图拼接：上下两块相接
  stitch:
    `<rect x='4' y='3' width='16' height='7.5' rx='2'/>` +
    `<rect x='4' y='13.5' width='16' height='7.5' rx='2'/>`,
  // 排序与删除（列表操作用）
  up: `<path d='M6 14.5l6-6 6 6'/>`,
  down: `<path d='M6 9.5l6 6 6-6'/>`,
  close: `<path d='M6.5 6.5l11 11M17.5 6.5l-11 11'/>`,
  // 搜索（首页搜索框）
  search: `<circle cx='11' cy='11' r='6.5'/>` + `<path d='M16 16l4.5 4.5'/>`,
  // 尺寸调整：两个嵌套方框（外框 = 目标尺寸）
  resize:
    `<rect x='3' y='3' width='18' height='18' rx='3'/>` +
    `<rect x='8' y='8' width='8' height='8' rx='1.5'/>`,
  // 加权平均成绩：三根递增柱 + 基线
  chart:
    `<path d='M3.5 19.5h17'/>` +
    `<path d='M6.5 19.5v-6'/>` +
    `<path d='M12 19.5V6'/>` +
    `<path d='M17.5 19.5v-9'/>`,
  // 工资：钱包 + 卡口
  wallet:
    `<rect x='3' y='6' width='18' height='13' rx='2.5'/>` +
    `<path d='M3 10.5h18'/>` +
    `<path d='M15.5 14.5h2.5'/>`,
  // 倒计时：沙漏
  hourglass:
    `<path d='M7 3h10'/>` +
    `<path d='M7 21h10'/>` +
    `<path d='M8 3v3.4c0 2.1 4 3.6 4 5.6s-4 3.5-4 5.6V21'/>` +
    `<path d='M16 3v3.4c0 2.1-4 3.6-4 5.6s4 3.5 4 5.6V21'/>`,
  // 房贷：房子
  home:
    `<path d='M4 10.5L12 4l8 6.5'/>` +
    `<path d='M6.2 9.8V20h11.6V9.8'/>` +
    `<path d='M10.2 20v-5.2h3.6V20'/>`,
  // 日期：日历
  calendar:
    `<rect x='3.5' y='5' width='17' height='15' rx='2.5'/>` +
    `<path d='M3.5 9.8h17'/>` +
    `<path d='M8 3.5v3M16 3.5v3'/>`,
  // 个税反算：天平（收支平衡）
  scale:
    `<path d='M12 4v16'/>` +
    `<path d='M6 7h12'/>` +
    `<path d='M6 7l-2.5 6h5z'/>` +
    `<path d='M18 7l-2.5 6h5z'/>` +
    `<path d='M8.5 20h7'/>`,
  // 大写金额：票据
  receipt:
    `<path d='M5 3.5h14v17l-2.3-1.6-2.4 1.6-2.3-1.6-2.4 1.6-2.3-1.6-2.3 1.6z'/>` +
    `<path d='M8.5 8.5h7'/>` +
    `<path d='M8.5 12.5h7'/>`,
  // 年龄：生日蛋糕
  cake:
    `<path d='M4 20.5h16'/>` +
    `<path d='M5.5 20.5v-6.5h13v6.5'/>` +
    `<path d='M5.5 16.5c1.6 1.4 3.2 1.4 4.8 0 1.6 1.4 3.2 1.4 4.8 0 1.1.9 2.1 1.2 3.4.6'/>` +
    `<path d='M12 14V11'/>` +
    `<path d='M12 8.6c.8-.7.8-1.6 0-2.4-.8.8-.8 1.7 0 2.4z'/>`,
  // 单位换算：刻度尺
  ruler:
    `<rect x='2.5' y='8.5' width='19' height='7' rx='2'/>` +
    `<path d='M7 8.5v3M11 8.5v2M15 8.5v3M19 8.5v2'/>`,
  // BMI：心跳线
  heart:
    `<path d='M3 12.5h3.5l1.8-3.6 2.6 7 2.3-4.5 1.5 1.1H21'/>`,
  // 边框：外框 + 内框
  frame:
    `<rect x='3' y='4.5' width='18' height='15' rx='2.5'/>` +
    `<rect x='7' y='8.5' width='10' height='7' rx='1'/>`,
  // 批量：三层叠放
  layers:
    `<path d='M12 3l8 4.5-8 4.5-8-4.5z'/>` +
    `<path d='M4 12l8 4.5 8-4.5'/>` +
    `<path d='M4 16.5L12 21l8-4.5'/>`,
  // 取色：调色盘
  palette:
    `<path d='M12 3a9 9 0 1 0 0 18c1.4 0 2.2-.9 2.2-2 0-1.2-.9-1.7-.9-2.8 0-1 .8-1.8 1.9-1.8H17a4 4 0 0 0 4-4c0-4.1-4-7.4-9-7.4z'/>` +
    `<circle cx='7.5' cy='11' r='1.1' ${F}/>` +
    `<circle cx='10' cy='6.8' r='1.1' ${F}/>` +
    `<circle cx='15' cy='6.8' r='1.1' ${F}/>`,
  // 画质优先：星芒
  sparkle:
    `<path d='M12 3.5l1.7 4.8 4.8 1.7-4.8 1.7L12 16.5l-1.7-4.8L5.5 10l4.8-1.7z'/>` +
    `<path d='M18.5 16.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z'/>`,
  // 文档
  doc: `<path d='M6.5 3h8l4 4v14h-12z'/>` + `<path d='M14.5 3v4h4'/>` + `<path d='M9.5 13h5M9.5 16.5h5'/>`,
  // 表格
  sheet: `<rect x='3.5' y='4.5' width='17' height='15' rx='2.5'/>` + `<path d='M3.5 9.5h17M9.5 9.5v10M15.5 9.5v10'/>`,
  // 视频
  video: `<rect x='3' y='5.5' width='18' height='13' rx='3'/>` + `<path d='M10.5 9.5l4.5 2.5-4.5 2.5z' ${F}/>`,
  // 次数（票券）
  ticket:
    `<path d='M4 8.5h16v2.2a2.3 2.3 0 0 0 0 4.6v2.2H4v-2.2a2.3 2.3 0 0 0 0-4.6z'/>` +
    `<path d='M12 11v4' stroke-dasharray='1.6 2'/>`,
  // 看视频
  play: `<path d='M8 5.2l11.5 6.8L8 18.8z' ${F}/>`,
  // 本机处理
  shield:
    `<path d='M12 3l7 2.8v6.1c0 4.4-2.9 7.4-7 9.1-4.1-1.7-7-4.7-7-9.1V5.8z'/>` +
    `<path d='M9 11.9l2.2 2.2L15.4 10'/>`,
  // 选图
  camera:
    `<rect x='3' y='7' width='18' height='13' rx='3'/>` +
    `<path d='M8.2 7l1.5-2.5h4.6L15.8 7'/>` +
    `<circle cx='12' cy='13.4' r='3.3'/>`,
  // 完成
  check: `<path d='M5 12.6l4.7 4.7L19 6.9'/>`,
  // 云端
  cloud: `<path d='M7.2 18.5h9.6a4.2 4.2 0 0 0 .6-8.35A5.6 5.6 0 0 0 6.6 9.2 4.35 4.35 0 0 0 7.2 18.5z'/>`,
  // 分享
  share: `<path d='M12 3.5v9.5'/>` + `<path d='M8.5 7L12 3.5 15.5 7'/>` + `<path d='M5 13.5V18a2.5 2.5 0 0 0 2.5 2.5h9A2.5 2.5 0 0 0 19 18v-4.5'/>`,
  // 反馈
  chat: `<path d='M4.5 6.5h15v9.5h-8.2L6 20.5v-4.5H4.5z'/>` + `<path d='M9 10h6M9 12.8h4'/>`,
  // 版本
  info: `<circle cx='12' cy='12' r='8.5'/>` + `<path d='M12 11v5.5'/>` + `<circle cx='12' cy='11' r='1.1' ${F}/>`,
  // 去水印（橡皮）
  eraser:
    `<path d='M6.4 14.6l7-7a2.4 2.4 0 0 1 3.4 0l3.2 3.2a2.4 2.4 0 0 1 0 3.4l-5.6 5.6H9.6z'/>` +
    `<path d='M4 20.6h16'/>` +
    `<path d='M10.6 10.4l6.6 6.6'/>`,
  // 发现（罗盘）
  compass: `<circle cx='12' cy='12' r='8.5'/>` + `<path d='M15.4 8.6l-2.1 4.7-4.7 2.1 2.1-4.7z'/>`,
  // 更多（四点）
  dots:
    `<circle cx='8.4' cy='8.4' r='2' ${F}/>` +
    `<circle cx='15.6' cy='8.4' r='2' ${F}/>` +
    `<circle cx='8.4' cy='15.6' r='2' ${F}/>` +
    `<circle cx='15.6' cy='15.6' r='2' ${F}/>`
}

/** 转 data-URI：只做必要编码（< > #），保留空格 */
function toDataUri (inner) {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'><g ${S}>${inner}</g></svg>`
  return svg.replace(/</g, '%3C').replace(/>/g, '%3E').replace(/#/g, '%23')
}

/** 图标颜色角色（与 app.wxss 的 token 对应） */
const COLORS = [
  ['ink', 'var(--c-ink)'],
  ['etch', 'var(--c-etch)'],
  ['faint', 'var(--c-faint)'],
  ['signal', 'var(--c-signal-ink)'],
  ['image', 'var(--c-cat-image)'],
  ['document', 'var(--c-cat-document)'],
  ['media', 'var(--c-cat-media)'],
  ['utility', 'var(--c-cat-utility)'],
  ['mute', 'var(--c-faint)'],
  ['white', 'var(--c-panel)']
]

const L = []
L.push('/* ============================================================================')
L.push(' *  图标库 —— 由 .design/gen-icons.js 生成，请勿手改')
L.push(' *  用法：<view class="icon icon-format icon--image"></view>')
L.push(' *    尺寸：默认 40rpx，可加 .icon--sm(32) / .icon--lg(56) / .icon--xl(72)')
L.push(' *    染色：.icon--ink / --etch / --faint / --signal / --image / --document / --media / --utility / --mute')
L.push(' *  实现：-webkit-mask 掩膜（微信各端内核均为 WebKit 系），矢量清晰、零图片文件')
L.push(' * ============================================================================ */')
L.push('.icon {')
L.push('  display: inline-block;')
L.push('  width: 40rpx;')
L.push('  height: 40rpx;')
L.push('  flex: none;')
L.push('  vertical-align: middle;')
L.push('  background-color: var(--icon-color, var(--c-etch));')
L.push('  -webkit-mask-repeat: no-repeat;')
L.push('  -webkit-mask-position: center;')
L.push('  -webkit-mask-size: contain;')
L.push('}')
L.push('')
L.push('.icon--sm { width: 32rpx; height: 32rpx; }')
L.push('.icon--lg { width: 56rpx; height: 56rpx; }')
L.push('.icon--xl { width: 72rpx; height: 72rpx; }')
L.push('')

Object.keys(ICONS).forEach(function (name) {
  L.push(`.icon-${name} {`)
  L.push(`  -webkit-mask-image: url("data:image/svg+xml;charset=utf8,${toDataUri(ICONS[name])}");`)
  L.push('}')
})
L.push('')

COLORS.forEach(function (pair) {
  L.push(`.icon--${pair[0]} { --icon-color: ${pair[1]}; }`)
})
L.push('')

/**
 * 说明：早期版本这里还生成过一套「彩色应用图标」（.gi-*，渐变方块 + 白色字形）。
 * 现在首页改为「柔和底色方块（.tile--<tint>）+ 掩膜图标（颜色由 --tile-ink 继承）」，
 * 一套色板 9 个色就能覆盖全部工具，不再需要逐图标烘焙颜色，所以已移除。
 * 色板定义在 app.wxss 的 --t-*-wash / --t-*-ink。
 */

const out = path.join(__dirname, '..', 'assets', 'icons.wxss')
fs.writeFileSync(out, L.join('\n'), 'utf8')
console.log('icons: 线性 ' + Object.keys(ICONS).length + ' 个 → assets/icons.wxss  ' + (fs.statSync(out).size / 1024).toFixed(1) + 'KB')

/**
 * 设计预览生成器（仅用于设计评审，产物在 .design/ 内，不会进入小程序包）
 * 把真实的 WXSS（app.wxss + 图标库 + 页面 wxss + 组件 wxss）转成浏览器可渲染的 HTML：
 *   rpx → px（按 750rpx = 375px 折算），page 选择器 → body，内联 @import
 * 并把 WXML 的结构按样例数据展开成静态 HTML。
 */
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..')
const OUT = path.join(__dirname, 'preview')

function rpx2px (css) {
  return css.replace(/(-?\d*\.?\d+)rpx/g, function (m, n) {
    return parseFloat(n) / 2 + 'px'
  })
}

/** 读 CSS 并内联 @import（WXSS 的 @import 在浏览器里解析不到） */
function readCss (files) {
  return files
    .map(function (f) {
      const css = fs.readFileSync(path.join(ROOT, f), 'utf8')
      return css.replace(/@import\s+["']([^"']+)["']\s*;/g, function (m, p) {
        return fs.readFileSync(path.join(ROOT, p), 'utf8')
      })
    })
    .join('\n')
}

const BASE_CSS = readCss([
  'app.wxss',
  'components/quota-bar/quota-bar.wxss',
  'components/ad-unlock-modal/ad-unlock-modal.wxss'
])

/** 预览专用覆盖：撑开整页便于截全图；关掉动画；补 box-sizing（预览用 div/span 替代 view/text） */
const OVERRIDE = `
*, *::before, *::after { box-sizing: border-box; }
*, *::before, *::after { animation: none !important; transition: none !important; }
body { height: auto !important; display: block !important; }
.scrollarea { flex: none !important; overflow: visible !important; height: auto !important; }
.mock-statusbar { height: 20px; display: flex; align-items: center; justify-content: center;
  font-size: 11px; color: #14171C; letter-spacing: .5px; background: #fff; }
.mock-navbar { height: 44px; display: flex; align-items: center; justify-content: center;
  position: relative; font-size: 17px; font-weight: bold; color: #000; background: #fff; }
.mock-navbar__title { font-weight: bold; }
/* 右上角入口：真机上微信胶囊按钮占了最右侧，所以这里也留出约 90px */
.mock-navbar__right { position: absolute; right: 96px; font-size: 14px; font-weight: normal; color: #5b6472; }
.mock-tabbar { height: 56px; background: #fff; border-top: 1px solid #d3d8e0; display: flex;
  align-items: center; }
.mock-tab { flex: 1; display: flex; flex-direction: column; align-items: center; gap: 3px;
  font-size: 10px; color: #8a9099; }
.mock-tab.is-on { color: #e8452f; }
.mock-photo { background: #dfe3e9; color: #6e7683; font-size: 13px; display: flex; align-items: center;
  justify-content: center; min-height: 170px; }
.mock-slider { position: relative; height: 28px; margin-top: 8px; }
.mock-slider__track { position: absolute; top: 12px; left: 0; right: 0; height: 4px; background: #e3e7ec;
  border-radius: 999px; }
.mock-slider__fill { height: 100%; background: #dc3a20; border-radius: 999px; }
.mock-slider__knob { position: absolute; top: 4px; width: 20px; height: 20px; margin-left: -10px;
  border-radius: 50%; background: #fff; border: 1px solid #d3d8e0; }
.mock-switch { width: 44px; height: 26px; border-radius: 999px; background: #e3e7ec; position: relative; }
.mock-switch--on { background: #dc3a20; }
.mock-switch--on::after { content: ''; position: absolute; top: 2px; right: 2px; width: 22px; height: 22px;
  border-radius: 50%; background: #fff; }
.mock-photo--tile { min-height: 0; height: 100%; font-size: 0; }
.mock-photo--thumb { width: 48px; height: 48px; min-height: 0; border-radius: 4px; font-size: 0; }
.mock-photo--long { min-height: 340px; }
.mock-tab img { width: 24px; height: 24px; }
`

const TABS = [
  { key: 'index', icon: 'tool', text: '工具箱' },
  { key: 'more', icon: 'more', text: '我的' }
]

function wrap (title, bodyHtml, pageCss, opts) {
  const o = opts || {}
  const css = rpx2px(BASE_CSS + '\n' + pageCss).replace(/(^|\n)\s*page\s*\{/g, '$1body {')
  const tabbar = o.tab
    ? `<div class="mock-tabbar">${TABS.map(function (t) {
        const on = o.tab === t.key
        return `<div class="mock-tab ${on ? 'is-on' : ''}">
          <img src="../../assets/tabbar/${t.icon}${on ? '-active' : ''}.png"><span>${t.text}</span>
        </div>`
      }).join('')}</div>`
    : ''
  return `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"><style>
  html, body { margin: 0; padding: 0; width: 375px; }
  * { -webkit-font-smoothing: antialiased; }
${css}
${OVERRIDE}
</style></head>
<body>
  <div class="mock-statusbar">9:41</div>
  <div class="mock-navbar"><span class="mock-navbar__title">${title}</span>${o.navRight ? `<span class="mock-navbar__right">${o.navRight}</span>` : ''}</div>
  ${bodyHtml}
  ${tabbar}
</body></html>`
}

/* ============================ 复用片段 ============================ */
const CORNERS = `
  <div class="frame__corner frame__corner--tl"></div>
  <div class="frame__corner frame__corner--tr"></div>
  <div class="frame__corner frame__corner--bl"></div>
  <div class="frame__corner frame__corner--br"></div>`

/**
 * 次数读数行 —— 当前策略是「全部免费、不限次数」，所以**一律不渲染**
 * （与 components/quota-bar/quota-bar.wxml 的 wx:if="{{!unlimited}}" 一致）
 * 传入 remaining 时仍可渲染读数版本，用于将来做次数限制时对照预览
 */
function quotaBar (remaining, free, bonus, forceNumeric) {
  if (remaining === undefined || (!forceNumeric && remaining === null)) {
    // 不限次数模式：整行不渲染（用户不需要看到「不限次数 / 全部免费」这类提示）
    return ''
  }
  const exhausted = remaining <= 0
  return `<div class="quota ${exhausted ? 'is-empty' : ''}">
    <div class="quota__lead">
      <div class="quota__label"><div class="icon icon-ticket icon--sm icon--faint"></div><span>今日剩余</span></div>
      <div class="quota__value"><span class="readout">${remaining}</span><span class="unit">次</span></div>
    </div>
    <div class="quota__cells">
      <div class="quota__cell"><span class="quota__cell-k">免费</span><span class="quota__cell-v readout">${free}</span></div>
      <div class="quota__cell"><span class="quota__cell-k">奖励</span><span class="quota__cell-v readout">${bonus}</span></div>
      ${exhausted ? '<div class="quota__cta">去补充</div>' : ''}
    </div>
  </div>`
}

function specRows (rows) {
  return rows
    .map((r) => `<div class="spec"><span class="spec__k">${r[0]}</span><span class="spec__v readout">${r[1]}</span></div>`)
    .join('')
}

/** 首页工具卡片（2 列）：专属色图标块 + 名称 + 说明 */
function toolCard (tint, icon, name, desc, off) {
  return `<div class="card ${off ? 'card--off' : ''}">
    <div class="card__inner">
      <div class="tile tile--${tint}"><div class="icon icon-${icon} icon--lg"></div></div>
      <div class="card__name">${name}</div>
      <div class="card__desc">${desc}</div>
    </div>
  </div>`
}

/** 区块标题（左标题 + 可选副标题 + 右「N 个 ›」） */
function section (title, more, desc) {
  return `<div class="sect">
    <div class="sect__lead"><span class="sect__title">${title}</span>${desc ? `<span class="sect__desc">${desc}</span>` : ''}</div>
    <span class="sect__more readout">${more || ''}</span>
  </div>`
}

/** 分类标签行 */
function chips (list, active) {
  return `<div class="chips">${list
    .map((c) => `<div class="chip ${c === active || (!active && c === '全部') ? 'is-on' : ''}">${c}</div>`)
    .join('')}</div>`
}

/** 搜索框 */
function searchBar (text) {
  return `<div class="search">
    <div class="icon icon-search icon--sm icon--faint"></div>
    <div class="search__input ${text ? '' : 'search__ph'}">${text || '想用什么工具？搜一下'}</div>
  </div>`
}

/* ---------------- 首页（按类别分组） ---------------- */
const INDEX_BODY = `
<div class="page-body">
  ${searchBar('')}
  ${chips(['全部', '图片工具', '钱与工资', '学习考试', '日期时间', '生活常用'], '全部')}

  <!-- 热门推荐轮播：mock 里只画第一屏（真实页面用 swiper 自动轮播 4 屏） -->
  <div class="hot">
    <div class="hero hot__card tile--blue">
      <div class="hero__body">
        <div class="hero__badge">★ 热门推荐</div>
        <div class="hero__title">图片压缩</div>
        <div class="hero__desc hot__desc">照片压到几百 KB，微信发得出去、画质几乎不变</div>
        <div class="hero__cta">立即体验 →</div>
      </div>
      <div class="hero__tile tile--blue"><div class="icon icon-compress icon--xl"></div></div>
    </div>
  </div>
  <div class="hot__dots">
    <div class="hot__dot is-on"></div>
    <div class="hot__dot"></div>
    <div class="hot__dot"></div>
    <div class="hot__dot"></div>
  </div>

  ${section('图片工具', '6 个 ›', '编辑・转换・压缩')}
  <div class="cards">
    ${toolCard('teal', 'format', '图片格式转换', 'JPG / PNG / BMP / ICO 互转')}
    ${toolCard('blue', 'compress', '图片压缩', '智能 / 画质 / 目标体积')}
    ${toolCard('violet', 'mark', '图片加水印', '文字水印、平铺防盗')}
    ${toolCard('orange', 'grid9', '九宫格切图', '一键切朋友圈九宫格')}
    ${toolCard('indigo', 'stitch', '长图拼接', '多张图接成一张长图')}
    ${toolCard('cyan', 'resize', '图片尺寸调整', '一寸二寸证件照、头像方图')}
  </div>

  ${section('钱与工资', '4 个 ›', '工资・社保・贷款')}
  <div class="cards">
    ${toolCard('mint', 'shield', '五险一金明细', '拆开看每项扣多少')}
    ${toolCard('lime', 'scale', '个税反算', '想拿到手多少，反推税前')}
    ${toolCard('pink', 'home', '房贷计算器', '等额本息 / 等额本金')}
    ${toolCard('rose', 'receipt', '人民币大写', '报销开票用的规范大写')}
  </div>

  ${section('学习考试', '2 个 ›', '成绩・倒计时')}
  <div class="cards">
    ${toolCard('teal', 'chart', '加权平均成绩', '按学分权重算平均分')}
    ${toolCard('violet', 'hourglass', '考试倒计时', '高考等考试日期倒计时')}
  </div>

  ${section('日期时间', '2 个 ›', '日期・年龄工龄')}
  <div class="cards">
    ${toolCard('slate', 'calendar', '日期计算器', '相差多少天 / 往后推')}
    ${toolCard('indigo', 'cake', '年龄与工龄', '精确到天的周岁与工龄')}
  </div>

  ${section('生活常用', '2 个 ›', '单位・健康')}
  <div class="cards">
    ${toolCard('cyan', 'ruler', '单位换算', '长度重量体积温度数据')}
    ${toolCard('blue', 'heart', 'BMI 计算', '按中国标准算 BMI')}
  </div>

</div>`

/* ---------------- 图片格式转换（结果态） ---------------- */
const CONVERT_BODY = `
<div class="page-body">
  ${quotaBar(null)}

  <div class="panel">
    <div class="panel-head">
      <span class="panel-head__idx readout">1</span>
      <span class="panel-head__title">选择图片</span>
      <span class="panel-head__meta">已选择</span>
    </div>
    <div class="frame frame--image">
      ${CORNERS}
      <div class="frame__media media--fit" style="background:#cfd6e2;display:flex;align-items:center;justify-content:center;color:#5b6472;font-size:12px">IMG_2043.JPG</div>
    </div>
    <div class="specs">
      ${specRows([['文件', 'IMG_2043.JPG'], ['尺寸', '1920 × 1440'], ['体积', '3.20 MB']])}
    </div>
    <div class="text-action">重新选择</div>
  </div>

  <div class="panel">
    <div class="panel-head">
      <span class="panel-head__idx readout">2</span>
      <span class="panel-head__title">目标格式</span>
      <span class="panel-head__meta">JPG</span>
    </div>
    <div class="fmts">
      <div class="fmt is-on">
        <span class="fmt__label readout">JPG</span><span class="fmt__desc">体积小 · 通用</span><div class="fmt__bar"></div>
      </div>
      <div class="fmt">
        <span class="fmt__label readout">PNG</span><span class="fmt__desc">无损 · 透明</span><div class="fmt__bar"></div>
      </div>
      <div class="fmt">
        <span class="fmt__label readout">BMP</span><span class="fmt__desc">无压缩位图</span><div class="fmt__bar"></div>
      </div>
      <div class="fmt">
        <span class="fmt__label readout">ICO</span><span class="fmt__desc">图标文件</span><div class="fmt__bar"></div>
      </div>
    </div>
    <div class="opt">
      <div class="opt__head"><span class="opt__k">画质</span><span class="opt__v readout">92%</span></div>
      <div class="opt__slider" style="position:relative;height:28px;margin-top:8px">
        <div style="position:absolute;left:0;right:0;top:12px;height:2px;background:#d3d8e0"></div>
        <div style="position:absolute;left:0;width:86%;top:12px;height:2px;background:#f2b01e"></div>
        <div style="position:absolute;left:calc(86% - 9px);top:3px;width:18px;height:18px;border-radius:50%;background:#14171c"></div>
      </div>
      <div class="note">越低体积越小，60% ~ 95% 通常看不出差别</div>
    </div>
    <div class="opt opt--switch">
      <div class="flex-1">
        <div class="opt__k">保持原始尺寸</div>
        <div class="note">关闭后，长边超过 4096px 的图片会等比缩小</div>
      </div>
      <div style="width:44px;height:26px;border-radius:13px;background:#d3d8e0;position:relative">
        <div style="position:absolute;left:2px;top:2px;width:22px;height:22px;border-radius:50%;background:#fff"></div>
      </div>
    </div>
  </div>

  <div class="panel">
    <div class="panel-head">
      <span class="panel-head__idx readout">3</span>
      <span class="panel-head__title">转换</span>
      <span class="panel-head__meta">就绪</span>
    </div>
    <button class="btn-primary btn-block">开始转换</button>
  </div>

  <div class="panel">
    <div class="panel-head">
      <div class="icon icon-check icon--sm icon--image panel-head__icon"></div>
      <span class="panel-head__title">转换结果</span>
      <span class="panel-head__meta readout">JPG / 92%</span>
    </div>
    <div class="frame frame--image">
      ${CORNERS}
      <div class="frame__media media--flow" style="height:150px;background:#cfd6e2;display:flex;align-items:center;justify-content:center;color:#5b6472;font-size:12px">转换后的图片</div>
    </div>
    <div class="readout-bar">
      <div class="readout-bar__pair">
        <div class="readout-bar__side">
          <div class="readout-bar__label">转换前</div>
          <div class="readout-bar__value readout">3.20 MB</div>
        </div>
        <div class="readout-bar__side readout-bar__side--right">
          <div class="readout-bar__label">转换后</div>
          <div class="readout-bar__value readout-bar__value--signal readout">880 KB</div>
        </div>
      </div>
      <div class="ruler"><div class="ruler__fill" style="width:27%"></div></div>
      <div class="readout-bar__delta readout-bar__delta--good">体积减少 72%</div>
    </div>
    <div class="specs">
      ${specRows([['输出尺寸', '1920 × 1440'], ['原始尺寸', '1920 × 1440']])}
    </div>
    <div class="actions">
      <button class="btn-quiet flex-1">预览</button>
      <button class="btn-primary flex-1">保存到相册</button>
    </div>
    <div class="text-action">继续转换其他图片</div>
  </div>

  <div class="panel panel--sub">
    <div class="tip-list">
      <div class="tip-item">转换在你手机本地完成，图片不会上传服务器。</div>
      <div class="tip-item">四种目标格式都在你手机本机产出，不上传、不需要服务器：JPG 与 PNG 由系统画布导出，BMP 与 ICO 由本工具纯 JS 打包。</div>
      <div class="tip-item">暂不支持导出 WEBP：微信画布只能导出 JPG / PNG，本机也没有 WEBP 编码器。</div>
    </div>
  </div>
</div>`

/* ---------------- 空态（未选图） ---------------- */
const EMPTY_BODY = `
<div class="page-body">
  ${quotaBar(null)}

  <div class="panel">
    <div class="panel-head">
      <span class="panel-head__idx readout">1</span>
      <span class="panel-head__title">选择图片</span>
      <span class="panel-head__meta">未选择</span>
    </div>
    <div class="frame frame--image picker">
      ${CORNERS}
      <div class="picker__inner">
        <div class="icon icon-camera icon--xl icon--image"></div>
        <div class="picker__text">选择一张图片</div>
        <div class="picker__hint readout">JPG / PNG / BMP / ICO</div>
      </div>
    </div>
  </div>

  <div class="panel">
    <div class="panel-head">
      <span class="panel-head__idx readout">2</span>
      <span class="panel-head__title">压缩设置</span>
      <span class="panel-head__meta">智能压缩</span>
    </div>
    <div class="fmts">
      <div class="fmt is-on"><span class="fmt__label">智能压缩</span><span class="fmt__desc">自动平衡画质与体积</span><div class="fmt__bar"></div></div>
      <div class="fmt"><span class="fmt__label">画质优先</span><span class="fmt__desc">自己决定压缩比例</span><div class="fmt__bar"></div></div>
      <div class="fmt"><span class="fmt__label">目标体积</span><span class="fmt__desc">压到指定大小以内</span><div class="fmt__bar"></div></div>
    </div>
    <div class="note note--block">长边超过 1920px 的图片会等比缩小，并以 85% 画质输出。发朋友圈、发群聊选这个就够。</div>
    <div class="opt">
      <div class="opt__k">输出格式</div>
      <div class="seg">
        <div class="seg__item is-on">保持原格式</div>
        <div class="seg__item">统一转 JPG</div>
      </div>
      <div class="note">PNG 保持 PNG，其余格式统一输出 JPG</div>
    </div>
  </div>

  <div class="panel">
    <div class="panel-head">
      <span class="panel-head__idx readout">3</span>
      <span class="panel-head__title">压缩</span>
      <span class="panel-head__meta">就绪</span>
    </div>
    <button class="btn-primary btn-block" disabled>开始压缩</button>
  </div>
</div>`

/* ---------------- 广告解锁弹窗 ---------------- */
const MODAL_OVERLAY = `
<div class="umodal">
  <div class="umodal__mask"></div>
  <div class="umodal__panel">
    <div class="umodal__title">免费次数已用完</div>
    <div class="umodal__body">观看完整激励视频，即可获得 1 次使用机会</div>
    <div class="frame umodal__frame">
      ${CORNERS}
      <div class="umodal__reward"><span class="readout umodal__reward-num">+1</span><span class="unit">次</span></div>
    </div>
    <button class="btn-primary umodal__confirm">
      <div class="icon icon-play icon--sm icon--ink btn-icon"></div><span>看视频领次数</span>
    </button>
    <div class="umodal__cancel">稍后再说</div>
    <div class="umodal__tips">完整观看广告后自动到账，中途关闭不发放；也可在「更多资源」页随时补充次数</div>
  </div>
</div>`

/* ---------------- 更多资源（Tab 4） ---------------- */
const MORE_BODY = `
<div class="page-body">
  <div class="panel">
    <div class="panel-head">
      <div class="icon icon-ticket icon--sm icon--signal panel-head__icon"></div>
      <span class="panel-head__title">使用次数</span>
      <span class="panel-head__meta readout">2026-10-09</span>
    </div>
    <div class="frame frame--signal quota-window">
      ${CORNERS}
      <div class="quota-window__inner">
        <div class="quota-window__value"><span class="quota-window__unlimited">不限次数</span></div>
        <div class="quota-window__cells">
          <div class="quota-window__cell"><span class="quota-window__cell-k">使用</span><span class="quota-window__cell-v">全部免费</span></div>
          <div class="quota-window__cell"><span class="quota-window__cell-k">今日已用</span><span class="quota-window__cell-v readout">4</span></div>
        </div>
      </div>
    </div>
    <div class="note note--center">当前所有工具不限次使用，也没有任何付费项目。</div>
    <div class="note note--center">接入流量广告后，这里会显示每日赠送次数与「看视频补次数」入口。</div>
  </div>

  <div class="panel">
    <div class="panel-head">
      <div class="icon icon-cloud icon--sm icon--etch panel-head__icon"></div>
      <span class="panel-head__title">云环境</span>
      <span class="panel-head__meta readout">已配置</span>
    </div>
    <div class="cell">
      <div class="cell__l"><div class="icon icon-shield icon--sm icon--utility"></div><span class="cell__k">运行云环境自检</span></div>
      <div class="cell__r"><span class="cell__v readout">develop</span><span class="cell__chev">›</span></div>
    </div>
    <div class="cell">
      <div class="cell__l"><div class="icon icon-cloud icon--sm icon--image"></div><span class="cell__k">环境 ID</span></div>
      <span class="cell__v readout">cloud1-d7gojd1h6…</span>
    </div>
  </div>

  <div class="panel">
    <div class="panel-head">
      <div class="icon icon-shield icon--sm icon--utility panel-head__icon"></div>
      <span class="panel-head__title">次数规则</span>
    </div>
    <div class="tip-list">
      <div class="tip-item">所有工具均不限次免费使用，没有任何次数限制。</div>
      <div class="tip-item">图片全部在你手机本地处理，不会上传服务器。</div>
      <div class="tip-item">全程免费，没有任何付费项目。</div>
    </div>
  </div>

  <div class="panel">
    <div class="panel-head">
      <div class="icon icon-toolbox icon--sm icon--etch panel-head__icon"></div>
      <span class="panel-head__title">工具情况</span>
    </div>
    <div class="cell">
      <div class="cell__l"><div class="icon icon-toolbox icon--sm icon--image"></div><span class="cell__k">工具库</span></div>
      <div class="cell__r"><span class="cell__v readout">已上线 5 个</span><span class="cell__chev">›</span></div>
    </div>
    <div class="cell">
      <div class="cell__l"><div class="icon icon-sparkle icon--sm icon--document"></div><span class="cell__k">后续计划</span></div>
      <div class="cell__r"><span class="cell__v readout">3 个</span></div>
    </div>
  </div>
  <!--OLD_RULES_END-->

  <div class="panel">
    <div class="panel-head">
      <div class="icon icon-info icon--sm icon--etch panel-head__icon"></div>
      <span class="panel-head__title">关于</span>
    </div>
    <button class="cell">
      <div class="cell__l"><div class="icon icon-share icon--sm icon--image"></div><span class="cell__k">分享给朋友</span></div>
      <span class="cell__chev">›</span>
    </button>
    <button class="cell">
      <div class="cell__l"><div class="icon icon-chat icon--sm icon--document"></div><span class="cell__k">意见反馈</span></div>
      <span class="cell__chev">›</span>
    </button>
    <div class="cell">
      <div class="cell__l"><div class="icon icon-info icon--sm icon--media"></div><span class="cell__k">版本</span></div>
      <span class="cell__v readout">v1.0.0</span>
    </div>
  </div>

  <div class="colophon">图片全部在你手机本地处理，不会上传服务器。</div>
</div>`

/* ---------------- 发现 ---------------- */
function discoverRow (tint, icon, name, desc, off) {
  return `<div class="row ${off ? 'row--off' : ''}">
    <div class="tile tile--${tint}"><div class="icon icon-${icon} icon--lg"></div></div>
    <div class="row__body"><div class="row__title">${name}</div><div class="row__desc">${desc}</div></div>
    ${off ? '<span class="tag tag--mute">计划中</span>' : '<span class="row__arrow">›</span>'}
  </div>`
}

const DISCOVER_BODY = `
<div class="page-body">
  <div class="module">
    <div class="module__title">全部功能（23 个）</div>
    ${discoverRow('teal', 'format', '图片格式转换', 'JPG / PNG / BMP / ICO 互转，支持压缩画质')}
    ${discoverRow('blue', 'compress', '图片压缩', '智能压缩 / 指定画质 / 压到目标体积')}
    ${discoverRow('violet', 'mark', '图片加水印', '文字水印 / 平铺防盗 / 九宫格定位')}
    ${discoverRow('orange', 'grid9', '九宫格切图', '一张图切成九块，发朋友圈不被裁')}
    ${discoverRow('indigo', 'stitch', '长图拼接', '多张图接成一张长图，聊天记录也能拼')}
    ${discoverRow('cyan', 'resize', '图片尺寸调整', '一寸二寸证件照 / 头像方图 / 自定义尺寸')}
    ${discoverRow('amber', 'wallet', '工资计算器', '五险一金与个税，算税后到手多少')}
  </div>

  <button class="btn-primary btn-block">去工具箱用起来</button>
</div>`

/* ---------------- 社保公积金明细（六险二金模式） ---------------- */
const CALC_INSURANCE_BODY = `
<div class="page-body">
  <div class="calc">
    <div class="calc__intro">五险一金或六险二金，逐项拆开看每月扣多少，顺便算算单位为你缴了多少。</div>

    <div class="panel">
      <div class="field">
        <div class="field__row">
          <span class="field__k">缴费基数</span>
          <div class="num-inline"><span class="num-input readout">20000</span><span class="unit">元</span></div>
        </div>
        <span class="field__tip">一般是税前工资；有上下限（当地社平工资的 60%~300%）</span>
      </div>

      <div class="field">
        <span class="field__k">缴费方案</span>
        <div class="fmts">
          ${[
            ['五险一金', '最常见', false],
            ['六险二金', '含年金', true]
          ]
            .map(
              (m) => `<div class="fmt ${m[2] ? 'is-on' : ''}">
            <span class="fmt__label">${m[0]}</span>
            <span class="fmt__desc">${m[1]}</span>
            <div class="fmt__bar"></div>
          </div>`
            )
            .join('')}
        </div>
        <span class="field__tip">六险二金 = 五险一金 + 补充医疗保险 + 企业年金</span>
      </div>

      <div class="field">
        <span class="field__k">公积金比例</span>
        <div class="fmts">
          ${['5%', '7%', '12%', '不缴']
            .map(
              (t, i) => `<div class="fmt ${i === 2 ? 'is-on' : ''}">
            <span class="fmt__label">${t}</span>
            <span class="fmt__desc"></span>
            <div class="fmt__bar"></div>
          </div>`
            )
            .join('')}
        </div>
        <span class="field__tip">单位与个人各缴一份，个人部分就是工资里扣的那笔</span>
      </div>

      <div class="field">
        <div class="field__row">
          <span class="field__k">补充医疗（个人）</span>
          <div class="num-inline"><span class="num-input readout">0</span><span class="unit">元/月</span></div>
        </div>
        <span class="field__tip">多数公司的补充医疗由单位全额缴纳，个人不缴就填 0</span>
      </div>

      <div class="field">
        <span class="field__k">企业年金（个人）</span>
        <div class="quick">
          <div class="quick__item">1%</div>
          <div class="quick__item is-on">2%</div>
          <div class="quick__item">4%</div>
        </div>
        <span class="field__tip">不超过计税基数 4% 的部分可税前扣除，超出部分要并入当月工资计税</span>
      </div>

      <div class="field">
        <span class="field__k">企业年金（单位）</span>
        <div class="quick">
          <div class="quick__item is-on">4%</div>
          <div class="quick__item">5%</div>
          <div class="quick__item">8%</div>
        </div>
        <span class="field__tip">单位缴费每年不超过工资总额的 8%，单位与个人合计不超过 12%</span>
      </div>
    </div>

    <div class="panel">
      <div class="result">
        <span class="result__label">个人每月扣除</span>
        <div class="result__value"><span class="readout">4,900.00</span><span class="unit">元</span></div>
      </div>

      <div class="specs">
        ${specRows([
          ['养老保险（8%）', '1,600.00 元'],
          ['医疗保险（2%）', '400.00 元'],
          ['失业保险（0.5%）', '100.00 元'],
          ['住房公积金（12%）', '2,400.00 元'],
          ['补充医疗保险（固定）', '0.00 元'],
          ['企业年金（2%）', '400.00 元'],
          ['个人合计', '4,900.00 元'],
          ['其中可税前扣除', '4,900.00 元'],
          ['单位 养老保险（16%）', '3,200.00 元'],
          ['单位 医疗（含生育）（9.5%）', '1,900.00 元'],
          ['单位 失业保险（0.5%）', '100.00 元'],
          ['单位 工伤保险（0.2%）', '40.00 元'],
          ['单位 住房公积金（12%）', '2,400.00 元'],
          ['单位 企业年金（4%）', '800.00 元'],
          ['单位合计', '8,440.00 元'],
          ['单位用人成本（基数 + 单位部分）', '28,440.00 元']
        ])}
      </div>

      <div class="tip-list tip-list--tight">
        <div class="tip-item">六险二金 = 五险一金 + 补充医疗保险 + 企业年金。</div>
        <div class="tip-item">企业年金个人缴费中，不超过本人缴费工资计税基数 4% 的部分可税前扣除；单位缴费计入个人账户时暂不缴个税，领取时再计。</div>
        <div class="tip-item">企业年金是强制储蓄：钱在你自己账户里，退休或符合条件离职时可领取。</div>
      </div>

      <div class="actions">
        <button class="btn-quiet flex-1">恢复默认</button>
        <button class="btn-primary flex-1">复制结果</button>
      </div>
    </div>

    <div class="panel panel--sub">
      <div class="tip-list">
        <div class="tip-item">个人缴纳比例：养老 8% + 医疗 2% + 失业 0.5% = 10.5%，公积金另算；工伤与生育个人不缴。</div>
        <div class="tip-item">六险二金多出两项：补充医疗保险（多数由单位全额缴）与企业年金（个人常见 1%~4%）。</div>
        <div class="tip-item">单位比例各地差异大（尤其工伤按行业浮动），「单位缴纳」仅供了解用人成本。</div>
        <div class="tip-item">纯本机计算，工资数据不上传。</div>
      </div>
    </div>
  </div>
</div>`

/* ---------------- 单位换算（演示 分类标签 + 原生选择器） ---------------- */
const CALC_UNIT_BODY = `
<div class="page-body">
  <div class="calc">
    <div class="calc__intro">长度、重量、面积、体积、数据存储、速度、温度，一次算清楚。</div>

    <div class="panel">
      <div class="field">
        <span class="field__k">换算类别</span>
        <div class="quick">
          ${['长度', '重量', '面积', '体积', '数据存储', '速度', '温度']
            .map((n, i) => `<div class="quick__item ${i === 0 ? 'is-on' : ''}">${n}</div>`)
            .join('')}
        </div>
      </div>

      <div class="field">
        <div class="field__row">
          <span class="field__k">数值</span>
          <div class="num-inline"><span class="num-input readout">1</span></div>
        </div>
      </div>

      <div class="field">
        <div class="field__row">
          <span class="field__k">从</span>
          <div class="date-pick"><span class="readout">厘米</span><span class="date-pick__chev">›</span></div>
        </div>
      </div>

      <div class="field">
        <div class="field__row">
          <span class="field__k">到</span>
          <div class="date-pick"><span class="readout">英寸</span><span class="date-pick__chev">›</span></div>
        </div>
      </div>
    </div>

    <div class="panel">
      <div class="result">
        <span class="result__label">1 厘米 等于</span>
        <div class="result__value"><span class="readout">0.3937</span><span class="unit">英寸</span></div>
      </div>

      <div class="specs">
        ${specRows([
          ['换算类别', '长度'],
          ['从', '厘米'],
          ['到', '英寸'],
          ['反向换算', '1 英寸 = 2.54 厘米']
        ])}
      </div>

      <div class="tip-list tip-list--tight">
        <div class="tip-item">基准单位：米，所有单位先折算到基准再换算。</div>
        <div class="tip-item">市制单位按现行标准换算：1 市斤 = 500 克，1 市尺 = 1/3 米。</div>
      </div>

      <div class="actions">
        <button class="btn-quiet flex-1">恢复默认</button>
        <button class="btn-primary flex-1">复制结果</button>
      </div>
    </div>

    <div class="panel panel--sub">
      <div class="tip-list">
        <div class="tip-item">数据存储按 1024 进制（1GB = 1024MB）；硬盘厂商多用 1000 进制，1TB 硬盘显示约 931GB 属正常。</div>
        <div class="tip-item">温度含偏移量，与长度重量那种「乘系数」的换算方式不同，已单独处理。</div>
        <div class="tip-item">纯本机计算，不联网。</div>
      </div>
    </div>
  </div>
</div>`

/* ---------------- 工资计算器（计算工具的代表页） ---------------- */
const CALC_SALARY_BODY = `
<div class="page-body">
  <view class="calc">
    <div class="calc__intro">算税前工资扣完五险一金和个税后，实际到手多少。个税按累计预扣预缴法计算。</div>

    <div class="panel">
      <div class="field">
        <div class="field__row">
          <span class="field__k">税前月薪</span>
          <div class="num-inline"><span class="num-input readout">20000</span><span class="unit">元</span></div>
        </div>
      </div>

      <div class="field">
        <div class="field__row">
          <span class="field__k">社保公积金基数</span>
          <div class="num-inline"><span class="num-input readout">20000</span><span class="unit">元</span></div>
        </div>
        <span class="field__tip">一般是税前工资；如果公司按最低基数缴，或当地有上下限，填实际基数</span>
      </div>

      <div class="field">
        <span class="field__k">公积金比例</span>
        <div class="fmts">
          ${[
            ['5%', false],
            ['7%', false],
            ['12%', true],
            ['不缴', false]
          ]
            .map(
              (m) => `<div class="fmt ${m[1] ? 'is-on' : ''}">
            <span class="fmt__label">${m[0]}</span>
            <span class="fmt__desc"></span>
            <div class="fmt__bar"></div>
          </div>`
            )
            .join('')}
        </div>
        <span class="field__tip">单位与个人各缴一份，这里填个人比例</span>
      </div>

      <div class="field">
        <div class="field__row">
          <span class="field__k">专项附加扣除</span>
          <div class="num-inline"><span class="num-input readout">0</span><span class="unit">元/月</span></div>
        </div>
        <span class="field__tip">子女教育、房贷利息、赡养老人等合计（每月可抵扣的金额）</span>
      </div>
    </div>

    <div class="panel">
      <div class="result">
        <span class="result__label">平均每月到手</span>
        <div class="result__value"><span class="readout">14,660.00</span><span class="unit">元</span></div>
      </div>

      <div class="specs">
        ${specRows([
          ['全年到手合计', '175,920.00 元'],
          ['首月到手', '15,185.00 元'],
          ['末月到手', '14,450.00 元'],
          ['每月五险一金', '4,500.00 元'],
          ['全年个税', '10,080.00 元'],
          ['全年五险一金', '54,000.00 元'],
          ['全年税前', '240,000.00 元'],
          ['税负率（个税 ÷ 税前）', '4.2 %']
        ])}
      </div>

      <div class="tip-list tip-list--tight">
        <div class="tip-item">个税按「累计预扣预缴」计算：前几个月税少、后几个月税多，所以每月到手不是固定值。</div>
        <div class="tip-item">五险个人比例按 养老 8% + 医疗 2% + 失业 0.5% = 10.5% 计算；工伤与生育保险个人不缴。</div>
        <div class="tip-item">未包含年终奖（单独计税规则不同）与各地社保基数差异。</div>
      </div>

      <div class="actions">
        <button class="btn-quiet flex-1">恢复默认</button>
        <button class="btn-primary flex-1">复制结果</button>
      </div>
    </div>

    <div class="panel panel--sub">
      <div class="tip-list">
        <div class="tip-item">个税用「累计预扣预缴法」：全年税额一样，但前几个月税少、后几个月税多。</div>
        <div class="tip-item">五险个人比例按 养老 8% + 医疗 2% + 失业 0.5% 计算，工伤与生育保险个人不缴纳。</div>
        <div class="tip-item">不含年终奖（单独计税）与各地社保基数差异，实际到手以工资条为准。</div>
        <div class="tip-item">计算在你手机上完成，工资数据不上传服务器。</div>
      </div>
    </div>
  </div>
</div>`

/* ---------------- 图片尺寸调整（一寸二寸证件照 / 头像 / 方图） ---------------- */
const RESIZE_BODY = `
<div class="page-body">
  ${quotaBar(null)}

  <div class="panel">
    <div class="panel-head">
      <span class="panel-head__idx readout">1</span>
      <span class="panel-head__title">选择图片</span>
      <span class="panel-head__meta readout">已选择</span>
    </div>
    <div class="frame frame--image">
      ${CORNERS}
      <div class="frame__media media--fit" style="background:#cfd6e2;display:flex;align-items:center;justify-content:center;color:#5b6472;font-size:12px">IMG_2043.JPG</div>
    </div>
    <div class="specs">
      ${specRows([['原始尺寸', '1920 × 1440'], ['体积', '3.20 MB']])}
    </div>
    <div class="text-action">重新选择</div>
  </div>

  <div class="panel">
    <div class="panel-head">
      <span class="panel-head__idx readout">2</span>
      <span class="panel-head__title">目标尺寸</span>
      <span class="panel-head__meta">一寸照</span>
    </div>

    <div class="presets">
      ${[
        ['一寸照', '25×35mm', '295×413', true],
        ['二寸照', '35×49mm', '413×579', false],
        ['小二寸', '35×45mm', '413×531', false],
        ['大一寸', '33×48mm', '390×567', false],
        ['头像', '社交头像', '640×640', false],
        ['方图', '发朋友圈', '1080×1080', false],
        ['自定义', '自己填尺寸', '1080×1080', false]
      ]
        .map(
          (p) => `<div class="preset ${p[3] ? 'is-on' : ''}">
        <span class="preset__label">${p[0]}</span>
        <span class="preset__mm readout">${p[1]}</span>
        <span class="preset__px readout">${p[2]}</span>
      </div>`
        )
        .join('')}
    </div>

    <div class="readout-strip">
      <div class="readout-strip__item">
        <span class="readout-strip__k">输出像素</span>
        <span class="readout-strip__v readout">295 × 413 px</span>
      </div>
      <div class="readout-strip__item">
        <span class="readout-strip__k">印刷尺寸</span>
        <span class="readout-strip__v readout">25 × 35 mm</span>
      </div>
    </div>

    <div class="field">
      <span class="field__k">缩放方式</span>
      <div class="fmts">
        ${[
          ['裁剪铺满', '不留白边', true],
          ['完整留白', '不变形', false],
          ['拉伸变形', '铺满但会变形', false]
        ]
          .map(
            (m) => `<div class="fmt ${m[2] ? 'is-on' : ''}">
          <span class="fmt__label">${m[0]}</span>
          <span class="fmt__desc">${m[1]}</span>
          <div class="fmt__bar"></div>
        </div>`
          )
          .join('')}
      </div>
      <span class="field__tip">证件照、头像、方图建议用「裁剪铺满」：不留白边也不会变形</span>
    </div>

    <div class="field">
      <span class="field__k">输出格式</span>
      <div class="fmts">
        ${[
          ['JPG', '体积小', true],
          ['PNG', '无损清晰', false]
        ]
          .map(
            (m) => `<div class="fmt ${m[2] ? 'is-on' : ''}">
          <span class="fmt__label readout">${m[0]}</span>
          <span class="fmt__desc">${m[1]}</span>
          <div class="fmt__bar"></div>
        </div>`
          )
          .join('')}
      </div>
    </div>

    <div class="field">
      <div class="field__row"><span class="field__k">画质</span><span class="field__v readout">92%</span></div>
      <div class="mock-slider"><div class="mock-slider__fill" style="width:92%"></div><div class="mock-slider__knob" style="left:92%"></div></div>
    </div>
  </div>

  <div class="panel">
    <div class="panel-head">
      <span class="panel-head__idx readout">3</span>
      <span class="panel-head__title">生成</span>
      <span class="panel-head__meta">就绪</span>
    </div>
    <button class="btn-primary btn-block">调整尺寸</button>
  </div>

  <div class="panel">
    <div class="panel-head">
      <div class="icon icon-check icon--sm icon--image panel-head__icon"></div>
      <span class="panel-head__title">调整完成</span>
      <span class="panel-head__meta readout">JPG / 295 × 413</span>
    </div>
    <div class="frame frame--image">
      ${CORNERS}
      <div class="frame__media media--fit" style="background:#e6e9ef;display:flex;align-items:center;justify-content:center;color:#5b6472;font-size:12px">295 × 413</div>
    </div>
    <div class="specs">
      ${specRows([
        ['输出尺寸', '295 × 413'],
        ['印刷尺寸', '25 × 35 mm'],
        ['原图尺寸', '1920 × 1440'],
        ['缩放方式', '裁剪铺满'],
        ['输出体积', '38.6 KB']
      ])}
    </div>
    <div class="note">已按目标比例居中裁剪掉一部分画面</div>
    <div class="actions">
      <button class="btn-quiet flex-1">预览</button>
      <button class="btn-primary flex-1">保存到相册</button>
    </div>
  </div>

  <div class="panel panel--sub">
    <div class="tip-list">
      <div class="tip-item">处理在你手机本地完成，图片不会上传服务器。</div>
      <div class="tip-item">证件照按 300dpi 换算：一寸 25×35mm = 295×413 像素，二寸 35×49mm = 413×579 像素。</div>
      <div class="tip-item">冲印前建议先确认对方要求的「毫米尺寸」与「文件大小上限」。</div>
    </div>
  </div>
</div>`

/* ---------------- 加水印（Tab 2，同时也是工具页） ---------------- */
const MARK_BODY = `
<div class="page-body">
  ${quotaBar(null)}

  <div class="panel">
    <div class="panel-head">
      <span class="panel-head__idx readout">1</span>
      <span class="panel-head__title">选择图片</span>
      <span class="panel-head__meta readout">已选择</span>
    </div>
    <div class="frame frame--image">
      ${CORNERS}
      <div class="frame__media media--flow mock-photo">IMG_2043.JPG</div>
    </div>
    <div class="specs">
      <div class="spec"><span class="spec__k">尺寸</span><span class="spec__v readout">1920 × 1440</span></div>
      <div class="spec"><span class="spec__k">体积</span><span class="spec__v readout">3.20 MB</span></div>
    </div>
    <div class="text-action">重新选择</div>
  </div>

  <div class="panel">
    <div class="panel-head">
      <span class="panel-head__idx readout">2</span>
      <span class="panel-head__title">水印设置</span>
      <span class="panel-head__meta readout">右下角</span>
    </div>

    <div class="field">
      <span class="field__k">水印文字</span>
      <div class="field__input">仅供办理业务使用</div>
    </div>

    <div class="field">
      <div class="field__row"><span class="field__k">字号</span><span class="field__v readout">4.5%</span></div>
      <div class="mock-slider"><div class="mock-slider__track"><div class="mock-slider__fill" style="width:25%"></div></div><div class="mock-slider__knob" style="left:25%"></div></div>
      <span class="field__tip">相对图片短边的比例，大小图观感一致</span>
    </div>

    <div class="field">
      <div class="field__row"><span class="field__k">透明度</span><span class="field__v readout">55%</span></div>
      <div class="mock-slider"><div class="mock-slider__track"><div class="mock-slider__fill" style="width:50%"></div></div><div class="mock-slider__knob" style="left:50%"></div></div>
    </div>

    <div class="field">
      <span class="field__k">颜色</span>
      <div class="swatches">
        <div class="swatch"><div class="swatch__dot" style="background:#FFFFFF"></div><span class="swatch__label">白</span></div>
        <div class="swatch"><div class="swatch__dot" style="background:#14171C"></div><span class="swatch__label">黑</span></div>
        <div class="swatch is-on"><div class="swatch__dot" style="background:#D0341C"></div><span class="swatch__label">红</span></div>
        <div class="swatch"><div class="swatch__dot" style="background:#1F5FBF"></div><span class="swatch__label">蓝</span></div>
        <div class="swatch"><div class="swatch__dot" style="background:#F2C11E"></div><span class="swatch__label">黄</span></div>
      </div>
    </div>

    <div class="field">
      <div class="field__row"><span class="field__k">平铺整张图</span><span class="mock-switch"></span></div>
      <span class="field__tip">开启后水印倾斜重复铺满，适合防盗图；关闭则只放一个</span>
    </div>

    <div class="field">
      <span class="field__k">位置</span>
      <div class="gridpick">
        <div class="gridpick__cell"></div><div class="gridpick__cell"></div><div class="gridpick__cell"></div>
        <div class="gridpick__cell"></div><div class="gridpick__cell"></div><div class="gridpick__cell"></div>
        <div class="gridpick__cell"></div><div class="gridpick__cell"></div><div class="gridpick__cell is-on"></div>
      </div>
    </div>

    <div class="field">
      <span class="field__k">输出格式</span>
      <div class="fmts">
        <div class="fmt is-on"><span class="fmt__label readout">JPG</span><span class="fmt__desc">体积小</span><div class="fmt__bar"></div></div>
        <div class="fmt"><span class="fmt__label readout">PNG</span><span class="fmt__desc">无损清晰</span><div class="fmt__bar"></div></div>
      </div>
    </div>

    <div class="field">
      <div class="field__row"><span class="field__k">画质</span><span class="field__v readout">92%</span></div>
      <div class="mock-slider"><div class="mock-slider__track"><div class="mock-slider__fill" style="width:88%"></div></div><div class="mock-slider__knob" style="left:88%"></div></div>
    </div>
  </div>

  <div class="panel">
    <div class="panel-head">
      <span class="panel-head__idx readout">3</span>
      <span class="panel-head__title">生成</span>
      <span class="panel-head__meta">就绪</span>
    </div>
    <button class="btn-primary btn-block">加水印</button>
  </div>

  <div class="panel">
    <div class="panel-head">
      <div class="icon icon-check icon--sm icon--image panel-head__icon"></div>
      <span class="panel-head__title">水印结果</span>
      <span class="panel-head__meta readout">JPG / 1920 × 1440</span>
    </div>
    <div class="frame frame--image">
      ${CORNERS}
      <div class="frame__media media--flow mock-photo">带水印的图片</div>
    </div>
    <div class="specs">
      <div class="spec"><span class="spec__k">水印文字</span><span class="spec__v">仅供办理业务使用</span></div>
      <div class="spec"><span class="spec__k">排布</span><span class="spec__v">右下角</span></div>
      <div class="spec"><span class="spec__k">输出体积</span><span class="spec__v readout">1.90 MB</span></div>
    </div>
    <div class="actions">
      <button class="btn-quiet flex-1">预览</button>
      <button class="btn-primary flex-1">保存到相册</button>
    </div>
  </div>

  <div class="panel panel--sub">
    <div class="tip-list">
      <div class="tip-item">水印在你手机本地合成，图片不会上传服务器。</div>
      <div class="tip-item">证件照、合同这类用途，建议用「红色 + 平铺」防止被二次复用。</div>
    </div>
  </div>
</div>`

/* ---------------- 九宫格切图 ---------------- */
const CUT_BODY = `
<div class="page-body">
  ${quotaBar(null)}

  <div class="panel">
    <div class="panel-head">
      <span class="panel-head__idx readout">1</span>
      <span class="panel-head__title">选择图片</span>
      <span class="panel-head__meta readout">已选择</span>
    </div>
    <div class="frame frame--image">
      ${CORNERS}
      <div class="frame__media media--flow mock-photo">IMG_2043.JPG</div>
    </div>
    <div class="specs">
      <div class="spec"><span class="spec__k">尺寸</span><span class="spec__v readout">1920 × 1440</span></div>
      <div class="spec"><span class="spec__k">体积</span><span class="spec__v readout">3.20 MB</span></div>
    </div>
    <div class="text-action">重新选择</div>
  </div>

  <div class="panel">
    <div class="panel-head">
      <span class="panel-head__idx readout">2</span>
      <span class="panel-head__title">切图设置</span>
      <span class="panel-head__meta readout">3 × 3</span>
    </div>

    <div class="field">
      <span class="field__k">切成几块</span>
      <div class="grids">
        <div class="grids__item is-on">
          <div class="minigrid minigrid--3x3">${'<div class="minigrid__cell"></div>'.repeat(9)}</div>
          <span class="grids__label">九宫格</span><span class="grids__desc readout">3 × 3</span>
        </div>
        <div class="grids__item">
          <div class="minigrid minigrid--2x2">${'<div class="minigrid__cell"></div>'.repeat(4)}</div>
          <span class="grids__label">四宫格</span><span class="grids__desc readout">2 × 2</span>
        </div>
        <div class="grids__item">
          <div class="minigrid minigrid--3x2">${'<div class="minigrid__cell"></div>'.repeat(6)}</div>
          <span class="grids__label">六宫格</span><span class="grids__desc readout">3 × 2</span>
        </div>
      </div>
    </div>

    <div class="field">
      <div class="field__row"><span class="field__k">先裁成正方形</span><span class="mock-switch mock-switch--on"></span></div>
      <span class="field__tip">朋友圈九宫格每格都是正方形，长方形照片建议开启，否则发出去会被二次裁切</span>
    </div>

    <div class="field">
      <span class="field__k">输出格式</span>
      <div class="fmts">
        <div class="fmt is-on"><span class="fmt__label readout">JPG</span><span class="fmt__desc">体积小</span><div class="fmt__bar"></div></div>
        <div class="fmt"><span class="fmt__label readout">PNG</span><span class="fmt__desc">无损清晰</span><div class="fmt__bar"></div></div>
      </div>
    </div>

    <div class="field">
      <div class="field__row"><span class="field__k">画质</span><span class="field__v readout">92%</span></div>
      <div class="mock-slider"><div class="mock-slider__track"><div class="mock-slider__fill" style="width:88%"></div></div><div class="mock-slider__knob" style="left:88%"></div></div>
    </div>
  </div>

  <div class="panel">
    <div class="panel-head">
      <span class="panel-head__idx readout">3</span>
      <span class="panel-head__title">切图</span>
      <span class="panel-head__meta">就绪</span>
    </div>
    <button class="btn-primary btn-block">切成 9 块</button>
  </div>

  <div class="panel">
    <div class="panel-head">
      <div class="icon icon-check icon--sm icon--image panel-head__icon"></div>
      <span class="panel-head__title">九宫格已切好</span>
      <span class="panel-head__meta readout">9 块 / 480 × 480</span>
    </div>
    <div class="tiles tiles--3">
      ${[1, 2, 3, 4, 5, 6, 7, 8, 9]
        .map(
          (n) =>
            `<div class="tiles__cell"><div class="tiles__img mock-photo mock-photo--tile"></div><span class="tiles__no readout">${n}</span></div>`
        )
        .join('')}
    </div>
    <div class="note note--center">按编号顺序发出去就是一张完整的大图</div>
    <div class="specs">
      <div class="spec"><span class="spec__k">每块尺寸</span><span class="spec__v readout">480 × 480</span></div>
      <div class="spec"><span class="spec__k">合计体积</span><span class="spec__v readout">1.62 MB</span></div>
      <div class="spec"><span class="spec__k">正方形裁切</span><span class="spec__v">已开启</span></div>
    </div>
    <button class="btn-primary btn-block">全部保存到相册</button>
    <div class="note note--center">长按任意一块可单独保存</div>
  </div>

  <div class="panel panel--sub">
    <div class="tip-list">
      <div class="tip-item">切图在你手机本地完成，图片不会上传服务器。</div>
      <div class="tip-item">发朋友圈九宫格：开启「先裁成正方形」，按 1~9 顺序选中即可。</div>
    </div>
  </div>
</div>`

/* ---------------- 长图拼接 ---------------- */
function stitchThumb (no, size) {
  return `<div class="thumb">
    <span class="thumb__no readout">${no}</span>
    <div class="thumb__img mock-photo mock-photo--thumb"></div>
    <div class="thumb__meta"><span class="thumb__size readout">${size}</span></div>
    <div class="thumb__ops">
      <span class="icon icon-up icon--sm icon--etch"></span>
      <span class="icon icon-down icon--sm icon--etch"></span>
      <span class="icon icon-close icon--sm icon--warn"></span>
    </div>
  </div>`
}

const STITCH_BODY = `
<div class="page-body">
  ${quotaBar(null)}

  <div class="panel">
    <div class="panel-head">
      <span class="panel-head__idx readout">1</span>
      <span class="panel-head__title">选择图片</span>
      <span class="panel-head__meta readout">3 / 9</span>
    </div>
    <div class="thumbs">
      ${stitchThumb(1, '1170 × 2532')}
      ${stitchThumb(2, '1170 × 2532')}
      ${stitchThumb(3, '1170 × 2532')}
    </div>
    <div class="rowops"><span class="text-action">再添加</span><span class="text-action">清空</span></div>
    <div class="note">用 ↑ ↓ 调整上下顺序，顺序就是拼出来的顺序</div>
  </div>

  <div class="panel">
    <div class="panel-head">
      <span class="panel-head__idx readout">2</span>
      <span class="panel-head__title">拼接设置</span>
      <span class="panel-head__meta readout">可拼接</span>
    </div>

    <div class="field">
      <span class="field__k">拼接方向</span>
      <div class="fmts">
        <div class="fmt is-on"><span class="fmt__label">纵向拼接</span><span class="fmt__desc">上下相接</span><div class="fmt__bar"></div></div>
        <div class="fmt"><span class="fmt__label">横向拼接</span><span class="fmt__desc">左右相接</span><div class="fmt__bar"></div></div>
      </div>
    </div>

    <div class="field">
      <span class="field__k">对齐方式</span>
      <div class="fmts">
        <div class="fmt is-on"><span class="fmt__label">统一宽度</span><span class="fmt__desc">等比对齐</span><div class="fmt__bar"></div></div>
        <div class="fmt"><span class="fmt__label">原始尺寸</span><span class="fmt__desc">不缩放</span><div class="fmt__bar"></div></div>
      </div>
      <span class="field__tip">统一宽度会把所有图等比缩放到同一宽度（取最小宽度，不会放大变糊）</span>
    </div>

    <div class="field">
      <span class="field__k">图片间距</span>
      <div class="fmts fmts--three">
        <div class="fmt is-on"><span class="fmt__label">无缝</span><div class="fmt__bar"></div></div>
        <div class="fmt"><span class="fmt__label">小间距</span><div class="fmt__bar"></div></div>
        <div class="fmt"><span class="fmt__label">大间距</span><div class="fmt__bar"></div></div>
      </div>
    </div>

    <div class="field">
      <span class="field__k">输出格式</span>
      <div class="fmts">
        <div class="fmt is-on"><span class="fmt__label readout">JPG</span><span class="fmt__desc">体积小</span><div class="fmt__bar"></div></div>
        <div class="fmt"><span class="fmt__label readout">PNG</span><span class="fmt__desc">无损清晰</span><div class="fmt__bar"></div></div>
      </div>
    </div>

    <div class="field">
      <div class="field__row"><span class="field__k">画质</span><span class="field__v readout">92%</span></div>
      <div class="mock-slider"><div class="mock-slider__track"><div class="mock-slider__fill" style="width:88%"></div></div><div class="mock-slider__knob" style="left:88%"></div></div>
    </div>
  </div>

  <div class="panel">
    <div class="panel-head">
      <span class="panel-head__idx readout">3</span>
      <span class="panel-head__title">拼接</span>
      <span class="panel-head__meta">就绪</span>
    </div>
    <button class="btn-primary btn-block">拼接 3 张成长图</button>
  </div>

  <div class="panel">
    <div class="panel-head">
      <div class="icon icon-check icon--sm icon--image panel-head__icon"></div>
      <span class="panel-head__title">长图已生成</span>
      <span class="panel-head__meta readout">JPG / 1170 × 4096</span>
    </div>
    <div class="frame frame--image">
      ${CORNERS}
      <div class="frame__media media--flow mock-photo mock-photo--long">拼好的长图</div>
    </div>
    <div class="specs">
      <div class="spec"><span class="spec__k">拼接张数</span><span class="spec__v readout">3 张</span></div>
      <div class="spec"><span class="spec__k">拼接方式</span><span class="spec__v">纵向拼接 · 统一宽度 · 无缝</span></div>
      <div class="spec"><span class="spec__k">输出体积</span><span class="spec__v readout">1.34 MB</span></div>
    </div>
    <div class="note">长图超过平台上限（1170 × 7596），已整体缩小到 53% 输出</div>
    <div class="actions">
      <button class="btn-quiet flex-1">预览原图</button>
      <button class="btn-primary flex-1">保存到相册</button>
    </div>
  </div>

  <div class="panel panel--sub">
    <div class="tip-list">
      <div class="tip-item">拼接在你手机本地完成，图片不会上传服务器。</div>
      <div class="tip-item">聊天记录拼接：建议「纵向 + 无缝 + 统一宽度」，接出来最自然。</div>
      <div class="tip-item">长图有单边 4096px 的平台上限，超过会整体缩小（结果里会写明）。</div>
    </div>
  </div>
</div>`

/* ============================ 输出 ============================ */
function build () {
  if (!fs.existsSync(OUT)) fs.mkdirSync(OUT, { recursive: true })
  const jobs = [
    { name: 'p1-index', title: '工具百宝囊', body: INDEX_BODY, css: readCss(['pages/index/index.wxss']), navRight: '清单' },
    { name: 'p2-convert', title: '图片格式转换', body: CONVERT_BODY, css: readCss(['pages/tools/image-convert/image-convert.wxss']) },
    { name: 'p3-empty', title: '图片压缩', body: EMPTY_BODY, css: readCss(['pages/tools/image-compress/image-compress.wxss']) },
    { name: 'p5-modal', title: '图片格式转换', body: CONVERT_BODY + MODAL_OVERLAY, css: readCss(['pages/tools/image-convert/image-convert.wxss']) },
    { name: 'p4-more', title: '我的', body: MORE_BODY, css: readCss(['pages/more/more.wxss']) },
    { name: 'p8-mark', title: '图片加水印', body: MARK_BODY, css: readCss(['pages/tools/watermark/watermark.wxss']) },
    { name: 'p9-cut', title: '九宫格切图', body: CUT_BODY, css: readCss(['pages/tools/grid-cut/grid-cut.wxss']) },
    { name: 'p10-stitch', title: '长图拼接', body: STITCH_BODY, css: readCss(['pages/tools/image-stitch/image-stitch.wxss']) },
    { name: 'p6-discover', title: '清单', body: DISCOVER_BODY, css: readCss(['pages/discover/discover.wxss']) },
    { name: 'p11-resize', title: '图片尺寸调整', body: RESIZE_BODY, css: readCss(['pages/tools/image-resize/image-resize.wxss']) },
    { name: 'p12-calc', title: '工资计算器', body: CALC_SALARY_BODY, css: readCss(['components/calc-form/calc-form.wxss', 'pages/tools/calc-salary/calc-salary.wxss']) },
    { name: 'p13-unit', title: '单位换算', body: CALC_UNIT_BODY, css: readCss(['components/calc-form/calc-form.wxss', 'pages/tools/calc-unit/calc-unit.wxss']) },
    { name: 'p14-plan', title: '社保公积金明细', body: CALC_INSURANCE_BODY, css: readCss(['components/calc-form/calc-form.wxss', 'pages/tools/calc-insurance/calc-insurance.wxss']) },
  ]
  jobs.forEach(function (j) {
    fs.writeFileSync(path.join(OUT, j.name + '.html'), wrap(j.title, j.body, j.css, { tab: j.tab, navRight: j.navRight }), 'utf8')
    console.log('built ' + j.name + '.html')
  })
}

build()

---
name: 毛线品牌
description: 从已复核的毛线主线首页、目录、商品与内容页提取的暖白手作界面系统；保留受保护内部原型边界
colors:
  home-action: "#a6472e"
  home-thread: "#8c8880"
  home-rope: "#b8b1a4"
  home-logo: "#ab5631"
  bg-page: "#fffdfa"
  bg-surface: "#ffffff"
  bg-sunken: "#f2e5db"
  scheme-bg-page: "#f8f7f4"
  scheme-bg-sunken: "#efeeea"
  bg-warm: "#fffdfa"
  bg-wash-sage: "#ecf0e4"
  dot-sage: "#a9b897"
  bg-footer: "#f2e5db"
  bg-band: "#f8eee7"
  bg-inverse: "#8f3c26"
  text-primary: "#4a3426"
  text-heading: "#573d2c"
  text-warm: "#3d3931"
  text-secondary: "#4a4b48"
  text-muted: "#686762"
  text-disabled: "#8c8880"
  text-inverse: "#ffffff"
  text-on-action: "#ffffff"
  text-on-cta: "#292a28"
  action: "#a6472e"
  accent: "#ab5631"
  action-strong: "#8f3c26"
  action-subtle-bg: "#fff9e9"
  action-subtle-hover: "#fff3de"
  cta-bg: "#f8e5a9"
  cta-hover: "#f6dfa0"
  cta-border: "#efd68d"
  border-subtle: "#e6e4df"
  border-card: "#d6d2ca"
  border-control: "#686762"
  border-disabled: "#d3cfc7"
  tint-butter: "#f8e5a9"
  tint-blush: "#f4dfdc"
  tint-sage: "#eceadb"
  selected-text: "#9e5554"
  focus: "#426f82"
  decor-thread: "#bf5a38"
  decor-art-line: "#e9bd51"
  decor-yarn-mist: "#8fb2c4"
  decor-yarn-blush: "#e8b9b0"
  decor-halo: "rgba(248, 229, 169, 0.45)"
  overlay: "rgba(47, 48, 47, 0.32)"
  shadow-soft: "rgba(103, 81, 68, 0.14)"
  scrollbar-thumb: "#b8b1a4"
  scrollbar-track: "#f5f1e8"
  shadow-page: "#d8d4cc"
  shadow-sunken: "#d9d1c4"
  shadow-inverse: "#6d2c1b"
  shadow-cream: "#eadfc4"
  shadow-warm: "#d8d1bd"
typography:
  display:
    fontFamily: "var(--yarn-display)"
    fontSize: "clamp(32px, 4vw, 52px)"
    fontWeight: 500
    lineHeight: 1.35
  section:
    fontFamily: "var(--yarn-display)"
    fontSize: "clamp(24px, 2.5vw, 32px)"
    fontWeight: 500
    lineHeight: 1.35
  fs-40:
    fontSize: "40px"
  fs-32:
    fontSize: "32px"
  fs-24:
    fontSize: "24px"
  fs-20:
    fontSize: "20px"
  fs-18:
    fontSize: "18px"
  fs-16:
    fontSize: "16px"
  fs-15:
    fontFamily: "var(--yarn-body)"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.8
  fs-14:
    fontSize: "14px"
  fs-13:
    fontSize: "13px"
  fs-12:
    fontSize: "12px"
rounded:
  control: "3px"
  kit-label: "5px"
  filter: "11px"
  field: "12px"
  shared-field: "24px"
  work-media: "14px"
  project-yarn-image: "10px"
  project-supporting-image: "8px"
  action-wide: "15px"
  compact-paper: "16px"
  flow-paper: "18px"
  content-mobile: "20px"
  atlas: "24px"
  content: "28px"
  circle: "50%"
  pill: "999px"
spacing:
  fine: "4px"
  small: "8px"
  compact: "12px"
  control: "16px"
  content: "24px"
  section: "32px"
  wide: "48px"
components:
  button-hero:
    backgroundColor: "{colors.cta-bg}"
    textColor: "{colors.text-on-cta}"
    rounded: "{rounded.pill}"
    padding: "12px 28px"
  button-hero-hover:
    backgroundColor: "{colors.cta-hover}"
  nav-selected:
    backgroundColor: "{colors.action-subtle-bg}"
    textColor: "{colors.action}"
    rounded: "{rounded.pill}"
    padding: "10px 11px"
  field-shell:
    backgroundColor: "{colors.bg-surface}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.shared-field}"
    typography: "{typography.fs-16}"
    height: "56px"
  footer-paper:
    backgroundColor: "{colors.action-subtle-bg}"
    textColor: "{colors.text-primary}"
  button-primary:
    backgroundColor: "{colors.cta-bg}"
    textColor: "{colors.text-heading}"
    rounded: "{rounded.pill}"
    padding: "16px clamp(24px, 3.5vw, 52px)"
  button-primary-hover:
    backgroundColor: "{colors.cta-hover}"
  button-commerce:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.text-on-action}"
    rounded: "{rounded.pill}"
    padding: "12px 24px"
  button-commerce-hover:
    backgroundColor: "{colors.action-strong}"
  button-secondary:
    backgroundColor: "{colors.bg-surface}"
    textColor: "{colors.text-heading}"
    rounded: "{rounded.pill}"
    border: "1px solid {colors.border-card}"
  field-search:
    backgroundColor: "{colors.bg-surface}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.pill}"
    padding: "16px 16px 16px 54px"
    height: "56px"
  button-favorite:
    backgroundColor: "{colors.bg-surface}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.pill}"
    padding: "12px"
    width: "44px"
    height: "44px"
  button-favorite-selected:
    backgroundColor: "{colors.action-subtle-bg}"
    textColor: "{colors.action}"
  field-filter:
    backgroundColor: "{colors.bg-surface}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.filter}"
    padding: "10px 13px"
  field-filter-active:
    backgroundColor: "{colors.tint-blush}"
  kit-label:
    backgroundColor: "{colors.tint-blush}"
    textColor: "{colors.selected-text}"
    rounded: "{rounded.kit-label}"
    padding: "3px 6px"
  card-work-media:
    backgroundColor: "{colors.bg-page}"
    rounded: "{rounded.work-media}"
  card-help:
    backgroundColor: "{colors.action-subtle-bg}"
    rounded: "{rounded.compact-paper}"
    padding: "24px 30px"
  card-content:
    backgroundColor: "{colors.bg-surface}"
    rounded: "{rounded.content}"
  card-content-mobile:
    rounded: "{rounded.content-mobile}"
---
# Design System: 毛线品牌

## 手机重设计 A1 配色（#177，2026-10-17）

用户确认 [A1 手机稿](docs/design/approved/177-mobile-a1.source.md)：主按钮、链接与卡片/详情价格统一采用陶土色（`home-action` = `action` = clay-600，确保在暖白 `bg-page` 与交替色带 `bg-band` 上均满足 WCAG AA ≥ 4.5:1），Logo 品牌色与辅助实心强调面保持 `accent`（clay-580），奶油黄继续用于加购圆钮、提示面与材料包标签；全站按钮因此统一为陶土系，不再有灰棕按钮。手机版商品详情、材料包详情、购物车与共享卡片状态按该稿实现。桌面按 [桌面稿 v1](docs/design/approved/183-desktop-a1.source.md)（#183）只保留购物车页两栏（商品介绍折叠、规格与用量并排、材料包教程三格由 [#182 桌面 v2](docs/design/approved/182-mobile-v2.source.md) 取代，见下文「毛线详情 · 桌面 v2」「材料包详情 · 桌面 v2」）：购物车页两栏，左侧商品表与材料包教程提醒，右侧 400px 吸顶结算卡（免运费进度、合计、结账）与两行保障，抽屉不变。

## 当前首页手机接入（#131，2026-10-15）

手机版首屏按用户同日最新要求保留线上手作小屋 Hero：整幅场景、文案叠图、透明页头、波浪底边与三张手动轮播；本 Issue 不显示首屏购买按钮。首屏以下采用 [手机构图](docs/design/approved/131-mobile.source.md)：正文段左右留白 24px。圆形分类上方的小猫已删除（#151，用户 2026-10-17 决定）。共享颜色与字体继续消费既有 tokens。

`yarn-home-mobile.css` 将这组构图限制在启用 `catalog_layout` 的首页手机端；卡片取 Shopify Product。商品数据未接入时显示整理提示，不能把空态验收当作目录已经迁移。按用户随后标注的桌面差距，分类采用五个圆图并移除多余装饰线；商品区对齐 1200px 内容轴，新手指引三列卡片，FAQ 双列。品牌图和本季封面接入后仍须完成商品资料，整页人工验收尚未通过。

## 当前首页桌面（#140，2026-10-16）

桌面（≥750px 的字号与配色、≥990px 的分栏）按 [首页 v2 来源](docs/design/approved/140-home-v2.source.md)；手机保持上节 #131 构图。区块顺序不变：首屏 → 品牌 → 分类 → 毛线商品 → 本季入口 → 新手指引 → 合格材料包 → FAQ → 页脚。

- 首屏到分类连成一条 `bg-band` 色带：品牌与分类上下 56px，分类顶部不再留白；其余区块在 `bg-page` 上，每块上下 72px。区块标题 32px / 500 `text-heading`，不加小标题（#311 / #317），区块说明 15px `text-muted`，「查看全部 →」15px / 700 `action`。
- 首屏切换：不放控件，每 6 秒自动轮播（2026-11-14 去掉 #274 的名字胶囊，见下文「hitoami 首屏」）。
- 品牌：图 460×300 比例、16px 圆角，与文字间距 56px；标题 32px / 1.5，正文 15px / 1.9；LINE 入口见下文「品牌区 LINE 入口」，与手机同一行。
- 分类：标题 32px / 500，标题行不放小猫（#151 删除）；五个圆图最大 200px、间距 24px，名称 15px / 500 正文字体，款数 12px `text-muted`；桌面不显示「查看全部毛线」。
- 毛线商品：4 列 24px；卡片 `bg-sunken` 底、照片铺满，标题 / 规格 / 价格 16 / 14 / 20px 间距 8px，不显示品类行。
- 本季入口：左文右图，图 624:334、16px 圆角；标题与其他区块同为 32px / 500（#311）；按钮为 `action` 实心胶囊（悬停 `action-strong`）。
- 新手指引：三列卡 `bg-band` 底、`border-card` 线、16px 圆角、24px 内距；编号为 40px `tint-butter` 圆，步骤标题 17px / 700，说明 14px / 24px。
- 材料包卡：比例 282:352、14px 圆角，标题 16px / 500，参考价行 13px / 700 `action`。
- 成品区：真实成品上架前显示 5 张占位卡（手机 2 张）：`bg-sunken` 方块内写「成品照片」，下方两条 `border-subtle` 灰条；标题右侧为 13px `text-muted`「准备中」。占位不含商品名、价格或库存。
- FAQ：左栏 340px（标题、说明、LINE 求助卡），右栏问答；问题前为 28px `action` 圆形「Q」，右侧折角箭头展开时翻转，首条默认展开；末行「查看全部问题 →」。未配置 LINE 链接时求助按钮链到联系页并改用备用文字。

## 这份文档是什么

这里只记录**当前生效的设计规范**和**我们怎么做设计**。逐个 Issue 的实现过程、评审截图和当轮边界声明不再写进本文——需要考古时查 git 历史;界面以线上实现为准。颜色的唯一来源是 `design/tokens/colors.json`：`npm run tokens` 生成 `yarn-design-tokens.css` 颜色段、Shopify 配色方案和本文前言的 `colors`，请勿手改这三处。其余前言 token 仍在本文维护，代码通过 `yarn-design-tokens.css` 消费。

**边界(一次性声明,适用于全文)**:本店仍是受密码保护的内部原型。本文描述的是已实现并复核过的界面事实,不认证生产发布、真实供货、支付配置或素材公开授权;demo 素材(含来源站水印的参考图片)仅限内部预览,发布前必须替换或取得授权。

## 我们怎么做设计

页面设计流程（手机稿 → 手机实现 → 用户确认 → 桌面稿 → 桌面实现）见 `docs/agents/visual-review.md`；本文只记录确认并实现后的规范。

## Creative North Star:编织图解图谱

奶白纸面承接真实织物照片（#336 暖 1，2026-11-07 用户在整页对照图选定，取代 #326 的近中性浅灰与「抹茶晨雾」：原底色偏灰、不够白，加冷色色带后整体发冷、不温暖。暖意不靠黄，取 Logo 陶土色系：页面底 `bg-page` 为带一丝暖意的奶白，浅色面板与色带 `bg-band` 为淡陶土，次级面、图片占位与页脚 `bg-sunken` / `bg-footer` 为淡陶土深一档；页脚为纯色，不渐变；抹茶与雾蓝只留在导航下拉小猫格、通知条小圆点等插画点缀，不再大面积铺底。首页相邻区块必须靠底色分开：按区块在首页的顺序交替（不计首屏大图和滚动小猫），第 1、3、5… 个为页面底，第 2、4… 个为整宽 `bg-band` 色带，不做内缩圆角块；色带里的浅色面板自动改用白面；运营调整区块顺序后仍然交替。卡片边线 `border-card` 加深一档，商品图与首页大图加一圈细边和极淡投影；陶土按钮与价格只放在白、奶白或淡陶土面上）,浅面区分内容角色,深褐文字给出阅读重心（#326：正文深褐 `text-primary`、标题栗褐 `text-heading`，比正文浅一级）;手作插画、细线图标与线团花枝保留温度,文字与操作保持克制。深度靠浅面差和细线,图片只用极淡投影浮起,不靠重阴影。

## Colors

三层结构，颜色值只在 `design/tokens/colors.json` 出现（Issue #65）：

1. **基础色板 `palette`**：按色系 + 明度编号（`cream-*`、`sand-*`、`charcoal-*`、`clay-*`、`butter-*` 等），只被本文件的角色引用，不输出为 CSS 变量。
2. **语义角色 `roles`**：输出为 `--yarn-<角色>`，页面与组件只能引用这一层。
3. **使用方**：`yarn-*.css` 与 Liquid 样式块、Shopify 配色方案（`schemes` 生成 `settings_data.json`）、本文 components。

| 分组 | 角色 | 用途 |
|---|---|---|
| 背景 | `bg-page` / `bg-surface` / `bg-sunken` / `bg-inverse` / `bg-band` | 奶白页面底 / 卡片与导航面 / 淡陶土深一档的次级面与图片占位 / 深色反白区块 / 淡陶土浅色面板与首页交替色带（另有 `bg-footer` 纯色页脚，与 `bg-sunken` 同色） |
| 文字 | `text-primary` / `text-secondary` / `text-muted` / `text-disabled` | 正文与通用标题 / 次级正文 / 辅助说明 / 不可用 |
| 文字（特定底） | `text-inverse` / `text-on-action` / `text-on-cta` | 深色区块 / 陶土实心按钮 / 奶油主按钮 |
| 操作 | `action` / `accent` / `action-strong` / `action-subtle-bg` / `action-subtle-hover` | 链接与文字按钮 / 价格与实心按钮 / 按下与深色强调 / 导航选中、帮助浅面 / 其悬停 |
| 主按钮 | `cta-bg` / `cta-hover` / `cta-border` | 奶油主按钮（加购、选中筛选） |
| 边线 | `border-subtle` / `border-card` / `border-control` / `border-disabled` | 分组细线 / 卡片边 / 输入与筛选控件边（≥3:1）/ 不可用 |
| 柔色面 | `tint-blush` / `tint-butter` / `tint-sage` | 品类角标毛线 / 编织包 / 成品，及信息卡；只表达分类 |
| 状态 | `selected-text` / `focus` | 作品筛选选中态 / 键盘焦点与输入光标（全站唯一冷色，2px 轮廓 + 4px 偏移） |
| 装饰 | `decor-thread` / `decor-art-line` / `decor-halo` | 插画连线、节点描边与光晕；**不得用于文字** |
| 其他 | `overlay` / `shadow-soft` / `scrollbar-*` / `shadow-*` | 遮罩、柔和阴影、滚动条、配色方案阴影 |

**规则**:

- 新页面只引用上表角色；需要新用途先在 `colors.json` 增加角色并运行 `npm run tokens`，不在页面写色值，也不直接引用基础色板。
- `npm run verify` 检查：生成物与源一致、token 文件外无颜色字面量、`--yarn-*` 引用均有定义、`contrast.pairs` 声明的文字/背景搭配达标（正文 4.5、大字与控件 3）、无未使用角色、基础色板无未登记近似色（ΔE < 5）、本文 components 只引用角色。
- 颜色只表达分类、选中和动作层级，不构成价格、热度、难度或库存的事实证明。禁止把参照站（Woobles 青绿等）的品牌色带进来。

**待选色（P3，需用户决定）**：`accent` 与 `action` 合并或拉开层级；`border-card` 并入 `border-subtle`；`text-on-cta` / `text-warm` 并入 `text-primary`；`bg-warm` 与配色方案 5 的去留；`selected-text` 是否并入 `action`；`colors.json` 的 `nearDuplicates.allow` 列出其余 23 对近似色。选色只改基础色板与角色映射，页面无需改动。

**Shopify 配色方案**（Rise 原生组件与可选配色的 section 使用）：scheme-1 默认页面 / scheme-2 暖砂次级 / scheme-3 深色反白 / scheme-4 柔和奶油 / scheme-5 暖米，均由角色生成；主题编辑器中改色值会在下次 `npm run tokens` 被覆盖，发布前应拉取线上主题比对。

## Typography

- **字体（2026-12-10 方案 A，Shopify Files 同源托管，取代 Google Fonts 外链）**：三语均用单字重特色标题字体定调「暖纸手作编织志」温度，中 / 日正文走 0 KB 高质量系统栈（消除中国大陆 Google Fonts 阻塞白屏并压低首屏字体请求至 1–2 个），英文独立剥离日文字体库：
  - 日文：`Kiwi Maru`（500，热字首包 + 长尾分片托管于 Shopify Files）标题 + 系统丸体优先正文栈（`Hiragino Maru Gothic ProN` / `Hiragino Sans` / `BIZ UDPGothic` / `Yu Gothic UI`）；
  - 中文：`LXGW WenKai GB Lite`（霞鹜文楷 GB Lite Medium 500，热字首包 + 完整 GB2312 6,763 简体字长尾分片托管于 Shopify Files）标题 + 系统无衬线正文栈（`PingFang SC` / `Hiragino Sans GB` / `Microsoft YaHei`）；
  - 英文：`Fraunces`（`SOFT=100`、`opsz 9..144`、`600` 映射 `500–600`，Shopify Files 静态 `.woff2`）标题 + `DM Sans`（`400–600` 可变 `.woff2`）正文；
  - 字体只在 `yarn-design-tokens.css` 按 `:lang()` 指定 `--yarn-display` / `--yarn-body`（同时覆盖 Rise 的 `--font-heading-family` / `--font-body-family`，并声明 `ascent-override`/`descent-override` 度量对齐 fallback `@font-face` 防 CLS），由 `layout/theme.liquid` 按语言经 `file_url` 同源加载 `font-hitoami-v1-{ja,zh,en}.css`。页面只写这两个变量，不写字体名。
- **字号（#340）**：全站只用 10 档 + 2 档大字，页面写 `var(--yarn-fs-*)`，不写数字：12 角标、徽章 / 13 规格与辅助说明 / 14 小正文、控件 / 15 正文 / 16 卡片标题、按钮、输入框 / 18 小标题 / 20 卡片价格 / 24 区块标题（手机）、商品详情价格 / 32 区块标题（桌面）、页面标题（手机）/ 40 页面标题（桌面）；`--yarn-fs-section`（24→32px 随屏宽）用于区块标题，`--yarn-fs-display`（32→52px）只给首屏与专题封面大字。最小 12px。Rise 的 h1–h5 也映射到这一阶梯（h1 32 / 40、h2 24 / 32、h3 18 / 20、h4 16、h5 14）。
- **字重（#340）**：页面 CSS 只写 400 常规与 500 中粗（强调、按钮、价格、标题、`<b>` / `<strong>`），英文标题由 `@font-face` 将 `Fraunces` 600 映射到 `500–600` 保持视觉扎实。全站 `font-synthesis-weight: none`，不伪加粗（#311）。
- **行高与字距**：标题 `--yarn-lh-heading` 1.35；正文 `--yarn-lh-body` 中日 1.8、英 1.6。`body` 归零 Rise 遗留的 `+0.06rem` 字距（中文正文保持 `0.01em`）；日文标题统一 `letter-spacing: -0.05em`（集中写在 `yarn-design-tokens.css`，纯拉丁账号 `.yig-profile__handle` 重置为 `0`，新增标题字体规则须同步加入该选择器列表，`tests/yarn-ja-fonts.test.cjs` 检查）；英文标题轻收 `-0.015em`。表单控件统一继承页面字体（不落到系统 Arial）。
- 下文各页面、组件段落里早于 #340 写下的字号与字重，以本节为准：字号按最近一档取整（≤12 → 12，28 → 32，36 → 40，21 → 20），600 / 700 / 900 一律为 500。
- `tests/yarn-type-system.test.cjs` 检查：页面 CSS 与 Liquid 只用 `--yarn-fs-*` 字号、400 / 500 字重和两个字体变量；三语字体按上文加载。
- 新增文案必须检查三语断行与字体回退;菜单、集合描述等运营文案的原文与译文只维护在 Shopify(Navigation / Translate & Adapt),不在 Liquid 写死。
- 三语文案只有两条路:section / block 里的运营文案用 `key`(日文)/ `key_zh` / `key_en` 三个设置,统一经 `snippets/yarn-setting-text.liquid` 取当前语言(译文为空时回退日文,`npm run proof` 会报缺译);通用控件文案进 Theme locales,用 `| t`。不在 Liquid 里按语言写死文案,`tests/yarn-locale-copy.test.cjs` 检查。

## Layout

- **商品家族容器** 1200px 内容轴，手机 16px gutter；商品首屏桌面为最大 1104px 的两栏、48px 列距，图库为完整主图加缩略图，受视口约束的主图最高 520px。编织包详情在图库下方沿 1200px 轴展开，关于正文配右侧小图，内容物为左图右侧双栏明细，三步横排、规格双卡与单列折叠问答；毛线/成品描述维持独立 960px 阅读轴。作品内容页为 800px 单列，封面 → 标题/摘要 → 已有正文或关联商品的介绍与步骤 → 来源 → 真实商品出口。共享导航与页脚仍用原 1320px 容器。
- **间距角色** 4/8/12/16/24/32/48px;桌面主要分区间 64px。
- 手机端优先保住:标题、主图、卖点、购买入口的首屏可达,以及正文与操作净空。

## Depth & Shapes

- 无重阴影:平铺内容零阴影,覆盖面板才允许轻扩散阴影。
- 商品家族卡片与内容卡为 `--yarn-card-radius: 10px`、1px 暖灰边线；出口卡陶土细边。**所有实心与描边操作按钮统一胶囊 `--yarn-radius-pill`**(含加购、立即购买、结账、继续购物、集合筛选与排序控件)；输入框、语言选择器与下拉面板用 `--yarn-radius-field: 24px` / `--yarn-radius-panel: 16px`。媒体缩略图与数量步进器保留各自既有圆角。
- 图标为细线 SVG;手作插画与商品照片是有来源的 raster,`contain` 保完整、不为填满容器裁掉主体。例外:目录页(`yarn-collection-browse`)手机商品卡照片 `cover` 铺满 1:1 方框(#209,用户 2026-10-29 决定);搜索结果「毛线」组手机卡片同样处理(#233,用户 2026-10-30 准奏)。
- **插画图标**(#182,[来源](docs/design/approved/182-mobile-v2.source.md)):13 个手绘插画(`assets/hitoami-spot-*.webp`,炭黑描线 + 陶土 / 奶油 / 浅陶粉 / 暖砂,透明底),经 `snippets/yarn-spot-icon.liquid` 输出,两种底:无底,或 `cta-bg` 奶油圆底。只用于 36px 及以上的说明位置(折叠行行首、「你会收到什么」、教程三步、购物车里程碑与提醒);✓、箭头、关闭、加减、锁等功能图标仍用线描 SVG。新增插画须沿用同一提示词风格并记录来源。

## Components(现行规则)

- **导航**(#131,2026-10-16 手机与桌面稿确认):暖白底细线;菜单项来自 Shopify Navigation(本季主推 / 毛线 / 材料包 / 手工成品)。桌面(≥1340px)文字下方是一段带卷尾的合股毛线(Logo 色 3px 圆头、斜向股纹,#190 借鉴 Woobles):悬停、键盘焦点或展开时从卷尾向右划出(约 0.5s),移开时更快收回;当前页静态保留,指向或展开其他项时让位,同一时刻只有一项被标出,不用胶囊。下拉面板打开时从页头下方向下展开并淡入,大图分两排依次落定,遮罩淡入;Logo 整枚(含猫耳)在胶囊里上下居中(#337,2026-11-07 用户指出猫头快顶到胶囊上沿,取消 #131 的上移);「毛线」点开为 3×2 面板(5 个 `yarn_entry` 分类 + 全部毛线,下方页面加 `--yarn-overlay` 遮罩);#329(2026-11-05 用户在导航对照页选定)起每格配一只小猫插画(页头设置逐格选猫,素材 `assets/hitoami-cat-*.webp`,来源见同名 `.source.json`),左猫右字,底色为白 → 淡色竖向渐变(blush / 抹茶 / 雾蓝轮换,淡色只在格子下半、再与白各半混合),不再用实心色块;猫只在展开后出现,不放进页头本身。下拉面板为离开页头 8px 的白色浮层:与胶囊同宽(最宽 1248px)居中、24px 圆角、柔和阴影,标题区压成一行(去眉题,标题 17px、链接 13px),格子高 76px、猫 60px、名称 15px / 500 圆体并在后面跟款数;下方遮罩减到 45% 不透明度。手机与平板页头（<1340px，2026-12-16 确认方案 A）为左「菜单 + 语言」、中「居中 Logo」、右「搜索 + 收藏 + 购物袋」（账户仍在抽屉最上方），两侧轨道等宽（手机 106px / 平板 132px / 小桌面 120px）让 Logo 真正居中且切 EN 不挤压右侧购物三件套；手机端（<750px）胶囊左右外边距 10px、高 56px、Logo 最大 108px（窄屏自动收缩）、图标 20px（34px 圆钮经伪元素外扩保持 44px 垂直触控）、紧凑角标 16px、语言按钮高 30px。语言按钮各宽度同一个:地球图标+当前语言简写(日/中/EN,桌面另显示语言名),点开手机为底部面板、平板为左对齐下方浮层、桌面为右对齐下方浮层,三行语言、当前语言打勾,点选打开同一页的对应语言。抽屉(#337,2026-11-07 用户审 PR 335 要求)铺满整屏、不露出底下页面,胶囊浮在抽屉上,内容列最宽 560px 居中;390×664(iOS Safari 可视高度)内一屏看完,更矮的屏在抽屉里滚动。最上方是账户卡,#329 的小猫当头像、小字三语问候(「いらっしゃいませ」等)、主行登录/注册(已登录:「おかえりなさい」+ 订单与地址,点进账户页),其后依次为四个常用圆钮(收藏、订单、配送退换、联系我们)、「逛店」文字行(本季主推不再用带图横条;毛线行直接进毛线目录并显示款数,分类大图面板只在桌面(#299))。语言只用页头始终可见的语言按钮,抽屉里不再重复一行。没有商品的集合入口旁标「准备中」浅黄胶囊。页头高度与 Logo 尺寸全站一致;所有页面的页头都是离开页面边缘悬浮的白色胶囊条(#329,2026-11-05 用户要求全站统一;2026-12-16 手机端按方案 A 收紧为左右各留 10px、顶部 10px、高 56px、Logo 108px;≥990px 收紧为高 60px、最宽 1100px 居中、顶部 14px;≥1340px(#337)胶囊外沿为内容列(1200px)左右各放 24px、最宽 1248px,Logo 左边与购物车图形右边分别对齐内容列两边,三栏「1fr auto 1fr」让菜单居中于胶囊,Logo 150px、菜单 15px / 500、图标按钮 40px;圆角为胶囊,带极淡阴影,不画底线;#334 起为磨砂玻璃:72% 白 + 背景模糊 14px + 一圈半透明白边,画在伪元素上以免手机语言面板被钉住),吸顶后仍保持胶囊;首页胶囊叠在首屏大图上时改用 80% 磨砂底。通知条(首页隐藏)不再是奶油黄色带,而是页面底色上的一行 muted 小字,前面一个 `dot-sage` 抹茶小圆点。桌面滚过页头后页头从顶部弹性落下并吸顶,收紧为 64px 磨砂条(不加滚动进度装饰,2026-10-17 用户决定);回到顶部还原;遵守减少动态效果设置。44px 触控、24px 图标。
- **首页**（2026-11-19 锦晨定，样稿 v6「极简商品卡」）：首屏 → 限时折扣（自动集合 `sale`，网格：桌面 4 列、手机 2 列，卡片封面优先商品实拍主图）→ 本店精选毛线（手动集合 `home-featured`）→ 本季主推 → 新手推荐（手动集合 `beginner-picks`）→ 编织包（材料包作品）→ 手工成品 → 顾客评论（只放评论应用里的真实评价）→ 品牌故事与常见问题 → 页脚；滚动进度小猫只在桌面显示。不放分类入口（分类交给导航）。各模块都显示：没有商品时显示标题和一行说明，不整块隐藏。首页商品卡标题去掉开头【材质】和「｜」后的规格，材质并进规格行。区块节奏(#336 取代 #131 / #265 的分区底色):页面底 `bg-page` 与整宽 `bg-band` 色带按区块顺序交替,相邻区块必不同底(规则见上文 Creative North Star);区块上下间距桌面 80px、手机 48px(#265);区块标题用标题衬线字体 500,桌面 32px、手机 24px(本季主推同规格);首页各区块都不加红字眉题(#311 / #317,眉题与标题重复),「查看全部」为方案 B 陶土圆钮轻箭(2026-12-17 锦晨确认):栗褐 `text-heading` 文字(桌面 15px / 手机 13px, 500)配右侧 26px(手机 22px)圆钮内嵌细线 SVG 折角箭(`action` 色);奶白底区块圆钮用 `bg-sunken` 淡陶土底,淡陶土色带区块自动翻白(`bg-surface` + `border-subtle` 细边);悬停文字转 `action`,圆钮反白为实心 `action` 底 + 白箭并右移 2px(保留 44px 触控高度与 `prefers-reduced-motion`)。内容轴 1200px。
- **本季主推专题页**(#131 版式;#181 手机,2026-10-17 用户确认 Figma「02 本季主推专题 · 手机重设计 · 390」):每款 3 张成品图 + 毛线名、引言、介绍 + 横排商品卡(整卡进商品页,不直接加购)。手机封面满屏、目录为竖排列表(28px 圆图 + 编号 + 名称 + ↓);成品图满屏宽 260px 高,大图约 60% 宽、小图 2 张上下叠,间距 3px、无圆角,大图逐款左右交替,大图右下角半透明「放大 · 1/3」提示;文字与商品卡保留 16px 边距,偶数款铺 `bg-band`。桌面维持 1 大 2 小 680:520 与图文左右交替。每张成品图可点开全屏看大图:`text-heading` 深色底、图片完整显示,顶部张数与关闭,左右滑动 / ‹ ›(仅有鼠标时显示)/ 方向键 / 缩略图切换,✕、Esc、下滑或点空白处关闭,关闭后焦点回到原图。
  - **毛线目录 · 分类页**（锦晨 2026-11-20 选定样稿 v2，取代 #366 顶部胶囊与 #243 手感地图）：顾客带着入口进来（导航、首页、搜索、圆图都用 `ycb_<组>=<值>`），标题、说明、面包屑换成这个入口（主题编辑器「入口」区块，三语）；一排圆图切换同组分类（只在粗细 / 花色 / 材质 / 织什么入口出现；全部毛线和新手入口没有圆图），当前项加深色外圈；「筛选」默认收起（全部毛线直接展开），展开后其余几组各占一行、带导航同款图标，同一行可多选（并集）、不同行交集，数字是其他已选条件下还剩几款、0 款变灰；选中的条件是深色可清除标签；结果少于 4 款时列出「放宽一个条件」的毛线；价格与库存在「价格 · 库存」抽屉。「价格 · 库存」和排序在电脑上是无外框的文字按钮，和胶囊形的筛选项区分；筛选项只有文字和款数，宽屏两组并排对齐。卡片去掉标题【材质】前缀，规格行下可加一句「卡片一句话」（`yarn.card_line`）。粗细以 `yarn.thickness` 为准，没填时按每 100g 米数分三档。
  - **商品卡**:标题左上、说明紧贴标题下方、「查看全部」在右侧;手机 2 列 12px 间距,桌面 4 列 24px 间距;成品手机只显示前 2 件。目录页和搜索结果的手机毛线卡片不单独放「毛线」小标签和色数行，色数并进规格行（「100g · 约160m · 6 色」），同一排标题对齐（#209、#233、#246，用户 2026-10-30 准奏）。首页商品卡无边框、方形照片即卡片;折扣角标为图片左上 `tint-blush` 胶囊,只在有划线价时出现;「新手友好」为 `tint-sage` 小标签,由手动集合 `beginner-picks` 驱动,正文行显示正常规格。作品卡的材料包标签与三步指引见下一条。
  - **首页作品卡三步指引**（#311，2026-10-31 用户选定 [Figma 手机方案 F](https://www.figma.com/design/xBdWJgV7u4hO50MpcLcfB2?node-id=26-87)，替换 #180 方案 C）：「用我们的毛线可以织」标题下是一块 `bg-band` 平铺色带（`radius-panel`，无边框、不可点），三列各写 `action` 色编号 01 / 02 / 03、步骤名和一句说明；三语 Section setting 可逐项留空隐藏。编号只在色带里出现：作品卡不再带编号，也不写「教程在 LINE」，只留照片 + 「材料包」标签、作品名、「毛线名 × N 团」（去掉商品名的【】前缀与｜后规格）和参考价；缺货时仍显示库存状态行。手机卡宽 220px、间距 12px、照片 220:250，横滑；桌面按同日批准的 [Figma 桌面 1440 · 方案 F](https://www.figma.com/design/xBdWJgV7u4hO50MpcLcfB2?node-id=31-2)：色带内三步横排，左侧 28px 衬线编号、右侧步骤名与说明，步间 `action` 色箭头（装饰）；作品四列、24px 间距、照片 282:350。
  - **帮助条**:`action-subtle-bg` 浅黄面、`cta-border` 细线、16px 圆角,不放图标;手机为标题 + 文字链接,桌面为标题 + 说明 + `home-action` 实心按钮。
- **商品详情**:Shopify 图库、Variant、数量、加购与动态购买保留原生行为；陶土加购为主（A1，#177），动态购买描边为次。购买下方显示真实互链出口。Kit 六段描述在商品双栏下方顺读；手机内容物完整明细在内容物图前，关于与规格以正文阅读为主，保留全部 FAQ。成品描述在「尺寸与材质」独立区域渲染，不补造未录入的规格。当前边界见[商品详情 surface brief](docs/design/product-detail-surface.md)。
- **毛线详情**(#120 手机；桌面以 #182 桌面 v2 为准):主图 1:1 完整显示、一行 4 张缩略图（无放大镜与箭头）、右上收藏；毛线角标 → 24px 中粗栗褐标题 → `home-action` 20px 价格（不带货币代码）与「/ 团」→ 说明 → 「颜色：奶油白」图例（标签为 muted）与 44px 圆形色块（有原生色板时）或编号圆钮（选中均为 2px `home-action` 环）。加入按钮、估算选中项与价格用 `home-action`（A1 起为陶土），不用奶油黄。只有默认 Variant 时颜色位显示「颜色 · 暂未开放选色」灰底标签与 `bg-band` 说明面板（询问入口读主题设置「官方 LINE 链接」，留空为联系页）；已定价但缺货时显示「这款线暂时缺货」面板：询问到货描边按钮 + 「看同类的其他毛线」（按第一个 yarn.texture 筛选毛线集合）（#177）。下方依次为两列规格细线表（成分、重量 / 长度、粗细、密度、推荐棒针、推荐钩针）、`bg-band` 圆角「要买几团？」面板、作品卡、编织包卡（价格为 `home-action`）、洗涤行（按内容配洗涤 / 禁止 / 勾 / 熨斗图标），没有数据的块不渲染（无编织包配对时不显示入口）。手机不显示页内数量 / 加购 / 立即购买，底部常驻购买栏（色号、数量、加入 · 合计）始终显示，只驱动原生表单（#122）。
  - **手机 v2**(#182,借鉴 Woobles,取代上文手机的缩略图行、价格位置与规格表排法):图库横滑并露出下一张,不显示缩略图行;标题独占全宽,价格在标题下方;标题下 ✓ 清单(克重 · 成分 / 可以织:引用本线的材料包 / 参考团数 / 只有默认 Variant 时「暂未开放选色」+ 询问入口,只渲染有数据的行)与 `action-subtle-bg` 保障条(免运费门槛 / 选线咨询 / 全国配送);「用这款线能织」提前为横向卡;关于这款线(商品介绍,手机从首屏移入)、线的规格、要买几团、怎么洗收为带奶油圆底插画图标的折叠行,首行展开;商品页「购买须知」行首图标换成对应插画;常驻栏前加商品缩略图。
  - **桌面 1A 无缝暖纸编织志**（2026-12-09 / 12-10 锦晨定稿，Figma `fileKey=WbLPYWYhQ5zDQAeR6q3tqc`, 节点 `15:3` 与首屏改版 `28:2`）：全页统一 `bg-page` (`#FFFDFA`) 暖纸底；主图 `12px` 圆角 + `1px border-subtle` 暖灰细边，右上收藏爱心按居中主图边界对称内缩 `14px` 并带轻描边与轻投影；右购买区顶部展示轻属性徽章（`毛线` + `新手友好` + 材质 + 克重），主标题前端去 `【】｜` 堆砌词拆为一行主名 + 精简副标，价格行固定为「价格 → `/ 团（含税）` → `[售罄]`」顺序；去掉「可以织：…」重复行与奶油黄保障条（`yp-trust`）；单值规格（如仅 `100g`）自动隐藏不渲染按钮；有货多色超过 20 色默认折叠（露出前 20 色 + 描边胶囊「展开全部 N 色」），部分缺货色以紧贴色板下方的暖砂胶囊（`暂缺色号`）收起；全款缺货时隐藏底部灰掉的数量与加购栏，缺货面板改用全站 LINE 方案 A 暖白细边胶囊（配官方 `line-brand-icon.png`）+「看同类的其他毛线 →」，色板半透明弱化露出首排 10 色 +「展开全部 N 色参考」。购买区下方以 `1104px` 通栏 `1px border-subtle` 细线无缝过渡至两列（`540fr : 516fr`，列距 `48px`），配 6 枚 Nano Banana 重绘无底手绘插画（`yarn-ball / hook-needles / hand-wash / swatches / delivery / return`）：**左列**先「关于这款线」（常开、无边框编辑体）→ 下接「线的规格」（常开、2 列细线表：材质 / 粗细 / 重量与长度 / 花色 + 通栏成分 + 通栏「适合织什么」可点暖砂胶囊，直链毛线目录 `ycb_works=`）；**右列**先「怎么洗」（常开、单列细线图标清单）→ 3 条店铺政策折叠行（`collapsible_tab` 无底 38px 插画）→「用这款线能织」（白底细边横卡，奶油黄「材料包」角标 + 陶土参考价 + 右下「查看材料包 →」）。手机端（`<990px`）沿同一顺序单列顺读。
- **作品内容页**:保留 Metaobject 标题、摘要、封面、准备与教程；缺少站内教程正文时，可呈现已关联 Kit 的既有介绍和开始步骤，再提供来源入口。商品关系只来自已存关系；不复制购买表单，不把外部商品页标为直接教程。
- **双模式入口**:成品/材料两种能力并存才显示意图卡,单能力直接展示,无购买能力归灵感;能力标签不表示库存或齐套。
- **卡片状态**(#177 R4):没有标签 = 能买。商品卡已定价但不可售时图片左上角显示中性描边「缺货」标签(`bg-surface` + `border-control`),价格降为 `text-muted`;未定价显示「暂未开售」。材料包卡按所需毛线的真实可售状态:全部可买照旧显示参考价;部分缺货封面左下角 `action-subtle-bg` 标签 + 状态行「可先买其余毛线」;全部缺货中性标签 + 灰色状态行「暂不可买」。
- **材料包列表**(`/pages/kits`,#211 每日提案 #2,用户 2026-10-29 批准):手机(<750px)照片框用首页同款 282:352 竖框、`contain` 完整显示,留边为 `bg-sunken`;标题说明下为 `action-subtle-bg` 圆角 ✓ 说明(团数已按作品算好 / 教程在官方 LINE 领取 / 只含毛线不含工具,读 Theme locales),卡上不再显示「材料包」角标;只有每个材料包都有教程时才写教程行,并隐藏卡上的「· 教程在 LINE」。桌面暂不变。
- **材料包详情**(#177 R2):一个购买框——每种线一行(图 / 名称 / 缺货标签 / 单价 + 团数步进器),底部合计与唯一主按钮:全部可买「全部加入购物车」,部分缺货「只加入可买的 N 团」,一种都买不了时换成 `bg-band` 说明面板(询问到货 + 看其他材料包),不放禁用按钮。教程为三步说明 + 文字链接,不再是实心按钮。
  - **手机 v2**(#182):封面底边为页面底色波浪,左上「材料包 · 只含毛线」标签;标题下 ✓ 清单(团数已算好 / 教程在 LINE 领取 / 只含毛线不含工具与选色状态)与快捷主按钮「… · 合计」;「你会收到什么」两栏——包裹里(`action-subtle-bg`,所需毛线配毛线球插画)/ 需要自备(虚线框,有非毛线配件时列出,否则只写「工具以教程为准」);教程三步为 `bg-band` 波浪色带,每步白圆底插画;滚出购买区后吸底栏显示封面缩略图 + 合计 + 全部加入。快捷按钮与吸底栏只转发到购买框的唯一主按钮。
  - **桌面 v2**(#182 D2):封面左侧吸顶,右栏为标签「材料包 · 只含毛线」→ 标题 → 简介 → ✓ 清单 → 购买框 → 「你会收到什么」→ 作品说明;不放快捷按钮与吸底栏。教程三步移出两栏,为铺满视口的 `bg-band` 通栏色带(波浪顶边),每步白圆插画 + 标题 + 说明,步间陶土箭头,第二步写出作品名;手机同为色带三列。
- **集合页**:全目录使用三语浏览标题，具名集合保留 Shopify 标题/描述；搜索、品类、价格带、真实供货筛选与排序在商品网格上方。默认 JPY 价格带为 <500 / 500–1499 / ≥1500。卡片桌面四列、手机两列，暖白细线、两行标题、陶土价格；手工成品卡的价格旁为加入购物车按钮（见「商品卡按钮」）。规格优先读 `yarn.spec_line`，缺少时提示查看详情。
- **购物车**(页面与抽屉):手机端条目采用两行紧凑网格（上行图与商品信息，下行数量步进器、删除按钮与右侧行总价同排并留出安全间距，条目间以细线分隔；抽屉与商品表统一 `bg-page` 暖纸底不出现白块割裂）,商品缩略图统一为 1:1 方框（`cover` 裁切，`bg-sunken` 占位）,数量步进器、删除与行总价必须完整可见可达,抽屉标题避免日文拗音被生硬拆字(`line-break: strict`);条目上方(或桌面右侧结算卡顶)为免运费进度(`action-subtle-bg` 面 + `cta-border` 细线 + `home-action` 进度条,门槛取主题设置「免运费门槛」当前 `8800`,文案写明本州・四国・九州适用、其余地区以结账页为准);材料包视频教程在材料包网页内直接观看,购物车不再展示教程领取提醒,毛线行通过隐藏属性 `_kit` 展示来源链接,并附可见属性(`材料包` / `キット` / `Kit`)以便结账页与订单邮件保留归属(购物车模板内去重)。金额汇总在抽屉与 `/cart` 统一显示商品件数与币种(`money_with_currency`,随 `currency_code_enabled` 开关)。日本地址智能粘贴卡默认单行收起(不打扰 Shop Pay 熟客),用户主动粘贴有效日本地址时结账自动附带 `skip_shop_pay=true` 落入品牌标准结账页预填。桌面 `/cart` 左侧商品表加内边距白卡,右侧结算卡与两行保障(配送 / 选线支持)留足间距、无顶线毛刺且不放额外快捷支付按钮;手机 `/cart` 在原生结算区滚出视口时显示轻量吸底结账条（镜像实时合计件数与金额，点击转发原生 `#checkout` 以复用地址预填与 Shop Pay 规则，原生按钮进入视口或空态时自动隐藏）;抽屉与 `/cart` 统一陶土胶囊结账按钮(带锁图标)及底部信任行。
  - **抽屉 v2**(#182,借鉴 Woobles):免运费进度条终点为奶油圆底配送插画,满额换成陶土实心勾;商品行之后依次为「同款多备 1 团」(购物车里第一件还能再加的毛线,理由为批次色差)与「凑满免运费,可以看看」(毛线集合里可售、不在购物车,优先单价 ≤ 差额、无匹配时回退按低价推荐,最多 3 件横滑小卡,满额不渲染);结账按钮带锁图标,下方一行保障(LINE 选线支持 · Shopify 安全结账)。「同款多备 1 团」携带原行 `key` 时走 `/cart/change.js` 原地加 1 保留行属性不拆重复行，单规格凑单的「+」走 `/cart/add.js` 加 1 件并刷新抽屉；多规格凑单显示「选规格」，进入同语言商品详情，不代选色号（#324）。不改价、不加赠品。桌面(#182 D3)凑单改为竖排整行,「+」在行尾;保障行在结账按钮下方独占一行。
- **跳转文字链与按钮箭头（2026-12-17 全站统一，由 `tests/yarn-home-view-all.test.cjs` 门禁检查）**：禁止在任何 Liquid 模板、按钮或 `locales/*.json` 文案里写裸字符箭头（`→` / `↗`）或裸 `icon-arrow.svg` 文字链（避免不同系统字体粗细/对齐不稳且与价格抢焦点）。所有「查看全部 / 跳转引导」文字链（首页各分区、IG 精选、页脚站内联系、搜索页、逛店目录、`/collections/all`、导航下拉与抽屉、商品/材料包详情与快速加购）统一渲染 `snippets/yarn-all-arrow.liquid`（默认 22px 手机 / 26px 桌面圆钮，页脚与卡片/行内等紧凑位置传 `size: 'sm'` 为 20px），由 `assets/yarn-foundation.css` 统一提供栗褐文字（`text-heading`）+ 圆形细线 SVG 折角箭（奶白/白底用 `bg-sunken`，色带/页脚/浅底面板自动经 `--yx-all-arrow-bg` / `--yx-all-arrow-ring` 翻白为 `bg-surface` + `border-subtle` 细边；悬停文字转 `action`、圆钮反白为实心 `action` + 白箭右移 2px；遵守 `prefers-reduced-motion`）。胶囊按钮（含 LINE / Instagram 社交胶囊、描边出口胶囊、实心主按钮）内部不加裸字符箭头；首页首屏主按钮（`hitoami-hero` `.hitoami-cta`，2026-12-24 方案 A）采用陶土实心胶囊尾嵌奶白（`bg-page`）圆形 `yarn-all-arrow` 折角箭（手机 32px / 桌面 36px，悬停折角右移 2px、遵守 `prefers-reduced-motion`），与下方分区「查看全部」圆钮轻箭保持同一图标语言。
- **收藏**:图上暖白圆形爱心,表达收藏,不显示人数或评分。
- **商品卡与材料包卡按钮**（2026-12-16 全站统一重设计）：首页、目录页、搜索页、相关推荐与专题页的全部商品卡（毛线 / 成品 / 工具）及材料包卡均成对提供「照片右上收藏爱心 + 照片右下加购圆钮」，卡片文字区保持无按钮极简编排、行高齐整。两枚圆钮采用完全一致的配色语言：默认态统一为暖白底（`bg-surface`）+ 细暖灰边（`border-subtle`）+ 深褐线描图标（`text-primary`），悬停与激活态统一使用陶土强调色（`accent`）；桌面 40px、手机 36px 视觉均通过伪元素外扩保持 44px 触控面积。加购图标为「购物袋内嵌居中细线 `+`」（无外凸角标）。动作反馈动效：点击收藏触发心形弹性缩放填充 + 陶土扩散光环 + 细粒星点飞散 + 爱心抛物线飞入页头收藏（取消收藏为轻回缩）；单款式商品与单配色材料包点击加购后，先轻晃进入加载，成功后原位弹性切换为同尺寸陶土实心圆钮 + 动态手绘白色勾 `✓`（不横向展开遮图）+ 扩散光环 + 按钮上方轻浮 `+1`/`+N` 提示并伴随毛线色圆点飞入页头购物车、页头数字跳动；多款式商品（如多色毛线）与多配色材料包点击打开页内轻量 `<dialog>` 快速加购面板（手机底部抽屉、桌面居中暖纸卡），选色/配色与数量后直接加购、不代选色号（无 JS 时退回详情页链接）；售罄或未定价卡片不在照片上显示加购按钮，保留收藏爱心；收藏页（`.yd-search.is-favorites`）隐藏照片角加购钮、沿用底部数量步进器与宽按钮。全套动效遵守 `prefers-reduced-motion`。实现：`snippets/yarn-card-cart.liquid`、`snippets/yarn-kit-card-cart.liquid`、`snippets/yarn-card-quick-add.liquid`、`yarn-favorite-button`（`yx-card-fav`）、`assets/yarn-card-actions.js`。
- **表单与字段**:暖白底、24px 圆角、56px 输入高度、16px 输入字号;成功/错误保留 Shopify 语义。
- **公告条**:奶油底,文案与三语译文都存在 `announcement` block 的 `text` / `text_zh` / `text_en`,不在 Liquid 写死;首页有 Hero 时隐藏。
- **语言一致性**:页面上的品类、用途一类标签一律走 Theme locale,不渲染 Shopify 的 `product.type`(该字段不可翻译,原值混着日文与中文)。404 标题用 `templates.404.title`,不用 Shopify 返回的英文 `page_title`。商品标题、描述、选项名与 Metaobject 正文属于 Shopify 内容层,由 Translate & Adapt 维护。

首页品牌区 LINE 入口桌面与手机同一行（#196 手机 A，#292 用户 2026-10-31 选定 [Figma 方案 A](https://www.figma.com/design/dgYI1k4yzVLB1qCcSTA07C) 并要求两端去掉箭头）：`border-subtle` 顶部分隔线、官方 LINE 图标（手机 40px / 桌面 48px）、`text-heading` 添加好友文字（18px / 700）及下方 `text-muted` 说明（手机 13px / 桌面 14px），无箭头、无卡片底色；主链接至少 56px 高。桌面行右侧直接显示 84px 二维码（6px 内边距、`border-card` 细框）与 12px「手机扫码添加」；手机用 14px `text-muted` 原生二维码展开控件（至少 44px 高，与文字左对齐）。二维码保持原始比例。未填 LINE 链接时仍显示联系页回退卡片。

全站社媒按钮（LINE / Instagram / YouTube，2026-12-08 锦晨确认方案 A）：与站内购买主 CTA（`action` 陶土实心胶囊）明确区分，统一采用暖白底细边胶囊（`bg-surface` + `border-card` + `text-heading`），左侧配官方原色图标（LINE 使用 `assets/line-brand-icon.png`，Instagram 使用几何居中构建的 `assets/icon-instagram-color.svg`，YouTube 使用 `assets/icon-youtube-color.svg`）；首页 IG 精选的次入口「查看全部精选 →」降级为 `action` 色轻文字链。

页脚（2026-12-09 锦晨确认 [Figma 方案 C](https://www.figma.com/design/BNSEHpAvxHVq5pmJlfJcKP?node-id=5-572)）：纯色 `bg-footer` 底、1200px 内容轴、顶部无分隔线；移除「在 Shop 中关注」紫色按钮、国家/地区选择器、邮件订阅框（主题设置中仍保留开关，默认关闭）与底部重复政策链接。桌面采用「左品牌社交名片 + 右两列目录」：左侧集中放字标（212px）、三语标语、LINE 咨询、Instagram 与 YouTube（配置链接时显示）白底细边胶囊，以及站内联系表单入口（客服邮箱与接待说明为后台选填项，留空隐藏）；右侧并排「选购」（复用 `main-menu`）与「帮助与说明」（复用 `support`）两列目录。底栏以 `border-card` 细线分隔，左为版权与去重法务（仅保留 `privacy_policy` 与 `terms_of_service`），右为语言切换胶囊与付款方式图标；手机端（<750px）名片置顶、双胶囊等宽并排（三枚胶囊时 LINE 独占首行、IG 与 YouTube 次行并排，隐藏 IG 账号副标签）、目录保持双列紧凑排布、底栏依次排语言胶囊、付款图标与版权法务。

## Do / Don't

**Do**:延续暖纸+细线+深褐文字的世界;新增文案查三语断行与手机可读;运营内容一律映射到 Shopify 可编辑层;每轮实现后把规范变化蒸馏回本文。

**Don't**:不虚构评价、销量、折扣或品牌证明;不把参照站配色、构图稿小字或生成素材当真值;不以参照站样式替换当前批准的三节点首页与商品卡片家族;不把局部字号、比例升级成全站令牌;不把本文当作发布、授权或验收凭据。

## 不做清单

每日提案被用户回复「不要」时,把原因记在这里(一条一行:日期、提案 Issue、不做什么、原因)。新提案先对照本清单,不再提同类方案。

- 2026-10-29 · #223 · 暂不做购物车按作品提示团数(「织流苏围巾需要 4 团 · 改成 4 团」)· 购物车体验之后统一再优化,届时再提。
- 2026-10-30 · #235 · 暂不统一商品标题格式(去掉「【成分】」和「｜规格」)· 属于运营事务,不进每日提案;之后再说。
- 2026-10-30 · #234 · 暂不替换带他人水印「by Wenne」的材料包封面 · 属于运营事务,不进每日提案;之后再说。
- 2026-10-30 · #255 · 暂不做首屏问一句「今天想织点什么？」的问答式入口 · 锦晨认为听起来不靠谱。
- 2026-10-30 · #256 · 暂不做「小猫边滚边织、首页变成一条织出来的围巾」的滚动动画 · 动画太复杂，会让首页变得太复杂、不靠谱。
- 2026-10-30 · #254 · 暂不把首屏换成编织微距短片 · 没空录视频，太复杂。
- 2026-10-30 · #253 · 暂不做首屏毛线色墙（上百种颜色铺满首屏）· 太复杂。
- 2026-10-30 · #252 · 暂不做首屏可拖拽线团、拖线写出 hitoami 的互动动画 · 动画复杂。
- 2026-10-30 · #250 · 暂不做拍照找线（拍配色照片自动匹配色号）· 没空做，还要做照片识别，麻烦。
- 2026-10-31 · #286 · 暂不给材料包作品标「学会的针法」、也不做「织完推荐下一件」· 锦晨驳回：没意思。
- 2026-10-31 · #288 · 暂不给材料包作品起名字、写「关于它」小故事 · 锦晨驳回：不清楚。

## hitoami 首屏（#110，#93 起与导览条拆开）

已实现构图依据 [手机稿](docs/design/approved/110-home-mobile.md)，控件与桌面按 [Claude Design 1a](docs/design/approved/126-home-1a.source.md)。默认三张按毛线、作品用线、本季主推排序（#167；`season` 场景链接本季主推页，`kit` 场景链接作品页）。2026-10-30 起画面为同一个窗边角落的系列照（#274）：白纱帘、旧木椅、燕麦色亚麻，① 织到一半的奶白织片，② 钩好的小猫与钩到一半的第二只（计划中的作品，文案标明准备中），③ 秋阳下织到一半的油画圈圈线围巾；见 [#274 来源](docs/design/approved/274-hero-window.source.md)。手机满版铺图；桌面内置图是贴右、与首屏同高的 3:2 图框（宽屏也能看到整把椅子，不会放大裁切），左缘 24% 渐隐进 `bg-page`。文案压在左侧（手机为上方）纱帘上，浅色渐变保证可读；首屏底色与波浪都是 `bg-page`，和下方品牌区连成一片（2026-10-30 用户要求）；手机 Hero 高度 `clamp(600px, 84svh, 760px)`。底部不放切换控件（2026-11-14 用户去掉 #274 的名字胶囊）：每 6 秒自动换到下一张，用 0.9 秒交叉淡化（上一张留在底下直到新图不透明）；鼠标停在首屏上、焦点在首屏内、页面在后台、主题编辑器里时暂停，自动换张不朗读；减少动态时不自动轮播。不放左右箭头；支持方向键和手机左右滑动（拖动时当前图跟手位移，松手吸附；减少动态时不做位移与过渡）。标题 28–34px / 1.35，副文案 15px / 1.65，文字链 15px（桌面 17px）粗体、`home-action` 色、下划线，行高区至少 44px，是浏览入口不是按钮（#167）。

首屏底边为奶油波浪（手机 30px、桌面 44px），颜色是 `bg-page`，与下方区块同色（#274）。导览条挂线线芯 `home-rope`、线纹 `home-thread`；九帧猫重新切帧后脚底对齐，桌面约 100px 宽，沿挂线走到悬停入口旁，毛球滚在前方；手机不显示猫。轮播与导览条互不联动。首页桌面（≥990px）底边固定一只滚动进度猫（#151，用户 2026-10-17 要求）：同一九帧猫约 72px 宽推着毛线球随滚动从左走到右，身后毛线长度即进度；停下站 → 趴 → 睡，往回滚转身。毛线与线球的颜色和形状跟 Logo 一致：`home-logo` 实心线 2.4px、24px 实心线球带页面底色缠绕缝隙，无描边；手机不显示。品牌介绍为独立 section，标题 25px / 1.6、正文 15px / 1.9；桌面尺寸见上文 #140。

共享默认 Logo 为用户 2026-10-16 提供的猫抱毛线球字标（#140，`hitoami-logo.webp`，裁去留白后比例 1200:316）；页头 Logo 各页同一尺寸：手机(<750px)宽 150px 且靠左、平板 190px、桌面(≥990px)230px，吸顶后缩为 0.8 倍(#232，用户 2026-10-30 准奏)；页脚沿用原框宽。Logo 保留原品牌色；不将低饱和首页按钮配色扩散到商品价格与购买按钮。首页桌面见上文 #140。

桌面 Hero 使用独立横图，高度 `clamp(640px, calc(100svh - 120px), 920px)`（1440×900 时约 780px，底部露出下一栏）。内置产品场景以最大 1440px 居中，不超过原生素材尺寸；共用的窗帘、日光与墙面光影底图最大 1672px，两侧融入纸色。装饰可延伸至内容区外。文案左对齐在 `--yarn-commerce-max: 1200px` 内容轴上、垂直居中，宽度至多 640px，上方让出浮动页眉的 74px；标题约 52px / 1.3，副文案 18px / 1.7，CTA 17px、52px 高。保护渐变从屏幕左缘横向铺开（88% → 34% 处 50% → 56% 处透明），浅色文字使用深色渐变。1340px 以上页眉按 1320px 容器（左右各留 24px）排布，字标 150px。手机保持各自竖图。

配送展示：当前仅支持日本国内配送，运费按商品重量（不计包材重）与地区计算；本州・四国・九州满 ¥8,800 免运费（`config/settings_data.json` 设置 `yarn_free_shipping_threshold: 8800`，购物车进度条与购物车加购提示据此展示），北海道及离岛满 ¥10,000、冲绳满 ¥12,000 免运费，实际运费以结账页计算为准。预计送达时间为日本仓 3–5 个工作日、海外仓 7–12 个工作日。商品页、首页 FAQ 与配送说明页同步呈现正式运费与退换货规则；规则调整须先在 Shopify 后台配置运费，再同步 Theme 文案与门槛。

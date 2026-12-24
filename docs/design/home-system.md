# 首页设计系统接入

Issue #32 提取共享规则；Issue #55 将当前首页改为毛线主线与商品卡片家族。视觉事实以最终 `DESIGN.md` 为准；本页说明代码职责与下一页面如何接入。

## 单一来源

| 文件 | 职责与当前使用者 |
| --- | --- |
| `assets/yarn-design-tokens.css` | 字体加载、共享颜色与语义角色、间距、容器、圆角、触控与焦点尺寸；在旧 `yarn-prototype.css` 前全局加载 |
| `assets/yarn-foundation.css` | 导航、页脚、首页 Hero/作品/帮助的焦点与选区；导航与页脚共用字段、语言选择、下拉选项状态；不控制页面构图 |
| `assets/yarn-header.css` | 共享桌面导航、手机菜单、搜索面板与品牌标识 |
| `assets/yarn-footer.css` | 共享页脚品牌、订阅、运营 block、语言与政策的布局 |
| `sections/hitoami-hero.liquid` / `assets/hitoami-hero.css` · `sections/yarn-guide-strip.liquid` / `assets/yarn-guide-strip.css` · `sections/hitoami-story.liquid` | 首屏手作小屋轮播（页头叠图、波浪底边）；导览条（晾衣绳挂线、小猫与品类入口）；品牌介绍。三者互不关联 |
| `assets/yarn-filter-switch.css` | 首页按材质 / 粗细的圆形照片卡与标签页 |
| `assets/yarn-cards.css` / `assets/yarn-collection.css` | 商品、内容和出口卡家族；1200px 目录轴与筛选布局 |
| `assets/yarn-product-context.css` / `assets/yarn-project-reading.css` | 原生购买区、商品独立规格区与单列内容阅读 |
| `sections/yarn-line-contact.liquid` | 紧凑帮助条消费容器/色彩/圆角角色，保留非紧凑历史变体 |

颜色的唯一来源是 `design/tokens/colors.json`，`npm run tokens` 生成 `yarn-design-tokens.css` 的颜色段（`BEGIN/END generated colors` 之间，勿手改）、`settings_data.json` 配色方案和 `DESIGN.md` 前言 `colors`。页面只引用语义角色，角色表与规则见 `DESIGN.md` Colors。`--yarn-action` 用于可点击文字，`--yarn-decor-thread` 只用于插画连线；`--yarn-cta-bg` 是奶油主按钮，`--yarn-action-subtle-bg` 是导航选中、帮助和页脚的浅色面；焦点为 `--yarn-focus`，与 hover 分开。

Issue #65 删除了无模板使用的 `yarn-purpose-grid` / `yarn-seasonal-feature` / `yarn-shopping-paths`；保留的 `yarn-project-library` / `yarn-project-discovery` / `yarn-starter-project`（作品库等近期范围）已改用角色，启用前仍需核对三语文案与构图。

## 下一页面的用法

1. 先确定页面职责和对应 surface brief，选择所需的现有角色；不复制首页串联插画或四分类构图。
2. 页面容器按 `width: min(var(--yarn-content-max), calc(100% - 2 * var(--yarn-gutter)))` 对齐，内容阅读宽度可另行收窄。Hero 艺术画布的定位与宽度仍属于首页。
3. 页面样式直接消费 token；只有同一交互意图真实重复时才扩展 `yarn-foundation.css` 的作用范围，不在全局覆盖全部 `.button`、`input` 或 `.page-width`。
4. 沿用 Shopify 原生表单语义、标签、错误与成功状态。新输入框在手机至少保持 16px，交互目标至少 44px，键盘焦点不得被容器截断。
5. 新增共享 token 前检查现有角色；只能在 token 文件定义。更新实际使用说明和适用截图，不能只修改规范而未接入组件。

## Shopify 编辑边界

导航文字与目标继续来自 Navigation 菜单，菜单标题与每个菜单项的日/中/英译文在 Shopify Translate & Adapt 对应菜单资源维护；桌面、手机菜单和页面 section 必须显示同一整页语言，不能在 Liquid 写死英文或用另一份硬编码菜单遮住未翻译内容。Logo 沿用全局上传设置，未上传时使用用户提供的 hitoami 字标。帮助文案/链接来自原 Section setting。页脚订阅标题、显示开关、Block、语言/国家、政策与付款图标仍由原设置及 Shopify 数据决定。

页脚订阅仍使用 `form 'customer'`、`contact[email]` 和 `newsletter` tag；不增加营销承诺，不替换后端处理。本轮复核输入、验证和焦点，不发送真实订阅。隐藏订阅时不应渲染输入表单；未来添加运营 block 时仍使用原有 schema。

## 验证与回滚

`npm run verify` 包含两组系统边界检查：token 必须先于旧原型样式加载；`tests/yarn-color-system.test.cjs` 覆盖所有 yarn 样式与引用 `--yarn-*` 的模板，检查颜色字面量、未定义引用、生成物同步、对比度、未使用角色与近似色。它防止单一来源再次分叉，不替代浏览器视觉复核。

导航与页脚在其他页面共享生效；本次对作品详情和联系页做路径与无横向溢出的抽查，不宣称其他页面正文已完成视觉统一。回滚采用撤回本 PR 或重新选择原未变更主题；未发布预览不等于生产发布授权。

## Issue #55 当前接入

商品家族消费 `text-heading`、`accent`、`border-card`、10px card radius 与 1200px commerce max；卡片标题/规格/价格为 16/14/21px。构图与数据回退见 [当前 surface brief](approved/55-visual-fidelity.md)。

首页出口卡未选择图片时使用当前集合第一件商品主图；内容卡链接指向 `yarn_project` 时可使用其封面，运营选择的图片优先。作品正文缺失时只读取已有关联 Kit 的介绍和步骤，不创建另一份内容真值。三语运营文案仍由 Section setting 与 Shopify 对应资源维护。

## 首屏（2026-09-28 用户选定）

首页首屏由 `sections/hitoami-hero.liquid` 承担：整幅场景图，标题、说明与文字链（#167 起不再是按钮）压在左侧留白处，底部不放切换控件（2026-11-14 去掉 #274 的名字胶囊），每 6 秒自动交叉淡化到下一张，同时支持滑动与方向键。每张幻灯片可上传桌面 / 手机图、设文字深浅与图片焦点，三语文案与按钮链接在编辑器维护；未上传时用内置三张氛围图。底边是一道奶白波浪。它作为首页第一个 section 时，页头叠在图上并用 80% 暖白磨砂底保证菜单与图标可读；布局、Logo 尺寸与图标和其他页面一致（2026-10-17 用户要求，#131），首页仍隐藏公告条。桌面吸顶动画见 `DESIGN.md` 导航。它与导览条互不关联：切换幻灯片不影响导览条，导览条也不控制幻灯片。来源见 [方案 C 视觉稿](approved/home-scheme-c.source.md)。

首屏的内置素材与桌面缩放规则沿用 #110（#274 起毛线、作品用线、本季主推三组换成窗边系列照，桌面贴右显示整张 3:2 图、左缘渐隐进页面底色：横图原生 1536×1024、手机竖图 900×1350 单独构图，来源见 [#274 首屏](approved/274-hero-window.source.md) 与各图 `.source.json`；成品组仍可在编辑器选用）。原 #110 横幅原生 1672×941，桌面产品场景最大 1440px 居中、Hero 620–880px，后方共用窗帘和阳光底图；运营自选图走 Shopify responsive srcset（最高 3840px），不叠加内置窗边素材。素材来源见 [#110 首页素材](approved/110-home-assets.md)。#110 的单一 section（轮播、猫与分类联动）已按 #93 拆开，不再使用。

## 首页 1a（2026-10-03 用户确认，#126；信息架构沿用方案 C #93）

模块顺序：首屏手作小屋轮播 → 导览条（四个品类入口，小猫动画不变）→ 品牌介绍 → 挑毛线 → 按作品图选 → 新手友好编织包 → 店铺精选成品 → 帮助条。优惠区块在模板里停用（1a 不含，编辑器可重新打开）。每块是独立 section，顺序与开关在主题编辑器调整；首页主推位仍待 #50 决策。构图见 [Claude Design 1a](approved/126-home-1a.source.md)，早期方案见 [方案 C 视觉稿](approved/home-scheme-c.source.md)。

| 模块 | Section | 数据与显示规则 |
| --- | --- | --- |
| 品类入口 + 新手入口 | `yarn-guide-strip` | 节点为 block（图标、链接、三语标题与说明）；新手入口的标题和链接都填写才显示（用户 2026-09-28 决定首页不放，模板里链接留空）。桌面挂线像晾衣绳：两端钉在上一个 section 的底边（伸入 20px），两个钉点以页面中线对称（比内容区边缘各外伸至多 96px），两端垂下同样形状的弯，左侧多出的一段平缓绳子，小猫睡在左侧弯里；悬停入口时小猫醒来沿绳走过去。手机端挂线仍在节点上方、无小猫 |
| 品牌介绍 | `hitoami-story` | 居中的品牌标语与品牌故事，取自线上首页，三语在编辑器维护；两项都为空时不渲染。桌面小标题「关于品牌」另设三语设置 |
| 限时折扣 | `yarn-picks`，显示方式「优惠」 | 读自动集合 `sale`（原价不为空）并二次校验 `compare_at_price > price`，按折扣比例从大到小；卡片封面优先展示商品实拍主图（`yarn.card_image` / `product.featured_image`），仅无商品主图时回退到折扣色号图，价格/原价/链接仍指向目标折扣色号；首页开启 `hide_sold_out_sale` 且关闭 `show_empty`，没有有货可买的折扣商品时整块自动隐藏 |
| 本店精选毛线 | `yarn-picks`，显示方式「按集合顺序」 | 读隐藏手动集合 `home-featured`（`seo.hidden = 1`），按集合手动排序，桌面 8 款、手机 4 款；「查看全部」指向 `yarn` 集合 |
| 新手推荐 | `yarn-picks`，显示方式「新手友好」 | 读隐藏手动集合 `beginner-picks`（`seo.hidden = 1`），桌面 8 款、手机 4 款，卡片带「新手友好」徽章与正常规格行；「查看全部」打开目录的新手筛选 |
| 顾客评论 | `yarn-home-reviews` | 评论应用（计划 Judge.me）的应用区块放在这里；未添加应用区块且 `show_empty` 关闭时整块在店面自动隐藏（仅在主题编辑器提示），不放示意或编造的评价 |
| 用我们的毛线可以织 | `yarn-project-picks` | 只展示通过 `yarn-kit-visible` 的真实材料包作品，桌面 8 款、手机 4 款；首页合并新手三步指引（#180，用户 2026-10-17 批准 [Figma 方案 C](https://www.figma.com/design/xBdWJgV7u4hO50MpcLcfB2?node-id=3-3)）。副标题与三步标签为三语 Section setting，当前语言留空隐藏；照片角、毛线团数行、教程行对应显示 1 / 2 / 3，缺行不出编号。手机 220px 横滑卡、12px 间距、照片 220:250；编号复用 `cta-bg` / `action`。仍点卡进作品页选色购买；桌面按同日批准的 [1440 方案 C](https://www.figma.com/design/xBdWJgV7u4hO50MpcLcfB2?node-id=7-3)：1200px 内容轴，32px 衬线标题、16px 副标题与右侧「查看全部」底部对齐；胶囊含三语 `step_N_note` 短说明（可空），以 48px 静态 `decor-thread` 装饰虚线连接，手机隐藏说明和连线；四列作品、24px 间距、282:350 照片、12px 圆角、20px 卡片编号，无横滑 |
| 新手友好编织包（停用） | `yarn-picks`，显示方式「按集合顺序」 | 已停用；保留在模板中按集合顺序展示 |
| 店铺精选成品 | `yarn-picks` | `finished-goods` 集合，桌面 8 件 4 列、手机 4 件 |
| 帮助条 | `yarn-line-contact`（紧凑） | 标题 / 链接文字 / 桌面说明三语在区块设置维护；未配置 LINE 链接时链接到联系页 |
| 按材质 / 粗细（停用） | `yarn-filter-switch` | 从毛线集合商品的 `yarn.material` / `yarn.weight` 收集实际取值；没有取值的维度不渲染。链接带 `filter.p.m.<字段>` 参数，需在 Search & Discovery 为同一字段开启筛选。取值 block 决定顺序、照片与三语参考针号，没上传照片时用第一件带该取值的商品主图 |

导航的 SALE 胶囊由链接目标决定：顶层菜单项指向 handle 为 `sale` 的集合时显示爪子粉底，不按文字判断。原毛线 / 编织包 / 工具精选从首页移除（毛线由品类入口与材质 / 粗细承接，编织包由新手友好编织包承接，工具由品类入口承接）；内容精选 section 保留但不在首页使用。

## #131 当前手机接入（2026-10-15）

当前手机构图以 [获批手机稿及来源](approved/131-mobile.source.md) 为准，替换上文 #126 的首页顺序与「手机无小猫」规则。用户同日明确要求保留线上 Hero：手机和桌面均继续使用手作小屋整幅场景、文案叠图、透明页头与波浪底边，沿用三张场景手动切换；本 Issue 不显示首屏购买按钮。`catalog_layout` 仅加载首屏以下的手机布局，不得覆盖 Hero。用户随后提供桌面缺失截图并要求对齐同一参考：桌面分类恢复五个圆图，去掉小猫下方的装饰线；FAQ 为标题与问题两列；独立新手指引已由 #180 合并进作品卡区。商品区和本季区仍需真实数据接入，整页尚未验收。

品牌介绍可使用 `hitoami-brand-knitting-cat-768.webp` / `-1536.webp` 氛围图（#189 由原 2.6 MB PNG 转换），上传图优先；生成提示词和适用范围记录在 `hitoami-brand-knitting-cat-1536.webp.source.json`，不作为真实人物或商品证据。本季封面复用油画圈圈原图，未核实选品时不声称有固定款数。

品牌区的 LINE 入口桌面与手机共用一行（#292，用户 2026-10-31 选定 [Figma 方案 A](https://www.figma.com/design/dgYI1k4yzVLB1qCcSTA07C)，两端都不要箭头；手机沿用 [#196 方案 A](approved/196-line-mobile-a.source.md) 的分隔线与图标）：图标 + 添加好友 + `line_text` 说明。桌面右侧直接显示二维码与「手机扫码添加」（Theme locales `accessibility.scan_line_qr`），手机用原生 `details` 展开。复用品牌 Section 的 `line_link` / `line_qr`；没有链接时继续显示联系页回退卡片。随主题提供的二维码只对用户给出的对应账号链接生效，更换链接须同时上传对应二维码。

首页只保留桌面底边的滚动进度小猫（`yarn-scroll-cat`，#151）；毛线分类区的可互动小猫已删除（用户 2026-10-17 决定）。分类仍引用 `yarn_entry` 与 Shopify 商品字段，参考图可在 block 选择本轮原表实物图。毛线资料区 `yarn-catalog` 只渲染运营明确选择的已核实 Product，没有配置时给出整理提示。`yarn-home-guide` 的首页 `guide` 实例停用，`faq` 实例继续以三语 block 承载常见问题。

材料包公开条件以 `knit_kit` 实际数据为准（公开状态、封面、毛线 Variant/团数及页内视频教程）；当前路径不使用内部样例开关。视频教程在材料包网页内直接观看，无需在购物车领取。价格与可售性继续取 Shopify，不随作品公开状态复制。商品页、卡片和材料包的零价状态显示「暂未开售」；整份材料缺项时阻止加购，可逐项购买其他可售材料。

## #140 首页桌面（2026-10-16）

桌面按 [首页 v2 来源](approved/140-home-v2.source.md) 实现，规格见 `DESIGN.md`「当前首页桌面」。样式仍在各 section 自己的样式文件与 `yarn-home-mobile.css`（随 `catalog_layout` 加载）里：≥750px 改字号与配色，≥990px 改分栏，手机规则不动。`yarn-catalog` 的「查看全部 →」移到标题行，说明留空时不渲染；`yarn-home-guide` 新增三语小标题、说明，常见问题模式另有 LINE 求助卡（未填链接时指向联系页）、首条默认展开与「查看全部问题」链接。`yarn-picks` 新增「占位卡数」：集合为空且大于 0 时显示「准备中」占位卡，首页成品区设为 5。

## 首页细节（2026-10-30 用户在御书房准奏）

- **分区节奏（#265）**：挑毛线、本季主推、常见问题三块为 `bg-warm` 整宽底，品牌介绍、毛线、作品、成品为页面奶白；每块上下留白手机 48px、桌面 80px（加在 section 外层，内部不再各自留白）。各块标题统一为陶土小眉题（13px 粗体）+ 衬线标题（手机 24px / 桌面 32px）。眉题来自 Theme locales `yarn_project.eyebrow_*`（毛线目录 / 本季 / 作品 / 成品），品牌、挑毛线、常见问题沿用各自 section 设置里的眉题。
- **首页商品区卡片数（#263，2026-12-16 统一）**：毛线（本店精选、新手推荐）、材料包、手工成品四个区块统一为桌面 8 张、手机 4 张；毛线卡片与毛线目录同一套（照片铺满、不放「毛线」小标签、色数并进规格行）。
- **成品区（#264）**：集合为空时显示一张「准备中」预告卡（品牌织毛线小猫图 + 一句话 + 官方 LINE 链接），不再画灰色占位框；有商品后自动显示商品卡。

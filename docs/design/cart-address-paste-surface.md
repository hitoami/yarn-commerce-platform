# 购物车日本地址智能粘贴与预填 — UI/UX 重设计简报

模式：Operate。让复制了整段日本地址的顾客（包括日常复购与送礼场景），在购物车里粘贴一次即可自动拆分 8 项日本收货字段，点击「结账」后自动填入 Shopify Checkout，不破坏 `hitoami` 暖纸手作风格与常驻结账体验。

## 1. 背景与已验证的技术边界

- **平台约束**：当前店铺为标准版 Shopify（非 Plus，`shopifyPlus: false`），无法直接向托管 Checkout 页面插入自定义组件或 JS。
- **线上已跑通链路（PR #464，已随 PR #466 上线）**：
  - 方案 A（Shopify 原生 Shop Pay / Apple Pay / Google Pay + 7 位邮编自动联想）已在生产默认生效。
  - 方案 B（浏览器本地解析日本地址 → 跳 `/{locale}/checkout?checkout[shipping_address][...]`）已实测在日文 `/ja-jp/checkout`、中文 `/zh-jp/checkout`、英文 `/en-jp/checkout` 全字段预填通过，0 后端成本。

### 当前实现文件索引

| 文件 | 职责 |
| --- | --- |
| `assets/yarn-address-paste.js` | 本地日本地址解析器、`/cart.js` token 绑定、结账拦截与 `updates`/`note` 同步、bfcache 恢复 |
| `snippets/yarn-cart-address-paste.liquid` | 地址粘贴组件模板（当前同时被抽屉与购物车页引用） |
| `snippets/cart-drawer.liquid` | 购物车抽屉挂载点（当前放于 `.drawer__footer` 结账按钮上方） |
| `sections/main-cart-footer.liquid` | 桌面 `/cart` 挂载点（当前放于右侧吸顶结算卡结账按钮上方） |
| `assets/yarn-cart.css` | 组件样式（含抽屉展开时的 `:has(.yarn-addr-paste[open])` 整屉滚动补丁） |
| `locales/ja.json` / `zh-CN.json` / `en.default.json` | `yarn_cart.addr_*` 三语文案键 |
| `tests/yarn-address-paste.test.cjs` | 13 组正反例解析、竞态、路径与接线单测 |

## 2. 现有 UI/UX 问题诊断（Gemini + Claude Opus 5.5 合流结论）

对照线上 `390×844` 手机抽屉与 `1440×900` 桌面 `/cart` 实机截图及 `DESIGN.md`：

1. **位置放错（最根本问题）**：现有购物车规律是「**结账区只管合计与付钱，辅助提醒与帮手放内容区**」。把约 700px 高的表单塞进 `drawer__footer` 与桌面 400px 吸顶结算卡后，手机端合计被挤出首屏、抽屉常驻底部失效，桌面吸顶卡被撑高导致结账按钮落出首屏。
2. **手机抽屉内边距被 Dawn 样式覆盖**：线上 390px 抽屉折叠标题左内边距被覆盖为 `0`，「粘」字紧贴左边框。
3. **卡片多层嵌套（框套框）**：桌面 `/cart` 右侧出现「白底结算卡 → 黄边折叠卡 → 黄底状态条 → 分隔线 → 8 个描边输入框」4 层嵌套，违背 `DESIGN.md`「深度靠浅面差和细线」。
4. **按钮层级冲突且操作冗余**：
   - 「一键粘贴」使用奶油黄实心，与 A1 全站陶土主按钮体系冲突（奶油黄只给商品卡加购圆钮、提示面、材料包标签）。
   - 粘贴事件已自动触发识别，旁边的「智能识别」按钮冗余。
5. **信息重复与后台表感**：识别后原文框、「已识别 8 项」提示、8 个白框输入框同时堆叠；12px 标签密集，缺少手绘配送插画（`assets/hitoami-spot-delivery.webp`）与店员口吻的暖纸手作温度；收起后仅显示模糊的「已就绪」，看不到寄送目的地。

## 3. 重设计共同交互原则（3 套方案共用）

- **单步直达**：去掉「智能识别」按钮，粘贴即自动识别（保留轻文字链「从剪贴板粘贴」）。
- **两段式展示（核心减负）**：识别成功后，原文框原地收拢为一张 **3 行「寄到这里」快递单**（邮编 + 都道府县市区 / 番地 + 公寓楼 / 姓名 + 电话），右上方放轻文字链「修改」「换一个」；**只有用户点击「修改」才展开 8 个字段微调**。
- **严格遵守设计系统**：颜色只用 `assets/yarn-design-tokens.css` 的 `--yarn-*` 变量，字号只用 `--yarn-fs-*`，字重只用 `400`/`500`；复用现有手绘插画 `assets/hitoami-spot-delivery.webp`；不引入新主按钮色（只用陶土胶囊与 `action` 文字链）。

## 4. 已拍板方案：方案 C（挪进内容区「寄送」暖纸卡，2026-12-15 确认）

- **Figma 定稿**：[hitoami · 购物车与结账一致性 & 分人群 UX Flow](https://www.figma.com/design/aZm3wbVWNioVnpxm3relqN)（4 页：分人群 UX Flow、手机 390 四态、桌面 `/cart` 1440 修复稿、结账页落地对比；历史 PR #469 稿见 `eQ9vixeYvVaRx7jr8EeI2C`）。
- **位置**：
  - 手机抽屉：放入 `cart-drawer-items` 滚动区内（`yarn-cart-addons` 之后），恢复 `.drawer__footer` 常驻底部，删除 `yarn-cart.css` 中的整屉滚动补丁。
  - 桌面 `/cart`：放入左栏 `main-cart-items` 商品表卡片下方，右侧 400px 结算卡保持纯净（移除额外快捷支付按钮，补锁图标与底部信任行）。
- **默认单行收起与 Shop Pay 分流（2026-12-16 确认）**：
  - **未登录 / 无默认地址时也默认收起为单行暖纸轻入口**（`collapsed` 态，带 40px 配送小车插画 +「展开」按钮），避免打扰 Shop Pay 熟客，也避免抽屉首屏被截断半行。
  - **未粘贴地址**：点「结账」走正常 `/checkout`，Shop Pay 熟客继续无缝一键付款。
  - **主动粘贴有效日本地址**：点「结账」自动附带 `skip_shop_pay=true` + `checkout[shipping_address][...]`，绕过 Shop Pay 旧地址（含海外地址）拦截，直接落入暖纸品牌标准结账页并自动填好 8 字段。
- **视觉与形态**：
  - 沿用 `yarn-cart-kit` 同款卡片语言（`--yarn-bg-band` 淡陶土底、无外边线、左侧 40px 奶油圆底 `hitoami-spot-delivery.webp` 插画）。
  - 去掉「智能识别」按钮，保留轻文字链「从剪贴板粘贴」；粘贴或失焦即自动解析。
  - 识别成功后原文框原地收拢为 `--yarn-bg-surface` 白底 **3 行「寄到这里」快递单**（邮编+都道府县市区 / 番地+楼名 / 姓名+电话），带 `已识别 N 项` 浅灰绿胶囊与「修改」「换一个」操作链。
  - 点击「修改」展开 8 字段微调：**输入框高度统一为 `44px`（`--yarn-touch`）**、`16px` 字号防 iOS 缩放；手机端首两行双列其余通栏，桌面端宽裕双列，底部「收起为快递单」描边陶土胶囊。
- **结账区轻联动**：地址就绪后，仅在底部陶土「结账」按钮下方显示一行 `--yarn-fs-12` 轻提示「✓ 结账时自动填入：东京都涩谷区… · 李华」，点击可平滑滚回内容区地址卡核对。
- **已登录且有账户默认地址（`customer.default_address`）的老客处理**：
  - 默认收起为单行暖纸轻提示卡（显示「将使用账户默认地址」及省市区摘要 + 右侧「寄到其他地址」按钮），避免打扰复购老客。
  - 若老客主动点开「寄到其他地址」并粘贴新地址，则在就绪态与微调态底部给出克制诚实的核对提示（`已登录账户时，结账页可能优先显示默认地址，付款前请核对收货地址。`），兜底标准版 Shopify 登录态地址优先级。

## 5. 重设计必须保留的技术不变量

重做 UI / DOM 结构时，不得破坏以下已在 PR #464 经两轮对抗评审验证的行为：

1. **解析引擎复用**：保留 `assets/yarn-address-paste.js` 全部纯解析函数与 13 组单元测试（`tests/yarn-address-paste.test.cjs`）。
2. **`/cart.js` Token 绑定**：地址与当前 `/cart.js` 的 `cart.token` 绑定存于 `sessionStorage`；普通未用用户首页/列表页 0 额外请求；空车或换单后自动失效。
3. **300ms 防抖同步与按行键更新**：点击结账前按 `data-quantity-line-key` 同步 `updates` 与 `note`（含清空备注）到 `/cart/update.js`，失败用 `requestSubmit(checkoutBtn)` 回退。
4. **bfcache 返回恢复**：通过 `pagehide` / `pageshow` 恢复本次禁用的结账按钮，且不得误启空车禁用按钮。
5. **三语完整性**：新增或修改文案键通过 `node scripts/locale-add.cjs yarn_cart ...` 同步 `ja` / `zh-CN` / `en`，占位符用 `[count]`（不用 `{{ count }}`）。

## 6. 验收标准

- `npm run verify` 全绿（Theme Check 主题 0 告警 + `npm test` 全部通过）。
- 手机 `390×844` 与桌面 `1440×900` 核对五态（已登录默认收起 / 未填 / 粘贴 / 快递单确认 / 44px 微调），无横向溢出、抽屉常驻结账区不被挤飞、三语无泄漏。
- 真机 iOS Safari 核对「从剪贴板粘贴」授权弹窗、登录态结账页默认地址优先级及侧滑返回结账按钮状态。

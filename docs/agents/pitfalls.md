# 常见坑

动 Theme、发布或做每日提案前扫一遍。能改成脚本或检查的已经改了（见各条括号），这里只留必须靠人记住的。新踩到的坑：先想能不能改脚本 / 加检查，不能才加一行到这里。

## 授权与会话

- **发布要明确授权**：只有锦晨在对话里「准奏」（御书房按钮或「要 #N」）或直接说「发布」才算。「原型 OK，但……」是批原型，不是批发布。**不要假定工具或分支规则会自动替你拦下合并 `production` 或执行发布**（当前权限与门禁边界见 `SECURITY.md`）；拿不准就停在 PR，先问清楚再合并或发布。
- **开不了新会话**：远程控制下 `start_session` 会被拒，御书房消息里「开新会话」的要求就在当前会话做，不要停下等。
- **多 worktree 各自装依赖**：按 `AGENTS.md` 可以另开 worktree（每个会话只写本工作区）；新 worktree 自己跑 `npm ci`，不要用符号链接共享 `node_modules`，删 worktree 前不要删共享目录。
- **新 worktree 直接跑 `npm run admin`**：`scripts/shopify-admin.cjs` 的 `loadEnv()` 已自动按「环境变量 / `SHOPIFY_ENV_FILE` → 当前 worktree `.env` → 主仓库根目录 `.env` → `~/.config/hitoami/shopify.env`」顺序加载凭证；只要主仓库根目录已放好 `.env`（权限 `600`），新会话直接执行只读查询 / dry-run 即可，不必再手工找或复制 `.env`（`--write` 仍须先列清单并获当次批准）。

## 发布

- **后台改动会挡住发布**：`scripts/release.sh` 发现线上 `config` / `templates` / `sections` 的 JSON 和 production 历史上任何版本都对不上（= 有人在 Shopify 后台改过）就停，先把这些文件并回仓库。本次发布自己改的模板（线上仍是上次发布的样子）会放行并列出来。
- **发布要几分钟**：别用 `| tail` 等结果；脚本开头会打印完整日志路径（`~/.cache/hitoami-release-*.log`），看它判断进度。
- 主题名最多 50 个字符（脚本会提前拦下）。

## 文案与语言

- **新文案键要进三语语言文件**（Theme Check MatchingTranslations）：用 `node scripts/locale-add.cjs <命名空间> <keys.json>`，日 / 中 / 英三份都要提供。不要用 JSON 重写整份文件，会打乱键顺序。
- **`| t` 的输出已转义 HTML**：`>` 会变成 `&gt;`。要给 JS 用，就从页面上已渲染的元素读文字，不要再 `| json` 塞进 data 属性。
- **商品规格与字段按语言呈现**：商品卡规格由 `yarn.ball_weight_g` 与 `yarn.ball_length_m` 按当前语言拼装（旧 `yarn.spec_line` 已淘汰，见 `docs/design/yarn-taxonomy.md`）；解析或匹配含多语值的叙事字段时，日 / 中 / 英三种格式都要兼容。
- 按语言切换文案只能走 `yarn-setting-text` snippet 或 `| t`（有检查）。

## 样式与检查

- 颜色只用 `yarn-design-tokens.css` 的变量；CSS 注释里写 `Issue 243`，不要写 `#243`（会被当成颜色值）。
- **禁止裸箭头链接/按钮**：所有「查看全部 / 跳转引导」文字链统一用 `{% render 'yarn-all-arrow' %}`（行内/页脚传 `size: 'sm'`，样式由 `assets/yarn-foundation.css` 统一管），禁止在 Liquid 模板或 `locales/*.json` 里写裸 `→` / `↗` 或裸 `icon-arrow.svg` 文字链；胶囊按钮内不加字符箭头（`tests/yarn-home-view-all.test.cjs` 自动拦截）。
- 页头 schema 只能有一个 `link_list` 设置。

## 自查与截图

- **PR / 发布前验证优先用预览主题**：用 PR 预览评论里或 `shopify theme list` 中 `PR-<n>` 的主题 ID，跑 `npm run proof -- --preview <id>`，或用浏览器工具直接打开 `https://hitoami.com/?preview_theme_id=<id>`。不要对 `shopify theme dev` 做大量自动化请求（易触发 Cloudflare 429 挑战）；浏览器预览工具截图前标签页须可见（`open: true`）；遇 Cloudflare 挑战立即停止、不绕过。
- `npm run proof` 的用法和坑见 `docs/agents/visual-review.md`。
- **万一要自己写浏览器脚本**：设语言（Playwright `browser.newContext({ locale: 'ja-JP' | 'zh-CN' })`，无头浏览器默认英文；且线上 `/zh`、`/en` 会 302 跳到日文 `/ja-jp`，须直接访问 `/ja-jp`、`/zh-jp`、`/en-jp`），并忽略 shop.app、shopifycloud 这类平台报错。
- **iOS 问题要在 iOS 模拟器里验，Playwright WebKit 不算**：iPhone 上所有浏览器（含 Chrome）都是 iOS WebKit。横向滚动容器（`overflow-x: auto`）里的 `position: fixed` 弹层在 iOS 上会被裁剪，Playwright 的 WebKit 和 Chromium 都复现不了（#410）。直接跑仓库内置的 iOS 模拟器复现脚本：`npm run ios:repro -- --preview <theme_id>`（或 `--url https://hitoami.com/zh-jp`、`--eval-file <探针脚本>`，脚本见 `scripts/ios-sim-repro.cjs`）。它会自动拉起可用 iPhone 模拟器、开启 `RemoteAutomationEnabled`、通过 `safaridriver` 运行真实 iOS WebKit 会话并用 `xcrun simctl io screenshot` 输出截图与 `.proof/ios-sim/report.json`，跑完自动关闭自启模拟器。注意：WebDriver 的元素点击在 iOS 上易变成长按选字，探针内优先用脚本 `el.click()`；被裁剪的弹层 DOM 检查和 `elementFromPoint` 仍可能通过，必须看截图；且 `safaridriver` 自动化模式会抑制系统软键盘弹出，涉及真实软键盘打字的场景仍需真机补看一眼。
- **截图前确认预览已同步**：`shopify theme dev` 的日志出现这个文件的 `Synced » update <文件>` 才截，否则截到旧样式。
- **看截图省 token**：多张缩小拼成一张看，只放大可疑处。
- 本地预览（`shopify theme dev`）的语言路径是日 `/ja`、中 `/`、英 `/en`；线上日本主市场（`--live` / `--preview`）为日 `/ja-jp`、中 `/zh-jp`、英 `/en-jp`（以 `scripts/proof.config.cjs` 为准）。本地预览不一定同步模板 JSON 的改动。
- **改版现有页面或出 Figma 方案前必须先对齐线上基线**：第一步先 `git fetch` 确认本地与 `origin/main` 同步、抓当前线上/本地 1440 与 390 实机截图，并通读对应 CSS/Liquid；严格沿用现有 Header、字族、CTA 样式与区块高度，未经要求绝不自行发明眉标、新按钮或新控件。

## 交付说明

- **依赖商品数据的功能要报覆盖率**：如手感地图「41 / 60 款有米数」，并列出缺数据的商品或数量，写进 Issue 交给运营补。
- **PR 写明没验的项**：除了做过的检查，也写清这次没验的——真机、Safari、无障碍（键盘 / 读屏 / 减少动态）、性能、主题编辑器里能否修改。没写就等于默认验过。

## 御书房插件

- 插件源码在 `tools/zouzhe/`，仓库根目录的 `.claude-plugin/marketplace.json` 把它列为插件。每台电脑装一次（见 `tools/zouzhe/README.md`），之后每个新会话都有 `/zouzhe`。改了插件要提交、推送，各自 `claude plugin update zouzhe` 后生效。
- 面板跟随 app 的深浅主题：不要写死浅色底，原生按钮和输入框在深色主题下是浅色字，放在浅底上看不见。
- `claude plugin test` 只检查结构，看不到真实配色和悬停效果：改了面板样子，第一次载入后请锦晨截图确认。
- 手机（远程控制）上没有鼠标悬停：关键操作不能只放在悬停里，展阅页要能做全部操作。

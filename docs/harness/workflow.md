# Codex, GitHub, Slack and Shopify workflow

## Tool boundaries

| Tool | Responsibility |
| --- | --- |
| Slack | 讨论、需求入口、链接和快速反馈 |
| GitHub Issue | 持久的目标、范围、验收标准和 owner |
| Codex | 代码与文档实现、检查、预览准备和 PR |
| Claude Code / Orca | 协调、规格、脚本、测试与派工；派工规则见 `.agents/skills/dispatch/SKILL.md` |
| GitHub PR | 变更审查、验证证据和发布记录 |
| Shopify unpublished theme | 每个 PR 的代码预览、集成预览和人工验收 |
| Shopify published theme | 线上商店，只接收已批准发布 |

Slack 不保存唯一份决策或验收标准。任何要求 Codex 实现的内容，先转成 GitHub Issue，或在 Codex 任务中明确指向 Issue。

## Delivery flow

```mermaid
flowchart LR
    Slack[Slack 讨论] --> Issue[GitHub Issue]
    Issue --> Branch[codex/* branch]
    Branch --> PR[Pull Request]
    PR --> CI[Theme Check]
    CI --> PRPreview[PR unpublished preview]
    PRPreview --> Review[review + human acceptance]
    Review --> Main[merge to main]
    Main --> Preview[Shopify unpublished preview]
    Preview --> QA[human acceptance]
    QA --> Release[main to production PR]
    Release --> Approval[release owner approval]
    Approval --> Live[merge, push new theme, publish]
```

## Branches

- `main`：日常集成分支，目标是连接未发布 Shopify Theme。
- `production`：已批准上线的代码；**没有连接线上主题**，合并后网站不会变化。
- `codex/<issue>-<slug>`：每个 Issue 一个短期分支。

## 上线步骤

每次上线都需要当次明确的人工批准（见 `AGENTS.md` 生产安全）。

1. 开 `main` → `production` 的 PR 并合并。
2. 运行 `scripts/release.sh "<内容> (PR-<编号>)"`（先用 `--check` 只比对）。脚本会：
   - 拉取线上主题的设置文件，按 JSON 内容与 `production` 比对：和 `production` 历史上任何版本都对不上的才算后台改动，有就停下，先并回仓库；只是本次发布要改的文件会放行并列出来；
   - 把 `production` 推到上一份 release 主题（两份轮流覆盖，主题数不增长），改名为 `hitoami release <日期> <内容> (PR-<编号>)`；
   - 发布并确认它是 live。
3. 在线上地址跑 `node scripts/proof.cjs --live`（设置 `PROOF_BASE_URL`），在对应 Issue 记下新主题名称、ID 和回滚方式。

回滚：在 Shopify 后台重新发布上一版 release 主题。

## Issue readiness

一个 Issue 只有在以下内容齐备时才进入实现：

- 用户或商业目标。
- 明确的包含范围和排除范围。
- 可观察的验收标准。
- 影响的页面、语言和设备。
- 是否涉及生产数据、真实交易或新权限。

## 交接与保留

资料保留以 `AGENTS.md` 为准。新会话从当前 Issue、目标文件和相关权威文档恢复，不阅读过程目录来重建讨论。决定修改到对应产品 / 领域 / 架构 / 设计文档；Issue 仅维护范围、状态与待解决问题，不建立并行 tracker。

PR 简记对应 Issue、最终行为、实际检查及结果、适用设备 / 语言、独立评审结论（如有）、未解决项和回滚方式。纯文档变更标明不适用的 UI 检查，无需生成截图或过程报告。

不把聊天、逐轮 QA、候选稿、检测输出与执行日志转存到仓库或 Issue / PR 附件。获批方向链接到 surface brief；必要的批准视觉与素材来源按 `AGENTS.md` 保留。提交前检查暂存 diff，不用 `git add -f` 绕过过程文件忽略规则。现存历史资料仅在追溯特定决定 / 来源时读取，迁出唯一有效结论后再清理。

## Slack activation gate

只在以下流程已经从头到尾成功跑通一次后，再把 Slack `@Codex` 作为日常入口：

1. GitHub Repo 、Issue 模板和 PR 模板可用。
2. Codex 能从 Issue 创建分支并提交 PR。
3. CI 可运行 Theme Check。
4. 每个同仓库 PR 可自动创建或更新独立的未发布 Shopify Theme，并在 PR 中显示预览链接。
5. 人工能根据验收标准通过或拒绝发布。

## PR preview safety

- PR 预览只处理同仓库分支；来自 fork 的 PR 不接收 Theme Access Secret，也不会自动部署。
- 每个 PR 使用固定名称 `PR-<number>` 的未发布主题，后续提交原地更新，避免耗尽 Shopify 主题数量上限。
- PR 关闭后自动删除对应的未发布主题。
- 自动化不使用 `--live`、`--publish` 或 `--allow-live`，不得修改线上主题。
- 仓库改名或转移后，重跑（rerun）之前的运行会被跳过：旧事件里的仓库名与当前不一致。要验证预览，推一次新提交或开一个空提交测试 PR。

## 仓库与外部连接

仓库在 GitHub 组织 `hitoami` 下：`hitoami/yarn-commerce-platform`（2026-09-26 从个人账号转入组织 `mewool-yarn`，同日组织改名为 `hitoami`，[Issue #80](https://github.com/hitoami/yarn-commerce-platform/issues/80)）。旧地址会跳转，但旧组织名一旦被他人注册，跳转就失效；新写的链接一律用新地址。

- 团队地图页：`https://hitoami.github.io/yarn-commerce-platform/`。GitHub Pages 地址跟随仓库所有者，改名 / 转移时不跳转，必须重新发给同事。
- GitHub App 按所有者安装：Codex、Claude 等要访问仓库，需装在组织 `hitoami` 上，个人账号上的安装不覆盖组织仓库。
- Shopify 主题 `yarn-commerce-platform/main` 是用 CLI 推送的普通主题，没有连接 GitHub；仓库迁移不影响它。
- 查主题列表用 `npx shopify theme list --store tutaka-54.myshopify.com --json`；`npm run admin` 的应用没有 `read_themes` 权限。
- 再次改名或转移仓库前，按以上各项逐一检查，并用一个测试 PR 验证预览。

## 浏览器操作

### 查 Shopify 后台与调用浏览器的优先级

1. **查后台结构化数据（商品 / 变体 / SKU / 库存 / 分仓 / 市场 / 翻译 / Metaobject）→ 优先用 `npm run admin`**：
   - 不依赖 Chrome、不触发 Cloudflare、Mac 锁屏或手机远程发起任务也能稳定执行。
   - `.env` 按 worktree 独立存放；按 `AGENTS.md` 规定**不得自行搜寻**其他目录凭证。当前 worktree 缺 `.env` 时直接请用户提供或授权复用已有 worktree 的路径，获授权后可用 `node --env-file=<path> scripts/shopify-admin.cjs '<query>'` 只读执行（不复制、不打印密钥）。
   - 当前应用权限不含 `read_orders`、`read_shipping`、`read_themes`：查主题用 `npx shopify theme list --store tutaka-54.myshopify.com --json`；查订单、配送费率或已装 App 才走浏览器。
2. **公开店面 / PR 预览页 → 用 `npm run proof -- --preview <id>` 或 T3 内置预览（`preview_*`）**：
   - 不占用用户日常 Chrome。
3. **需要查看用户已登录的现成 Chrome（Shopify 后台订单 / 配送 / App / 截图）**：
   - **有 `Claude in Chrome` 扩展（MCP）时**：优先直接用扩展读 DOM 与截图。
   - **无 `Claude in Chrome` 扩展时（如 T3 Code 中的 Gemini / Antigravity 或未挂载扩展的子会话）**：
     - T3 内置预览（`preview_*`）默认未登录 Shopify 后台，会跳转登录页与 hCaptcha；遇到登录/验证立即停下，不要空转或尝试绕过。
     - 若用户明确要求读本机已登录 Chrome，改用已授权的 **macOS AppleScript（`osascript`）+ 窗口截图（`screencapture -x -o -l <CGWindowNumber>`）** 路径：
       1. **先做两项前置检查**（避免盲截报错）：
          - **查屏幕是否亮着**：`ioreg -n IODisplayWrangler -r | grep -i CurrentPowerState`。若为 `0`（休眠/黑屏/锁屏），WindowServer 停止渲染，`screencapture` 必报 `could not create image from window`；此时直接告知用户亮屏解锁或改走 API，不反复重试。
          - **按窗口标题精准定位主窗口**：不要盲目假设 `window 1` 就是目标窗口（后台可能残留 `--headless=new` Chrome 抓图进程抢占 `window 1`）。用 CoreGraphics `CGWindowListCopyWindowInfo` 按窗口名（如含 `Shopify`）拿到真实的 `CGWindowNumber`，并枚举 AppleScript 全部窗口定位目标窗口。
       2. **只读、无痕操作**：在目标窗口末尾新建单个临时标签页访问只读后台页，等待页面渲染后截屏保存到本地被忽略的临时目录再用读图工具检查，**完成后立即关闭自己新建的临时标签页**。
       3. **读 DOM 文本（可选）**：Chrome 需在菜单栏开启 `显示 (View) → 开发者 (Developer) → 允许来自 Apple 事件的 JavaScript`；未开启时仅通过窗口截图读取，不强行切设置。

### 通用操作边界

- Chrome 窗口在后台时，Shopify 后台不渲染，坐标点击和键盘输入也可能无效。先请用户把窗口切到前台；填表单时可直接按元素写值。
- 登录、付款、接受条款、人机验证（hCaptcha / Cloudflare）一律由用户本人完成；代理填到这一步就停下，绝不绕过。

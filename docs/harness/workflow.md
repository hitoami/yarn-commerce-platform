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

## Shopify Admin API 凭证与 worktree 复用

所有新建的 worktree（T3 Code / Codex / Claude Code）都**无需手工复制 `.env`**，直接运行 `npm run admin` 或 `node scripts/cleanup-store-data.cjs` 即可丝滑执行。`scripts/shopify-admin.cjs` 的 `loadEnv()` 按以下固定顺序自动读取凭证（不跨未知目录盲搜）：

1. 进程环境变量（含 `node --env-file=<path>` 注入的 `SHOPIFY_STORE` / `SHOPIFY_CLIENT_ID` / `SHOPIFY_CLIENT_SECRET`）
2. `SHOPIFY_ENV_FILE` 指定的路径
3. 当前 worktree 根目录的 `.env`
4. **主仓库根目录的 `.env`**（通过 `git rev-parse --git-common-dir` 自动定位，一份放在主仓库根目录且被 `.gitignore` 忽略，所有 worktree 自动共享）
5. 用户级固定路径 `~/.config/hitoami/shopify.env`（备用）

安全红线（不可打破）：
- **只读查询与 dry-run**（如 `npm run admin -- summary`、`audit-health`、`coverage`、`cleanup-store-data.cjs <cmd>` 不带 `--write`）：在任何 worktree 里可直接运行，无需重复向用户索要 `.env`。
- **任何写入 / 变更**（带 `--write` 的命令或 GraphQL mutation）：必须先列出逐项改动清单，获得锦晨当次明确批准后再执行。
- **零泄露**：绝不提交 `.env`、绝不在终端日志 / PR / 对话中打印任何密钥值、绝不把个人本机绝对路径写进仓库代码。

## 性能与 UI 稳定性巡检规范（量化评估标准与对比仪表盘）

定期巡检（周一 96h / 周四 72h）与 PR 性能/稳定性验收统一遵循以下量化门禁与对比输出契约，禁止只给无数值的一行结论：

### 1. 性能评估标准（iPhone 14 冷缓存，并列采集过网 `encodedBodySize` 与解压 `decodedBodySize`）

| 维度 | 🟢 绿（健康） | 🟡 黄（预警/需归因） | 🔴 红（退化/需治理） |
| --- | --- | --- | --- |
| 手机冷缓存 LCP（无节流合成） | `≤ 850ms` | `851–1200ms` | `> 1200ms` |
| 视觉偏移 CLS | `≤ 0.020` | `0.021–0.100` | `> 0.100` |
| Web 字体（`.woff2` 1:1 真实过网） | `1 片 · ≤ 270KB` | `2–4 片` 或 `271–420KB` | `≥ 5 片` 或 `> 420KB` |
| 主题 JS（解压 raw / 过网 wire） | 常规 `≤ 185KB` · PDP `≤ 215KB` | 常规 `186–230KB` · PDP `216–260KB` | 超上限或单 PR 净增 `> +15KB` |
| 主题 CSS & `<main>` 阻塞链 | 常规 `≤ 290KB` · PDP `≤ 340KB` | 常规 `291–350KB` · PDP `341–430KB` | 超上限或 `<main>` 同步阻塞 `≥ 4` |

> **Wire vs Raw 口径**：文本类 JS/CSS 经 Brotli 压缩后真实过网体积仅为 `decodedBodySize` 的 14%–21%，而 `.woff2` 字体本身已压缩（1:1 过网）。`scripts/ui-patrol.cjs` 同时记录 `themeJsWireBytes` / `themeCssWireBytes` / `fontWireBytes` / `fontCssBytes`，巡检与对比必须同时看真实过网字节与解压字节。

### 2. UI 稳定性评估标准（不变量 A/B/C/D × 首次通过率 × 三语抽检）

| 维度 | 🟢 绿（稳定） | 🟡 黄（排期修复） | 🔴 红（阻断/即时告警） |
| --- | --- | --- | --- |
| 不变量 C（基础健康） | `18/18` 首试全绿（HTTP 200 · 0 破图/溢出/JS 报错） | 非致命 `console.error` 告警 | 任一项失败（`Liquid error` / 模板错不可重试洗白） |
| 不变量 A/B（交互与几何/零价） | 视口 `≥ 80%` · 变形 `≤ 1.15x` · 溢出 `≤ 2px` · 禁 `¥0` | 单次 `1–2` 项首试失败、重试通过 | 重试仍 `FAIL` 或出现 `¥0` 标价 |
| 首次通过率（FPY） | 单次 `100%` · 7 日 `≥ 98%` | 单次 `85%–99%`（`1–2` 项 Flaky） | `< 85%` 或同页连续 `≥ 2` 次 Flaky |
| 不变量 D（iOS 裁剪分层） | `D0`：原生 Top Layer 或顶层无污染 | `D2`：祖先仅含 `overflow ≠ visible` | `D1`：祖先含 `transform/filter/contain` |
| 三语混语抽检 | `12/12 PASS`（6 路径 × 中/英） | `1–2` 页轻微混语 | HTTP 异常或 `≥ 3` 页混语泄漏 |

### 3. 巡检对比仪表盘输出契约

每次定期巡检或 PR 验收交付时，必须通过内联 HTML 仪表盘（先 `html_preview` 核验 `728px` 桌面与 `390px` 手机零溢出，再 `html_render`）呈现真实数值与前后/期初期末对比，固定包含 5 个模块：

1. **顶部 4 张分级 KPI 卡**：UI 首次通过率（FPY + 重试数 + 三语）、iPhone 冷缓存 LCP（中位数与最慢页）、全站 CLS + iOS D0 状态、字体/核心脚本体积及期初期末（或修复前后）差值与 🟢/🟡/🔴 徽标。
2. **9 页真实负载与 LCP 对比图**：支持切换「真实过网 Wire」与「解压体积 Raw」，标注较窗口首份报告（或基线）的增减幅度。
3. **窗口内多轮 UI 稳定性走势图**：展示窗口内每轮 `UI Patrol` 的首试 PASS / Flaky WARN / FAIL 分布；若有异常则附根因拆解卡。
4. **窗口内 PR 资产净变化瀑布图**：按 PR 展示 JS / CSS 净增减（Raw & Gzip），点出全站常驻最大资产。
5. **量化评估标准速查表**：按「性能（5 维）/ UI 稳定性（5 维）」双页签展示绿/黄/红门槛与本次落位。

仪表盘下方正文不复述图表数据，仅补充：需优先处理的问题清单（按严重度排序，`现象 → 证据（PR/文件:行或巡检时间）→ 建议修法`）、验证边界（已验/未验项）及可执行下一步（涉及 iOS 高风险区时附建议的 `npm run ios:repro -- --live` 命令）。

## 浏览器操作

- Chrome 窗口在后台时，Shopify 后台不渲染，坐标点击和键盘输入也可能无效。先请用户把窗口切到前台；填表单时可直接按元素写值。
- 付款、接受条款、人机验证由用户本人完成；代理填到这一步就停下。

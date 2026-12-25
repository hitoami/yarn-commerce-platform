# SECURITY.md

hitoami（`hitoami/yarn-commerce-platform`）的安全边界与威胁模型。写给协作者与 AI Agent，用于区分「真正高危边界」与「日常可自治的常规开发」，既不漏防，也不为假想威胁过度设计。

## 1. 仓库可见性与禁入内容

- **以公开仓库标准自守**：本仓库当前在 GitHub 上为公开可见（即便未来转私有，历史提交与 Issue 仍可能留痕）。
- **严禁进入代码、提交、Issue 或 PR 的内容**：
  - 任何凭证与密钥（Shopify Admin Client Secret、Theme Access Token、IG Access Token、Webhook URL/Secret、`.env`）；
  - 顾客或团队成员的个人隐私数据（邮箱、电话、真实住址、订单详情）；
  - 供应商渠道、进货底价等商业敏感信息；
  - 未取得公开授权的参考图、带第三方水印的演示素材，以及本机绝对路径（写进仓库代码时）。
- `.env` 仅存本地路径（主仓库根目录 `.env`（已被 `.gitignore` 忽略）或仓库外的 `~/.config/hitoami/shopify.env`，建议权限 `600`），终端输出、PR 与对话中不得回显密钥值。

## 2. 商业与数据真值边界

- **Shopify 是唯一交易事实来源**：商品、价格、库存、购物车、结账、订单与退款一律以 Shopify 为准，主题前端与未来 Platform Service 不自建结账、不信任浏览器传入的价格或顾客身份。
- **Admin API 读写分离**：
  - 只读查询与 dry-run（如 `npm run admin -- summary`、`audit-health`、`coverage`）可在任意 worktree 执行；
  - `npm run admin` 命令行入口由 `isMutation`（`scripts/shopify-admin.cjs`）拦截未带 `--write` 的调用；其余写脚本（`cleanup-store-data.cjs`、`ig-sync-drafts.cjs`、`shopify-fonts-upload.cjs`）直接调用 `gql()` 并各自检查 `--write`；`shopify theme push/publish` 与 `scripts/prune-themes.sh`（默认即清理旧未发布主题，仅加 `--dry-run` 才预览）不经过这些脚本。以上机制**只防误触，不验证人工授权**，新增写脚本须自带 `--write` 检查，且任何实际写入前须先列出逐项变更清单并获锦晨当次明确批准。
  - 商品下架一律归档（`ARCHIVED`），不执行删除。

## 3. 发布、合并与权限现状（如实区分「硬门禁」与「约定」）

- **已有代码 / 平台级护栏**：
  - `scripts/release.sh` 发布前校验线上 JSON 是否有后台改动、验证主题名 ≤ 50 字符、重跑 `npm run verify`，并使用本机发布锁与两槽位轮替回滚；
  - PR 预览工作流（`shopify-pr-preview.yml`）仅对同仓库分支运行，拒绝 fork PR 获取 Theme Secret，且不使用 `--live` / `--publish`。
- **当前仍依赖人工纪律与外部配置收紧的边界（勿误以为系统会自动拦截）**：
  - 合并 `main` / `production` 与执行 `scripts/release.sh` 须获得锦晨当次明确批准（直接确认，或按 `.agents/skills/daily-proposal/SKILL.md` 准奏对应提案）；
  - 绝不可在文档或执行假设中把「GitHub 规则或本地权限会自动拦截」当成已验证的硬门禁，须在动手前核实当次人工授权；
  - `.github/workflows/ig-sync-drafts.yml` 在 `schedule` 定时触发时会无条件带 `--write`（未满 24 条直接以 `ACTIVE` 发布），目前仅靠在 GitHub 上手动停用拦住；重新启用即等于授权每周定时写线上，须获锦晨当次明确批准；
  - 真实支付、下单测试、退款、隐私条款确认与人机验证始终由用户本人完成，不绕过任何访问控制或反爬/人机校验。

## 4. 自有服务与外部输入边界

- **`services/favorites`（App Proxy，代码已实现但尚未部署上线）**：每个个性化请求必须校验 Shopify App Proxy HMAC 签名，仅信任验签后的 `logged_in_customer_id`，数据库只存 Shopify 实体 ID 与时间戳。
- **外部 Webhook 与第三方嵌入**：
  - 任何 Webhook 触发的自动化任务（如 UI Patrol 告警）必须把请求正文视为不可信输入，仅将其作为触发信号，真实事实以 GitHub Actions / Shopify 官方 API 重新核查为准；
  - 材料包视频嵌入（`assets/yarn-kit-video.js`）使用 `youtube-nocookie.com` 且点击后加载（通用 `sections/video.liquid` 沿用 Shopify 原生嵌入）；URL 参数（如来源回链）在 Liquid / JS 渲染前必须校验与转义，不直接拼接未转义 HTML。

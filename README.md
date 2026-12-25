# hitoami — Yarn Commerce Platform

面向日本市场的毛线电商与手作平台 **hitoami**（仓库名 `yarn-commerce-platform`），当前以 Shopify Rise Hybrid Storefront Theme 实现 MVP。

## 快速入口

- [线上店铺](https://hitoami.com/)（Shopify 后台域名：`tutaka-54.myshopify.com`）；各 PR 的未发布主题预览链接见对应 PR，不作为长期入口。
- [团队地图页](https://hitoami.github.io/yarn-commerce-platform/) 与 [团队进度与需求入口](https://claude.ai/artifact/VVNTkXnczkkjBj41Rty4cz)。
- 规则与边界：[AGENTS.md](./AGENTS.md) · [SECURITY.md](./SECURITY.md) · [PRODUCT.md](./PRODUCT.md) · [CONTEXT.md](./CONTEXT.md) · [DESIGN.md](./DESIGN.md) · [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)。

## 当前架构

- Shopify Theme + Liquid 负责公开店面、商品发现与购物路径。
- Shopify 是商品、SKU、价格、库存、购物车、支付、订单与退款的事实来源。
- 将来的自有 Platform Service 只负责 My Project、进度、UGC、收藏、社区与创作者能力。
- 当前不做全量 Headless；架构保留未来通过 Storefront API 迁移的边界。

详细说明见 [PRODUCT.md](./PRODUCT.md)、[CONTEXT.md](./CONTEXT.md) 和 [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)。

## 开发

```bash
npm ci
./init.sh
```

启动 Shopify 主题预览：

```bash
npm run dev -- --store <store>.myshopify.com
```

运行必要检查：

```bash
npm run verify
```

查询 Shopify 后台数据（Admin API）：先按 `.env.example` 在仓库根目录建 `.env`，Client secret 在 Dev Dashboard → 应用 → 设置，`.env` 不提交。

```bash
npm run admin -- summary            # 店铺、商品数、Metaobject、语言、菜单
npm run admin -- coverage ja        # 各类内容的日文翻译覆盖率
npm run admin -- '{ shop { name } }'
npm run admin -- -f query.graphql --vars '{"first":5}'
```

修改数据的 mutation 必须显式加 `--write`，并且应用需要已授予对应写权限；按生产安全规则，运营数据写入需要当次人工批准。

## 协作

持久任务和决策以 GitHub Issue / PR 与仓库权威文档为准；日常开发与跨模型评审在 T3 Code / Claude Code / Antigravity 中完成。详见 [docs/harness/workflow.md](./docs/harness/workflow.md) 与 [.agents/skills/dispatch/SKILL.md](./.agents/skills/dispatch/SKILL.md)。

## 仓库结构

Shopify 原生 GitHub 主题集成要求 `assets/`、`layout/`、`sections/` 等目录位于分支根目录。`docs/` 和 Harness 文件保留在同一仓库中，Shopify 同步时会忽略它们。

# hitoami × Instagram 融合方案与运营指引（一期）

定稿视觉稿见 Figma「`05 最终定稿 · 桌面+手机完整审核版`」：`https://www.figma.com/design/9Y8VcCSiaCVz1AfT9QUPM3`。

---

## 一、双路径 User Journey

### 路径 A：Instagram 粉丝 → 进站转化（手机端为主）
1. **IG 种草**：用户在 `@hitoami_official` 刷到 Reels（镂空水桶包教程、钩针入门握法、动物玩偶、毛线实拍），点击 Bio 链接进入 `hitoami.com/pages/ig`。
2. **极简货架承接（`/pages/ig`）**：不跳第三方聚合页，首屏直见「本周热门 Reel 横幅 + 2 列 IG 作品网格」，3 秒定位刚才刷到的作品。
3. **原地看短片与材料（精修版灯箱）**：点卡片原地弹出全屏沉浸视频（桌面三段式舞台 + 3px 进度条；手机 9:16 全屏沉浸 + 底部悬浮暖白商品卡）：
   - **已绑定毛线/材料包**：展示关联商品缩略图、价格与选填的 1 行材料备注，点「去看这款毛线 →」直达商品页；
   - **暂未绑定商品**：展示奶油圆底手绘提示卡，温柔引导「逛新手推荐毛线」或「LINE 问配色」，不留死胡同。
4. **下单转化**：在商品详情页选色号与团数加入购物车结账。

### 路径 B：官网访客 → 看实拍打消顾虑 → 下单 / 留存关注
1. **首页建信任（小猫名片 + 9:16 竖屏胶片）**：填补首页社交活力，直观展示持续更新的编织日常。
2. **点开灯箱发现用线**：看完教学/成品短片直接跳转对应毛线详情页。
3. **毛线 PDP 自动反查实拍**：凡在后台被 IG 帖子绑定的毛线，详情页下方自动露出「用这款线拍的 Instagram 实拍」；未绑定时整块自动隐藏，不留空框。
4. **反向关注沉淀**：访客或顾客通过页脚 IG 图标、`Organization` JSON-LD `sameAs` 与首页/灯箱按钮关注 `@hitoami_official`。

---

## 二、精简 7 字段数据结构（Shopify Metaobject `ig_post`）

一份后台数据同时驱动 **首页精选、`/pages/ig`、精修版灯箱、毛线 PDP 自动反查** 四处联动，无需第三方 App 月费。

| 字段 key | Shopify 类型 | 必填 | 用途说明 |
|---|---|---|---|
| `ig_url` | `url` | **必填** | Instagram 原帖链接（灯箱跳回原帖及无 MP4 时兜底） |
| `video` | `file_reference` | 选填 | 上传 Reels MP4；Shopify 自动转 HLS 并生成首帧封面图，iOS Safari / LINE 秒播 |
| `cover` | `file_reference` | 选填 | 纯图文帖传图；若已上传 `video` 可留空（也可上传以自定义封面） |
| `caption` | `multi_line_text_field` | 建议填 | 1 句日文说明（直接作为标题/简介；中/英可在 Translate & Adapt 补，不补默认展示日文） |
| `kits` | `list.metaobject_reference`（`knit_kit`） | 选填 | 关联 0 个或多个材料包（`knit_kit` Metaobject）；有材料包时卡片与灯箱优先展示并标示「编织材料包（非成品）」 |
| `products` | `list.product_reference` | 选填 | 关联 0 个或多个在售毛线 / 手工成品；关联后对应商品 PDP 自动反查露出 |
| `note` | `single_line_text_field` | 选填 | 1 行材料备注（如 `約3玉・かぎ針5/0号`），留空则不显示 |
| `hot_score` | `number_integer` | 选填（自动维护） | 热度分（`收藏×5 + 评论×4 + 转发×4 + 点赞 + 播放/100`）；首页（Top 8）与 `/pages/ig`（Top 24）按此字段倒序，未填视为 0 保持原序 |

> **自动推导规则（省掉运营字段）**：
> - 卡片角标：绑定了材料包优先标「含同款材料包」，仅绑定毛线/成品标「含同款线」，未绑定按视频/图文自动标「作品课程 / 成品预告」；
> - 材料包状态与价格：统一经 `snippets/yarn-kit-summary.liquid` 实时计算，零价商品与未开售/售罄材料包均不显示 ¥0；
> - **首页与 `/pages/ig` 热度排序**：统一通过 `snippets/yarn-ig-sort-order.liquid` 按 `hot_score` 倒序输出 0-based 下标（不按 handle 查表，彻底规避 Shopify 单页 20 个唯一 handle 上限），首页始终展示最火的 8 条，`/pages/ig` 最多展示 24 条；`/pages/ig` 顶部主推横幅自动取热度最高且已绑定材料包或毛线的帖子；
> - 未绑商品降级链接：统一引导至全部毛线目录 `/collections/yarn` 与官方 LINE。
> - **混合视频策略**：优先传 MP4 走 Shopify 原生 HLS 播放器；历史无原片帖只填 `ig_url` + `cover`，灯箱打开后自动懒加载 Instagram Embed 兜底。

---

## 三、首批精选哪 4–6 条内容 + 后续如何同步

### 首批推荐从 `@hitoami_official` 挑选的 5 条代表作
1. **镂空水桶包教程 Reel**（`透かし編みのバケットバッグ`，浅黄款）：绑定中粗包袋棉线（如 `きらめきコード`）+ 填 `note`（参考团数与钩针号），作为首页首卡 & `/pages/ig` 顶部主推样板；
2. **小动物玩偶合集图文**（`どうぶつの集まり`）：绑定 `あみぐるみ日和｜柔软玩偶毛线`，演示毛线 PDP 自动反查露出效果；
3. **彩虹小羊挂件 Reel**（`にじいろ羊キーホルダー`）：演示高人气萌物带动玩偶线/成品规划；
4. **钩针选择与握法入门 Reel**（`かぎ針の選び方と持ち方`）：**故意不绑商品**，演示新手教学的温柔降级态（引导逛新手毛线 + LINE 问店员）；
5. **薄荷绿方巾与小玩偶图文**：绑定 `パールレース｜丝光珍珠蕾丝棉线`，补足棉线 PDP 的织片与配色实拍。

### 后续 IG 更新的同步机制（轻运营，不镜像刷屏）
- **定位原则**：官网是「精选橱窗（已发布控制在 12–24 条内，远低于 Liquid 50 条默认遍历上限）」，不镜像同步每条 IG 日常；只有**能带货、教新手或高互动爆款**的帖子才同步。
- **一期（当前最稳 · 1 分钟手动）**：栗子发完重点 Reel 后，在 Shopify 后台 **Content → Metaobjects → Instagram 精选（`ig_post`）** 点 Add entry，拖入 MP4 + 贴 `ig_url` + 粘 1 句 `caption` + 勾 `kits`（材料包）或 `products`（毛线/成品），保存后全站联动自动更新。
- **二期（已实现 · 每周定时同步：未满上限自动发布 + 满额转草稿 + 首页按热度排序）**：
  - **脚本与定时任务**：`scripts/ig-sync-drafts.cjs`（命令 `npm run ig:sync`）与 GitHub Actions `.github/workflows/ig-sync-drafts.yml`（按周一 20:00 JST / 北京时间 19:00 编排，**目前已手动停用；重新启用或手动 `dry_run: false` 写入线上均须获锦晨当次明确批准**，见 `SECURITY.md`）。
  - **热度排序公式**：`收藏 saved × 5 + 评论 × 4 + 转发 × 4 + 点赞 × 1 + round(播放量 / 100)`（编织类内容高收藏最能反映“想跟着织/想买线”的真实意向；无 insights 权限的旧帖自动退化为评论+点赞并汇报失败条数）。
  - **上限内自动发布 + 满额转草稿 + 零覆盖红线**：
    - 全部 IG 精选的自动发布上限由 `--active-cap` 控制（默认 **24 条**，刚好填满 `/pages/ig` 且远低于 Liquid 50 条默认上限；设为 `0` 则全部存草稿）；
    - 当 Shopify 现有已发布（`ACTIVE`）条数 `< 24` 时，新进榜的最火帖子**自动发布（`ACTIVE`）**补齐空位；达到 24 条上限后，之后进榜的新爆款自动存为 **`DRAFT` 草稿**，等运营人工审核决定是否下架旧帖替换；
    - 首页（`yarn-ig-showcase`）始终通过 `hot_score` 倒序取**最火的前 8 条**；同步任务对已存在的 `ACTIVE` 帖子只刷新 `hot_score`（不传 `capabilities`、不动状态、绝不覆盖运营勾选的 `kits`/`products`/`note`/`caption`），对已下架的 `DRAFT` 帖子一律跳过、绝不复活；
    - **运营操作提示**：不想上官网的帖子请**保持 DRAFT 状态，不要删除**（删除后若仍在近 30 天 Top 24 内，下次定时任务会重新建条目）；
    - 视频通过 Shopify `stagedUploadsCreate` + `fileCreate` 转存至 Shopify Files，图片经 `fileCreate` 转存，彻底规避 IG CDN 签名链接过期；若视频转存失败仍保留封面与 `ig_url` 走灯箱 Embed 兜底。
  - **推荐参数（Best Practice）**：
    - 首次补齐：手动触发 workflow（`dry_run: false`, `top: 24`, `active_cap: 24`, `window_days: 0`, `max_new: 19`, `fetch_limit: 100`），把目前 5 条直接补满到 24 条；
    - 日常每周滚动：每周一检查近 `30` 天内新冲进 **Top 24** 的帖子，单次最多新建 `5` 条（满 24 条后一律进 `DRAFT` 草稿箱）。
  - **启用所需凭证（GitHub Repository Secrets / Variables）**：
    - `vars.SHOPIFY_FLAG_STORE`（已有：`tutaka-54.myshopify.com`）
    - `secrets.SHOPIFY_ADMIN_CLIENT_ID` & `secrets.SHOPIFY_ADMIN_CLIENT_SECRET`（同本地 `.env` 的 Shopify Admin API 凭证）
    - `secrets.IG_ACCESS_TOKEN`（`@hitoami_official` 商业号/创作者号的 Instagram 长期 Token；每 60 天到期前需刷新并更新 GitHub Secret，Facebook Graph API 路线请使用永久/长效 Page Token）
    - 可选：`vars.IG_USER_ID`（默认 `me`）、`vars.IG_API_BASE`（默认 `https://graph.instagram.com/v22.0`）。未配置凭证时定时任务会自动跳过并输出提示，不报红；该工作流目前在 GitHub 上处于手动停用状态，因定时触发会无条件带 `--write` 写入并自动发布（未满 24 条），重新启用前须获锦晨当次明确批准（见 `SECURITY.md`）。

---

## 四、二期曝光放大路线图（一期跑通后推进）
1. **SEO / GEO 教程沉淀**：把高频基础教学 Reels 沉淀为官网可被 Google 收录的日文图文教程页（`VideoObject` + `Product` + `Article` 结构化数据 + 购线卡）。
2. **Meta Sales Channel（IG 商品标签）**：在 Shopify 绑定同一 Meta Business Portfolio、IG 商业号与 `hitoami.com`，开启贴文/Reels 商品标签直跳官网结账。
3. **IG Bio 切换与多平台协同**：官网主盘就绪后，将 `@hitoami_official` Bio 改为 `hitoami.com/pages/ig?utm_source=instagram&utm_medium=bio`；优质图文同步分发 Pinterest 与 Threads。

---

## 五、Shopify 后台变更清单（需批准后 `--write` 执行）

### 5.1 已有 `ig_post` 增量字段变更

1. **已执行（2026-12-21）**：为 `ig_post`（`gid://shopify/MetaobjectDefinition/41567945017`）新增 `kits`（指向 `knit_kit` `gid://shopify/MetaobjectDefinition/41993994553`）并将 `products` 更名为「关联毛线 / 手工成品」。
2. **新增 `hot_score` 热度分字段（供首页 Top 8 与 `/pages/ig` 按热度排序，需获批后加 `--write` 执行）**：
```bash
npm run admin -- --write 'mutation {
  metaobjectDefinitionUpdate(id: "gid://shopify/MetaobjectDefinition/41567945017", definition: {
    fieldDefinitions: [
      { create: { key: "hot_score", name: "热度分（自动排序用）", type: "number_integer" } }
    ]
  }) {
    metaobjectDefinition { id fieldDefinitions { key name type { name } } }
    userErrors { field message code }
  }
}'
```

### 5.2 全新店铺一次性初始化参考（已建过则用 5.1 即可）

1. **只读检查是否已存在同名定义与页面**：
```bash
npm run admin -- '{ metaobjectDefinitionByType(type: "ig_post") { id type name } pages(first: 10, query: "handle:ig") { nodes { id handle title templateSuffix } } }'
```
2. **获批后写入 7 字段 `ig_post` Metaobject 定义**（需加 `--write`，`<KNIT_KIT_DEF_GID>` 为 `knit_kit` 定义 GID）：
```bash
npm run admin -- --write 'mutation {
  metaobjectDefinitionCreate(definition: {
    type: "ig_post"
    name: "Instagram 精选"
    access: { storefront: PUBLIC_READ }
    capabilities: { publishable: { enabled: true } }
    fieldDefinitions: [
      { key: "ig_url", name: "Instagram 原帖链接", type: "url", required: true }
      { key: "video", name: "短视频（MP4）", type: "file_reference" }
      { key: "cover", name: "封面图（视频帖可留空）", type: "file_reference" }
      { key: "caption", name: "1 句说明", type: "multi_line_text_field" }
      { key: "kits", name: "关联材料包", type: "list.metaobject_reference", validations: [{ name: "metaobject_definition_id", value: "<KNIT_KIT_DEF_GID>" }] }
      { key: "products", name: "关联毛线 / 手工成品", type: "list.product_reference" }
      { key: "note", name: "材料备注（选填）", type: "single_line_text_field" }
    ]
  }) {
    metaobjectDefinition { id type }
    userErrors { field message }
  }
}'
```
3. **获批后创建 `/pages/ig` 页面**（需加 `--write`）：
```bash
npm run admin -- --write 'mutation {
  pageCreate(page: {
    title: "Instagram 精选"
    handle: "ig"
    templateSuffix: "ig"
    isPublished: true
  }) {
    page { id handle templateSuffix }
    userErrors { field message }
  }
}'
```

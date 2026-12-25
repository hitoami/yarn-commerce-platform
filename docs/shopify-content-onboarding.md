# 内容队员上手：用 Shopify 维护毛线、材料包、成品与库存

本页按当前单一库存架构（2026-12-14 起，材料包改为 `knit_kit` + `knit_kit_colorway` 内容页一键加购真实毛线，全站只维护毛线与手工成品两类真实库存商品）说明日常后台入口与操作规则。

## 先理解两类商品、一类内容页与库存

| 内容 | Shopify 入口 | 维护什么 |
| --- | --- | --- |
| 毛线 | [Products](https://admin.shopify.com/store/tutaka-54/products)（`Product type = 毛线`） | 标题、图库、色号 Variant（真实售价与唯一库存）、8 个毛线核心元字段、自动归入 `yarn` 集合 |
| 材料包（内容页） | [Metaobjects · 材料包 (`knit_kit`)](https://admin.shopify.com/store/tutaka-54/content/entries)（**不在 Products / Collections 里**） | 作品标题、简介、封面与补充图、视频链接、自备工具、同款成品引用，以及在「配色方案（内含毛线与团数）」里维护的子对象 `knit_kit_colorway`；前台列表入口为 `/pages/kits`，**不建商品、不单独管库存** |
| 手工成品 | [Products](https://admin.shopify.com/store/tutaka-54/products)（`Product type = 手工成品`） | 标题、成品实拍图（不含毛线球合照）、配色 Variant、独立售价与真实库存，自动归入 `finished-goods` 集合 |
| 库存 | [Inventory](https://admin.shopify.com/store/tutaka-54/products/inventory) | 只需维护毛线与手工成品的真实库存（全部开启库存跟踪并禁止超卖）；材料包自动按毛线库存实时计算可买状态 |

## 新增一款材料包

1. 在后台 **Content → Metaobjects → 材料包 (`knit_kit`)** 新建条目，Handle 用简短英文（如 `yukichan-fluffy-scarf`，页面地址自动为 `/pages/kits/<handle>`）。
2. 填写基础字段：
   - **`title`**：作品标题
   - **`summary`**：1–2 句话短简介（用于首屏副标题、卡片与 SEO 描述）
   - **`cover`**：主封面图（同时作为列表卡与分享图）
   - **`gallery`**：补充实拍图（平铺图、毛线＋成品合影等，选填）
   - **`video_url`**：YouTube 官方教程链接（选填；留空自动隐藏视频区）
   - **`tools`**：需自备的工具（如 `9mm 棒针`，选填）
   - **`finished_product`**：如同时售卖同款手工成品，单向关联成品商品（自动触发材料包 ↔ 成品双向紧凑互链，售罄自动隐藏）
   - **`description`**：关于这款作品的详细介绍（选填）
3. 在 **`colorways`（配色方案（内含毛线与团数））** 中点 `+` 直接新建「材料包配色（请从材料包内进入维护）(`knit_kit_colorway`)」（毛线色号与团数就填在这里，不直接填在材料包顶层；无需在 Metaobjects 列表里单独建配色）：
   - 填 `name`（配色名，如 `霞光花园`）、`image`（该配色成品参考照）
   - 依次填 `yarn_1` / `qty_1`（如选雪宝 `58` + 填 `2`）、`yarn_2` / `qty_2`（选雪宝 `63` + 填 `2`），最多支持 3 组毛线色号与团数
   - **无需填价格或库存**：前台自动按真实毛线原价 × 团数实时合计，并在点击加购时把真实毛线加入购物车
4. 在 [Translate & Adapt](https://admin.shopify.com/store/tutaka-54/apps/translate-and-adapt) 补齐日文和英文翻译（`knit_kit` 的 `title`/`summary`/`tools`/`description` 与每条 `knit_kit_colorway` 的 `name`）。
5. 将 `knit_kit` 状态设为 **Active**（子对象 `knit_kit_colorway` 已关闭独立发布状态，无需单独发布），材料包会自动出现在首页材料包区和 `/pages/kits` 列表页；在手机（390）与桌面（1440）检查日/中/英三语展示、切配色联动与一键加购。

## 新增一款手工成品

1. 在 [Products](https://admin.shopify.com/store/tutaka-54/products) 点击右上角 **添加产品（Add product）全新创建**，**严禁拿旧毛线商品改壳或跨品类「复制」**（否则会偷偷带入旧毛线的 URL 句柄、已解耦的旧 SEO 元描述、已淘汰的隐藏 `yarn.*` 元字段及旧日/英文翻译残留）。**产品类型填 `手工成品`**（不翻译），自动归入 `finished-goods` 集合。
2. 只上传成品实拍图（不放毛线球合照），设置配色 Variant、独立售价、开启库存跟踪与禁止超卖（`DENY`），**不需要填任何 `yarn.*` 毛线元字段**；发布前拉到商品页最底部检查 **搜索引擎列表（元描述 + URL 句柄）**。
3. 如与某款材料包为同款，只需在对应材料包的 `kit.finished_product` 里关联它，成品页会自动出现「想自己织同款？」材料包入口。

## 补货和盘点

- 日常库存从 Inventory 入口维护，以 Variant 为一行。只需维护**毛线**与**手工成品**的真实库存；材料包与毛线共用单一真实库存，不再单独管库存，也无需线下预留。
- 操作前先确认是在“增加本次到货数量”还是“把现有数量改成盘点结果”；两者含义不同，不能混用。
- 不在描述或 Theme 设置中手写“有货”“缺货”或库存数字。
- 大批量导入前先导出备份，并用少量行验证列、地点和数量含义；不要用不完整的商品文件覆盖 Variant 结构。

## 中文、日文和英文

1. 中文主内容（含页面最底部 **搜索引擎列表 → 元描述**，以及元字段）一律在 `knit_kit` / `knit_kit_colorway` 或 Product 本身维护；Translate & Adapt 左侧中文为只读镜像，无法就地修改。
2. 在 [Translate & Adapt](https://admin.shopify.com/store/tutaka-54/apps/translate-and-adapt) 维护日文和英文叙述字段（标题、描述、元描述、`yarn.subtitle`、`yarn.composition`、`yarn.card_line`、`knit_kit` 文本字段与配色 `name`）。
3. **禁止翻译的内部/筛选字段**：
   - 商品「产品类型（Product type）」统一填 `毛线` / `手工成品`（`工具` 暂未开售；材料包不再建独立 Product），**在 Translate & Adapt 里必须保持空白不翻译**（前台三语角标由主题 `locales` 负责；一旦在日文里错填 `毛糸` 等词，可能导致成品被误判为毛线）；
   - 毛线筛选元字段（`yarn.fiber`、`yarn.thickness`、`yarn.color_type`、`yarn.works`、`yarn.care`）填固定预设值，不翻译。
4. **商品标签（Tags）不再使用**：商品品类归类靠 `Product type` 驱动自动产品系列（`yarn` / `finished-goods`）；材料包走 Content → Metaobjects（`knit_kit`），**不在 Products / Collections 里**，前台入口为 `/pages/kits`；首页「本店精选」和「新手推荐」通过隐藏手动集合 `home-featured` / `beginner-picks`（`seo.hidden = 1`）勾选并拖拽排序；「限时折扣」通过自动集合 `sale`（原价不为空）+ 真实划线价驱动；「本季主推」由专题页 `page.season` 的 blocks 维护。
5. 输入后移出字段并保存，再重新打开确认内容仍在。语言已发布只表示路径可访问，不代表所有字段已经翻译或完成前台验收。

## Inspiration 的当前边界

旧的 Inspiration Entry 仍保留在 [Inspiration 后台](https://admin.shopify.com/store/tutaka-54/content/metaobjects/entries/inspiration)，但当前 `main` 首页使用 `knit_kit` 材料包内容页，不再显示 PR #16 旧版的两张 Inspiration 商品卡。

只有图片、生活场景或推荐材料、没有完整材料要求和主要教程的内容继续叫 Inspiration。不要为了进入当前作品库把它改称 Project；它达到公开 Project 标准后再按 Project 内容模型录入。Inspiration 未来展示位置尚未确认。

## 每次保存后的最小检查

- 从线上日本主市场路径日文 `/ja-jp`、简体中文 `/zh-jp`、英文 `/en-jp`（本地 `shopify theme dev` 为 `/ja`、`/`、`/en`，见 `scripts/proof.config.cjs`）分别打开受影响页面；未维护的语言如实记录。
- 桌面和手机各检查一次作品卡、详情、配件顺序、商品链接和库存状态。
- 对本店提供的配件，检查指定 Variant、加入购物车、数量修改和返回作品入口；停在 Checkout 之前，不提交订单或付款。
- Draft、内部演示、需自备、资料待补和真实缺货分别表达，不互相替代。
- 未授权素材仅留本地（不提交、不上传至公开仓库或线上主题）；公开展示前必须替换或确认授权（见 `SECURITY.md`）。
- 后台保存后前台可能有短暂延迟：先确认后台最终保存状态，再重新加载前台核对；不要通过改模板「修复」尚未生效的数据。
- Draft Product 的官方预览链接是当时内容的快照，编辑后要回到 Product 页面重新点预览；带预览 key 的链接不写进公开仓库。新建 Draft 未填价格时前台显示 `¥0`，这是不可售草稿，不是免费商品。

Theme、语言和后台内容是不同层。Theme 代码更新不会自动复制 Metaobject 定义、Entry、翻译或 Theme Editor 选择到另一家店铺；部署前逐项核对目标店铺和未发布 Theme。

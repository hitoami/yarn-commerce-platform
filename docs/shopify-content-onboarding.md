# 内容队员上手：用 Shopify 维护毛线、材料包、成品与库存

本页按当前方案 B（纯 Shopify Product 架构，2026-12-13 起停用 `yarn_project` / `yarn_material`）说明日常后台入口与操作规则。

## 先理解三类商品与库存

| 内容 | Shopify 入口 | 维护什么 |
| --- | --- | --- |
| 毛线 | [Products](https://admin.shopify.com/store/tutaka-54/products)（`Product type = 毛线`） | 标题、图库、色号 Variant、8 个毛线核心元字段、自动归入 `yarn` 集合 |
| 材料包（编织包） | [Products](https://admin.shopify.com/store/tutaka-54/products)（`Product type = 编织包`，模板选 `kit`） | 标题、实拍图、固定配色 Variant（含 `kit.contents`、`kit.yarn_variants` 与含色号的 SKU）、`kit.yarns` / `kit.tools` / `kit.video_url` / `kit.finished_product`，自动归入 `knit-kits` 集合 |
| 手工成品 | [Products](https://admin.shopify.com/store/tutaka-54/products)（`Product type = 手工成品`） | 标题、成品实拍图（不含毛线球合照）、配色 Variant、独立售价与真实库存，自动归入 `finished-goods` 集合 |
| 库存 | [Inventory](https://admin.shopify.com/store/tutaka-54/products/inventory) | 每个 Variant 在各地点的真实库存（全部开启库存跟踪并禁止超卖） |

## 新增一款材料包

1. 在 [Products](https://admin.shopify.com/store/tutaka-54/products) 新建商品，Handle 用简短英文（如 `kit-yukichan-fluffy-scarf`），**产品类型（Product type）填 `编织包`**（不翻译），**主题模板（Theme template）选 `kit`**。
2. 上传成品平铺图、上身图和毛线合照；设置规格名 `配色` 并建立各固定配色 Variant，给每个配色绑定对应上身图、独立售价、独立库存、含色号×团数的 SKU（方便仓库拣货），以及 Variant 元字段 **`kit.contents`**（例如 `雪宝 58号×2团 ＋ 63号×2团（共4团）`）与 **`kit.yarn_variants`**（关联该配色实际发货的毛线色号 Variant，用于加购前与「包裹里」实时展示真实色号实拍图与单团链接）。
3. 填写 Product 元字段：
   - **`yarn.subtitle`**：一句话短简介
   - **`kit.yarns`**：选择用到的店铺毛线商品（自动驱动毛线详情页「用这款线能织」）
   - **`kit.tools`**：需自备的工具（如 `9mm 棒针`，留空显示通用提示）
   - **`kit.video_url`**：YouTube 官方教程链接（可选；无视频的纯图解材料包留空即可自动隐藏视频区）
   - **`kit.finished_product`**：如同时售卖同款手工成品，单向关联成品商品（自动触发材料包 ↔ 成品双向轻量互链，售罄自动隐藏）
4. 在 [Translate & Adapt](https://admin.shopify.com/store/tutaka-54/apps/translate-and-adapt) 补齐日文和英文翻译（含标题、描述、选项名、配色名、`yarn.subtitle`、`kit.tools`、`kit.contents`）。
5. 确认已勾选 **Online Store** 销售渠道，在手机（390）与桌面（1440）检查日/中/英三语展示与加购。

## 新增一款手工成品

1. 在 [Products](https://admin.shopify.com/store/tutaka-54/products) 新建商品，**产品类型填 `手工成品`**（不翻译），自动归入 `finished-goods` 集合。
2. 只上传成品实拍图（不放毛线球合照），设置配色 Variant、独立售价、开启库存跟踪与禁止超卖（`DENY`），无需新增专用元字段。
3. 如与某款材料包为同款，只需在对应材料包的 `kit.finished_product` 里关联它，成品页会自动出现「想自己织同款？」材料包入口。

## 补货和盘点

- 日常库存从 Inventory 入口维护，以 Variant 为一行。材料包与单卖毛线库存分开计算；上架材料包时请线下预留对应团数毛线。
- 操作前先确认是在“增加本次到货数量”还是“把现有数量改成盘点结果”；两者含义不同，不能混用。
- 不在描述或 Theme 设置中手写“有货”“缺货”或库存数字。
- 大批量导入前先导出备份，并用少量行验证列、地点和数量含义；不要用不完整的商品文件覆盖 Variant 结构。

## 中文、日文和英文

1. 中文主内容在 Project、作品配件或 Product 本身维护。
2. 在 [Translate & Adapt](https://admin.shopify.com/store/tutaka-54/apps/translate-and-adapt) 维护日文和英文叙述字段（标题、描述、`yarn.subtitle`、`yarn.spec_line`、`yarn.card_line`）。
3. **禁止翻译的内部/筛选字段**：
   - 商品「产品类型（Product type）」统一填 `毛线` / `编织包` / `手工成品` / `工具`，不在 Translate & Adapt 里翻译（前台三语角标由主题 `locales` 负责）；
   - 毛线筛选元字段（`yarn.thickness`、`yarn.color_type`、`yarn.works`、`yarn.fluffy`、`yarn.crochet`、`yarn.undyed`）填固定值，不翻译；
   - Project 的类别、难度、发布范围，以及配件的供给方式是稳定枚举，不翻译。
4. **商品标签（Tags）不再使用**：品类归类靠 `Product type` 驱动自动产品系列（`yarn` / `knit-kits` / `finished-goods` / `tools`）；首页「本店精选」和「新手推荐」通过隐藏手动集合 `home-featured` / `beginner-picks`（`seo.hidden = 1`）勾选并拖拽排序；「限时折扣」通过自动集合 `sale`（原价不为空）+ 真实划线价驱动；「本季主推」由专题页 `page.season` 的 blocks 维护。
5. 输入后移出字段并保存，再重新打开确认内容仍在。语言已发布只表示路径可访问，不代表所有字段已经翻译或完成前台验收。

## Inspiration 的当前边界

旧的 Inspiration Entry 仍保留在 [Inspiration 后台](https://admin.shopify.com/store/tutaka-54/content/metaobjects/entries/inspiration)，但当前 `main` 首页使用 `yarn_project` 作品库，不再显示 PR #16 旧版的两张 Inspiration 商品卡。

只有图片、生活场景或推荐材料、没有完整材料要求和主要教程的内容继续叫 Inspiration。不要为了进入当前作品库把它改称 Project；它达到公开 Project 标准后再按 Project 内容模型录入。Inspiration 未来展示位置尚未确认。

## 每次保存后的最小检查

- 从日文 `/`、简体中文 `/zh`、英文 `/en` 分别打开受影响页面；未维护的语言如实记录。
- 桌面和手机各检查一次作品卡、详情、配件顺序、商品链接和库存状态。
- 对本店提供的配件，检查指定 Variant、加入购物车、数量修改和返回作品入口；停在 Checkout 之前，不提交订单或付款。
- Draft、内部演示、需自备、资料待补和真实缺货分别表达，不互相替代。
- 未授权素材只用于受保护的内部原型；公开展示前必须替换或确认授权。
- 后台保存后前台可能有短暂延迟：先确认后台最终保存状态，再重新加载前台核对；不要通过改模板「修复」尚未生效的数据。
- Draft Product 的官方预览链接是当时内容的快照，编辑后要回到 Product 页面重新点预览；带预览 key 的链接不写进公开仓库。新建 Draft 未填价格时前台显示 `¥0`，这是不可售草稿，不是免费商品。

Theme、语言和后台内容是不同层。Theme 代码更新不会自动复制 Metaobject 定义、Entry、翻译或 Theme Editor 选择到另一家店铺；部署前逐项核对目标店铺和未发布 Theme。

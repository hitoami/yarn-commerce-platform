# 毛线分类与最终 8 字段元字段闭环

2026-12-09 锦晨定稿。

## 原则

- 只有一套数据：导航、毛线目录、搜索页都读 `snippets/yarn-facets.liquid` 算出的标记；所有筛选字段直接读预设单选/多选元字段，不做成分字符串推断。
- 商品正文（`product.description`）只写故事、手感与卖点，**不写任何数字规格**，规格唯一事实来源为 Shopify 商品元字段。
- 商品卡规格行由 `yarn.ball_weight_g` 与 `yarn.ball_length_m` 按当前语言自动拼装，不再使用 `yarn.spec_line`。
- 已彻底淘汰：`yarn.fluffy`（毛茸茸）、`yarn.crochet`（适合钩针）、`yarn.undyed`（白胚）、`yarn.spec_line`、`yarn.needle_knit`、`yarn.needle_crochet`、`yarn.needle_size`、`yarn.gauge`、`yarn.usage_estimates`、`yarn.material`、`yarn.texture`、`yarn.use`、`yarn.beginner_reason`，以及目录/搜索页「特点与克重」筛选器。

## 前台筛选维度（5 组：粗细 / 花色 / 材质 / 想织什么 / 价格与现货）

| 分组 | 选项 | 标记 | 来源元字段（预设值） |
|---|---|---|---|
| 粗细 | 轻柔细线 / 粗细适中 / 蓬蓬粗线 | `thick:fine / medium / chunky` | `yarn.thickness`（3 档预设单选：`轻柔细线` / `粗细适中` / `蓬蓬粗线`） |
| 花色 | 纯色 / 段染渐变 | `color:solid / variegated` | `yarn.color_type`（2 档预设单选：`纯色` / `段染渐变`） |
| 材质 | 羊毛 / 羊毛混纺 / 棉 / 合成纤维 | `fiber:wool / wool_blend / cotton / synthetic` | `yarn.fiber`（4 档预设单选：`羊毛` / `羊毛混纺` / `棉` / `合成纤维`） |
| 想织什么 | 毛衣 / 帽子 / 围巾 / 毯子 / 包包 / 玩偶 | `works:sweater / hat / scarf / blanket / bag / doll` | `yarn.works`（6 档预设多选） |
| 价格与现货 | 仅看现货 / 价格带 | `filter.v.availability / filter.v.price.*` | Shopify 原生价格与库存 |

「新手推荐」不单独建元字段，由手动集合 `beginner-picks` 控制（导航「想织什么」首项 + 首页模块 + 搜索快捷胶囊 + 卡片徽章）。

## 店铺核心商品元字段闭环（`yarn` 命名空间，共 8 个必填）

| # | 后台名称 | Key | 类型 | 可选值 / 格式 |
|---|---|---|---|---|
| 1 | 材质 | `yarn.fiber` | 单行文本（预设单选） | `羊毛` / `羊毛混纺` / `棉` / `合成纤维` |
| 2 | 成分 | `yarn.composition` | 单行文本 | 自由文本（精确纤维配比，如 `70%羊毛＋30%锦纶`） |
| 3 | 每团克数 | `yarn.ball_weight_g` | 整数 | 纯数字（g），与 `Variant Grams` 运费重量并存 |
| 4 | 每团长度 | `yarn.ball_length_m` | 小数 | 纯数字（m） |
| 5 | 线材粗细 | `yarn.thickness` | 单行文本（预设单选） | `轻柔细线` / `粗细适中` / `蓬蓬粗线` |
| 6 | 花色 | `yarn.color_type` | 单行文本（预设单选） | `纯色` / `段染渐变` |
| 7 | 织什么 | `yarn.works` | 单行文本列表（预设多选） | `毛衣` / `帽子` / `围巾` / `毯子` / `包包` / `玩偶` |
| 8 | 洗涤说明 | `yarn.care` | 单行文本列表（预设多选） | `手洗（30℃以下）` / `不可漂白` / `不可烘干` / `平铺阴干` / `低温熨烫` / `不可熨烫` / `不可干洗` |

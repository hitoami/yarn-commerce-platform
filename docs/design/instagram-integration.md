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

## 二、精简 6 字段数据结构（Shopify Metaobject `ig_post`）

一份后台数据同时驱动 **首页精选、`/pages/ig`、精修版灯箱、毛线 PDP 自动反查** 四处联动，无需第三方 App 月费。

| 字段 key | Shopify 类型 | 必填 | 用途说明 |
|---|---|---|---|
| `ig_url` | `url` | **必填** | Instagram 原帖链接（灯箱跳回原帖及无 MP4 时兜底） |
| `video` | `file_reference` | 选填 | 上传 Reels MP4；Shopify 自动转 HLS 并生成首帧封面图，iOS Safari / LINE 秒播 |
| `cover` | `file_reference` | 选填 | 纯图文帖传图；若已上传 `video` 可留空（也可上传以自定义封面） |
| `caption` | `multi_line_text_field` | 建议填 | 1 句日文说明（直接作为标题/简介；中/英可在 Translate & Adapt 补，不补默认展示日文） |
| `products` | `list.product_reference` | 选填 | 关联 0 个或多个在售毛线 / 材料包；关联后对应毛线 PDP 自动反查露出 |
| `note` | `single_line_text_field` | 选填 | 1 行材料备注（如 `約3玉・かぎ針5/0号`），留空则不显示 |

> **自动推导规则（省掉 5 个运营字段）**：
> - 卡片角标：绑定了商品自动标「含同款线」，未绑定按视频/图文自动标「作品课程 / 作品展示」；
> - `/pages/ig` 顶部主推横幅：自动取最新一条已绑定商品的帖子；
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
- **定位原则**：官网是「精选橱窗（保持 6–12 条常青/主推）」，不镜像同步每条 IG 日常；只有**能带货、教新手或质感极佳**的新帖才同步，每 1–2 周顺手补 1–2 条即可。
- **一期（当前最稳 · 1 分钟手动）**：栗子发完重点 Reel 后，在 Shopify 后台 **Content → Metaobjects → Instagram 精选（`ig_post`）** 点 Add entry，拖入 MP4 + 贴 `ig_url` + 粘 1 句 `caption` + 勾 `products`，保存后全站 4 处自动更新。
- **二期（放量可选 · 半自动/全自动）**：
  - 半自动：后续可加一条 `npm run ig:sync` 批处理命令，集中导入目录里的 MP4 与链接清单；
  - 全自动：绑定 Meta Business 后，可用 GitHub Actions 定时经 Instagram Graph API 拉取带专属标签（如 `#hitoami_shop`）的新 Reels 建为 Shopify `ig_post` 草稿，栗子只需进后台勾关联毛线并发布。

---

## 四、二期曝光放大路线图（一期跑通后推进）
1. **SEO / GEO 教程沉淀**：把高频基础教学 Reels 沉淀为官网可被 Google 收录的日文图文教程页（`VideoObject` + `Product` + `Article` 结构化数据 + 购线卡）。
2. **Meta Sales Channel（IG 商品标签）**：在 Shopify 绑定同一 Meta Business Portfolio、IG 商业号与 `hitoami.com`，开启贴文/Reels 商品标签直跳官网结账。
3. **IG Bio 切换与多平台协同**：官网主盘就绪后，将 `@hitoami_official` Bio 改为 `hitoami.com/pages/ig`；优质图文同步分发 Pinterest 与 Threads。

---

## 五、Shopify 后台一次性初始化清单（需批准后 `--write` 执行）

1. **只读检查是否已存在同名定义与页面**：
```bash
npm run admin -- '{ metaobjectDefinitionByType(type: "ig_post") { id type name } pages(first: 10, query: "handle:ig") { nodes { id handle title templateSuffix } } }'
```
2. **获批后写入 6 字段 `ig_post` Metaobject 定义**（需加 `--write`）：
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
      { key: "products", name: "关联毛线或材料包", type: "list.product_reference" }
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

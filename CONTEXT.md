# Yarn Commerce Domain

该上下文描述当前毛线、作品材料方案与商品之间的统一语言。当前 MVP 边界采用用户 2026-10-15 对 #131 / PR #136 的确认；未来平台词汇不自动进入当前实施范围。

## Language

**Product**:
面向顾客提供的一类可售商品。
_Avoid_: Item, Listing

**Variant**:
由颜色、材质、规格或其他选项确定的可购买 Product 配置。
_Avoid_: SKU（除非明确指库存编码）

**Project**:
围绕一个目标作品组织真实照片、所需毛线与团数、制作准备及页内视频教程的内容。历史 `yarn_project` 已合并为下方 `Project Kit（材料包）`（`knit_kit`）。
_Avoid_: Product

**Draft Project**:
团队正在准备、但材料清单或主要 Tutorial 尚未达到公开标准的 Project。它不会对 Visitor 或 Member 公开。
_Avoid_: Inspiration, Published Project

**Inspiration**:
品牌或编辑策划的作品展示内容，不承诺本店供货。当前新体验不设仅灵感分类；旧记录不自动迁移、公开或删除。
_Avoid_: Project, Tutorial

**Project Kit（材料包）**:
围绕一个目标作品组织真实成品参考图、可选固定配色（每配色关联 1–3 个真实毛线色号 Variant 与团数）、自备工具与页内视频教程的内容页（Metaobject `knit_kit` + `knit_kit_colorway`，网页路径 `/pages/kits/<handle>`）。它不是独立 Product，也不维护第二份库存；视频教程在材料包网页内直接观看，购物车不再展示教程领取提醒；点击加购直接将所选配色的真实毛线批量加入购物车（写入隐藏 `_kit` 属性用于站内回链，并写入本地化可见属性 `材料包` / `キット` / `Kit` 供结账页与订单邮件保留归属）。
_Avoid_: Tutorial, Duplicate Product

**Season Feature（本季主推）**:
按季节编辑的毛线专题内容页（`/pages/season`），只介绍目录内毛线并链接到毛线详情，本身不可购买，也不是 Collection 的替代。
_Avoid_: Season Collection, Kit

**Finished Piece（成品）**:
可直接购买的手工实物，是 Product 的一种（`Product type = 手工成品`，自动归入 `finished-goods` 集合）。按实际库存展示余量，售罄保留。同款成品与材料包允许轻量双向互链（由材料包单向填写 `kit.finished_product` 自动双向生效），但保持独立商品与独立购买。
_Avoid_: Member Work, Project

**Yarn Product（毛线）**:
以卷／团为单位单独销售的线材 Product。其顾客通常自带明确制作目标，选购不依赖 Project 引导。
_Avoid_: Material Requirement, Kit Component

**Tool Product（工具）**:
钩针、棒针、辅料等工具 Product 的既有或未来记录。工具不在 #131 当前售卖范围；制作准备中仍可说明自备工具，不自动增购。
_Avoid_: Kit Component, Material Requirement

**Reference Standard（参照标准）**:
帮助顾客估算用量或成品尺寸的参照信息，例如一卷线可织多大的围巾；它是内容提示，不构成 Material Requirement，也不构成完成承诺。
_Avoid_: Material Requirement, Product Recommendation

**Material Requirement**:
完成某个 Project 所需材料或工具的通用规格与物理用量，例如线材材质、粗细、所需重量、所需长度或针号；它独立于当前可售商品，不以“几团某商品”表达。
_Avoid_: Product, Variant, Kit Component

**Product Recommendation**:
将 Material Requirement 关联到当前适用 Product 或 Variant 的可替换推荐，不代表该商品是完成 Project 的唯一选择。
_Avoid_: Material Requirement, Kit Component

**Kit Component**:
Project Kit 里装的一项毛线及其团数，用于向顾客说明包里有什么（既有 yarn_material）。它是内容说明，不决定材料包的库存或价格；其他自备材料或工具可以说明。
_Avoid_: Variant, Copied Product

**Tutorial**:
帮助完成作品的视频或图解资料。2026-12-13 决定：官方视频教程通过 `kit.video_url` 直接在材料包商品页内播放；无视频的纯图解材料包自动隐藏视频区。
_Avoid_: Project

**Customization Inquiry**:
顾客围绕目标作品提出、等待团队人工确认可制作性、报价与交期的定制意向，不是订单或已接受的报价。
_Avoid_: Order, Confirmed Quote

**Visitor**:
尚未登录平台的访问者。
_Avoid_: User, Customer

**Member**:
已注册并登录平台的参与者。Member 无需购买即可收藏公开作品与 Product；My Project 和制作进度属于后续能力。
_Avoid_: User, Customer, Buyer

**Shopify Customer**:
Shopify 中用于承载商业身份的客户记录；它可能在首次订单产生之前就已存在。
_Avoid_: Member, Buyer

**Buyer**:
至少完成过一次购买的 Member。Buyer 是同一个人的商业角色，不是独立账号。
_Avoid_: Customer

**Creator**:
创作 Project、Tutorial 或相关内容的 Member。
_Avoid_: Seller

**Seller**:
未来获准通过平台销售 Product 或 Project Kit 的 Member。
_Avoid_: Creator

**My Project**:
Member 管理个人 Making 并记录制作进度的空间，不要求先购买对应 Product 或 Project Kit。
_Avoid_: Order History, Purchased Projects

**Favorite**:
Member 对公开作品（包括当前作品库的仅灵感条目）或 Product 表达兴趣的收藏关系，登录后可跨设备找回。收藏不代表已经计划、开始制作或购买，也不会创建 Making。作品与关联商品各自收藏，不自动相互收藏。
_Avoid_: My Project, Making

**Making**:
Member 明确选择“开始制作”后，根据某个 Project 发起的一次实际制作，独立记录所用颜色、尺寸、材料和进度。同一个 Project 可以被同一 Member 制作多次。
_Avoid_: Project, Tutorial, Order

**Member Work**:
Member 通过编织或钩织完成并选择分享的作品；它按会员创作来源定义，不要求附带 Tutorial，可以使用购买的 Project Kit、单独购买的材料或自有材料。
_Avoid_: Project, Product

## Relationships

- 一个 **Product** 有一个或多个 **Variants**；价格、可售性、库存和购物车真值只在 Shopify。当前真实库存 Product 有**毛线**与 **Finished Piece（成品）** 两类。
- **Project Kit（材料包）** 是关联真实毛线色号 Variant 的内容页（Metaobject `knit_kit` + 子对象 `knit_kit_colorway`，不在 Products / Collections 中），不维护第二份库存，也不单独定价；**Season Feature** 是内容页，导向毛线 **Variant** 购买。
- **Project** 用真实照片、所需毛线/团数与教程安排形成可公开方案。资料未齐是 **Draft Project**，不因演示开关出现在当前材料包路径。
- **Material Requirement** 描述制作要求；**Product Recommendation** 关联适用商品。
- 顾客只能在 **Project Kit** 已有的固定配色（`knit_kit_colorway`）里选，不能自己换线或换色；任一毛线色号的真实库存低于所需团数时，该配色自动不可加购。
- **Project** 的公开完整性与库存不同：所选配色缺货不自动隐藏真实材料包内容页。
- **Finished Piece** 独立销售，可与同款 **Project Kit** 轻量双向互链（目标商品售罄或未发布时自动隐藏互链卡），不合并购买或库存。
- **Tutorial** 视频通过 `kit.video_url` 直接在材料包内容页内播放。
- **Visitor** 可以浏览并购买；**Shopify Customer** 是商业身份记录，可能早于首笔订单。**Buyer** 表示已购买角色，不是额外账号。
- **Favorite**、**My Project**、**Making**、**Member Work** 与社区属于各自既有或后续平台范围，不能从材料包购买推定已经创建制作记录或获得创作者身份。

## Example dialogue

> **Dev:** “材料包是不是一种独立商品？”
> **Domain expert:** “不是（2026-12-14 起改为单一库存内容页）。Project Kit 是 Metaobject（`knit_kit`）内容页，通过子对象 `knit_kit_colorway` 关联真实毛线色号和团数；顾客选好配色后，一键加入购物车的是对应的真实毛线，价格和库存都实时读取毛线本身。”

## 词义边界

- 当前「材料包」「编织包」「kit」指单一库存内容页 **Project Kit**（Metaobject `knit_kit`，前台路径 `/pages/kits/<handle>`，不在 Products / Collections 中）；历史 **Project**（`yarn_project`）已合并入此模型。
- **Draft Project** 表示资料尚未达到公开标准，不能以 Inspiration 或样例名义绕过当前公开要求。
- 「暂未开售」表示售价或销售资料尚未确认；「售罄」表示已确认商品的库存状态，两者不能混用。
- 色卡是颜色参考，不等于 Shopify 可售 **Variants**，不证明任何库存。
- **Customization Inquiry**、**Tool Product**、**Seller** 等词汇可描述历史或未来领域，当前 #131 不实现这些购买或服务路径。
- Shopify API 的 Customer 写作 **Shopify Customer**；内部表达须区分浏览者、会员、买家等实际角色，不混用「用户」。

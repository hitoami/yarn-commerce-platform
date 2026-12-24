const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Liquid } = require('liquidjs');

function createEngine(globals = {}) {
  const engine = new Liquid({
    root: [path.resolve('sections'), path.resolve('snippets')],
    extname: '.liquid',
    globals,
  });
  engine.registerTag('schema', {
    parse(tagToken, remainTokens) {
      this.liquid.parser.parseStream(remainTokens)
        .on('tag:endschema', function () { this.stop(); })
        .on('end', () => { throw new Error('unclosed schema'); })
        .start();
    },
    * render() {},
  });
  engine.registerFilter('t', key => key);
  engine.registerFilter('money', value => `¥${Math.round(Number(value) / 100)}`);
  engine.registerFilter('money_with_currency', value => `¥${Math.round(Number(value) / 100)} JPY`);
  engine.registerFilter('asset_url', name => `/assets/${name}`);
  engine.registerFilter('stylesheet_tag', url => `<link rel="stylesheet" href="${url}">`);
  engine.registerFilter('inline_asset_content', () => '<svg></svg>');
  engine.registerFilter('image_url', img => (typeof img === 'string' ? img : (img && img.src) || ''));
  engine.registerFilter('image_tag', (url, ...args) => {
    const altArg = args.find(a => Array.isArray(a) && a[0] === 'alt');
    const alt = altArg ? altArg[1] : '';
    return `<img src="${url}" alt="${alt}">`;
  });
  return engine;
}

function makeProduct({ id, handle, title, url, price, compareAtPrice, available = true, variants, featuredImage = { src: '/img/default.jpg' } }) {
  return {
    id,
    handle,
    title,
    url: url || `/zh/products/${handle}`,
    price,
    compare_at_price: compareAtPrice,
    available,
    featured_image: featuredImage,
    metafields: { yarn: {} },
    options_with_values: [{ name: '颜色', values: variants.map(v => v.title) }],
    collections: [{ handle: 'yarn' }],
    type: '毛线',
    variants,
    selected_or_first_available_variant: variants.find(v => v.available) || variants[0],
  };
}

async function renderSalePicks(products, extraSettings = {}) {
  const engine = createEngine({ request: { locale: { iso_code: 'zh-CN' }, design_mode: false } });
  const tpl = fs.readFileSync(path.resolve('sections/yarn-picks.liquid'), 'utf8');
  return engine.parseAndRender(tpl, {
    section: {
      id: 'sale-picks',
      settings: {
        heading: 'セール',
        heading_zh: '限时折扣',
        heading_en: 'Sale',
        collection: 'sale',
        mode: 'sale',
        products_to_show: 10,
        products_to_show_mobile: 4,
        columns_desktop: 4,
        show_empty: true,
        empty_text_zh: '目前没有折扣商品，新折扣会出现在这里。',
        color_scheme: 'scheme-1',
        ...extraSettings,
      },
    },
    collections: {
      sale: {
        url: '/zh/collections/sale',
        products_count: products.length,
        products,
      },
    },
  });
}

test('#428: single discounted variant appears in homepage sale picks and links directly to that variant', async () => {
  const singleColorSale = makeProduct({
    id: 15402582016313,
    handle: 'yarn-suxin-silver',
    title: '【银丝混纺】きらめきコード｜闪闪银丝空心线｜100g',
    price: 90000,
    // Shopify product.compare_at_price equals compare_at_price_min (900) when other variants have compare_at_price = 900.
    compareAtPrice: 90000,
    available: false,
    variants: [
      {
        id: 67680616808761,
        title: '101',
        price: 90000,
        compare_at_price: 100000,
        available: false,
        url: '/zh/products/yarn-suxin-silver?variant=67680616808761',
        featured_image: { src: '/img/101.jpg' },
      },
      {
        id: 67825581523257,
        title: '102',
        price: 90000,
        compare_at_price: 90000,
        available: false,
        url: '/zh/products/yarn-suxin-silver?variant=67825581523257',
        featured_image: { src: '/img/102.jpg' },
      },
    ],
  });

  const html = await renderSalePicks([singleColorSale]);
  assert.doesNotMatch(html, /目前没有折扣商品/);
  assert.match(html, /href="\/zh\/products\/yarn-suxin-silver\?variant=67680616808761"/);
  // 卡片主图优先商品实拍主图（featured_image），不被单个色号图覆盖。
  assert.match(html, /<img src="\/img\/default\.jpg"/);
  assert.doesNotMatch(html, /<img src="\/img\/101\.jpg"/);
  assert.match(html, /-10%/);
  assert.match(html, /<s class="yx-product-card__was">¥1000<\/s>/);
  assert.match(html, /¥900/);
  assert.match(html, /【银丝混纺】きらめきコード｜闪闪银丝空心线｜100g/);
  assert.match(html, /yx-product-card__stock--out/);
});

test('#428: prefers available discounted variant over sold-out deeper discount, and ranks products by discount depth', async () => {
  const mixedStock = makeProduct({
    id: 1,
    handle: 'yarn-mixed',
    title: '【棉】混合库存线｜50g',
    price: 80000,
    compareAtPrice: 80000,
    available: true,
    variants: [
      { id: 101, title: '01', price: 70000, compare_at_price: 100000, available: false, url: '/zh/products/yarn-mixed?variant=101', featured_image: { src: '/img/m-01.jpg' } },
      { id: 102, title: '02', price: 85000, compare_at_price: 100000, available: true, url: '/zh/products/yarn-mixed?variant=102', featured_image: { src: '/img/m-02.jpg' } },
      { id: 103, title: '03', price: 80000, compare_at_price: 100000, available: true, url: '/zh/products/yarn-mixed?variant=103', featured_image: { src: '/img/m-03.jpg' } },
    ],
  });

  const deeperSale = makeProduct({
    id: 2,
    handle: 'yarn-deep',
    title: '【羊毛】大折扣线｜50g',
    price: 60000,
    compareAtPrice: 100000,
    available: true,
    variants: [
      { id: 201, title: 'A', price: 60000, compare_at_price: 100000, available: true, url: '/zh/products/yarn-deep?variant=201', featured_image: { src: '/img/d-a.jpg' } },
    ],
  });

  const notOnSale = makeProduct({
    id: 3,
    handle: 'yarn-regular',
    title: '【棉】原价线｜50g',
    price: 50000,
    compareAtPrice: null,
    available: true,
    variants: [
      { id: 301, title: 'A', price: 50000, compare_at_price: null, available: true, url: '/zh/products/yarn-regular?variant=301' },
    ],
  });

  const html = await renderSalePicks([mixedStock, notOnSale, deeperSale]);
  assert.doesNotMatch(html, /yarn-regular/);
  // Deeper discount (-40%) comes before -20%.
  const deepPos = html.indexOf('yarn-deep?variant=201');
  const mixedPos = html.indexOf('yarn-mixed?variant=103');
  assert.ok(deepPos > -1 && mixedPos > -1, 'both discounted products must link to their winning variant');
  assert.ok(deepPos < mixedPos, 'deeper discount product must rank first');
  // For mixedStock, available -20% variant (103) beats sold-out -30% (101) and available -15% (102).
  // Card cover still uses product featured_image while quick-add pre-selects variant 103's image.
  assert.match(html, /<img src="\/img\/default\.jpg"/);
  assert.match(html, /data-quick-image="\/img\/m-03\.jpg"/);
  assert.match(html, /-20%/);
  assert.doesNotMatch(html, /variant=101|variant=102/);
});

test('#428: sold-out discounted variant shows sold-out badge even when another non-discounted variant is in stock', async () => {
  const partialSoldOutSale = makeProduct({
    id: 4,
    handle: 'yarn-oos-sale',
    title: '【棉】清仓色号｜50g',
    price: 80000,
    compareAtPrice: null,
    available: true,
    variants: [
      { id: 401, title: '打折已售罄', price: 80000, compare_at_price: 100000, available: false, url: '/zh/products/yarn-oos-sale?variant=401' },
      { id: 402, title: '原价有货', price: 100000, compare_at_price: null, available: true, url: '/zh/products/yarn-oos-sale?variant=402' },
    ],
  });

  const html = await renderSalePicks([partialSoldOutSale]);
  assert.match(html, /href="\/zh\/products\/yarn-oos-sale\?variant=401"/);
  assert.match(html, /【棉】清仓色号｜50g/);
  assert.match(html, /yx-product-card__stock--out/);
  assert.match(html, /yx-product-card__price--muted/);
});

test('#428: empty state renders when no variant in the collection is discounted', async () => {
  const regular = makeProduct({
    id: 5,
    handle: 'yarn-no-sale',
    title: '【棉】常规线｜50g',
    price: 90000,
    compareAtPrice: 90000,
    variants: [
      { id: 501, title: '01', price: 90000, compare_at_price: 90000, available: true, url: '/zh/products/yarn-no-sale?variant=501' },
    ],
  });

  const html = await renderSalePicks([regular]);
  assert.match(html, /目前没有折扣商品/);
  assert.doesNotMatch(html, /yx-product-card/);
});

test('#428: PDP price snippet still shows compare-at price when use_variant is true and only some variants are discounted', async () => {
  const engine = createEngine();
  const tpl = fs.readFileSync(path.resolve('snippets/price.liquid'), 'utf8');
  const product = {
    price: 90000,
    price_min: 90000,
    price_max: 90000,
    compare_at_price: 90000,
    price_varies: false,
    compare_at_price_varies: true,
    available: false,
    selected_or_first_available_variant: {
      id: 67680616808761,
      price: 90000,
      compare_at_price: 100000,
      available: false,
    },
  };

  const pdpHtml = await engine.parseAndRender(tpl, {
    product,
    use_variant: true,
    show_badges: true,
    hide_currency_code: true,
    settings: { currency_code_enabled: true },
  });
  assert.match(pdpHtml, /price--on-sale/);
  assert.doesNotMatch(pdpHtml, /price--no-compare/);
  assert.match(pdpHtml, /<s class="price-item price-item--regular">\s*¥1000\s*<\/s>/);
  assert.doesNotMatch(pdpHtml, /JPY/);

  const productLevelHtml = await engine.parseAndRender(tpl, {
    product,
    use_variant: false,
    show_badges: true,
    settings: { currency_code_enabled: false },
  });
  assert.match(productLevelHtml, /price--no-compare/);
});

test('homepage sale-picks hides completely when hide_sold_out_sale is enabled and no in-stock discounted variant exists', async () => {
  const soldOutSale = makeProduct({
    id: 10,
    handle: 'yarn-suxin-silver',
    title: '【银丝混纺】きらめきコード｜100g',
    price: 90000,
    compareAtPrice: 90000,
    available: false,
    variants: [
      { id: 1001, title: '101', price: 90000, compare_at_price: 100000, available: false, url: '/zh/products/yarn-suxin-silver?variant=1001' },
    ],
  });

  const hiddenHtml = await renderSalePicks([soldOutSale], { show_empty: false, hide_sold_out_sale: true });
  assert.equal(hiddenHtml.trim(), '', 'section outputs nothing when only sold-out sale variants exist');

  const inStockSale = makeProduct({
    id: 11,
    handle: 'yarn-in-stock-sale',
    title: '【棉】在售折扣线｜50g',
    price: 75000,
    compareAtPrice: 100000,
    available: true,
    variants: [
      { id: 1101, title: '01', price: 75000, compare_at_price: 100000, available: true, url: '/zh/products/yarn-in-stock-sale?variant=1101' },
    ],
  });

  const visibleHtml = await renderSalePicks([soldOutSale, inStockSale], { show_empty: false, hide_sold_out_sale: true });
  assert.match(visibleHtml, /<section/);
  assert.match(visibleHtml, /yarn-in-stock-sale\?variant=1101/);
  assert.doesNotMatch(visibleHtml, /yarn-suxin-silver/);
});

test('homepage reviews section hides completely when no app blocks are attached and show_empty is false', async () => {
  const tpl = fs.readFileSync(path.resolve('sections/yarn-home-reviews.liquid'), 'utf8');
  const baseSettings = {
    heading: 'お客さまの声',
    heading_zh: '买过的人怎么说',
    heading_en: 'What customers say',
    show_empty: false,
    empty_text_zh: '还没有评价，欢迎写下第一条。',
    cta_zh: '写评价',
    cta_link: '/pages/contact',
    color_scheme: 'scheme-1',
  };

  const storefrontEngine = createEngine({ request: { locale: { iso_code: 'zh-CN' }, design_mode: false } });
  const storefrontHtml = await storefrontEngine.parseAndRender(tpl, {
    section: { id: 'reviews', settings: baseSettings, blocks: [] },
  });
  assert.equal(storefrontHtml.trim(), '', 'empty reviews section renders nothing on live storefront');

  const editorEngine = createEngine({ request: { locale: { iso_code: 'zh-CN' }, design_mode: true } });
  const editorHtml = await editorEngine.parseAndRender(tpl, {
    section: { id: 'reviews', settings: baseSettings, blocks: [] },
  });
  assert.match(editorHtml, /自动隐藏/);

  const template = JSON.parse(fs.readFileSync(path.resolve('templates/index.json'), 'utf8'));
  assert.equal(template.sections['sale-picks'].settings.show_empty, false);
  assert.equal(template.sections['sale-picks'].settings.hide_sold_out_sale, true);
  assert.equal(template.sections.reviews.settings.show_empty, false);
});

test('yarn-pick-card matches compare_at_price from the same lowest-price variant when target_variant is omitted', async () => {
  const engine = createEngine({ request: { locale: { iso_code: 'zh-CN' }, page_type: 'collection' } });
  const renderCard = (product) => engine.renderFile('yarn-pick-card', {
    card_product: product,
    show_discount: true,
  });

  // 色 A 售价 ¥500 划线 ¥2000、色 B 售价 ¥800 划线 ¥900：商品级 compare_at_price=¥900，卡片须用色 A 自身的 ¥2000 与 -75%。
  const mixedCompare = {
    ...makeProduct({
      id: 21,
      handle: 'yarn-mixed-compare',
      title: '多价差折扣线',
      price: 50000,
      compareAtPrice: 90000,
      available: true,
      variants: [
        { id: 2101, title: 'A', price: 50000, compare_at_price: 200000, available: true },
        { id: 2102, title: 'B', price: 80000, compare_at_price: 90000, available: true },
      ],
    }),
    price_varies: true,
    compare_at_price_varies: true,
  };
  const mixedHtml = await renderCard(mixedCompare);
  assert.match(mixedHtml, /<span class="yx-product-card__off">-75%<\/span>/);
  assert.match(mixedHtml, /<s class="yx-product-card__was">¥2000<\/s>/);
  assert.doesNotMatch(mixedHtml, /-44%|<s class="yx-product-card__was">¥900<\/s>/);

  // 最低价变体无划线价，其它更贵变体有划线价：卡片不得拼凑显示划线价与折扣角标。
  const lowestNoCompare = {
    ...makeProduct({
      id: 22,
      handle: 'yarn-lowest-no-compare',
      title: '最低价无折扣线',
      price: 50000,
      compareAtPrice: 90000,
      available: true,
      variants: [
        { id: 2201, title: 'A', price: 50000, compare_at_price: null, available: true },
        { id: 2202, title: 'B', price: 80000, compare_at_price: 90000, available: true },
      ],
    }),
    price_varies: true,
    compare_at_price_varies: false,
  };
  const noCompareHtml = await renderCard(lowestNoCompare);
  assert.doesNotMatch(noCompareHtml, /yx-product-card__off/);
  assert.doesNotMatch(noCompareHtml, /yx-product-card__was/);

  // 同最低价有缺货与有货两个变体时，优先取有货变体的划线价。
  const preferAvail = {
    ...makeProduct({
      id: 23,
      handle: 'yarn-prefer-avail',
      title: '同价优先有货线',
      price: 50000,
      compareAtPrice: 100000,
      available: true,
      variants: [
        { id: 2301, title: 'A-售罄', price: 50000, compare_at_price: 100000, available: false },
        { id: 2302, title: 'B-有货', price: 50000, compare_at_price: 200000, available: true },
      ],
    }),
    price_varies: false,
    compare_at_price_varies: true,
  };
  const preferAvailHtml = await renderCard(preferAvail);
  assert.match(preferAvailHtml, /<span class="yx-product-card__off">-75%<\/span>/);
  assert.match(preferAvailHtml, /<s class="yx-product-card__was">¥2000<\/s>/);
});

test('yarn-pick-card prefers product card_image/featured_image over target_variant image and falls back when product has no cover', async () => {
  const engine = createEngine({ request: { locale: { iso_code: 'zh-CN' }, page_type: 'index' } });
  const targetVariant = {
    id: 3101,
    title: '01# 米白',
    price: 42500,
    compare_at_price: 50000,
    available: true,
    url: '/zh/products/yarn-loop?variant=3101',
    featured_image: { src: '/img/swatch-01.png' },
  };

  const withCardImage = makeProduct({
    id: 31,
    handle: 'yarn-loop',
    title: '【立体圈圈纱】くるくるループ',
    price: 42500,
    compareAtPrice: 50000,
    featuredImage: { src: '/img/real-main.jpg' },
    variants: [targetVariant],
  });
  withCardImage.metafields = { yarn: { card_image: { value: { src: '/img/scene-card.jpg' } } } };

  const sceneHtml = await engine.renderFile('yarn-pick-card', {
    card_product: withCardImage,
    target_variant: targetVariant,
    show_discount: true,
  });
  assert.match(sceneHtml, /<img src="\/img\/scene-card\.jpg"/);

  const withFeaturedOnly = makeProduct({
    id: 32,
    handle: 'yarn-loop',
    title: '【立体圈圈纱】くるくるループ',
    price: 42500,
    compareAtPrice: 50000,
    featuredImage: { src: '/img/real-main.jpg' },
    variants: [targetVariant],
  });
  const featuredHtml = await engine.renderFile('yarn-pick-card', {
    card_product: withFeaturedOnly,
    target_variant: targetVariant,
    show_discount: true,
  });
  assert.match(featuredHtml, /<img src="\/img\/real-main\.jpg"/);

  const withoutProductCover = makeProduct({
    id: 33,
    handle: 'yarn-loop',
    title: '【立体圈圈纱】くるくるループ',
    price: 42500,
    compareAtPrice: 50000,
    featuredImage: null,
    variants: [targetVariant],
  });
  const fallbackHtml = await engine.renderFile('yarn-pick-card', {
    card_product: withoutProductCover,
    target_variant: targetVariant,
    show_discount: true,
  });
  assert.match(fallbackHtml, /<img src="\/img\/swatch-01\.png"/);
});

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Liquid } = require('liquidjs');

const ROOT = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const field = (value) => ({ value });

function stripJsonComments(raw) {
  return raw.replace(/^\s*\/\*[\s\S]*?\*\//, '');
}

function loadTranslations(locale) {
  const file = locale === 'en' ? 'en.default.json' : `${locale}.json`;
  return JSON.parse(stripJsonComments(read(path.join('locales', file))));
}

function createLiquidEngine(locale = 'zh-CN', extraGlobals = {}) {
  const translations = loadTranslations(locale);
  const prefix = locale === 'ja' ? '' : `/${locale === 'zh-CN' ? 'zh' : locale}`;
  const engine = new Liquid({
    root: [path.join(ROOT, 'snippets')],
    extname: '.liquid',
    strictFilters: true,
    globals: {
      section: { id: 'overseas-test', settings: { color_scheme: 'scheme-1', padding_top: 0, padding_bottom: 0 } },
      settings: { yarn_line_url: '', show_vendor: false, cart_type: 'drawer', currency_code_enabled: true },
      routes: {
        root_url: prefix || '/',
        cart_url: `${prefix}/cart`,
        cart_add_url: `${prefix}/cart/add`,
        all_products_collection_url: `${prefix}/collections/all`,
        account_login_url: `${prefix}/account/login`,
      },
      pages: { kits: { url: `${prefix}/pages/kits` }, contact: { url: `${prefix}/pages/contact` } },
      request: { page_type: 'product' },
      localization: { language: { iso_code: locale } },
      shop: { taxes_included: false, customer_accounts_enabled: false, metaobjects: { knit_kit: { values: [] } } },
      ...extraGlobals,
    },
  });

  engine.registerFilter('t', (key, ...pairs) => {
    let text = key.split('.').reduce((val, part) => val?.[part], translations);
    const values = Object.fromEntries(pairs.filter(Array.isArray));
    if (text && typeof text === 'object') text = text[Number(values.count) === 1 ? 'one' : 'other'];
    if (typeof text !== 'string') throw new Error(`Missing translation (${locale}): ${key}`);
    return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => String(values[k] ?? ''));
  });
  engine.registerFilter('asset_url', (name) => `/assets/${name}`);
  engine.registerFilter('stylesheet_tag', (href) => `<link rel="stylesheet" href="${href}">`);
  engine.registerFilter('image_url', (img, ...pairs) => {
    const opts = Object.fromEntries(pairs.filter(Array.isArray));
    const src = typeof img === 'string' ? img : (img?.src || '');
    return opts.width ? `${src}?width=${opts.width}` : src;
  });
  engine.registerFilter('image_tag', (src, ...pairs) => {
    const opts = Object.fromEntries(pairs.filter(Array.isArray));
    const attrs = Object.entries(opts)
      .map(([k, v]) => (v === '' ? k : `${k}="${String(v).replace(/"/g, '&quot;')}"`))
      .join(' ');
    return `<img src="${src}"${attrs ? ` ${attrs}` : ''}>`;
  });
  engine.registerFilter('money', (cents) => `¥${Math.round(Number(cents || 0) / 100).toLocaleString('en-US')}`);
  engine.registerFilter('money_with_currency', (cents) => `¥${Math.round(Number(cents || 0) / 100).toLocaleString('en-US')} JPY`);
  engine.registerFilter('money_without_trailing_zeros', (cents) => `¥${Math.round(Number(cents || 0) / 100).toLocaleString('en-US')}`);
  engine.registerFilter('json', (v) => JSON.stringify(v));
  engine.registerFilter('inline_asset_content', (name) => `<svg data-asset="${name}"></svg>`);
  engine.registerFilter('standard_event_data', () => '{}');
  engine.registerFilter('item_count_for_variant', () => 1);
  engine.registerFilter('metafield_tag', (v) => String(v ?? ''));
  engine.registerTag('paginate', {
    parse(tagToken, remainTokens) {
      this.tpls = [];
      const stream = this.liquid.parser.parseStream(remainTokens);
      stream
        .on('tag:endpaginate', () => stream.stop())
        .on('template', (tpl) => this.tpls.push(tpl))
        .on('end', () => { throw new Error(`tag ${tagToken.getText()} not closed`); });
      stream.start();
    },
    *render(ctx, emitter) {
      yield this.liquid.renderer.renderTemplates(this.tpls, ctx, emitter);
    },
  });
  return engine;
}

const stripSchema = (tpl) => tpl.replace(/\{%-?\s*schema\s*-?%\}[\s\S]*?\{%-?\s*endschema\s*-?%\}/, '');
const stripStyleTag = (tpl) => tpl.replace(/\{%-?\s*style\s*-?%\}[\s\S]*?\{%-?\s*endstyle\s*-?%\}/g, '');

test('snippets/yarn-variant-overseas.liquid is the single source of truth for overseas variant detection', async () => {
  const engine = createLiquidEngine('zh-CN');
  const check = async (variant) => (await engine.renderFile('yarn-variant-overseas', { variant })).trim();

  assert.equal(
    await check({ inventory_management: 'shopify', inventory_policy: 'continue', inventory_quantity: 0 }),
    'true',
    '0 stock + continue => overseas'
  );
  assert.equal(
    await check({ inventory_management: 'shopify', inventory_policy: 'continue', inventory_quantity: -3 }),
    'true',
    'negative stock + continue => overseas'
  );
  assert.equal(
    await check({ inventory_management: 'shopify', inventory_policy: 'deny', inventory_quantity: 0 }),
    '',
    '0 stock + deny => NOT overseas'
  );
  assert.equal(
    await check({ inventory_management: 'shopify', inventory_policy: 'continue', inventory_quantity: 5 }),
    '',
    'positive stock + continue => NOT overseas (critical counterexample)'
  );
  assert.equal(
    await check({ inventory_management: null, inventory_policy: 'continue', inventory_quantity: 0 }),
    '',
    'untracked inventory => NOT overseas'
  );
  assert.equal(await check(null), '', 'null variant => NOT overseas');

  // All 4 storefront surfaces must delegate to yarn-variant-overseas without duplicating the condition
  for (const file of [
    'sections/main-product.liquid',
    'sections/yarn-kit-page.liquid',
    'sections/main-cart-items.liquid',
    'snippets/cart-drawer.liquid',
  ]) {
    const src = read(file);
    assert.match(src, /render 'yarn-variant-overseas',\s*variant:/, `${file} must call yarn-variant-overseas`);
    assert.doesNotMatch(
      src,
      /inventory_policy\s*==\s*'continue'[\s\S]{0,80}inventory_quantity\s*<=\s*0|inventory_quantity\s*<=\s*0[\s\S]{0,80}inventory_policy\s*==\s*'continue'/,
      `${file} must not duplicate overseas detection logic`
    );
  }
});

test('PDP inventory block renders .yp-overseas inside <p class="product__inventory" role="status"> only for 0-stock continue variants', async () => {
  const mainProduct = read('sections/main-product.liquid');
  const invMatch = mainProduct.match(/\{%- when 'inventory' -%\}([\s\S]*?)\{%- when 'description' -%\}/);
  assert.ok(invMatch, 'inventory block must exist in sections/main-product.liquid');
  const invBlock = invMatch[1];

  // No hardcoded inline colors in inventory block
  assert.doesNotMatch(invBlock, /style="[^"]*color:/i, 'inventory block must use design token classes instead of inline color styles');

  const renderInv = async (variant, locale = 'zh-CN') => {
    const engine = createLiquidEngine(locale);
    return engine.parseAndRender(invBlock, {
      product: { selected_or_first_available_variant: variant },
      block: { shopify_attributes: '', settings: { text_style: 'body', inventory_threshold: 10, show_inventory_quantity: true } },
    });
  };

  // Case 1: 0 stock + continue => renders .yp-overseas inside <p class="product__inventory" role="status">
  for (const [locale, expectedText] of [
    ['ja', '海外倉庫からのお取り寄せ品です（お届け目安：7〜12営業日）'],
    ['zh-CN', '海外仓调货商品，预计 7–12 个工作日送达'],
    ['en', 'Ships from our overseas warehouse (est. 7–12 business days)'],
  ]) {
    const html = await renderInv(
      { inventory_management: 'shopify', inventory_policy: 'continue', inventory_quantity: 0 },
      locale
    );
    const pOpen = html.match(/<p\b[^>]*>/)?.[0] || '';
    assert.match(pOpen, /class="product__inventory"/, 'outer <p> keeps stable class without variant-state modifiers');
    assert.doesNotMatch(pOpen, /yp-overseas/, 'status class must live inside <p> so product-info.js innerHTML swap updates it');
    assert.match(pOpen, /role="status"/);
    assert.equal([...html.matchAll(/role="status"/g)].length, 1, 'must not add a nested role="status"');
    assert.doesNotMatch(html, /aria-live=/, 'must not add nested aria-live');
    assert.match(html, /<span class="yp-overseas">[\s\S]*?<span class="yp-overseas__text">/);
    assert.ok(html.includes(expectedText), `${locale} should include approved overseas text`);
  }

  // Case 2: 0 stock + deny => NOT overseas
  const denyZero = await renderInv({ inventory_management: 'shopify', inventory_policy: 'deny', inventory_quantity: 0 });
  assert.doesNotMatch(denyZero, /yp-overseas/);
  assert.ok(denyZero.includes('缺货'));

  // Case 3: positive stock + continue (critical counterexample) => NOT overseas
  const posContinue = await renderInv({ inventory_management: 'shopify', inventory_policy: 'continue', inventory_quantity: 5 });
  assert.doesNotMatch(posContinue, /yp-overseas/);
  assert.doesNotMatch(posContinue, /海外仓/);

  // Case 4: positive stock + deny => NOT overseas
  const posDeny = await renderInv({ inventory_management: 'shopify', inventory_policy: 'deny', inventory_quantity: 12 });
  assert.doesNotMatch(posDeny, /yp-overseas/);
});

test('kit page renders recipe tile badge and colorway notice only for colorways containing an overseas yarn', async () => {
  const yarn = { id: 301, title: 'CloudYarn', url: '/products/cloud', featured_image: { src: '/y.jpg' } };
  const vOverseas = {
    id: 3011,
    available: true,
    price: 120000,
    title: '01',
    inventory_management: 'shopify',
    inventory_policy: 'continue',
    inventory_quantity: 0,
    url: '/products/cloud?variant=3011',
    product: yarn,
    featured_image: { src: '/y1.jpg' },
  };
  const vJapan = {
    id: 3012,
    available: true,
    price: 120000,
    title: '02',
    inventory_management: 'shopify',
    inventory_policy: 'deny',
    inventory_quantity: 10,
    url: '/products/cloud?variant=3012',
    product: yarn,
    featured_image: { src: '/y2.jpg' },
  };
  const vPosContinue = {
    id: 3013,
    available: true,
    price: 120000,
    title: '03',
    inventory_management: 'shopify',
    inventory_policy: 'continue',
    inventory_quantity: 4,
    url: '/products/cloud?variant=3013',
    product: yarn,
    featured_image: { src: '/y3.jpg' },
  };

  const colorways = [
    { name: field('Overseas Mix'), image: field({ src: '/cw1.jpg' }), yarn_1: field(vOverseas), qty_1: field(2), yarn_2: field(vJapan), qty_2: field(1), yarn_3: field(null), qty_3: field(0) },
    { name: field('Japan Stock'), image: field({ src: '/cw2.jpg' }), yarn_1: field(vJapan), qty_1: field(2), yarn_2: field(null), qty_2: field(0), yarn_3: field(null), qty_3: field(0) },
    { name: field('Pos Continue'), image: field({ src: '/cw3.jpg' }), yarn_1: field(vPosContinue), qty_1: field(2), yarn_2: field(null), qty_2: field(0), yarn_3: field(null), qty_3: field(0) },
  ];
  colorways.count = 3;

  const metaobject = {
    system: { id: 'gid://shopify/Metaobject/7777', handle: 'overseas-kit', url: '/pages/kits/overseas-kit' },
    title: field('Cloud Bag Kit'),
    summary: field('Soft knit bag'),
    cover: field({ src: '/cover.jpg' }),
    gallery: field([]),
    colorways: { value: colorways },
    video_url: field(''),
    tools: field('6mm'),
    finished_product: field(null),
    description: field('Details'),
  };

  const engine = createLiquidEngine('zh-CN', {
    metaobject,
    shop: { taxes_included: false, metaobjects: { knit_kit: { values: [metaobject] } } },
  });
  const html = await engine.parseAndRender(stripSchema(read('sections/yarn-kit-page.liquid')), { metaobject });

  const panels = [...html.matchAll(/<div class="yk-cw-panel" data-kit-panel="(\d+)"[\s\S]*?(?=<div class="yk-cw-panel"|<div class="yk-page__buy">)/g)];
  assert.equal(panels.length, 3);

  // Panel 1: contains 1 overseas yarn + 1 Japan yarn -> 1 colorway notice + 1 tile badge
  assert.match(panels[0][0], /class="yk-overseas-notice"/);
  assert.ok(panels[0][0].includes('海外仓调货商品，预计 7–12 个工作日送达'));
  assert.equal([...panels[0][0].matchAll(/class="yk-yarn-tile__overseas"/g)].length, 1);
  assert.ok(panels[0][0].includes('海外仓调货（预计 7–12 个工作日）'));

  // Panel 2: Japan stock only -> no overseas markers
  assert.doesNotMatch(panels[1][0], /yk-overseas-notice|yk-yarn-tile__overseas/);

  // Panel 3: positive stock + continue -> no overseas markers
  assert.doesNotMatch(panels[2][0], /yk-overseas-notice|yk-yarn-tile__overseas/);
});

test('cart page and cart drawer render overseas notice only for 0-stock continue items', async () => {
  const makeItem = (index, title, variant) => ({
    index,
    key: `key-${index}:abc`,
    variant_id: variant.id,
    quantity: 1,
    title,
    url: `/products/item-${index}`,
    url_to_remove: `/cart/change?line=${index + 1}&quantity=0`,
    original_price: 98000,
    final_price: 98000,
    original_line_price: 98000,
    final_line_price: 98000,
    properties: {},
    options_with_values: [],
    line_level_discount_allocations: [],
    selling_plan_allocation: null,
    parent_relationship: { parent: null },
    instructions: { can_update_quantity: true, can_remove: true },
    image: null,
    product: { id: 400 + index, title, has_only_default_variant: true, vendor: 'hitoami', metafields: { yarn: {} } },
    variant: {
      ...variant,
      quantity_rule: { min: 1, max: null, increment: 1 },
      quantity_price_breaks: [],
    },
  });

  const cart = {
    item_count: 3,
    total_price: 294000,
    cart_level_discount_applications: [],
    taxes_included: true,
    duties_included: false,
    note: '',
    items: [
      makeItem(0, 'Overseas Yarn', { id: 1, available: true, inventory_management: 'shopify', inventory_policy: 'continue', inventory_quantity: 0 }),
      makeItem(1, 'Deny Zero Yarn', { id: 2, available: false, inventory_management: 'shopify', inventory_policy: 'deny', inventory_quantity: 0 }),
      makeItem(2, 'Pos Continue Yarn', { id: 3, available: true, inventory_management: 'shopify', inventory_policy: 'continue', inventory_quantity: 8 }),
    ],
  };

  const engine = createLiquidEngine('zh-CN', { cart, collections: {}, customer: null });

  const cartPageHtml = await engine.parseAndRender(stripStyleTag(stripSchema(read('sections/main-cart-items.liquid'))), { cart });
  const cartPageNotices = [...cartPageHtml.matchAll(/class="yarn-cart-overseas"/g)];
  assert.equal(cartPageNotices.length, 1, 'cart page renders overseas notice for exactly 1 item');
  assert.ok(cartPageHtml.includes('海外仓调货（预计 7–12 个工作日）'));
  const cartRow1 = cartPageHtml.match(/id="CartItem-1"[\s\S]*?<\/tr>/)?.[0] || '';
  const cartRow2 = cartPageHtml.match(/id="CartItem-2"[\s\S]*?<\/tr>/)?.[0] || '';
  const cartRow3 = cartPageHtml.match(/id="CartItem-3"[\s\S]*?<\/tr>/)?.[0] || '';
  assert.match(cartRow1, /yarn-cart-overseas/);
  assert.doesNotMatch(cartRow2, /yarn-cart-overseas/);
  assert.doesNotMatch(cartRow3, /yarn-cart-overseas/);

  const drawerHtml = await engine.renderFile('cart-drawer', { cart });
  const drawerNotices = [...drawerHtml.matchAll(/class="yarn-cart-overseas"/g)];
  assert.equal(drawerNotices.length, 1, 'cart drawer renders overseas notice for exactly 1 item');
  const drawerRow1 = drawerHtml.match(/id="CartDrawer-Item-1"[\s\S]*?<\/tr>/)?.[0] || '';
  const drawerRow2 = drawerHtml.match(/id="CartDrawer-Item-2"[\s\S]*?<\/tr>/)?.[0] || '';
  const drawerRow3 = drawerHtml.match(/id="CartDrawer-Item-3"[\s\S]*?<\/tr>/)?.[0] || '';
  assert.match(drawerRow1, /yarn-cart-overseas/);
  assert.doesNotMatch(drawerRow2, /yarn-cart-overseas/);
  assert.doesNotMatch(drawerRow3, /yarn-cart-overseas/);
});

test('CSS unhides .product__inventory:has(.yp-overseas) with higher specificity and zero hardcoded rgb/hex literals', () => {
  const pdpCss = read('assets/yarn-pdp.css');
  const ctxCss = read('assets/yarn-product-context.css');
  const kitCss = read('assets/yarn-kit-pdp.css');
  const cartCss = read('assets/yarn-cart.css');

  const hideMobileIdx = pdpCss.indexOf('product-info.yarn-product-page.yarn-product-page--yarn .product__info-container > .product__inventory,');
  const hideDesktopIdx = pdpCss.indexOf('product-info.yarn-product-page--yarn .product__info-container > :is(.product__text, .product__inventory, .product__view-details)');
  const unhideRule = pdpCss.match(
    /product-info\.yarn-product-page\.yarn-product-page--yarn \.product__info-container > \.product__inventory:has\(\.yp-overseas\)\s*\{([^}]*)\}/
  );
  assert.ok(hideMobileIdx !== -1 && hideDesktopIdx !== -1, 'existing yarn PDP hide rules remain intact for Japan stock');
  assert.ok(unhideRule, 'yarn-pdp.css must define high-specificity :has(.yp-overseas) unhide rule');
  assert.ok(unhideRule.index > hideMobileIdx && unhideRule.index > hideDesktopIdx, ':has(.yp-overseas) unhide rule must appear after hide rules');
  assert.match(unhideRule[1], /display:\s*flex;/);
  assert.match(unhideRule[1], /visibility:\s*visible;/);

  const overseasBlocks = [
    ['assets/yarn-pdp.css', unhideRule[0]],
    ['assets/yarn-product-context.css', ctxCss.match(/product-info\.yarn-product-page \.product__inventory \.yp-inv-dot--in[\s\S]*?\.yp-overseas__text\s*\{[^}]*\}/)?.[0]],
    ['assets/yarn-kit-pdp.css', kitCss.match(/\.yk-yarn-tile__overseas\s*\{[\s\S]*?\.yk-overseas-notice__text\s*\{[^}]*\}/)?.[0]],
    ['assets/yarn-cart.css', cartCss.match(/\.yarn-cart-overseas\s*\{[\s\S]*?\.yarn-cart-overseas__dot \.icon-inventory-status circle:first-of-type\s*\{[^}]*\}/)?.[0]],
  ];

  for (const [file, block] of overseasBlocks) {
    assert.ok(block, `${file} must contain expected overseas CSS block`);
    assert.doesNotMatch(block, /#[\da-f]{3,8}\b/i, `${file} overseas styles must not hardcode hex colors`);
    assert.doesNotMatch(block, /\b(?:rgba?|hsla?)\(/i, `${file} overseas styles must not hardcode rgb/hsl colors`);
  }
});

test('trilingual overseas copy is synchronized across ja / zh-CN / en with official 7–12 business days and no raw arrows', () => {
  const ja = loadTranslations('ja');
  const zh = loadTranslations('zh-CN');
  const en = loadTranslations('en');

  assert.deepEqual(Object.keys(ja.yarn_pdp).sort(), Object.keys(en.yarn_pdp).sort());
  assert.deepEqual(Object.keys(zh.yarn_pdp).sort(), Object.keys(en.yarn_pdp).sort());

  const values = [
    ['ja products.product.inventory_out_of_stock_continue_selling', ja.products.product.inventory_out_of_stock_continue_selling],
    ['zh-CN products.product.inventory_out_of_stock_continue_selling', zh.products.product.inventory_out_of_stock_continue_selling],
    ['en products.product.inventory_out_of_stock_continue_selling', en.products.product.inventory_out_of_stock_continue_selling],
    ['ja yarn_pdp.overseas_short', ja.yarn_pdp.overseas_short],
    ['zh-CN yarn_pdp.overseas_short', zh.yarn_pdp.overseas_short],
    ['en yarn_pdp.overseas_short', en.yarn_pdp.overseas_short],
  ];

  for (const [label, text] of values) {
    assert.equal(typeof text, 'string', `${label} must be a string`);
    assert.ok(text.trim().length > 0, `${label} must not be empty`);
    assert.match(text, /7[〜–-]12/, `${label} must state the official 7–12 business days estimate`);
    assert.doesNotMatch(text, /7[〜–-]10/, `${label} must not use outdated 7–10 days copy`);
    assert.doesNotMatch(text, /[→↗]/, `${label} must not contain raw arrow characters`);
  }
});

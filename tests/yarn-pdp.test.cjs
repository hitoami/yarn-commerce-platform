const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { setQuantity, formatMoney } = require('../assets/yarn-pdp.js');

const read = (path) => fs.readFileSync(path, 'utf8');
const input = (attrs) => {
  const events = [];
  return { dataset: {}, min: '', max: '', step: '', value: '', ...attrs, events, dispatchEvent: (event) => events.push(event.type) };
};

test('usage fill and sticky stepper respect the Variant quantity rule', () => {
  const plain = input({ min: '1', step: '1' });
  assert.equal(setQuantity(plain, 3), 3);
  assert.equal(plain.value, 3);
  assert.deepEqual(plain.events, ['change']);
  assert.equal(setQuantity(input({ min: '1', step: '1' }), 0), 1);
  assert.equal(setQuantity(input({ dataset: { min: '2', max: '6' }, step: '2' }), 5), 6);
  assert.equal(setQuantity(input({ dataset: { min: '2', max: '6' }, step: '2' }), 9), 6);
  // Rise lowers max by what is already in the cart; the live attribute wins over the Variant rule.
  assert.equal(setQuantity(input({ dataset: { min: '1', max: '10' }, min: '1', max: '4', step: '1' }), 6), 4);
});

test('sticky total follows the shop money format in minor units', () => {
  assert.equal(formatMoney(660000, '¥{{amount_no_decimals}}'), '¥6,600');
  assert.equal(formatMoney(220000, '¥{{ amount_no_decimals }} JPY'), '¥2,200 JPY');
  assert.equal(formatMoney(123456, '€{{amount_with_comma_separator}}'), '€1.234,56');
  assert.equal(formatMoney(123456, '${{amount}}'), '$1,234.56');
});

test('only yarn products get the new layout, and it stays on the native product form', () => {
  const section = read('sections/main-product.liquid');
  assert.match(section, /render 'yarn-product-kind', product: product/);
  assert.match(section, /if product_kind == 'yarn'\s+assign yarn_pdp = true\s+elsif product_kind == blank and yarn_collection_handles contains 'yarn'\s+assign yarn_pdp = true/);
  assert.match(section, /\{%-? if yarn_pdp -?%\}\s+\{% render 'yarn-pdp-details'/);
  const sticky = read('snippets/yarn-pdp-sticky-buy.liquid');
  assert.doesNotMatch(sticky, /<form|name="(id|quantity)"|form=/, 'sticky bar must not become a second form');
  const js = read('assets/yarn-pdp.js');
  assert.match(js, /ProductSubmitButton-\$\{this\.sectionId\}/);
  assert.match(js, /button\.click\(\)/);
  assert.doesNotMatch(js, /fetch\(|localStorage|sessionStorage|\/cart\/add/);
});

test('lower yarn blocks read Shopify data only and render nothing when it is missing', () => {
  const details = read('snippets/yarn-pdp-details.liquid');
  for (const field of ['fiber', 'composition', 'ball_weight_g', 'ball_length_m', 'thickness', 'color_type', 'works', 'care']) {
    assert.match(details, new RegExp(`y\\.${field}(\\.value|\\b)`), field);
  }
  for (const retired of ['material', 'gauge', 'needle_knit', 'needle_crochet', 'needle_size', 'usage_estimates']) {
    assert.doesNotMatch(details, new RegExp(`y\\.${retired}\\.value`), retired);
  }
  assert.match(details, /spec_rows contains 'yp-yarn-spec__row'/);
  assert.match(details, /<details class="yp-acc__item" open>[\s\S]*YarnSpec-/);
  assert.ok(details.indexOf('YarnAbout-') < details.indexOf('YarnSpec-'), 'Scheme 1A left column: About above Specs');
  assert.ok(details.indexOf('YarnCare-') < details.indexOf('YarnWorks-'), 'Scheme 1A right column: Care above Works');
  assert.match(details, /work_cards contains 'yx-project-pick'/);
  assert.match(details, /care_lines != blank/);
  assert.match(details, /shop\.metaobjects\.knit_kit\.values/);
  assert.match(details, /kit\.colorways\.value/);
  const checklist = read('snippets/yarn-pdp-checklist.liquid');
  assert.doesNotMatch(checklist, /ball_weight_g|composition|usage_estimates/, 'checklist does not duplicate spec table');
  assert.doesNotMatch(checklist, /class="yp-trust"/, 'Scheme 1A removes the buy-box trust bar');
  const markup = details.replace(/\{%-?\s*comment\s*-?%\}[\s\S]*?\{%-?\s*endcomment\s*-?%\}/g, '');
  assert.doesNotMatch(markup, /团|玉|\d+\s*(g|m|mm|cm)\b/, 'no hard-coded demo specs or counts');
});

test('yarn PDP copy exists in ja, zh-CN and en', () => {
  const strip = (text) => text.replace(/^\/\*[\s\S]*?\*\/\s*/, '');
  const [en, ja, zh] = ['en.default', 'ja', 'zh-CN'].map((locale) => JSON.parse(strip(read(`locales/${locale}.json`))).yarn_pdp);
  assert.deepEqual(Object.keys(ja).sort(), Object.keys(en).sort());
  assert.deepEqual(Object.keys(zh).sort(), Object.keys(en).sort());
  assert.equal(zh.usage_heading, '要买几团？');
  assert.notEqual(ja.usage_heading, en.usage_heading);
  assert.equal(ja.about_read_more, '続きを読む');
  assert.equal(ja.about_show_less, '閉じる');
  assert.equal(zh.about_read_more, '展开全文');
  assert.equal(zh.about_show_less, '收起');
  assert.equal(en.about_read_more, 'Read more');
  assert.equal(en.about_show_less, 'Show less');
  assert.equal(ja.oos_colors_toggle.other, '現在在庫切れ（{{ count }}色）');
  assert.equal(zh.oos_colors_toggle.other, '目前缺货（{{ count }} 色）');
  assert.equal(en.oos_colors_toggle.one, 'Out of stock ({{ count }} color)');
  assert.equal(en.oos_colors_toggle.other, 'Out of stock ({{ count }} colors)');
});

test('swatch input renders visible number below swatch only when label_text is passed, preserving facets', () => {
  const swatchInput = read('snippets/swatch-input.liquid');
  assert.match(swatchInput, /if label_text != blank/);
  assert.match(swatchInput, /swatch-input__label--labeled/);
  assert.match(swatchInput, /<span class="swatch-input__value">\{\{ label_text \}\}<\/span>/);
  const options = read('snippets/product-variant-options.liquid');
  assert.match(options, /label_text:\s*escaped_value/);
  assert.match(options, /help_text:\s*label_unavailable/);
  const facets = read('snippets/facets.liquid');
  assert.doesNotMatch(facets, /label_text:/, 'facets swatch-input stays compact without below-circle label');
});

test('color option grouping only applies when other options have a single value and removes slash', () => {
  const picker = read('snippets/product-variant-picker.liquid');
  assert.match(picker, /other_option\.values\.size > 1/);
  assert.match(picker, /yp-color-options--split/);
  assert.match(picker, /yp-color-options--all-out/);
  assert.match(picker, /<details class="yp-oos-group"\{% if selected_is_unavailable %\} open\{% endif %\}>/);
  const css = read('assets/yarn-product-context.css');
  assert.match(css, /\.yp-color-options--all-out\s+\.swatch-input__input\.visually-disabled\s*\+\s*\.swatch-input__label\s+\.swatch::after/);
  assert.match(css, /\.yp-color-options--split\s+\.swatch-input__input\.visually-disabled\s*\+\s*\.swatch-input__label\s+\.swatch::after/);
});

test('desktop about clamp uses accessible button and desktop-only truncation', () => {
  const details = read('snippets/yarn-pdp-details.liquid');
  assert.match(details, /<yarn-about-clamp\b/);
  assert.match(details, /<button[^>]*type="button"[^>]*aria-expanded="false"[^>]*aria-controls="YarnAboutText-\{\{ section_id \}\}"/s);
  assert.match(details, /yarn_pdp\.about_read_more/);
  assert.match(details, /yarn_pdp\.about_show_less/);
  const js = read('assets/yarn-pdp.js');
  assert.match(js, /customElements\.define\('yarn-about-clamp', YarnAboutClamp\)/);
  assert.match(js, /scrollIntoView\(\{\s*block:\s*'nearest'\s*\}\)/);
});

test('PDP hero polish hides single-value options, folds long color walls, removes check_kits, and uses LINE icon on sold-out card', () => {
  const picker = read('snippets/product-variant-picker.liquid');
  assert.match(picker, /yp-option-single-hidden/);
  assert.match(picker, /unavailable_count > 10/);
  assert.match(picker, /available_count > 20/);
  assert.match(picker, /data-swatch-toggle/);
  const js = read('assets/yarn-pdp.js');
  assert.match(js, /\[data-swatch-toggle\]/);
  const checklist = read('snippets/yarn-pdp-checklist.liquid');
  assert.doesNotMatch(checklist, /check_kits/, 'check_kits row removed from hero buy box');
  const status = read('snippets/yarn-pdp-status.liquid');
  assert.match(status, /line-brand-icon\.png/);
  const section = read('sections/main-product.liquid');
  assert.match(section, /yp-yarn--sold-out/);
  assert.match(section, /yp-yarn-badge--meta/);
  assert.match(section, /yp-yarn-subtitle/);
  const protoCss = read('assets/yarn-prototype.css');
  assert.match(protoCss, /\.quantity__button:focus[\s\S]*background-color:\s*transparent/);
});

test('PDP renders full product.title directly and reads subtitle from yarn.subtitle metafield', async () => {
  const { Liquid } = require('liquidjs');
  const section = read('sections/main-product.liquid');
  assert.match(section, /yp_y\.subtitle\.value/);
  assert.doesNotMatch(section, /display_title/, 'main title comes directly from Shopify product.title');
  assert.doesNotMatch(section, /split:\s*'】'/, 'must not strip 【...】 prefix from product.title');
  assert.doesNotMatch(section, /split:\s*'｜'/, 'must not split product.title on ｜');

  const titleBlockMatch = section.match(/\{%- when 'title' -%\}([\s\S]*?)\{%- when 'price' -%\}/);
  assert.ok(titleBlockMatch, 'title block should exist in main-product.liquid');
  const engine = new Liquid();
  engine.registerFilter('t', (key) => key);

  const renderTitle = (product) => engine.parseAndRender(titleBlockMatch[1], {
    product,
    product_title: product.title,
    yarn_pdp: true,
    yarn_collection_handles: ['yarn'],
    block: { shopify_attributes: '' },
  });

  const fullBackendTitle = '【柔软蓬松・羊毛混纺】雪ちゃん（纯色）｜秋冬毛绒编织线｜100g';
  const withoutSubtitle = await renderTitle({
    title: fullBackendTitle,
    url: '/products/mvp-yarn-18',
    metafields: { yarn: {} },
  });
  assert.match(withoutSubtitle, new RegExp(`<h1>${fullBackendTitle}</h1>`));
  assert.doesNotMatch(withoutSubtitle, /yp-yarn-subtitle/);

  const withSubtitle = await renderTitle({
    title: fullBackendTitle,
    url: '/products/mvp-yarn-18',
    metafields: {
      yarn: {
        subtitle: { value: '秋冬毛绒编织线' },
      },
    },
  });
  assert.match(withSubtitle, new RegExp(`<h1>${fullBackendTitle}</h1>`));
  assert.match(withSubtitle, /<p class="yp-yarn-subtitle" data-proof-content>秋冬毛绒编织线<\/p>/);
});

test('PDP related products reuse homepage yarn-pick-card and keep recommendation tracking', () => {
  const section = read('sections/related-products.liquid');
  assert.match(section, /\{\{\s*'yarn-cards\.css'\s*\|\s*asset_url\s*\|\s*stylesheet_tag\s*\}\}/);
  assert.match(section, /render 'yarn-pick-card', card_product: recommendation, beginner: rec_beginner, card_kind: rec_kind/);
  assert.match(section, /render 'yarn-pick-card', card_product: recommendation, handmade: true/);
  assert.doesNotMatch(section, /render 'card-product'/);
  assert.match(section, /<li class="grid__item related-products__item">/);
  assert.match(section, /<product-component view-event-payload="\{\{ recommendation \| standard_event_data: 'view', context: 'recommendation' \| escape \}\}">/);
  const css = read('assets/section-related-products.css');
  assert.match(css, /\.related-products-section\s*\{[\s\S]*background:\s*var\(--yarn-bg-page\)/);
  assert.match(css, /\.related-products__grid > \.grid__item\s*\{[\s\S]*width:\s*auto/);
  const globalJs = read('assets/global.js');
  assert.match(globalJs, /this\.innerHTML = recommendations\.innerHTML;\s*window\.YarnFavorites\?\.render\?\.\(\);/);
});

test('cards render full Shopify product.title without splitting or clamping while kit yarn rows still clamp', () => {
  const pickCard = read('snippets/yarn-pick-card.liquid');
  const kitCard = read('snippets/yarn-project-pick-card.liquid');
  const cardsCss = read('assets/yarn-cards.css');
  assert.doesNotMatch(pickCard, /split:\s*'】'|split:\s*'｜'|split:\s*'\|'/);
  assert.doesNotMatch(kitCard, /split:\s*'】'|split:\s*'｜'|split:\s*'\|'/);
  assert.doesNotMatch(cardsCss, /\.yx-product-card__title[^{]*\{[^}]*-webkit-line-clamp/);
  assert.match(cardsCss, /\.yx-project-pick__yarn[\s\S]*-webkit-line-clamp:\s*2/);
});

test('mobile PDP unifies accordion rhythm, masks scrolled header top gap, and shows selected variant in sticky bar', () => {
  const pdpCss = read('assets/yarn-pdp.css');
  assert.match(pdpCss, /@media \(max-width: 989px\) \{[\s\S]*?\.yp-acc--editorial \.yp-acc__item \{[\s\S]*?border-bottom: 1px solid var\(--yarn-border-subtle\);/);
  assert.match(pdpCss, /@media \(max-width: 989px\) \{[\s\S]*?\.yp-yarn-details \.yp-acc__summary \.yarn-spot \{[\s\S]*?width: 36px;\s*height: 36px;/);
  assert.match(pdpCss, /\.yp-sticky\[data-visible='true'\] \{[^}]*box-shadow:/);
  assert.match(pdpCss, /\.yp-sticky__qty \{[^}]*border: 1px solid var\(--yarn-border-card\);/);

  const stickyLiquid = read('snippets/yarn-pdp-sticky-buy.liquid');
  assert.match(stickyLiquid, /class="yp-sticky__selected"/);
  assert.match(stickyLiquid, /class="yp-sticky__actions"/);

  const headerCss = read('assets/yarn-header.css');
  assert.match(headerCss, /grid-template-columns: 34px 70px minmax\(0, 1fr\) 34px 34px 34px;/);
  assert.match(headerCss, /\.section-header\.scrolled-past-header:not\(\.menu-open\)::before \{/);

  const strip = (text) => text.replace(/^\/\*[\s\S]*?\*\/\s*/, '');
  const [en, ja, zh] = ['en.default', 'ja', 'zh-CN'].map((locale) => JSON.parse(strip(read(`locales/${locale}.json`))).yarn_pdp);
  assert.equal(zh.sticky_add, '加入购物车 · {{ price }}');
  assert.equal(ja.sticky_add, 'カートに追加・{{ price }}');
  assert.equal(en.sticky_add, 'Add to cart · {{ price }}');
});

test('PDP status and checklist fall back to contact page without LINE copy/icon when yarn_line_url is blank (B26)', async () => {
  const { Liquid } = require('liquidjs');
  const engine = new Liquid({ root: ['snippets'], extname: '.liquid' });
  engine.registerFilter('t', (key) => key);
  engine.registerFilter('asset_url', (name) => `/assets/${name}`);
  engine.registerFilter('inline_asset_content', () => '<svg></svg>');

  const soldOutProduct = { price: 80000, available: false, has_only_default_variant: true };
  const statusWithLine = await engine.renderFile('yarn-pdp-status', {
    product: soldOutProduct,
    settings: { yarn_line_url: 'https://lin.ee/example' },
    pages: { contact: { url: '/pages/contact' } },
    collections: { yarn: { url: '/collections/yarn' } },
    routes: { all_products_collection_url: '/collections/all' },
  });
  assert.match(statusWithLine, /href="https:\/\/lin\.ee\/example"/);
  assert.match(statusWithLine, /line-brand-icon\.png/);
  assert.match(statusWithLine, /yarn_pdp\.restock_ask_line/);

  const statusFallback = await engine.renderFile('yarn-pdp-status', {
    product: soldOutProduct,
    settings: { yarn_line_url: '' },
    pages: { contact: { url: '/pages/contact' } },
    collections: { yarn: { url: '/collections/yarn' } },
    routes: { all_products_collection_url: '/collections/all' },
  });
  assert.match(statusFallback, /href="\/pages\/contact"/);
  assert.doesNotMatch(statusFallback, /lin\.ee|line-brand-icon|restock_ask_line|target="_blank"/);
  assert.match(statusFallback, /yarn_pdp\.restock_ask_contact/);

  const defaultVarProduct = { price: 80000, available: true, has_only_default_variant: true };
  const checkFallback = await engine.renderFile('yarn-pdp-checklist', {
    product: defaultVarProduct,
    settings: { yarn_line_url: '' },
    pages: { contact: { url: '/pages/contact' } },
  });
  assert.match(checkFallback, /href="\/pages\/contact"/);
  assert.doesNotMatch(checkFallback, /lin\.ee|colour_ask_line|target="_blank"/);
  assert.match(checkFallback, /yarn_pdp\.colour_ask_contact/);
});

test('sticky buy bar prefers multi-value option swatch over hidden single-value spec option (B26)', async () => {
  const { Liquid } = require('liquidjs');
  const engine = new Liquid({ root: ['snippets'], extname: '.liquid' });
  engine.registerFilter('t', (key) => key);
  engine.registerFilter('money', (v) => `¥${Math.round(Number(v) / 100)}`);
  engine.registerFilter('inline_asset_content', () => '<svg></svg>');

  const html = await engine.renderFile('yarn-pdp-sticky-buy', {
    section_id: 'sec1',
    product_title: 'Test Yarn',
    shop: { money_format: '¥{{amount_no_decimals}}' },
    product: {
      has_only_default_variant: false,
      selected_or_first_available_variant: {
        price: 50000,
        available: true,
        title: '100g / 01 Cream',
        quantity_rule: { min: 1 },
      },
      options_with_values: [
        { name: 'Weight', values: ['100g'], selected_value: { toString: () => '100g', swatch: null } },
        { name: 'Color', values: ['01 Cream', '02 Rose'], selected_value: { toString: () => '01 Cream', swatch: { color: '#f5efe6', image: null } } },
      ],
    },
  });
  assert.match(html, /class="yp-sticky__swatch"[^>]*background-color:\s*#f5efe6/);
  assert.match(html, /class="yp-sticky__selected"/);
});

test('sticky bar formats selectable options with labels, hides single-value non-color options, avoids slash, and falls back to variant image', async () => {
  const path = require('node:path');
  const { Liquid } = require('liquidjs');
  const stickyLiquid = read('snippets/yarn-pdp-sticky-buy.liquid');
  assert.doesNotMatch(stickyLiquid, /sticky_variant\.title/, 'must not dump raw Shopify "19 / 150g" variant.title into sticky bar');

  const strip = (text) => text.replace(/^\/\*[\s\S]*?\*\/\s*/, '');
  const locales = {
    zh: JSON.parse(strip(read('locales/zh-CN.json'))),
    ja: JSON.parse(strip(read('locales/ja.json'))),
    en: JSON.parse(strip(read('locales/en.default.json'))),
  };

  const renderSticky = async (product, lang = 'zh') => {
    const engine = new Liquid({
      root: path.join(process.cwd(), 'snippets'),
      extname: '.liquid',
    });
    engine.registerFilter('t', (key, ...args) => {
      const vars = Object.fromEntries(args.filter((a) => Array.isArray(a)));
      const template = key.split('.').reduce((acc, part) => acc?.[part], locales[lang]) ?? key;
      return String(template).replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => (vars[k] ?? ''));
    });
    engine.registerFilter('money', (cents) => `¥${Math.round(Number(cents || 0) / 100).toLocaleString('en-US')}`);
    engine.registerFilter('image_url', (img, ...args) => {
      const opts = Object.fromEntries(args.filter((a) => Array.isArray(a)));
      return `${img}?width=${opts.width || ''}`;
    });
    engine.registerFilter('inline_asset_content', (name) => `<svg data-asset="${name}"></svg>`);

    return engine.parseAndRender(stickyLiquid, {
      product,
      section_id: 'sec-1',
      product_title: '精梳空心棉线',
      shop: { money_format: '¥{{amount_no_decimals}}' },
    });
  };

  // Case 1: Color (19) + single-value Weight (150g) + variant photo fallback (repro for IMG_0105.png)
  const singleWeightHtml = await renderSticky({
    has_only_default_variant: false,
    selected_or_first_available_variant: {
      title: '19 / 150g',
      price: 102000,
      available: true,
      quantity_rule: { min: 1 },
      featured_image: 'https://cdn.shopify.com/yarn-19.jpg',
    },
    options_with_values: [
      { name: '颜色', values: ['01', '19'], selected_value: '19' },
      { name: '重量', values: ['150g'], selected_value: '150g' },
    ],
  });
  assert.match(singleWeightHtml, /<span class="yp-sticky__selected" data-proof-content>已选：颜色 19<\/span>/);
  assert.doesNotMatch(singleWeightHtml, /150g/, 'single-value non-color option must be omitted like in product-variant-picker');
  assert.doesNotMatch(singleWeightHtml, /19\s*\/\s*150g/);
  assert.match(singleWeightHtml, /class="yp-sticky__swatch"\s+style="background-image: url\(https:\/\/cdn\.shopify\.com\/yarn-19\.jpg\?width=96\);"/);

  // Case 2: Color (19) + multi-value Weight (50g, 150g) -> both labeled and joined with middle dot, never slash
  const multiWeightHtml = await renderSticky({
    has_only_default_variant: false,
    selected_or_first_available_variant: {
      title: '19 / 150g',
      price: 102000,
      available: true,
      quantity_rule: { min: 1 },
      featured_image: 'https://cdn.shopify.com/yarn-19.jpg',
    },
    options_with_values: [
      { name: '颜色', values: ['01', '19'], selected_value: '19' },
      { name: '重量', values: ['50g', '150g'], selected_value: '150g' },
    ],
  });
  assert.match(multiWeightHtml, /<span class="yp-sticky__selected" data-proof-content>已选：颜色 19 · 重量 150g<\/span>/);

  // Case 3: Default option name ("选项" / "Option" / "Title") maps to localized color label in zh / ja / en
  const defaultOptionProduct = {
    has_only_default_variant: false,
    selected_or_first_available_variant: {
      title: '19',
      price: 102000,
      available: true,
      quantity_rule: { min: 1 },
    },
    options_with_values: [
      { name: 'Option', values: ['01', '19'], selected_value: '19' },
    ],
  };
  assert.match(await renderSticky(defaultOptionProduct, 'zh'), />已选：颜色 19</);
  assert.match(await renderSticky(defaultOptionProduct, 'ja'), />選択中：色 19</);
  assert.match(await renderSticky(defaultOptionProduct, 'en'), />Selected: Color 19</);

  // Case 4: Explicit swatch color on second option wins over variant featured_image
  const swatchHtml = await renderSticky({
    has_only_default_variant: false,
    selected_or_first_available_variant: {
      title: '150g / 19',
      price: 102000,
      available: true,
      quantity_rule: { min: 1 },
      featured_image: 'https://cdn.shopify.com/yarn-19.jpg',
    },
    options_with_values: [
      { name: '重量', values: ['150g'], selected_value: '150g' },
      {
        name: '颜色',
        values: ['01', '19'],
        selected_value: { swatch: { color: '#AB5631' }, toString: () => '19' },
      },
    ],
  });
  assert.match(swatchHtml, /style="background-color: #AB5631;"/);
  assert.match(swatchHtml, />已选：颜色 19</);

  // Case 5: Only a single-value non-color option (nothing selectable) -> chip omitted
  const onlySingleWeightHtml = await renderSticky({
    has_only_default_variant: false,
    selected_or_first_available_variant: {
      title: '150g',
      price: 102000,
      available: true,
      quantity_rule: { min: 1 },
    },
    options_with_values: [
      { name: '重量', values: ['150g'], selected_value: '150g' },
    ],
  });
  assert.doesNotMatch(onlySingleWeightHtml, /yp-sticky__chip/);
});

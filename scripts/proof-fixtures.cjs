// Isolated Liquid fixtures: use the actual theme files, never change Shopify inventory.
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { Liquid } = require('liquidjs');
const ROOT = path.resolve(__dirname, '..');
const CASES = [
  'yarn-sold-out', 'yarn-buyable', 'yarn-unpriced',
  'kit-with-video', 'kit-without-video', 'kit-finished-sold-out',
  'yarn-swatch-partial', 'yarn-swatch-partial-oos-selected', 'yarn-swatch-all-out', 'yarn-swatch-multi-option',
];
const escape = value => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const field = value => ({ value });

function optionValue(label, props = {}) {
  const drop = Object.assign(new String(label), {
    toString() { return String(label); },
    valueOf() { return String(label); },
    ...props,
  });
  return drop;
}

const SWATCH_COLORS = ['#d8b89a', '#c97c5d', '#8c9e7e', '#6f8799', '#c9a9b5', '#b8946e', '#7c6b63'];

function swatchFixtureData(kind, locale) {
  const prefix = locale === 'ja' ? '' : `/${locale === 'zh-CN' ? 'zh' : locale}`;
  const optionNames = {
    ja: { color: '色番', spec: '仕様' },
    'zh-CN': { color: '色号', spec: '规格' },
    en: { color: 'Color', spec: 'Spec' },
  }[locale];
  const colorSpecs = kind === 'yarn-swatch-all-out'
    ? [
        { code: '01', available: false }, { code: '02', available: false }, { code: '03', available: false },
        { code: '04', available: false }, { code: '05', available: false }, { code: '06', available: false },
      ]
    : kind === 'yarn-swatch-multi-option'
      ? [
          { code: '01', available: true }, { code: '02', available: true },
          { code: '03', available: false }, { code: '04', available: false },
        ]
      : [
          { code: '01', available: true }, { code: '02', available: false },
          { code: '03', available: true }, { code: '04', available: true },
          { code: '05', available: false }, { code: '06', available: true }, { code: '07', available: false },
        ];
  const selectedCode = kind === 'yarn-swatch-partial-oos-selected' ? '05' : '01';
  const colorValues = colorSpecs.map((item, idx) => optionValue(item.code, {
    id: `opt-color-${idx + 1}`,
    available: item.available,
    selected: item.code === selectedCode,
    product_url: `${prefix}/products/fixture-swatch`,
    swatch: { image: { src: `/swatch-${idx + 1}.svg`, presentation: { focal_point: '50% 50%' } } },
  }));
  const selectedValue = colorValues.find(v => v.selected) || colorValues[0];
  const specValues = kind === 'yarn-swatch-multi-option'
    ? [
        optionValue('50g', { id: 'opt-spec-1', available: true, selected: true, product_url: `${prefix}/products/fixture-swatch` }),
        optionValue('100g', { id: 'opt-spec-2', available: true, selected: false, product_url: `${prefix}/products/fixture-swatch` }),
      ]
    : [
        optionValue('50g', { id: 'opt-spec-1', available: true, selected: true, product_url: `${prefix}/products/fixture-swatch` }),
      ];
  const optionsWithValues = [
    { name: optionNames.color, position: 1, selected_value: selectedValue, values: colorValues },
    { name: optionNames.spec, position: 2, selected_value: specValues[0], values: specValues },
  ];
  const selectedVariant = {
    id: 201,
    available: selectedValue.available,
    price: 98000,
    title: `${selectedCode} / 50g`,
    options: [selectedCode, '50g'],
  };
  return {
    product: {
      id: 200,
      handle: 'fixture-swatch',
      title: 'Fixture Swatch Yarn',
      price: 98000,
      available: colorSpecs.some(c => c.available),
      has_only_default_variant: false,
      options_with_values: optionsWithValues,
      selected_or_first_available_variant: selectedVariant,
    },
    block: { settings: { picker_type: 'button', swatch_shape: 'circle' }, shopify_attributes: '' },
    product_form_id: 'product-form-fixture',
    show_selected_value: true,
    section: { id: 'fixture', settings: {} },
    cart: { currency: { iso_code: 'JPY' } },
    settings: { yarn_line_url: '' },
    routes: { root_url: prefix || '/', cart_url: `${prefix}/cart`, all_products_collection_url: `${prefix}/collections/all` },
    collections: { yarn: { url: `${prefix}/collections/yarn` } },
    localization: { language: { iso_code: locale } },
    shop: { taxes_included: false },
  };
}

function fixtureData(kind, locale) {
  const prefix = locale === 'ja' ? '' : `/${locale === 'zh-CN' ? 'zh' : locale}`;
  const names = { ja: ['検証用の毛糸', '検証用のキット', '検証用の完成品'], 'zh-CN': ['测试毛线', '测试材料包', '测试成品'], en: ['Test yarn', 'Test kit', 'Test finished piece'] }[locale];
  function product(id, title, available, price, metafields = {}) {
    const item = { id, title, price, available, url: `${prefix}/products/fixture-${id}`, has_only_default_variant: false,
      options: ['Colour'], options_with_values: [{ name: 'Colour', position: 1, values: ['A'] }], metafields, featured_image: '/fixture.svg', description: '<p>Test description</p>' };
    const variant = { id, available, price, title: 'A', options: ['A'], option1: 'A', url: `${item.url}?variant=${id}`, product: item, featured_image: '/fixture.svg',
      metafields: { kit: { contents: field('58×2 + 63×2') } } };
    item.variants = [variant]; item.selected_or_first_available_variant = variant;
    return item;
  }
  if (kind.startsWith('kit-')) {
    const yarn = product(101, names[0], true, 140000);
    const v58 = { id: 1011, available: true, price: 140000, title: '58', inventory_management: 'shopify', inventory_policy: 'deny', inventory_quantity: 12, url: `${yarn.url}?variant=1011`, product: yarn, featured_image: { src: '/fixture.svg' }, image: { src: '/fixture.svg' } };
    const v63 = { id: 1012, available: true, price: 140000, title: '63', inventory_management: 'shopify', inventory_policy: 'deny', inventory_quantity: 12, url: `${yarn.url}?variant=1012`, product: yarn, featured_image: { src: '/fixture.svg' }, image: { src: '/fixture.svg' } };
    yarn.variants = [v58, v63];
    const finAvail = kind !== 'kit-finished-sold-out';
    const finished = product(103, names[2], finAvail, 980000);
    const cw = {
      name: field('Aurora'),
      image: field({ src: '/fixture.svg' }),
      yarn_1: field(v58),
      qty_1: field(2),
      yarn_2: field(v63),
      qty_2: field(2),
      yarn_3: field(null),
      qty_3: field(null),
    };
    const kit = {
      system: { id: 'fixture-kit-1', handle: 'yukichan-fluffy-scarf', url: `${prefix}/pages/kits/yukichan-fluffy-scarf` },
      title: field(names[1]),
      summary: field('Test kit summary'),
      cover: field({ src: '/fixture.svg' }),
      gallery: field([]),
      colorways: { value: [cw] },
      video_url: field(kind === 'kit-without-video' ? '' : 'https://youtu.be/TTwHKPgL1Pw'),
      tools: field('9mm'),
      finished_product: field(finished),
      description: field('Test kit description.'),
    };
    kit.colorways.value.count = 1;
    return { metaobject: kit, section: { id: 'fixture', settings: {} }, settings: { yarn_line_url: '' },
      pages: { kits: { url: `${prefix}/pages/kits` }, contact: { url: `${prefix}/pages/contact` } },
      routes: { root_url: prefix || '/', cart_url: `${prefix}/cart`, cart_add_url: `${prefix}/cart/add`, all_products_collection_url: `${prefix}/collections/all` },
      collections: { yarn: { url: `${prefix}/collections/yarn`, products: [yarn] } },
      localization: { language: { iso_code: locale } }, shop: { taxes_included: false, metaobjects: { knit_kit: { values: [kit] } } } };
  }
  const available = kind.endsWith('buyable');
  const price = kind.endsWith('unpriced') ? 0 : 120000;
  const main = product(101, names[0], available, price);
  return { product: main, section: { id: 'fixture', settings: {} }, settings: { yarn_line_url: '' },
    routes: { root_url: prefix || '/', cart_url: `${prefix}/cart`, all_products_collection_url: `${prefix}/collections/all` },
    collections: { yarn: { url: `${prefix}/collections/yarn` } }, localization: { language: { iso_code: locale } }, shop: { taxes_included: false } };
}

async function renderFixture(kind, locale = 'en') {
  if (!CASES.includes(kind) || !['ja', 'zh-CN', 'en'].includes(locale)) throw new Error('Unknown fixture');
  const translations = JSON.parse(fs.readFileSync(path.join(ROOT, 'locales', locale === 'en' ? 'en.default.json' : `${locale}.json`), 'utf8').replace(/^\s*\/\*[\s\S]*?\*\//, ''));
  const isSwatchFixture = kind.startsWith('yarn-swatch-');
  const data = isSwatchFixture ? swatchFixtureData(kind, locale) : fixtureData(kind, locale);
  const engine = new Liquid({
    root: [path.join(ROOT, 'snippets')],
    extname: '.liquid',
    strictFilters: true,
    globals: {
      section: data.section,
      settings: data.settings,
      routes: data.routes,
      collections: data.collections,
      localization: data.localization,
      shop: data.shop,
      cart: data.cart,
      pages: data.pages || {},
      metaobject: data.metaobject,
    },
  });
  engine.registerFilter('t', (key, ...pairs) => {
    let text = key.split('.').reduce((value, part) => value?.[part], translations);
    const values = Object.fromEntries(pairs.filter(Array.isArray));
    if (text && typeof text === 'object') text = text[Number(values.count) === 1 ? 'one' : 'other'];
    if (typeof text !== 'string') throw new Error(`Missing fixture translation: ${key}`);
    return text.replace(/{{\s*(\w+)\s*}}/g, (_, name) => escape(values[name] ?? ''));
  });
  engine.registerFilter('asset_url', name => `/assets/${name}`);
  engine.registerFilter('stylesheet_tag', url => `<link rel="stylesheet" href="${escape(url)}">`);
  engine.registerFilter('inline_asset_content', name => fs.readFileSync(path.join(ROOT, 'assets', path.basename(name)), 'utf8'));
  engine.registerFilter('image_url', (img) => (typeof img === 'object' && img?.src ? img.src : '/fixture.svg'));
  engine.registerFilter('image_tag', url => `<img src="${escape(url)}" width="390" height="300" alt="">`);
  engine.registerFilter('money', value => `¥${(Number(value) / 100).toLocaleString('en-US')}`);
  engine.registerFilter('money_without_trailing_zeros', value => `¥${(Number(value) / 100).toLocaleString('en-US')}`);
  engine.registerFilter('money_with_currency', value => `¥${(Number(value) / 100).toLocaleString('en-US')} JPY`);
  engine.registerFilter('money_amount', value => String(Number(value) / 100));
  engine.registerFilter('metafield_tag', value => `<div>${escape(value?.value || '')}</div>`);
  let source;
  if (isSwatchFixture) {
    source = fs.readFileSync(path.join(ROOT, 'snippets/product-variant-picker.liquid'), 'utf8');
  } else if (kind.startsWith('kit-')) {
    source = fs.readFileSync(path.join(ROOT, 'sections/yarn-kit-page.liquid'), 'utf8');
  } else {
    source = fs.readFileSync(path.join(ROOT, 'snippets/yarn-pdp-status.liquid'), 'utf8');
  }
  source = source.replace(/{% schema %}[\s\S]*?{% endschema %}/g, '');
  const body = await engine.parseAndRender(source, data);
  if (isSwatchFixture) {
    return `<!doctype html><html lang="${locale}"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/assets/yarn-design-tokens.css"><link rel="stylesheet" href="/assets/base.css"><link rel="stylesheet" href="/assets/yarn-prototype.css"><link rel="stylesheet" href="/assets/section-main-product.css"><link rel="stylesheet" href="/assets/component-product-variant-picker.css"><link rel="stylesheet" href="/assets/component-swatch-input.css"><link rel="stylesheet" href="/assets/component-swatch.css"><link rel="stylesheet" href="/assets/yarn-product-context.css"><link rel="stylesheet" href="/assets/yarn-pdp.css"><style>:root{--color-foreground:74,52,38;--color-background:255,255,255;}body{margin:0;padding:24px 16px;background:var(--yarn-bg-surface);}main{max-width:520px;margin:0 auto;}</style></head><body><main><product-info class="yarn-product-page yarn-product-page--yarn">${body}</product-info></main></body></html>`;
  }
  return `<!doctype html><html lang="${locale}"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/assets/yarn-design-tokens.css"><link rel="stylesheet" href="/assets/base.css"><link rel="stylesheet" href="/assets/yarn-prototype.css"><link rel="stylesheet" href="/assets/section-main-product.css"><link rel="stylesheet" href="/assets/component-slider.css"><link rel="stylesheet" href="/assets/yarn-cards.css"><link rel="stylesheet" href="/assets/yarn-pdp-gallery.css"><link rel="stylesheet" href="/assets/yarn-kit-pdp.css"><link rel="stylesheet" href="/assets/yarn-pdp.css"></head><body><main>${body}</main></body></html>`;
}

async function startFixtures() {
  const server = http.createServer(async (request, response) => {
    const url = new URL(request.url, 'http://localhost');
    try {
      if (request.method !== 'GET') { response.writeHead(405); response.end('Fixture: writes are disabled'); return; }
      if (url.pathname.startsWith('/assets/')) {
        const name = path.basename(url.pathname);
        response.setHeader('Content-Type', name.endsWith('.css') ? 'text/css' : name.endsWith('.js') ? 'text/javascript' : name.endsWith('.svg') ? 'image/svg+xml' : 'application/octet-stream');
        response.end(fs.readFileSync(path.join(ROOT, 'assets', name))); return;
      }
      const swatchMatch = url.pathname.match(/^\/swatch-(\d+)\.svg$/);
      if (swatchMatch) {
        const color = SWATCH_COLORS[(Number(swatchMatch[1]) - 1) % SWATCH_COLORS.length];
        response.setHeader('Content-Type', 'image/svg+xml');
        response.end(`<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96"><rect width="96" height="96" fill="${color}"/><path d="M0 30 Q48 10 96 30 M0 54 Q48 34 96 54 M0 78 Q48 58 96 78" stroke="rgba(255,255,255,0.35)" stroke-width="5" fill="none"/></svg>`);
        return;
      }
      if (url.pathname === '/fixture.svg') { response.setHeader('Content-Type', 'image/svg+xml'); response.end('<svg xmlns="http://www.w3.org/2000/svg" width="390" height="300"><rect width="390" height="300" fill="#eee6dc"/></svg>'); return; }
      response.setHeader('Content-Type', 'text/html; charset=utf-8');
      response.end(await renderFixture(url.pathname.slice(1), url.searchParams.get('locale') || 'en'));
    } catch (error) { response.writeHead(500); response.end(error.message); }
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise(resolve => server.close(resolve)) };
}
module.exports = { CASES, fixtureData, renderFixture, startFixtures };

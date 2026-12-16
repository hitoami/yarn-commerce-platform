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

async function renderKitPage(metaobject, locale = 'zh-CN') {
  const localeFile = locale === 'en' ? 'en.default.json' : `${locale}.json`;
  const translations = JSON.parse(stripJsonComments(read(path.join('locales', localeFile))));
  const prefix = locale === 'ja' ? '' : `/${locale === 'zh-CN' ? 'zh' : locale}`;
  const engine = new Liquid({
    root: [path.join(ROOT, 'snippets')],
    extname: '.liquid',
    strictFilters: true,
    globals: {
      section: { id: 'unified-kit', settings: {} },
      settings: { yarn_line_url: '' },
      routes: {
        root_url: prefix || '/',
        cart_url: `${prefix}/cart`,
        cart_add_url: `${prefix}/cart/add`,
        all_products_collection_url: `${prefix}/collections/all`,
      },
      pages: { kits: { url: `${prefix}/pages/kits` }, contact: { url: `${prefix}/pages/contact` } },
      localization: { language: { iso_code: locale } },
      shop: { taxes_included: false, metaobjects: { knit_kit: { values: [metaobject] } } },
      metaobject,
    },
  });
  engine.registerFilter('t', (key, ...pairs) => {
    let text = key.split('.').reduce((val, part) => val?.[part], translations);
    const values = Object.fromEntries(pairs.filter(Array.isArray));
    if (text && typeof text === 'object') text = text[Number(values.count) === 1 ? 'one' : 'other'];
    if (typeof text !== 'string') throw new Error(`Missing translation: ${key}`);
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
  engine.registerFilter('money_with_currency', (cents) => `¥${Math.round(Number(cents || 0) / 100).toLocaleString('en-US')} JPY`);
  engine.registerFilter('money_without_trailing_zeros', (cents) => `¥${Math.round(Number(cents || 0) / 100).toLocaleString('en-US')}`);
  engine.registerFilter('json', (v) => JSON.stringify(v));
  engine.registerFilter('inline_asset_content', (name) => `<svg data-asset="${name}"></svg>`);
  const tpl = read('sections/yarn-kit-page.liquid').replace(/\{%-?\s*schema\s*-?%\}[\s\S]*?\{%-?\s*endschema\s*-?%\}/, '');
  return engine.parseAndRender(tpl, { metaobject });
}

test('yarn, finished, and kit PDPs all share yarn-pdp-gallery.css, .yarn-pdp-gallery, product-media-modal, and favorite button', () => {
  const mainProduct = read('sections/main-product.liquid');
  const kitPage = read('sections/yarn-kit-page.liquid');
  const kitGallery = read('snippets/yarn-kit-media-gallery.liquid');

  assert.match(mainProduct, /'yarn-pdp-gallery\.css'\s*\|\s*asset_url\s*\|\s*stylesheet_tag/);
  assert.match(mainProduct, /class="grid__item product__media-wrapper[^"]*yarn-pdp-gallery"/);
  // Favorite button in main-product is no longer restricted to yarn_pdp (covers yarn + finished goods).
  assert.match(
    mainProduct,
    /\{%- if product\.media\.size > 0 -%\}\s*\{% render 'yarn-favorite-button', entity_type: 'product', entity_id: product\.id, entity_title: product_title_text %\}/
  );

  assert.match(kitPage, /'section-main-product\.css'\s*\|\s*asset_url\s*\|\s*stylesheet_tag/);
  assert.match(kitPage, /'component-slider\.css'\s*\|\s*asset_url\s*\|\s*stylesheet_tag/);
  assert.match(kitPage, /'yarn-pdp-gallery\.css'\s*\|\s*asset_url\s*\|\s*stylesheet_tag/);
  assert.match(kitPage, /'product-modal\.js'\s*\|\s*asset_url/);
  assert.match(kitPage, /'media-gallery\.js'\s*\|\s*asset_url/);
  assert.match(kitPage, /mode:\s*'gallery'/);
  assert.match(kitPage, /mode:\s*'modal'/);

  assert.match(kitGallery, /class="product__media-wrapper product__media-wrapper--sticky yarn-pdp-gallery product--thumbnail_slider yk-page__media"/);
  assert.match(kitGallery, /render 'yarn-favorite-button', entity_type: 'project', entity_id: kit_id, entity_title: kit_title/);
  assert.match(kitGallery, /render 'product-media-modal', modal_title: kit_title, modal_color_scheme: 'scheme-1', custom_slides: kit_modal_slides/);
});

test('yarn-pdp-gallery.css is the single visual source of truth with zero legacy gallery overrides in PDP stylesheets', () => {
  const galleryCss = read('assets/yarn-pdp-gallery.css');
  const pdpCss = read('assets/yarn-pdp.css');
  const ctxCss = read('assets/yarn-product-context.css');
  const kitPdpCss = read('assets/yarn-kit-pdp.css');

  // Unified 1A + 2A + 3A rules
  assert.match(galleryCss, /\.yarn-pdp-gallery\s+\.product-media-container\s*\{[^}]*--aspect-ratio:\s*1;[^}]*border-radius:\s*var\(--yarn-radius-panel\);[^}]*background:\s*var\(--yarn-bg-surface\);/);
  assert.match(galleryCss, /\.yarn-pdp-gallery\s+\.product__media img\s*\{\s*object-fit:\s*contain;\s*\}/);
  assert.match(galleryCss, /\.yarn-pdp-gallery\s+\.thumbnail\[aria-current\]\s*\{[^}]*var\(--yarn-home-action\)/);
  assert.match(galleryCss, /\.yarn-pdp-gallery\s+\.product__media-icon\s*\{\s*display:\s*none;\s*\}/);
  assert.match(galleryCss, /\.yarn-pdp-gallery\s+\.thumbnail-slider\s*\{\s*display:\s*none;\s*\}/);
  assert.match(galleryCss, /\.yarn-pdp-gallery:has\(\.product__media-item:nth-child\(2\)\)\s+\.yk-gallery-ref\s*\{\s*max-width:\s*calc\(100%\s*-\s*44px\s*-\s*2\s*\*\s*var\(--yarn-space-3\)\);\s*\}/);

  // Desktop stays strictly 1:1 (width: 100% override for constrain-height.media-fit-contain is mobile-only)
  const beforeMobile = galleryCss.slice(0, galleryCss.indexOf('@media screen and (max-width: 749px)'));
  assert.doesNotMatch(beforeMobile, /\.product-media-container\.constrain-height\.media-fit-contain\s*\{\s*width:\s*100%/);
  assert.match(beforeMobile, /--yp-gallery-max:\s*min\(520px,\s*max\(360px,\s*calc\(100vh - 300px\)\)\)/);
  assert.match(beforeMobile, /--yp-gallery-size:\s*min\(100%,\s*var\(--yp-gallery-max\)\)/);
  assert.match(beforeMobile, /--constrained-height:\s*var\(--yp-gallery-max\)/);
  assert.match(beforeMobile, /\.thumbnail-slider\s+\.thumbnail-list\.slider--tablet-up\s*\{[^}]*padding:\s*var\(--yarn-space-1\);/);
  assert.doesNotMatch(beforeMobile, /\.product__media-item:not\(\.is-active\)/);

  // Legacy split gallery rules removed
  assert.doesNotMatch(pdpCss, /\.product-media-container|\.thumbnail-slider|\.product__media-list/);
  assert.doesNotMatch(ctxCss, /--aspect-ratio:\s*1\.5|\.thumbnail-list|\.product__media-list/);
  assert.doesNotMatch(kitPdpCss, /\.yk-page__stage|\.yk-page__thumbs|\.yk-page__thumb\b|aspect-ratio:\s*4\s*\/\s*5/);
});

test('kit PDP SSR puts default colorway image first, deduplicates slides/thumbs/modal, keeps modal outside sticky wrapper, and omits thumbs for single-image kits', async () => {
  const yarn = { id: 201, title: 'SnowYarn', url: '/products/snow', featured_image: { src: '/y.jpg' } };
  const vOos = { id: 2011, available: false, price: 120000, title: '01', inventory_management: 'shopify', inventory_policy: 'deny', inventory_quantity: 0, url: '/products/snow?variant=2011', product: yarn, featured_image: { src: '/y1.jpg' } };
  const vReady = { id: 2012, available: true, price: 120000, title: '02', inventory_management: 'shopify', inventory_policy: 'deny', inventory_quantity: 10, url: '/products/snow?variant=2012', product: yarn, featured_image: { src: '/y2.jpg' } };

  // Multi-image kit: colorway 1 is OOS (/red.jpg), colorway 2 is ready (/blue.jpg -> initial_hero)
  const multiColorways = [
    { name: field('Red'), image: field({ src: '/red.jpg', aspect_ratio: 0.8 }), yarn_1: field(vOos), qty_1: field(2), yarn_2: field(null), qty_2: field(0), yarn_3: field(null), qty_3: field(0) },
    { name: field('Blue'), image: field({ src: '/blue.jpg', aspect_ratio: 1.0 }), yarn_1: field(vReady), qty_1: field(3), yarn_2: field(null), qty_2: field(0), yarn_3: field(null), qty_3: field(0) },
  ];
  multiColorways.count = 2;

  const multiKit = {
    system: { id: 'gid://shopify/Metaobject/9001', handle: 'blue-bag', url: '/pages/kits/blue-bag' },
    title: field('Blue Bag Kit'),
    summary: field('Cozy bag'),
    cover: field({ src: '/cover.jpg' }),
    gallery: field([{ src: '/blue.jpg' }, { src: '/detail.jpg' }]),
    colorways: { value: multiColorways },
    video_url: field(''),
    tools: field('7mm'),
    finished_product: field(null),
    description: field('Details'),
  };

  const html = await renderKitPage(multiKit, 'zh-CN');

  // 3 unique slides with /blue.jpg first (eager + is-active), then /red.jpg, then /detail.jpg
  const slides = [...html.matchAll(/<li\s+id="Slide-unified-kit-kit-(\d+)"[\s\S]*?<\/li>/g)];
  assert.equal(slides.length, 3);
  assert.match(slides[0][0], /class="[^"]*is-active[^"]*"/);
  assert.match(slides[0][0], /data-kit-src="\/blue\.jpg"/);
  assert.match(slides[0][0], /loading="eager"/);
  assert.match(slides[0][0], /fetchpriority="high"/);
  assert.match(slides[1][0], /data-kit-src="\/red\.jpg"/);
  assert.match(slides[1][0], /loading="lazy"/);
  assert.match(slides[2][0], /data-kit-src="\/detail\.jpg"/);

  // Modal renders 3 lazy images with matching kit-1..kit-3 IDs and 160px data-thumb-src
  const modalStart = html.indexOf('<product-modal');
  const gridEnd = html.indexOf('id="KitInfo-unified-kit"');
  assert.ok(modalStart > gridEnd, 'product-modal must render outside sticky media wrapper');
  const modalHtml = html.slice(modalStart);
  const modalImgs = [...modalHtml.matchAll(/<img[\s\S]*?data-media-id="kit-(\d+)"[\s\S]*?>/g)];
  assert.equal(modalImgs.length, 3);
  for (const [tag] of modalImgs) {
    assert.match(tag, /loading="lazy"/);
    assert.match(tag, /data-media-type="image"/);
    assert.match(tag, /data-thumb-src="[^"]+\?width=160"/);
  }
  assert.match(modalImgs[0][0], /src="\/blue\.jpg\?width=1445"/);
  assert.match(modalImgs[0][0], /alt="Blue"/);
  assert.match(modalImgs[1][0], /src="\/red\.jpg\?width=1445"/);
  assert.match(modalImgs[1][0], /alt="Red"/);
  assert.match(modalImgs[2][0], /src="\/detail\.jpg\?width=1445"/);
  assert.match(modalImgs[2][0], /alt="Blue Bag Kit"/);

  // Favorite button uses project entity_type and numeric id tail
  assert.match(html, /data-favorite-type="project"[^>]*data-favorite-id="9001"/);
  // Reference pill stays inside gallery viewer
  assert.match(html, /<p class="yk-gallery-ref">/);

  // Single-image kit omits thumbnail slider but keeps single slide, modal, favorite button, and reference pill
  const singleColorways = [
    { name: field('Cream'), image: field({ src: '/only.jpg' }), yarn_1: field(vReady), qty_1: field(2), yarn_2: field(null), qty_2: field(0), yarn_3: field(null), qty_3: field(0) },
  ];
  singleColorways.count = 1;
  const singleKit = {
    ...multiKit,
    cover: field({ src: '/only.jpg' }),
    gallery: field([]),
    colorways: { value: singleColorways },
  };
  const singleHtml = await renderKitPage(singleKit, 'ja');
  assert.equal([...singleHtml.matchAll(/<li\s+id="Slide-unified-kit-kit-\d+"/g)].length, 1);
  assert.doesNotMatch(singleHtml, /id="GalleryThumbnails-/);
  assert.match(singleHtml, /<product-modal\b/);
  assert.match(singleHtml, /data-favorite-type="project"/);
  assert.match(singleHtml, /<p class="yk-gallery-ref">/);

  // Empty-media kit keeps a 1:1 placeholder with reference pill and favorite button, omitting modal
  const emptyColorways = [];
  emptyColorways.count = 0;
  const emptyKit = {
    ...multiKit,
    cover: field(null),
    gallery: field([]),
    colorways: { value: emptyColorways },
  };
  const emptyHtml = await renderKitPage(emptyKit, 'ja');
  assert.match(emptyHtml, /class="yk-gallery-empty"/);
  assert.match(emptyHtml, /<p class="yk-gallery-ref">/);
  assert.match(emptyHtml, /data-favorite-type="project"/);
  assert.doesNotMatch(emptyHtml, /<product-modal\b/);
});

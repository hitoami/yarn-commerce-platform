const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { Liquid } = require('liquidjs');

const ROOT = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const field = (value) => ({ value });

function stripJsonComments(raw) {
  return raw.replace(/^\s*\/\*[\s\S]*?\*\//, '');
}

function createLiquidEngine(globals = {}, locale = 'zh-CN') {
  const localeFile = locale === 'en' ? 'en.default.json' : `${locale}.json`;
  const translations = JSON.parse(stripJsonComments(read(path.join('locales', localeFile))));
  const engine = new Liquid({
    root: [path.join(ROOT, 'snippets')],
    extname: '.liquid',
    strictFilters: true,
    globals,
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
  engine.registerFilter('external_video_url', () => 'https://www.youtube.com/embed/stub');
  engine.registerFilter('external_video_tag', (url) => `<iframe src="${url}"></iframe>`);
  engine.registerFilter('media_tag', () => '<video></video>');
  engine.registerFilter('standard_event_data', () => '{}');
  return engine;
}

test('[P0-1] product-modal.js does not set eager/high in onMediaUpdated while closed, and delegates to showActiveMedia when opened', () => {
  const src = read('assets/product-modal.js');
  const registry = new Map();

  class FakeModalDialog {
    constructor() { this._attrs = new Map(); }
    addEventListener() {}
    removeEventListener() {}
    hasAttribute(k) { return this._attrs.has(k); }
    setAttribute(k, v) { this._attrs.set(k, v); }
    removeAttribute(k) { this._attrs.delete(k); }
    toggleAttribute(k, force) { force ? this._attrs.set(k, '') : this._attrs.delete(k); }
    show() { this.setAttribute('open', ''); }
    hide() { this.removeAttribute('open'); }
  }

  const makeSlide = (id) => {
    const classes = new Set();
    return {
      tagName: 'IMG',
      loading: 'lazy',
      fetchPriority: 'auto',
      dataset: { mediaType: 'image', thumbSrc: `/cdn/${id}_160.jpg` },
      _attrs: { 'data-media-id': id, src: `/cdn/${id}_1445.jpg`, alt: '' },
      hasAttribute(k) { return k in this._attrs; },
      getAttribute(k) { return this._attrs[k] ?? null; },
      querySelector: () => null,
      classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)) },
      scrollIntoView: () => {},
    };
  };

  const slides = ['m0', 'm1', 'm2'].map(makeSlide);
  const contentEl = {
    children: slides,
    clientWidth: 390,
    scrollLeft: 0,
    addEventListener: () => {},
    scrollTo: () => {},
    querySelector: () => slides[0],
  };

  const sandbox = {
    ModalDialog: FakeModalDialog,
    window: {
      addEventListener: () => {},
      removeEventListener: () => {},
      cancelAnimationFrame: () => {},
      clearTimeout: () => {},
      setTimeout: () => 1,
      getComputedStyle: () => ({ display: 'block' }),
      matchMedia: () => ({ matches: true }),
      pauseAllMedia: () => {},
    },
    document: {
      createElement: () => ({
        dataset: {},
        setAttribute() {},
        removeAttribute() {},
        append() {},
        scrollIntoView() {},
      }),
    },
    customElements: {
      get: (n) => registry.get(n),
      define: (n, c) => registry.set(n, c),
    },
  };

  vm.runInNewContext(src, sandbox);
  const ProductModal = registry.get('product-modal');
  FakeModalDialog.prototype.querySelector = (sel) => (sel === '.product-media-modal__content' ? contentEl : null);
  FakeModalDialog.prototype.querySelectorAll = (sel) => (sel === '[data-media-id]' ? slides : []);
  FakeModalDialog.prototype.dataset = { productTitle: 'Yarn' };

  const modal = new ProductModal();
  modal._visibleMediaCache = slides;
  modal.lastThumbSignature = 'm0,m1,m2';

  // Closed modal: clears cache + thumb signature, zero eager/high mutations
  modal.onMediaUpdated('m0');
  assert.equal(modal._visibleMediaCache, null);
  assert.equal(modal.lastThumbSignature, '');
  for (const s of slides) {
    assert.equal(s.loading, 'lazy');
    assert.equal(s.fetchPriority, 'auto');
  }

  // Opening modal triggers showActiveMedia -> prioritizeNearbyMedia on active ±1
  modal.openedBy = { getAttribute: (k) => (k === 'data-media-id' ? 'm0' : null) };
  modal.show();
  assert.equal(slides[0].loading, 'eager');
  assert.equal(slides[0].fetchPriority, 'high');
  assert.equal(slides[1].loading, 'eager');
  assert.equal(slides[1].fetchPriority, 'high');
  assert.equal(slides[2].loading, 'lazy');
  assert.equal(slides[2].fetchPriority, 'auto');
});

test('[Perf-2 & Perf-3] mobile 3x DPR-tiered sizes on PDP + kit slides, video poster cache-hit parity, and colorway switch preserves srcset/sizes', async () => {
  // 1) product-thumbnail.liquid DPR-tiered sizes
  const thumbEngine = createLiquidEngine({
    section: { id: 'pdp-1', settings: { image_zoom: 'lightbox' } },
    settings: { page_width: 1200 },
    product: { title: 'Test Yarn' },
  });
  const thumbHtml = await thumbEngine.renderFile('product-thumbnail', {
    media: {
      id: 101,
      media_type: 'image',
      aspect_ratio: 1,
      preview_image: { src: '/yarn.jpg', aspect_ratio: 1, width: 2000 },
    },
    media_count: 5,
    position: 1,
    desktop_layout: 'thumbnail_slider',
    mobile_layout: 'show',
    loop: false,
    modal_id: 'pdp-1',
    xr_button: false,
    media_width: 0.55,
    media_fit: 'contain',
    constrain_to_viewport: true,
    lazy_load: false,
  });
  assert.match(
    thumbHtml,
    /sizes="[^"]*\(min-width: 750px\) calc\(\(100vw - 11\.5rem\) \/ 2\), \(min-resolution: 2\.5dppx\) calc\(\(100vw \/ 1 - 4rem\) \* 0\.7\), calc\(100vw \/ 1 - 4rem\)\s*"/
  );
  assert.match(thumbHtml, /widths="246, 493, 600, 650, 713, 823, 990, 1100, 1206, 1346, 1426, 1646, 1946"/);

  // 2) yarn-kit-page.liquid hero slide and video poster share identical widths + mobile sizes when kit_cover == initial_hero
  const yarn = { id: 301, title: 'SnowYarn', url: '/products/snow', featured_image: { src: '/y.jpg' } };
  const variant = { id: 3011, available: true, price: 120000, title: '01', inventory_management: 'shopify', inventory_policy: 'deny', inventory_quantity: 10, url: '/products/snow?variant=3011', product: yarn, featured_image: { src: '/y1.jpg' } };
  const colorways = [
    { name: field('Aurora'), image: field({ src: '/aurora-worn.jpg', aspect_ratio: 1 }), yarn_1: field(variant), qty_1: field(2), yarn_2: field(null), qty_2: field(0), yarn_3: field(null), qty_3: field(0) },
  ];
  colorways.count = 1;
  const kit = {
    system: { id: 'gid://shopify/Metaobject/8001', handle: 'aurora-kit', url: '/pages/kits/aurora-kit' },
    title: field('Aurora Kit'),
    summary: field('Warm scarf'),
    cover: field({ src: '/aurora-worn.jpg', aspect_ratio: 1 }),
    gallery: field([]),
    colorways: { value: colorways },
    video_url: field('https://youtu.be/TTwHKPgL1Pw'),
    tools: field('7mm'),
    finished_product: field(null),
    description: field('Desc'),
  };
  const kitEngine = createLiquidEngine({
    section: { id: 'kit-perf', settings: {} },
    settings: { yarn_line_url: '' },
    routes: { root_url: '/zh', cart_url: '/zh/cart', cart_add_url: '/zh/cart/add', all_products_collection_url: '/zh/collections/all' },
    pages: { kits: { url: '/zh/pages/kits' }, contact: { url: '/zh/pages/contact' } },
    localization: { language: { iso_code: 'zh-CN' } },
    shop: { taxes_included: false, metaobjects: { knit_kit: { values: [kit] } } },
    metaobject: kit,
  });
  const kitTpl = read('sections/yarn-kit-page.liquid').replace(/\{%-?\s*schema\s*-?%\}[\s\S]*?\{%-?\s*endschema\s*-?%\}/, '');
  const kitHtml = await kitEngine.parseAndRender(kitTpl, { metaobject: kit });

  const heroImg = kitHtml.match(/<div class="product__media media media--transparent">\s*(<img[^>]+>)/)?.[1];
  const posterImg = kitHtml.match(/class="yk-video__poster"[^>]*>\s*(<img[^>]+>)/)?.[1];
  assert.ok(heroImg, 'hero slide img exists');
  assert.ok(posterImg, 'video poster img exists');

  const expectedWidths = '246, 493, 600, 713, 823, 990, 1100, 1206, 1346, 1426, 1646, 1946';
  const expectedMobileSizes = '(min-resolution: 2.5dppx) calc((100vw - 32px) * 0.7), calc(100vw - 32px)';
  assert.match(heroImg, /src="\/aurora-worn\.jpg\?width=1946"/);
  assert.match(posterImg, /src="\/aurora-worn\.jpg\?width=1946"/);
  assert.ok(heroImg.includes(`widths="${expectedWidths}"`), 'hero widths match');
  assert.ok(posterImg.includes(`widths="${expectedWidths}"`), 'poster widths match hero for cache hit');
  assert.ok(heroImg.includes(`sizes="(min-width: 750px) 520px, ${expectedMobileSizes}"`), 'hero sizes use DPR tier');
  assert.ok(posterImg.includes(`sizes="(min-width: 990px) 960px, (min-width: 750px) calc(100vw - 64px), ${expectedMobileSizes}"`), 'poster keeps desktop 960px and shares exact mobile sizes with hero');

  // 3) Switching colorway/media in yarn-kit-buy.js and media-gallery.js never overwrites img.srcset or img.sizes
  for (const jsFile of ['assets/yarn-kit-buy.js', 'assets/media-gallery.js']) {
    const js = read(jsFile);
    assert.doesNotMatch(js, /\.srcset\s*=|setAttribute\(\s*['"]srcset['"]|\.sizes\s*=|setAttribute\(\s*['"]sizes['"]/, `${jsFile} must not overwrite srcset/sizes`);
  }
});

test('[Perf-4] 73-color yarn PDP trims thumbnail widths and lightbox srcset cleanly across all source image widths', async () => {
  // 1) product-media-gallery.liquid thumbnail widths trimmed to 162, 324, 416 while preserving IDs
  const gallery = read('snippets/product-media-gallery.liquid');
  const thumbWidthMatches = [...gallery.matchAll(/widths:\s*'([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(thumbWidthMatches, ['162, 324, 416', '162, 324, 416']);
  assert.match(gallery, /id="Slide-Thumbnails-\{\{ section\.id \}\}-0"/);
  assert.match(gallery, /id="Slide-Thumbnails-\{\{ section\.id \}\}-\{\{ forloop\.index \}\}"/);
  assert.match(gallery, /Thumbnail-\{\{ section\.id \}\}-0/);
  assert.match(gallery, /Thumbnail-\{\{ section\.id \}\}-\{\{ forloop\.index \}\}/);

  // 2) product-media.liquid lightbox srcset across edge widths (no trailing commas, no duplicates, no >2200w)
  const engine = createLiquidEngine({});
  const renderImage = async (width) => {
    const html = await engine.renderFile('product-media', {
      media: {
        id: `m-${width}`,
        media_type: 'image',
        alt: 'Yarn Shade',
        preview_image: { src: `/img-${width}.jpg`, width, aspect_ratio: 1 },
      },
      variant_image: false,
      loop: false,
    });
    const srcset = html.match(/srcset="([^"]*)"/)?.[1] || '';
    return { html, srcset };
  };

  const cases = [
    [4096, '/img-4096.jpg?width=550 550w, /img-4096.jpg?width=1100 1100w, /img-4096.jpg?width=1680 1680w, /img-4096.jpg?width=2200 2200w'],
    [2200, '/img-2200.jpg?width=550 550w, /img-2200.jpg?width=1100 1100w, /img-2200.jpg?width=1680 1680w, /img-2200.jpg?width=2200 2200w'],
    [2000, '/img-2000.jpg?width=550 550w, /img-2000.jpg?width=1100 1100w, /img-2000.jpg?width=1680 1680w, /img-2000.jpg 2000w'],
    [1680, '/img-1680.jpg?width=550 550w, /img-1680.jpg?width=1100 1100w, /img-1680.jpg?width=1680 1680w'],
    [1100, '/img-1100.jpg?width=550 550w, /img-1100.jpg?width=1100 1100w'],
    [550, '/img-550.jpg?width=550 550w'],
    [400, '/img-400.jpg 400w'],
  ];

  for (const [width, expectedSrcset] of cases) {
    const { html, srcset } = await renderImage(width);
    assert.equal(srcset, expectedSrcset, `srcset for width=${width}`);
    assert.doesNotMatch(srcset, /,\s*$/, `no trailing comma for width=${width}`);
    assert.match(html, new RegExp(`data-media-id="m-${width}"`));
    assert.match(html, /data-media-type="image"/);
    assert.match(html, new RegExp(`data-thumb-src="/img-${width}\\.jpg\\?width=160"`));
    assert.match(html, /loading="lazy"/);
  }
});

test('[Perf-5] main-product deduplicates yarn-cards.css and related-products defers CSS without dropping it on recommendation swap', async () => {
  // 1) main-product.liquid has exactly one yarn-cards.css (covering yarn_pdp or finished) and keeps component-price.css inside <product-info>
  const mainProduct = read('sections/main-product.liquid');
  const productInfoBody = mainProduct.slice(mainProduct.indexOf('<product-info'), mainProduct.indexOf('</product-info>'));
  const yarnCardsLinks = [...productInfoBody.matchAll(/'yarn-cards\.css'\s*\|\s*asset_url\s*\|\s*stylesheet_tag/g)];
  assert.equal(yarnCardsLinks.length, 1, 'main-product emits yarn-cards.css only once');
  assert.match(productInfoBody, /\{%- if yarn_pdp or product_kind == 'finished' -%\}\s*\{\{\s*'yarn-cards\.css'\s*\|\s*asset_url\s*\|\s*stylesheet_tag\s*\}\}/);
  const priceLinks = [...productInfoBody.matchAll(/'component-price\.css'\s*\|\s*asset_url\s*\|\s*stylesheet_tag/g)];
  assert.equal(priceLinks.length, 1, 'main-product keeps synchronous component-price.css inside <product-info>');

  // 2) related-products.liquid keeps async CSS at section top (outside <product-recommendations>) and skips duplicate yarn-cards.css on yarn/finished PDPs
  const relatedTpl = read('sections/related-products.liquid')
    .replace(/\{%-?\s*schema\s*-?%\}[\s\S]*?\{%-?\s*endschema\s*-?%\}/, '')
    .replace(/\{%-?\s*style\s*-?%\}[\s\S]*?\{%-?\s*endstyle\s*-?%\}/, '');

  const renderRelated = async (product) => {
    const engine = createLiquidEngine({
      section: { id: 'rel-1', settings: { color_scheme: 'scheme-1', products_to_show: 4, columns_desktop: 4, columns_mobile: '2', padding_top: 16, padding_bottom: 28 } },
      settings: { animations_reveal_on_scroll: false },
      routes: { product_recommendations_url: '/recommendations/products' },
      recommendations: { performed: false, products_count: 0, products: [] },
      product,
    });
    return engine.parseAndRender(relatedTpl, { product });
  };

  const yarnHtml = await renderRelated({ id: 1, type: '毛线', collections: [{ handle: 'yarn' }] });
  assert.doesNotMatch(yarnHtml, /yarn-cards\.css/, 'yarn PDP already loaded yarn-cards.css in main-product');
  assert.match(yarnHtml, /<link rel="stylesheet" href="\/assets\/section-related-products\.css" media="print" onload="this\.media='all'">/);
  assert.match(yarnHtml, /<noscript><link rel="stylesheet" href="\/assets\/section-related-products\.css"><\/noscript>/);
  assert.ok(yarnHtml.indexOf('section-related-products.css') < yarnHtml.indexOf('<product-recommendations'), 'CSS stays outside <product-recommendations>');

  const finishedHtml = await renderRelated({ id: 2, type: '手工成品', collections: [{ handle: 'finished-goods' }] });
  assert.doesNotMatch(finishedHtml, /yarn-cards\.css/, 'finished PDP already loaded yarn-cards.css in main-product');

  const toolHtml = await renderRelated({ id: 3, type: '工具', collections: [{ handle: 'tools' }] });
  assert.match(toolHtml, /<link rel="stylesheet" href="\/assets\/yarn-cards\.css" media="print" onload="this\.media='all'">/);
  assert.match(toolHtml, /<noscript><link rel="stylesheet" href="\/assets\/yarn-cards\.css"><\/noscript>/);
  assert.ok(toolHtml.indexOf('yarn-cards.css') < toolHtml.indexOf('<product-recommendations'), 'fallback yarn-cards.css stays outside <product-recommendations>');
});

test('[P2-Placeholder] ProductModal applies already-loaded gallery image as temporary placeholder for cold lightbox images and clears it on load', () => {
  const src = read('assets/product-modal.js');
  const registry = new Map();
  const listeners = new Map();
  const modalImg = {
    tagName: 'IMG',
    complete: false,
    naturalWidth: 0,
    currentSrc: '',
    dataset: { thumbSrc: '/cdn/thumb-160.jpg' },
    style: {},
    getAttribute: (k) => (k === 'data-media-id' ? '901' : null),
    hasAttribute: (k) => k === 'data-media-id',
    addEventListener: (type, fn) => listeners.set(type, fn),
  };
  const galleryImg = {
    complete: true,
    naturalWidth: 823,
    currentSrc: '/cdn/gallery-823.jpg',
  };
  const sandbox = {
    ModalDialog: class { constructor() {} },
    customElements: {
      get: (n) => registry.get(n),
      define: (n, cls) => registry.set(n, cls),
    },
    window: {
      addEventListener() {},
      matchMedia: () => ({ matches: false }),
      getComputedStyle: () => ({ display: 'block' }),
    },
    document: {
      querySelectorAll: () => [galleryImg],
    },
  };
  vm.runInNewContext(src, sandbox);
  const ProductModal = registry.get('product-modal');
  const instance = Object.create(ProductModal.prototype);
  instance.contains = (node) => node === modalImg;

  instance.applyGalleryPlaceholder(modalImg, modalImg);
  assert.equal(modalImg.style.backgroundImage, 'url("/cdn/gallery-823.jpg")');
  assert.equal(modalImg.style.backgroundSize, 'contain');

  // Once the 1680w full image finishes loading, placeholder background clears cleanly
  listeners.get('load')();
  assert.equal(modalImg.style.backgroundImage, '');
});

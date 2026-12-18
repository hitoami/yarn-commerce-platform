const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { Liquid } = require('liquidjs');
const { isPriceEntryBlocking, shouldShowStickyBuy } = require('../assets/yarn-pdp.js');

const read = (path) => fs.readFileSync(path, 'utf8');

test('[PDP-1] sticky buy visibility helper blocks overlap when price is visible or below fold, and handles non-yarn fallback', () => {
  // scrollY=0 on 390x844: buy hidden/off-screen, price intersecting
  assert.equal(isPriceEntryBlocking({ isIntersecting: true, boundingClientRect: { top: 560 } }), true);
  assert.equal(shouldShowStickyBuy({ buyIntersecting: false, priceBlocking: true }), false);

  // scrollY=0 on 390x664 with long title: price still below fold (top > 0)
  assert.equal(isPriceEntryBlocking({ isIntersecting: false, boundingClientRect: { top: 680 } }), true);
  assert.equal(shouldShowStickyBuy({ buyIntersecting: false, priceBlocking: true }), false);

  // Scrolled past price (top <= 0, not intersecting) & buy not intersecting -> visible
  assert.equal(isPriceEntryBlocking({ isIntersecting: false, boundingClientRect: { top: -48 } }), false);
  assert.equal(shouldShowStickyBuy({ buyIntersecting: false, priceBlocking: false }), true);

  // Desktop / buy button still in viewport -> hidden even if price scrolled past
  assert.equal(shouldShowStickyBuy({ buyIntersecting: true, priceBlocking: false }), false);

  // Non-yarn product without .yp-yarn-price -> priceBlocking is false, controlled solely by buy area
  assert.equal(isPriceEntryBlocking(null), false);
  assert.equal(shouldShowStickyBuy({ buyIntersecting: false, priceBlocking: false }), true);
});

test('[PDP-1 & PDP-6] YarnStickyBuy observes buy + price, disables steppers when OOS, and chip scrolls/focuses variant-selects', () => {
  const src = read('assets/yarn-pdp.js');
  const registry = new Map();
  let ioCallback = null;
  const observed = [];

  class FakeHTMLElement {
    constructor() {
      this.dataset = {};
      this.inert = true;
    }
  }

  class FakeIntersectionObserver {
    constructor(cb) {
      ioCallback = cb;
    }
    observe(el) {
      observed.push(el);
    }
    disconnect() {}
  }

  class FakeMutationObserver {
    observe() {}
    disconnect() {}
  }

  const sandbox = {
    HTMLElement: FakeHTMLElement,
    IntersectionObserver: FakeIntersectionObserver,
    MutationObserver: FakeMutationObserver,
    Event: class Event {
      constructor(type) {
        this.type = type;
      }
    },
    window: {
      matchMedia: () => ({ matches: false, addEventListener: () => {} }),
      addEventListener: () => {},
    },
    document: {
      addEventListener: () => {},
      removeEventListener: () => {},
      getElementById: () => null,
    },
    customElements: {
      get: (name) => registry.get(name),
      define: (name, cls) => registry.set(name, cls),
    },
  };

  vm.runInNewContext(src, sandbox);
  const YarnStickyBuy = registry.get('yarn-sticky-buy');
  assert.ok(YarnStickyBuy);

  const makeButton = () => {
    const listeners = {};
    return {
      disabled: false,
      textContent: '',
      dataset: {},
      classList: {
        _set: new Set(),
        contains(c) { return this._set.has(c); },
        toggle(c, on) { on ? this._set.add(c) : this._set.delete(c); },
      },
      attributes: {},
      setAttribute(k, v) { this.attributes[k] = v; },
      getAttribute(k) { return this.attributes[k] ?? null; },
      addEventListener(type, fn) { listeners[type] = fn; },
      click() { listeners.click?.(); },
    };
  };

  const minusBtn = makeButton();
  minusBtn.dataset.step = '-1';
  const plusBtn = makeButton();
  plusBtn.dataset.step = '1';
  const addBtn = makeButton();
  const chipBtn = makeButton();
  const mainBtn = makeButton();
  mainBtn.querySelector = () => ({ textContent: '売り切れ' });
  const buyContainer = { id: 'buy-buttons' };
  mainBtn.closest = (sel) => (sel === '.product-form__buttons' ? buyContainer : null);

  const qtyInput = { value: '2', min: '1', max: '10', step: '1', dataset: {}, dispatchEvent: () => {} };
  const priceEl = { id: 'yp-price' };
  let scrolledArgs = null;
  let focusedArgs = null;
  const checkedRadio = {
    closest: () => null,
    focus: (opts) => { focusedArgs = opts; },
  };
  const variantSelects = {
    scrollIntoView: (opts) => { scrolledArgs = opts; },
    querySelector: (sel) => (sel.includes('checked') ? checkedRadio : null),
  };
  const productInfo = {
    querySelector: (sel) => {
      if (sel === '.yp-yarn-price') return priceEl;
      if (sel === 'variant-selects') return variantSelects;
      return null;
    },
  };

  sandbox.document.getElementById = (id) => {
    if (id === 'ProductSubmitButton-sec1') return mainBtn;
    if (id === 'Quantity-sec1') return qtyInput;
    return null;
  };

  const sticky = new YarnStickyBuy();
  sticky.dataset = { section: 'sec1', price: '120000', moneyFormat: '¥{{amount_no_decimals}}', label: '加入 · [price]' };
  sticky.closest = (sel) => (sel === 'product-info' ? productInfo : null);
  sticky.querySelector = (sel) => {
    if (sel === '[data-sticky-add]') return addBtn;
    if (sel === '[data-sticky-qty-value]') return { textContent: '' };
    if (sel === '[data-sticky-qty]') return { hidden: false };
    if (sel === '[data-sticky-error]') return { textContent: '', hidden: true };
    if (sel === '#YarnStickyChip-sec1') return chipBtn;
    return null;
  };
  sticky.querySelectorAll = (sel) => (sel === '[data-step]' ? [minusBtn, plusBtn] : []);

  sticky.connectedCallback();

  // Observes both buy area and price row
  assert.deepEqual(observed, [buyContainer, priceEl]);

  // At scrollY=0: buy not intersecting, price intersecting -> stays hidden
  ioCallback([
    { target: buyContainer, isIntersecting: false },
    { target: priceEl, isIntersecting: true, boundingClientRect: { top: 580 } },
  ]);
  assert.equal(sticky.dataset.visible, 'false');
  assert.equal(sticky.inert, true);

  // Price still below fold on 390x664 -> stays hidden
  ioCallback([
    { target: priceEl, isIntersecting: false, boundingClientRect: { top: 680 } },
  ]);
  assert.equal(sticky.dataset.visible, 'false');

  // Price scrolled above viewport -> becomes visible
  ioCallback([
    { target: priceEl, isIntersecting: false, boundingClientRect: { top: -30 } },
  ]);
  assert.equal(sticky.dataset.visible, 'true');
  assert.equal(sticky.inert, false);

  // Available variant with qty=2 in [1,10] -> both steppers enabled
  assert.equal(minusBtn.disabled, false);
  assert.equal(plusBtn.disabled, false);

  // OOS / disabled main submit -> BOTH steppers disabled
  mainBtn.disabled = true;
  sticky.render();
  assert.equal(addBtn.disabled, true);
  assert.equal(minusBtn.disabled, true);
  assert.equal(plusBtn.disabled, true);

  // Clicking chip smoothly scrolls variant-selects into view and focuses checked radio
  chipBtn.click();
  assert.deepEqual({ ...scrolledArgs }, { behavior: 'smooth', block: 'center' });
  assert.deepEqual({ ...focusedArgs }, { preventScroll: true });

  // Non-yarn product without .yp-yarn-price falls back gracefully
  observed.length = 0;
  const stickyNoPrice = new YarnStickyBuy();
  stickyNoPrice.dataset = { section: 'sec1', price: '120000', moneyFormat: '¥{{amount_no_decimals}}', label: '加入 · [price]' };
  stickyNoPrice.closest = () => ({ querySelector: () => null });
  stickyNoPrice.querySelector = sticky.querySelector;
  stickyNoPrice.querySelectorAll = sticky.querySelectorAll;
  stickyNoPrice.connectedCallback();
  assert.deepEqual(observed, [buyContainer]);
  ioCallback([{ target: buyContainer, isIntersecting: false }]);
  assert.equal(stickyNoPrice.dataset.visible, 'true');
});

test('[PDP-2] product-media.liquid keeps SSR lazy loading and outputs 160px data-thumb-src for image and poster media', () => {
  const liquid = read('snippets/product-media.liquid');
  // Must NOT switch SSR lightbox images to eager
  assert.doesNotMatch(liquid, /loading="eager"/);
  const thumbAttrs = [...liquid.matchAll(/data-thumb-src="\{\{\s*media\.preview_image\s*\|\s*image_url:\s*width:\s*160\s*\}\}"/g)];
  assert.equal(thumbAttrs.length, 2, 'both image and video/model poster output 160px data-thumb-src');
});

test('[PDP-2] ProductModal dynamically prioritizes active ±1 slides, uses data-thumb-src without lazy, and avoids background eager fetch when closed', () => {
  const src = read('assets/product-modal.js');
  const registry = new Map();

  class FakeModalDialog {
    constructor() {
      this._attrs = new Map();
    }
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
      dataset: { mediaType: 'image', thumbSrc: `https://cdn.example/${id}_160.jpg` },
      _attrs: { 'data-media-id': id, src: `https://cdn.example/${id}_1445.jpg`, alt: '' },
      hasAttribute(k) { return k in this._attrs; },
      getAttribute(k) { return this._attrs[k] ?? null; },
      querySelector: () => null,
      classList: {
        contains: (c) => classes.has(c),
        toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)),
      },
      scrollIntoView: () => {},
    };
  };

  const slides = ['m0', 'm1', 'm2', 'm3', 'm4'].map(makeSlide);
  const createdThumbImgs = [];

  const thumbsEl = {
    hidden: false,
    children: [],
    addEventListener: () => {},
    replaceChildren(...nodes) { this.children = nodes; },
  };
  const contentEl = {
    children: slides,
    clientWidth: 400,
    scrollLeft: 0,
    addEventListener: () => {},
    scrollTo: () => {},
    querySelector: (sel) => {
      const m = sel.match(/data-media-id="([^"]+)"/);
      return m ? slides.find((s) => s.getAttribute('data-media-id') === m[1]) || null : slides[0];
    },
  };

  const sandbox = {
    ModalDialog: FakeModalDialog,
    CSS: { escape: (s) => s },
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
      createElement: (tag) => {
        const node = {
          tagName: tag.toUpperCase(),
          dataset: {},
          children: [],
          attributes: {},
          setAttribute(k, v) { this.attributes[k] = v; },
          removeAttribute(k) { delete this.attributes[k]; },
          append(...kids) { this.children.push(...kids); },
          scrollIntoView: () => {},
        };
        if (tag === 'img') createdThumbImgs.push(node);
        return node;
      },
    },
    customElements: {
      get: (name) => registry.get(name),
      define: (name, cls) => registry.set(name, cls),
    },
  };

  vm.runInNewContext(src, sandbox);
  const ProductModal = registry.get('product-modal');

  FakeModalDialog.prototype.querySelector = (sel) => {
    if (sel === '.product-media-modal__content') return contentEl;
    if (sel === '[data-gallery-thumbs]') return thumbsEl;
    return null;
  };
  FakeModalDialog.prototype.querySelectorAll = (sel) => (sel === '[data-media-id]' ? slides : []);
  FakeModalDialog.prototype.dataset = { productTitle: 'Test Yarn' };

  const modal = new ProductModal();
  modal.openedBy = { getAttribute: (k) => (k === 'data-media-id' ? 'm2' : null) };
  modal.showActiveMedia();

  // Active (2) and ±1 neighbors (1, 3) are eager + high; 0 and 4 stay lazy
  assert.equal(slides[0].loading, 'lazy');
  assert.equal(slides[0].fetchPriority, 'auto');
  assert.equal(slides[1].loading, 'eager');
  assert.equal(slides[1].fetchPriority, 'high');
  assert.equal(slides[2].loading, 'eager');
  assert.equal(slides[2].fetchPriority, 'high');
  assert.equal(slides[3].loading, 'eager');
  assert.equal(slides[3].fetchPriority, 'high');
  assert.equal(slides[4].loading, 'lazy');
  assert.equal(slides[4].fetchPriority, 'auto');

  // Thumbnails use 160px data-thumb-src and do NOT set loading='lazy'
  assert.equal(createdThumbImgs.length, 5);
  assert.equal(createdThumbImgs[0].src, 'https://cdn.example/m0_160.jpg');
  assert.equal(createdThumbImgs[0].loading, undefined);

  // Switching to slide 4 promotes 3 & 4 and downgrades 1 & 2 fetchPriority
  modal.goToIndex(4, 'instant');
  assert.equal(slides[4].loading, 'eager');
  assert.equal(slides[4].fetchPriority, 'high');
  assert.equal(slides[3].fetchPriority, 'high');
  assert.equal(slides[1].fetchPriority, 'auto');
  assert.equal(slides[2].fetchPriority, 'auto');

  // Variant update while modal is closed clears cache without triggering background eager/high download
  slides[0].loading = 'lazy';
  slides[0].fetchPriority = 'auto';
  modal.onMediaUpdated('m0');
  assert.equal(modal._visibleMediaCache, null);
  assert.equal(modal.lastThumbSignature, '');
  assert.equal(slides[0].loading, 'lazy');
  assert.equal(slides[0].fetchPriority, 'auto');

  // Variant update while modal is open refreshes active media and prioritizes active ±1 slides
  modal.openedBy = { getAttribute: (k) => (k === 'data-media-id' ? 'm0' : null) };
  modal.setAttribute('open', '');
  modal.onMediaUpdated('m0');
  assert.equal(slides[0].loading, 'eager');
  assert.equal(slides[0].fetchPriority, 'high');
  assert.equal(slides[1].loading, 'eager');
  assert.equal(slides[1].fetchPriority, 'high');
});

test('[PDP-2] lightbox overscroll-behavior: contain and IG lightbox instant card preview swap', () => {
  const mainCss = read('assets/section-main-product.css');
  assert.match(mainCss, /\.product-media-modal__dialog\s*\{[^}]*overscroll-behavior:\s*contain;/);
  assert.match(mainCss, /\.product-media-modal__thumbs\s*\{[^}]*overscroll-behavior:\s*contain;/);

  const igCss = read('assets/yarn-ig.css');
  assert.match(igCss, /\.yig-lightbox__body\s*\{[^}]*overscroll-behavior:\s*contain;/);
  assert.match(igCss, /\.yig-lightbox__embed\s*\{[^}]*overscroll-behavior:\s*contain;/);

  // Behavioral test of YarnIgGallery progressive image placeholder
  const igJs = read('assets/yarn-ig.js');
  const registry = new Map();
  let lastPreload = null;

  class FakeImage {
    constructor() {
      this._listeners = {};
      this.complete = false;
      this.naturalWidth = 0;
      lastPreload = this;
    }
    addEventListener(type, fn) { this._listeners[type] = fn; }
    triggerLoad() {
      this.complete = true;
      this.naturalWidth = 960;
      this._listeners.load?.();
    }
  }

  class FakeHTMLElement {}
  const sandbox = {
    HTMLElement: FakeHTMLElement,
    Image: FakeImage,
    window: { matchMedia: () => ({ matches: false }), addEventListener: () => {} },
    document: {
      createElement: (tag) => ({ tagName: tag.toUpperCase(), isConnected: true, src: '', alt: '' }),
    },
    customElements: {
      get: (n) => registry.get(n),
      define: (n, c) => registry.set(n, c),
    },
  };
  vm.runInNewContext(igJs, sandbox);
  const YarnIgGallery = registry.get('yarn-ig-gallery');
  const gallery = new YarnIgGallery();
  const appended = [];
  gallery.items = [
    { coverUrl: 'https://cdn.example/post_960.jpg', caption: 'Post 1', videoSources: [] },
    { coverUrl: 'https://cdn.example/post2_960.jpg', caption: 'Post 2', videoSources: [] },
  ];
  gallery.index = 0;
  gallery.opener = {
    dataset: { yigOpen: '0' },
    querySelector: () => ({ complete: true, naturalWidth: 320, currentSrc: 'https://cdn.example/post_480.jpg' }),
  };
  gallery.dialog = { setAttribute: () => {}, querySelector: () => null };
  gallery.imgWrap = { hidden: true, appendChild: (el) => appended.push(el) };

  gallery.renderMedia(gallery.items[0]);
  assert.equal(appended.length, 1);
  // Instant preview from already-loaded card image (no raw brown box!)
  assert.equal(appended[0].src, 'https://cdn.example/post_480.jpg');
  assert.equal(lastPreload.src, 'https://cdn.example/post_960.jpg');

  // Once 960px finishes loading while still on item 0, upgrades seamlessly
  lastPreload.triggerLoad();
  assert.equal(appended[0].src, 'https://cdn.example/post_960.jpg');
});

test('[PDP-4] yarn PDP restores muted smaller strikethrough compare-at price hierarchy', () => {
  const css = read('assets/yarn-pdp.css');
  const baseRuleIdx = css.indexOf('product-info.yarn-product-page--yarn .yp-yarn-price .price .price-item {');
  const saleRuleMatch = css.match(
    /product-info\.yarn-product-page--yarn \.yp-yarn-price \.price--on-sale \.price-item--regular\s*\{([^}]*)\}/
  );
  assert.ok(baseRuleIdx !== -1, 'base .price-item rule exists');
  assert.ok(saleRuleMatch, 'compare-at price rule exists');
  assert.ok(saleRuleMatch.index > baseRuleIdx, 'compare-at rule must come after base .price-item rule');
  assert.match(saleRuleMatch[1], /font-size:\s*var\(--yarn-fs-15\)/);
  assert.match(saleRuleMatch[1], /font-weight:\s*400/);
  assert.match(saleRuleMatch[1], /color:\s*var\(--yarn-text-muted\)/);
});

test('[PDP-5] yarn-ig-posts-json renders variant-consistent and yarn_project.kit_price_from prices across metaobject and block modes', async () => {
  const template = read('snippets/yarn-ig-posts-json.liquid');
  assert.doesNotMatch(template, /from_price_html/, 'must use yarn_project.kit_price_from rather than machine-translated from_price_html');
  assert.equal([...template.matchAll(/'yarn_project\.kit_price_from'\s*\|\s*t:\s*price:\s*p_min_money/g)].length, 2);

  const engine = new Liquid({ root: ['snippets'], extname: '.liquid' });
  engine.registerFilter('t', (key, ...args) => {
    const params = Object.fromEntries(args.filter((a) => Array.isArray(a)));
    if (key === 'yarn_project.kit_price_from') return `${params.price} 起`;
    if (key === 'yarn_project.kit_not_on_sale') return '暂未开售';
    return key;
  });
  engine.registerFilter('money', (cents) => `¥${Math.round(Number(cents) / 100).toLocaleString('en-US')}`);
  engine.registerFilter('image_url', (img, opts) => `https://cdn.example/${img}?width=${opts?.width || 960}`);
  engine.registerFilter('json', (val) => JSON.stringify(val));

  const renderJson = async (ctx) => {
    const out = await engine.parseAndRender(template, {
      settings: { social_instagram_link: 'https://www.instagram.com/hitoami_official/' },
      ...ctx,
    });
    const m = out.match(/<script[^>]*>([\s\S]*?)<\/script>/);
    assert.ok(m, 'renders JSON script tag');
    return JSON.parse(m[1]);
  };

  // Metaobject mode: single-price uses selected_or_first_available_variant.price, varying uses from_price_html, <=0 uses kit_not_on_sale
  const metaItems = await renderJson({
    source_type: 'metaobject',
    items: [
      {
        id: 'ig-1',
        caption: { value: 'Caption 1' },
        ig_url: { value: 'https://www.instagram.com/p/abc/' },
        cover: { value: 'cover1.jpg' },
        note: { value: '' },
        video: { value: null },
        products: {
          value: [
            {
              id: 1,
              url: '/products/yarn-a',
              title: 'Yarn A',
              price: 98000,
              price_min: 98000,
              price_varies: false,
              selected_or_first_available_variant: { price: 120000 },
              featured_image: 'a.jpg',
              metafields: { yarn: {} },
            },
            {
              id: 2,
              url: '/products/yarn-b',
              title: 'Yarn B',
              price: 68000,
              price_min: 68000,
              price_varies: true,
              selected_or_first_available_variant: { price: 98000 },
              featured_image: 'b.jpg',
              metafields: { yarn: {} },
            },
            {
              id: 3,
              url: '/products/yarn-c',
              title: 'Yarn C',
              price: 0,
              price_min: 0,
              price_varies: false,
              selected_or_first_available_variant: { price: 0 },
              featured_image: 'c.jpg',
              metafields: { yarn: {} },
            },
          ],
        },
      },
    ],
  });
  assert.equal(metaItems[0].products[0].price, '¥1,200');
  assert.equal(metaItems[0].products[1].price, '¥680 起');
  assert.equal(metaItems[0].products[2].price, '暂未开售');

  // Block mode matches metaobject mode
  const blockItems = await renderJson({
    source_type: 'block',
    items: [
      {
        id: 'blk-1',
        type: 'post',
        settings: {
          caption: 'Block Post',
          ig_url: 'https://www.instagram.com/p/def/',
          cover: 'cover2.jpg',
          note: '',
          video: null,
          product: {
            id: 4,
            url: '/products/yarn-d',
            title: 'Yarn D',
            price: 70000,
            price_min: 70000,
            price_varies: true,
            selected_or_first_available_variant: { price: 90000 },
            featured_image: 'd.jpg',
            metafields: { yarn: {} },
          },
        },
      },
    ],
  });
  assert.equal(blockItems[0].products[0].price, '¥700 起');
});

test('[PDP-6] sticky bar markup uses button chip, 96px swatch width, sunken fallback, and SSR OOS disabled steppers', () => {
  const stickyLiquid = read('snippets/yarn-pdp-sticky-buy.liquid');
  assert.match(stickyLiquid, /<button type="button" class="yp-sticky__chip" id="YarnStickyChip-\{\{ section_id \}\}"/);
  assert.match(stickyLiquid, /image_url:\s*width:\s*96/);
  assert.doesNotMatch(stickyLiquid, /image_url:\s*width:\s*88/);
  assert.match(stickyLiquid, /data-step="-1"[^>]*\{% if sticky_disabled %\} disabled\{% endif %\}/);
  assert.match(stickyLiquid, /data-step="1"[^>]*\{% if sticky_disabled %\} disabled\{% endif %\}/);

  const pdpCss = read('assets/yarn-pdp.css');
  assert.match(pdpCss, /\.yp-sticky__swatch\s*\{[^}]*background-color:\s*var\(--yarn-bg-sunken\)/);
  assert.match(pdpCss, /\.yp-sticky__chip\s*\{[^}]*cursor:\s*pointer/);
});

test('[PDP-7] tablet stacks quantity/CTA full-width below 990px, and desktop keeps align-self: start with sticky media wrapper', () => {
  const pdpCss = read('assets/yarn-pdp.css');
  const tabletBlock = pdpCss.slice(
    pdpCss.lastIndexOf('@media (min-width: 750px)'),
    pdpCss.indexOf('@media (min-width: 990px)')
  );
  assert.match(tabletBlock, /\.product__info-container > \.product-form__quantity\s*\{\s*grid-column:\s*1 \/ -1;/);
  assert.match(tabletBlock, /\.product__info-container > div:has\(> product-form\)\s*\{\s*grid-column:\s*1 \/ -1;/);

  const desktopBlock = pdpCss.slice(pdpCss.indexOf('@media (min-width: 990px)'));
  assert.match(desktopBlock, /\.product__info-container > \.product-form__quantity\s*\{\s*grid-column:\s*1;/);
  assert.match(desktopBlock, /\.product__info-container > div:has\(> product-form\)\s*\{\s*grid-column:\s*2 \/ -1;/);

  const mainProduct = read('sections/main-product.liquid');
  assert.match(
    mainProduct,
    /class="grid__item product__media-wrapper\{% if section\.settings\.enable_sticky_info %\} product__media-wrapper--sticky\{% endif %\} yarn-pdp-gallery"/
  );

  const galleryCss = read('assets/yarn-pdp-gallery.css');
  assert.match(galleryCss, /\.yarn-pdp-gallery\s*\{\s*align-self:\s*start;\s*\}/);
  assert.match(
    galleryCss,
    /\.yarn-pdp-gallery\.product__media-wrapper--sticky\s*\{[^}]*position:\s*sticky;[^}]*top:\s*calc\(var\(--header-height,\s*84px\)\s*\+\s*var\(--yarn-space-4\)\);/
  );
  assert.match(
    galleryCss,
    /body:has\(\.section-header\.shopify-section-header-hidden\)\s+\.yarn-pdp-gallery\.product__media-wrapper--sticky/
  );
});

test('[PDP-8] PDP and IG lightbox interactive controls meet 44px (--yarn-touch) minimum touch target', () => {
  const pdpCss = read('assets/yarn-pdp.css');
  assert.match(pdpCss, /\.yp-oos-group__summary\s*\{[^}]*min-height:\s*var\(--yarn-touch\)/);
  assert.match(pdpCss, /\.yp-swatches-toggle\s*\{[^}]*min-height:\s*var\(--yarn-touch\)/);
  assert.match(pdpCss, /\.yp-yarn-work-pill\s*\{[^}]*min-height:\s*var\(--yarn-touch\)/);

  const igCss = read('assets/yarn-ig.css');
  assert.match(igCss, /\.yig-lightbox__m-circle\s*\{[^}]*width:\s*var\(--yarn-touch\);[^}]*height:\s*var\(--yarn-touch\);/);
  assert.match(igCss, /\.yig-lightbox__m-cta\s*\{[^}]*min-height:\s*var\(--yarn-touch\);/);
  assert.match(igCss, /\.yig-lightbox__close\s*\{[^}]*width:\s*var\(--yarn-touch\);[^}]*height:\s*var\(--yarn-touch\);/);
});

test('[PDP-10] P2 fixes: toggleSubmitButton before variantChange, quantity_rule_soldout defined before input, icon-3d-model.svg', () => {
  const productInfo = read('assets/product-info.js');
  const updateBody = productInfo.slice(
    productInfo.indexOf('handleUpdateProductInfo(productUrl)'),
    productInfo.indexOf('updateVariantInputs(variantId)')
  );
  const validBranch = updateBody.slice(updateBody.indexOf('this.updateMedia('));
  const toggleIdx = validBranch.indexOf('toggleSubmitButton(');
  const publishIdx = validBranch.indexOf('publish(PUB_SUB_EVENTS.variantChange');
  assert.ok(toggleIdx !== -1 && publishIdx !== -1);
  assert.ok(toggleIdx < publishIdx, 'toggleSubmitButton must run before publish(variantChange)');
  assert.match(productInfo, /this\.productModal\?\.onMediaUpdated\?\.\(variantFeaturedMediaId\)/);

  const buyButtons = read('snippets/buy-buttons.liquid');
  const assignIdx = buyButtons.indexOf('assign quantity_rule_soldout');
  const inputIdx = buyButtons.indexOf('name="id"');
  assert.ok(assignIdx !== -1 && inputIdx !== -1);
  assert.ok(assignIdx < inputIdx, 'quantity_rule_soldout must be assigned before hidden id input');

  const productMedia = read('snippets/product-media.liquid');
  assert.doesNotMatch(productMedia, /'icon-3d-model'\s*\|/, 'no bare icon-3d-model without .svg extension');
  assert.equal([...productMedia.matchAll(/'icon-3d-model\.svg'\s*\|\s*inline_asset_content/g)].length, 2);
});

test('[Issue 500] mobile PDP heart aligns inside peek slide, lightboxes constrain grid column, and drawer/row/finished icons align', () => {
  const galleryCss = read('assets/yarn-pdp-gallery.css');
  const mobileBlock = galleryCss.slice(galleryCss.indexOf('@media screen and (max-width: 749px)'));
  assert.match(mobileBlock, /\.product-media-container\.constrain-height\s*\{\s*--constrained-height:\s*100%;\s*\}/);
  assert.match(mobileBlock, /\.product-media-container\.constrain-height\.media-fit-contain\s*\{\s*width:\s*100%;\s*\}/);
  assert.match(
    mobileBlock,
    /\.yarn-pdp-gallery:has\(\.product__media-item:nth-child\(2\)\)\s*>\s*\.yarn-favorite\s*\{\s*right:\s*calc\(44px \+ var\(--yarn-space-3\)\);\s*\}/
  );
  assert.match(
    mobileBlock,
    /\.yarn-pdp-gallery\s+\.product__media-list\.grid--peek\.slider\s+\.product__media-item:first-of-type\s*\{\s*margin-left:\s*0;\s*\}/
  );

  const mainProductCss = read('assets/section-main-product.css');
  assert.match(
    mainProductCss,
    /\.product-media-modal__dialog\s*\{[^}]*display:\s*grid;[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\);/
  );

  const cartCss = read('assets/yarn-cart.css');
  assert.match(
    cartCss,
    /\.cart-drawer \.drawer__close\s*\{[^}]*display:\s*inline-flex;[^}]*align-items:\s*center;[^}]*justify-content:\s*center;/
  );

  const kitPdpCss = read('assets/yarn-kit-pdp.css');
  const kitPlaySvg = kitPdpCss.match(/\.yk-video__play svg\s*\{([^}]*)\}/)?.[1] || '';
  assert.doesNotMatch(kitPlaySvg, /margin-left/);

  const cardsCss = read('assets/yarn-cards.css');
  assert.match(cardsCss, /\.yx-product-card--row \.yarn-favorite\.yx-card-fav\s*\{\s*top:\s*6px;\s*right:\s*6px;/);
  assert.match(cardsCss, /\.yx-product-card--row \.yx-card-cart--media\s*\{\s*right:\s*6px;\s*bottom:\s*6px;/);

  const protoCss = read('assets/yarn-prototype.css');
  const favBase = protoCss.match(/\.yarn-favorite\s*\{([^}]*)\}/)?.[1] || '';
  assert.match(favBase, /display:\s*grid;/);
  assert.match(favBase, /place-items:\s*center;/);
  assert.match(favBase, /padding:\s*0;/);

  const foundationCss = read('assets/yarn-foundation.css');
  assert.match(
    foundationCss,
    /html\[data-input-modality='pointer'\][^\{]*:focus-visible[^\{]*\{\s*outline:\s*none !important;/
  );
  assert.match(foundationCss, /\.yarn-close\s*\{[^}]*width:\s*var\(--yarn-touch\);[^}]*background:\s*var\(--yarn-bg-band\);/);
  const globalJs = read('assets/global.js');
  assert.match(globalJs, /html\.dataset\.inputModality\s*=\s*'pointer'/);
  assert.match(globalJs, /html\.dataset\.inputModality\s*=\s*'keyboard'/);
  assert.match(globalJs, /--vvh-sheet/);
  assert.doesNotMatch(globalJs, /--vvt/);
  assert.doesNotMatch(globalJs, /--vvh'/);
  assert.doesNotMatch(globalJs, /visualViewport\.addEventListener\('scroll'/);

  // Shared close-button snippet reused across drawers, popovers, dialogs, and lightboxes
  const closeSnippet = read('snippets/yarn-close-button.liquid');
  assert.match(closeSnippet, /class="yarn-close/);
  assert.match(closeSnippet, /'icon-close\.svg'\s*\|\s*inline_asset_content/);
  for (const tpl of [
    'snippets/cart-drawer.liquid',
    'snippets/yarn-card-quick-add.liquid',
    'snippets/yarn-filter-menus.liquid',
    'snippets/yarn-sort-menu.liquid',
    'snippets/product-media-modal.liquid',
    'sections/main-product.liquid',
    'snippets/yarn-ig-lightbox.liquid',
    'snippets/cart-notification.liquid',
  ]) {
    assert.match(read(tpl), /render 'yarn-close-button'/, `${tpl} must reuse yarn-close-button`);
  }

  // Smart-paste coarse-pointer expand avoids forcing soft keyboard jump; cart drawer stays full-height without fighting iOS WebKit visualViewport
  const addrJs = read('assets/yarn-address-paste.js');
  assert.match(addrJs, /\(pointer:\s*coarse\)/);
  assert.match(addrJs, /input\.focus\(\{\s*preventScroll:\s*true\s*\}\)/);
  const drawerCss = read('assets/component-cart-drawer.css');
  assert.doesNotMatch(drawerCss, /var\(--vvt/);
  assert.doesNotMatch(drawerCss, /var\(--vvh/);
  assert.match(drawerCss, /@media screen and \(max-height:\s*480px\) and \(min-width:\s*600px\)/);
  assert.doesNotMatch(cartCss, /html\[data-keyboard-open='true'\]/);
  assert.match(cartCss, /@media screen and \(max-height:\s*500px\) and \(max-width:\s*749px\)[\s\S]*\.drawer__footer\s*\{\s*display:\s*none;\s*\}/);
});

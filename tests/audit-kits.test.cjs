const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { Liquid } = require('liquidjs');
const { renderFixture } = require('../scripts/proof-fixtures.cjs');

const ROOT = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const field = (value) => ({ value });

function stripJsonComments(raw) {
  return raw.replace(/^\s*\/\*[\s\S]*?\*\//, '');
}

async function renderKitPage(metaobject, locale = 'ja') {
  const localeFile = locale === 'en' ? 'en.default.json' : `${locale}.json`;
  const translations = JSON.parse(stripJsonComments(read(path.join('locales', localeFile))));
  const prefix = locale === 'ja' ? '' : `/${locale === 'zh-CN' ? 'zh' : locale}`;
  const engine = new Liquid({
    root: [path.join(ROOT, 'snippets')],
    extname: '.liquid',
    strictFilters: true,
    globals: {
      section: { id: 'audit-kit', settings: {} },
      settings: { yarn_line_url: '' },
      routes: { root_url: prefix || '/', cart_url: `${prefix}/cart`, cart_add_url: `${prefix}/cart/add`, all_products_collection_url: `${prefix}/collections/all` },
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

test('KIT-1: kit list card head allows wrapping so narrow mobile cards and sold-out/pending notes do not crush titles', () => {
  const kitCss = read('assets/yarn-kit.css');
  assert.doesNotMatch(kitCss, /\.yk-list__card\s+\.yx-project-pick__head\s*\{[^}]*flex-wrap:\s*nowrap/);
  assert.match(kitCss, /\.yk-list__card\s+\.yx-project-pick__head\s*\{[^}]*flex-wrap:\s*wrap/);
  assert.match(kitCss, /\.yk-list__card\s+\.yx-project-pick__title\s*\{[^}]*flex:\s*1\s+1\s+8em/);
});

test('KIT-2: kit PDP uses unified gallery CSS, tablet centers at 520px, desktop spacing is tightened, and no new mobile sticky bar is added', () => {
  const pdpCss = read('assets/yarn-kit-pdp.css');
  const galleryCss = read('assets/yarn-pdp-gallery.css');
  const pdpLiquid = read('sections/yarn-kit-page.liquid');

  assert.match(pdpLiquid, /'yarn-pdp-gallery\.css'\s*\|\s*asset_url\s*\|\s*stylesheet_tag/);
  assert.match(galleryCss, /\.yarn-pdp-gallery\s+\.product-media-container\s*\{[^}]*--aspect-ratio:\s*1;/);
  assert.match(galleryCss, /\.yarn-pdp-gallery\s+\.thumbnail-slider\s*\{\s*display:\s*none;\s*\}/);
  assert.match(galleryCss, /\.yarn-pdp-gallery\s+\.product__media-list\.slider\s+\.product__media-item\s*\{[^}]*width:\s*calc\(100%\s*-\s*44px\);/);

  const tabletBlock = pdpCss.match(/@media\s*\(min-width:\s*750px\)\s+and\s+\(max-width:\s*989px\)\s*\{([\s\S]*?)\n\}/)?.[1] || '';
  assert.match(tabletBlock, /\.yk-page__media\s*\{[^}]*width:\s*min\(100%,\s*520px\)/);
  assert.match(tabletBlock, /\.yk-page__media\s*\{[^}]*margin-inline:\s*auto/);
  assert.doesNotMatch(tabletBlock, /max-height:/);

  // Desktop vertical tightening appears after base rules so it wins the cascade.
  const desktopTightenIdx = pdpCss.lastIndexOf('@media (min-width: 990px)');
  const baseContentsIdx = pdpCss.indexOf('.yk-pdp-contents {');
  assert.ok(desktopTightenIdx > baseContentsIdx, 'desktop tightening media query must appear after base rules');
  const desktopTighten = pdpCss.slice(desktopTightenIdx);
  assert.match(desktopTighten, /\.yk-page__summary\s*\{[^}]*margin:\s*var\(--yarn-space-1\)\s+0\s+var\(--yarn-space-3\)/);
  assert.match(desktopTighten, /\.yk-pdp-contents\s*\{[^}]*padding:\s*var\(--yarn-space-3\)/);

  // Mobile sticky bar stays deferred per #7.
  assert.doesNotMatch(pdpLiquid, /yk-sticky|yk-pdp-sticky/);
  assert.doesNotMatch(pdpCss, /\.yk-sticky|\.yk-pdp-sticky/);
});

test('KIT-3: desktop sticky media adapts to floating header height and avoids fixed gap when header hides', () => {
  const galleryCss = read('assets/yarn-pdp-gallery.css');
  assert.match(
    galleryCss,
    /\.yarn-pdp-gallery\.product__media-wrapper--sticky\s*\{[^}]*position:\s*sticky;[^}]*top:\s*calc\(var\(--header-height,\s*84px\)\s*\+\s*var\(--yarn-space-4\)\)/
  );
  assert.match(
    galleryCss,
    /body:has\(\.section-header\s*>\s*div\.header-wrapper\)\s+\.yarn-pdp-gallery\.product__media-wrapper--sticky\s*\{[^}]*top:\s*var\(--yarn-space-5\)/
  );
  assert.match(
    galleryCss,
    /@media\s+screen\s+and\s+\(min-width:\s*990px\)\s+and\s+\(max-width:\s*1339px\)\s*\{[\s\S]*body:has\(\.section-header\.shopify-section-header-hidden\)\s+\.yarn-pdp-gallery\.product__media-wrapper--sticky\s*\{[^}]*top:\s*var\(--yarn-space-5\)/
  );
  assert.match(galleryCss, /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*\.yarn-pdp-gallery\.product__media-wrapper--sticky\s*\{\s*transition:\s*none;\s*\}/);
});

test('KIT-5: kit gallery uses unified <media-gallery> and colorway selection syncs active slide and modal pre-warm in yarn-kit-buy.js', () => {
  const galleryLiquid = read('snippets/yarn-kit-media-gallery.liquid');
  assert.match(galleryLiquid, /<media-gallery\b/);
  assert.match(galleryLiquid, /id="GalleryThumbnails-\{\{ section\.id \}\}"/);
  assert.doesNotMatch(galleryLiquid, /class="yk-page__thumbs"/);

  const registry = new Map();
  class FakeNode {
    constructor(opts = {}) {
      this.dataset = opts.dataset || {};
      this.value = opts.value || '';
      this.checked = Boolean(opts.checked);
      this.disabled = Boolean(opts.disabled);
      this.hidden = Boolean(opts.hidden);
      this.textContent = opts.textContent || '';
      this.attrs = { ...(opts.attrs || {}) };
      this._classes = new Set(opts.classes || []);
      this.classList = {
        toggle: (cls, force) => { if (force) this._classes.add(cls); else this._classes.delete(cls); },
        contains: (cls) => this._classes.has(cls),
      };
    }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    removeAttribute(k) { delete this.attrs[k]; }
    getAttribute(k) { return this.attrs[k]; }
    addEventListener() {}
    querySelector(sel) { return this._one?.[sel] || null; }
    querySelectorAll(sel) { return this._all?.[sel] || []; }
  }
  const modalCalls = [];
  const teleportedModal = { onMediaUpdated: (id) => modalCalls.push(id) };
  const sandbox = {
    HTMLElement: FakeNode,
    customElements: { get: (n) => registry.get(n), define: (n, c) => registry.set(n, c) },
    document: {
      querySelector: () => null,
      getElementById: (id) => (id === 'ProductModal-audit-kit' ? teleportedModal : null),
    },
    window: { location: { pathname: '/pages/kits/test', assign() {} }, routes: { cart_url: '/cart', cart_add_url: '/cart/add' } },
    fetch: async () => ({ ok: true, json: async () => ({}) }),
    AbortController,
    setTimeout,
    clearTimeout,
    encodeURIComponent,
    Map,
  };
  vm.runInNewContext(read('assets/yarn-kit-buy.js'), sandbox);
  const YarnKitPage = registry.get('yarn-kit-page');

  // Case 1: upgraded <media-gallery> + teleported <product-modal> (moved to document.body by ModalDialog) receive setActiveMedia and onMediaUpdated.
  const host = new YarnKitPage();
  const galleryCalls = [];
  const mediaGallery = { setActiveMedia: (id, prepend) => galleryCalls.push({ id, prepend }) };
  const r1 = new FakeNode({ value: '1', checked: true, dataset: { ready: 'true', addLabel: 'Add 4', mediaSrc: '/a.jpg', imageSrc: '/a.jpg?width=1200', items: '[]' } });
  const r2 = new FakeNode({ value: '2', checked: false, dataset: { ready: 'true', addLabel: 'Add 6', mediaSrc: '/b.jpg', imageSrc: '/b.jpg?width=1200', items: '[]' } });
  const s1 = new FakeNode({ dataset: { mediaId: 'audit-kit-kit-1', kitSrc: '/a.jpg', kitModalId: 'kit-1', imageSrc: '/a.jpg?width=1200' }, classes: ['is-active'] });
  const s2 = new FakeNode({ dataset: { mediaId: 'audit-kit-kit-2', kitSrc: '/b.jpg', kitModalId: 'kit-2', imageSrc: '/b.jpg?width=1200' } });
  const btn = new FakeNode();
  host.dataset = { section: 'audit-kit' };
  host._one = { 'media-gallery': mediaGallery, '[data-kit-add]': btn };
  host._all = { 'media-gallery .product__media-item[data-media-id]': [s1, s2], '[data-kit-colorway]': [r1, r2], '[data-kit-panel]': [] };
  host.connectedCallback();

  host.selectColorway('2');
  assert.deepEqual(galleryCalls, [{ id: 'audit-kit-kit-2', prepend: false }]);
  assert.deepEqual(modalCalls, ['kit-2']);

  // Case 2: fallback when <media-gallery> has not upgraded yet updates .is-active and aria-current directly.
  const fallbackHost = new YarnKitPage();
  const t1Btn = new FakeNode({ attrs: { 'aria-current': 'true' } });
  const t2Btn = new FakeNode();
  const t1 = new FakeNode({ dataset: { target: 'sec-kit-1' } });
  t1._one = { button: t1Btn };
  const t2 = new FakeNode({ dataset: { target: 'sec-kit-2' } });
  t2._one = { button: t2Btn };
  const fs1 = new FakeNode({ dataset: { mediaId: 'sec-kit-1', kitSrc: '/a.jpg', kitModalId: 'kit-1' }, classes: ['is-active'] });
  const fs2 = new FakeNode({ dataset: { mediaId: 'sec-kit-2', kitSrc: '/b.jpg', kitModalId: 'kit-2' } });
  fallbackHost.dataset = {};
  fallbackHost._one = { 'media-gallery': {}, '[data-kit-add]': new FakeNode() };
  fallbackHost._all = {
    'media-gallery .product__media-item[data-media-id]': [fs1, fs2],
    'media-gallery [data-target]': [t1, t2],
    '[data-kit-colorway]': [r1, r2],
    '[data-kit-panel]': [],
  };
  fallbackHost.connectedCallback();
  fallbackHost.selectColorway('2');
  assert.equal(fs1.classList.contains('is-active'), false);
  assert.equal(fs2.classList.contains('is-active'), true);
  assert.equal(t1Btn.getAttribute('aria-current'), undefined);
  assert.equal(t2Btn.getAttribute('aria-current'), 'true');
});

test('KIT-5: yarn-kit-video uses playsinline=1 and keeps poster fallback until iframe load fires', () => {
  const registry = new Map();
  let timerFn = null;
  class FakeElement {
    constructor(tag = 'div') {
      this.tagName = tag.toUpperCase();
      this.dataset = {};
      this.style = {};
      this.listeners = {};
      this.children = [];
      this.removed = false;
      this.focused = false;
    }
    addEventListener(type, fn) { this.listeners[type] = fn; }
    querySelector(sel) {
      if (sel === 'iframe') return this.children.find((c) => c.tagName === 'IFRAME') || null;
      return this._nodes?.[sel] || null;
    }
    appendChild(child) { this.children.push(child); return child; }
    remove() { this.removed = true; }
    focus() { this.focused = true; }
  }
  const sandbox = {
    HTMLElement: FakeElement,
    customElements: { get: (n) => registry.get(n), define: (n, c) => registry.set(n, c) },
    document: { createElement: (tag) => new FakeElement(tag) },
    setTimeout: (fn) => { timerFn = fn; return 1; },
    clearTimeout: () => {},
    encodeURIComponent,
  };
  vm.runInNewContext(read('assets/yarn-kit-video.js'), sandbox);
  const YarnKitVideo = registry.get('yarn-kit-video');

  // Case 1: fallbackTimer fires before load -> trigger stays intact (no blank box), and later error still cleans up iframe.
  const host1 = new YarnKitVideo();
  const btn1 = new FakeElement('button');
  const frame1 = new FakeElement('div');
  host1.dataset.videoId = 'TTwHKPgL1Pw';
  host1.dataset.videoTitle = 'Video';
  host1._nodes = { '[data-kit-video-play]': btn1, '[data-kit-video-frame]': frame1 };
  host1.connectedCallback();
  btn1.listeners.click();
  const iframe1 = frame1.children[0];
  assert.match(iframe1.src, /playsinline=1/);
  assert.equal(iframe1.style.pointerEvents, 'none');
  timerFn();
  assert.equal(btn1.removed, false, 'fallback timer must not destroy poster before iframe load');
  assert.equal(iframe1.focused, false, 'fallback timer must not steal focus before load');
  iframe1.listeners.error();
  assert.equal(iframe1.removed, true, 'error after fallback timer must still remove broken iframe');

  // Case 2: real load event reveals iframe, removes poster trigger, and focuses iframe.
  const host2 = new YarnKitVideo();
  const btn2 = new FakeElement('button');
  const frame2 = new FakeElement('div');
  host2.dataset.videoId = 'TTwHKPgL1Pw';
  host2._nodes = { '[data-kit-video-play]': btn2, '[data-kit-video-frame]': frame2 };
  host2.connectedCallback();
  btn2.listeners.click();
  const iframe2 = frame2.children[0];
  iframe2.listeners.load({ type: 'load' });
  assert.equal(iframe2.style.opacity, '1');
  assert.equal(iframe2.style.pointerEvents, '');
  assert.equal(btn2.removed, true);
  assert.equal(iframe2.focused, true);
});

test('KIT-6: kit list suppresses per-card tutorial badge when banner states all kits include video tutorials', () => {
  const kitCss = read('assets/yarn-kit.css');
  const listLiquid = read('sections/yarn-kit-list.liquid');
  assert.match(listLiquid, /yk-list--tutorial-all/);
  assert.match(kitCss, /\.yk-list--tutorial-all\s+\.yx-project-pick__tutorial\s*\{\s*display:\s*none;\s*\}/);
});

test('KIT-7: interactive links on kit PDP and list meet 44px (--yarn-touch) touch targets', () => {
  const pdpCss = read('assets/yarn-kit-pdp.css');
  const kitCss = read('assets/yarn-kit.css');
  for (const selector of [
    /\.yk-video__ext\s*\{[^}]*min-height:\s*var\(--yarn-touch\)/,
    /\.yk-shortage-link\s*\{[^}]*min-height:\s*var\(--yarn-touch\)/,
    /\.yk-page__cart-link\s*\{[^}]*min-height:\s*var\(--yarn-touch\)/,
    /\.yk-page__info\s*>\s*\.yx-exit\.yx-exit--compact\s*>\s*\.yx-exit__cta\s*\{[^}]*min-height:\s*var\(--yarn-touch\)/,
    /\.yk-page__crumb\s+a\s*\{[^}]*min-height:\s*var\(--yarn-touch\)/,
  ]) {
    assert.match(pdpCss, selector, `Missing 44px touch target in yarn-kit-pdp.css: ${selector}`);
  }
  const filterCss = read('assets/yarn-filter-bar.css');
  assert.match(filterCss, /\.ycb-crumbs\s+a\s*\{[^}]*min-height:\s*var\(--yarn-touch\)/);
});

test('KIT-8: no-tools and self-supply note renders clean separated markup without swallowed whitespace across all 3 locales', async () => {
  for (const locale of ['ja', 'zh-CN', 'en']) {
    const html = await renderFixture('kit-with-video', locale);
    const noteMatch = html.match(/<p class="yk-pdp-contents__note">([\s\S]*?)<\/p>/);
    assert.ok(noteMatch, `missing contents note in ${locale}`);
    const noteHtml = noteMatch[1];
    assert.match(noteHtml, /<span class="yk-pdp-contents__sep" aria-hidden="true">·<\/span>/);
    assert.doesNotMatch(noteHtml, /[^\s>]·/, `glued middot punctuation in ${locale}: ${noteHtml}`);
    if (locale === 'en') {
      assert.match(noteHtml, /Bring your own:\s*<span data-proof-content>9mm<\/span>/);
    } else {
      assert.match(noteHtml, /：<span data-proof-content>9mm<\/span>/);
    }
  }
});

test('KIT-9: SSR renders default colorway ball count in CTA and marks deduplicated thumbnail matching initial_hero active', async () => {
  const yarn = { id: 101, title: 'Yukichan', url: '/products/yukichan', featured_image: { src: '/y.jpg' } };
  const vOos = { id: 1011, available: false, price: 140000, title: '01', inventory_management: 'shopify', inventory_policy: 'deny', inventory_quantity: 0, url: '/products/yukichan?variant=1011', product: yarn, featured_image: { src: '/y1.jpg' } };
  const vReady = { id: 1012, available: true, price: 140000, title: '02', inventory_management: 'shopify', inventory_policy: 'deny', inventory_quantity: 12, url: '/products/yukichan?variant=1012', product: yarn, featured_image: { src: '/y2.jpg' } };

  // Colorway 1 is OOS, colorway 2 is ready (default_cw_index = 2) and shares image /shared.jpg with colorway 1!
  const cw1 = { name: field('Sold Out Ivory'), image: field({ src: '/shared.jpg' }), yarn_1: field(vOos), qty_1: field(2), yarn_2: field(null), qty_2: field(0), yarn_3: field(null), qty_3: field(0) };
  const cw2 = { name: field('Ready Ivory'), image: field({ src: '/shared.jpg' }), yarn_1: field(vReady), qty_1: field(5), yarn_2: field(null), qty_2: field(0), yarn_3: field(null), qty_3: field(0) };
  const cw3 = { name: field('Berry'), image: field({ src: '/berry.jpg' }), yarn_1: field(vReady), qty_1: field(3), yarn_2: field(null), qty_2: field(0), yarn_3: field(null), qty_3: field(0) };
  const colorways = [cw1, cw2, cw3];
  colorways.count = 3;

  const kit = {
    system: { id: 'kit-edge', handle: 'edge-kit', url: '/pages/kits/edge-kit' },
    title: field('Edge Test Kit'),
    summary: field('Summary'),
    cover: field({ src: '/cover.jpg' }),
    gallery: field([{ src: '/gal-1.jpg' }]),
    colorways: { value: colorways },
    video_url: field('https://youtu.be/TTwHKPgL1Pw'),
    tools: field('8mm'),
    finished_product: field(null),
    description: field('Desc'),
  };

  const html = await renderKitPage(kit, 'zh-CN');
  const zhLocale = JSON.parse(stripJsonComments(read('locales/zh-CN.json')));
  const expectedZhCta = zhLocale.yarn_project.kit_add_balls.replace(/\{\{\s*count\s*\}\}/g, '5');

  // 1) SSR CTA directly renders colorway 2's full localized 5-ball label (zero hydration flash).
  const ctaMatch = html.match(/<button type="button" class="yk-page__cta" data-kit-add>\s*([\s\S]*?)\s*<\/button>/);
  assert.ok(ctaMatch, 'missing SSR CTA button');
  assert.equal(ctaMatch[1].trim(), expectedZhCta);

  const htmlJa = await renderKitPage(kit, 'ja');
  const jaLocale = JSON.parse(stripJsonComments(read('locales/ja.json')));
  const expectedJaCta = jaLocale.yarn_project.kit_add_balls.replace(/\{\{\s*count\s*\}\}/g, '5');
  const ctaMatchJa = htmlJa.match(/<button type="button" class="yk-page__cta" data-kit-add>\s*([\s\S]*?)\s*<\/button>/);
  assert.ok(ctaMatchJa, 'missing Japanese SSR CTA button');
  assert.equal(ctaMatchJa[1].trim(), expectedJaCta);

  // 2) Deduplicated thumbnail (/shared.jpg matching initial_hero) is first & aria-current="true" even though default_cw_index === 2.
  const thumbItems = [...html.matchAll(/<li[\s\S]*?id="Slide-Thumbnails-[\s\S]*?<\/li>/g)].map((m) => m[0]);
  assert.equal(thumbItems.length, 3, 'expected 3 deduplicated thumbnails (/shared.jpg, /berry.jpg, /gal-1.jpg)');
  assert.match(thumbItems[0], /data-kit-src="\/shared\.jpg"/);
  assert.match(thumbItems[0], /aria-current="true"/);
  assert.match(thumbItems[1], /data-kit-src="\/berry\.jpg"/);
  assert.doesNotMatch(thumbItems[1], /aria-current="true"/);
  assert.match(thumbItems[2], /data-kit-src="\/gal-1\.jpg"/);
  assert.doesNotMatch(thumbItems[2], /aria-current="true"/);

  // 3) Dead CSS deletion in assets/yarn-kit.css was SKIPPED per #7 (loaded by yarn-collection-browse.liquid).
  const kitCss = read('assets/yarn-kit.css');
  assert.match(kitCss, /\.yk-detail\s*\{/);
  assert.match(kitCss, /\.yk-cover\s*\{/);
});

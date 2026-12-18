const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function read(file) {
  return fs.readFileSync(file, 'utf8');
}

function loadVideoElement() {
  const registry = new Map();
  class FakeElement {
    constructor(tag = 'div') {
      this.tagName = tag.toUpperCase();
      this.dataset = {};
      this.listeners = {};
      this.children = [];
      this.innerHTML = '';
    }
    addEventListener(type, fn) { this.listeners[type] = fn; }
    querySelector(sel) { return this._nodes?.[sel] || null; }
    appendChild(child) { this.children.push(child); return child; }
  }
  const sandbox = {
    HTMLElement: FakeElement,
    customElements: {
      get: (name) => registry.get(name),
      define: (name, cls) => registry.set(name, cls),
    },
    document: {
      createElement: (tag) => new FakeElement(tag),
    },
    encodeURIComponent,
  };
  vm.runInNewContext(read('assets/yarn-kit-video.js'), sandbox);
  return { YarnKitVideo: registry.get('yarn-kit-video'), FakeElement };
}

function loadKitPageElement(fetchImpl, drawer = null) {
  const registry = new Map();
  class FakeNode {
    constructor(opts = {}) {
      this.dataset = opts.dataset || {};
      this.value = opts.value || '';
      this.checked = Boolean(opts.checked);
      this.disabled = Boolean(opts.disabled);
      this.hidden = Boolean(opts.hidden);
      this.textContent = opts.textContent || '';
      this.href = opts.href || '/cart';
      this.src = '';
      this.srcset = '';
      this.alt = '';
      this.listeners = {};
      this._classes = new Set();
      this.classList = {
        toggle: (cls, force) => {
          if (force) this._classes.add(cls);
          else this._classes.delete(cls);
        },
        contains: (cls) => this._classes.has(cls),
        remove: (cls) => this._classes.delete(cls),
      };
    }
    addEventListener(type, fn) { this.listeners[type] = fn; }
    querySelector(sel) { return this._one?.[sel] || null; }
    querySelectorAll(sel) { return this._all?.[sel] || []; }
  }
  const sandbox = {
    HTMLElement: FakeNode,
    customElements: {
      get: (name) => registry.get(name),
      define: (name, cls) => registry.set(name, cls),
    },
    document: {
      querySelector: (sel) => (sel === 'cart-drawer' ? drawer : null),
    },
    window: {
      location: { pathname: '/pages/kits/yukichan-fluffy-scarf', assign() {} },
      routes: { cart_url: '/cart', cart_add_url: '/cart/add' },
    },
    fetch: fetchImpl,
    AbortController,
    setTimeout,
    clearTimeout,
    encodeURIComponent,
    Map,
  };
  vm.runInNewContext(read('assets/yarn-kit-buy.js'), sandbox);
  return { YarnKitPage: registry.get('yarn-kit-page'), FakeNode };
}

test('single-inventory kit content page uses knit_kit metaobject template and removes legacy product kit template', () => {
  assert.equal(fs.existsSync('templates/metaobject/yarn_project.json'), false);
  assert.equal(fs.existsSync('templates/product.kit.json'), false);
  const raw = read('templates/metaobject/knit_kit.json').replace(/^\s*\/\*[\s\S]*?\*\//, '');
  const tpl = JSON.parse(raw);
  assert.equal(tpl.sections.main.type, 'yarn-kit-page');
});

test('kit content page and finished piece PDP share unified badge/CTA grammar while distinguishing yarn vs finished piece', () => {
  const kitPage = read('sections/yarn-kit-page.liquid');
  const kitGallery = read('snippets/yarn-kit-media-gallery.liquid');
  assert.match(kitPage, /yk-pdp-badge--kit/);
  assert.match(kitPage, /render 'yarn-kit-media-gallery'/);
  assert.match(kitGallery, /yk-gallery-ref/);
  assert.match(kitPage, /yarn-kit-crosslinks', finished_product: kit_finished, kind: 'finished'/);
  assert.match(kitPage, /data-kit-colorway/);
  assert.match(kitPage, /data-kit-add/);
  assert.match(kitPage, /yarn-kit-video/);

  const main = read('sections/main-product.liquid');
  assert.match(main, /yk-pdp-badge--finished/);
  assert.match(main, /render 'yarn-kit-crosslinks', product: product, kind: 'kit-from-finished'/);
  assert.doesNotMatch(main, /yarn-kit-pdp-contents|yarn-kit-pdp-body/);

  const buyBtns = read('snippets/buy-buttons.liquid');
  assert.match(buyBtns, /yarn_project\.finished_add_to_cart/);

  const cross = read('snippets/yarn-kit-crosslinks.liquid');
  assert.match(cross, /fin != blank and fin\.available and fin\.price > 0/);
  assert.match(cross, /shop\.metaobjects\.knit_kit\.values/);
  assert.match(cross, /render 'yarn-kit-summary', kit: matched_kit/);
  assert.match(cross, /mk_state == 'ready' and mk_min_price > 0/);
});

test('cart drawer and cart page attribute kit yarn lines via yarn-cart-kit safe lookup', () => {
  const cartKit = read('snippets/yarn-cart-kit.liquid');
  assert.match(cartKit, /item\.properties\['_kit'\]/);
  assert.match(cartKit, /shop\.metaobjects\.knit_kit\[kit_handle\]/);
  assert.match(read('snippets/cart-drawer.liquid'), /render 'yarn-cart-kit', item: item/);
  assert.match(read('sections/main-cart-items.liquid'), /render 'yarn-cart-kit', item: item/);
});

test('yarn-kit-buy preflight blocks silent short-adds when existing cart + kit demand exceeds inventory', async () => {
  const calls = [];
  const fetchMock = async (url, opts = {}) => {
    calls.push({ url, method: opts.method || 'GET', body: opts.body });
    if (url.endsWith('/cart.js')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ items: [{ variant_id: 58, quantity: 2 }] }),
      };
    }
    throw new Error('should not call /cart/add.js when preflight fails');
  };
  const { YarnKitPage, FakeNode } = loadKitPageElement(fetchMock);
  const host = new YarnKitPage();
  const radio = new FakeNode({
    value: '1',
    checked: true,
    dataset: {
      ready: 'true',
      addLabel: '将 4 团毛线加入购物车',
      items: JSON.stringify([
        { id: 58, quantity: 2, max: 3, name: '雪宝 58' },
        { id: 63, quantity: 2, max: 10, name: '雪宝 63' },
      ]),
    },
  });
  const btn = new FakeNode();
  const status = new FakeNode({ hidden: true });
  const cartLink = new FakeNode({ hidden: true });
  host.dataset = {
    kitHandle: 'yukichan-fluffy-scarf',
    cartUrl: '/cart',
    addUrl: '/cart/add',
    pending: '正在加入…',
    cartLimitTemplate: '已有 [name] × [in_cart]，无法再加 [need] 团',
  };
  host._one = { '[data-kit-add]': btn, '[data-kit-status]': status, '[data-kit-cart]': cartLink };
  host._all = { '[data-kit-colorway]': [radio], '[data-kit-panel]': [], '[data-kit-thumb]': [] };
  host.connectedCallback();

  await host.addSelected(btn);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/cart.js');
  assert.match(status.textContent, /雪宝 58 × 2.*2 团/);
  assert.equal(cartLink.hidden, false);
  assert.equal(btn.disabled, false);
});

test('yarn-kit-buy adds all real yarn items with _kit handle and visible localized kit property and opens cart drawer', async () => {
  const calls = [];
  let rendered = null;
  const drawer = {
    classList: { remove() {} },
    getSectionsToRender: () => [{ id: 'cart-drawer' }],
    setActiveElement() {},
    renderContents(res) { rendered = res; },
  };
  const fetchMock = async (url, opts = {}) => {
    calls.push({ url, method: opts.method || 'GET', body: opts.body ? JSON.parse(opts.body) : null });
    if (url.endsWith('/cart.js')) {
      return { ok: true, status: 200, json: async () => ({ items: [] }) };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ items: [], sections: { 'cart-drawer': '<div>ok</div>' } }),
    };
  };
  const { YarnKitPage, FakeNode } = loadKitPageElement(fetchMock, drawer);
  const host = new YarnKitPage();
  const radio = new FakeNode({
    value: '1',
    checked: true,
    dataset: {
      ready: 'true',
      addLabel: '将 4 团毛线加入购物车',
      items: JSON.stringify([
        { id: 58, quantity: 2, max: 20, name: '雪宝 58' },
        { id: 63, quantity: 2, max: 20, name: '雪宝 63' },
      ]),
    },
  });
  const btn = new FakeNode();
  const status = new FakeNode({ hidden: true });
  const cartLink = new FakeNode({ hidden: true });
  host.dataset = {
    kitHandle: 'yukichan-fluffy-scarf',
    kitTitle: '雪宝 | 蓬松渐变围巾材料包',
    kitPropLabel: '材料包',
    cartUrl: '/cart',
    addUrl: '/cart/add',
    pending: '正在加入…',
    success: '已加入购物车',
  };
  host._one = { '[data-kit-add]': btn, '[data-kit-status]': status, '[data-kit-cart]': cartLink };
  host._all = { '[data-kit-colorway]': [radio], '[data-kit-panel]': [], '[data-kit-thumb]': [] };
  host.connectedCallback();

  await host.addSelected(btn);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].url, '/cart/add.js');
  assert.deepEqual(calls[1].body.items, [
    { id: 58, quantity: 2, properties: { _kit: 'yukichan-fluffy-scarf', 材料包: '雪宝 | 蓬松渐变围巾材料包' } },
    { id: 63, quantity: 2, properties: { _kit: 'yukichan-fluffy-scarf', 材料包: '雪宝 | 蓬松渐变围巾材料包' } },
  ]);
  assert.ok(rendered?.sections?.['cart-drawer']);
});

test('yarn-kit-video mounts youtube-nocookie iframe only on click and rejects invalid video IDs', () => {
  const { YarnKitVideo, FakeElement } = loadVideoElement();
  const host = new YarnKitVideo();
  const button = new FakeElement('button');
  const frame = new FakeElement('div');
  host.dataset.videoId = 'TTwHKPgL1Pw';
  host.dataset.videoTitle = 'Yukichan Scarf Video';
  host._nodes = { '[data-kit-video-play]': button, '[data-kit-video-frame]': frame };
  host.connectedCallback();

  assert.equal(frame.children.length, 0);
  button.listeners.click();
  assert.equal(frame.children.length, 1);
  assert.equal(frame.children[0].tagName, 'IFRAME');
  assert.equal(frame.children[0].src, 'https://www.youtube-nocookie.com/embed/TTwHKPgL1Pw?autoplay=1&rel=0&playsinline=1');
  assert.equal(frame.children[0].title, 'Yukichan Scarf Video');

  const badHost = new YarnKitVideo();
  const badBtn = new FakeElement('button');
  const badFrame = new FakeElement('div');
  badHost.dataset.videoId = 'javascript:alert(1)';
  badHost._nodes = { '[data-kit-video-play]': badBtn, '[data-kit-video-frame]': badFrame };
  badHost.connectedCallback();
  badBtn.listeners.click();
  assert.equal(badFrame.children.length, 0);
});

test('all kit surfaces read shop.metaobjects.knit_kit.values with zero yarn_project or yarn_material refs', () => {
  const files = [
    'sections/yarn-kit-page.liquid',
    'sections/yarn-kit-list.liquid',
    'sections/yarn-project-picks.liquid',
    'sections/yarn-search.liquid',
    'sections/main-list-collections.liquid',
    'snippets/yarn-project-pick-card.liquid',
    'snippets/yarn-pdp-details.liquid',
    'snippets/yarn-kit-crosslinks.liquid',
    'snippets/yarn-kit-summary.liquid',
  ];
  for (const file of files) {
    const content = read(file);
    assert.doesNotMatch(content, /shop\.metaobjects\.yarn_project|metaobject_type.*yarn_project|yarn_material|collections\['knit-kits'\]/, file);
  }
  for (const file of ['sections/yarn-kit-list.liquid', 'sections/yarn-project-picks.liquid', 'sections/yarn-search.liquid', 'snippets/yarn-pdp-details.liquid', 'snippets/yarn-kit-crosslinks.liquid']) {
    assert.match(read(file), /shop\.metaobjects\.knit_kit\.values/, file);
  }
});

test('three primary locales share single-inventory kit and finished badge keys without LINE tutorial wording', () => {
  const strip = (s) => s.replace(/^\s*\/\*[\s\S]*?\*\//, '');
  const locales = ['ja', 'zh-CN', 'en.default'].map((l) => JSON.parse(strip(read(`locales/${l}.json`))));
  const required = [
    'kit_video_heading',
    'kit_video_play',
    'kit_video_open',
    'kit_view_finished',
    'kit_about_heading',
    'kit_badge_not_finished',
    'kit_gallery_reference',
    'kit_ships_yarn_label',
    'kit_view_single_yarn',
    'kit_shade_label',
    'kit_bring_badge',
    'finished_badge_ready',
    'finished_add_to_cart',
    'kit_add_balls',
    'kit_price_transparent',
    'kit_shortage_row',
    'kit_insufficient_btn',
    'kit_cart_limit_hit',
    'kit_cart_source',
    'kit_prop_label',
    'kit_total_balls',
    'kit_qty_x',
    'kit_all_colorways_oos',
    'kit_ask_restock',
  ];
  for (const loc of locales) {
    for (const key of required) {
      assert.ok(loc.yarn_project[key], `missing yarn_project.${key}`);
    }
    assert.doesNotMatch(loc.yarn_cart.kit_text, /LINE/);
    assert.doesNotMatch(loc.yarn_project.kit_check_tutorial, /LINE/);
    assert.doesNotMatch(loc.yarn_project.kit_tutorial_line, /LINE/);
  }
});

test('2026-12-16: kit catalog page unifies wave header, desktop+mobile value strip, 1:1 cover cards with favorite button, and kit LINE help', () => {
  const listLiquid = read('sections/yarn-kit-list.liquid');
  const kitCss = read('assets/yarn-kit.css');
  const kitsTpl = JSON.parse(read('templates/page.kits.json').replace(/^\s*\/\*[\s\S]*?\*\//, ''));

  const browseHead = read('snippets/yarn-browse-head.liquid');
  assert.match(listLiquid, /render 'yarn-browse-head'/);
  assert.match(listLiquid, /render 'yarn-kit-checks'/);
  assert.match(browseHead, /yfb-wave-head/);
  assert.match(browseHead, /ycb-crumbs/);
  assert.match(listLiquid, /yk-list__checks/);
  assert.match(kitCss, /\.yk-check\.yk-check--pill\s*\{[^}]*display:\s*inline-flex;/);
  assert.doesNotMatch(kitCss, /\.yk-list\s*\{[^}]*padding-top:/);
  assert.doesNotMatch(kitCss, /\.yk-list\s*\{[^}]*padding-block:\s*var\(--yarn-space-5\)/);
  assert.match(read('snippets/yarn-project-pick-card.liquid'), /render 'yarn-favorite-button'[\s\S]*modifier: 'yx-card-fav'/);
  assert.match(read('snippets/yarn-project-pick-card.liquid'), /render 'yarn-kit-card-cart'/);
  assert.match(listLiquid, /'yarn_collection\.count_all' \| t: n: kl_shown/);
  assert.match(listLiquid, /'yarn_collection\.shown' \| t: shown: kl_shown, total: kl_shown/);

  assert.doesNotMatch(kitCss, /aspect-ratio:\s*282\s*\/\s*352/);
  assert.doesNotMatch(kitCss, /\.yk-list \.yk-list__checks \{\s*display:\s*none;/);
  assert.match(kitCss, /\.yk-list__card \.yx-project-pick__media \{\s*aspect-ratio:\s*1;\s*\}/);
  assert.match(kitCss, /\.yk-list__card \.yx-project-pick__media img \{\s*object-fit:\s*cover;\s*\}/);

  assert.deepEqual(kitsTpl.order, ['main', 'line-help']);
  assert.equal(kitsTpl.sections['line-help'].type, 'yarn-line-contact');
  assert.equal(kitsTpl.sections['line-help'].settings.compact_layout, true);
  assert.ok(kitsTpl.sections['line-help'].settings.compact_heading_zh);
  assert.ok(kitsTpl.sections['line-help'].settings.compact_heading_en);
});

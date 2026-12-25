const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function makeClassList(initial = []) {
  const set = new Set(initial);
  return {
    add: (...cls) => cls.forEach((c) => set.add(c)),
    remove: (...cls) => cls.forEach((c) => set.delete(c)),
    contains: (c) => set.has(c),
    toggle: (c, force) => {
      if (force === undefined) {
        if (set.has(c)) { set.delete(c); return false; }
        set.add(c); return true;
      }
      if (force) set.add(c); else set.delete(c);
      return Boolean(force);
    },
  };
}

function createFakeDOMParser() {
  return class FakeDOMParser {
    parseFromString(html) {
      const str = String(html ?? '');
      return {
        querySelector(selector) {
          if (selector === '.shopify-section') {
            const m = str.match(/<div[^>]*class="[^"]*shopify-section[^"]*"[^>]*>([\s\S]*?)<\/div>\s*$/);
            return m ? { innerHTML: m[1] } : null;
          }
          if (selector === 'cart-drawer') {
            const m = str.match(/<cart-drawer([^>]*)>/);
            if (!m) return null;
            return { classList: makeClassList(/\bis-empty\b/.test(m[1]) ? ['is-empty'] : []) };
          }
          if (selector === 'cart-drawer-items') {
            const m = str.match(/<cart-drawer-items([^>]*)>/);
            if (!m) return null;
            return { classList: makeClassList(/\bis-empty\b/.test(m[1]) ? ['is-empty'] : []) };
          }
          if (selector === '#CartDrawer') {
            const m = str.match(/<div[^>]*id="CartDrawer"[^>]*>([\s\S]*?)<\/div>/);
            return m ? { innerHTML: m[1] } : null;
          }
          if (selector === '.js-contents') {
            const m = str.match(/<div[^>]*class="[^"]*js-contents[^"]*"[^>]*>([\s\S]*?)<\/div>/);
            return m ? { innerHTML: m[1] } : null;
          }
          return null;
        },
      };
    }
  };
}

function loadCartRuntime({ pathname = '/zh-jp/products/mvp-yarn-07', fetchImpl, initialEmpty = true } = {}) {
  const defined = new Map();
  const subscribers = new Map();
  const bubble = { innerHTML: '<span class="cart-count-bubble">1</span>', setAttribute() {}, addEventListener() {}, querySelector: () => null, dataset: {} };
  const mirror = { innerHTML: '<span class="cart-count-bubble">1</span>', setAttribute() {}, addEventListener() {}, querySelector: () => null, dataset: {} };
  const drawerTarget = { innerHTML: '<div class="drawer__inner-empty">EMPTY</div>' };
  const innerEl = { classList: makeClassList(initialEmpty ? ['is-empty'] : []) };
  const overlayEl = { addEventListener() {} };
  const mainItemsHost = {
    dataset: { id: 'main-cart-items' },
    classList: makeClassList(),
    innerHTML: '<div class="js-contents">OLD-ITEMS</div>',
    querySelector: (sel) => (sel === '.js-contents' ? mainItemsContents : null),
  };
  const mainItemsContents = { innerHTML: 'OLD-ITEMS' };
  const mainFooterHost = {
    dataset: { id: 'main-cart-footer' },
    classList: makeClassList(),
    querySelector: (sel) => (sel === '.js-contents' ? mainFooterContents : null),
  };
  const mainFooterContents = { innerHTML: 'OLD-FOOTER' };
  const liveRegion = {
    innerHTML: '',
    textContent: '',
    ariaHiddenHistory: [],
    querySelector: () => null,
    setAttribute(k, v) { if (k === 'aria-hidden') this.ariaHiddenHistory.push(v); },
  };
  const assignedUrls = [];
  let reloaded = 0;

  class FakeHTMLElement {
    constructor() {
      this.classList = makeClassList(initialEmpty ? ['is-empty'] : []);
      this.dataset = {};
    }
    addEventListener() {}
    contains() { return true; }
    querySelector(sel) {
      if (sel === '.drawer__inner') return innerEl;
      if (sel === '#CartDrawer-Overlay') return overlayEl;
      return null;
    }
    querySelectorAll() { return []; }
  }

  const sandbox = {
    HTMLElement: FakeHTMLElement,
    AbortController,
    DOMParser: createFakeDOMParser(),
    customElements: {
      define: (name, cls) => defined.set(name, cls),
      get: (name) => defined.get(name),
    },
    fetch: fetchImpl,
    fetchConfig: () => ({ method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' } }),
    routes: { cart_add_url: '/zh-jp/cart/add', cart_change_url: '/zh-jp/cart/change', cart_url: '/zh-jp/cart' },
    debounce: (fn) => fn,
    ON_CHANGE_DEBOUNCE_TIMER: 300,
    setTimeout: (fn) => { fn(); return 1; },
    clearTimeout() {},
    trapFocus() {},
    removeTrapFocus() {},
    onKeyUpEscape() {},
    CartPerformance: { createStartingMarker: () => ({}), measure: (_, fn) => fn(), measureFromMarker() {}, measureFromEvent() {} },
    PUB_SUB_EVENTS: { cartUpdate: 'cart-update', cartError: 'cart-error' },
    subscribe: (event, cb) => {
      if (!subscribers.has(event)) subscribers.set(event, []);
      subscribers.get(event).push(cb);
      return () => {};
    },
    publish: (event, payload) => {
      for (const cb of subscribers.get(event) || []) cb(payload);
      return Promise.resolve();
    },
    window: {
      location: {
        pathname,
        assign: (url) => assignedUrls.push(url),
        reload: () => { reloaded += 1; },
      },
      routes: { cart_add_url: '/zh-jp/cart/add', cart_change_url: '/zh-jp/cart/change', cart_url: '/zh-jp/cart' },
      cartStrings: { error: 'err', quantityError: '[quantity]', itemRemoved: '已从购物车移除「[title]」' },
      sessionStorage: { getItem: () => null },
      matchMedia: () => ({ matches: true }),
      requestAnimationFrame: (fn) => { fn(); return 1; },
      cancelAnimationFrame() {},
      addEventListener() {},
      StandardEvents: { createViewEventElement: (Base) => class extends Base {} },
    },
    document: {
      activeElement: null,
      body: { classList: makeClassList() },
      head: { appendChild() {} },
      querySelector: (sel) => {
        if (sel === '#cart-icon-bubble') return bubble;
        if (sel === 'cart-drawer') return drawer;
        if (sel === '#CartDrawer') return drawerTarget;
        return null;
      },
      querySelectorAll: (sel) => {
        if (sel === '[data-cart-bubble-mirror]') return [mirror];
        return [];
      },
      getElementById: (id) => ({
        'cart-icon-bubble': bubble,
        CartDrawer: drawerTarget,
        'main-cart-items': mainItemsHost,
        'main-cart-footer': mainFooterHost,
        'cart-live-region-text': liveRegion,
      }[id] || null),
    },
  };

  vm.runInNewContext(fs.readFileSync('assets/cart.js', 'utf8'), sandbox, { filename: 'assets/cart.js' });
  sandbox.CartItems = defined.get('cart-items');
  vm.runInNewContext(fs.readFileSync('assets/cart-drawer.js', 'utf8'), sandbox, { filename: 'assets/cart-drawer.js' });
  const CartDrawer = defined.get('cart-drawer');
  const drawer = new CartDrawer();
  const CartItems = defined.get('cart-items');

  return {
    drawer,
    CartItems,
    bubble,
    mirror,
    drawerTarget,
    innerEl,
    mainItemsContents,
    mainFooterHost,
    liveRegion,
    document: sandbox.document,
    assignedUrls,
    getReloaded: () => reloaded,
    publish: sandbox.publish,
    PUB_SUB_EVENTS: sandbox.PUB_SUB_EVENTS,
  };
}

test('P0-1/P0-2: CartDrawer.renderContents recovers via fallback fetch when sections are missing or stale-empty, syncs mirror bubble, and is not aborted by cartUpdate', async () => {
  const fetchCalls = [];
  let resolveFetch;
  const ctx = loadCartRuntime({
    initialEmpty: true,
    fetchImpl: (url, opts) => {
      fetchCalls.push({ url, opts });
      return new Promise((resolve) => { resolveFetch = resolve; });
    },
  });

  // Simulate POST /zh-jp/cart/add returning 200 with missing sections
  const promise = ctx.drawer.renderContents({ id: 101 });
  // Must NOT strip is-empty or open blank drawer before fallback succeeds
  assert.equal(ctx.drawer.classList.contains('is-empty'), true);
  assert.equal(ctx.drawer.classList.contains('active'), false);
  // Publishing cartUpdate while fallback is in-flight must NOT abort renderContents fallback
  ctx.publish(ctx.PUB_SUB_EVENTS.cartUpdate, { source: 'product-form' });
  assert.equal(fetchCalls.length, 1);
  assert.equal(fetchCalls[0].url, '/zh-jp/products/mvp-yarn-07?sections=cart-drawer,cart-icon-bubble');
  assert.equal(fetchCalls[0].opts.cache, 'no-store');
  assert.equal(fetchCalls[0].opts.headers, undefined);
  assert.equal(fetchCalls[0].opts.signal.aborted, false);

  resolveFetch({
    ok: true,
    redirected: false,
    json: async () => ({
      'cart-drawer': '<cart-drawer class="drawer"><div id="CartDrawer"><cart-drawer-items>ITEM-1</cart-drawer-items></div></cart-drawer>',
      'cart-icon-bubble': '<div class="shopify-section">BUBBLE-1</div>',
    }),
  });
  await promise;

  assert.equal(ctx.drawer.classList.contains('is-empty'), false);
  assert.equal(ctx.drawer.classList.contains('active'), true);
  assert.equal(ctx.drawerTarget.innerHTML, '<cart-drawer-items>ITEM-1</cart-drawer-items>');
  assert.equal(ctx.bubble.innerHTML, 'BUBBLE-1');
  assert.equal(ctx.mirror.innerHTML, 'BUBBLE-1');
  assert.deepEqual(ctx.assignedUrls, []);
});

test('P0-1: CartDrawer.renderContents rejects stale empty-cart HTML and redirects to /cart when fallback also fails or redirects', async () => {
  const ctx = loadCartRuntime({
    initialEmpty: true,
    fetchImpl: async () => ({
      ok: true,
      redirected: true,
      json: async () => ({
        'cart-drawer': '<cart-drawer class="drawer"><div id="CartDrawer">WRONG-LANG</div></cart-drawer>',
        'cart-icon-bubble': '<div class="shopify-section">WRONG</div>',
      }),
    }),
  });

  await ctx.drawer.renderContents({
    id: 101,
    sections: {
      'cart-drawer': '<cart-drawer class="drawer is-empty"><div id="CartDrawer"><cart-drawer-items class=" is-empty"></cart-drawer-items></div></cart-drawer>',
      'cart-icon-bubble': '<div class="shopify-section">0</div>',
    },
  });

  assert.equal(ctx.drawer.classList.contains('is-empty'), true, 'never leaves drawer in broken non-empty blank state');
  assert.equal(ctx.drawer.classList.contains('active'), false);
  assert.deepEqual(ctx.assignedUrls, ['/zh-jp/cart']);
});

test('P0-1 (422 bug): product-form.js does not strip cart-drawer is-empty in finally on failed add', () => {
  const src = fs.readFileSync('assets/product-form.js', 'utf8');
  assert.doesNotMatch(src, /classList\.contains\('is-empty'\).*classList\.remove\('is-empty'\)/);
});

test('P1-1: CartItems.updateQuantity recovers missing sections via fallback and syncs both primary and mirror bubbles', async () => {
  const fetchCalls = [];
  const ctx = loadCartRuntime({
    pathname: '/zh-jp/cart',
    initialEmpty: false,
    fetchImpl: async (url, opts) => {
      fetchCalls.push({ url, opts });
      if (url === '/zh-jp/cart/change') {
        return {
          text: async () => JSON.stringify({ item_count: 0, items: [] }), // sections omitted!
        };
      }
      return {
        ok: true,
        redirected: false,
        json: async () => ({
          'main-cart-items': '<div class="js-contents">EMPTY-PAGE</div>',
          'cart-icon-bubble': '<div class="shopify-section">EMPTY-BUBBLE</div>',
          'cart-live-region-text': '<div class="shopify-section">0</div>',
          'main-cart-footer': '<div class="js-contents">EMPTY-FOOTER</div>',
        }),
      };
    },
  });

  const cartItems = new ctx.CartItems();
  cartItems.tagName = 'CART-ITEMS';
  cartItems.isConnected = true;
  cartItems.lineItemStatusElement = { setAttribute() {} };
  cartItems.closest = () => null;
  await cartItems.updateQuantity(1, 0, { currentTarget: null }, null, '111', 'key-1');
  await new Promise((r) => setImmediate(r));

  assert.equal(fetchCalls.length, 2);
  assert.match(fetchCalls[1].url, /^\/zh-jp\/cart\?sections=main-cart-items,cart-icon-bubble,cart-live-region-text,main-cart-footer$/);
  assert.equal(ctx.bubble.innerHTML, 'EMPTY-BUBBLE');
  assert.equal(ctx.mirror.innerHTML, 'EMPTY-BUBBLE');
  assert.equal(ctx.mainItemsContents.innerHTML, 'EMPTY-PAGE');
  assert.equal(ctx.getReloaded(), 0);
});

test('P1-1: CartItems.updateQuantity reloads when sections remain unavailable after fallback', async () => {
  const ctx = loadCartRuntime({
    pathname: '/zh-jp/cart',
    initialEmpty: false,
    fetchImpl: async (url) => {
      if (url === '/zh-jp/cart/change') {
        return { text: async () => JSON.stringify({ item_count: 0, items: [] }) };
      }
      return { ok: true, redirected: true, json: async () => ({}) };
    },
  });

  const cartItems = new ctx.CartItems();
  cartItems.tagName = 'CART-ITEMS';
  cartItems.isConnected = true;
  cartItems.lineItemStatusElement = { setAttribute() {} };
  cartItems.closest = () => null;
  await cartItems.updateQuantity(1, 0, { currentTarget: null }, null, '111', 'key-1');
  await new Promise((r) => setImmediate(r));

  assert.equal(ctx.getReloaded(), 1);
});

test('P2-4, P1-8(a), P2-6(a), P2-8(a), P1-7(a), P2-1 template and locale contracts', () => {
  const mainProduct = fs.readFileSync('sections/main-product.liquid', 'utf8');
  // P2-4: Quantity input carries aria-labelledby while label retains it for product-info.js sync
  assert.match(mainProduct, /<label[\s\S]*?for="Quantity-\{\{ section\.id \}\}"[\s\S]*?aria-labelledby="quantity-label-\{\{ section\.id \}\}"/);
  assert.match(mainProduct, /<input[\s\S]*?id="Quantity-\{\{ section\.id \}\}"[\s\S]*?aria-labelledby="quantity-label-\{\{ section\.id \}\}"/);
  // P1-8(a): no implicit colour-pending render
  assert.doesNotMatch(mainProduct, /render 'yarn-pdp-checklist'/);

  // P2-6(a): Contact form email and message body have native required and visible asterisk
  const contactForm = fs.readFileSync('sections/contact-form.liquid', 'utf8');
  assert.match(contactForm, /id="ContactForm-email"[\s\S]*?\brequired\b/);
  assert.match(contactForm, /id="ContactForm-body"[\s\S]*?\brequired\b/);
  assert.match(contactForm, /for="ContactForm-body"[\s\S]*?<span aria-hidden="true">\*<\/span>/);

  // P2-8(a): Natural Chinese shipping word order
  const zh = JSON.parse(fs.readFileSync('locales/zh-CN.json', 'utf8').replace(/^\s*\/\*[\s\S]*?\*\//, ''));
  assert.equal(zh.products.product.shipping_policy_html, '<a href="{{ link }}">运费</a>在结账时计算。');
  assert.equal(
    zh.sections.cart.taxes_included_shipping_at_checkout_with_policy_html,
    '已含税费。折扣和<a href="{{ link }}">运费</a>在结账时计算。'
  );
  assert.equal(
    zh.sections.cart.taxes_included_shipping_at_checkout_without_policy,
    '已含税费。折扣和运费在结账时计算。'
  );

  // P1-7(a): Kit recipe tiles render per-ball weight/length when unambiguous
  const kitPage = fs.readFileSync('sections/yarn-kit-page.liquid', 'utf8');
  assert.match(kitPage, /sy\.product\.metafields\.yarn\.ball_weight_g\.value/);
  assert.match(kitPage, /sy\.product\.metafields\.yarn\.ball_length_m\.value/);
  assert.match(kitPage, /yk-yarn-tile__spec/);

  // P2-1: Hero preload, async PDP IG CSS, async footer CSS, tighter collection eager/priority
  const hero = fs.readFileSync('sections/hitoami-hero.liquid', 'utf8');
  assert.match(hero, /<link rel="preload" as="image" media="\(max-width: 749px\), \(max-width: 1023px\) and \(orientation: portrait\)"/);
  const pdpIg = fs.readFileSync('snippets/yarn-pdp-ig.liquid', 'utf8');
  assert.match(pdpIg, /href="\{\{\s*'yarn-ig\.css'\s*\|\s*asset_url\s*\}\}"\s+media="print"\s+onload="this\.media='all'"/);
  const footer = fs.readFileSync('sections/footer.liquid', 'utf8');
  assert.match(footer, /href="\{\{\s*'yarn-footer\.css'\s*\|\s*asset_url\s*\}\}"\s+media="print"\s+onload="this\.media='all'"/);
  const browse = fs.readFileSync('sections/yarn-collection-browse.liquid', 'utf8');
  assert.match(browse, /if forloop\.index <= 2.*cb_eager = true/);
  assert.match(browse, /if forloop\.index == 1.*cb_priority = true/);

  // Quick-add card async refresh requests both cart-drawer and cart-icon-bubble
  const cardActions = fs.readFileSync('assets/yarn-card-actions.js', 'utf8');
  assert.match(cardActions, /\?sections=cart-drawer,cart-icon-bubble/);

  // PR #571 rollback: below-the-fold home CSS loads synchronously to prevent weak-network CLS jumps
  const story = fs.readFileSync('sections/hitoami-story.liquid', 'utf8');
  assert.match(story, /\{\{\s*'hitoami-story\.css'\s*\|\s*asset_url\s*\|\s*stylesheet_tag\s*\}\}/);
  assert.doesNotMatch(story, /media="print"/);
  const guide = fs.readFileSync('sections/yarn-home-guide.liquid', 'utf8');
  assert.match(guide, /\{\{\s*'yarn-home-faq-chat\.css'\s*\|\s*asset_url\s*\|\s*stylesheet_tag\s*\}\}/);
  assert.doesNotMatch(guide, /media="print"/);

  // Screen-reader removal announcement key synchronized across ja / zh-CN / en
  const ja = JSON.parse(fs.readFileSync('locales/ja.json', 'utf8').replace(/^\s*\/\*[\s\S]*?\*\//, ''));
  const en = JSON.parse(fs.readFileSync('locales/en.default.json', 'utf8').replace(/^\s*\/\*[\s\S]*?\*\//, ''));
  assert.ok(zh.sections.cart.item_removed.includes('[title]'));
  assert.ok(ja.sections.cart.item_removed.includes('[title]'));
  assert.ok(en.sections.cart.item_removed.includes('[title]'));
  const themeLayout = fs.readFileSync('layout/theme.liquid', 'utf8');
  assert.match(themeLayout, /itemRemoved:\s*`\{\{\s*'sections\.cart\.item_removed'\s*\|\s*t\s*\}\}`/);

  // Live regions must sit outside .cart__contents / <cart-drawer-items> so .is-empty never hides them
  const mainCartItems = fs.readFileSync('sections/main-cart-items.liquid', 'utf8');
  assert.ok(
    mainCartItems.indexOf('id="cart-live-region-text"') > mainCartItems.lastIndexOf('</form>'),
    'cart-live-region-text must live outside </form> so empty cart state still announces last-item removal'
  );
  const cartDrawer = fs.readFileSync('snippets/cart-drawer.liquid', 'utf8');
  assert.ok(
    cartDrawer.indexOf('id="CartDrawer-LiveRegionText"') > cartDrawer.indexOf('</cart-drawer-items>'),
    'CartDrawer-LiveRegionText must live outside </cart-drawer-items> so empty drawer still announces last-item removal'
  );
});

test('PR #570 follow-up: removing cart items announces accurate titles synchronously even on sequential deletes and $& titles', async () => {
  const namesByRow = { '#CartItem-1 .cart-item__name': '甲线 $& 特款', '#CartItem-2 .cart-item__name': '乙线' };
  const announcements = [];
  const ctx = loadCartRuntime({
    pathname: '/zh-jp/cart',
    initialEmpty: false,
    fetchImpl: async () => ({
      ok: true,
      redirected: false,
      text: async () => {
        // Simulate DOM rows shifting after the first removal finishes
        namesByRow['#CartItem-1 .cart-item__name'] = '丙线';
        delete namesByRow['#CartItem-2 .cart-item__name'];
        return JSON.stringify({
          item_count: 0,
          items: [],
          sections: {
            'main-cart-items': '<div class="js-contents"></div>',
            'cart-icon-bubble': '<div class="shopify-section">0</div>',
            'cart-live-region-text': '<div class="shopify-section">预计总额: ¥0 JPY</div>',
            'main-cart-footer': '<div class="js-contents"></div>',
          },
        });
      },
    }),
  });
  const origQuery = ctx.document.querySelector;
  ctx.document.querySelector = (sel) => (namesByRow[sel] ? { textContent: namesByRow[sel] } : (origQuery ? origQuery(sel) : null));
  const origSetAttr = ctx.liveRegion.setAttribute.bind(ctx.liveRegion);
  ctx.liveRegion.setAttribute = (k, v) => {
    origSetAttr(k, v);
    if (k === 'aria-hidden' && v === false) announcements.push(ctx.liveRegion.textContent);
  };

  const cartItems = new ctx.CartItems();
  cartItems.tagName = 'CART-ITEMS';
  cartItems.isConnected = true;
  cartItems.lineItemStatusElement = { setAttribute() {} };
  cartItems.closest = () => null;

  // Trigger two removals back-to-back before the first fetch resolves
  const p1 = cartItems.updateQuantity(1, 0, { currentTarget: null }, null, '111', 'key-1');
  const p2 = cartItems.updateQuantity(2, 0, { currentTarget: null }, null, '222', 'key-2');
  await Promise.all([p1, p2]);
  await new Promise((r) => setImmediate(r));

  assert.equal(announcements.length, 2);
  assert.match(announcements[0], /已从购物车移除「甲线 \$& 特款」/);
  assert.match(announcements[1], /已从购物车移除「乙线」/);
  assert.doesNotMatch(announcements[1], /丙线/);
});

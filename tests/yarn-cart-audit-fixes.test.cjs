const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function loadCartClasses() {
  const subscribers = new Map();
  const defined = new Map();
  class FakeElement {
    addEventListener() {}
    connectedCallback() {}
  }
  const sandbox = {
    HTMLElement: FakeElement,
    window: {
      StandardEvents: {
        createViewEventElement: (Base) => class extends Base {},
      },
    },
    document: {
      getElementById: () => null,
    },
    customElements: {
      define: (name, ctor) => defined.set(name, ctor),
      get: (name) => defined.get(name),
    },
    debounce: (fn) => fn,
    ON_CHANGE_DEBOUNCE_TIMER: 300,
    PUB_SUB_EVENTS: { cartUpdate: 'cart-update' },
    subscribe: (event, cb) => {
      const list = subscribers.get(event) || [];
      list.push(cb);
      subscribers.set(event, list);
      return () => {};
    },
    publish: (event, payload) => {
      for (const cb of subscribers.get(event) || []) cb(payload);
    },
  };
  vm.runInNewContext(fs.readFileSync('assets/cart.js', 'utf8'), sandbox);
  return {
    CartItems: defined.get('cart-items'),
    publish: sandbox.publish,
    PUB_SUB_EVENTS: sandbox.PUB_SUB_EVENTS,
  };
}

test('B03: resetQuantityInput handles both page (#Quantity-) and drawer (#Drawer-quantity-) inputs and tolerates missing elements', () => {
  const { CartItems } = loadCartClasses();

  const drawerInput = { value: '999', getAttribute: (attr) => (attr === 'value' ? '2' : null) };
  const drawerItems = new CartItems();
  drawerItems.querySelector = (sel) => (sel === '#Drawer-quantity-1' ? drawerInput : null);
  drawerItems.isEnterPressed = true;
  drawerItems.resetQuantityInput(1);
  assert.equal(drawerInput.value, '2');
  assert.equal(drawerItems.isEnterPressed, false);

  const pageInput = { value: '0', getAttribute: (attr) => (attr === 'value' ? '3' : null) };
  const pageItems = new CartItems();
  pageItems.querySelector = (sel) => (sel === '#Quantity-2' ? pageInput : null);
  pageItems.resetQuantityInput(2);
  assert.equal(pageInput.value, '3');

  const missingItems = new CartItems();
  missingItems.querySelector = () => null;
  assert.doesNotThrow(() => missingItems.resetQuantityInput(9));
});

test('B03: drawer updateQuantity error writes back to drawer input/error instead of page elements when both exist', async () => {
  const pageQty = { value: '5', getAttribute: (a) => (a === 'value' ? '5' : null) };
  const drawerQty = { value: '99', getAttribute: (a) => (a === 'value' ? '2' : null), dataset: { quantityVariantId: '1', quantityLineKey: '' } };
  const pageErrText = { textContent: '' };
  const drawerErrText = { textContent: '' };
  const pageErr = { querySelector: () => pageErrText };
  const drawerErr = { querySelector: () => drawerErrText };
  const drawerStatus = { setAttribute() {} };

  const byId = {
    'Quantity-1': pageQty,
    'Drawer-quantity-1': drawerQty,
    'Line-item-error-1': pageErr,
    'CartDrawer-LineItemError-1': drawerErr,
    'CartDrawer-LiveRegionText': drawerStatus,
    'CartDrawer-CartItems': { classList: { add() {}, remove() {} } },
  };
  const defined = new Map();
  class FakeElement {
    addEventListener() {}
    connectedCallback() {}
  }
  const sandbox = {
    HTMLElement: FakeElement,
    window: {
      location: { pathname: '/cart' },
      StandardEvents: { createViewEventElement: (Base) => class extends Base {} },
      cartStrings: { error: 'err', quantityError: '[quantity]' },
    },
    document: {
      getElementById: (id) => byId[id] || null,
      querySelector: () => null,
      querySelectorAll: () => [],
      activeElement: { blur() {} },
    },
    customElements: { define: (n, c) => defined.set(n, c), get: (n) => defined.get(n) },
    debounce: (fn) => fn,
    ON_CHANGE_DEBOUNCE_TIMER: 300,
    PUB_SUB_EVENTS: { cartUpdate: 'cart-update' },
    routes: { cart_change_url: '/cart/change' },
    fetchConfig: () => ({ method: 'POST', headers: {} }),
    CartPerformance: { createStartingMarker: () => ({}), measure: (_, fn) => fn(), measureFromMarker() {} },
    subscribe: () => () => {},
    publish: () => {},
    setTimeout: () => 1,
    fetch: async () => ({ text: async () => JSON.stringify({ errors: '库存不足' }) }),
  };
  vm.runInNewContext(fs.readFileSync('assets/cart.js', 'utf8'), sandbox);

  const CartItems = defined.get('cart-items');
  const drawerItems = new CartItems();
  drawerItems.tagName = 'CART-DRAWER-ITEMS';
  drawerItems.isConnected = true;
  drawerItems.lineItemStatusElement = { setAttribute() {} };
  drawerItems.getSectionsToRender = () => [];
  drawerItems.querySelectorAll = () => [];
  drawerItems.querySelector = (sel) => ({
    '#Drawer-quantity-1': drawerQty,
    '#CartDrawer-LineItemError-1': drawerErr,
  }[sel] || null);

  drawerItems.updateQuantity(1, 99, { currentTarget: null }, 'updates[]', '1');
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(drawerQty.value, '2');
  assert.equal(drawerErrText.textContent, '库存不足');
  assert.equal(pageQty.value, '5');
  assert.equal(pageErrText.textContent, '');
});

test('B05: CART-DRAWER-ITEMS skips redundant onCartUpdate for product-form and yarn-card while preserving other sources and page cart-items', () => {
  const { CartItems, publish, PUB_SUB_EVENTS } = loadCartClasses();

  let drawerUpdates = 0;
  const drawerItems = new CartItems();
  drawerItems.tagName = 'CART-DRAWER-ITEMS';
  drawerItems.onCartUpdate = () => { drawerUpdates += 1; };
  drawerItems.connectedCallback();

  let pageUpdates = 0;
  const pageItems = new CartItems();
  pageItems.tagName = 'CART-ITEMS';
  pageItems.onCartUpdate = () => { pageUpdates += 1; };
  pageItems.connectedCallback();

  publish(PUB_SUB_EVENTS.cartUpdate, { source: 'product-form' });
  assert.equal(drawerUpdates, 0);
  assert.equal(pageUpdates, 1);

  publish(PUB_SUB_EVENTS.cartUpdate, { source: 'yarn-card' });
  assert.equal(drawerUpdates, 0);
  assert.equal(pageUpdates, 2);

  publish(PUB_SUB_EVENTS.cartUpdate, { source: 'external-refresh' });
  assert.equal(drawerUpdates, 1);
  assert.equal(pageUpdates, 3);

  publish(PUB_SUB_EVENTS.cartUpdate, { source: 'cart-items' });
  assert.equal(drawerUpdates, 2);
  assert.equal(pageUpdates, 3);

  publish(PUB_SUB_EVENTS.cartUpdate, { source: 'cart-drawer-items' });
  assert.equal(drawerUpdates, 2);
  assert.equal(pageUpdates, 4);
});

test('B08, A08/B24, B21: spare title tooltip, localized volume pricing, safe-area footer, and hover states', () => {
  const cartCss = fs.readFileSync('assets/yarn-cart.css', 'utf8');
  const drawerLiquid = fs.readFileSync('snippets/cart-drawer.liquid', 'utf8');
  const mainCartItems = fs.readFileSync('sections/main-cart-items.liquid', 'utf8');
  const addonsLiquid = fs.readFileSync('snippets/yarn-cart-addons.liquid', 'utf8');

  // B08: spare title preserves full title with tooltip attribute and overflow-wrap (no line-clamp per #493)
  assert.match(cartCss, /\.yarn-cart-spare__title\s*\{[^}]*overflow-wrap:\s*anywhere;/);
  assert.match(addonsLiquid, /<p class="yarn-cart-spare__title" title="\{\{ spare_title \}\}"[^>]*>\{\{ spare_title \}\}<\/p>/);
  assert.doesNotMatch(addonsLiquid, /truncate|truncatewords/);

  // A08/B24: localized volume pricing with money (no /ea or money_with_currency) and safe-area drawer footer
  const drawerVol = drawerLiquid.match(/<volume-pricing[\s\S]*?<\/volume-pricing>/)?.[0] || '';
  const mainVol = mainCartItems.match(/<volume-pricing[\s\S]*?<\/volume-pricing>/)?.[0] || '';
  assert.ok(drawerVol && mainVol, 'volume pricing blocks present');
  assert.doesNotMatch(drawerVol, /\/ea\b|money_with_currency/);
  assert.match(drawerVol, /sections\.quick_order_list\.each/);
  assert.doesNotMatch(mainVol, /\/ea\b|money_with_currency/);
  assert.match(mainVol, /sections\.quick_order_list\.each/);
  const componentDrawerCss = fs.readFileSync('assets/component-cart-drawer.css', 'utf8');
  assert.match(componentDrawerCss, /\.drawer__footer\s*\{[^}]*padding:\s*1\.5rem 0 calc\(1\.5rem \+ env\(safe-area-inset-bottom,\s*0px\)\)/);
  assert.doesNotMatch(cartCss, /\.cart-drawer \.drawer__footer\s*\{[^}]*padding-bottom:\s*max\(/);

  // B21: hover states on spare/addon buttons
  assert.match(cartCss, /\.yarn-cart-spare__add:not\(:disabled\):hover\s*\{[^}]*background:\s*var\(--yarn-action-strong\)/);
  assert.match(cartCss, /\.yarn-cart-addon__add:not\(:disabled\):hover\s*\{[^}]*background:\s*var\(--yarn-cta-hover\)/);
});

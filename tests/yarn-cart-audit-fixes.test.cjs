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
  assert.equal(drawerUpdates, 1);
  assert.equal(pageUpdates, 3);
});

test('B01 & B10: mobile /cart shows line totals in row 3 and unifies drawer/cart surface background on --yarn-bg-page', () => {
  const protoCss = fs.readFileSync('assets/yarn-prototype.css', 'utf8');
  assert.doesNotMatch(protoCss, /\.cart-drawer__inner\b/);
  assert.match(protoCss, /\.cart-drawer \.drawer__inner\s*\{[\s\S]*background:\s*var\(--yarn-bg-page\)/);
  assert.match(protoCss, /body:has\(#main-cart-items\)[\s\S]*cart-items\.gradient[\s\S]*#main-cart-footer[\s\S]*\.yarn-cart-assurance\.gradient[\s\S]*background:\s*var\(--yarn-bg-page\)/);

  const mobile = protoCss.match(/@media screen and \(max-width: 749px\) \{([\s\S]*?)\n\}/)?.[1] || '';
  assert.doesNotMatch(mobile, /\.cart-items \.cart-item__totals\s*\{[^}]*display:\s*none/);
  assert.match(mobile, /\.cart-items \.cart-item\s*\{[^}]*grid-template:\s*auto auto auto \/ 112px minmax\(0, 1fr\)/);
  assert.match(mobile, /\.cart-items \.cart-item__totals\s*\{[^}]*display:\s*flex[^}]*grid-column:\s*2[^}]*grid-row:\s*3/);
});

test('B08, A08/B24, B21, B14: cart drawer & /cart details, hover states, padlock icon, and desktop sticky track', () => {
  const drawerLiquid = fs.readFileSync('snippets/cart-drawer.liquid', 'utf8');
  const addonsLiquid = fs.readFileSync('snippets/yarn-cart-addons.liquid', 'utf8');
  const footerLiquid = fs.readFileSync('sections/main-cart-footer.liquid', 'utf8');
  const cartCss = fs.readFileSync('assets/yarn-cart.css', 'utf8');

  // B08: 2-line clamp with full title preserved in DOM and title attribute
  assert.match(cartCss, /\.yarn-cart-spare__title\s*\{[^}]*-webkit-line-clamp:\s*2/);
  assert.match(addonsLiquid, /class="yarn-cart-spare__title" title="\{\{ spare_title \}\}"/);
  assert.doesNotMatch(addonsLiquid, /truncate|truncatewords/);

  // A08/B24: single class attribute on remove button, localized volume pricing with money, safe-area padding
  const removeBtn = drawerLiquid.match(/<cart-remove-button[\s\S]*?<button([\s\S]*?)>/)?.[1] || '';
  assert.equal((removeBtn.match(/\bclass="/g) || []).length, 1);
  assert.doesNotMatch(drawerLiquid, /\/ea\b|money_with_currency/);
  assert.match(drawerLiquid, /sections\.quick_order_list\.each/);
  assert.match(cartCss, /\.cart-drawer \.drawer__footer\s*\{[^}]*padding-bottom:\s*max\(1\.5rem,\s*env\(safe-area-inset-bottom\)\)/);

  // B21: hover states on spare/addon buttons and padlock icon on /cart checkout
  assert.match(cartCss, /\.yarn-cart-spare__add:not\(:disabled\):hover\s*\{[^}]*background:\s*var\(--yarn-action-strong\)/);
  assert.match(cartCss, /\.yarn-cart-addon__add:not\(:disabled\):hover\s*\{[^}]*background:\s*var\(--yarn-cta-hover\)/);
  assert.match(footerLiquid, /id="checkout"[\s\S]*?yarn-cart-lock[\s\S]*?icon-padlock\.svg/);
  assert.match(cartCss, /^\.cart__checkout-button\s*\{[^}]*display:\s*inline-flex/m);

  // B14: explicit flexible row 1 without viewport flex-grow stretch so sticky works on long carts and short carts stay tight
  assert.match(cartCss, /flex:\s*0 0 auto;[\s\S]*grid-template-rows:\s*1fr auto;[\s\S]*margin-bottom:\s*auto/);
});

test('Review #1: yarn-card-actions renders cart sections synchronously before publish and fly animation', () => {
  const cardActions = fs.readFileSync('assets/yarn-card-actions.js', 'utf8');
  assert.match(
    cardActions,
    /const bubble = renderCart\(data\.sections\);\s*if \(typeof publish === 'function' && typeof PUB_SUB_EVENTS !== 'undefined'\) \{\s*publish\(PUB_SUB_EVENTS\.cartUpdate, \{ source: 'yarn-card'[\s\S]*?\}\);\s*\}\s*fly\(button, bubble\)\.then\(\(\) => bump\(bubble\)\);/
  );
});

test('Review #3: drawer updateQuantity error writes back to drawer input/error instead of page elements when both exist', async () => {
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

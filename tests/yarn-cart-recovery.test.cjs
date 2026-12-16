const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
function setup(fetcher, drawer = null, extraDataset = {}, cartStrings = null) {
  let click;
  const button = { dataset: { cartQuickAdd: '42', ...extraDataset }, disabled: false };
  const status = { hidden: true, dataset: { error: 'Rejected', uncertain: 'Check first' } };
  const link = { hidden: true, href: '/en/cart' };
  const navigation = [];
  vm.runInNewContext(fs.readFileSync('assets/yarn-cart.js', 'utf8'), {
    window: { location: { pathname: '/en/', assign: url => navigation.push(url) }, cartStrings },
    document: { addEventListener: (_, fn) => click = fn, querySelector: selector => ({ 'cart-drawer': drawer, '[data-cart-quick-status]': status, '[data-cart-quick-review]': link })[selector] },
    fetch: fetcher, AbortController, setTimeout: () => 1, clearTimeout() {},
  });
  return { button, status, link, navigation, click: () => click({ target: { closest: () => button } }) };
}
test('a confirmed Shopify rejection is visible and permits a deliberate retry', async () => {
  let calls = 0;
  const ui = setup(async () => { calls++; return { ok: false, status: 422, json: async () => ({ description: '<inventory>' }) }; });
  await ui.click(); assert.equal(ui.button.disabled, false); assert.equal(ui.status.hidden, false);
  assert.equal(ui.status.textContent, 'Rejected <inventory>'); assert.equal(ui.link.hidden, true);
  await ui.click(); assert.equal(calls, 2);
});
test('change.js 200 with inventory-clamped quantity reports an error instead of silently succeeding', async () => {
  const drawer = {
    getSectionsToRender: () => [{ id: 'cart-drawer' }],
    renderContents() {},
  };
  const ui = setup(
    async () => ({ ok: true, status: 200, json: async () => ({ items: [{ key: '42:kit', quantity: 2 }], sections: { 'cart-drawer': '<div/>' } }) }),
    drawer,
    { cartLineKey: '42:kit', cartNextQty: '3' },
    { quantityError: 'Only [quantity] available' }
  );
  await ui.click();
  assert.equal(ui.status.hidden, false);
  assert.equal(ui.status.textContent, 'Only 2 available');
});
test('change.js 422 with errors string surfaces message and permits retry', async () => {
  const ui = setup(
    async () => ({ ok: false, status: 422, json: async () => ({ errors: 'Out of stock' }) }),
    null,
    { cartLineKey: '42:kit', cartNextQty: '3' }
  );
  await ui.click();
  assert.equal(ui.button.disabled, false);
  assert.equal(ui.status.hidden, false);
  assert.equal(ui.status.textContent, 'Rejected Out of stock');
  assert.equal(ui.link.hidden, true);
});
test('change.js 500 remains uncertain and keeps button disabled', async () => {
  const ui = setup(
    async () => ({ ok: false, status: 500, json: async () => ({}) }),
    null,
    { cartLineKey: '42:kit', cartNextQty: '3' }
  );
  await ui.click();
  assert.equal(ui.button.disabled, true);
  assert.equal(ui.status.hidden, false);
  assert.equal(ui.status.textContent, 'Check first');
  assert.equal(ui.link.hidden, false);
});
test('transport failure and 5xx remain uncertain and cannot duplicate an accepted add', async () => {
  for (const fetcher of [async () => { throw new TypeError('offline'); }, async () => ({ ok: false, status: 503, json: async () => ({}) })]) {
    let calls = 0;
    const ui = setup(async (...args) => { calls++; return fetcher(...args); });
    await ui.click(); await ui.click();
    assert.equal(calls, 1); assert.equal(ui.button.disabled, true); assert.equal(ui.status.hidden, false);
    assert.equal(ui.status.textContent, 'Check first'); assert.equal(ui.link.hidden, false);
  }
});
test('a confirmed add with missing drawer sections goes to cart without retrying', async () => {
  const ui = setup(async () => ({ ok: true, status: 200, json: async () => ({}) }), { getSectionsToRender: () => [{ id: 'cart-drawer' }] });
  await ui.click(); assert.deepEqual(ui.navigation, ['/en/cart']); assert.equal(ui.button.disabled, true);
});
test('YarnCartUndo parses Shopify line properties, keeps timer alive after programmatic focus, uses aria-disabled, guards stale undo races, and restores removed items', async () => {
  const requests = [];
  let rendered = null;
  let focusedEl = null;
  let scheduled = null;
  let clearedIds = [];
  let timerSeq = 0;
  const textEl = { textContent: '', focus: () => { focusedEl = textEl; } };
  const attrs = new Map();
  const btn = {
    hidden: false,
    onclick: null,
    getAttribute: (k) => attrs.get(k) ?? null,
    setAttribute: (k, v) => attrs.set(k, v),
    removeAttribute: (k) => attrs.delete(k),
    matches: () => false,
  };
  const liveEl = { textContent: '' };
  const toast = {
    hidden: true,
    contains: (el) => el === btn || el === textEl,
    querySelector: (s) => ({ '[data-yarn-cart-undo-text]': textEl, '[data-yarn-cart-undo-btn]': btn })[s],
  };
  const tplEl = { textContent: 'Removed __TITLE__ from cart' };
  const errEl = { textContent: 'Restore failed' };
  const drawer = {
    classList: { remove() {}, contains: () => true },
    getSectionsToRender: () => [{ id: 'cart-drawer' }],
    renderContents: (state) => { rendered = state; },
  };
  const defined = new Map();
  class FakeHTMLElement { connectedCallback() {} }
  const sandbox = {
    window: { location: { pathname: '/ja-jp/products/yarn', reload() {} }, routes: { cart_add_url: '/cart/add' } },
    HTMLElement: FakeHTMLElement,
    customElements: { define: (n, c) => defined.set(n, c), get: (n) => defined.get(n) },
    document: {
      activeElement: null,
      addEventListener() {},
      querySelector: (s) => ({
        '[data-yarn-cart-undo="drawer"]': toast,
        '[data-yarn-cart-undo-live="drawer"]': liveEl,
        '[data-yarn-cart-undo-tpl="drawer"]': tplEl,
        '[data-yarn-cart-undo-err="drawer"]': errEl,
        'cart-drawer': drawer,
      })[s] || null,
    },
    subscribe: () => () => {},
    publish() {},
    PUB_SUB_EVENTS: { cartUpdate: 'cart-update' },
    ON_CHANGE_DEBOUNCE_TIMER: 300,
    debounce: (fn) => fn,
    setTimeout: (fn, ms) => {
      const id = ++timerSeq;
      scheduled = { id, fn, ms };
      return id;
    },
    clearTimeout: (id) => { if (id) clearedIds.push(id); },
    fetch: async (url, opts) => {
      requests.push({ url, body: JSON.parse(opts.body) });
      return { ok: true, json: async () => ({ sections: { 'cart-drawer': '<div/>' } }) };
    },
  };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(fs.readFileSync('assets/cart.js', 'utf8'), sandbox, { filename: 'assets/cart.js' });
  const undo = sandbox.window.YarnCartUndo;
  assert.deepEqual(
    JSON.parse(JSON.stringify(undo.parseLineProperties('[["_kit","yuki"],["キット","雪宝"],["empty",""]]'))),
    { _kit: 'yuki', キット: '雪宝' }
  );
  assert.equal(undo.parseLineProperties('[]'), null);

  // Programmatic focusin invoked via focusUndo callback must NOT cancel the 10s auto-hide timer,
  // while subsequent keyboard focusin (:focus-visible) DOES pause the timer.
  const fallbackEl = { isConnected: true, focus: () => { focusedEl = fallbackEl; } };
  undo.show('drawer', { variantId: 99, quantity: 2, title: 'Snow $1 Yarn', properties: { _kit: 'yuki' } }, null, fallbackEl, (btnEl) => {
    sandbox.document.activeElement = btnEl;
    toast.onfocusin({ target: btnEl });
  });
  assert.equal(toast.hidden, false);
  assert.equal(scheduled.ms, 10000);
  const initialTimerId = scheduled.id;
  assert.equal(clearedIds.includes(initialTimerId), false, 'programmatic focus must not cancel auto-hide timer');
  btn.matches = (sel) => sel === ':focus-visible';
  toast.onfocusin({ target: btn });
  assert.equal(clearedIds.includes(initialTimerId), true, 'subsequent keyboard focus pauses timer');
  btn.matches = () => false;
  toast.onfocusout();
  assert.equal(scheduled.ms, 4000);
  scheduled.fn();
  assert.equal(toast.hidden, true, 'timer expires and hides toast cleanly');
  assert.equal(focusedEl, fallbackEl, 'focus shifts safely to fallback element before hiding');

  // Re-show and click Undo -> uses aria-disabled (not disabled) and restores properties
  undo.show('drawer', { variantId: 99, quantity: 2, title: 'Snow $1 Yarn', properties: { _kit: 'yuki' } });
  assert.equal(textEl.textContent, 'Removed Snow $1 Yarn from cart');
  assert.equal(liveEl.textContent, 'Removed Snow $1 Yarn from cart');
  btn.onclick();
  assert.equal(btn.getAttribute('aria-disabled'), 'true');
  await defined.get('cart-items').mutationQueue;
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, '/cart/add.js');
  assert.deepEqual(requests[0].body.items, [{ id: 99, quantity: 2, properties: { _kit: 'yuki' } }]);
  assert.equal(toast.hidden, true);
  assert.equal(rendered.id, 99);

  // Stale undo from item A must NOT hide a newer undo toast for item B
  let resolveA;
  sandbox.fetch = () => new Promise((r) => { resolveA = () => r({ ok: true, json: async () => ({ sections: { 'cart-drawer': '<div/>' } }) }); });
  undo.show('drawer', { variantId: 10, quantity: 1, title: 'Item A', properties: null });
  btn.onclick();
  await Promise.resolve();
  undo.show('drawer', { variantId: 20, quantity: 1, title: 'Item B', properties: null });
  resolveA();
  await defined.get('cart-items').mutationQueue;
  assert.equal(toast.hidden, false, 'stale undo A must not hide newer toast B');
  assert.equal(textEl.textContent, 'Removed Item B from cart');

  // Failed undo moves focus off hidden button onto textEl and announces error
  sandbox.fetch = async () => ({ ok: false, json: async () => ({ errors: 'Sold out' }) });
  undo.show('drawer', { variantId: 99, quantity: 1, title: 'Snow Yarn', properties: null });
  sandbox.document.activeElement = btn;
  btn.onclick();
  await defined.get('cart-items').mutationQueue;
  assert.equal(toast.hidden, false);
  assert.equal(btn.hidden, true);
  assert.equal(focusedEl, textEl);
  assert.equal(textEl.textContent, 'Restore failed');
  assert.equal(liveEl.textContent, 'Restore failed');
});

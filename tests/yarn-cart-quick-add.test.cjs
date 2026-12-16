const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
function setup(button) {
  let listener;
  const requests = [];
  vm.runInNewContext(fs.readFileSync('assets/yarn-cart.js', 'utf8'), {
    window: { location: { pathname: '/en/products/yarn', reload() {}, assign() {} }, routes: { cart_add_url: '/en/cart/add', cart_change_url: '/en/cart/change' } },
    document: { addEventListener: (_, fn) => listener = fn, querySelector: () => null },
    AbortController, setTimeout: () => 1, clearTimeout() {},
    fetch: async (url, options) => { requests.push({ url, body: JSON.parse(options.body) }); return { ok: true, json: async () => ({}) }; },
  });
  return { requests, click: () => listener({ target: { closest: () => button } }) };
}
test('choice links never invoke cart add', async () => {
  const ui = setup(null); await ui.click(); assert.equal(ui.requests.length, 0);
});
test('quick add sends exactly one of the explicit variant and prevents duplicate activation', async () => {
  const button = { dataset: { cartQuickAdd: '42' }, disabled: false };
  const ui = setup(button);
  await Promise.all([ui.click(), ui.click()]);
  assert.deepEqual(ui.requests, [{ url: '/en/cart/add.js', body: { items: [{ id: 42, quantity: 1 }] } }]);
});
test('spare add with existing line key increments in place via cart/change.js to preserve line properties', async () => {
  const button = { dataset: { cartQuickAdd: '42', cartLineKey: '42:kit-hash', cartNextQty: '3' }, disabled: false };
  const ui = setup(button);
  await Promise.all([ui.click(), ui.click()]);
  assert.deepEqual(ui.requests, [{ url: '/en/cart/change.js', body: { id: '42:kit-hash', quantity: 3 } }]);
});
test('mobile /cart sticky bar waits for IO, shows only while native CTA is below fold, hides on input focus, and forwards clicks to #checkout', () => {
  let ioCallback;
  let footerClick;
  const docListeners = {};
  let nativeClicks = 0;
  const labelEl = { textContent: '' };
  const totalEl = { textContent: '' };
  const stickyBtn = { disabled: false };
  const sticky = {
    hidden: true,
    dataset: { visible: 'false' },
    querySelector: (sel) => ({ '[data-yarn-cart-sticky-label]': labelEl, '[data-yarn-cart-sticky-total]': totalEl, '[data-yarn-cart-sticky-checkout]': stickyBtn })[sel],
  };
  const srcLabel = { textContent: '  合計（税込）· 7点  ' };
  const srcTotal = { textContent: '  ¥7,120 JPY  ' };
  const nativeBtn = { disabled: false, click: () => { nativeClicks++; } };
  const footerClasses = new Set();
  const footer = {
    classList: { contains: (c) => footerClasses.has(c) },
    addEventListener: (evt, fn) => { if (evt === 'click') footerClick = fn; },
    querySelector: (sel) => ({ '[data-yarn-cart-sticky]': sticky, '.totals__total': srcLabel, '.totals__total-value': srcTotal, '.cart__ctas': {} })[sel],
  };
  vm.runInNewContext(fs.readFileSync('assets/yarn-cart.js', 'utf8'), {
    window: { location: { pathname: '/ja-jp/cart' }, matchMedia: () => ({ matches: true, addEventListener() {} }) },
    document: {
      activeElement: null,
      addEventListener: (evt, fn) => { docListeners[evt] = fn; },
      querySelector: (sel) => (sel === '[data-yarn-cart-sticky]' ? sticky : null),
      getElementById: (id) => ({ 'main-cart-footer': footer, checkout: nativeBtn })[id],
    },
    IntersectionObserver: class { constructor(cb) { ioCallback = cb; } observe() {} },
    MutationObserver: class { observe() {} },
    AbortController, setTimeout: (fn) => { fn(); return 1; }, clearTimeout() {},
  });
  // Before first IO callback, must NOT flash visible on short 1-item carts
  assert.equal(sticky.dataset.visible, 'false');
  assert.equal(labelEl.textContent, '合計（税込）· 7点');
  assert.equal(totalEl.textContent, '¥7,120 JPY');
  // Native CTA below fold (top > 0, not intersecting) -> show sticky bar
  ioCallback([{ isIntersecting: false, boundingClientRect: { top: 1200 } }]);
  assert.equal(sticky.dataset.visible, 'true');
  footerClick({ target: { closest: () => stickyBtn } });
  assert.equal(nativeClicks, 1);
  // Native CTA in view -> hide
  ioCallback([{ isIntersecting: true, boundingClientRect: { top: 500 } }]);
  assert.equal(sticky.dataset.visible, 'false');
  // Scrolled PAST native CTA (top < 0, not intersecting) -> keep hidden so site footer isn't covered
  ioCallback([{ isIntersecting: false, boundingClientRect: { top: -120 } }]);
  assert.equal(sticky.dataset.visible, 'false');
  // Back above CTA, then focus input -> hide while typing
  ioCallback([{ isIntersecting: false, boundingClientRect: { top: 900 } }]);
  assert.equal(sticky.dataset.visible, 'true');
  docListeners.focusin({ target: { tagName: 'INPUT' } });
  assert.equal(sticky.dataset.visible, 'false');
  docListeners.focusout({});
  assert.equal(sticky.dataset.visible, 'true');
});

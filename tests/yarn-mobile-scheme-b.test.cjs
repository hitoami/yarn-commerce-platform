const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const read = (path) => fs.readFileSync(path, 'utf8');

function extractYarnOverlayHistoryScript() {
  const globalJs = read('assets/global.js');
  const start = globalJs.indexOf('window.YarnOverlayHistory = (() => {');
  assert.ok(start > -1, 'YarnOverlayHistory must exist in assets/global.js');
  const end = globalJs.indexOf('})();', start);
  assert.ok(end > start, 'YarnOverlayHistory IIFE must close cleanly');
  return globalJs.slice(start, end + 5);
}

function createOverlayHistoryEnv() {
  const listeners = new Map();
  const entries = [{ state: { initial: true }, url: 'https://hitoami.com/products/amigurumi-biyori' }];
  let cursor = 0;
  let backCalls = 0;

  const history = {
    get state() {
      return entries[cursor]?.state ?? null;
    },
    pushState(state, _title, url) {
      entries.splice(cursor + 1);
      entries.push({ state, url });
      cursor = entries.length - 1;
    },
    replaceState(state, _title, url) {
      entries[cursor] = { state, url: url || entries[cursor].url };
    },
    back() {
      backCalls += 1;
      if (cursor > 0) {
        cursor -= 1;
        const evt = { state: entries[cursor].state };
        for (const fn of listeners.get('popstate') || []) fn(evt);
      }
    },
  };

  const sandbox = {
    setTimeout,
    clearTimeout,
    window: {
      location: { href: 'https://hitoami.com/products/amigurumi-biyori' },
      history,
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
    },
  };

  vm.runInNewContext(extractYarnOverlayHistoryScript(), sandbox, { filename: 'YarnOverlayHistory' });

  return {
    api: sandbox.window.YarnOverlayHistory,
    history,
    get cursor() { return cursor; },
    get length() { return entries.length; },
    get backCalls() { return backCalls; },
    userPressesBack() {
      if (cursor > 0) {
        cursor -= 1;
        const evt = { state: entries[cursor].state };
        for (const fn of listeners.get('popstate') || []) fn(evt);
      }
    },
    firePageshow(persisted = true) {
      for (const fn of listeners.get('pageshow') || []) fn({ persisted });
    },
  };
}

test('Scheme B (1): sticky buy bar renders visible on mobile first paint and pulses chip on variant change', () => {
  const stickyLiquid = read('snippets/yarn-pdp-sticky-buy.liquid');
  assert.match(stickyLiquid, /<yarn-sticky-buy[\s\S]*data-visible="true"/);
  assert.doesNotMatch(stickyLiquid, /<yarn-sticky-buy[^>]*\binert\b/);

  const pdpCss = read('assets/yarn-pdp.css');
  assert.match(pdpCss, /\.yp-sticky__chip\.is-updated\s*\{\s*background:\s*var\(--yarn-action-subtle-bg\);/);
  assert.match(pdpCss, /@media \(prefers-reduced-motion: reduce\) \{\s*\.yp-sticky,\s*\.yp-sticky__chip\s*\{\s*transition:\s*none;/);

  const src = read('assets/yarn-pdp.js');
  const registry = new Map();
  const subscribers = new Map();
  let pulseTimerFn = null;

  class FakeHTMLElement {
    constructor() {
      this.dataset = {};
      this.inert = false;
    }
  }
  const makeClassList = () => {
    const set = new Set();
    return {
      add: (c) => set.add(c),
      remove: (c) => set.delete(c),
      contains: (c) => set.has(c),
      toggle: (c, on) => (on ? set.add(c) : set.delete(c)),
    };
  };

  const chip = { innerHTML: '01', offsetWidth: 100, classList: makeClassList(), addEventListener() {} };
  const addBtn = { disabled: false, textContent: '', classList: makeClassList(), setAttribute() {}, addEventListener() {} };
  const mainBtn = {
    disabled: false,
    classList: makeClassList(),
    getAttribute: () => null,
    closest: () => ({ id: 'buy' }),
    querySelector: () => null,
  };

  const sandbox = {
    HTMLElement: FakeHTMLElement,
    IntersectionObserver: class { observe() {} disconnect() {} },
    MutationObserver: class { observe() {} disconnect() {} },
    PUB_SUB_EVENTS: { variantChange: 'vc', quantityUpdate: 'qu', cartError: 'ce', cartUpdate: 'cu' },
    subscribe: (ev, cb) => { subscribers.set(ev, cb); return () => {}; },
    setTimeout: (fn) => { pulseTimerFn = fn; return 1; },
    clearTimeout: () => {},
    window: {
      matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }),
      getComputedStyle: () => ({ display: 'none' }),
    },
    document: {
      addEventListener: () => {},
      removeEventListener: () => {},
      getElementById: (id) => (id === 'ProductSubmitButton-s1' ? mainBtn : null),
    },
    customElements: { get: (n) => registry.get(n), define: (n, c) => registry.set(n, c) },
  };
  vm.runInNewContext(src, sandbox);
  const Sticky = registry.get('yarn-sticky-buy');
  const el = new Sticky();
  el.dataset = { section: 's1', price: '37000', moneyFormat: '¥{{amount_no_decimals}}', label: '加入 · [price]' };
  el.querySelector = (sel) => {
    if (sel === '[data-sticky-add]') return addBtn;
    if (sel === '[data-sticky-qty-value]') return { textContent: '' };
    if (sel === '[data-sticky-qty]') return { hidden: false };
    if (sel === '[data-sticky-error]') return { textContent: '', hidden: true };
    if (sel === '#YarnStickyChip-s1') return chip;
    return null;
  };
  el.querySelectorAll = () => [];
  el.connectedCallback();

  assert.equal(el.dataset.visible, 'true');
  assert.equal(el.inert, false);

  subscribers.get('vc')({
    data: {
      sectionId: 's1',
      variant: { price: 37000 },
      html: { getElementById: () => ({ innerHTML: '13' }) },
    },
  });
  assert.equal(chip.innerHTML, '13');
  assert.equal(chip.classList.contains('is-updated'), true);
  pulseTimerFn();
  assert.equal(chip.classList.contains('is-updated'), false);
});

test('Scheme B (1b): YarnStickyBuy keeps visible=true on initial connect when inline buy target is display:block before IO fires', () => {
  const src = read('assets/yarn-pdp.js');
  const registry = new Map();
  let ioCallback = null;

  class FakeHTMLElement {
    constructor() {
      this.dataset = {};
      this.inert = false;
    }
    setAttribute() {}
  }

  const buyTarget = { id: 'buy-buttons' };
  const makeClassList = () => {
    const set = new Set();
    return {
      add: (c) => set.add(c),
      remove: (c) => set.delete(c),
      contains: (c) => set.has(c),
      toggle: (c, on) => (on ? set.add(c) : set.delete(c)),
    };
  };
  const addBtn = { disabled: false, textContent: '', classList: makeClassList(), setAttribute() {}, addEventListener() {} };
  const mainBtn = {
    disabled: false,
    classList: makeClassList(),
    getAttribute: () => null,
    closest: () => buyTarget,
    querySelector: () => null,
  };

  const sandbox = {
    HTMLElement: FakeHTMLElement,
    IntersectionObserver: class {
      constructor(cb) { ioCallback = cb; }
      observe() {}
      disconnect() {}
    },
    MutationObserver: class { observe() {} disconnect() {} },
    window: {
      matchMedia: () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }),
      getComputedStyle: () => ({ display: 'block' }),
    },
    document: {
      addEventListener: () => {},
      removeEventListener: () => {},
      getElementById: (id) => (id === 'ProductSubmitButton-s2' ? mainBtn : null),
    },
    customElements: { get: (n) => registry.get(n), define: (n, c) => registry.set(n, c) },
  };

  vm.runInNewContext(src, sandbox);
  const Sticky = registry.get('yarn-sticky-buy');
  const el = new Sticky();
  el.dataset = { section: 's2', visible: 'true', price: '37000', moneyFormat: '¥{{amount_no_decimals}}', label: '加入 · [price]' };
  el.querySelector = (sel) => {
    if (sel === '[data-sticky-add]') return addBtn;
    if (sel === '[data-sticky-qty-value]') return { textContent: '' };
    if (sel === '[data-sticky-qty]') return { hidden: false };
    if (sel === '[data-sticky-error]') return { textContent: '', hidden: true };
    return null;
  };
  el.querySelectorAll = () => [];
  el.connectedCallback();

  // Must NOT flash to false before IntersectionObserver delivers its first entry.
  assert.equal(el.dataset.visible, 'true');
  assert.equal(el.inert, false);

  // When the user scrolls to the inline buy button, IO reports intersecting -> sticky bar yields.
  ioCallback([{ target: buyTarget, isIntersecting: true }]);
  assert.equal(el.dataset.visible, 'false');
  assert.equal(el.inert, true);

  // Scrolling past the inline buy button brings the sticky bar back.
  ioCallback([{ target: buyTarget, isIntersecting: false }]);
  assert.equal(el.dataset.visible, 'true');
  assert.equal(el.inert, false);
});

test('Scheme B (2): mobile cart drawer renders as rounded bottom sheet with drag handle and secondary continue-shopping button', () => {
  const drawerLiquid = read('snippets/cart-drawer.liquid');
  assert.match(drawerLiquid, /<div class="yarn-cart-drawer__handle" aria-hidden="true"><\/div>/);
  assert.match(
    drawerLiquid,
    /id="CartDrawer-Checkout"[\s\S]*?<button[^>]*class="yarn-cart-drawer__continue"[^>]*data-cart-drawer-continue[\s\S]*?'general\.continue_shopping'\s*\|\s*t/
  );

  const drawerCss = read('assets/component-cart-drawer.css');
  const mobileRule = drawerCss.match(/@media screen and \(max-width: 749px\) \{([\s\S]*?)\n\}/)?.[1] || '';
  assert.match(mobileRule, /\.cart-drawer\s*\{[^}]*align-items:\s*flex-end;/);
  assert.match(mobileRule, /\.cart-drawer \.drawer__inner\s*\{[^}]*height:\s*87%;[^}]*border-radius:\s*var\(--yarn-radius-field\) var\(--yarn-radius-field\) 0 0;[^}]*transform:\s*translateY\(100%\);/);
  assert.match(mobileRule, /\.drawer\.active \.drawer__inner\s*\{[^}]*transform:\s*translateY\(0\);/);

  const yarnCartCss = read('assets/yarn-cart.css');
  assert.match(yarnCartCss, /\.yarn-cart-drawer__continue\s*\{[^}]*min-height:\s*var\(--yarn-touch\);[^}]*border-radius:\s*var\(--yarn-radius-pill\);/);
  assert.match(yarnCartCss, /\.cart-drawer \.yarn-cart-drawer__handle:empty,\s*\.cart-drawer \.yarn-cart-drawer__handle\s*\{[^}]*display:\s*block;[^}]*width:\s*36px;[^}]*height:\s*4px;/);
});

test('Scheme B (3): YarnOverlayHistory intercepts mobile Back to close overlays without leaving page, cleans up on UI close, and skips history.back on bfcache or external state change', () => {
  const env = createOverlayHistoryEnv();
  const closed = [];
  const drawer = { name: 'cart-drawer' };
  const lightbox = { name: 'product-modal' };

  // 1. Open drawer -> user swipes Back -> drawer closes without extra history.back(), cursor back to 0
  env.api.push(drawer, () => closed.push('drawer-pop'));
  assert.equal(env.cursor, 1);
  assert.equal(env.api.has(drawer), true);
  env.userPressesBack();
  assert.deepEqual(closed, ['drawer-pop']);
  assert.equal(env.cursor, 0);
  assert.equal(env.api.has(drawer), false);
  assert.equal(env.backCalls, 0);

  // 2. Open lightbox -> user clicks X (UI close) -> consumes sentinel via history.back(), suppresses own popstate
  env.api.push(lightbox, () => closed.push('lightbox-should-not-fire'));
  assert.equal(env.cursor, 1);
  env.api.pop(lightbox);
  assert.equal(env.backCalls, 1);
  assert.equal(env.cursor, 0);
  assert.deepEqual(closed, ['drawer-pop']);

  // 3. External replaceState (e.g. product-info variant update) clears token -> UI close does NOT call history.back()
  env.api.push(drawer, () => closed.push('drawer-2'));
  assert.equal(env.cursor, 1);
  env.history.replaceState({}, '', 'https://hitoami.com/products/amigurumi-biyori?variant=123');
  const backsBefore = env.backCalls;
  env.api.pop(drawer);
  assert.equal(env.backCalls, backsBefore, 'must not call history.back() when sentinel token is no longer on top');

  // 4. bfcache restore (pageshow persisted) discards stack without calling history.back()
  env.api.push(lightbox, () => closed.push('bfcache-should-not-fire'));
  const backsBeforeBfcache = env.backCalls;
  env.firePageshow(true);
  assert.equal(env.api.has(lightbox), false);
  assert.equal(env.backCalls, backsBeforeBfcache);
});

test('Scheme B (3): CartDrawer integrates YarnOverlayHistory, continue-shopping click, and header swipe-down close', () => {
  const cartDrawerJs = read('assets/cart-drawer.js');
  const defined = new Map();
  const elementListeners = new Map();
  const windowListeners = new Map();
  const historyCalls = [];
  let registeredOnPop = null;

  const makeClassList = () => {
    const set = new Set();
    return {
      add: (...c) => c.forEach((x) => set.add(x)),
      remove: (...c) => c.forEach((x) => set.delete(x)),
      contains: (c) => set.has(c),
      toggle: (c, f) => (f ? set.add(c) : set.delete(c)),
    };
  };

  class FakeHTMLElement {
    constructor() {
      this.classList = makeClassList();
      this.dataset = {};
    }
    addEventListener(type, fn) {
      if (!elementListeners.has(type)) elementListeners.set(type, []);
      elementListeners.get(type).push(fn);
    }
    contains() { return true; }
    querySelector() { return null; }
  }

  const sandbox = {
    HTMLElement: FakeHTMLElement,
    CartItems: class {},
    customElements: { define: (n, c) => defined.set(n, c) },
    setTimeout: (fn) => { fn(); return 1; },
    clearTimeout() {},
    trapFocus() {},
    removeTrapFocus() {},
    onKeyUpEscape() {},
    window: {
      location: { pathname: '/products/yarn' },
      sessionStorage: { getItem: () => null },
      matchMedia: () => ({ matches: true }),
      requestAnimationFrame: (fn) => { fn(); return 1; },
      cancelAnimationFrame() {},
      addEventListener: (t, fn) => {
        if (!windowListeners.has(t)) windowListeners.set(t, []);
        windowListeners.get(t).push(fn);
      },
      YarnOverlayHistory: {
        push(owner, onPop) { historyCalls.push(['push', owner]); registeredOnPop = onPop; },
        pop(owner) { historyCalls.push(['pop', owner]); },
        discard(owner) { historyCalls.push(['discard', owner]); },
      },
    },
    document: {
      body: { classList: makeClassList() },
      querySelector: () => null,
      getElementById: () => null,
    },
  };

  vm.runInNewContext(cartDrawerJs, sandbox, { filename: 'assets/cart-drawer.js' });
  const CartDrawer = defined.get('cart-drawer');
  const drawer = new CartDrawer();

  // Open pushes history entry; pop callback closes via discard (not pop)
  drawer.open();
  assert.equal(drawer.classList.contains('active'), true);
  assert.equal(historyCalls[0][0], 'push');
  registeredOnPop();
  assert.equal(drawer.classList.contains('active'), false);
  assert.equal(historyCalls[1][0], 'discard');

  // Re-open -> click continue shopping -> closes via pop
  drawer.open();
  for (const fn of elementListeners.get('click') || []) {
    fn({ target: { closest: (sel) => (sel === '[data-cart-drawer-continue]' ? {} : null) } });
  }
  assert.equal(drawer.classList.contains('active'), false);
  assert.equal(historyCalls[historyCalls.length - 1][0], 'pop');

  // Re-open -> swipe down on handle -> closes via pop
  drawer.open();
  for (const fn of elementListeners.get('touchstart') || []) {
    fn({
      touches: [{ clientX: 180, clientY: 120 }],
      target: { closest: (sel) => (sel.includes('.yarn-cart-drawer__handle') ? {} : null) },
    });
  }
  for (const fn of elementListeners.get('touchend') || []) {
    fn({ changedTouches: [{ clientX: 185, clientY: 240 }] });
  }
  assert.equal(drawer.classList.contains('active'), false);
  assert.equal(historyCalls[historyCalls.length - 1][0], 'pop');

  // Re-open -> bfcache pageshow -> closes via discard (never history.back())
  drawer.open();
  for (const fn of windowListeners.get('pageshow') || []) fn({ persisted: true });
  assert.equal(drawer.classList.contains('active'), false);
  assert.equal(historyCalls[historyCalls.length - 1][0], 'discard');
});

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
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
    _set: set,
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
            const isEmpty = /\bis-empty\b/.test(m[1]);
            return { classList: makeClassList(isEmpty ? ['is-empty'] : []) };
          }
          if (selector === '#CartDrawer') {
            const m = str.match(/<div[^>]*id="CartDrawer"[^>]*>([\s\S]*?)<\/div>/);
            return m ? { innerHTML: m[1] } : null;
          }
          return null;
        },
      };
    }
  };
}

function loadCartDrawerSandbox({ pathname = '/zh/products/mvp-yarn-18', fetchImpl, initialBubble = '<span class="svg-wrapper">ICON</span>', initialDrawer = '<div class="drawer__inner">OLD</div>', initialEmpty = false } = {}) {
  const cartDrawerJs = fs.readFileSync('assets/cart-drawer.js', 'utf8');
  const defined = new Map();
  const windowListeners = new Map();
  const subscribers = new Map();
  const bubble = { innerHTML: initialBubble, setAttribute() {}, addEventListener() {} };
  const drawerTarget = { innerHTML: initialDrawer };
  const innerEl = { classList: makeClassList(initialEmpty ? ['is-empty'] : []) };
  const overlayEl = { addEventListener() {} };
  const snapshots = [];
  const restores = [];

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
  }
  class FakeCartItems {}

  const sandbox = {
    HTMLElement: FakeHTMLElement,
    CartItems: FakeCartItems,
    AbortController,
    DOMParser: createFakeDOMParser(),
    customElements: { define: (name, cls) => defined.set(name, cls) },
    fetch: fetchImpl,
    setTimeout: (fn) => { fn(); return 1; },
    clearTimeout() {},
    trapFocus() {},
    removeTrapFocus() {},
    onKeyUpEscape() {},
    PUB_SUB_EVENTS: { cartUpdate: 'cart-update' },
    subscribe: (event, cb) => {
      if (!subscribers.has(event)) subscribers.set(event, []);
      subscribers.get(event).push(cb);
      return () => {};
    },
    window: {
      location: { pathname },
      sessionStorage: { getItem: () => null },
      matchMedia: () => ({ matches: true }),
      requestAnimationFrame: (fn) => { fn(); return 1; },
      cancelAnimationFrame() {},
      addEventListener: (type, fn) => {
        if (!windowListeners.has(type)) windowListeners.set(type, []);
        windowListeners.get(type).push(fn);
      },
      YarnCartUI: {
        snapshot: (el) => { snapshots.push(el); return { scrollTop: 42 }; },
        restore: (el, snap) => { restores.push({ el, snap }); },
      },
    },
    document: {
      activeElement: null,
      body: { classList: makeClassList() },
      head: { appendChild() {} },
      querySelector: (sel) => (sel === '#cart-icon-bubble' ? bubble : null),
      getElementById: (id) => {
        if (id === 'cart-icon-bubble') return bubble;
        if (id === 'CartDrawer') return drawerTarget;
        return null;
      },
    },
  };

  vm.runInNewContext(cartDrawerJs, sandbox, { filename: 'assets/cart-drawer.js' });
  const CartDrawer = defined.get('cart-drawer');
  const drawer = new CartDrawer();

  return {
    drawer,
    bubble,
    drawerTarget,
    innerEl,
    snapshots,
    restores,
    firePageshow(persisted = true) {
      for (const fn of windowListeners.get('pageshow') || []) fn({ persisted });
    },
    publishCartUpdate() {
      for (const fn of subscribers.get('cart-update') || []) fn({});
    },
  };
}

function flushMicrotasks() {
  return new Promise((resolve) => setImmediate(resolve));
}

test('refreshOnBfcache omits Accept: application/json, uses cache: no-store, and ignores non-section / empty payloads without rendering undefined', async () => {
  const calls = [];
  const payloads = [
    { product: { id: 15384833327417, title: 'Snowball' } },
    { 'cart-icon-bubble': null, 'cart-drawer': null },
    { 'cart-icon-bubble': '', 'cart-drawer': '' },
    { 'cart-icon-bubble': '<div class="no-match">oops</div>', 'cart-drawer': '<div>oops</div>' },
  ];
  let idx = 0;
  const ctx = loadCartDrawerSandbox({
    pathname: '/zh/products/mvp-yarn-18',
    fetchImpl: async (url, opts) => {
      calls.push({ url, opts });
      return { ok: true, json: async () => payloads[idx++] };
    },
  });

  for (let i = 0; i < payloads.length; i++) {
    ctx.firePageshow(true);
    await flushMicrotasks();
    assert.equal(ctx.bubble.innerHTML, '<span class="svg-wrapper">ICON</span>');
    assert.equal(ctx.drawerTarget.innerHTML, '<div class="drawer__inner">OLD</div>');
  }

  assert.equal(calls.length, payloads.length);
  for (const call of calls) {
    assert.equal(call.url, '/zh/products/mvp-yarn-18?sections=cart-icon-bubble,cart-drawer');
    assert.equal(call.opts.credentials, 'same-origin');
    assert.equal(call.opts.cache, 'no-store');
    assert.equal(call.opts.headers, undefined, 'must not send Accept: application/json on storefront page routes');
  }
});

test('refreshOnBfcache applies valid sections with YarnCartUI snapshot/restore and syncs is-empty state', async () => {
  const ctx = loadCartDrawerSandbox({
    initialEmpty: true,
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({
        'cart-icon-bubble': '<div id="shopify-section-cart-icon-bubble" class="shopify-section"><span class="svg-wrapper">NEW-2</span></div>',
        'cart-drawer': '<cart-drawer class="drawer"><div id="CartDrawer">FRESH-DRAWER</div></cart-drawer>',
      }),
    }),
  });

  ctx.firePageshow(true);
  await flushMicrotasks();

  assert.equal(ctx.bubble.innerHTML, '<span class="svg-wrapper">NEW-2</span>');
  assert.equal(ctx.drawerTarget.innerHTML, 'FRESH-DRAWER');
  assert.equal(ctx.drawer.classList.contains('is-empty'), false);
  assert.equal(ctx.innerEl.classList.contains('is-empty'), false);
  assert.equal(ctx.snapshots.length, 1);
  assert.equal(ctx.restores.length, 1);
});

test('in-flight bfcache refresh is aborted and ignored when renderContents, cartUpdate, or a newer pageshow runs', async () => {
  const deferreds = [];
  const signals = [];
  const ctx = loadCartDrawerSandbox({
    fetchImpl: (_url, opts) => {
      signals.push(opts.signal);
      return new Promise((resolve) => deferreds.push(resolve));
    },
  });

  // Case 1: consecutive pageshow aborts first request
  ctx.firePageshow(true);
  ctx.firePageshow(true);
  assert.equal(signals[0].aborted, true);
  assert.equal(signals[1].aborted, false);

  deferreds[0]({
    ok: true,
    json: async () => ({
      'cart-icon-bubble': '<div class="shopify-section">STALE-1</div>',
    }),
  });
  await flushMicrotasks();
  assert.equal(ctx.bubble.innerHTML, '<span class="svg-wrapper">ICON</span>');

  // Case 2: cartUpdate aborts second request before it resolves
  ctx.publishCartUpdate();
  assert.equal(signals[1].aborted, true);
  deferreds[1]({
    ok: true,
    json: async () => ({
      'cart-icon-bubble': '<div class="shopify-section">STALE-2</div>',
    }),
  });
  await flushMicrotasks();
  assert.equal(ctx.bubble.innerHTML, '<span class="svg-wrapper">ICON</span>');

  // Case 3: renderContents aborts third request before it resolves
  ctx.firePageshow(true);
  assert.equal(signals[2].aborted, false);
  ctx.drawer.renderContents({
    id: 1,
    sections: {
      'cart-icon-bubble': '<div class="shopify-section">FRESH-ADD</div>',
      'cart-drawer': '<cart-drawer><div id="CartDrawer">ADDED</div></cart-drawer>',
    },
  });
  assert.equal(signals[2].aborted, true);
  assert.equal(ctx.bubble.innerHTML, 'FRESH-ADD');

  deferreds[2]({
    ok: true,
    json: async () => ({
      'cart-icon-bubble': '<div class="shopify-section">STALE-3</div>',
    }),
  });
  await flushMicrotasks();
  assert.equal(ctx.bubble.innerHTML, 'FRESH-ADD');
});

test('yarn-kit-buy refreshDrawerSections omits Accept: application/json, ignores page JSON, and uses syncSections when valid', async () => {
  const code = fs.readFileSync('assets/yarn-kit-buy.js', 'utf8');
  const calls = [];
  let nextResponse = { page: { id: 1, handle: 'scarf-kit' } };
  let synced = null;
  let rendered = null;
  const drawerClasses = makeClassList(['is-empty']);
  const drawer = {
    classList: drawerClasses,
    getSectionsToRender: () => [{ id: 'cart-drawer' }, { id: 'cart-icon-bubble' }],
    syncSections(sections) { synced = sections; },
    renderContents(state) { rendered = state; },
  };

  let DefinedClass;
  const sandbox = {
    HTMLElement: class {},
    customElements: {
      get: () => null,
      define: (_n, cls) => { DefinedClass = cls; },
    },
    window: { location: { pathname: '/zh/pages/kits/scarf-kit' } },
    document: { querySelector: () => drawer },
    fetch: async (url, opts) => {
      calls.push({ url, opts });
      return { ok: true, json: async () => nextResponse };
    },
  };
  vm.runInNewContext(code, sandbox, { filename: 'assets/yarn-kit-buy.js' });
  const kitPage = new DefinedClass();

  // Hijacked { page } payload must not mutate drawer or remove is-empty
  await kitPage.refreshDrawerSections(drawer);
  assert.equal(calls[0].url, '/zh/pages/kits/scarf-kit?sections=cart-drawer%2Ccart-icon-bubble');
  assert.equal(calls[0].opts.headers, undefined);
  assert.equal(calls[0].opts.cache, 'no-store');
  assert.equal(synced, null);
  assert.equal(rendered, null);
  assert.equal(drawerClasses.contains('is-empty'), true);

  // Valid sections payload syncs via syncSections without forcing drawer open
  nextResponse = {
    'cart-drawer': '<cart-drawer class="is-empty"><div id="CartDrawer">EMPTY</div></cart-drawer>',
    'cart-icon-bubble': '<div class="shopify-section">BUBBLE</div>',
  };
  await kitPage.refreshDrawerSections(drawer);
  assert.deepEqual(synced, nextResponse);
  assert.equal(rendered, null);
});

test('static guardrail: no storefront page ?sections= fetch sends Accept: application/json', () => {
  const assetsDir = path.join(process.cwd(), 'assets');
  for (const file of fs.readdirSync(assetsDir)) {
    if (!file.endsWith('.js') || file === 'standard-actions-override.js') continue;
    const src = fs.readFileSync(path.join(assetsDir, file), 'utf8');
    const regex = /fetch\([^)]*\?sections=[^)]*\)\s*|\bfetch\([\s\S]{0,240}\?sections=[\s\S]{0,240}\)/g;
    for (const match of src.matchAll(regex)) {
      assert.doesNotMatch(
        match[0],
        /Accept['"]?\s*:\s*['"]application\/json['"]/i,
        `${file} must not send Accept: application/json with ?sections= on storefront page routes`
      );
    }
  }
});

test('cart drawer scrollbar sits in outer 1.5rem gutter and removes dark Dawn ::-webkit-scrollbar overlay', () => {
  const componentDrawerCss = fs.readFileSync('assets/component-cart-drawer.css', 'utf8');
  const yarnCartCss = fs.readFileSync('assets/yarn-cart.css', 'utf8');
  assert.doesNotMatch(componentDrawerCss, /cart-drawer-items::-webkit-scrollbar/);
  assert.match(yarnCartCss, /\.cart-drawer cart-drawer-items, \.cart-drawer \.drawer__inner\s*\{\s*overflow-x:\s*clip;/);
  assert.match(
    yarnCartCss,
    /\.cart-drawer cart-drawer-items:not\(\.is-empty\)\s*\{\s*margin-inline:\s*-1\.5rem;\s*padding-inline:\s*1\.5rem;\s*scrollbar-width:\s*thin;\s*scrollbar-color:\s*var\(--yarn-scrollbar-thumb\)\s*transparent;\s*\}/
  );
});

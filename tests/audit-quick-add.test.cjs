const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { Liquid } = require('liquidjs');

const read = (path) => fs.readFileSync(path, 'utf8');
const parseJsonc = (path) => JSON.parse(read(path).replace(/^\/\*[\s\S]*?\*\/\s*/, ''));

function createLiquidEngine() {
  const engine = new Liquid({ root: ['snippets'], extname: '.liquid' });
  engine.registerFilter('inline_asset_content', () => '<svg/>');
  engine.registerFilter('image_url', (img, ...args) => {
    const src = typeof img === 'string' ? img : (img && img.src) || '//hitoami.com/cdn/shop/files/sample.jpg';
    const w = args.find((a) => Array.isArray(a) && a[0] === 'width');
    return w ? `${src}?width=${w[1]}` : src;
  });
  engine.registerFilter('money', (v) => `¥${Math.round(Number(v) / 100)}`);
  engine.registerFilter('money_without_trailing_zeros', (v) => `¥${Math.round(Number(v) / 100)}`);
  engine.registerFilter('t', (k, ...args) => {
    const pairs = args.filter((a) => Array.isArray(a)).map(([n, val]) => `${n}=${val}`);
    return pairs.length ? `${k}(${pairs.join(',')})` : k;
  });
  return engine;
}

// Minimal DOM harness for running assets/yarn-card-actions.js behavior tests without external deps.
function createDomHarness({ fetchImpl, dataset = {} } = {}) {
  const docListeners = new Map();
  const winListeners = new Map();
  const timers = [];

  class FakeElement {
    constructor(tagName, attrs = {}) {
      this.tagName = tagName.toUpperCase();
      this.attributes = new Map();
      this.dataset = {};
      this.children = [];
      this.parentElement = null;
      this.hidden = false;
      this.disabled = false;
      this.checked = false;
      this.open = false;
      this.inert = false;
      this.scrollTop = 0;
      this.value = '';
      this.href = '';
      this.src = '';
      this.alt = '';
      this.type = '';
      this.style = {
        _props: new Map(),
        setProperty(k, v) { this._props.set(k, String(v)); },
        getPropertyValue(k) { return this._props.get(k) || ''; },
      };
      this.listeners = new Map();
      this._textContent = '';
      this._innerHTML = '';
      this.className = attrs.class || '';
      this.id = attrs.id || '';
      if (attrs.dataset) Object.assign(this.dataset, attrs.dataset);
      if (attrs.attrs) {
        for (const [k, v] of Object.entries(attrs.attrs)) this.attributes.set(k, String(v));
      }
    }
    get textContent() {
      if (this.children.length) return this.children.map((c) => c.textContent).join('');
      return this._textContent;
    }
    set textContent(v) {
      this.children = [];
      this._textContent = String(v ?? '');
    }
    get innerHTML() {
      return this._innerHTML;
    }
    set innerHTML(v) {
      this._innerHTML = String(v ?? '');
      this.children = [];
      this._textContent = '';
    }
    get classList() {
      const classes = () => new Set(this.className.split(/\s+/).filter(Boolean));
      return {
        contains: (c) => classes().has(c),
        add: (...cs) => { const s = classes(); cs.forEach((c) => s.add(c)); this.className = [...s].join(' '); },
        remove: (...cs) => { const s = classes(); cs.forEach((c) => s.delete(c)); this.className = [...s].join(' '); },
        toggle: (c, force) => {
          const s = classes();
          const shouldAdd = force === undefined ? !s.has(c) : Boolean(force);
          if (shouldAdd) s.add(c); else s.delete(c);
          this.className = [...s].join(' ');
          return shouldAdd;
        },
      };
    }
    setAttribute(k, v) { this.attributes.set(k, String(v)); }
    getAttribute(k) { return this.attributes.has(k) ? this.attributes.get(k) : null; }
    removeAttribute(k) { this.attributes.delete(k); }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(fn);
    }
    dispatch(type, event = {}) {
      (this.listeners.get(type) || []).forEach((fn) => fn(event));
    }
    appendChild(child) {
      child.parentElement = this;
      this.children.push(child);
      return child;
    }
    append(...nodes) {
      nodes.forEach((n) => this.appendChild(n));
    }
    remove() {
      if (!this.parentElement) return;
      const idx = this.parentElement.children.indexOf(this);
      if (idx >= 0) this.parentElement.children.splice(idx, 1);
      this.parentElement = null;
    }
    insertAdjacentElement(position, el) {
      if (position === 'afterbegin') {
        el.parentElement = this;
        this.children.unshift(el);
      } else if (position === 'beforeend') {
        this.appendChild(el);
      } else if (position === 'afterend' && this.parentElement) {
        const siblings = this.parentElement.children;
        const idx = siblings.indexOf(this);
        el.parentElement = this.parentElement;
        siblings.splice(idx + 1, 0, el);
      }
      return el;
    }
    matches(selector) {
      return selector.split(',').map((s) => s.trim()).some((part) => {
        if (part.startsWith('.')) return this.classList.contains(part.slice(1));
        if (part.startsWith('#')) return this.id === part.slice(1);
        const attrMatch = part.match(/^\[([^=\]]+)(?:="([^"]*)")?\]$/);
        if (attrMatch) {
          const [, attr, val] = attrMatch;
          const camel = attr.startsWith('data-')
            ? attr.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase())
            : null;
          const has = this.attributes.has(attr) || (camel && camel in this.dataset);
          if (!has) return false;
          if (val === undefined) return true;
          return (this.attributes.get(attr) ?? this.dataset[camel]) === val;
        }
        return this.tagName === part.toUpperCase();
      });
    }
    closest(selector) {
      let cur = this;
      while (cur) {
        if (cur.matches(selector)) return cur;
        cur = cur.parentElement;
      }
      return null;
    }
    querySelectorAll(selector) {
      const out = [];
      const walk = (node) => {
        for (const ch of node.children) {
          if (ch.matches(selector)) out.push(ch);
          walk(ch);
        }
      };
      walk(this);
      return out;
    }
    querySelector(selector) {
      return this.querySelectorAll(selector)[0] || null;
    }
    getClientRects() { return []; }
    focus() {}
    showModal() { this.open = true; this.showModalCalled = true; }
    close() { this.open = false; this.dispatch('close'); }
  }

  const body = new FakeElement('body');
  const dialog = new FakeElement('dialog', {
    id: 'YarnQuickAddDialog',
    class: 'yx-quick-add',
    dataset: {
      moneyFormat: '¥{{amount_no_decimals}}',
      addLabel: 'Add to cart',
      addingLabel: 'Adding...',
      addedLabel: 'Added',
      soldOutLabel: 'Sold out',
      notOnSaleLabel: 'Not yet on sale',
      qtyLabel: 'Quantity',
      qtyDec: 'Decrease quantity for __TITLE__',
      qtyInc: 'Increase quantity for __TITLE__',
      optionColon: ': ',
      loadingLabel: 'Loading options...',
      loadErrorLabel: 'Could not load',
      cartErrorLabel: 'Could not add to cart.',
      viewDetailsLabel: 'View details',
      kitChooseLabel: 'Choose colorway',
      kitBallsTemplate: '__N__ balls',
      kitAddTemplate: 'Add __N__ balls',
      kitNote: '',
      kitOosTag: 'Sold out',
      kitLimitTemplate: '[name]: [in_cart]/[need]',
      ...dataset,
    },
  });
  const sheet = new FakeElement('div', { class: 'yx-quick-add__sheet', attrs: { 'data-qa-sheet': '' } });
  const head = new FakeElement('div', { class: 'yx-quick-add__head' });
  const thumb = new FakeElement('div', { class: 'yx-quick-add__thumb', attrs: { 'data-qa-thumb': '' } });
  const title = new FakeElement('h2', { id: 'YarnQuickAddTitle', class: 'yx-quick-add__title', attrs: { 'data-qa-title': '' } });
  const price = new FakeElement('span', { class: 'yx-quick-add__price', attrs: { 'data-qa-price': '' } });
  const was = new FakeElement('s', { class: 'yx-quick-add__was', attrs: { 'data-qa-was': '' } });
  was.hidden = true;
  const qaBody = new FakeElement('div', { class: 'yx-quick-add__body', attrs: { 'data-qa-body': '' } });
  const note = new FakeElement('p', { class: 'yx-quick-add__note', attrs: { 'data-qa-note': '' } });
  note.hidden = true;
  const error = new FakeElement('p', { class: 'yx-quick-add__error', attrs: { 'data-qa-error': '', role: 'alert' } });
  error.hidden = true;
  const caretTpl = new FakeElement('span', { attrs: { 'data-qa-caret-tpl': '' } });
  caretTpl.hidden = true;
  caretTpl.innerHTML = '<svg/>';
  const foot = new FakeElement('div', { class: 'yx-quick-add__foot' });
  const buyRow = new FakeElement('div', { class: 'yx-quick-add__buy-row' });
  const qtyWrap = new FakeElement('div', { class: 'yx-card-buy__qty', attrs: { 'data-qa-qty': '' } });
  qtyWrap.hidden = true;
  const qtyDec = new FakeElement('button', { attrs: { 'data-qa-qty-dec': '' } });
  qtyDec.disabled = true;
  const qtyInput = new FakeElement('input', { attrs: { 'data-qa-qty-input': '' } });
  qtyInput.value = '1';
  qtyInput.disabled = true;
  const qtyInc = new FakeElement('button', { attrs: { 'data-qa-qty-inc': '' } });
  qtyInc.disabled = true;
  qtyWrap.append(qtyDec, qtyInput, qtyInc);
  const submit = new FakeElement('button', { class: 'yx-quick-add__submit', attrs: { 'data-qa-submit': '' } });
  const submitLabel = new FakeElement('span', { attrs: { 'data-qa-submit-label': '' } });
  const submitTotal = new FakeElement('span', { class: 'yx-quick-add__submit-total', attrs: { 'data-qa-submit-total': '' } });
  submitTotal.hidden = true;
  submit.append(submitLabel, submitTotal);
  buyRow.append(qtyWrap, submit);
  const details = new FakeElement('a', { class: 'yx-quick-add__details', attrs: { 'data-qa-details': '' } });
  foot.append(buyRow, details);
  head.append(thumb, title, price, was);
  sheet.append(head, qaBody, note, error, foot);
  dialog.append(caretTpl, sheet);
  body.appendChild(dialog);

  class FakeDOMParser {
    parseFromString(html) {
      const decode = (s) => String(s || '')
        .replace(/&quot;/g, '"')
        .replace(/&#39;|&apos;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&');
      const root = new FakeElement('div');
      const jsonMatch = String(html || '').match(/<script[^>]*data-qa-product-json[^>]*>([\s\S]*?)<\/script>/i);
      if (jsonMatch) {
        const scriptEl = new FakeElement('script', { attrs: { 'data-qa-product-json': '' } });
        scriptEl.textContent = jsonMatch[1];
        root.appendChild(scriptEl);
      }
      const metaRe = /<span\b([^>]*data-qa-opt-meta=[^>]*)>/gi;
      let m;
      while ((m = metaRe.exec(String(html || '')))) {
        const span = new FakeElement('span');
        const attrRe = /([a-z0-9-]+)="([^"]*)"/gi;
        let am;
        while ((am = attrRe.exec(m[1]))) {
          span.setAttribute(am[1], decode(am[2]));
        }
        root.appendChild(span);
      }
      return root;
    }
  }

  const document = {
    readyState: 'complete',
    body,
    createElement: (tag) => new FakeElement(tag),
    createDocumentFragment: () => new FakeElement('fragment'),
    getElementById: (id) => (id === 'YarnQuickAddDialog' ? dialog : body.querySelector(`#${id}`)),
    querySelector: (sel) => body.querySelector(sel),
    querySelectorAll: (sel) => body.querySelectorAll(sel),
    contains: (el) => {
      let cur = el;
      while (cur) {
        if (cur === body) return true;
        cur = cur.parentElement;
      }
      return false;
    },
    addEventListener: (type, fn) => {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
  };

  const lockCalls = [];
  const window = {
    Shopify: { routes: { root: '/' } },
    location: { origin: 'https://hitoami.com', pathname: '/collections/yarn', assign: () => {} },
    matchMedia: () => ({ matches: true }),
    YarnScrollLock: {
      lock: (k) => lockCalls.push(['lock', k]),
      unlock: (k) => lockCalls.push(['unlock', k]),
    },
    addEventListener: (type, fn) => {
      if (!winListeners.has(type)) winListeners.set(type, []);
      winListeners.get(type).push(fn);
    },
  };

  const sandbox = {
    window,
    document,
    DOMParser: FakeDOMParser,
    URL,
    AbortController,
    fetch: fetchImpl || (async () => ({ ok: true, status: 200, json: async () => ({}) })),
    requestAnimationFrame: (cb) => cb(),
    setTimeout: (fn, ms) => {
      const entry = { fn, ms, cleared: false };
      timers.push(entry);
      return entry;
    },
    clearTimeout: (entry) => { if (entry) entry.cleared = true; },
    module: { exports: {} },
    exports: {},
  };

  vm.runInNewContext(read('assets/yarn-card-actions.js'), sandbox);
  const coreExports = sandbox.module.exports;
  sandbox.module = { exports: {} };
  vm.runInNewContext(read('assets/yarn-quick-add-sheet.js'), sandbox);
  sandbox.module.exports = { ...coreExports, ...sandbox.module.exports };

  return {
    FakeElement,
    body,
    dialog,
    els: { thumb, title, price, was, qaBody, note, error, foot, qtyWrap, qtyDec, qtyInput, qtyInc, submit, submitLabel, submitTotal, details },
    lockCalls,
    timers,
    exports: sandbox.module.exports,
    click(target) {
      const event = { target, button: 0, preventDefault() {} };
      (docListeners.get('click') || []).forEach((fn) => fn(event));
      if (target && dialog.contains?.(target) || target?.closest?.('#YarnQuickAddDialog')) {
        dialog.dispatch('click', event);
      }
    },
    firePageshow(persisted = true) {
      (winListeners.get('pageshow') || []).forEach((fn) => fn({ persisted }));
    },
  };
}

test('[QA-1] Quick-Add sheet pins header and footer, scrolls only body with overscroll contain, clamps mobile title to 2 lines, and exposes modal semantics', () => {
  const css = read('assets/yarn-cards.css');
  const liquid = read('snippets/yarn-card-quick-add.liquid');
  const js = `${read('assets/yarn-card-actions.js')}\n${read('assets/yarn-quick-add-sheet.js')}`;

  // Native <dialog> modal accessibility + showModal()
  assert.match(liquid, /<dialog[\s\S]*?id="YarnQuickAddDialog"[\s\S]*?aria-modal="true"/);
  assert.match(js, /els\.dialog\.showModal\(\)/);

  // Dialog frame & sheet flex column with overflow hidden (never whole-sheet scrolling)
  const dialogRule = css.match(/\.yx-quick-add\s*\{([^}]*)\}/)?.[1] || '';
  assert.match(dialogRule, /overflow:\s*hidden;/);
  assert.match(dialogRule, /overscroll-behavior:\s*contain;/);
  assert.match(css, /\.yx-quick-add\[open\]\s*\{[^}]*display:\s*flex;[^}]*flex-direction:\s*column;/);

  const sheetRule = css.match(/\.yx-quick-add__sheet\s*\{([^}]*)\}/)?.[1] || '';
  assert.match(sheetRule, /display:\s*flex;/);
  assert.match(sheetRule, /flex-direction:\s*column;/);
  assert.match(sheetRule, /overflow:\s*hidden;/);
  assert.doesNotMatch(sheetRule, /overflow-y:\s*auto/);

  // Header & footer stay flex: none; footer has subtle top border + safe-area bottom padding
  const headRule = css.match(/\.yx-quick-add__head\s*\{([^}]*)\}/)?.[1] || '';
  assert.match(headRule, /flex:\s*none;/);

  const footRule = css.match(/\.yx-quick-add__foot\s*\{([^}]*)\}/)?.[1] || '';
  assert.match(footRule, /flex:\s*none;/);
  assert.match(footRule, /border-top:\s*1px solid var\(--yarn-border-subtle\);/);
  assert.match(footRule, /calc\(16px \+ env\(safe-area-inset-bottom,\s*0px\)\)/);

  // Body is the sole scrollable flex child with overscroll-behavior: contain
  const bodyRule = css.match(/\.yx-quick-add__body\s*\{([^}]*)\}/)?.[1] || '';
  assert.match(bodyRule, /flex:\s*1 1 auto;/);
  assert.match(bodyRule, /min-height:\s*0;/);
  assert.match(bodyRule, /overflow-y:\s*auto;/);
  assert.match(bodyRule, /overscroll-behavior:\s*contain;/);

  // Desktop title has no line-clamp regression; mobile <=749px clamps title to 2 lines
  const desktopTitleRule = css.match(/\.yx-quick-add__title\s*\{([^}]*)\}/)?.[1] || '';
  assert.match(desktopTitleRule, /font-family:\s*var\(--yarn-body\)/);
  assert.doesNotMatch(desktopTitleRule, /-webkit-line-clamp/);

  const mobileQuickAddBlock = css.slice(css.lastIndexOf('@media (max-width: 749px)'));
  assert.match(
    mobileQuickAddBlock,
    /\.yx-quick-add__title\s*\{[^}]*display:\s*-webkit-box;[^}]*-webkit-line-clamp:\s*2;[^}]*-webkit-box-orient:\s*vertical;[^}]*overflow:\s*hidden;/,
  );
  assert.match(mobileQuickAddBlock, /\.yx-quick-add__foot\s*\{[^}]*calc\(16px \+ env\(safe-area-inset-bottom,\s*0px\)\)/);

  // Cross-slice guard (#7): .yx-project-picks selector specificity must remain untouched
  assert.match(css, /^\.yx-project-picks\s*\{\s*display:\s*grid;/m);
});

test('[QA-3] qty stepper aria-labels interpolate product title cleanly across ja/zh/en and fall back when title is empty', async () => {
  const liquid = read('snippets/yarn-card-quick-add.liquid');
  assert.doesNotMatch(liquid, /quantity\.(?:decrease|increase)'\s*\|\s*t:\s*product:\s*''/);
  assert.match(liquid, /data-qty-dec="\{\{\s*'products\.product\.quantity\.decrease'\s*\|\s*t:\s*product:\s*'__TITLE__'\s*\}\}"/);
  assert.match(liquid, /data-qty-inc="\{\{\s*'products\.product\.quantity\.increase'\s*\|\s*t:\s*product:\s*'__TITLE__'\s*\}\}"/);

  const ja = parseJsonc('locales/ja.json');
  const zh = parseJsonc('locales/zh-CN.json');
  const en = parseJsonc('locales/en.default.json');

  let resolveJsFetch;
  const harness = createDomHarness({
    fetchImpl: (url) => {
      if (String(url).includes('section_id=yarn-quick-add-data')) {
        return Promise.resolve({ ok: false, status: 404, text: async () => '' });
      }
      return new Promise((resolve) => { resolveJsFetch = resolve; });
    },
  });
  const { formatQtyActionLabel } = harness.exports;

  // Test all 3 real locale templates with title and with empty title
  const jaDec = ja.products.product.quantity.decrease.replace('{{ product }}', '__TITLE__');
  const zhDec = zh.products.product.quantity.decrease.replace('{{ product }}', '__TITLE__');
  const enInc = en.products.product.quantity.increase.replace('{{ product }}', '__TITLE__');

  assert.equal(formatQtyActionLabel(jaDec, '雪宝毛绒线', '-'), '雪宝毛绒线の数量を減らす');
  assert.equal(formatQtyActionLabel(zhDec, '雪宝毛绒线', '-'), '减少 雪宝毛绒线 的数量');
  assert.equal(formatQtyActionLabel(enInc, 'Snow Yarn', '+'), 'Increase quantity for Snow Yarn');

  assert.equal(formatQtyActionLabel(jaDec, '', '-'), '数量を減らす');
  assert.equal(formatQtyActionLabel(zhDec, '', '-'), '减少数量');
  assert.equal(formatQtyActionLabel(enInc, '', '+'), 'Increase quantity');
  for (const s of [formatQtyActionLabel(jaDec, '', '-'), formatQtyActionLabel(zhDec, '', '-'), formatQtyActionLabel(enInc, '', '+')]) {
    assert.doesNotMatch(s, /__TITLE__|^\s*の|\s{2,}|\bfor\s*$/i);
  }

  // Verify live rendering in openProductQuickAdd interpolates product.title onto static footer stepper
  const trigger = new harness.FakeElement('a', {
    dataset: { cardQuickAdd: 'snow-yarn', quickTitle: 'Snow Yarn', quickUrl: '/products/snow-yarn', quickPrice: '¥880' },
  });
  harness.body.appendChild(trigger);
  harness.click(trigger);
  await new Promise((r) => setImmediate(r));

  resolveJsFetch({
    ok: true,
    status: 200,
    json: async () => ({
      id: 42,
      handle: 'snow-yarn',
      title: 'Snow Yarn',
      price: 88000,
      compare_at_price: null,
      featured_image: '//hitoami.com/cdn/shop/files/snow.jpg?v=1',
      options: [{ name: 'Color', values: ['Ivory', 'Sage'] }],
      variants: [
        { id: 101, option1: 'Ivory', price: 88000, compare_at_price: null, available: true },
        { id: 102, option1: 'Sage', price: 88000, compare_at_price: null, available: true },
      ],
    }),
  });
  await new Promise((r) => setImmediate(r));

  const qtyButtons = harness.els.foot.querySelector('.yx-card-buy__qty').querySelectorAll('button');
  assert.equal(qtyButtons.length, 2);
  assert.equal(qtyButtons[0].getAttribute('aria-label'), 'Decrease quantity for Snow Yarn');
  assert.equal(qtyButtons[1].getAttribute('aria-label'), 'Increase quantity for Snow Yarn');
  assert.equal(harness.els.qaBody.querySelector('.yx-card-buy__qty'), null, 'stepper lives statically in footer, not rebuilt in body');
});

test('[QA-4] touch targets meet 44px (--yarn-touch) with PDP-parity circular swatches, fold toggle, OOS pill, and unclipped row-card cart hit area', () => {
  const css = read('assets/yarn-cards.css');
  const pdpPicker = read('snippets/product-variant-picker.liquid');
  const harness = createDomHarness();

  const pillRule = css.match(/\.yx-quick-add__pill\s*\{([^}]*)\}/)?.[1] || '';
  assert.match(pillRule, /min-width:\s*var\(--yarn-touch\);/);
  assert.match(pillRule, /min-height:\s*var\(--yarn-touch\);/);

  const swatchCircleRule = css.match(/\.yx-quick-add__swatch-circle\s*\{([^}]*)\}/)?.[1] || '';
  assert.match(swatchCircleRule, /width:\s*var\(--yarn-touch\);/);
  assert.match(swatchCircleRule, /height:\s*var\(--yarn-touch\);/);

  const toggleRule = css.match(/\.yx-quick-add__swatches-toggle\s*\{([^}]*)\}/)?.[1] || '';
  assert.match(toggleRule, /min-height:\s*var\(--yarn-touch\);/);

  const oosSummaryRule = css.match(/\.yx-quick-add__oos-summary\s*\{([^}]*)\}/)?.[1] || '';
  assert.match(oosSummaryRule, /min-height:\s*var\(--yarn-touch\);/);
  assert.match(css, /\.yx-quick-add__oos-summary \.yx-quick-add__oos-caret \.icon-caret[\s\S]*?position:\s*static;/);

  const submitRule = css.match(/\.yx-quick-add__submit\s*\{([^}]*)\}/)?.[1] || '';
  assert.match(submitRule, /gap:\s*5px;/);
  assert.match(read('snippets/yarn-card-quick-add.liquid'), /data-qa-sheet\s+tabindex="-1"\s+autofocus/);

  const qtyBtnRule = css.match(/\.yx-card-buy__qty button\s*\{([^}]*)\}/)?.[1] || '';
  assert.match(qtyBtnRule, /width:\s*var\(--yarn-touch\);/);

  const footQtyRule = css.match(/\.yx-quick-add__foot \.yx-card-buy__qty\s*\{([^}]*)\}/)?.[1] || '';
  assert.match(footQtyRule, /width:\s*auto;/);
  assert.match(footQtyRule, /flex:\s*none;/);

  const detailsRule = css.match(/\.yx-quick-add__details\s*\{([^}]*)\}/)?.[1] || '';
  assert.match(detailsRule, /min-height:\s*var\(--yarn-touch\);/);

  const rowCartRule = css.match(/\.yx-product-card--row \.yx-card-cart--media\s*\{([^}]*)\}/)?.[1] || '';
  assert.match(rowCartRule, /right:\s*6px;/);
  assert.match(rowCartRule, /bottom:\s*6px;/);
  assert.match(css, /\.yx-product-card--row \.yx-card-cart--media::before\s*\{[^}]*inset:\s*-6px;/);

  // Fold thresholds stay strictly aligned with snippets/product-variant-picker.liquid (supersedes #7 deferral, user-approved)
  assert.match(pdpPicker, /assign swatch_fold_limit = 20/);
  assert.match(pdpPicker, /assign swatch_fold_limit = 10/);
  assert.equal(harness.exports.SWATCH_FOLD_LIMIT, 20);
  assert.equal(harness.exports.SWATCH_FOLD_OOS_LIMIT, 10);
});

test('[QA-5] initial price/was render immediately without blank flash, loading skeleton holds 160px height, and Shopify CDN thumbs force width=240', async () => {
  const engine = createLiquidEngine();
  const baseMulti = {
    id: 10,
    handle: 'mohair-cloud',
    title: '云朵马海毛',
    price: 78000,
    compare_at_price: 98000,
    available: true,
    url: '/products/mohair-cloud',
    featured_image: { src: '//hitoami.com/cdn/shop/files/mohair.jpg' },
    variants: [{ id: 301 }, { id: 302 }],
    selected_or_first_available_variant: { id: 301, compare_at_price: 98000 },
    metafields: { yarn: {} },
  };

  // Discounted multi-variant product emits both data-quick-price and data-quick-was
  const saleHtml = await engine.renderFile('yarn-card-cart', {
    cart_product: baseMulti,
    cart_url: '/products/mohair-cloud',
    placement: 'media',
  });
  assert.match(saleHtml, /data-quick-price="¥780"/);
  assert.match(saleHtml, /data-quick-was="¥980"/);

  // price_varies without target_variant: uses selected_or_first_available_variant's matched price/compare_at_price, not product min price
  const priceVariesDiscounted = {
    ...baseMulti,
    price: 53100,
    price_varies: true,
    compare_at_price: 90000,
    selected_or_first_available_variant: { id: 301, price: 55000, compare_at_price: 68000, available: true },
  };
  const pvDiscHtml = await engine.renderFile('yarn-card-cart', {
    cart_product: priceVariesDiscounted,
    cart_url: '/products/mohair-cloud',
    placement: 'media',
  });
  assert.match(pvDiscHtml, /data-quick-price="¥550"/);
  assert.match(pvDiscHtml, /data-quick-was="¥680"/);

  const priceVariesRegularSelected = {
    ...baseMulti,
    price: 53100,
    price_varies: true,
    compare_at_price: 90000,
    selected_or_first_available_variant: { id: 302, price: 55000, compare_at_price: null, available: true },
  };
  const pvRegHtml = await engine.renderFile('yarn-card-cart', {
    cart_product: priceVariesRegularSelected,
    cart_url: '/products/mohair-cloud',
    placement: 'media',
  });
  assert.match(pvRegHtml, /data-quick-price="¥550"/);
  assert.doesNotMatch(pvRegHtml, /data-quick-was=/, 'must not pair product-level compare_at_price with a non-discounted selected variant');

  // Non-discounted target_variant omits data-quick-was
  const regularHtml = await engine.renderFile('yarn-card-cart', {
    cart_product: baseMulti,
    cart_url: '/products/mohair-cloud',
    placement: 'media',
    target_variant: { id: 302, price: 88000, compare_at_price: null, available: true },
  });
  assert.match(regularHtml, /data-quick-price="¥880"/);
  assert.doesNotMatch(regularHtml, /data-quick-was=/);

  // Multi-colorway kit emits data-quick-price for the first ready colorway
  const makeCw = (name, id, qty, price, available) => ({
    name: { value: name },
    image: { value: { src: `//hitoami.com/cdn/shop/files/${id}.jpg` } },
    yarn_1: {
      value: {
        id, title: name, price, available,
        inventory_management: 'shopify', inventory_policy: 'deny', inventory_quantity: available ? 10 : 0,
        product: { title: '毛线' },
      },
    },
    qty_1: { value: qty },
    yarn_2: { value: null }, qty_2: { value: 0 },
    yarn_3: { value: null }, qty_3: { value: 0 },
  });
  const kitHtml = await engine.renderFile('yarn-kit-card-cart', {
    kit: {
      system: { id: '601', handle: 'scarf-kit', url: '/pages/kits/scarf-kit' },
      colorways: { value: [makeCw('售罄色', 901, 2, 50000, false), makeCw('燕麦色', 902, 2, 65000, true)] },
    },
    kit_state: 'ready',
    kit_title: '围巾材料包',
    kit_cover: { src: '//hitoami.com/cdn/shop/files/kit.jpg' },
  });
  assert.match(kitHtml, /data-quick-price="¥1300"/);

  // CSS loading skeleton reserves ~160px min-height
  const css = read('assets/yarn-cards.css');
  const loadingRule = css.match(/\.yx-quick-add__loading\s*\{([^}]*)\}/)?.[1] || '';
  assert.match(loadingRule, /min-height:\s*160px;/);

  // Runtime: price/was show BEFORE fetch finishes, and Shopify CDN URLs receive width=240
  let resolveFetch;
  const harness = createDomHarness({
    fetchImpl: (url) => {
      if (String(url).includes('section_id=yarn-quick-add-data')) {
        return new Promise((resolve) => { resolveFetch = resolve; });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({
          id: 10,
          handle: 'mohair-cloud',
          title: '云朵马海毛',
          price: 78000,
          compare_at_price: 98000,
          featured_image: 'https://cdn.shopify.com/s/files/1/0001/files/fullres.jpg?v=5',
          options: [{ name: '色号', values: ['01 奶油', '02 燕麦'] }],
          variants: [
            {
              id: 301,
              option1: '01 奶油',
              price: 78000,
              compare_at_price: 98000,
              available: true,
              featured_image: { src: 'https://cdn.shopify.com/s/files/1/0001/files/variant-fullres.jpg?v=7' },
            },
          ],
        }),
      });
    },
  });
  const { optimizeThumbUrl } = harness.exports;

  assert.equal(
    optimizeThumbUrl('https://cdn.shopify.com/s/files/1/0001/files/yarn.jpg?v=123'),
    'https://cdn.shopify.com/s/files/1/0001/files/yarn.jpg?v=123&width=240',
  );
  assert.equal(
    optimizeThumbUrl('//hitoami.com/cdn/shop/files/yarn.jpg?v=123'),
    '//hitoami.com/cdn/shop/files/yarn.jpg?v=123&width=240',
  );
  assert.equal(
    optimizeThumbUrl('//hitoami.com/cdn/shop/files/yarn.jpg?v=123&width=1600'),
    '//hitoami.com/cdn/shop/files/yarn.jpg?v=123&width=240',
  );
  assert.equal(
    optimizeThumbUrl('/cdn/shop/products/yarn.jpg?v=9'),
    '/cdn/shop/products/yarn.jpg?v=9&width=240',
  );
  assert.equal(optimizeThumbUrl('/img/local-fixture.jpg'), '/img/local-fixture.jpg');

  const trigger = new harness.FakeElement('a', {
    dataset: {
      cardQuickAdd: 'mohair-cloud',
      quickTitle: '云朵马海毛',
      quickUrl: '/products/mohair-cloud',
      quickImage: '//hitoami.com/cdn/shop/files/mohair.jpg?v=1',
      quickPrice: '¥780',
      quickWas: '¥980',
    },
  });
  harness.body.appendChild(trigger);
  harness.click(trigger);

  // Immediately visible before fetch resolves (stepper visible in disabled state to prevent width jump)
  assert.equal(harness.dialog.open, true);
  assert.equal(harness.els.price.textContent, '¥780');
  assert.equal(harness.els.was.textContent, '¥980');
  assert.equal(harness.els.was.hidden, false);
  assert.equal(harness.els.qtyWrap.hidden, false);
  assert.equal(harness.els.qtyDec.disabled, true);
  assert.equal(harness.els.qtyInc.disabled, true);
  assert.ok(harness.els.qaBody.querySelector('.yx-quick-add__loading'));
  assert.equal(harness.els.thumb.querySelector('img').src, '//hitoami.com/cdn/shop/files/mohair.jpg?v=1&width=240');

  // Section 404 falls back cleanly to .js and still applies width=240 to full-res variant URL
  resolveFetch({ ok: false, status: 404, text: async () => '' });
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));

  assert.equal(
    harness.els.thumb.querySelector('img').src,
    'https://cdn.shopify.com/s/files/1/0001/files/variant-fullres.jpg?v=7&width=240',
  );
});

test('[QA-6] single-variant quick-add failure renders visible inline card error + live region announcement without adding a global toast system', async () => {
  let nextResponse = { ok: false, status: 422, json: async () => ({ description: '在庫が不足しています' }) };
  const harness = createDomHarness({
    fetchImpl: async () => nextResponse,
  });

  // Card structure matching snippets/yarn-pick-card.liquid
  const card = new harness.FakeElement('div', { class: 'yx-product-card' });
  const media = new harness.FakeElement('div', { class: 'yx-product-card__media' });
  const cardBody = new harness.FakeElement('div', { class: 'yx-product-card__body' });
  const btn = new harness.FakeElement('button', {
    class: 'yx-card-cart yx-card-cart--media',
    dataset: { cardAdd: '991', state: 'idle', error: 'カートに追加できませんでした。' },
  });
  media.appendChild(btn);
  card.append(media, cardBody);
  harness.body.appendChild(card);

  // 1) Recoverable 422 failure -> visible inline error anchored inside cardBody (not clipped by media) + single live announcement via announce()
  harness.click(btn);
  await new Promise((r) => setImmediate(r));

  assert.equal(btn.dataset.state, 'error');
  const errEl = cardBody.querySelector('.yx-card-error');
  assert.ok(errEl, 'visible inline error element is inserted into card body');
  assert.equal(errEl.getAttribute('role'), null, 'must not duplicate screen-reader announcements alongside announce()');
  assert.equal(errEl.textContent, '在庫が不足しています');
  assert.equal(media.querySelector('.yx-card-error'), null, 'error must not sit inside overflow:hidden media container');

  const statusLive = harness.body.querySelector('[role="status"]');
  assert.ok(statusLive);
  assert.equal(statusLive.textContent, '在庫が不足しています');

  // 2) Uncertain 500 failure -> button locks uncertain and error persists until pageshow
  btn.dataset.state = 'idle';
  nextResponse = { ok: false, status: 500, json: async () => ({}) };
  harness.click(btn);
  await new Promise((r) => setImmediate(r));

  assert.equal(btn.dataset.state, 'uncertain');
  assert.equal(btn.getAttribute('aria-disabled'), 'true');
  const uncertainErr = cardBody.querySelector('.yx-card-error');
  assert.ok(uncertainErr);
  assert.equal(uncertainErr.textContent, 'カートに追加できませんでした。');

  // bfcache pageshow clears both uncertain lock and inline error
  harness.firePageshow(true);
  assert.equal(btn.dataset.state, 'idle');
  assert.equal(cardBody.querySelector('.yx-card-error'), null);

  // CSS styling uses tokens and no global toast system was added (#7 DEFER)
  const css = read('assets/yarn-cards.css');
  const js = read('assets/yarn-card-actions.js');
  const errCss = css.match(/\.yx-card-error\s*\{([^}]*)\}/)?.[1] || '';
  assert.match(errCss, /background:\s*var\(--yarn-tint-blush\);/);
  assert.match(errCss, /color:\s*var\(--yarn-action-strong\);/);
  assert.match(errCss, /font-size:\s*var\(--yarn-fs-12\);/);
  assert.doesNotMatch(js, /yx-toast|view-cart-toast/i);
});

test('[QA-7] kit colorway price uses --yarn-action, option colon is localized without hardcoded full-width colon, and dead data-qa-img is removed', async () => {
  const css = read('assets/yarn-cards.css');
  const liquid = read('snippets/yarn-card-quick-add.liquid');
  const js = `${read('assets/yarn-card-actions.js')}\n${read('assets/yarn-quick-add-sheet.js')}`;

  // .yx-quick-add__cw-price uses var(--yarn-action) instead of var(--yarn-accent)
  const cwPriceRule = css.match(/\.yx-quick-add__cw-price\s*\{([^}]*)\}/)?.[1] || '';
  assert.match(cwPriceRule, /color:\s*var\(--yarn-action\);/);
  assert.doesNotMatch(cwPriceRule, /var\(--yarn-accent\)/);

  // Localized option colon passed via Liquid dataset, zero hardcoded full-width colon in JS
  assert.match(liquid, /data-option-colon="\{\{\s*'yarn_project\.card_option_colon'\s*\|\s*t\s*\}\}"/);
  assert.doesNotMatch(js, /：/, 'JS must read localized data-option-colon rather than hardcoding full-width colon');

  // Dead data-qa-img query removed
  assert.doesNotMatch(js, /data-qa-img/);

  // Behavioral check: English locale renders ": " and Japanese locale renders "：" for both product & kit
  for (const [colon, expectedOpt, expectedKit] of [
    [': ', 'Color: ', 'Choose colorway: '],
    ['：', '色：', '配色を選ぶ：'],
  ]) {
    const harness = createDomHarness({
      dataset: { optionColon: colon, kitChooseLabel: colon === '：' ? '配色を選ぶ' : 'Choose colorway' },
      fetchImpl: async (url) => {
        if (String(url).includes('section_id=yarn-quick-add-data')) {
          return { ok: false, status: 404, text: async () => '' };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id: 77,
            handle: 'wool',
            title: 'Wool',
            price: 50000,
            options: [{ name: colon === '：' ? '色' : 'Color', values: ['A', 'B'] }],
            variants: [
              { id: 1, option1: 'A', price: 50000, available: true },
              { id: 2, option1: 'B', price: 50000, available: true },
            ],
          }),
        };
      },
    });

    const prodTrigger = new harness.FakeElement('a', {
      dataset: { cardQuickAdd: 'wool', quickTitle: 'Wool', quickUrl: '/products/wool' },
    });
    harness.body.appendChild(prodTrigger);
    harness.click(prodTrigger);
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));
    const prodLabelSpan = harness.els.qaBody.querySelector('.yx-quick-add__label').children[0];
    assert.equal(prodLabelSpan.textContent, expectedOpt);

    const kitTrigger = new harness.FakeElement('a', {
      dataset: {
        kitQuickAdd: '',
        kitHandle: 'bag',
        quickTitle: 'Bag Kit',
        quickUrl: '/pages/kits/bag',
        kitColorways: JSON.stringify([
          { name: 'Cream', ready: true, price: '¥1,200', balls: 3, image: '', items: [{ id: 1, quantity: 3 }] },
        ]),
      },
    });
    harness.body.appendChild(kitTrigger);
    harness.click(kitTrigger);
    const kitLabelSpan = harness.els.qaBody.querySelector('.yx-quick-add__label').children[0];
    assert.equal(kitLabelSpan.textContent, expectedKit);
    assert.equal(harness.els.qtyWrap.hidden, true, 'kit mode hides the product quantity stepper');
  }
});

function buildRichSectionHtml({
  id = 900,
  handle = 'mokochan',
  title = 'もこちゃん',
  price = 33000,
  options,
  variants,
  metaSpans = '',
}) {
  const payload = {
    id,
    handle,
    title,
    price,
    compare_at_price: null,
    available: variants.some((v) => v.available),
    variants_overflow: false,
    featured_image: '//hitoami.com/cdn/shop/files/moko-1.jpg?width=240',
    options,
    variants,
  };
  return `<div data-qa-payload>${metaSpans}<script type="application/json" data-qa-product-json>${JSON.stringify(payload)}</script></div>`;
}

test('[QA-8] sections/yarn-quick-add-data.liquid renders swatch images/colors, pluralized data-* labels, and escapes </script>', async () => {
  const engine = new Liquid({ root: ['sections', 'snippets'], extname: '.liquid' });
  engine.registerFilter('image_url', (img, ...args) => {
    const src = typeof img === 'string' ? img : (img && img.src) || '//hitoami.com/cdn/shop/files/sw.jpg';
    const w = args.find((a) => Array.isArray(a) && a[0] === 'width');
    return w ? `${src}?width=${w[1]}` : src;
  });
  engine.registerFilter('t', (k, ...args) => {
    const c = args.find((a) => Array.isArray(a) && a[0] === 'count');
    return c ? `${k}(count=${c[1]})` : k;
  });

  const makeOptVal = (val, available, swatch) => {
    const s = new String(val);
    s.available = available;
    s.swatch = swatch;
    return s;
  };
  const colorValues = Array.from({ length: 22 }, (_, i) =>
    makeOptVal(
      String(i + 1),
      i < 21,
      i === 0
        ? { image: { src: '//hitoami.com/cdn/shop/files/sw-1.jpg', presentation: { focal_point: '50% 40%' } } }
        : i === 1
          ? { color: { rgb: '240 230 210' } }
          : { image: { src: `//hitoami.com/cdn/shop/files/sw-${i + 1}.jpg`, presentation: {} } },
    )
  );
  const html = await engine.renderFile('yarn-quick-add-data', {
    product: {
      id: 501,
      handle: 'mokochan',
      title: 'Test </script> Yarn',
      price: 33000,
      compare_at_price: null,
      available: true,
      variants_count: 22,
      featured_image: { src: '//hitoami.com/cdn/shop/files/moko-1.jpg' },
      options_with_values: [
        { name: '色号', position: 1, values: colorValues },
        { name: '克重', position: 2, values: [makeOptVal('50g', true, null)] },
      ],
      variants: colorValues.map((v, i) => ({
        id: 1000 + i,
        option1: String(v),
        option2: '50g',
        option3: null,
        available: i < 21,
        price: 33000,
        compare_at_price: null,
        featured_image: { src: `//hitoami.com/cdn/shop/files/v-${i + 1}.jpg` },
      })),
    },
  });

  assert.doesNotMatch(html, /Test <\/script> Yarn/, 'closing script tag must be escaped inside JSON');
  assert.match(html, /data-qa-opt-meta="1"/);
  assert.match(html, /data-expand-label="yarn_pdp\.swatches_expand_all\(count=21\)"/);
  assert.match(html, /data-collapse-label="yarn_pdp\.swatches_collapse"/);
  assert.match(html, /data-oos-label="yarn_pdp\.oos_colors_toggle\(count=1\)"/);

  const harness = createDomHarness();
  const parsed = harness.exports.parseQuickAddSectionHtml(html);
  assert.ok(parsed);
  assert.equal(parsed.options[0].picker_type, 'swatch');
  assert.equal(parsed.options[0].values[0].swatch_bg, 'url("//hitoami.com/cdn/shop/files/sw-1.jpg?width=96")');
  assert.equal(parsed.options[0].values[0].swatch_focal_point, '50% 40%');
  assert.equal(parsed.options[0].values[1].swatch_bg, 'rgb(240 230 210)');
  assert.equal(parsed.options[1].hide_single, true);
});

test('[QA-9] rich section fetch renders circular swatches, 404 falls back to .js, and 500 does not double-fetch', async () => {
  const seenUrls = [];
  const harness = createDomHarness({
    fetchImpl: async (url) => {
      seenUrls.push(String(url));
      if (String(url).includes('server-err')) {
        return { ok: false, status: 500, text: async () => '' };
      }
      if (String(url).includes('mokochan') && String(url).includes('section_id=yarn-quick-add-data')) {
        return {
          ok: true,
          status: 200,
          text: async () => buildRichSectionHtml({
            options: [{
              position: 1,
              raw_name: '色号',
              picker_type: 'swatch',
              is_color: true,
              hide_single: false,
              values: [
                { value: '1', swatch_bg: 'url("//cdn/1.jpg?width=96")', swatch_focal_point: '' },
                { value: '2', swatch_bg: '', swatch_focal_point: '' },
              ],
            }],
            variants: [
              { id: 1, option1: '1', price: 33000, available: true, featured_image: { src: '//cdn/v1.jpg' } },
              { id: 2, option1: '2', price: 33000, available: true, featured_image: { src: '//cdn/v2.jpg' } },
            ],
            metaSpans: '<span hidden data-qa-opt-meta="1" data-opt-label="色号"></span>',
          }),
        };
      }
      return { ok: false, status: 404, text: async () => '' };
    },
  });

  const richTrigger = new harness.FakeElement('a', {
    dataset: { cardQuickAdd: 'mokochan', quickTitle: 'もこちゃん', quickUrl: '/products/mokochan' },
  });
  harness.body.appendChild(richTrigger);
  harness.click(richTrigger);
  await new Promise((r) => setImmediate(r));

  assert.equal(seenUrls.length, 1);
  assert.match(seenUrls[0], /\?section_id=yarn-quick-add-data$/);
  const swatches = harness.els.qaBody.querySelectorAll('.yx-quick-add__swatch-label');
  assert.equal(swatches.length, 2);
  assert.equal(swatches[0].querySelector('.swatch').style.getPropertyValue('--swatch--background'), 'url("//cdn/1.jpg?width=96")');
  assert.ok(swatches[1].querySelector('.swatch--unavailable'), 'missing swatch renders PDP empty swatch fallback');
  assert.equal(harness.els.qaBody.querySelectorAll('input').length, 2, 'uses native radio inputs');

  // 500 error must NOT fall back to a second .js request, and must hide stepper
  seenUrls.length = 0;
  const errTrigger = new harness.FakeElement('a', {
    dataset: { cardQuickAdd: 'server-err', quickTitle: 'Broken', quickUrl: '/products/server-err' },
  });
  harness.body.appendChild(errTrigger);
  harness.click(errTrigger);
  await new Promise((r) => setImmediate(r));
  assert.equal(seenUrls.length, 1, '500 must not trigger redundant fallback fetch');
  assert.equal(harness.els.error.hidden, false);
  assert.equal(harness.els.qtyWrap.hidden, true, 'load error hides stepper');
});

test('[QA-10] swatch folding matches PDP: 20 no-fold, 21 folds with toggle, all-OOS folds at 10, pre-selected >20 auto-expands', async () => {
  const makeColors = (count, availCount = count) => ({
    options: [{
      position: 1,
      raw_name: '色号',
      picker_type: 'swatch',
      is_color: true,
      hide_single: false,
      values: Array.from({ length: count }, (_, i) => ({
        value: String(i + 1),
        swatch_bg: `url("//cdn/${i + 1}.jpg?width=96")`,
        swatch_focal_point: '',
      })),
    }],
    variants: Array.from({ length: count }, (_, i) => ({
      id: 100 + i + 1,
      option1: String(i + 1),
      price: 33000,
      available: i < availCount,
      featured_image: { src: `//cdn/v-${i + 1}.jpg` },
    })),
    metaSpans: `<span hidden data-qa-opt-meta="1" data-opt-label="色号" data-expand-label="展开全部 ${count} 色" data-collapse-label="收起部分色号"></span>`,
  });

  const harness = createDomHarness({
    fetchImpl: async (url) => {
      const u = String(url);
      if (u.includes('yarn-20')) return { ok: true, status: 200, text: async () => buildRichSectionHtml({ id: 20, handle: 'yarn-20', ...makeColors(20, 20) }) };
      if (u.includes('yarn-21')) return { ok: true, status: 200, text: async () => buildRichSectionHtml({ id: 21, handle: 'yarn-21', ...makeColors(21, 21) }) };
      if (u.includes('yarn-oos-12')) return { ok: true, status: 200, text: async () => buildRichSectionHtml({ id: 12, handle: 'yarn-oos-12', ...makeColors(12, 0) }) };
      return { ok: false, status: 404, text: async () => '' };
    },
  });

  // 20 colors: no fold button
  const t20 = new harness.FakeElement('a', { dataset: { cardQuickAdd: 'yarn-20', quickTitle: '20 Colors' } });
  harness.body.appendChild(t20);
  harness.click(t20);
  await new Promise((r) => setImmediate(r));
  assert.equal(harness.els.qaBody.querySelector('[data-qa-swatch-toggle]'), null);

  // 21 colors: folds at 20, clicking toggle expands and collapses
  const t21 = new harness.FakeElement('a', { dataset: { cardQuickAdd: 'yarn-21', quickTitle: '21 Colors' } });
  harness.body.appendChild(t21);
  harness.click(t21);
  await new Promise((r) => setImmediate(r));
  const toggle21 = harness.els.qaBody.querySelector('[data-qa-swatch-toggle]');
  const extra21 = harness.els.qaBody.querySelector('.yx-quick-add__swatches-extra');
  assert.ok(toggle21 && extra21);
  assert.equal(extra21.hidden, true);
  assert.equal(toggle21.getAttribute('aria-expanded'), 'false');
  toggle21.dispatch('click');
  assert.equal(extra21.hidden, false);
  assert.equal(toggle21.getAttribute('aria-expanded'), 'true');
  toggle21.dispatch('click');
  assert.equal(extra21.hidden, true);

  // Pre-selected variant #21 auto-expands
  const t21Deep = new harness.FakeElement('a', { dataset: { cardQuickAdd: 'yarn-21', quickTitle: '21 Colors', quickVariant: '121' } });
  harness.body.appendChild(t21Deep);
  harness.click(t21Deep);
  await new Promise((r) => setImmediate(r));
  assert.equal(harness.els.qaBody.querySelector('.yx-quick-add__swatches-extra').hidden, false);
  assert.equal(harness.els.qaBody.querySelector('[data-qa-swatch-toggle]').getAttribute('aria-expanded'), 'true');

  // All-OOS 12 colors folds at 10
  const tOos = new harness.FakeElement('a', { dataset: { cardQuickAdd: 'yarn-oos-12', quickTitle: 'All OOS' } });
  harness.body.appendChild(tOos);
  harness.click(tOos);
  await new Promise((r) => setImmediate(r));
  const extraOos = harness.els.qaBody.querySelector('.yx-quick-add__swatches-extra');
  assert.ok(extraOos);
  assert.equal(extraOos.querySelectorAll('.yx-quick-add__swatch-label').length, 2, '12 all-OOS keeps 10 visible and 2 folded');
});

test('[QA-11] partial OOS groups into collapsible details, single-option OOS preview works, and multi-option snaps to available combo', async () => {
  const harness = createDomHarness({
    fetchImpl: async (url) => {
      const u = String(url);
      if (u.includes('split-yarn')) {
        return {
          ok: true,
          status: 200,
          text: async () => buildRichSectionHtml({
            id: 301,
            handle: 'split-yarn',
            options: [{
              position: 1,
              raw_name: '色号',
              picker_type: 'swatch',
              is_color: true,
              hide_single: false,
              values: [
                { value: '1', swatch_bg: 'url("//cdn/1.jpg?width=96")', swatch_focal_point: '' },
                { value: '2', swatch_bg: 'url("//cdn/2.jpg?width=96")', swatch_focal_point: '' },
              ],
            }],
            variants: [
              { id: 1, option1: '1', price: 33000, available: true, featured_image: { src: '//hitoami.com/cdn/shop/files/c1.jpg' } },
              { id: 2, option1: '2', price: 33000, available: false, featured_image: { src: '//hitoami.com/cdn/shop/files/c2.jpg' } },
            ],
            metaSpans: '<span hidden data-qa-opt-meta="1" data-opt-label="色号" data-oos-label="目前缺货（1 色）"></span>',
          }),
        };
      }
      if (u.includes('multi-opt')) {
        return {
          ok: true,
          status: 200,
          text: async () => buildRichSectionHtml({
            id: 302,
            handle: 'multi-opt',
            options: [
              {
                position: 1,
                raw_name: '色号',
                picker_type: 'swatch',
                is_color: true,
                hide_single: false,
                values: [
                  { value: 'Red', swatch_bg: 'rgb(200 50 50)', swatch_focal_point: '' },
                  { value: 'Blue', swatch_bg: 'rgb(50 90 200)', swatch_focal_point: '' },
                ],
              },
              {
                position: 2,
                raw_name: 'Weight',
                picker_type: 'button',
                is_color: false,
                hide_single: false,
                values: [{ value: '50g', swatch_bg: '', swatch_focal_point: '' }, { value: '100g', swatch_bg: '', swatch_focal_point: '' }],
              },
            ],
            variants: [
              { id: 11, option1: 'Red', option2: '50g', price: 33000, available: true, featured_image: { src: '//cdn/r50.jpg' } },
              { id: 12, option1: 'Blue', option2: '50g', price: 33000, available: false, featured_image: { src: '//cdn/b50.jpg' } },
              { id: 13, option1: 'Blue', option2: '100g', price: 55000, available: true, featured_image: { src: '//cdn/b100.jpg' } },
            ],
            metaSpans: '<span hidden data-qa-opt-meta="1" data-opt-label="色号"></span><span hidden data-qa-opt-meta="2" data-opt-label="Weight"></span>',
          }),
        };
      }
      return { ok: false, status: 404, text: async () => '' };
    },
  });

  // Single-option partial OOS: color 2 sits in <details data-qa-oos-group>; selecting it updates thumb, disables stepper & submit
  const tSplit = new harness.FakeElement('a', { dataset: { cardQuickAdd: 'split-yarn', quickTitle: 'Split Yarn' } });
  harness.body.appendChild(tSplit);
  harness.click(tSplit);
  await new Promise((r) => setImmediate(r));

  const oosGroup = harness.els.qaBody.querySelector('[data-qa-oos-group]');
  assert.ok(oosGroup);
  const oosRadio = oosGroup.querySelector('input');
  assert.equal(oosRadio.disabled, false, 'single-option OOS swatch stays selectable for color inspection');
  oosRadio.dispatch('change');

  assert.equal(harness.els.thumb.querySelector('img').src, '//hitoami.com/cdn/shop/files/c2.jpg?width=240');
  assert.equal(harness.els.submit.disabled, true);
  assert.equal(harness.els.submitLabel.textContent, 'Sold out');
  assert.equal(harness.els.qtyDec.disabled, true);
  assert.equal(harness.els.qtyInc.disabled, true);
  assert.equal(harness.els.qtyInput.disabled, true);

  // Multi-option: clicking Blue while 50g is selected snaps Weight to 100g (available)
  const tMulti = new harness.FakeElement('a', { dataset: { cardQuickAdd: 'multi-opt', quickTitle: 'Multi Opt' } });
  harness.body.appendChild(tMulti);
  harness.click(tMulti);
  await new Promise((r) => setImmediate(r));
  assert.equal(harness.els.qaBody.querySelector('[data-qa-oos-group]'), null, 'multi-option does not split OOS into details');
  const blueRadio = harness.els.qaBody.querySelectorAll('input')[1];
  blueRadio.dispatch('change');
  assert.equal(harness.els.submit.disabled, false);
  assert.equal(harness.els.price.textContent, '¥550');
});

test('[QA-12] stepper never duplicates across opens, locks during submit, respects uncertain lock, and pageshow clears productCache', async () => {
  let fetchCount = 0;
  let resolveCart;
  const harness = createDomHarness({
    fetchImpl: (url) => {
      const u = String(url);
      if (u.includes('cart/add.js')) {
        return new Promise((resolve) => { resolveCart = resolve; });
      }
      fetchCount += 1;
      return Promise.resolve({
        ok: true,
        status: 200,
        text: async () => buildRichSectionHtml({
          id: 401,
          handle: 'cache-yarn',
          options: [{
            position: 1,
            raw_name: 'Color',
            picker_type: 'swatch',
            is_color: true,
            hide_single: false,
            values: [
              { value: '1', swatch_bg: 'rgb(200 180 160)', swatch_focal_point: '' },
              { value: '2', swatch_bg: 'rgb(140 160 180)', swatch_focal_point: '' },
            ],
          }],
          variants: [
            { id: 1, option1: '1', price: 33000, available: true, featured_image: null },
            { id: 2, option1: '2', price: 33000, available: true, featured_image: null },
          ],
          metaSpans: '<span hidden data-qa-opt-meta="1" data-opt-label="Color"></span>',
        }),
      });
    },
  });

  const trigger = new harness.FakeElement('a', { dataset: { cardQuickAdd: 'cache-yarn', quickTitle: 'Cache Yarn' } });
  harness.body.appendChild(trigger);

  // Open twice -> only 1 stepper exists, cache prevents second fetch
  harness.click(trigger);
  await new Promise((r) => setImmediate(r));
  harness.dialog.close();
  harness.click(trigger);
  await new Promise((r) => setImmediate(r));
  assert.equal(harness.dialog.querySelectorAll('[data-qa-qty]').length, 1);
  assert.equal(fetchCount, 1);

  // Submitting locks stepper (inert + disabled)
  harness.click(harness.els.submit);
  assert.equal(harness.els.qtyWrap.inert, true);
  assert.equal(harness.els.qtyInput.disabled, true);
  assert.equal(harness.els.qtyInc.disabled, true);

  // Uncertain 500 failure keeps submit disabled even after clicking stepper +
  resolveCart({ ok: false, status: 500, json: async () => ({}) });
  await new Promise((r) => setImmediate(r));
  assert.equal(harness.els.submit.disabled, true);
  harness.click(harness.els.qtyInc);
  assert.equal(harness.els.submit.disabled, true, 'uncertain lock must stay disabled after stepper interaction');

  // pageshow (bfcache) clears productCache so next open re-fetches fresh inventory
  harness.firePageshow(true);
  harness.click(trigger);
  await new Promise((r) => setImmediate(r));
  assert.equal(fetchCount, 2, 'pageshow(persisted) clears productCache');
});

test('[QA-13] Quick-Add sheet is lazy-loaded on first click, keeps yarn-card-actions.js lean, and falls back to navigation on load error', async () => {
  const coreSrc = read('assets/yarn-card-actions.js');
  const sheetSrc = read('assets/yarn-quick-add-sheet.js');
  assert.ok(Buffer.byteLength(coreSrc, 'utf8') < 28 * 1024, `yarn-card-actions.js should stay <28KB raw after split (got ${Buffer.byteLength(coreSrc, 'utf8')})`);
  assert.match(read('snippets/yarn-card-quick-add.liquid'), /data-sheet-src="\{\{\s*'yarn-quick-add-sheet\.js'\s*\|\s*asset_url\s*\}\}"/);

  const appendedScripts = [];
  const docListeners = new Map();
  let assignedUrl = '';
  const dialog = {
    id: 'YarnQuickAddDialog',
    dataset: { sheetSrc: 'https://cdn.example/yarn-quick-add-sheet.js' },
  };
  const trigger = {
    dataset: { cardQuickAdd: 'lazy-yarn', quickUrl: '/products/lazy-yarn' },
    href: '/products/lazy-yarn',
    attrs: {},
    closest(sel) { return sel === '[data-card-quick-add]' ? this : null; },
    getAttribute(k) { return this.attrs[k] ?? null; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    removeAttribute(k) { delete this.attrs[k]; },
  };
  const win = {
    location: { assign(u) { assignedUrl = u; } },
    addEventListener() {},
    matchMedia: () => ({ matches: false }),
  };
  const doc = {
    readyState: 'complete',
    head: { appendChild(el) { appendedScripts.push(el); } },
    getElementById(id) { return id === 'YarnQuickAddDialog' ? dialog : null; },
    createElement(tag) { return { tagName: tag.toUpperCase() }; },
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
    querySelectorAll: () => [],
  };
  const sandbox = { window: win, document: doc, URL, AbortController, setTimeout, clearTimeout, module: { exports: {} }, exports: {} };
  vm.runInNewContext(coreSrc, sandbox);

  // First click injects script lazily (not loaded upfront) and deduplicates concurrent clicks
  const ev = { target: trigger, button: 0, preventDefault() {} };
  docListeners.get('click').forEach((fn) => fn(ev));
  docListeners.get('click').forEach((fn) => fn(ev));
  assert.equal(appendedScripts.length, 1);
  assert.equal(appendedScripts[0].src, 'https://cdn.example/yarn-quick-add-sheet.js');
  assert.equal(trigger.getAttribute('aria-busy'), 'true');

  // Simulate script load error -> falls back to product URL navigation and resets retry state
  appendedScripts[0].onerror();
  await new Promise((r) => setImmediate(r));
  assert.equal(assignedUrl, '/products/lazy-yarn');
  assert.equal(trigger.getAttribute('aria-busy'), null);

  // Second click retries script injection and invokes loaded sheet API
  let openedWith = null;
  docListeners.get('click').forEach((fn) => fn(ev));
  assert.equal(appendedScripts.length, 2);
  win.__YarnQuickAddSheet = {
    bindDialogEvents() {},
    openProductQuickAdd(t) { openedWith = t; },
  };
  appendedScripts[1].onload();
  await new Promise((r) => setImmediate(r));
  assert.equal(openedWith, trigger);
  assert.ok(sheetSrc.includes('window.__YarnQuickAddSheet'));
});

test('[QA-14] zero-price variant renders not-on-sale label instead of ¥0, hides compare price, blocks cart/add, and restores on switching back', async () => {
  const quickAddLiquid = read('snippets/yarn-card-quick-add.liquid');
  assert.match(quickAddLiquid, /data-not-on-sale-label="\{\{\s*'yarn_project\.kit_not_on_sale'\s*\|\s*t\s*\}\}"/);

  let cartPostCount = 0;
  const harness = createDomHarness({
    fetchImpl: (url) => {
      const u = String(url);
      if (u.includes('cart/add.js')) {
        cartPostCount += 1;
        return Promise.resolve({ ok: true, status: 200, json: async () => ({ sections: {} }) });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        text: async () => buildRichSectionHtml({
          id: 501,
          handle: 'unpriced-variant-yarn',
          options: [{
            position: 1,
            raw_name: 'Color',
            picker_type: 'swatch',
            is_color: true,
            hide_single: false,
            values: [
              { value: '1', swatch_bg: 'rgb(200 180 160)', swatch_focal_point: '' },
              { value: '2', swatch_bg: 'rgb(140 160 180)', swatch_focal_point: '' },
            ],
          }],
          variants: [
            { id: 11, option1: '1', price: 55000, compare_at_price: 70000, available: true, featured_image: null },
            { id: 12, option1: '2', price: 0, compare_at_price: 80000, available: true, featured_image: null },
          ],
          metaSpans: '<span hidden data-qa-opt-meta="1" data-opt-label="Color"></span>',
        }),
      });
    },
  });

  const trigger = new harness.FakeElement('a', {
    dataset: { cardQuickAdd: 'unpriced-variant-yarn', quickTitle: 'Unpriced Test Yarn' },
  });
  harness.body.appendChild(trigger);
  harness.click(trigger);
  await new Promise((r) => setImmediate(r));

  // Initial priced variant renders price + compare price and enables submit.
  const radios = harness.els.qaBody.querySelectorAll('input');
  assert.equal(radios.length, 2, 'zero-price variant must stay visible in swatches rather than disappearing');
  assert.equal(harness.els.price.textContent, '¥550');
  assert.equal(harness.els.was.hidden, false);
  assert.equal(harness.els.submit.disabled, false);

  // Switch to zero-price variant: show notOnSaleLabel, hide strikethrough price, disable submit & stepper, refuse POST.
  radios[1].dispatch('change');
  assert.equal(harness.els.price.textContent, 'Not yet on sale');
  assert.ok(!harness.els.price.textContent.includes('¥0'));
  assert.equal(harness.els.was.hidden, true);
  assert.equal(harness.els.submit.disabled, true);
  assert.equal(harness.els.submitLabel.textContent, 'Not yet on sale');
  assert.equal(harness.els.qtyDec.disabled, true);
  assert.equal(harness.els.qtyInc.disabled, true);
  assert.equal(harness.els.qtyInput.disabled, true);

  // Even if submit click is dispatched programmatically, submitQuickAdd must refuse POST /cart/add.js.
  harness.click(harness.els.submit);
  await new Promise((r) => setImmediate(r));
  assert.equal(cartPostCount, 0);

  // Switching back to priced variant restores normal state cleanly.
  radios[0].dispatch('change');
  assert.equal(harness.els.price.textContent, '¥550');
  assert.equal(harness.els.was.hidden, false);
  assert.equal(harness.els.submit.disabled, false);
  assert.equal(harness.els.submitLabel.textContent, 'Add to cart');
});

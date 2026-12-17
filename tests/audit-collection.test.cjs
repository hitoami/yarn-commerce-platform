const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const browse = require('../assets/yarn-collection-browse.js');
const catalog = require('../assets/yarn-all-catalog.js');

const read = (file) => fs.readFileSync(file, 'utf8');
const mobileBlock = (css) => {
  const start = css.indexOf('@media (max-width: 749px)');
  assert.notEqual(start, -1, 'expected @media (max-width: 749px) block');
  let depth = 0;
  let end = css.length;
  for (let i = css.indexOf('{', start); i < css.length; i += 1) {
    if (css[i] === '{') depth += 1;
    else if (css[i] === '}') {
      depth -= 1;
      if (depth === 0) { end = i + 1; break; }
    }
  }
  return css.slice(start, end);
};

function makeFakeElement(tag, attrs = {}) {
  const listeners = new Map();
  const classes = new Set();
  const attributes = new Map();
  const dataset = {};
  const el = {
    tagName: tag.toUpperCase(),
    id: attrs.id || '',
    hidden: Boolean(attrs.hidden),
    disabled: false,
    open: false,
    tabIndex: attrs.tabIndex ?? 0,
    textContent: attrs.textContent || '',
    innerHTML: '',
    scrollLeft: 0,
    scrollWidth: 0,
    clientWidth: 0,
    offsetWidth: 264,
    style: {},
    dataset,
    children: [],
    parentElement: null,
    focused: false,
    classList: {
      add: (...names) => names.forEach((n) => classes.add(n)),
      remove: (...names) => names.forEach((n) => classes.delete(n)),
      toggle: (name, force) => {
        const next = force === undefined ? !classes.has(name) : Boolean(force);
        if (next) classes.add(name);
        else classes.delete(name);
        return next;
      },
      contains: (name) => classes.has(name),
    },
    setAttribute(k, v) {
      attributes.set(k, String(v));
      if (k === 'id') el.id = String(v);
      if (k === 'tabindex') el.tabIndex = Number(v);
    },
    getAttribute(k) { return attributes.has(k) ? attributes.get(k) : null; },
    removeAttribute(k) { attributes.delete(k); },
    addEventListener(type, fn, opts) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
      if (opts?.signal) {
        opts.signal.addEventListener('abort', () => {
          const list = listeners.get(type) || [];
          const idx = list.indexOf(fn);
          if (idx !== -1) list.splice(idx, 1);
        }, { once: true });
      }
    },
    removeEventListener(type, fn) {
      const list = listeners.get(type) || [];
      const idx = list.indexOf(fn);
      if (idx !== -1) list.splice(idx, 1);
    },
    dispatchEvent(event) {
      const ev = {
        defaultPrevented: false,
        propagationStopped: false,
        target: el,
        preventDefault() { this.defaultPrevented = true; },
        stopPropagation() { this.propagationStopped = true; },
        ...event,
      };
      for (const fn of [...(listeners.get(ev.type) || [])]) fn(ev);
      return ev;
    },
    focus() { el.focused = true; },
    getBoundingClientRect() { return { top: 100, bottom: 144, left: 20, right: 160 }; },
    append(...nodes) {
      for (const n of nodes) {
        const idx = el.children.indexOf(n);
        if (idx !== -1) el.children.splice(idx, 1);
        el.children.push(n);
        if (n && typeof n === 'object') n.parentElement = el;
      }
    },
    replaceChildren(...nodes) {
      el.children = [];
      el.append(...nodes);
    },
    querySelector: () => null,
    querySelectorAll: () => [],
    closest: () => null,
    matches: () => false,
  };
  Object.assign(dataset, attrs.dataset || {});
  if (attrs.className) attrs.className.split(/\s+/).filter(Boolean).forEach((c) => classes.add(c));
  Object.entries(attrs.attributes || {}).forEach(([k, v]) => el.setAttribute(k, v));
  return el;
}

test('COL-1: scrim specificity beats base.css div:empty, mobile popovers include 44px close buttons, and overscroll-behavior is contained', () => {
  const filterCss = read('assets/yarn-filter-bar.css');
  const menusLiquid = read('snippets/yarn-filter-menus.liquid');
  const browseLiquid = read('sections/yarn-collection-browse.liquid');
  const allLiquid = read('snippets/yarn-all-catalog.liquid');

  assert.match(filterCss, /\.yfb__scrim:not\(\[hidden\]\)\s*\{\s*display:\s*block;\s*\}/);
  assert.match(filterCss, /\.yfb__scrim\[hidden\]\s*\{\s*display:\s*none;\s*\}/);
  assert.match(filterCss, /\.yfb__pop-close\s*\{[^}]*width:\s*var\(--yarn-touch\);[^}]*height:\s*var\(--yarn-touch\);/);
  const mob = mobileBlock(filterCss);
  assert.match(mob, /\.yfb__pop-close\s*\{\s*display:\s*inline-flex;\s*\}/);
  assert.match(mob, /\.yfb__pop-head--sort\s*\{\s*display:\s*flex;\s*\}/);
  assert.match(mob, /overscroll-behavior:\s*contain;/);

  // Filter menus (group + price_stock) and all sort popovers (collection, all-catalog, and search) expose explicit close buttons via shared snippets
  const closeSnippet = read('snippets/yarn-close-button.liquid');
  const sortSnippet = read('snippets/yarn-sort-menu.liquid');
  const searchLiquid = read('sections/yarn-search.liquid');
  assert.match(closeSnippet, /'accessibility\.close'\s*\|\s*t/);
  assert.equal((menusLiquid.match(/data-yfb-close/g) || []).length, 2);
  assert.equal((menusLiquid.match(/render 'yarn-close-button'[^%]*data-yfb-close/g) || []).length, 2);
  assert.match(sortSnippet, /yfb__pop-head--sort[\s\S]*?render 'yarn-close-button'[^%]*data-yfb-close/);
  assert.equal((browseLiquid.match(/render 'yarn-sort-menu'/g) || []).length, 1);
  assert.equal((allLiquid.match(/render 'yarn-sort-menu'/g) || []).length, 2);
  assert.equal((searchLiquid.match(/render 'yarn-sort-menu'/g) || []).length, 1);
});

test('COL-1 & COL-6 runtime: YarnFilterBar scrim absorbs clicks, close button returns focus, and scroll fade classes update dynamically', () => {
  const src = read('assets/yarn-filter-bar.js');
  const bodyChildren = [];
  const docListeners = new Map();
  const winListeners = new Map();
  let lockCount = 0;

  const rafQueue = [];
  const flushRaf = () => {
    while (rafQueue.length) rafQueue.shift()();
  };

  const sandbox = {
    window: {
      innerWidth: 390,
      innerHeight: 844,
      requestAnimationFrame: (fn) => { rafQueue.push(fn); return rafQueue.length; },
      cancelAnimationFrame: () => {},
      addEventListener: (t, fn) => { (winListeners.get(t) || winListeners.set(t, []).get(t)).push(fn); },
      removeEventListener: () => {},
      YarnScrollLock: {
        lock: () => { lockCount += 1; },
        unlock: () => { lockCount = Math.max(0, lockCount - 1); },
      },
    },
    document: {
      body: {
        appendChild: (node) => { bodyChildren.push(node); return node; },
      },
      createElement: (tag) => makeFakeElement(tag),
      querySelector: (sel) => (sel === '.yfb__scrim' ? bodyChildren.find((n) => n.classList.contains('yfb__scrim')) || null : null),
      addEventListener: (t, fn) => { (docListeners.get(t) || docListeners.set(t, []).get(t)).push(fn); },
    },
  };
  sandbox.window.document = sandbox.document;
  vm.runInNewContext(src, sandbox, { filename: 'assets/yarn-filter-bar.js' });

  const summary = makeFakeElement('summary', { className: 'yfb__trigger' });
  const closeBtn = makeFakeElement('button', { className: 'yfb__pop-close' });
  const pop = makeFakeElement('div', { className: 'yfb__popover' });
  let popoverShown = false;
  pop.showPopover = () => { popoverShown = true; };
  pop.hidePopover = () => { popoverShown = false; };
  pop.matches = (sel) => sel === ':popover-open' && popoverShown;

  const menu = makeFakeElement('details', { className: 'yfb__menu', dataset: { yfbMenu: 'fiber' } });
  menu.querySelector = (sel) => {
    if (sel === '.yfb__popover') return pop;
    if (sel === '.yfb__trigger' || sel === 'summary') return summary;
    return null;
  };
  menu.querySelectorAll = (sel) => (sel === '[data-yfb-close]' ? [closeBtn] : []);

  const scroller = makeFakeElement('div', { className: 'yfb__filters' });
  scroller.clientWidth = 358;
  scroller.scrollWidth = 520;
  scroller.scrollLeft = 0;

  const root = makeFakeElement('section');
  const controller = new AbortController();
  const api = sandbox.window.YarnFilterBar.bind(root, { menus: [menu], scroller, signal: controller.signal });

  // COL-6: initial left edge -> right fade only
  assert.equal(scroller.classList.contains('is-scroll-ready'), true);
  assert.equal(scroller.classList.contains('is-fade-left'), false);
  assert.equal(scroller.classList.contains('is-fade-right'), true);

  // Scrolled into middle -> both fades active
  scroller.scrollLeft = 60;
  scroller.dispatchEvent({ type: 'scroll' });
  flushRaf();
  assert.equal(scroller.classList.contains('is-fade-left'), true);
  assert.equal(scroller.classList.contains('is-fade-right'), true);

  // Scrolled to far right -> left fade only
  scroller.scrollLeft = 162;
  scroller.dispatchEvent({ type: 'scroll' });
  flushRaf();
  assert.equal(scroller.classList.contains('is-fade-left'), true);
  assert.equal(scroller.classList.contains('is-fade-right'), false);

  // No overflow -> neither fade
  scroller.scrollWidth = 340;
  scroller.scrollLeft = 0;
  api.syncScrollerFade();
  assert.equal(scroller.classList.contains('is-fade-left'), false);
  assert.equal(scroller.classList.contains('is-fade-right'), false);

  // COL-1: open menu on mobile -> scrim visible, scroll locked
  const scrim = bodyChildren[0];
  assert.ok(scrim);
  assert.equal(scrim.hidden, true);
  menu.open = true;
  menu.dispatchEvent({ type: 'toggle' });
  assert.equal(scrim.hidden, false);
  assert.equal(popoverShown, true);
  assert.equal(lockCount, 1);

  // Clicking scrim absorbs click (preventDefault + stopPropagation), closes menu, returns focus to summary
  summary.focused = false;
  const scrimClick = scrim.dispatchEvent({ type: 'click' });
  assert.equal(scrimClick.defaultPrevented, true);
  assert.equal(scrimClick.propagationStopped, true);
  assert.equal(menu.open, false);
  assert.equal(scrim.hidden, true);
  assert.equal(popoverShown, false);
  assert.equal(summary.focused, true);

  // Reopen and close via explicit [data-yfb-close] button -> closes cleanly and returns focus to summary
  menu.open = true;
  menu.dispatchEvent({ type: 'toggle' });
  assert.equal(scrim.hidden, false);
  summary.focused = false;
  const closeClick = closeBtn.dispatchEvent({ type: 'click' });
  assert.equal(closeClick.defaultPrevented, true);
  assert.equal(closeClick.propagationStopped, true);
  assert.equal(menu.open, false);
  assert.equal(scrim.hidden, true);
  assert.equal(summary.focused, true);

  controller.abort();
});

test('COL-2: /collections/all mobile category tabs render as a 2x2 grid with zero clipping', () => {
  const mob = mobileBlock(read('assets/yarn-all-catalog.css'));
  assert.match(mob, /\.yac-tabs\s*\{[^}]*display:\s*grid;[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\);[^}]*width:\s*100%;[^}]*overflow:\s*visible;/);
  assert.match(mob, /\.yac-tab\s*\{[^}]*width:\s*100%;[^}]*min-height:\s*var\(--yarn-touch\);/);
});

test('COL-3: facet/entry whitelist rejects unknown tokens, empty-clear resets entry, and sort/reload does not hijack regular filters into entry', () => {
  const params = (s) => new URLSearchParams(s);

  // Unknown tokens are ignored in readFacets, readEntry, readState (collection browse & all catalog)
  const badState = browse.readState(params('ycb_fiber=nonexistent&ycb_color=rainbow&ycb_thick=mega&ycb_beginner=0'));
  assert.deepEqual(badState.facets, { thick: [], color: [], fiber: [], works: [] });
  assert.equal(badState.beginner, false);
  assert.equal(badState.entry, '');
  assert.equal(browse.isFiltered(badState), false);
  assert.equal(browse.readEntry(params('ycb_fiber=nonexistent')), '');
  assert.equal(browse.readEntry(params('ycb_works=unknown&ycb_color=solid')), '');

  // Custom allowed Set (from rendered labelMap) restricts further
  const allowed = new Set(['fiber:wool', 'color:solid']);
  assert.deepEqual(browse.readFacets(params('ycb_fiber=wool,cotton&ycb_color=solid,variegated'), allowed), {
    thick: [],
    color: ['solid'],
    fiber: ['wool'],
    works: [],
  });
  assert.equal(browse.readEntry(params('ycb_fiber=cotton'), allowed), '');
  assert.equal(browse.readEntry(params('ycb_fiber=wool'), allowed), 'fiber:wool');

  // /collections/all readFacets also rejects unknown tokens
  assert.deepEqual(catalog.readFacets(params('ycb_fiber=bogus,wool&ycb_works=invalid')), {
    thick: [],
    color: [],
    fiber: ['wool'],
    works: [],
  });

  // Sort / reload hijack fix: selecting a single regular filter (entry: '') marks ycb_entry=none so reload/sort keeps entry === ''
  const regularFilterState = {
    facets: { thick: [], color: [], fiber: ['wool'], works: [] },
    beginner: false,
    entry: '',
    inStock: false,
    priceBand: '',
  };
  const written = browse.writeState(params(''), regularFilterState);
  assert.equal(written.get('ycb_fiber'), 'wool');
  assert.equal(written.get('ycb_entry'), 'none');

  // After adding sort_by and reloading, readState keeps entry === '' and preserves fiber:wool as a regular filter
  written.set('sort_by', 'price-ascending');
  const reloaded = browse.readState(written);
  assert.equal(reloaded.entry, '');
  assert.deepEqual(reloaded.facets.fiber, ['wool']);

  // Switching to an explicit entry clears ycb_entry=none and preserves normal entry behavior
  const entryWritten = browse.writeState(written, {
    facets: { thick: [], color: ['variegated'], fiber: [], works: [] },
    beginner: false,
    entry: 'color:variegated',
  });
  assert.equal(entryWritten.has('ycb_entry'), false);
  assert.equal(browse.readEntry(entryWritten), 'color:variegated');

  // Clearing all filters removes ycb_entry=none cleanly
  const cleared = browse.writeState(written, {
    facets: { thick: [], color: [], fiber: [], works: [] },
    beginner: false,
    entry: '',
  });
  assert.equal(cleared.has('ycb_entry'), false);
  assert.equal(cleared.toString(), 'sort_by=price-ascending');

  // Liquid inline entry script respects ycb_entry=none and validates against allowed facet values
  const browseLiquid = read('sections/yarn-collection-browse.liquid');
  assert.match(browseLiquid, /params\.get\('ycb_entry'\) === 'none'/);
  assert.match(browseLiquid, /allowed\[g\]\.indexOf\(first\[1\]\) === -1/);

  // [data-ycb-empty-clear] resets entry: '' as well as all facets/stock/price
  const browseJs = read('assets/yarn-collection-browse.js');
  assert.match(browseJs, /\[data-ycb-empty-clear\][\s\S]*?update\(\{\s*facets:\s*noFacets\(\),\s*beginner:\s*false,\s*entry:\s*'',\s*inStock:\s*false,\s*priceBand:\s*''\s*\}\)/);
  assert.match(browseJs, /crumb\.hidden = !state\.entry \|\| !entryLabel/);
});

test('COL-5: mobile touch targets reach 44px (var(--yarn-touch)) across filter bar and all-catalog controls', () => {
  const filterMob = mobileBlock(read('assets/yarn-filter-bar.css'));
  const allMob = mobileBlock(read('assets/yarn-all-catalog.css'));

  assert.match(filterMob, /\.yfb__opt\s*\{[^}]*min-height:\s*var\(--yarn-touch\);/);
  assert.match(filterMob, /\.yfb__pop-reset\s*\{[^}]*min-height:\s*var\(--yarn-touch\);/);
  assert.match(filterMob, /\.yfb__tag\s*\{[^}]*min-height:\s*var\(--yarn-touch\);/);
  assert.match(filterMob, /\.yfb__clear\s*\{[^}]*min-height:\s*var\(--yarn-touch\);/);
  assert.match(allMob, /\.yac-chip\s*\{[^}]*min-height:\s*var\(--yarn-touch\);/);
  assert.match(allMob, /\.yac-group__all\s*\{[^}]*min-height:\s*var\(--yarn-touch\);/);
});

test('COL-6: mobile filter bar gives filter pills full width on row 1, puts sort on meta row 2, and preserves mask-image linear-gradient with dynamic fade states', () => {
  const filterCss = read('assets/yarn-filter-bar.css');
  const mob = mobileBlock(filterCss);
  assert.match(mob, /\.yfb__bar\s*\{[^}]*flex-direction:\s*column;/);
  assert.match(mob, /\.yfb__bar > \.yfb__filters\s*\{[^}]*width:\s*100%;[^}]*mask-image:\s*linear-gradient/);
  assert.match(mob, /\.yfb__bar > \.yfb__filters\.is-fade-left:not\(\.is-fade-right\)\s*\{[^}]*mask-image:\s*linear-gradient\(to right,\s*transparent/);
  assert.match(mob, /\.yfb__bar > \.yfb__filters\.is-fade-left\.is-fade-right\s*\{[^}]*mask-image:\s*linear-gradient\(to right,\s*transparent[^;]*transparent\)/);
  assert.match(mob, /\.yfb__meta\s*\{[^}]*display:\s*flex;[^}]*justify-content:\s*space-between;/);
  assert.match(mob, /\.yfb__menu--sort\s*\{[^}]*margin-left:\s*auto;/);
});

test('COL-7: switcher circles widen from fixed 76px to fluid 86px-112px with balanced Japanese label wrapping', () => {
  const browseCss = read('assets/yarn-collection-browse.css');
  assert.match(browseCss, /\.ycb-circle\s*\{[^}]*min-width:\s*86px;\s*width:\s*auto;\s*max-width:\s*112px;/);
  assert.match(browseCss, /\.ycb-circle__name\s*\{[^}]*text-wrap:\s*balance;/);
  assert.doesNotMatch(browseCss, /\.ycb-circle\s*\{[^}]*width:\s*76px;/);
  assert.doesNotMatch(browseCss, /\.ycb-circle\s*\{[^}]*width:\s*84px;/);
});

test('COL-8: /collections/all implements WAI-ARIA tablist keyboard nav, roving tabindex, dynamic aria-labelledby, and sticky-header scroll-margin-top', () => {
  const allLiquid = read('snippets/yarn-all-catalog.liquid');
  const allCss = read('assets/yarn-all-catalog.css');
  const browseCss = read('assets/yarn-collection-browse.css');

  assert.match(allLiquid, /id="YacTab-all"[^>]*aria-selected="true"[^>]*tabindex="0"/);
  assert.match(allLiquid, /id="YacTab-yarn"[^>]*aria-selected="false"[^>]*tabindex="-1"/);
  assert.match(allLiquid, /id="YacTab-kit"[^>]*aria-selected="false"[^>]*tabindex="-1"/);
  assert.match(allLiquid, /id="YacTab-finished"[^>]*aria-selected="false"[^>]*tabindex="-1"/);
  assert.match(allLiquid, /id="YacBody"[^>]*role="tabpanel"[^>]*aria-labelledby="YacTab-all"/);
  assert.match(allCss, /\.yac\s*\{[^}]*scroll-margin-top:\s*var\(--header-height,\s*84px\);/);
  assert.match(browseCss, /\.ycb\s*\{[^}]*scroll-margin-top:\s*var\(--header-height,\s*84px\);/);

  // Live VM test of keyboard navigation (ArrowRight, ArrowLeft wrap, End, Home) + roving tabindex + aria-labelledby
  const allJs = read('assets/yarn-all-catalog.js');
  const tabList = makeFakeElement('div', { attributes: { role: 'tablist' } });
  const tabPanel = makeFakeElement('div', { id: 'YacBody', attributes: { role: 'tabpanel', 'aria-labelledby': 'YacTab-all' } });
  const tabs = ['all', 'yarn', 'kit', 'finished'].map((key, idx) => {
    const btn = makeFakeElement('button', {
      id: `YacTab-${key}`,
      tabIndex: idx === 0 ? 0 : -1,
      dataset: { yacTabBtn: key, label: key },
      attributes: { role: 'tab', 'aria-selected': String(idx === 0) },
    });
    btn.closest = (sel) => (sel === '[role="tab"]' ? btn : null);
    return btn;
  });

  const section = makeFakeElement('section', { dataset: { yac: '', yacTab: 'all' } });
  section.querySelector = (sel) => {
    if (sel === '[role="tablist"]') return tabList;
    if (sel === '#YacBody' || sel === '[role="tabpanel"]') return tabPanel;
    return null;
  };
  section.querySelectorAll = (sel) => (sel === '[data-yac-tab-btn]' ? tabs : []);

  const sandbox = {
    AbortController,
    URLSearchParams,
    window: {
      location: { pathname: '/collections/all', search: '' },
      history: { pushState: () => {}, replaceState: () => {} },
      addEventListener: () => {},
      matchMedia: () => ({ matches: true }),
    },
    document: {
      documentElement: { lang: 'ja' },
      querySelectorAll: (sel) => (sel === '[data-yac]' ? [section] : []),
      addEventListener: () => {},
      createElement: (tag) => makeFakeElement(tag),
    },
  };
  sandbox.window.document = sandbox.document;
  vm.runInNewContext(read('assets/yarn-filter-bar.js'), sandbox, { filename: 'assets/yarn-filter-bar.js' });
  vm.runInNewContext(allJs, sandbox, { filename: 'assets/yarn-all-catalog.js' });

  // Initial state: YacTab-all active
  assert.equal(tabs[0].tabIndex, 0);
  assert.equal(tabs[1].tabIndex, -1);
  assert.equal(tabPanel.getAttribute('aria-labelledby'), 'YacTab-all');

  // ArrowRight from all -> yarn
  let ev = tabList.dispatchEvent({ type: 'keydown', key: 'ArrowRight', target: tabs[0] });
  assert.equal(ev.defaultPrevented, true);
  assert.equal(tabs[1].focused, true);
  assert.equal(tabs[1].tabIndex, 0);
  assert.equal(tabs[0].tabIndex, -1);
  assert.equal(tabs[1].getAttribute('aria-selected'), 'true');
  assert.equal(tabPanel.getAttribute('aria-labelledby'), 'YacTab-yarn');

  // End -> finished
  ev = tabList.dispatchEvent({ type: 'keydown', key: 'End', target: tabs[1] });
  assert.equal(ev.defaultPrevented, true);
  assert.equal(tabs[3].focused, true);
  assert.equal(tabs[3].tabIndex, 0);
  assert.equal(tabPanel.getAttribute('aria-labelledby'), 'YacTab-finished');

  // ArrowRight wraps from finished -> all
  tabs[0].focused = false;
  ev = tabList.dispatchEvent({ type: 'keydown', key: 'ArrowRight', target: tabs[3] });
  assert.equal(tabs[0].focused, true);
  assert.equal(tabs[0].tabIndex, 0);
  assert.equal(tabPanel.getAttribute('aria-labelledby'), 'YacTab-all');

  // ArrowLeft wraps from all -> finished
  tabs[3].focused = false;
  ev = tabList.dispatchEvent({ type: 'keydown', key: 'ArrowLeft', target: tabs[0] });
  assert.equal(tabs[3].focused, true);
  assert.equal(tabs[3].tabIndex, 0);
  assert.equal(tabPanel.getAttribute('aria-labelledby'), 'YacTab-finished');

  // Home -> all
  tabs[0].focused = false;
  ev = tabList.dispatchEvent({ type: 'keydown', key: 'Home', target: tabs[3] });
  assert.equal(tabs[0].focused, true);
  assert.equal(tabs[0].tabIndex, 0);
  assert.equal(tabPanel.getAttribute('aria-labelledby'), 'YacTab-all');
});

test('COL-9: zero-stock toggle disables stockButton when 0 in-stock items match and not currently selected', () => {
  const filterBarJs = read('assets/yarn-filter-bar.js');
  const browseJs = read('assets/yarn-collection-browse.js');
  const allJs = read('assets/yarn-all-catalog.js');
  const searchJs = read('assets/yarn-search.js');
  assert.match(filterBarJs, /stockButton\.disabled = stockN === 0 && !inStock;/);
  assert.match(browseJs, /renderPriceStockMenu\(/);
  assert.match(allJs, /renderPriceStockMenu\(/);
  assert.match(searchJs, /renderPriceStockMenu\(/);
});

test('COL-3 & COL-9 runtime: empty-clear clears state.entry out of 0-result deadlock and 0-stock disables stock toggle', () => {
  const browseJs = read('assets/yarn-collection-browse.js');
  const soldOutItem = makeFakeElement('li', {
    dataset: { ycbItem: 'wool-sold-out', ycbFacets: ' fiber:wool color:solid ', ycbPrice: '600', ycbAvailable: 'false' },
  });
  const grid = makeFakeElement('ul', { dataset: { ycbStep: '12', ycbPages: '1' } });
  grid.append(soldOutItem);

  const none = makeFakeElement('div', { hidden: true });
  const emptyClear = makeFakeElement('a');
  const active = makeFakeElement('div', { dataset: { tClear: 'Clear', tRemove: 'Close', tStock: 'In stock' } });
  const crumbLabel = makeFakeElement('span');
  const crumb = makeFakeElement('span', { hidden: true });
  crumb.querySelector = (sel) => (sel === '[data-ycb-crumb-label]' ? crumbLabel : null);
  const title = makeFakeElement('h1', { textContent: 'Yarn' });
  const stockCount = makeFakeElement('span');
  const stockButton = makeFakeElement('button', { dataset: { yfbStock: '1' } });
  stockButton.querySelector = (sel) => (sel === '[data-yfb-stock-count]' ? stockCount : null);
  const priceStockMenu = makeFakeElement('details', { dataset: { yfbMenu: 'price_stock' } });
  priceStockMenu.querySelector = () => null;
  priceStockMenu.querySelectorAll = () => [];

  const facetNodes = [
    makeFakeElement('span', { dataset: { ycbFacet: 'fiber:wool' }, textContent: 'Wool' }),
    makeFakeElement('span', { dataset: { ycbFacet: 'fiber:cotton' }, textContent: 'Cotton' }),
    makeFakeElement('span', { dataset: { ycbFacet: 'color:solid' }, textContent: 'Solid' }),
  ];
  const groupNodes = [
    makeFakeElement('span', { dataset: { ycbGroupLabel: 'fiber' }, textContent: 'Fiber' }),
  ];

  const section = makeFakeElement('section', { dataset: { ycb: '', sectionId: 's1' } });
  section.querySelector = (sel) => ({
    '[data-ycb-grid]': grid,
    '[data-ycb-none]': none,
    '[data-ycb-empty-clear]': emptyClear,
    '[data-ycb-active]': active,
    '[data-ycb-crumb-entry]': crumb,
    '[data-ycb-title]': title,
    '[data-yfb-stock]': stockButton,
  }[sel] || null);
  section.querySelectorAll = (sel) => ({
    '[data-ycb-facet]': facetNodes,
    '[data-ycb-group-label]': groupNodes,
    '[data-yfb-menu]': [priceStockMenu],
  }[sel] || []);

  const historyUrls = [];
  const sandbox = {
    AbortController,
    URLSearchParams,
    window: {
      innerWidth: 390,
      location: { pathname: '/collections/yarn', search: '?ycb_fiber=cotton', assign: () => {} },
      history: {
        pushState: (_s, _t, u) => historyUrls.push(u),
        replaceState: (_s, _t, u) => historyUrls.push(u),
      },
      addEventListener: () => {},
    },
    document: {
      title: 'Yarn – hitoami',
      documentElement: { lang: 'en' },
      querySelector: () => null,
      getElementById: () => null,
      querySelectorAll: (sel) => (sel === '[data-ycb]' ? [section] : []),
      addEventListener: () => {},
      createElement: (tag) => makeFakeElement(tag),
    },
  };
  sandbox.window.document = sandbox.document;
  vm.runInNewContext(read('assets/yarn-filter-bar.js'), sandbox, { filename: 'assets/yarn-filter-bar.js' });
  vm.runInNewContext(browseJs, sandbox, { filename: 'assets/yarn-collection-browse.js' });

  // Initially entered ?ycb_fiber=cotton -> 0 matching items -> empty state shown, stockButton disabled (0 available)
  assert.equal(none.hidden, false);
  assert.equal(soldOutItem.hidden, true);
  assert.equal(crumb.hidden, false);
  assert.equal(stockButton.disabled, true);
  assert.equal(stockCount.textContent, '(0)');

  // Clicking [data-ycb-empty-clear] clears state.entry too -> soldOutItem becomes visible, empty state hides, URL resets
  const clickEv = emptyClear.dispatchEvent({ type: 'click' });
  assert.equal(clickEv.defaultPrevented, true);
  assert.equal(none.hidden, true);
  assert.equal(soldOutItem.hidden, false);
  assert.equal(crumb.hidden, true);
  assert.equal(historyUrls[historyUrls.length - 1], '/collections/yarn');
  // Still 0 in-stock items (only item is sold out), so stockButton stays disabled
  assert.equal(stockButton.disabled, true);
});

test('COL-10: browse head, wave edge, kit checks, sort menu and facet engine are shared across catalog & search pages', () => {
  const waveEdge = read('snippets/yarn-wave-edge.liquid');
  const browseHead = read('snippets/yarn-browse-head.liquid');
  const sortMenu = read('snippets/yarn-sort-menu.liquid');
  const kitChecks = read('snippets/yarn-kit-checks.liquid');
  const browseLiquid = read('sections/yarn-collection-browse.liquid');
  const kitListLiquid = read('sections/yarn-kit-list.liquid');
  const allLiquid = read('snippets/yarn-all-catalog.liquid');
  const dirLiquid = read('sections/main-list-collections.liquid');
  const searchLiquid = read('sections/yarn-search.liquid');

  // Single wave edge SVG referenced only via yarn-browse-head
  assert.match(waveEdge, /class="yfb-wave-head__edge"/);
  assert.match(browseHead, /render 'yarn-wave-edge'/);
  for (const file of [browseLiquid, kitListLiquid, allLiquid, dirLiquid]) {
    assert.match(file, /render 'yarn-browse-head'/);
    assert.doesNotMatch(file, /<svg class="yfb-wave-head__edge"/);
  }

  // Shared kit checks reused in kit-list (1) and all-catalog (2)
  assert.match(kitChecks, /yarn_project\.kit_list_check_balls/);
  assert.equal((kitListLiquid.match(/render 'yarn-kit-checks'/g) || []).length, 1);
  assert.equal((allLiquid.match(/render 'yarn-kit-checks'/g) || []).length, 2);

  // Shared sort menu uses aria-current and never overrides summary text with aria-label
  assert.match(sortMenu, /aria-current="true"/);
  assert.doesNotMatch(sortMenu, /yfb__trigger--sort"[^>]*aria-label=/);
  assert.equal((browseLiquid.match(/render 'yarn-sort-menu'/g) || []).length, 1);
  assert.equal((allLiquid.match(/render 'yarn-sort-menu'/g) || []).length, 2);
  assert.equal((searchLiquid.match(/render 'yarn-sort-menu'/g) || []).length, 1);

  // Shared 2/3/4 col grid lives in yarn-filter-bar.css and is reused by search & kit-list
  const filterCss = read('assets/yarn-filter-bar.css');
  assert.match(filterCss, /\.ycb-grid\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(searchLiquid, /class="ycb-grid yd-search__grid"/);
  assert.match(kitListLiquid, /class="ycb-grid yx-project-picks yk-list__grid"/);
});

test('COL-11 runtime: /collections/all persists sort_by in URL and restores it on load and popstate', () => {
  const allJs = read('assets/yarn-all-catalog.js');
  const winListeners = new Map();
  const historyUrls = [];
  const sortLabel = makeFakeElement('span', { dataset: { t: 'Sort: __N__' } });
  const optManual = makeFakeElement('button', { dataset: { yfbSortOpt: 'manual', yfbSortTarget: 'yarn', sortName: 'Featured' } });
  const optAsc = makeFakeElement('button', { dataset: { yfbSortOpt: 'price-ascending', yfbSortTarget: 'yarn', sortName: 'Low to high' } });
  const optDesc = makeFakeElement('button', { dataset: { yfbSortOpt: 'price-descending', yfbSortTarget: 'yarn', sortName: 'High to low' } });
  const sortMenu = makeFakeElement('details', { dataset: { yfbMenu: 'sort', yfbSortMenu: 'yarn' } });
  sortMenu.querySelector = (sel) => (sel === '[data-yfb-sort-label]' ? sortLabel : null);
  sortMenu.querySelectorAll = (sel) => (sel === '[data-yfb-sort-opt]' ? [optManual, optAsc, optDesc] : []);

  const yarnGrid = makeFakeElement('ul', { dataset: { yacStep: '12', yacTotal: '2' } });
  const itemA = makeFakeElement('li', { dataset: { yacYarnItem: 'a', yacOrder: '1', yacFacets: ' fiber:wool ', yacPrice: '1200', yacAvailable: 'true', yacCreated: '100' } });
  const itemB = makeFakeElement('li', { dataset: { yacYarnItem: 'b', yacOrder: '2', yacFacets: ' fiber:cotton ', yacPrice: '400', yacAvailable: 'true', yacCreated: '200' } });
  yarnGrid.append(itemA, itemB);

  const section = makeFakeElement('section', { dataset: { yac: '', yacTab: 'yarn', yacNeedsFull: 'false' } });
  section.querySelector = (sel) => ({
    '[data-yac-yarn-grid]': yarnGrid,
    '[data-yfb-sort-menu="yarn"]': sortMenu,
  }[sel] || null);
  section.querySelectorAll = (sel) => ({
    '[data-yfb-sort-opt]': [optManual, optAsc, optDesc],
    '[data-yfb-menu]': [sortMenu],
  }[sel] || []);

  const loc = { pathname: '/collections/all', search: '?tab=yarn&sort_by=price-ascending' };
  const sandbox = {
    AbortController,
    URLSearchParams,
    window: {
      location: loc,
      history: {
        pushState: (_s, _t, u) => { historyUrls.push(u); loc.search = u.includes('?') ? u.slice(u.indexOf('?')) : ''; },
        replaceState: (_s, _t, u) => { historyUrls.push(u); loc.search = u.includes('?') ? u.slice(u.indexOf('?')) : ''; },
      },
      addEventListener: (t, fn) => {
        if (!winListeners.has(t)) winListeners.set(t, []);
        winListeners.get(t).push(fn);
      },
      matchMedia: () => ({ matches: true }),
    },
    document: {
      documentElement: { lang: 'en' },
      querySelectorAll: (sel) => (sel === '[data-yac]' ? [section] : []),
      addEventListener: () => {},
      createElement: (tag) => makeFakeElement(tag),
    },
  };
  sandbox.window.document = sandbox.document;
  vm.runInNewContext(read('assets/yarn-filter-bar.js'), sandbox, { filename: 'assets/yarn-filter-bar.js' });
  vm.runInNewContext(allJs, sandbox, { filename: 'assets/yarn-all-catalog.js' });

  // Initial load restores sort_by=price-ascending -> itemB (400) before itemA (1200)
  assert.equal(optAsc.getAttribute('aria-current'), 'true');
  assert.equal(sortLabel.textContent, 'Sort: Low to high');
  assert.deepEqual(yarnGrid.children.map((n) => n.dataset.yacYarnItem), ['b', 'a']);

  // Clicking price-descending updates URL and order -> itemA (1200) before itemB (400)
  optDesc.dispatchEvent({ type: 'click' });
  assert.equal(historyUrls[historyUrls.length - 1], '/collections/all?tab=yarn&sort_by=price-descending');
  assert.equal(optDesc.getAttribute('aria-current'), 'true');
  assert.equal(sortLabel.textContent, 'Sort: High to low');
  assert.deepEqual(yarnGrid.children.map((n) => n.dataset.yacYarnItem), ['a', 'b']);

  // popstate back to manual restores original order and aria-current
  loc.search = '?tab=yarn';
  for (const fn of winListeners.get('popstate') || []) fn();
  assert.equal(optManual.getAttribute('aria-current'), 'true');
  assert.deepEqual(yarnGrid.children.map((n) => n.dataset.yacYarnItem), ['a', 'b']);
});

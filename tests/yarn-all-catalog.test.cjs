const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { VALID_TABS, VALID_SORTS, readTab, readSort, matchesPrice, activeBand, readFacets, matchesItem, countOptions, sortItems, buildGridSectionUrl } = require('../assets/yarn-all-catalog.js');

test('bespoke catalog icons exist in yarn-facet-icon with zero raw colors', () => {
  const iconLiquid = fs.readFileSync('snippets/yarn-facet-icon.liquid', 'utf8');
  const catalogBlock = iconLiquid.slice(iconLiquid.indexOf("group == 'catalog'"));
  assert.match(iconLiquid, /group == 'catalog'/);
  for (const val of ['yarn', 'kit', 'finished']) {
    assert.match(catalogBlock, new RegExp(`when '${val}'`));
  }
  assert.doesNotMatch(catalogBlock, /#[0-9a-fA-F]{3,8}|rgba?\(|hsla?\(/);
});

test('yarn-collection-browse delegates /collections/all to yarn-all-catalog', () => {
  const browse = fs.readFileSync('sections/yarn-collection-browse.liquid', 'utf8');
  assert.match(browse, /if collection\.handle == 'all'/);
  assert.match(browse, /render 'yarn-all-catalog', section: section, collection: collection/);
  assert.match(browse, /yarn-all-catalog\.css/);
  assert.match(browse, /yarn-all-catalog\.js/);
});

test('yarn-all-catalog separates yarn, kits and finished goods with real Shopify sources and contextual controls', () => {
  const liquid = fs.readFileSync('snippets/yarn-all-catalog.liquid', 'utf8');
  assert.match(liquid, /collections\['yarn'\]/);
  assert.match(liquid, /shop\.metaobjects\.knit_kit\.values/);
  assert.match(liquid, /collections\['finished-goods'\]/);
  assert.match(liquid, /collections\['beginner-picks'\]/);
  for (const tab of ['all', 'yarn', 'kit', 'finished']) {
    assert.match(liquid, new RegExp(`data-yac-tab-btn="${tab}"`));
  }
  assert.match(liquid, /data-yac-subbar="yarn"/);
  assert.match(liquid, /data-yac-subbar="kit"/);
  assert.match(liquid, /data-yac-subbar="finished"/);
  assert.match(liquid, /render 'yarn-filter-menus', uid: 'AllCatalogBar'/);
  assert.match(liquid, /render 'yarn-project-pick-card', kit: kit/);
  assert.doesNotMatch(liquid, /render 'yarn-favorite-button', entity_type: 'project'/, '收藏按钮已由 yarn-project-pick-card 内置，不得重复渲染');
  assert.match(liquid, /for product in yac_yarn_col\.products limit: 8/);
  assert.match(liquid, /for product in yac_finished_col\.products limit: 8/);
  assert.match(liquid, /data-yac-needs-full=/);
  assert.match(liquid, /data-yac-fallback-url=/);
  assert.match(liquid, /render 'yarn-pick-card', card_product: product, handmade: true, kind_badge: yac_finished_badge/);
  assert.match(liquid, /if yac_kit_total <= 2/);
  assert.doesNotMatch(liquid, /\| t: count:/, 'count triggers Shopify plural keys');

  const gridSection = fs.readFileSync('sections/yarn-all-catalog-grid.liquid', 'utf8');
  assert.match(gridSection, /paginate yac_yarn_col\.products by 250/);
  assert.match(gridSection, /paginate yac_finished_col\.products by 250/);
  assert.match(gridSection, /data-yac-yarn-grid-full/);
  assert.match(gridSection, /data-yac-finished-grid-full/);
  assert.match(gridSection, /render 'yarn-facets', product: product, beginner_handles: yac_beginner_handles/);
  assert.doesNotMatch(gridSection, /\| t: count:/, 'count triggers Shopify plural keys');
});

test('yarn-pick-card supports optional kind_badge without changing default callers', () => {
  const card = fs.readFileSync('snippets/yarn-pick-card.liquid', 'utf8');
  assert.match(card, /kind_badge != blank/);
  assert.match(card, /yx-product-card__badge--kind/);
});

test('yarn-line-contact provides total-catalog help copy for /collections/all', () => {
  const line = fs.readFileSync('sections/yarn-line-contact.liquid', 'utf8');
  assert.match(line, /collection\.handle == 'all'/);
  assert.match(line, /yarn_collection\.all_help_heading/);
  assert.match(line, /yarn_collection\.all_help_text/);
});

test('yarn-all-catalog.js parses tabs, filters yarn facets, and sorts deterministically', () => {
  assert.deepEqual(VALID_TABS, ['all', 'yarn', 'kit', 'finished']);
  assert.equal(readTab(new URLSearchParams('')), 'all');
  assert.equal(readTab(new URLSearchParams('tab=yarn')), 'yarn');
  assert.equal(readTab(new URLSearchParams('tab=kit')), 'kit');
  assert.equal(readTab(new URLSearchParams('tab=finished')), 'finished');
  assert.equal(readTab(new URLSearchParams('tab=invalid')), 'all');
  assert.deepEqual(VALID_SORTS, ['manual', 'price-ascending', 'price-descending', 'created-descending']);
  assert.equal(readSort(new URLSearchParams('')), 'manual');
  assert.equal(readSort(new URLSearchParams('sort_by=price-ascending')), 'price-ascending');
  assert.equal(readSort(new URLSearchParams('sort_by=price-descending')), 'price-descending');
  assert.equal(readSort(new URLSearchParams('sort_by=created-descending')), 'created-descending');
  assert.equal(readSort(new URLSearchParams('sort_by=unknown')), 'manual');

  const bands = ['filter.v.price.lte=499', 'filter.v.price.gte=500&filter.v.price.lte=1499', 'filter.v.price.gte=1500'];
  assert.equal(activeBand(new URLSearchParams('filter.v.price.gte=500&filter.v.price.lte=1499'), bands), bands[1]);
  assert.equal(matchesPrice(450, bands[0]), true);
  assert.equal(matchesPrice(500, bands[0]), false);
  assert.equal(matchesPrice(1200, bands[1]), true);
  assert.equal(matchesPrice(1800, bands[2]), true);

  const items = [
    { order: 1, tokens: 'thick:fine color:solid fiber:wool works:scarf beginner:yes', price: 380, available: true, created: 100 },
    { order: 2, tokens: 'thick:chunky color:variegated fiber:cotton works:sweater', price: 1200, available: false, created: 300 },
    { order: 3, tokens: 'thick:medium color:solid fiber:cotton works:scarf', price: 780, available: true, created: 200 },
  ];

  const facets = readFacets(new URLSearchParams('ycb_color=solid&ycb_works=scarf'));
  const state = { facets, beginner: false, inStock: true, priceBand: '' };
  assert.equal(matchesItem(items[0], state), true);
  assert.equal(matchesItem(items[1], state), false);
  assert.equal(matchesItem(items[2], state), true);

  const counts = countOptions(items, state);
  assert.equal(counts.all, 2);
  assert.equal(counts['fiber:wool'], 1);
  assert.equal(counts['fiber:cotton'], 1);

  assert.deepEqual(sortItems(items, 'price-ascending').map((i) => i.order), [1, 3, 2]);
  assert.deepEqual(sortItems(items, 'price-descending').map((i) => i.order), [2, 3, 1]);
  assert.deepEqual(sortItems(items, 'created-descending').map((i) => i.order), [2, 3, 1]);
  assert.deepEqual(sortItems(items, 'manual').map((i) => i.order), [1, 2, 3]);
  assert.equal(buildGridSectionUrl('/collections/all', ''), '/collections/all?section_id=yarn-all-catalog-grid');
  assert.equal(
    buildGridSectionUrl('/zh/collections/all', '?tab=yarn&preview_theme_id=99'),
    '/zh/collections/all?preview_theme_id=99&section_id=yarn-all-catalog-grid'
  );
});

test('yarn-all-catalog.js defers full grid fetch on overview, aborts on rapid tab switch, hydrates full counts, and falls back on error', async () => {
  const allJs = fs.readFileSync('assets/yarn-all-catalog.js', 'utf8');

  function makeEl(tag, opts = {}) {
    const listeners = new Map();
    const attrs = new Map();
    const classes = new Set();
    const el = {
      tagName: tag.toUpperCase(),
      id: opts.id || '',
      hidden: Boolean(opts.hidden),
      disabled: false,
      tabIndex: 0,
      textContent: opts.textContent || '',
      dataset: { ...(opts.dataset || {}) },
      children: [],
      classList: {
        add: (...names) => names.forEach((n) => classes.add(n)),
        remove: (...names) => names.forEach((n) => classes.delete(n)),
        toggle: (n, force) => {
          const next = force === undefined ? !classes.has(n) : Boolean(force);
          if (next) classes.add(n);
          else classes.delete(n);
        },
        contains: (n) => classes.has(n),
      },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
      removeAttribute(k) { attrs.delete(k); },
      addEventListener(t, fn) {
        if (!listeners.has(t)) listeners.set(t, []);
        listeners.get(t).push(fn);
      },
      dispatchEvent(ev) {
        for (const fn of [...(listeners.get(ev.type) || [])]) fn({ target: el, preventDefault() {}, ...ev });
      },
      append(...nodes) {
        nodes.forEach((n) => {
          const idx = el.children.indexOf(n);
          if (idx !== -1) el.children.splice(idx, 1);
          el.children.push(n);
        });
      },
      querySelector: () => null,
      querySelectorAll: () => [],
      closest: () => null,
      focus() {},
    };
    return el;
  }

  function runCatalog({ fetchImpl, search = '' }) {
    const fetchCalls = [];
    const assignedUrls = [];
    const winListeners = new Map();
    const yarnGrid = makeEl('ul', { dataset: { yacStep: '12', yacTotal: '2' } });
    const li1 = makeEl('li', { dataset: { yacYarnItem: 'y1', yacOrder: '1', yacFacets: ' fiber:wool ', yacPrice: '800', yacAvailable: 'true', yacCreated: '100' } });
    yarnGrid.append(li1);
    const yarnCountEl = makeEl('span', { dataset: { t: '__N__ items' } });
    const tabs = ['all', 'yarn', 'kit', 'finished'].map((tab) =>
      makeEl('button', { id: `YacTab-${tab}`, dataset: { yacTabBtn: tab, label: tab } })
    );
    const section = makeEl('section', {
      dataset: { yac: '', yacTab: 'all', yacNeedsFull: 'true', yacFallbackUrl: '/collections/yarn' },
    });
    section.querySelector = (sel) => ({
      '[data-yac-yarn-grid]': yarnGrid,
      '[data-yac-yarn-count]': yarnCountEl,
    }[sel] || null);
    section.querySelectorAll = (sel) => ({
      '[data-yac-tab-btn]': tabs,
    }[sel] || []);

    const fullNodes = [
      makeEl('li', { dataset: { yacYarnItem: 'y1', yacOrder: '1', yacFacets: ' fiber:wool ', yacPrice: '800', yacAvailable: 'true', yacCreated: '100' } }),
      makeEl('li', { dataset: { yacYarnItem: 'y2', yacOrder: '2', yacFacets: ' fiber:cotton ', yacPrice: '400', yacAvailable: 'true', yacCreated: '200' } }),
    ];

    class FakeDOMParser {
      parseFromString() {
        return {
          querySelectorAll: (sel) => (sel === '[data-yac-yarn-grid-full] > li' ? fullNodes : []),
        };
      }
    }

    const sandbox = {
      AbortController,
      URLSearchParams,
      DOMParser: FakeDOMParser,
      setTimeout,
      clearTimeout,
      fetch: (url, opts) => {
        fetchCalls.push({ url, signal: opts.signal });
        return fetchImpl(url, opts);
      },
      window: {
        location: { pathname: '/collections/all', search, assign: (u) => assignedUrls.push(u) },
        history: { pushState() {}, replaceState() {} },
        addEventListener: (t, fn) => {
          if (!winListeners.has(t)) winListeners.set(t, []);
          winListeners.get(t).push(fn);
        },
        matchMedia: () => ({ matches: true }),
      },
      document: {
        documentElement: { lang: 'ja' },
        querySelectorAll: (sel) => (sel === '[data-yac]' ? [section] : []),
        addEventListener() {},
        createElement: (tag) => makeEl(tag),
        importNode: (node) => node,
      },
    };
    sandbox.window.document = sandbox.document;
    vm.runInNewContext(fs.readFileSync('assets/yarn-filter-bar.js', 'utf8'), sandbox, { filename: 'assets/yarn-filter-bar.js' });
    vm.runInNewContext(allJs, sandbox, { filename: 'assets/yarn-all-catalog.js' });
    return { tabs, yarnGrid, yarnCountEl, fetchCalls, assignedUrls, winListeners };
  }

  // 1. Overview makes 0 fetches; rapid switch yarn -> kit aborts first request without fallback redirect; switching back to yarn hydrates full count
  let resolveFirst;
  let callIndex = 0;
  const okRun = runCatalog({
    fetchImpl: () => {
      callIndex += 1;
      if (callIndex === 1) {
        return new Promise((resolve) => { resolveFirst = resolve; });
      }
      return Promise.resolve({ ok: true, text: async () => '<div>full</div>' });
    },
  });
  assert.equal(okRun.fetchCalls.length, 0, 'overview initial render makes 0 grid fetches');

  okRun.tabs[1].dispatchEvent({ type: 'click' }); // yarn
  assert.equal(okRun.fetchCalls.length, 1);
  assert.equal(okRun.fetchCalls[0].url, '/collections/all?section_id=yarn-all-catalog-grid');
  assert.equal(okRun.fetchCalls[0].signal.aborted, false);

  okRun.tabs[2].dispatchEvent({ type: 'click' }); // rapid switch to kit cancels yarn fetch
  assert.equal(okRun.fetchCalls[0].signal.aborted, true);
  assert.equal(okRun.assignedUrls.length, 0, 'aborted fetch must not trigger fallback redirect');
  resolveFirst?.({ ok: true, text: async () => '<div>stale</div>' });

  okRun.tabs[1].dispatchEvent({ type: 'click' }); // switch back to yarn
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(okRun.yarnGrid.children.length, 2, 'full grid items hydrated without duplicating initial item');
  assert.equal(okRun.yarnCountEl.textContent, '2 items');
  assert.equal(okRun.yarnGrid.getAttribute('aria-busy'), null);

  // 2. Network error falls back to /collections/yarn
  const failRun = runCatalog({
    fetchImpl: () => Promise.resolve({ ok: false, text: async () => '' }),
  });
  failRun.tabs[1].dispatchEvent({ type: 'click' });
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(failRun.assignedUrls, ['/collections/yarn']);
});

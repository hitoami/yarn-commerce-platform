const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { stateFromSearch, queryState, urlWithState, hasFacetFilters, matchesEntity, compareEntities, categoryForQuery, paginationUrl, fill, templateParts, YarnDiscoverySearch } = require('../assets/yarn-search.js');
const { endpointUrl } = require('../assets/yarn-favorites.js');

const sunrise = { type: 'product', id: '1', group: 'yarn', title: '印象·日出', summary: '长段染 段染渐变 100g', tags: '毛糸' };
const scarf = { type: 'project', id: '2', group: 'kit', title: '雪宝段染｜流苏围巾', summary: '秋冬的流苏长围巾', tags: '' };
const bag = { type: 'project', id: '3', group: 'kit', title: '小怪兽斜挎包', summary: '彩色段染', tags: '' };
const categories = [
  { name: '段染渐变', aliases: ['グラデーション', 'gradient'], href: '/collections/yarn?filter=g' },
  { name: '毛绒绒', aliases: [], href: '/collections/yarn?filter=f' },
];

test('a keyword matches each entity own copy across yarn, kit and finished groups', () => {
  assert.equal(matchesEntity(sunrise, queryState('段染')), true);
  assert.equal(matchesEntity(bag, queryState('段染')), true);
  assert.equal(matchesEntity(scarf, queryState('围巾')), true);
  assert.equal(matchesEntity(sunrise, queryState('围巾')), false);
  assert.equal(matchesEntity(sunrise, queryState('段染 100G')), true);
});

test('group tabs narrow results without dropping the keyword', () => {
  const state = { ...queryState('段染'), group: 'kit' };
  assert.equal(matchesEntity(sunrise, state), false);
  assert.equal(matchesEntity(bag, state), true);
  assert.deepEqual(stateFromSearch(urlWithState('https://example.com/zh/search?q=段染', state).search), state);
});

test('legacy purchase and category filters are dropped from the URL and ignored on load', () => {
  const href = 'https://example.com/zh/search?q=x&category=home&purchase=finished&project_q=old&page_a=2&section_id=s&preview_theme_id=42';
  const next = urlWithState(href, queryState('cotton'));
  assert.equal(next.searchParams.get('preview_theme_id'), '42');
  for (const key of ['category', 'purchase', 'project_q', 'page_a', 'section_id', 'group']) assert.equal(next.searchParams.has(key), false);
  assert.deepEqual(stateFromSearch('?group=bag&browse=projects&purchase=finished'), queryState(''));
});

test('only keywords naming a yarn category link to the catalogue', () => {
  assert.equal(categoryForQuery('段染', categories)?.name, '段染渐变');
  assert.equal(categoryForQuery('段染渐变', categories)?.name, '段染渐变');
  assert.equal(categoryForQuery('Gradient', categories)?.name, '段染渐变');
  assert.equal(categoryForQuery('毛绒绒的围巾', categories)?.name, '毛绒绒');
  for (const query of ['蓝色', '马海毛', '段', '', '围巾']) assert.equal(categoryForQuery(query, categories), null);
});

test('templates fill every placeholder', () => {
  assert.equal(fill('找到 [count] 个和「[query]」有关的结果', { count: 6, query: '段染' }), '找到 6 个和「段染」有关的结果');
  assert.equal(fill('[name]分类 →', { name: '段染渐变' }), '段染渐变分类 →');
  assert.deepEqual(templateParts('[count] results for “[query]”', { count: 2, query: '<b>段染</b>' }),
    [{ text: '2', key: 'count' }, { text: ' results for “' }, { text: '<b>段染</b>', key: 'query' }, { text: '”' }]);
});

test('favorites filter keys keep projects and products with identical IDs distinct', () => {
  const state = { ...queryState(''), browse: 'favorites' };
  assert.equal(matchesEntity({ ...scarf, id: '1' }, state, new Set(['product:1'])), false);
  assert.equal(matchesEntity(sunrise, state, new Set(['product:1'])), true);
});

test('pagination cannot leave the localized route or section and retains draft preview', () => {
  const href = 'https://example.com/zh/search?q=basket&preview_theme_id=42';
  assert.equal(paginationUrl('?page_a=2&section_id=s', href, 's').searchParams.get('preview_theme_id'), '42');
  for (const target of ['https://evil.example/zh/search?section_id=s', '/search?section_id=s', '?section_id=other']) assert.throws(() => paginationUrl(target, href, 's'));
});

test('favorites endpoint must stay on the shop proxy path without credential-bearing query strings', () => {
  const href = 'https://shop.example/zh/search';
  assert.equal(endpointUrl('/apps/yarn-favorites', href).origin, 'https://shop.example');
  for (const value of ['', 'https://evil.example/apps/favorites', '/admin', '/apps/favorites?token=secret']) assert.throws(() => endpointUrl(value, href));
});

test('search section renders the three groups and no longer ships the old filters', () => {
  const liquid = fs.readFileSync(path.join(__dirname, '../sections/yarn-search.liquid'), 'utf8');
  for (const group of ['yarn', 'kit', 'finished']) {
    assert.match(liquid, new RegExp(`data-search-group="${group}"`));
    assert.match(liquid, new RegExp(`data-search-tab="${group}"`));
  }
  assert.match(liquid, /shop\.metaobjects\.knit_kit\.values/);
  assert.match(liquid, /render 'yarn-filter-menus'/);
  assert.doesNotMatch(liquid, /inline_purchase|data-search-filter|'all,bag,scarf,home,toy'/);
});

test('2026-11-21: search supports 6-pill facets, stock, price bands, sorting and URL round-trip', () => {
  const yarnA = { ...sunrise, facets: ' color:variegated fiber:wool_blend thick:medium ', price: 1200, available: true, created: 200, order: 0 };
  const yarnB = { ...sunrise, id: '4', facets: ' color:variegated fiber:cotton thick:fine ', price: 450, available: false, created: 300, order: 1 };
  const state = stateFromSearch('?q=段染&ycb_fiber=wool_blend,cotton&filter.v.availability=1&filter.v.price.gte=500&filter.v.price.lte=1499&sort_by=price-ascending');
  assert.equal(hasFacetFilters(state), true);
  assert.equal(matchesEntity(yarnA, state), true);
  assert.equal(matchesEntity(yarnB, state), false);
  assert.equal(matchesEntity(bag, state), false);
  assert.deepEqual(stateFromSearch(urlWithState('https://example.com/zh/search', state).search), state);
  assert.deepEqual([yarnA, yarnB].sort((a, b) => compareEntities(a, b, 'price-ascending')).map((i) => i.id), ['4', '1']);
  assert.deepEqual([yarnA, yarnB].sort((a, b) => compareEntities(a, b, 'created-descending')).map((i) => i.id), ['4', '1']);
});

test('2026-11-21: directory page renders pure editorial shop directory with 3 category cards and 2 Header-aligned facet panels', () => {
  const dir = fs.readFileSync(path.join(__dirname, '../sections/main-list-collections.liquid'), 'utf8');
  assert.match(dir, /ydir__cats/);
  assert.match(dir, /ydir__panels/);
  assert.match(dir, /render 'yarn-facet-icon'/);
  assert.doesNotMatch(dir, /render 'yarn-pick-card'/);
});

test('#210: focusGroupTab hands focus to the active visible group tab and skips disabled or hidden tabs', () => {
  const calls = [];
  const makeTab = (group, { disabled = false, hidden = false } = {}) => ({
    dataset: { searchTab: group },
    disabled,
    hidden,
    focus() { calls.push(`focus:${group}`); },
  });
  const search = new YarnDiscoverySearch();
  search.tabs = [
    makeTab(''),
    makeTab('yarn'),
    makeTab('kit', { hidden: true }),
    makeTab('finished', { disabled: true }),
  ];
  search.focusGroupTab('yarn');
  search.focusGroupTab('kit');
  search.focusGroupTab('finished');
  assert.deepEqual(calls, ['focus:yarn']);
});

test('#210: show-all click focuses the yarn tab after expanding', () => {
  const source = fs.readFileSync(path.join(__dirname, '../assets/yarn-search.js'), 'utf8');
  assert.match(source, /listen\(this\.showAll, 'click', \(\) => \{\s*this\.setState\(\{ \.\.\.this\.state, group: 'yarn' \}\);[\s\S]*?this\.focusGroupTab\('yarn'\);\s*\}\);/);
});

test('2026-12-10: default search page follows Scheme C (compact hero, hidden default tabs, deduplicated themes, featured yarns and kits)', () => {
  const liquid = fs.readFileSync(path.join(__dirname, '../sections/yarn-search.liquid'), 'utf8');
  assert.match(liquid, /data-search-tabs aria-label="[^"]+"\{% if search\.terms == blank %\} hidden\{% endif %\}/);
  assert.match(liquid, /data-search-hot/);
  assert.match(liquid, /yd-search__theme-card/);
  assert.match(liquid, /used_theme_images/);
  assert.match(liquid, /yd-search__picks/);
  assert.match(liquid, /yd-search__browse-kits/);
  assert.match(liquid, /render 'yarn-pick-card', card_product: browse_product/);
  assert.equal((liquid.match(/assign browse_priority = false/g) || []).length, 3);
  assert.equal((liquid.match(/if browse_yarn_count == 1 -%\}\{%- assign browse_priority = true/g) || []).length, 3);
  assert.equal((liquid.match(/eager: true, priority: browse_priority, show_discount: true/g) || []).length, 3);
  assert.doesNotMatch(liquid, /yd-search__chip-count/);
  const js = fs.readFileSync(path.join(__dirname, '../assets/yarn-search.js'), 'utf8');
  assert.match(js, /this\.tabsNav\.hidden = !active/);
  assert.match(js, /this\.hotRow\.hidden = !showBrowseFallback/);
  const css = fs.readFileSync(path.join(__dirname, '../assets/yarn-search.css'), 'utf8');
  assert.doesNotMatch(css, /\.yd-search__kits \.yd-search__item \+ \.yd-search__item\s*\{\s*border-top:\s*0/, 'desktop kit cards must keep full 4-sided border on 2nd+ items');
});

test('search filter price bands are localized, active tags carry aria-label, and action button uses terracotta hover', () => {
  const menus = fs.readFileSync(path.join(__dirname, '../snippets/yarn-filter-menus.liquid'), 'utf8');
  assert.doesNotMatch(menus, /&lt;\s*¥500|¥1,500\+/);
  assert.match(menus, /'yarn_collection\.price_band_low'\s*\|\s*t/);
  assert.match(menus, /'yarn_collection\.price_band_mid'\s*\|\s*t/);
  assert.match(menus, /'yarn_collection\.price_band_high'\s*\|\s*t/);
  const liquid = fs.readFileSync(path.join(__dirname, '../sections/yarn-search.liquid'), 'utf8');
  assert.match(liquid, /data-label-remove=/);
  assert.match(liquid, /'yarn_collection\.tax_included'\s*\|\s*t/);
  assert.match(liquid, /render 'yarn-sort-menu'/);
  assert.doesNotMatch(liquid, /data-group-grams=|data-group-feature=/);
  const js = fs.readFileSync(path.join(__dirname, '../assets/yarn-search.js'), 'utf8');
  const filterBarJs = fs.readFileSync(path.join(__dirname, '../assets/yarn-filter-bar.js'), 'utf8');
  assert.match(js, /renderActiveTags\(/);
  assert.match(filterBarJs, /btn\.setAttribute\('aria-label',/);
  assert.match(js, /const hideYarnFacets = this\.state\.group === 'kit' \|\| this\.state\.group === 'finished'/);
  const css = fs.readFileSync(path.join(__dirname, '../assets/yarn-search.css'), 'utf8');
  assert.match(css, /\.yd-search__action\s*\{[^}]*background:\s*var\(--yarn-action\)/);
  assert.match(css, /\.yd-search__action:hover\s*\{[^}]*background:\s*var\(--yarn-action-strong\)/);
});

test('search normalizes katakana and hiragana interchangeably', () => {
  const mohair = { type: 'product', id: '9', group: 'yarn', title: 'エアリーモヘア ヤーン', summary: 'ふんわりウール', tags: '' };
  assert.equal(matchesEntity(mohair, queryState('もへあ')), true);
  assert.equal(matchesEntity(mohair, queryState('やーん')), true);
  assert.equal(matchesEntity(mohair, queryState('モヘア')), true);
  assert.equal(matchesEntity(mohair, queryState('うーる')), true);
  assert.equal(categoryForQuery('ぐらでーしょん', categories)?.name, '段染渐变');
});

test('2026-12-17: search hides yarn-only facet menus on kit/finished tabs and renders unprefixed price tags', () => {
  const mk = (tag, opts = {}) => {
    const classes = new Set();
    const attrs = new Map();
    const listeners = new Map();
    const el = {
      tagName: tag.toUpperCase(),
      hidden: Boolean(opts.hidden),
      disabled: false,
      textContent: opts.textContent || '',
      dataset: { ...(opts.dataset || {}) },
      children: [],
      classList: {
        toggle: (n, f) => {
          const on = f === undefined ? !classes.has(n) : Boolean(f);
          if (on) classes.add(n); else classes.delete(n);
        },
        contains: (n) => classes.has(n),
      },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
      addEventListener(t, fn) { (listeners.get(t) || listeners.set(t, []).get(t)).push(fn); },
      append(...nodes) { el.children.push(...nodes); },
      replaceChildren(...nodes) { el.children = [...nodes]; },
      querySelector: opts.querySelector || (() => null),
      querySelectorAll: () => [],
    };
    return el;
  };

  const origDoc = global.document;
  global.document = {
    documentElement: { lang: 'zh-CN' },
    createElement: (tag) => mk(tag),
    createTextNode: (text) => ({ textContent: String(text) }),
  };
  try {
    const menus = ['thick', 'color', 'fiber', 'works', 'price_stock', 'sort'].map((key) => mk('details', { dataset: { yfbMenu: key } }));
    const priceNameEl = mk('span', { textContent: '¥500–1499' });
    const priceBtn = mk('button', {
      dataset: { yfbPrice: 'filter.v.price.gte=500&filter.v.price.lte=1499' },
      querySelector: (sel) => (sel === '.yfb__opt-name' ? priceNameEl : null),
    });
    const activeWrap = mk('div');

    const search = new YarnDiscoverySearch();
    search.dataset = { groupThick: '粗细', groupColor: '花色', groupFiber: '材质', groupWorks: '想织什么', labelStock: '仅看现货', labelRemove: '关闭', labelClear: '清除全部' };
    search.toolbar = mk('div');
    search.menus = menus;
    search.optButtons = [];
    search.stockButton = null;
    search.priceButtons = [priceBtn];
    search.activeWrap = activeWrap;
    search.cards = [];
    search.entities = new Map();
    search.clearAllFilters = () => {};

    // Kit tab hides all 4 yarn-only menus and keeps price_stock visible; active price tag has no "价格：" prefix
    search.state = { ...queryState('围巾'), group: 'kit', price: 'filter.v.price.gte=500&filter.v.price.lte=1499' };
    search.updateFilterUI(new Set());
    for (const key of ['thick', 'color', 'fiber', 'works']) {
      assert.equal(menus.find((m) => m.dataset.yfbMenu === key).hidden, true, `${key} should hide on kit tab`);
    }
    assert.equal(menus.find((m) => m.dataset.yfbMenu === 'price_stock').hidden, false);
    assert.equal(activeWrap.children[0].children[0].textContent, '¥500–1499');

    // Switching back to yarn tab restores all 4 yarn-only menus
    search.state = { ...queryState('围巾'), group: 'yarn' };
    search.updateFilterUI(new Set());
    for (const key of ['thick', 'color', 'fiber', 'works']) {
      assert.equal(menus.find((m) => m.dataset.yfbMenu === key).hidden, false, `${key} should show on yarn tab`);
    }

    // Deep links to kit or finished tabs drop yarn-only facet params while keeping stock/price/sort
    const finishedDeep = stateFromSearch('?group=finished&ycb_thick=fine&ycb_beginner=1&filter.v.availability=1&sort_by=price-ascending');
    assert.equal(finishedDeep.group, 'finished');
    assert.deepEqual(finishedDeep.facets, { thick: [], color: [], fiber: [], works: [] });
    assert.equal(finishedDeep.beginner, false);
    assert.equal(finishedDeep.stock, true);
    assert.equal(finishedDeep.sort, 'price-ascending');
  } finally {
    global.document = origDoc;
  }
});

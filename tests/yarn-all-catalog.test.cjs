const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { VALID_TABS, readTab, matchesPrice, activeBand, readFacets, matchesItem, countOptions, sortItems } = require('../assets/yarn-all-catalog.js');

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
  assert.match(liquid, /paginate yac_yarn_col\.products by 250/);
  assert.match(liquid, /paginate yac_finished_col\.products by 250/);
  assert.match(liquid, /render 'yarn-pick-card', card_product: product, handmade: true, kind_badge: yac_finished_badge/);
  assert.match(liquid, /if yac_kit_total <= 2/);
  assert.doesNotMatch(liquid, /\| t: count:/, 'count triggers Shopify plural keys');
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
});

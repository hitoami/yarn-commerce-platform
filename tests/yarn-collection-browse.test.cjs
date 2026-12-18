const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { applyBand, activeBand, matchesPrice, matchesItem, readState, writeState, matches, countOptions, isFiltered, readEntry, needsImmediateRest } = require('../assets/yarn-collection-browse.js');

const params = (value) => new URLSearchParams(value);
const bands = ['filter.v.price.lte=499', 'filter.v.price.gte=500&filter.v.price.lte=1499', 'filter.v.price.gte=1500'];

test('a price band replaces both bounds and keeps category, stock and sort', () => {
  const next = applyBand(params('filter.p.m.yarn.texture=gid%3A1&filter.v.availability=1&filter.v.price.lte=499&sort_by=price-ascending&page=3&ycb_price=x'), bands[2]);
  assert.equal(next.get('filter.v.price.gte'), '1500');
  assert.equal(next.has('filter.v.price.lte'), false);
  assert.equal(next.get('filter.p.m.yarn.texture'), 'gid:1');
  assert.equal(next.get('filter.v.availability'), '1');
  assert.equal(next.get('sort_by'), 'price-ascending');
  assert.equal(next.has('page'), false);
  assert.equal(next.has('ycb_price'), false);
  assert.equal(applyBand(params('filter.v.price.gte=500'), '').has('filter.v.price.gte'), false);
});

test('the active band survives Shopify rewriting 500 as 500.0 and never matches a partial range', () => {
  assert.equal(activeBand(params('filter.v.price.gte=500.0&filter.v.price.lte=1499.0'), bands), bands[1]);
  assert.equal(activeBand(params('filter.v.price.gte=500'), bands), null);
  assert.equal(activeBand(params(''), bands), null);
});

test('the collection template uses the catalogue section, one entry per nav / homepage entrance, and LINE help', () => {
  const template = JSON.parse(fs.readFileSync('templates/collection.json', 'utf8').replace(/^\s*\/\*[\s\S]*?\*\//, ''));
  assert.deepEqual(template.order.map((key) => template.sections[key].type), ['yarn-collection-browse', 'yarn-line-contact']);
  const browse = template.sections[template.order[0]];
  assert.equal(browse.settings.handmade_collections, 'finished-goods');
  const entries = Object.values(browse.blocks).filter((block) => block.type === 'entry');
  const filters = entries.map((block) => block.settings.filter);
  for (const f of ['beginner:yes', 'color:variegated', 'color:solid', 'thick:fine', 'thick:medium', 'thick:chunky', 'works:sweater', 'works:hat', 'works:scarf', 'works:blanket', 'works:bag', 'works:doll']) assert.ok(filters.includes(f), f);
  for (const block of entries) for (const key of ['title', 'title_zh', 'title_en', 'lead', 'lead_zh', 'lead_en']) assert.ok(block.settings[key]?.trim(), `${block.settings.filter} ${key}`);
});

test('catalogue section reuses the shared yarn card and never invents placeholder products', () => {
  const liquid = fs.readFileSync('sections/yarn-collection-browse.liquid', 'utf8');
  assert.match(liquid, /render 'yarn-pick-card', card_product: product, beginner: cb_item_beginner, eager: cb_eager, card_line: true/);
  assert.match(liquid, /collection\.all_products_count == 0/);
  const placeholder = liquid.slice(liquid.indexOf('ycb-grid--placeholder'), liquid.indexOf('ycb-exits'));
  assert.doesNotMatch(placeholder, /product\.|price|money/);
  assert.doesNotMatch(liquid.split('{% schema %}')[0], /\| t: count:/, 'count triggers Shopify plural keys');
  const card = fs.readFileSync('snippets/yarn-pick-card.liquid', 'utf8');
  assert.match(card, /if card_line and card_product\.metafields\.yarn\.card_line\.value != blank/);
});

const NONE = { thick: [], color: [], fiber: [], works: [] };
const items = [
  ' thick:fine fiber:wool_blend color:solid ',
  ' thick:fine fiber:wool works:hat beginner:yes ',
  ' thick:medium fiber:wool works:hat ',
  ' thick:chunky fiber:synthetic beginner:yes ',
  ' fiber:cotton ',
];

test('2026-11-20: the top chips and the hand-feel map are gone; entry head, circles and unified 6-pill menus replace them', () => {
  const section = fs.readFileSync('sections/yarn-collection-browse.liquid', 'utf8').split('{% schema %}')[0];
  const menus = fs.readFileSync('snippets/yarn-filter-menus.liquid', 'utf8');
  for (const gone of ['data-ycb-chip=', 'data-ycb-view', 'yarn-collection-map', 'ycb-chips', 'data-ycb-cat=', 'all_categories']) assert.ok(!section.includes(gone), gone);
  for (const file of ['snippets/yarn-collection-map.liquid', 'snippets/yarn-pdp-map-link.liquid', 'snippets/yarn-weight-strand.liquid']) assert.ok(!fs.existsSync(file), file);
  assert.doesNotMatch(fs.readFileSync('sections/main-product.liquid', 'utf8'), /yarn-pdp-map-link/);
  // 页头换成入口；圆图按组切换；细筛使用共用单行胶囊下拉菜单，与导航同一组值。
  assert.match(section, /data-ycb-title/);
  assert.match(section, /<template data-ycb-entries>/);
  assert.match(section, /data-ycb-circles="\{\{ cb_circle_group \}\}"/);
  assert.match(section, /render 'yarn-filter-menus'/);
  assert.match(menus, /data-yfb-menu="\{\{ grp \}\}"/);
  assert.match(menus, /data-yfb-opt="\{\{ grp \}\}:\{\{ val \}\}"/);
  assert.match(section, /data-ycb-near/);
  const nav = fs.readFileSync('snippets/yarn-nav-facet-links.liquid', 'utf8');
  for (const [group, values] of Object.entries({ thick: 'fine,medium,chunky', color: 'solid,variegated', fiber: 'wool,wool_blend,cotton,synthetic', works: 'sweater,hat,scarf,blanket,bag,doll' })) {
    assert.ok(nav.includes(values.split(',').map((v) => `${group}:${v}`).join(',')), group);
    assert.ok(menus.includes(`${group}:${values}`), group);
  }
});

test('2026-11-20: the entry is the first ycb_* filter in the URL; options in one row OR, rows AND', () => {
  assert.equal(readEntry(params('ycb_color=variegated&ycb_fiber=wool,cotton')), 'color:variegated');
  assert.equal(readEntry(params('ycb_beginner=1&ycb_thick=fine')), 'beginner:yes');
  assert.equal(readEntry(params('sort_by=manual')), '');
  const state = readState(params('ycb_works=hat&ycb_fiber=wool,wool_blend&ycb_color=<script>'));
  assert.deepEqual(state.facets, { ...NONE, works: ['hat'], fiber: ['wool', 'wool_blend'] });
  assert.equal(state.entry, 'works:hat');
  assert.equal(matches(' fiber:wool_blend works:hat ', state), true, '同一行多选取并集');
  assert.equal(matches(' fiber:cotton works:hat ', state), false);
  assert.equal(matches(' fiber:wool ', state), false, '不同行取交集');
  assert.equal(matches(' fiber:wool ', readState(params('ycb_beginner=1'))), false);
  assert.equal(isFiltered(readState(params(''))), false);
  assert.equal(isFiltered(readState(params('ycb_thick=fine'))), true);
});

test('counts follow the other active filters (navigation and the collection page agree)', () => {
  const none = countOptions(items, readState(params('')));
  assert.equal(none.all, 5);
  assert.equal(none['thick:fine'], 2);
  assert.equal(none['beginner:yes'], 2);
  const wool = countOptions(items, readState(params('ycb_fiber=wool')));
  assert.equal(wool.all, 2);
  assert.equal(wool['thick:fine'], 1, '粗细的款数只算羊毛');
  assert.equal(wool['thick:chunky'] || 0, 0);
  assert.equal(wool['fiber:wool_blend'], 1, '同组的其他选项不被本组条件压成 0');
});

test('state rides the URL with the entry first; retired map / compare params are dropped', () => {
  const state = { ...readState(params('ycb_view=map&ycb_here=x&ycb_fiber=cotton&ycb_color=variegated')), entry: 'color:variegated' };
  const link = writeState(params('filter.v.availability=1&ycb_weight=3&ycb_cmp=a,b&ycb_view=map&ycb_here=x'), state);
  assert.equal(link.toString(), 'filter.v.availability=1&ycb_color=variegated&ycb_fiber=cotton');
  assert.equal(readEntry(link), 'color:variegated', '重开页面仍认得入口');
  assert.equal(writeState(params(''), { facets: { ...NONE, fiber: ['wool', 'cotton'] }, beginner: false, entry: '' }).toString(), 'ycb_fiber=wool%2Ccotton');
});

test('beginner option reads beginner-picks collection; all circles and filter options render for multi-page JS counting', () => {
  const section = fs.readFileSync('sections/yarn-collection-browse.liquid', 'utf8');
  const menus = fs.readFileSync('snippets/yarn-filter-menus.liquid', 'utf8');
  assert.match(section, /collections\['beginner-picks'\]\.products \| map: 'handle'/);
  assert.doesNotMatch(menus, /feature_grams|feature:fluffy|feature:crochet|grams:/);
  assert.doesNotMatch(section, /beginner_reason|ycb-reason/);
  assert.doesNotMatch(section, /unless cb_tokens contains cb_token -%\}\{%- continue/);
  const js = fs.readFileSync('assets/yarn-collection-browse.js', 'utf8');
  assert.match(js, /link\.parentElement\.hidden = token !== 'all' && n === 0 && !on/);
  assert.match(js, /button\.hidden = group === entryGroup\(\) \|\| \(\(baseCounts\[opt\] \|\| 0\) === 0 && !on\)/);
});

test('2026-12-09: list cards carry 4-group yarn-facets tokens (direct fiber/thickness presets) and 5-pill filter bar', () => {
  const section = fs.readFileSync('sections/yarn-collection-browse.liquid', 'utf8');
  const menus = fs.readFileSync('snippets/yarn-filter-menus.liquid', 'utf8');
  assert.match(section, /data-ycb-facets="\{%- if current_page == 1 and cb_handmade == false -%\}\{\{ cb_token_rows\[forloop\.index0\] \}\}\{%- else -%\}\{%- render 'yarn-facets', product: product, beginner_handles: cb_beginner_handles -%\}\{%- endif -%\}"/);
  assert.doesNotMatch(menus, /'small,mid,big'|feature_grams/);
  assert.match(section, /data-ycb-facet="\{\{ cb_facet_pair\[0\] \}\}:\{\{ cb_facet_value \}\}"/);
  assert.match(menus, /'yarn_collection\.price_and_stock' \| t/);
  assert.match(section, /unless cb_sort_keys contains cb_sort/);
  assert.match(menus, /data-yfb-stock="1"/);
  assert.match(menus, /data-yfb-price=/);
  const facets = fs.readFileSync('snippets/yarn-facets.liquid', 'utf8');
  for (const field of ['fiber', 'thickness', 'color_type', 'works']) assert.match(facets, new RegExp(`metafields\\.yarn\\.${field}`), field);
  for (const retired of ['fluffy', 'crochet', 'composition', 'ball_weight_g', 'ball_length_m']) assert.doesNotMatch(facets, new RegExp(`metafields\\.yarn\\.${retired}`), retired);
  const cardSpec = fs.readFileSync('snippets/yarn-card-spec.liquid', 'utf8');
  assert.match(cardSpec, /metafields\.yarn\.ball_weight_g/);
  assert.match(cardSpec, /metafields\.yarn\.ball_length_m/);
  assert.doesNotMatch(cardSpec, /metafields\.yarn\.spec_line/);
});

test('2026-11-21: client-side price band and stock matching work cleanly on collection items', () => {
  assert.equal(matchesPrice(450, bands[0]), true);
  assert.equal(matchesPrice(500, bands[0]), false);
  assert.equal(matchesPrice(1200, bands[1]), true);
  assert.equal(matchesPrice(1500, bands[2]), true);
  const sample = { tokens: ' color:variegated fiber:wool ', price: 1200, available: true };
  const soldOut = { tokens: ' color:variegated fiber:wool ', price: 1200, available: false };
  const state = { facets: { ...NONE, color: ['variegated'] }, beginner: false, entry: 'color:variegated', inStock: true, priceBand: bands[1] };
  assert.equal(matchesItem(sample, state), true);
  assert.equal(matchesItem(soldOut, state), false);
  assert.equal(matchesItem(soldOut, state, 'stock'), true);
});

test('366: collection pages use the translated collection name in <title>', () => {
  assert.match(fs.readFileSync('layout/theme.liquid', 'utf8'), /template\.name == 'collection' and collection\.title != blank/);
});

test('2026-12-09: yarn-facets renders exact tokens for 3-tier thickness and 4-option fiber presets', async () => {
  const { Liquid } = require('liquidjs');
  const engine = new Liquid({ root: ['snippets'], extname: '.liquid' });
  const render = async (yarn) => (await engine.renderFile('yarn-facets', { product: { handle: 'p', metafields: { yarn } }, beginner_handles: [] })).trim();
  assert.equal(await render({ thickness: { value: '轻柔细线' }, fiber: { value: '羊毛' } }), 'thick:fine fiber:wool');
  assert.equal(await render({ thickness: { value: '粗细适中' }, fiber: { value: '羊毛混纺' } }), 'thick:medium fiber:wool_blend');
  assert.equal(await render({ thickness: { value: '蓬蓬粗线' }, fiber: { value: '棉' } }), 'thick:chunky fiber:cotton');
  assert.equal(await render({ thickness: { value: '中粗（蓬松）' }, fiber: { value: '合成纤维' }, color_type: { type: 'single_line_text_field', value: '段染渐变' }, works: { value: ['毛衣', '包包'] } }), 'thick:medium fiber:synthetic color:variegated works:sweater works:bag');
});

test('2026-12-16: all catalog switcher circles use unified hand-drawn yarn-facet-icon badges and sync works nav/breadcrumb state', () => {
  const section = fs.readFileSync('sections/yarn-collection-browse.liquid', 'utf8');
  const js = fs.readFileSync('assets/yarn-collection-browse.js', 'utf8');
  const filterCss = fs.readFileSync('assets/yarn-filter-bar.css', 'utf8');
  const facetIcon = fs.readFileSync('snippets/yarn-facet-icon.liquid', 'utf8');

  // Every switcher circle (all, beginner, works, color, thick, fiber) renders the same hand-drawn SVG icon badge as the navbar.
  assert.match(facetIcon, /elsif group == 'all'/);
  assert.match(section, /render 'yarn-facet-icon', group: 'all', value: 'all', uid: cb_icon_uid/);
  assert.match(section, /render 'yarn-facet-icon', group: cb_item_group, value: cb_value, uid: cb_icon_uid/);
  assert.match(section, /works:beginner:yes,works:sweater/);
  assert.doesNotMatch(section, /assign cb_circle_image/);

  // Unified naming & works/beginner breadcrumb + active navbar state sync.
  assert.match(section, /'yarn_collection\.nav_finished' \| t/);
  assert.match(section, /'yarn_collection\.directory_yarn_group' \| t/);
  assert.match(section, /data-ycb-crumb-parent/);
  assert.match(js, /function syncHeaderActive\(/);
  assert.match(js, /YarnHeaderMenu-works/);
  assert.match(js, /token === 'beginner:yes'/);

  // Clean no-filter toolbar (no orphan vertical divider) and mobile filter right-edge fade.
  assert.match(section, /yfb__bar--no-filters/);
  assert.match(filterCss, /\.yfb__bar--no-filters/);
  assert.match(filterCss, /mask-image:\s*linear-gradient/);

  // Finished-goods collection gets dedicated LINE help copy instead of yarn-ball copy.
  const template = JSON.parse(fs.readFileSync('templates/collection.json', 'utf8').replace(/^\s*\/\*[\s\S]*?\*\//, ''));
  assert.equal(template.sections['line-help'].settings.finished_collections, 'finished-goods');
  assert.ok(template.sections['line-help'].settings.finished_heading_zh);
  assert.ok(template.sections['line-help'].settings.finished_heading_en);
  assert.ok(template.sections['line-help'].settings.finished_heading);
});

test('collection browse avoids hardcoded Chinese fallback and top wave gap, and shows discount badges alongside color count', () => {
  const js = fs.readFileSync('assets/yarn-collection-browse.js', 'utf8');
  assert.doesNotMatch(js, /'仅看现货'/);
  const css = fs.readFileSync('assets/yarn-collection-browse.css', 'utf8');
  assert.doesNotMatch(css, /@media\s*\(min-width:\s*750px\)\s*\{[^}]*\.ycb\s*\{\s*padding-top:/);
  const card = fs.readFileSync('snippets/yarn-pick-card.liquid', 'utf8');
  assert.doesNotMatch(card, /unless card_has_was[\s\S]*yarn-card-color-count/);
});

test('collection browse defers multi-page loadRest until idle unless URL carries filter/sort params', () => {
  assert.equal(needsImmediateRest(params('')), false);
  assert.equal(needsImmediateRest(params('utm_source=ig')), false);
  assert.equal(needsImmediateRest(params('ycb_color=variegated')), true);
  assert.equal(needsImmediateRest(params('ycb_beginner=1')), true);
  assert.equal(needsImmediateRest(params('filter.v.availability=1')), true);
  assert.equal(needsImmediateRest(params('filter.v.price.lte=499')), true);
  assert.equal(needsImmediateRest(params('sort_by=price-ascending')), true);

  const js = fs.readFileSync('assets/yarn-collection-browse.js', 'utf8');
  assert.match(js, /requestIdleCallback\(/);
  assert.match(js, /timeout:\s*2500/);
  assert.match(js, /if \(menu\.open && !restLoaded\) triggerRestLoad\(\)/);
});

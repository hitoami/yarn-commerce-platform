const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const read = (p) => fs.readFileSync(p, 'utf8');

test('all-catalog finished group has bottom switch button, pagination reveal, fallback link, and single-tab badge suppression', () => {
  const tpl = read('snippets/yarn-all-catalog.liquid');
  const js = read('assets/yarn-all-catalog.js');
  const css = read('assets/yarn-all-catalog.css');

  assert.match(tpl, /data-yac-switch="finished"/);
  assert.match(tpl, /data-yac-finished-grid[^>]*data-yac-step=/);
  assert.match(tpl, /data-yac-finished-reveal/);
  assert.match(tpl, /data-yac-finished-all-link/);
  assert.match(js, /finishedRevealBtn/);
  assert.match(js, /finishedLimit/);
  assert.match(css, /\.yac\[data-yac-tab='finished'\]\s+\.yx-product-card__badge--kind\s*\{\s*display:\s*none;\s*\}/);
  assert.match(css, /\.yac\[data-yac-tab='kit'\]\s+\.yx-project-pick__badge\s*\{\s*display:\s*none;\s*\}/);
});

test('directory and collection browse fix stale finished copy, 78->48 count drop, and mixed-collection handmade detection', () => {
  const dir = read('sections/main-list-collections.liquid');
  const browse = read('sections/yarn-collection-browse.liquid');
  const browseJs = read('assets/yarn-collection-browse.js');

  assert.match(dir, /yarn_collection\.directory_finished_desc_live/);
  assert.match(browse, /data-ycb-total="\{\{\s*paginate\.items\s*\}\}"/);
  assert.match(browse, /render 'yarn-product-kind', product: product/);
  assert.match(browseJs, /initialTotal/);
  assert.match(browseJs, /displayTotal/);
});

test('search page renders default finished browse section, kit category tags, mobile cart entry, and non-zero tab counts under yarn facets', () => {
  const search = read('sections/yarn-search.liquid');
  const searchJs = read('assets/yarn-search.js');

  assert.match(search, /search_browse_finished/);
  assert.match(search, /data-cart-bubble-mirror/);
  assert.match(search, /data-tags="[^"]*材料包[^"]*編みキット[^"]*kit/);
  assert.match(searchJs, /nonYarnTabState/);
  assert.match(searchJs, /hideForKit/);
});

test('Plan A card add-to-cart uses lightweight bubble-only add + async drawer refresh + immediate tactile loading state', () => {
  const actions = read('assets/yarn-card-actions.js');
  const cardsCss = read('assets/yarn-cards.css');

  assert.match(actions, /sections:\s*includeDrawer\s*\?\s*'cart-drawer,cart-icon-bubble'\s*:\s*'cart-icon-bubble'/);
  assert.match(actions, /refreshCartDrawerAsync/);
  assert.match(actions, /visibleCartBubble/);
  assert.match(actions, /data-cart-bubble-mirror/);
  assert.match(cardsCss, /@keyframes\s+yx-loading-pulse/);
  assert.match(cardsCss, /\.yx-card-cart\[data-state='loading'\]::after/);
});

test('inventory quantity caps are enforced across PDP, favorites buy row, and quick-add sheet', () => {
  const pdp = read('sections/main-product.liquid');
  const buy = read('snippets/yarn-card-buy.liquid');
  const qaData = read('sections/yarn-quick-add-data.liquid');
  const qaJs = read('assets/yarn-quick-add-sheet.js');

  assert.match(pdp, /qty_effective_max/);
  assert.match(buy, /buy_max/);
  assert.match(buy, /data-card-quick-add=/);
  assert.match(qaData, /"max_qty":/);
  assert.match(qaJs, /function variantMaxQty/);
});

test('PDP and kit pages align policies, tax notice, mobile buy visibility, favorite heart fill, and crosslink touch target', () => {
  const pdp = read('sections/main-product.liquid');
  const kit = read('sections/yarn-kit-page.liquid');
  const pdpCss = read('assets/yarn-pdp.css');
  const ctxCss = read('assets/yarn-product-context.css');
  const fav = read('snippets/yarn-favorite-button.liquid');
  const cross = read('snippets/yarn-kit-crosslinks.liquid');

  assert.match(pdp, /product_kind == 'finished' and block\.settings\.icon == 'leaf'/);
  assert.match(pdp, /pdp_sold_out_finished_note/);
  assert.match(kit, /yarn_project\.kit_total_tax/);
  assert.match(kit, /yk-pdp-policies/);
  assert.doesNotMatch(pdpCss, /product-info\.yarn-product-page--yarn\s+\.product-form__buttons\s*\{?\s*display:\s*none/);
  assert.match(ctxCss, /\.yx-exit--compact\s*>\s*\.yx-exit__cta[\s\S]*?min-height:\s*var\(--yarn-touch\)/);
  assert.doesNotMatch(fav, /icon-heart\.svg/);
  assert.doesNotMatch(cross, /icon-arrow\.svg/);
});

test('cart page and cart drawer stay in sync, include addons on /cart, and merge variant stock for spare-ball prompt', () => {
  const cartJs = read('assets/cart.js');
  const mainCart = read('sections/main-cart-items.liquid');
  const addons = read('snippets/yarn-cart-addons.liquid');
  const addonCard = read('snippets/yarn-cart-addon-card.liquid');

  assert.match(cartJs, /'cart-drawer-items'/);
  assert.match(cartJs, /main-cart-footer/);
  assert.match(mainCart, /render 'yarn-cart-addons', part: 'spare'/);
  assert.match(mainCart, /render 'yarn-cart-addons', part: 'addons'/);
  assert.match(addons, /spare_variant_total/);
  assert.match(addonCard, /data-card-quick-add=/);
});

test('PDP quantity boundaries keep max=0 instead of removing max when remaining stock in cart is exhausted', () => {
  const productInfoJs = read('assets/product-info.js');
  assert.match(productInfoJs, /const max = data\.max === null \? null : Math\.max\(0, data\.max - data\.cartQuantity\);/);
  assert.match(productInfoJs, /if \(max !== null\) \{\s*this\.quantityInput\.max = max;/);
});

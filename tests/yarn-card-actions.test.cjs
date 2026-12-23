const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { Liquid } = require('liquidjs');

const read = (path) => fs.readFileSync(path, 'utf8');
const productCards = ['snippets/yarn-pick-card.liquid', 'snippets/card-product.liquid'];

function createLiquidEngine() {
  const engine = new Liquid({ root: ['snippets'], extname: '.liquid' });
  engine.registerFilter('inline_asset_content', () => '<svg/>');
  engine.registerFilter('image_url', (img) => (typeof img === 'string' ? img : (img && img.src) || '/img/sample.jpg'));
  engine.registerFilter('image_tag', (u) => `<img src="${u}">`);
  engine.registerFilter('money', (v) => `¥${Math.round(Number(v) / 100)}`);
  engine.registerFilter('money_without_trailing_zeros', (v) => `¥${Math.round(Number(v) / 100)}`);
  engine.registerFilter('t', (k, ...args) => {
    const countArg = args.find((a) => Array.isArray(a) && a[0] === 'count');
    return countArg ? `${k}:${countArg[1]}` : k;
  });
  return engine;
}

test('every product card and kit card renders both the favorite heart and quick-add cart button once', () => {
  for (const path of productCards) {
    const source = read(path);
    assert.equal(source.match(/render 'yarn-favorite-button'[^%]*modifier: 'yx-card-fav'/g)?.length, 1, `${path} heart`);
    assert.equal(source.match(/render 'yarn-card-cart'/g)?.length, 1, `${path} add-to-cart`);
  }
  const pickCard = read('snippets/yarn-pick-card.liquid');
  assert.match(pickCard, /render 'yarn-card-cart'[^%]*placement: 'media'/);
  assert.doesNotMatch(pickCard, /yx-product-card__buy/, 'cart button floats on photo corner instead of hanging below text');

  const kitCard = read('snippets/yarn-project-pick-card.liquid');
  assert.equal(kitCard.match(/render 'yarn-favorite-button'[^%]*modifier: 'yx-card-fav'/g)?.length, 1, 'kit card heart');
  assert.equal(kitCard.match(/render 'yarn-kit-card-cart'(?![^%]*mode: 'wide')/g)?.length, 1, 'kit card media add-to-cart');
  assert.equal(kitCard.match(/render 'yarn-kit-card-cart'[^%]*mode: 'wide'/g)?.length, 1, 'kit card favorites wide add-to-cart');
});

test('card wrappers do not add duplicate hearts, and Rise quick-add never shows beside the cart button', () => {
  assert.doesNotMatch(read('snippets/yarn-search-product.liquid'), /yarn-favorite-button/);
  assert.doesNotMatch(read('sections/yarn-kit-list.liquid'), /yarn-favorite-button/);
  assert.doesNotMatch(read('sections/yarn-search.liquid'), /yarn-favorite-button/);
  assert.match(read('snippets/card-product.liquid'), /{%- if card_product and card_product != empty -%}\n(?:.*\n)?\s*{%- assign quick_add = 'none' -%}/);
});

test('yarn-card-cart supports all priced product kinds: single-variant instant add, multi-variant quick-add, and sold-out rules', async () => {
  const engine = createLiquidEngine();
  const renderCart = (cart_product, extra = {}) =>
    engine.renderFile('yarn-card-cart', { cart_product, cart_url: '/products/x', ...extra });

  const singleYarn = {
    id: 1,
    handle: 'undyed-wool',
    title: '白胚纯羊毛线',
    type: '毛线',
    price: 88000,
    available: true,
    url: '/products/undyed-wool',
    featured_image: { src: '/img/wool.jpg' },
    variants: [{ id: 101 }],
    selected_or_first_available_variant: { id: 101 },
    metafields: { yarn: {} },
  };
  const singleHtml = await renderCart(singleYarn, { placement: 'media' });
  assert.match(singleHtml, /class="yx-card-cart yx-card-cart--media"/);
  assert.match(singleHtml, /data-card-add="101"/);
  assert.match(singleHtml, /yx-card-cart__plus/);

  const multiYarn = {
    ...singleYarn,
    handle: 'snow-yarn',
    title: '雪宝毛绒线',
    variants: [{ id: 201 }, { id: 202 }],
    selected_or_first_available_variant: { id: 201 },
  };
  const multiHtml = await renderCart(multiYarn, {
    placement: 'media',
    target_variant: { id: 202, price: 72000, available: true, featured_image: { src: '/img/v202.jpg' } },
  });
  assert.match(multiHtml, /<a[\s\S]*class="yx-card-cart yx-card-cart--media"/);
  assert.match(multiHtml, /data-card-quick-add="snow-yarn"/);
  assert.match(multiHtml, /data-quick-variant="202"/);
  assert.match(multiHtml, /href="\/products\/x"/);

  const soldOutYarn = { ...singleYarn, available: false };
  assert.equal((await renderCart(soldOutYarn, { placement: 'media' })).trim(), '', 'media placement omits cart button when sold out');
  assert.match(await renderCart(soldOutYarn), /<button class="yx-card-cart" type="button" disabled/, 'inline placement keeps disabled button when sold out');
});

test('yarn-kit-card-cart supports single-colorway direct batch add, multi-colorway quick-add sheet, and sold-out omission', async () => {
  const engine = createLiquidEngine();
  const makeCw = (name, id, qty, price, available = true) => ({
    name: { value: name },
    image: { value: { src: `/img/${id}.jpg` } },
    yarn_1: {
      value: {
        id,
        title: name,
        price,
        available,
        inventory_management: 'shopify',
        inventory_policy: 'deny',
        inventory_quantity: available ? 10 : 0,
        product: { title: '雪宝毛线' },
      },
    },
    qty_1: { value: qty },
    yarn_2: { value: null },
    qty_2: { value: 0 },
    yarn_3: { value: null },
    qty_3: { value: 0 },
  });

  const singleCwKit = {
    system: { id: '501', handle: 'fluffy-scarf', url: '/pages/kits/fluffy-scarf' },
    colorways: { value: [makeCw('奶油白', 801, 2, 90000, true)] },
  };
  const singleHtml = await engine.renderFile('yarn-kit-card-cart', {
    kit: singleCwKit,
    kit_state: 'ready',
    kit_title: '蓬松围巾材料包',
    kit_cover: { src: '/img/kit.jpg' },
  });
  assert.match(singleHtml, /data-kit-card-add/);
  assert.match(singleHtml, /data-kit-handle="fluffy-scarf"/);
  assert.match(singleHtml, /(?:&quot;|&#34;)id(?:&quot;|&#34;):801,(?:&quot;|&#34;)quantity(?:&quot;|&#34;):2/);

  const multiCwKit = {
    system: { id: '502', handle: 'bucket-bag', url: '/pages/kits/bucket-bag' },
    colorways: { value: [makeCw('奶油白', 801, 2, 90000, true), makeCw('燕麦棕', 802, 2, 90000, false)] },
  };
  const multiHtml = await engine.renderFile('yarn-kit-card-cart', {
    kit: multiCwKit,
    kit_state: 'ready',
    kit_title: '水桶包材料包',
    kit_cover: { src: '/img/bag.jpg' },
  });
  assert.match(multiHtml, /data-kit-quick-add/);
  assert.match(multiHtml, /data-kit-handle="bucket-bag"/);
  assert.match(multiHtml, /data-kit-colorways=/);

  const soldOutHtml = await engine.renderFile('yarn-kit-card-cart', {
    kit: singleCwKit,
    kit_state: 'sold_out',
    kit_title: '售罄材料包',
    kit_cover: { src: '/img/kit.jpg' },
  });
  assert.equal(soldOutHtml.trim(), '');
});

test('header heart shows favorites count and all card cart snippets reuse the header cart icon', () => {
  const header = read('sections/header.liquid');
  assert.match(header, /data-favorites-header[\s\S]*data-label-count="{{ 'yarn_discovery\.favorites_count' \| t: number: '__N__' }}"/);
  assert.match(header, /<div class="cart-count-bubble yarn-favorites-count" data-favorites-count aria-hidden="true" hidden><\/div>/);
  assert.match(read('assets/yarn-favorites.js'), /querySelectorAll\('\[data-favorites-header\]'\)[\s\S]*has-favorites/);
  assert.match(read('assets/yarn-card-actions.js'), /addEventListener\('yarn:favorite-toggled'/);
  for (const path of ['snippets/yarn-card-cart.liquid', 'snippets/yarn-kit-card-cart.liquid', 'snippets/yarn-card-buy.liquid']) {
    assert.match(read(path), /'icon-cart-empty\.svg' \| inline_asset_content/, `${path} header cart icon`);
  }
});

test('handmade yarn-pick-card keeps stock badge thresholds (<=3) and shows floating media cart only when available', async () => {
  const engine = createLiquidEngine();
  const renderHandmade = (qty, available = qty > 0) =>
    engine.renderFile('yarn-pick-card', {
      handmade: true,
      request: { page_type: 'index' },
      card_product: {
        id: 99,
        handle: 'scarf-1',
        title: '【纯手工制作】钩针渐变方格围巾｜そらいろ雲',
        type: '手工成品',
        url: '/products/scarf-1',
        price: 400000,
        compare_at_price: null,
        available,
        featured_image: { src: '/img/scarf.jpg', alt: '' },
        metafields: { yarn: {} },
        collections: [{ handle: 'finished-goods' }],
        variants: [{ id: 991, inventory_management: 'shopify', inventory_quantity: qty }],
        selected_or_first_available_variant: { id: 991 },
      },
    });

  for (const qty of [10, 6, 5, 4]) {
    const html = await renderHandmade(qty);
    assert.doesNotMatch(html, /yx-product-card__stock/, `qty=${qty} should not show stock badge`);
    assert.match(html, /class="yx-card-cart yx-card-cart--media"[\s\S]*data-card-add="991"/, `qty=${qty} renders media quick-add`);
  }

  for (const qty of [3, 2]) {
    const html = await renderHandmade(qty);
    assert.match(html, new RegExp(`<span class="yx-product-card__stock">yarn_project\\.card_stock_left:${qty}<\\/span>`));
    assert.doesNotMatch(html, /yx-product-card__stock--last|yx-product-card__stock--out/);
  }

  const lastOne = await renderHandmade(1);
  assert.match(lastOne, /<span class="yx-product-card__stock yx-product-card__stock--last">yarn_project\.card_stock_last_one<\/span>/);

  const soldOut = await renderHandmade(0, false);
  assert.match(soldOut, /<span class="yx-product-card__stock yx-product-card__stock--out">yarn_project\.card_sold_out<\/span>/);
  assert.match(soldOut, /yx-product-card__price--muted/);
  assert.doesNotMatch(soldOut, /yx-card-cart--media/, 'sold-out handmade card omits media cart button');
});

test('layout mounts shared Quick-Add dialog once and yarn-card-actions supports YarnScrollLock and favorites stepper', () => {
  assert.match(read('layout/theme.liquid'), /render 'yarn-card-quick-add'/);
  const quickDialog = read('snippets/yarn-card-quick-add.liquid');
  assert.match(quickDialog, /<dialog[\s\S]*id="YarnQuickAddDialog"/);

  const actionsJs = read('assets/yarn-card-actions.js');
  const sheetJs = read('assets/yarn-quick-add-sheet.js');
  assert.match(quickDialog, /data-sheet-src="\{\{\s*'yarn-quick-add-sheet\.js'\s*\|\s*asset_url\s*\}\}"/);
  assert.match(sheetJs, /YarnScrollLock\?\.lock\('quick-add'\)/);
  assert.match(sheetJs, /YarnScrollLock\?\.unlock\('quick-add'\)/);
  assert.match(actionsJs, /const qty = quantityFor\(button\)/);
  assert.match(actionsJs, /burstSparks\(/);
  assert.match(actionsJs, /floatDelta\(/);

  const cardsCss = read('assets/yarn-cards.css');
  assert.match(cardsCss, /\.yx-action-spark\b/);
  assert.match(cardsCss, /\.yx-action-float\b/);
  assert.match(cardsCss, /@keyframes yx-added-pop\b/);
  assert.match(cardsCss, /@keyframes yx-unpop\b/);

  // Regression guard: favorite pop & unpop must animate the inner svg (never button-level transform) so they cannot collide with :hover scale and cause jump/displacement; :active must come after :hover; pulse ring must stay unclipped inside card media margins.
  assert.match(cardsCss, /\.yarn-favorite\.yx-card-fav\.is-unpopping\s+svg\s*\{[^}]*yx-unpop/);
  assert.doesNotMatch(cardsCss, /\.yarn-favorite\.yx-card-fav\.is-unpopping\s*\{[^}]*animation\s*:/);
  const favSvg = cardsCss.match(/\.yarn-favorite\.yx-card-fav\s+svg\s*\{([^}]*)\}/)?.[1] || '';
  assert.match(favSvg, /display:\s*block/);
  assert.match(favSvg, /width:\s*20px;\s*height:\s*20px/);
  assert.match(favSvg, /transform-origin:\s*center/);
  const hoverIdx = cardsCss.indexOf('.yarn-favorite.yx-card-fav:hover');
  const activeIdx = cardsCss.indexOf('.yarn-favorite.yx-card-fav:active');
  assert.ok(hoverIdx > -1 && activeIdx > hoverIdx, ':active must appear after :hover so press feedback is not shadowed');
  const ringEnd = Number(cardsCss.match(/@keyframes yx-ring\b[^\n]*100%\s*\{[^}]*scale\(([0-9.]+)\)/)?.[1] || 99);
  assert.ok(ringEnd <= 1.35, `yx-ring peak scale (${ringEnd}) must stay within card corner margin without clipping`);

  // Regression guard: media wrappers must never create a stacking context (e.g. isolation: isolate) that traps heart/cart buttons beneath .yx-product-card__link::after (z-index: 1).
  const prodMedia = cardsCss.match(/\.yx-product-card__media\s*\{([^}]*)\}/)?.[1] || '';
  const kitMedia = cardsCss.match(/\.yx-project-pick__media\s*\{([^}]*)\}/)?.[1] || '';
  assert.doesNotMatch(prodMedia, /isolation\s*:\s*isolate|z-index\s*:\s*0\b/);
  assert.doesNotMatch(kitMedia, /isolation\s*:\s*isolate|z-index\s*:\s*0\b/);

  const buy = read('snippets/yarn-card-buy.liquid');
  assert.match(buy, /<label><span class="visually-hidden">[^<]*<\/span><input type="number" inputmode="numeric" min="1" max="\{\{ buy_max \}\}" value="1" data-card-qty><\/label>/);
  assert.match(buy, /data-qty-step="-1"[\s\S]*data-qty-step="1"[\s\S]*data-card-add=/);
  assert.match(read('snippets/yarn-pick-card.liquid'), /render 'yarn-card-buy', buy_product: card_product/);
  assert.match(read('assets/yarn-search.js'), /this\.classList\.toggle\('is-favorites', isFavorites\)/);
});

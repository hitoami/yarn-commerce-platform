const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const read = (path) => fs.readFileSync(path, 'utf8');
const productCards = ['snippets/yarn-pick-card.liquid', 'snippets/card-product.liquid'];

test('#161 every product card renders the card heart once; yarn-pick-card omits bottom cart bag (2026-12-15 Scheme A)', () => {
  for (const path of productCards) {
    const source = read(path);
    assert.equal(source.match(/render 'yarn-favorite-button'[^%]*modifier: 'yx-card-fav'/g)?.length, 1, `${path} heart`);
  }
  assert.doesNotMatch(read('snippets/yarn-pick-card.liquid'), /render 'yarn-card-cart'|yx-product-card__buy/, 'yarn-pick-card matches yarn card layout with no bottom shopping bag');
  assert.equal(read('snippets/card-product.liquid').match(/render 'yarn-card-cart'/g)?.length, 1, 'card-product add-to-cart');
});

test('#161 card wrappers do not add a second heart, and Rise quick-add never shows beside the cart button', () => {
  assert.doesNotMatch(read('snippets/yarn-search-product.liquid'), /yarn-favorite-button/);
  assert.match(read('snippets/card-product.liquid'), /{%- if card_product and card_product != empty -%}\n(?:.*\n)?\s*{%- assign quick_add = 'none' -%}/);
});

test('#161 the cart button covers single-variant add, multi-variant link and sold-out states', () => {
  const cart = read('snippets/yarn-card-cart.liquid');
  assert.match(cart, /cart_product\.available == false -%}\s*<button class="yx-card-cart" type="button" disabled/);
  assert.match(cart, /cart_product\.variants\.size == 1 -%}\s*<button[\s\S]*data-card-add=/);
  assert.match(cart, /{%- else -%}\s*<a class="yx-card-cart" href="{{ (?:cart_url \| default: )?cart_product\.url }}"/);
});

test('#169 the cart button only renders for finished goods, judged like search grouping', async () => {
  const cart = read('snippets/yarn-card-cart.liquid');
  const pickCard = read('snippets/yarn-pick-card.liquid');
  assert.match(cart, /render 'yarn-discovery-product-kind', product: cart_product/);
  assert.doesNotMatch(cart, /card_kind/);
  assert.doesNotMatch(pickCard, /render 'yarn-card-cart'[^%]*card_kind/);
  assert.match(cart, /{%- if cart_product\.price > 0 and cart_kind contains 'finished' -%}/);

  const { Liquid } = require('liquidjs');
  const engine = new Liquid({ root: ['snippets'], extname: '.liquid' });
  engine.registerFilter('inline_asset_content', () => '<svg/>');
  engine.registerFilter('t', (k) => k);
  const renderCart = (cart_product, extra = {}) => engine.renderFile('yarn-card-cart', { cart_product, cart_url: '/products/x', ...extra });
  const titleFinished = { id: 1, title: '手编围巾完成品', type: '', price: 2000, available: true, url: '/products/x', variants: [{ id: 11 }], selected_or_first_available_variant: { id: 11 }, collections: [], metafields: { yarn: {} } };
  assert.match(await renderCart(titleFinished, { card_kind: 'yarn' }), /data-card-add="11"/, 'title 完成品 still renders cart button even if card_kind is passed');
  const forcedMaterials = { ...titleFinished, type: '手工成品', metafields: { yarn: { discovery_kind: { value: 'materials' } } } };
  assert.equal((await renderCart(forcedMaterials, { card_kind: 'finished' })).trim(), '', 'discovery_kind=materials hides cart button even if card_kind is finished');
});

test('#175 the header heart shows the favorites count and the card cart reuses the header cart icon', () => {
  const header = read('sections/header.liquid');
  assert.match(header, /data-favorites-header[\s\S]*data-label-count="{{ 'yarn_discovery\.favorites_count' \| t: number: '__N__' }}"/);
  assert.match(header, /<div class="cart-count-bubble yarn-favorites-count" data-favorites-count aria-hidden="true" hidden><\/div>/);
  assert.match(read('assets/yarn-favorites.js'), /querySelectorAll\('\[data-favorites-header\]'\)[\s\S]*has-favorites/);
  assert.match(read('assets/yarn-card-actions.js'), /addEventListener\('yarn:favorite-toggled'/);
  for (const path of ['snippets/yarn-card-cart.liquid', 'snippets/yarn-card-buy.liquid']) {
    assert.match(read(path), /'icon-cart-empty\.svg' \| inline_asset_content/, `${path} header cart icon`);
  }
});

test('2026-12-15 Scheme A: handmade yarn-pick-card hides stock badge at >=4, shows left at 2-3, last-one at 1, sold-out at 0, and never renders cart bag', async () => {
  const { Liquid } = require('liquidjs');
  const engine = new Liquid({ root: ['snippets'], extname: '.liquid' });
  engine.registerFilter('inline_asset_content', () => '<svg/>');
  engine.registerFilter('image_url', () => '/img/scarf.jpg');
  engine.registerFilter('image_tag', (u) => `<img src="${u}">`);
  engine.registerFilter('money', (v) => `¥${Math.round(Number(v) / 100)}`);
  engine.registerFilter('t', (k, ...args) => {
    const countArg = args.find((a) => Array.isArray(a) && a[0] === 'count');
    return countArg ? `${k}:${countArg[1]}` : k;
  });

  const renderHandmade = (qty, available = qty > 0) =>
    engine.renderFile('yarn-pick-card', {
      handmade: true,
      request: { page_type: 'index' },
      card_product: {
        id: 99,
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
    assert.doesNotMatch(html, /yx-card-cart|yx-product-card__buy/, `qty=${qty} should not show bottom bag`);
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
});

test('#175 favorites cards carry a 1–99 quantity stepper wired to the add button', () => {
  const buy = read('snippets/yarn-card-buy.liquid');
  assert.match(buy, /<label><span class="visually-hidden">[^<]*<\/span><input type="number" inputmode="numeric" min="1" max="99" value="1" data-card-qty><\/label>/);
  assert.match(buy, /data-qty-step="-1"[\s\S]*data-qty-step="1"[\s\S]*data-card-add=/);
  assert.match(read('snippets/yarn-pick-card.liquid'), /render 'yarn-card-buy', buy_product: card_product/);
  assert.match(read('assets/yarn-card-actions.js'), /quantity: quantityFor\(button\)/);
  assert.match(read('assets/yarn-search.js'), /this\.classList\.toggle\('is-favorites', isFavorites\)/);
});

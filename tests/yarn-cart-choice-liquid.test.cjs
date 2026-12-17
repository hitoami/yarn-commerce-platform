const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Liquid } = require('liquidjs');

function createEngine() {
  const engine = new Liquid({ root: path.resolve('snippets'), extname: '.liquid' });
  engine.registerTag('paginate', {
    parse(tagToken, remainTokens) {
      this.tpls = [];
      this.liquid.parser.parseStream(remainTokens)
        .on('tag:endpaginate', function () { this.stop(); })
        .on('template', (tpl) => this.tpls.push(tpl))
        .on('end', () => { throw new Error('unclosed paginate'); })
        .start();
    },
    * render(ctx, emitter) {
      yield this.liquid.renderer.renderTemplates(this.tpls, ctx, emitter);
    },
  });
  engine.registerFilter('t', key => key);
  engine.registerFilter('money', value => String(value));
  engine.registerFilter('inline_asset_content', () => '<svg></svg>');
  return engine;
}

async function render({ variants = [{ id: 42, available: true }], threshold = 9900, part = 'addons', currentPage = 1 } = {}) {
  const engine = createEngine();
  const product = { id: 1, title: 'Yarn', type: '毛线', url: '/en/products/yarn', price: 50000, available: true, variants, selected_or_first_available_variant: variants[0], collections: [{ handle: 'yarn' }] };
  return engine.renderFile('yarn-cart-addons', {
    part,
    current_page: currentPage,
    settings: { yarn_free_shipping_threshold: threshold },
    cart: { total_price: 1000, items: part === 'spare' ? [{ product, variant: variants[0], variant_id: variants[0].id, quantity: 1 }] : [] },
    collections: { yarn: { products: [product] } },
  });
}

test('multiple variants require a localized product link even when only one is available', async () => {
  for (const currentPage of [1, 2]) {
    const html = await render({ variants: [{ id: 42, available: true }, { id: 43, available: false }], currentPage });
    assert.match(html, /href="\/en\/products\/yarn" data-cart-choose-options/);
    assert.doesNotMatch(html, /data-cart-quick-add/);
  }
});

test('one variant and a spare ball retain the explicit variant id', async () => {
  assert.match(await render(), /data-cart-quick-add="42"/);
  assert.match(await render({ currentPage: 2 }), /data-cart-quick-add="42"/);
  assert.match(await render({ part: 'spare' }), /data-cart-quick-add="42"/);
});

test('a disabled free-shipping threshold does not render an offer', async () => {
  const html = await render({ threshold: 0 });
  assert.doesNotMatch(html, /class="yarn-cart-addon"|data-cart-quick-add|data-cart-choose-options/);
});

test('spare button carries existing line key and next quantity for in-place increment, and skips locked/max/increment>1 lines', async () => {
  const engine = createEngine();
  const makeItem = (id, key, qty, opts = {}) => {
    const variant = { id, available: true, quantity_rule: { max: opts.max ?? null, increment: opts.increment ?? 1 } };
    const product = { id, title: `Yarn ${id}`, type: '毛线', url: `/en/products/${id}`, price: 50000, available: true, variants: [variant], selected_or_first_available_variant: variant, collections: [{ handle: 'yarn' }] };
    return { key, product, variant, variant_id: id, quantity: qty, final_price: 140000, instructions: opts.canUpdate === false ? { can_update_quantity: false } : undefined };
  };
  const items = [
    makeItem(11, '11:locked', 1, { canUpdate: false }),
    makeItem(12, '12:maxed', 3, { max: 3 }),
    makeItem(13, '13:step2', 2, { increment: 2 }),
    makeItem(42, '42:kit', 2),
  ];
  const html = await engine.renderFile('yarn-cart-addons', {
    part: 'spare',
    settings: { yarn_free_shipping_threshold: 8800 },
    cart: { total_price: 712000, items },
    collections: { yarn: { products: items.map((i) => i.product) } },
  });
  assert.match(html, /data-cart-quick-add="42"/);
  assert.match(html, /data-cart-line-key="42:kit"/);
  assert.match(html, /data-cart-next-qty="3"/);

  const noKeyHtml = await engine.renderFile('yarn-cart-addons', {
    part: 'spare',
    settings: { yarn_free_shipping_threshold: 8800 },
    cart: { total_price: 712000, items: [makeItem(42, '', 2)] },
    collections: { yarn: { products: [] } },
  });
  assert.match(noKeyHtml, /data-cart-quick-add="42"/);
  assert.doesNotMatch(noKeyHtml, /data-cart-line-key|data-cart-next-qty/);
});

test('addons fallback sorts cheapest available uncarted yarns (max 3), covers current_page>1, respects threshold, and never mixes when strict matches exist', async () => {
  const engine = createEngine();
  const make = (id, title, price, available = true) => ({ id, title, type: '毛线', url: `/products/${id}`, price, available, variants: [{ id: id * 10, available }], selected_or_first_available_variant: { id: id * 10, available }, collections: [{ handle: 'yarn' }] });
  const inCart = make(1, 'In Cart Yarn', 25000, true);
  const soldOut = make(2, 'Sold Out Yarn', 30000, false);
  const p4 = make(4, 'Fourth Yarn', 150000, true);
  const p3 = make(3, 'Third Yarn', 90000, true);
  const p5 = make(5, 'Cheapest Yarn', 53100, true);
  const p6 = make(6, 'Second Yarn', 70000, true);
  const pool = [inCart, soldOut, p4, p3, p5, p6];

  for (const current_page of [1, 2]) {
    const html = await engine.renderFile('yarn-cart-addons', {
      part: 'addons',
      current_page,
      settings: { yarn_free_shipping_threshold: 8800 },
      cart: { total_price: 852000, items: [{ product_id: 1, product: inCart, variant: { id: 10, available: true }, quantity: 1 }] },
      collections: { yarn: { products: pool } },
    });
    assert.doesNotMatch(html, /In Cart Yarn|Sold Out Yarn|Fourth Yarn/);
    assert.equal((html.match(/class="yarn-cart-addon"/g) || []).length, 3);
    assert.ok(html.indexOf('Cheapest Yarn') < html.indexOf('Second Yarn') && html.indexOf('Second Yarn') < html.indexOf('Third Yarn'));
  }

  const reachedHtml = await engine.renderFile('yarn-cart-addons', {
    part: 'addons',
    current_page: 1,
    settings: { yarn_free_shipping_threshold: 8800 },
    cart: { total_price: 880000, items: [{ product_id: 1, product: inCart, variant: { id: 10, available: true }, quantity: 1 }] },
    collections: { yarn: { products: pool } },
  });
  assert.doesNotMatch(reachedHtml, /class="yarn-cart-addon"/);

  const strictHtml = await engine.renderFile('yarn-cart-addons', {
    part: 'addons',
    current_page: 1,
    settings: { yarn_free_shipping_threshold: 8800 },
    cart: { total_price: 820000, items: [{ product_id: 1, product: inCart, variant: { id: 10, available: true }, quantity: 1 }] },
    collections: { yarn: { products: pool } },
  });
  assert.match(strictHtml, /Cheapest Yarn/);
  assert.doesNotMatch(strictHtml, /Second Yarn|Third Yarn|Fourth Yarn/);

  const addonsLiquid = fs.readFileSync('snippets/yarn-cart-addons.liquid', 'utf8');
  assert.match(addonsLiquid, /if part == 'spare'[\s\S]*for item in cart\.items[\s\S]*elsif part == 'addons'[\s\S]*assign cart_ids = cart\.items \| map: 'product_id'/);
});

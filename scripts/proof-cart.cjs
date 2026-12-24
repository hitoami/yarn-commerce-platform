const assert = require('node:assert/strict');

async function cartItems(page) {
  return page.evaluate(async () => {
    const response = await fetch(`/cart.js?_proof=${Date.now()}`, { cache: 'no-store' });
    if (!response.ok) throw new Error(`Cart read failed: ${response.status}`);
    const cart = await response.json();
    return cart.items.map(({ variant_id, quantity }) => ({ variant_id, quantity })).sort((a, b) => a.variant_id - b.variant_id);
  });
}

// Exercise the actual quick-add button; an API seed is not the assertion.
async function quickAdd(page, selector) {
  const button = page.locator(selector).first();
  const id = Number(await button.getAttribute('data-cart-quick-add'));
  const before = await cartItems(page);
  const quantity = before.find(item => item.variant_id === id)?.quantity || 0;
  const [response] = await Promise.all([
    page.waitForResponse(response => response.request().method() === 'POST' && /\/cart\/(?:add|change)(?:\.js)?(?:\?|$)/.test(response.url())),
    button.click(),
  ]);
  assert.ok(response.ok(), `快捷加购响应 ${response.status()}`);
  const expected = (before.some(item => item.variant_id === id)
    ? before.map(item => item.variant_id === id ? { ...item, quantity: quantity + 1 } : item)
    : [{ variant_id: id, quantity: 1 }, ...before]).sort((a, b) => a.variant_id - b.variant_id);
  let actual;
  for (let attempt = 0; attempt < 10; attempt++) {
    actual = await cartItems(page);
    if (JSON.stringify(actual) === JSON.stringify(expected)) break;
    await page.waitForTimeout(100);
  }
  assert.deepEqual(actual, expected, '快捷加购结果与 Variant/数量不符');
  await page.locator('cart-drawer.active').waitFor();
}

async function cartChoice(page) {
  if (await page.locator('.yarn-cart-spare__add').count()) await quickAdd(page, '.yarn-cart-spare__add');
  const cards = page.locator('.yarn-cart-addon');
  if (!await cards.count() && !await page.locator('.yarn-cart-ship').count()) {
    return '免运费凑单未启用：已确认不显示；多规格/单规格规则由隔离 Liquid 回归覆盖。';
  }
  assert.ok(await cards.count(), '前提不满足：没有凑单商品，未覆盖选规格路径');
  let choice = null;
  let single = null;
  for (let index = 0; index < await cards.count(); index++) {
    const card = cards.nth(index);
    const href = await card.locator('.yarn-cart-addon__text').getAttribute('href');
    const product = await page.evaluate(async path => (await fetch(`${path}.js`)).json(), href);
    if (product.variants.length > 1) {
      assert.equal(await card.locator('[data-cart-quick-add]').count(), 0, '多规格不得快捷加购');
      assert.equal(await card.locator('[data-cart-choose-options]').count(), 1);
      choice ||= href;
    } else {
      assert.equal(await card.locator('[data-cart-quick-add]').getAttribute('data-cart-quick-add'), String(product.variants[0].id));
      single ||= `[data-cart-quick-add="${product.variants[0].id}"]`;
    }
  }
  if (single) await quickAdd(page, single);
  assert.ok(choice, '前提不满足：凑单没有多规格商品，未覆盖选规格路径');
  const before = await cartItems(page);
  const language = await page.locator('html').getAttribute('lang');
  let adds = 0;
  const track = request => { if (request.method() === 'POST' && /\/cart\/add/.test(request.url())) adds++; };
  page.on('request', track);
  await page.locator('[data-cart-choose-options]').filter({ hasText: /./ }).first().click();
  await page.waitForURL(url => url.pathname.includes('/products/'));
  await page.waitForLoadState('load');
  assert.equal(await page.locator('html').getAttribute('lang'), language);
  assert.deepEqual(await cartItems(page), before, '进入选规格页面不得改变购物车');
  assert.equal(adds, 0);
  page.off('request', track);
}
async function cartState(page) {
  return page.evaluate(async () => {
    const response = await fetch(`/cart.js?_proof=${Date.now()}`, { cache: 'no-store' });
    if (!response.ok) throw new Error(`Cart read failed: ${response.status}`);
    return response.json();
  });
}

async function clearCart(page) {
  await page.evaluate(async () => {
    const res = await fetch('/cart/clear.js', { method: 'POST', headers: { 'Content-Type': 'application/json' } });
    if (!res.ok) throw new Error(`Cart clear failed: ${res.status}`);
  });
}

async function readHeaderBubbleCount(page) {
  return page.evaluate(() => {
    const span = document.querySelector('#cart-icon-bubble .cart-count-bubble span[aria-hidden="true"]');
    if (!span) return 0;
    const n = Number(span.textContent.trim());
    return Number.isFinite(n) ? n : 0;
  });
}

async function waitForCartCondition(page, predicate, label, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  let last;
  while (Date.now() < deadline) {
    last = await predicate();
    if (last.ok) return last;
    await page.waitForTimeout(150);
  }
  throw new Error(`${label}（最终状态：${JSON.stringify(last)}）`);
}

async function ensureEmptyCart(page) {
  const cart = await cartState(page);
  if (cart.item_count > 0) {
    await clearCart(page);
    await page.reload({ waitUntil: 'load' });
  }
}

async function ensureAvailableAddButton(page) {
  const addBtn = page.locator('product-form button[name="add"]').first();
  if (await addBtn.isDisabled()) {
    const enabledSwatch = page.locator('variant-selects input[type="radio"]:not(.disabled)').first();
    if (await enabledSwatch.count()) {
      await enabledSwatch.click({ force: true });
      await page.locator('product-form button[name="add"]:not([disabled])').first().waitFor({ timeout: 8000 });
    }
  }
  const activeBtn = page.locator('product-form button[name="add"]:not([disabled])').first();
  await activeBtn.scrollIntoViewIfNeeded();
  return activeBtn;
}

// 真实点击 <product-form> 加购按钮：校验抽屉非空且抽屉 / 角标 / /cart.js 一致。
async function realAddToCart(page) {
  await ensureEmptyCart(page);
  const addBtn = await ensureAvailableAddButton(page);
  const [response] = await Promise.all([
    page.waitForResponse(r => r.request().method() === 'POST' && /\/cart\/add(?:\.js)?(?:\?|$)/.test(r.url())),
    addBtn.click(),
  ]);
  assert.ok(response.ok(), `真实点击加购响应 ${response.status()}`);
  await page.locator('cart-drawer.active').waitFor({ timeout: 10000 });
  await waitForCartCondition(page, async () => {
    const cart = await cartState(page);
    const bubble = await readHeaderBubbleCount(page);
    const drawer = await page.evaluate(() => {
      const el = document.querySelector('cart-drawer');
      const items = el ? el.querySelectorAll('.cart-item').length : 0;
      const totalEl = el ? el.querySelector('.totals__total-value') : null;
      return {
        isEmpty: el ? el.classList.contains('is-empty') : true,
        items,
        totalText: totalEl ? totalEl.textContent.trim() : '',
      };
    });
    const ok = cart.item_count >= 1 && bubble === cart.item_count && !drawer.isEmpty && drawer.items >= 1 && drawer.totalText.length > 0;
    return { ok, itemCount: cart.item_count, bubble, drawer };
  }, '真实加购后抽屉、角标与 /cart.js 未保持一致');
}

// 拦截并删掉 /cart/add 响应里的 sections 字段，锁死 P0-1/P0-2 自动补拉恢复能力。
async function missingSectionsFallback(page) {
  const handler = async route => {
    if (route.request().method() !== 'POST') return route.fallback();
    const reqUrl = new URL(route.request().url());
    const isLocalJaCart = ['127.0.0.1', 'localhost'].includes(reqUrl.hostname) && reqUrl.pathname.startsWith('/ja/cart/');
    if (isLocalJaCart) reqUrl.pathname = reqUrl.pathname.replace(/^\/ja/, '');
    const upstream = await route.fetch(isLocalJaCart ? { url: reqUrl.href } : undefined);
    const text = await upstream.text();
    let body = text;
    try {
      const parsed = JSON.parse(text);
      if (parsed && typeof parsed === 'object') {
        delete parsed.sections;
        body = JSON.stringify(parsed);
      }
    } catch {
      // Keep original body if non-JSON
    }
    const headers = { ...upstream.headers(), 'content-type': 'application/json' };
    delete headers['content-length'];
    await route.fulfill({ status: upstream.status(), headers, body });
  };
  await page.route('**/cart/add*', handler);
  try {
    await ensureEmptyCart(page);
    const addBtn = await ensureAvailableAddButton(page);
    const [response] = await Promise.all([
      page.waitForResponse(r => r.request().method() === 'POST' && /\/cart\/add(?:\.js)?(?:\?|$)/.test(r.url())),
      addBtn.click(),
    ]);
    assert.ok(response.ok(), `缺失 sections 拦截加购响应 ${response.status()}`);
    await page.locator('cart-drawer.active').waitFor({ timeout: 10000 });
    await waitForCartCondition(page, async () => {
      const cart = await cartState(page);
      const bubble = await readHeaderBubbleCount(page);
      const drawer = await page.evaluate(() => {
        const el = document.querySelector('cart-drawer');
        return {
          isEmpty: el ? el.classList.contains('is-empty') : true,
          items: el ? el.querySelectorAll('.cart-item').length : 0,
        };
      });
      return { ok: cart.item_count >= 1 && bubble === cart.item_count && !drawer.isEmpty && drawer.items >= 1, itemCount: cart.item_count, bubble, drawer };
    }, '响应缺失 sections 时未能自动补拉恢复抽屉与角标');
  } finally {
    await page.unroute('**/cart/add*', handler);
  }
}

// /cart 页点击 #Remove-1 a 从 2 件删到 1 件再到 0 件，锁死 P1-1 角标与空车状态同步。
async function cartPageRemoveToZero(page) {
  const existing = await cartState(page);
  if (existing.item_count > 0) await clearCart(page);
  const seeded = await page.evaluate(async () => {
    const product = await (await fetch(`${location.pathname}.js`)).json();
    const avail = (product.variants || []).filter(v => v.available && Number(v.price) > 0);
    if (avail.length < 2) throw new Error(`商品可用规格不足 2 个（实际 ${avail.length}），无法测试 2→1→0 删除流程`);
    const items = avail.slice(0, 2).map(v => ({ id: v.id, quantity: 1 }));
    const res = await fetch('/cart/add.js', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items }),
    });
    if (!res.ok) throw new Error(`预置 2 件商品失败 ${res.status}`);
    const cartRoute = (window.routes && window.routes.cart_url) || '/cart';
    return { cartRoute, count: items.length };
  });
  const current = new URL(page.url());
  const cartUrl = new URL(seeded.cartRoute, current.origin);
  if (current.searchParams.get('preview_theme_id')) {
    cartUrl.searchParams.set('preview_theme_id', current.searchParams.get('preview_theme_id'));
  }
  await page.goto(cartUrl.toString(), { waitUntil: 'load', timeout: 90000 });
  await waitForCartCondition(page, async () => {
    const rows = await page.locator('#main-cart-items .cart-item').count();
    const bubble = await readHeaderBubbleCount(page);
    return { ok: rows === 2 && bubble === 2, rows, bubble };
  }, '进入 /cart 时未显示预置的 2 件商品与角标 2');

  // Step 1: 2 -> 1
  const [res1] = await Promise.all([
    page.waitForResponse(r => r.request().method() === 'POST' && /\/cart\/change(?:\.js)?(?:\?|$)/.test(r.url())),
    page.locator('#main-cart-items #Remove-1 a').first().click(),
  ]);
  assert.ok(res1.ok(), `第 1 次删除响应 ${res1.status()}`);
  await waitForCartCondition(page, async () => {
    const cart = await cartState(page);
    const rows = await page.locator('#main-cart-items .cart-item').count();
    const bubble = await readHeaderBubbleCount(page);
    return { ok: cart.item_count === 1 && rows === 1 && bubble === 1, itemCount: cart.item_count, rows, bubble };
  }, '删除第 1 件后未同步为 1 件（2→1）');

  // Step 2: 1 -> 0
  const [res2] = await Promise.all([
    page.waitForResponse(r => r.request().method() === 'POST' && /\/cart\/change(?:\.js)?(?:\?|$)/.test(r.url())),
    page.locator('#main-cart-items #Remove-1 a').first().click(),
  ]);
  assert.ok(res2.ok(), `第 2 次删除响应 ${res2.status()}`);
  await waitForCartCondition(page, async () => {
    const cart = await cartState(page);
    const bubble = await readHeaderBubbleCount(page);
    const isEmpty = await page.evaluate(() => Boolean(document.querySelector('cart-items.is-empty')));
    return { ok: cart.item_count === 0 && bubble === 0 && isEmpty, itemCount: cart.item_count, bubble, isEmpty };
  }, '删除最后一件后角标未清零或未切换为空车状态（1→0）');
}

module.exports = { cartChoice, realAddToCart, missingSectionsFallback, cartPageRemoveToZero };

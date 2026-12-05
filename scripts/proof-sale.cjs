const assert = require('node:assert/strict');

// #428：首页限时折扣区卡片应带对应打折款式的 ?variant= 链接，点击后直达该款式并展示划线原价。
async function saleVariantJump(page) {
  const section = page.locator('[id$="__sale-picks"]').first();
  if (!await section.count()) return '首页未找到 sale-picks 区块，跳过限时折扣跳转检查。';

  const cards = section.locator('.yx-product-card');
  if (!await cards.count()) {
    return '当前店铺暂无限时折扣商品，跳过首页限时折扣卡点击跳转检查（单色号打折逻辑由 Liquid 单测覆盖）。';
  }

  const card = cards.first();
  const link = card.locator('.yx-product-card__link').first();
  const href = await link.getAttribute('href');
  assert.ok(href, '限时折扣卡片缺少商品链接');

  const parsed = new URL(href, page.url());
  const variantId = parsed.searchParams.get('variant');
  assert.match(variantId || '', /^\d+$/, `限时折扣卡片链接应带 ?variant=<数字>，实际：${href}`);
  assert.ok(await card.locator('.yx-product-card__off').count() >= 1, '限时折扣卡片应显示折扣比例角标');
  assert.ok(await card.locator('.yx-product-card__was').count() >= 1, '限时折扣卡片应显示划线原价');

  await Promise.all([
    page.waitForURL(url => url.pathname.includes('/products/') && url.searchParams.get('variant') === variantId, { timeout: 30000 }),
    link.click(),
  ]);
  await page.waitForLoadState('load');

  const selectedJson = await page.locator('script[data-selected-variant]').first().textContent();
  assert.ok(selectedJson, '商品详情页缺少 data-selected-variant');
  const selected = JSON.parse(selectedJson);
  assert.equal(String(selected.id), variantId, `详情页选中的款式（${selected.id}）应与卡片链接款式（${variantId}）一致`);
  assert.ok(selected.compare_at_price > selected.price, '跳转后选中的款式应处于打折状态');

  const salePrice = page.locator('.price.price--on-sale').first();
  await salePrice.waitFor({ state: 'visible', timeout: 10000 });
  const compareStrike = salePrice.locator('.price__sale s.price-item--regular').first();
  await compareStrike.waitFor({ state: 'visible', timeout: 10000 });
  assert.ok((await compareStrike.textContent() || '').trim().length > 0, '详情页折扣款式应显示划线原价');
}

module.exports = { saleVariantJump };

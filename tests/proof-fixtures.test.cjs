const { test } = require('node:test');
const assert = require('node:assert/strict');
const { renderFixture, startFixtures } = require('../scripts/proof-fixtures.cjs');
for (const locale of ['ja', 'zh-CN', 'en']) {
  test(`real Liquid purchase states remain covered without live inventory: ${locale}`, async () => {
    assert.match(await renderFixture('yarn-sold-out', locale), /yp-status--sold-out/);
    for (const kind of ['yarn-buyable', 'yarn-unpriced']) assert.doesNotMatch(await renderFixture(kind, locale), /yp-status--sold-out/);
    const kitWithVideo = await renderFixture('kit-with-video', locale);
    assert.match(kitWithVideo, /class="yk-pdp-contents"/);
    assert.match(kitWithVideo, /data-kit-add/);
    assert.match(kitWithVideo, /data-video-id="TTwHKPgL1Pw"/);
    assert.match(kitWithVideo, /yx-exit--compact/);
    const itemsMatch = kitWithVideo.match(/data-items="([^"]+)"/);
    assert.ok(itemsMatch, 'kit colorway radio must carry valid data-items JSON');
    const decodedItems = JSON.parse(itemsMatch[1].replace(/&#34;|&quot;/g, '"').replace(/&amp;/g, '&'));
    assert.equal(decodedItems.length, 2);
    assert.equal(decodedItems[0].id, 1011);
    assert.equal(decodedItems[0].quantity, 2);
    assert.equal(decodedItems[1].id, 1012);
    assert.equal(decodedItems[1].quantity, 2);

    const kitWithoutVideo = await renderFixture('kit-without-video', locale);
    assert.match(kitWithoutVideo, /class="yk-pdp-contents"/);
    assert.doesNotMatch(kitWithoutVideo, /<yarn-kit-video/);

    const kitFinSoldOut = await renderFixture('kit-finished-sold-out', locale);
    assert.doesNotMatch(kitFinSoldOut, /yx-exit--compact/);

    // Swatch number below circle + color option OOS grouping across all 3 locales.
    const partialHtml = await renderFixture('yarn-swatch-partial', locale);
    const expectedToggle = {
      ja: '現在在庫切れ（3色）',
      'zh-CN': '目前缺货（3 色）',
      en: 'Out of stock (3 colors)',
    }[locale];
    assert.match(partialHtml, /yp-color-options--split/);
    assert.match(partialHtml, /<details class="yp-oos-group">/);
    assert.doesNotMatch(partialHtml, /<details class="yp-oos-group" open>/);
    assert.ok(partialHtml.includes(expectedToggle), `expected "${expectedToggle}" in ${locale}`);
    assert.match(partialHtml, /<span class="swatch-input__value">01<\/span>/);
    assert.doesNotMatch(partialHtml, /<span class="visually-hidden">01<\/span>/);
    const ids = [...partialHtml.matchAll(/<input[^>]*id="([^"]+)"/g)].map(m => m[1]);
    assert.equal(new Set(ids).size, ids.length, 'input IDs must stay unique across available and OOS groups');
    const [beforeDetails, afterDetails] = partialHtml.split('<details class="yp-oos-group">');
    assert.match(beforeDetails, /value="01"[\s\S]*value="03"[\s\S]*value="04"[\s\S]*value="06"/);
    assert.doesNotMatch(beforeDetails, /value="02"|value="05"|value="07"/);
    assert.match(afterDetails, /value="02"[\s\S]*value="05"[\s\S]*value="07"/);

    const oosSelectedHtml = await renderFixture('yarn-swatch-partial-oos-selected', locale);
    assert.match(oosSelectedHtml, /<details class="yp-oos-group" open>/);
    assert.match(oosSelectedHtml, /id="fixture-1-4"[\s\S]*?value="05"[\s\S]*?checked/);

    const allOutHtml = await renderFixture('yarn-swatch-all-out', locale);
    assert.match(allOutHtml, /yp-color-options--all-out/);
    assert.doesNotMatch(allOutHtml, /yp-oos-group/);

    const multiHtml = await renderFixture('yarn-swatch-multi-option', locale);
    assert.doesNotMatch(multiHtml, /yp-color-options--split|yp-color-options--all-out|yp-oos-group/);
  });
}
test('isolated fixture server rejects all mutation requests', async () => {
  const server = await startFixtures();
  try { assert.equal((await fetch(`${server.url}/cart/add.js`, { method: 'POST' })).status, 405); }
  finally { await server.close(); }
});

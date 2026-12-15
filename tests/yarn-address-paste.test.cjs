const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const {
  PREFECTURES,
  createSeqGuard,
  toHalfWidth,
  splitName,
  parseJapaneseAddress,
  countFilledFields,
  isValidJapaneseAddress,
  formatAddressSlip,
  getCheckoutPath,
  buildCheckoutUrl,
} = require('../assets/yarn-address-paste.js');

test('normalizes full-width digits and digit dashes while keeping katakana long vowel intact', () => {
  assert.equal(
    toHalfWidth('１５０ー０００１　パークタワー３０５'),
    '150-0001 パークタワー305'
  );
});

test('parses standard multi-line Japanese memo address', () => {
  const parsed = parseJapaneseAddress([
    '〒150-0001',
    '東京都渋谷区神宮前1-2-3 テストマンション201',
    '山田 花子',
    '090-1234-5678',
  ].join('\n'));

  assert.equal(parsed.zip, '150-0001');
  assert.equal(parsed.province, '東京都');
  assert.equal(parsed.province_code, 'JP-13');
  assert.equal(parsed.city, '渋谷区');
  assert.equal(parsed.address1, '神宮前1-2-3');
  assert.equal(parsed.address2, 'テストマンション201');
  assert.equal(parsed.last_name, '山田');
  assert.equal(parsed.first_name, '花子');
  assert.equal(parsed.phone, '09012345678');
  assert.equal(countFilledFields(parsed), 8);
  assert.equal(isValidJapaneseAddress(parsed), true);
});

test('parses WeChat-style Chinese-labeled Japanese address with full-width digits and simplified prefecture', () => {
  const parsed = parseJapaneseAddress([
    '收件人：李华',
    '电话：07098765432',
    '邮编：１５００００１',
    '地址：东京都渋谷区神宮前２丁目３−４ さくらマンション305号室',
  ].join('\n'));

  assert.equal(parsed.last_name, '李');
  assert.equal(parsed.first_name, '华');
  assert.equal(parsed.phone, '07098765432');
  assert.equal(parsed.zip, '150-0001');
  assert.equal(parsed.province, '東京都');
  assert.equal(parsed.province_code, 'JP-13');
  assert.equal(parsed.city, '渋谷区');
  assert.equal(parsed.address1, '神宮前2丁目3-4');
  assert.equal(parsed.address2, 'さくらマンション305号室');
  assert.equal(isValidJapaneseAddress(parsed), true);
});

test('parses single-line compact Osaka address with designated city, building, name, phone and zip', () => {
  const parsed = parseJapaneseAddress(
    '大阪府大阪市北区梅田1-2-3 梅田グランドビル502 佐藤花子 080-1111-2222 〒530-0001'
  );

  assert.equal(parsed.zip, '530-0001');
  assert.equal(parsed.province, '大阪府');
  assert.equal(parsed.province_code, 'JP-27');
  assert.equal(parsed.city, '大阪市北区');
  assert.equal(parsed.address1, '梅田1-2-3');
  assert.equal(parsed.address2, '梅田グランドビル502');
  assert.equal(parsed.last_name, '佐藤');
  assert.equal(parsed.first_name, '花子');
  assert.equal(parsed.phone, '08011112222');
});

test('parses Hokkaido address with +81 international phone and katakana building', () => {
  const parsed = parseJapaneseAddress(
    '北海道札幌市中央区北1条西2丁目1-1 パークハイツ101 〒060-0001 鈴木一郎 +81 90-2222-3333'
  );

  assert.equal(parsed.zip, '060-0001');
  assert.equal(parsed.province_code, 'JP-01');
  assert.equal(parsed.city, '札幌市中央区');
  assert.equal(parsed.address1, '北1条西2丁目1-1');
  assert.equal(parsed.address2, 'パークハイツ101');
  assert.equal(parsed.last_name, '鈴木');
  assert.equal(parsed.first_name, '一郎');
  assert.equal(parsed.phone, '09022223333');
});

test('handles tricky Japanese city names without over-matching (Opus P1-3)', () => {
  const shinjuku = parseJapaneseAddress('東京都新宿区市谷加賀町1-2-3');
  assert.equal(shinjuku.city, '新宿区');
  assert.equal(shinjuku.address1, '市谷加賀町1-2-3');

  const himeji = parseJapaneseAddress('兵庫県姫路市市之郷123');
  assert.equal(himeji.city, '姫路市');
  assert.equal(himeji.address1, '市之郷123');

  const yamatokoriyama = parseJapaneseAddress('奈良県大和郡山市北郡山町1-2');
  assert.equal(yamatokoriyama.city, '大和郡山市');
  assert.equal(yamatokoriyama.address1, '北郡山町1-2');

  const yokkaichi = parseJapaneseAddress('三重県四日市市諏訪町1-5');
  assert.equal(yokkaichi.city, '四日市市');
  assert.equal(yokkaichi.address1, '諏訪町1-5');

  const okutama = parseJapaneseAddress('東京都西多摩郡奥多摩町氷川1-1');
  assert.equal(okutama.city, '西多摩郡奥多摩町');
  assert.equal(okutama.address1, '氷川1-1');
});

test('handles spaced chome/banchi and standalone numbered building lines (Opus P1-4)', () => {
  const spaced = parseJapaneseAddress('東京都渋谷区神宮前1丁目 2-3');
  assert.equal(spaced.address1, '神宮前1丁目 2-3');
  assert.equal(spaced.address2, '');

  const buildingOnly = parseJapaneseAddress([
    '〒150-0001',
    '東京都渋谷区神宮前1-2-3',
    'サンシャイン201',
  ].join('\n'));
  assert.equal(buildingOnly.address1, '神宮前1-2-3');
  assert.equal(buildingOnly.address2, 'サンシャイン201');
  assert.equal(buildingOnly.last_name, '');
  assert.equal(buildingOnly.first_name, '');
});

test('parses glued 7-digit postal code directly before prefecture', () => {
  const glued = parseJapaneseAddress('1500001東京都渋谷区神宮前1-2-3');
  assert.equal(glued.zip, '150-0001');
  assert.equal(glued.province_code, 'JP-13');
  assert.equal(glued.city, '渋谷区');
  assert.equal(glued.address1, '神宮前1-2-3');
});

test('rejects unrelated chat text, foreign addresses, and Latin substring false positives (Opus P1-2, P1-5)', () => {
  const chat = parseJapaneseAddress('谢谢老板，麻烦尽快发货');
  assert.equal(isValidJapaneseAddress(chat), false);
  assert.equal(chat.last_name, '');

  const hello = parseJapaneseAddress('hello world');
  assert.equal(isValidJapaneseAddress(hello), false);

  const usAddr = parseJapaneseAddress('123 Main St, New York, NY 10001');
  assert.equal(isValidJapaneseAddress(usAddr), false);

  const jamie = parseJapaneseAddress('Jamie Smith 555-1234');
  assert.equal(jamie.province_code, '');
  assert.equal(isValidJapaneseAddress(jamie), false);
});

test('splits Chinese, Japanese 3-char, and Latin names sensibly', () => {
  assert.deepEqual(splitName('王小明'), { last_name: '王', first_name: '小明' });
  assert.deepEqual(splitName('五十嵐健一'), { last_name: '五十嵐', first_name: '健一' });
  assert.deepEqual(splitName('佐々木'), { last_name: '佐々木', first_name: '' });
  assert.deepEqual(splitName('LI HUA'), { last_name: 'LI', first_name: 'HUA' });
  assert.deepEqual(splitName('山田太郎様'), { last_name: '山田', first_name: '太郎' });
});

test('sequence guard invalidates stale async lookups on clear or re-parse (Opus P1-1)', () => {
  const guard = createSeqGuard();
  const req1 = guard.next();
  assert.equal(guard.isCurrent(req1), true);
  // User clears while req1 is still awaiting zipcloud
  guard.invalidate();
  assert.equal(guard.isCurrent(req1), false);
  // Rapid double-parse invalidates earlier parse
  const req2 = guard.next();
  const req3 = guard.next();
  assert.equal(guard.isCurrent(req2), false);
  assert.equal(guard.isCurrent(req3), true);
});

test('derives locale checkout paths and skips query params for invalid/empty addresses', () => {
  assert.equal(getCheckoutPath('/cart'), '/checkout');
  assert.equal(getCheckoutPath('/zh/cart'), '/zh/checkout');
  assert.equal(getCheckoutPath('/zh-jp/cart'), '/zh-jp/checkout');
  assert.equal(getCheckoutPath('/ja/cart'), '/ja/checkout');
  assert.equal(getCheckoutPath('/en/cart'), '/en/checkout');
  assert.equal(buildCheckoutUrl('/zh/cart', {}), '/zh/checkout');
  assert.equal(buildCheckoutUrl('/zh/cart', { last_name: '李', first_name: '华' }), '/zh/checkout');

  const url = buildCheckoutUrl('/zh-jp/cart', {
    last_name: '李',
    first_name: '华',
    zip: '150-0001',
    province_code: 'JP-13',
    city: '渋谷区',
    address1: '神宮前2-3-4',
    address2: 'さくらマンション305',
    phone: '07098765432',
  });
  assert.ok(url.startsWith('/zh-jp/checkout?'));
  const params = new URLSearchParams(url.split('?')[1]);
  assert.equal(params.get('checkout[shipping_address][country]'), 'JP');
  assert.equal(params.get('checkout[shipping_address][last_name]'), '李');
  assert.equal(params.get('checkout[shipping_address][first_name]'), '华');
  assert.equal(params.get('checkout[shipping_address][zip]'), '150-0001');
  assert.equal(params.get('checkout[shipping_address][province]'), 'JP-13');
  assert.equal(params.get('checkout[shipping_address][city]'), '渋谷区');
  assert.equal(params.get('checkout[shipping_address][address1]'), '神宮前2-3-4');
  assert.equal(params.get('checkout[shipping_address][address2]'), 'さくらマンション305');
  assert.equal(params.get('checkout[shipping_address][phone]'), '07098765432');
});

test('formats 3-line shipping slip and compact checkout linkage summary', () => {
  const slip = formatAddressSlip({
    last_name: '李',
    first_name: '华',
    zip: '150-0001',
    province_code: 'JP-13',
    city: '渋谷区',
    address1: '神宮前1-2-3',
    address2: 'さくらマンション305',
    phone: '09012345678',
  });
  assert.equal(slip.line1, '〒150-0001  東京都 渋谷区');
  assert.equal(slip.line2, '神宮前1-2-3 · さくらマンション305');
  assert.equal(slip.line3, '李 华 · 09012345678');
  assert.equal(slip.summary, '東京都渋谷区神宮前1-2-3 · 李 华');

  const partial = formatAddressSlip({
    zip: '0600001',
    province_code: 'JP-01',
    city: '札幌市中央区',
    address1: '北1条西2丁目1-1',
  });
  assert.equal(partial.line1, '〒060-0001  北海道 札幌市中央区');
  assert.equal(partial.line2, '北1条西2丁目1-1');
  assert.equal(partial.line3, '');
  assert.ok(partial.summary.endsWith('…'));
});

test('theme wires Scheme C address card in cart content areas, logged-in fallback, linkage hint, and [count]/[summary] placeholders', () => {
  assert.equal(PREFECTURES.length, 47);
  const snippet = fs.readFileSync('snippets/yarn-cart-address-paste.liquid', 'utf8');
  const drawer = fs.readFileSync('snippets/cart-drawer.liquid', 'utf8');
  const items = fs.readFileSync('sections/main-cart-items.liquid', 'utf8');
  const footer = fs.readFileSync('sections/main-cart-footer.liquid', 'utf8');
  const css = fs.readFileSync('assets/yarn-cart.css', 'utf8');
  const js = fs.readFileSync('assets/yarn-address-paste.js', 'utf8');

  assert.match(js, /fetch\('\/cart\.js'/);
  assert.match(js, /pageshow/);
  assert.match(js, /requestSubmit/);
  assert.match(js, /quantityLineKey/);

  // Scheme C: address card lives in cart content area, not inside pinned checkout footer
  const drawerItemsIdx = drawer.indexOf('id="CartDrawer-CartItems"');
  const drawerFooterIdx = drawer.indexOf('class="drawer__footer"');
  const drawerCardIdx = drawer.indexOf("render 'yarn-cart-address-paste', placement: 'drawer'");
  assert.ok(drawerCardIdx > drawerItemsIdx && drawerCardIdx < drawerFooterIdx, 'drawer card must live inside CartDrawer-CartItems');
  assert.match(drawer, /data-yarn-addr-linkage="drawer"/);

  assert.match(items, /render 'yarn-cart-address-paste', placement: 'page'/);
  assert.doesNotMatch(footer, /render 'yarn-cart-address-paste'/);
  assert.match(footer, /data-yarn-addr-linkage="page"/);

  // Delivery spot icon, logged-in saved-address collapse & caveat, no redundant parse button
  assert.match(snippet, /render 'yarn-spot-icon', name: 'delivery'/);
  assert.match(snippet, /customer\.default_address/);
  assert.match(snippet, /data-addr-caveat/);
  assert.doesNotMatch(snippet, /data-addr-parse-btn/);

  // Drawer scroll hack removed; warm-paper surface & 44px touch inputs used
  assert.doesNotMatch(css, /\.cart-drawer \.drawer__inner:has\(\.yarn-addr-paste\[open\]\)/);
  assert.match(css, /\.yarn-addr-card\s*\{[\s\S]*background:\s*var\(--yarn-bg-band\)/);
  assert.match(css, /\.yarn-addr-field input[\s\S]*min-height:\s*var\(--yarn-touch\)/);

  for (const [code] of PREFECTURES) {
    assert.ok(snippet.includes(code), `snippet missing ${code}`);
  }
  for (const file of ['locales/ja.json', 'locales/zh-CN.json', 'locales/en.default.json']) {
    const raw = fs.readFileSync(file, 'utf8');
    assert.match(raw, /"addr_ready":\s*"[^"]*\[count\][^"]*"/, `${file} should use [count] placeholder`);
    assert.match(raw, /"addr_count_pill":\s*"[^"]*\[count\][^"]*"/, `${file} should use [count] placeholder in pill`);
    assert.match(raw, /"addr_checkout_hint":\s*"[^"]*\[summary\][^"]*"/, `${file} should use [summary] placeholder in linkage hint`);
    assert.doesNotMatch(raw, /"addr_ready":\s*"[^"]*\{\{\s*count\s*\}\}/, `${file} must not leave uninterpolated {{ count }}`);
  }
});

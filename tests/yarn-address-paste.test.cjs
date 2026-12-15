const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const {
  PREFECTURES,
  toHalfWidth,
  splitName,
  parseJapaneseAddress,
  countFilledFields,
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

test('splits Chinese, Japanese 3-char, and Latin names sensibly', () => {
  assert.deepEqual(splitName('王小明'), { last_name: '王', first_name: '小明' });
  assert.deepEqual(splitName('五十嵐健一'), { last_name: '五十嵐', first_name: '健一' });
  assert.deepEqual(splitName('LI HUA'), { last_name: 'LI', first_name: 'HUA' });
  assert.deepEqual(splitName('山田太郎様'), { last_name: '山田', first_name: '太郎' });
});

test('builds locale-preserving Shopify checkout prefill URL', () => {
  const url = buildCheckoutUrl('/zh/cart', {
    last_name: '李',
    first_name: '华',
    zip: '150-0001',
    province_code: 'JP-13',
    city: '渋谷区',
    address1: '神宮前2-3-4',
    address2: 'さくらマンション305',
    phone: '07098765432',
  });
  assert.ok(url.startsWith('/zh/checkout?'));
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

test('theme wires address paste snippet into both cart drawer and cart page with all 47 prefectures', () => {
  assert.equal(PREFECTURES.length, 47);
  const snippet = fs.readFileSync('snippets/yarn-cart-address-paste.liquid', 'utf8');
  const drawer = fs.readFileSync('snippets/cart-drawer.liquid', 'utf8');
  const footer = fs.readFileSync('sections/main-cart-footer.liquid', 'utf8');

  assert.match(drawer, /render 'yarn-cart-address-paste', placement: 'drawer'/);
  assert.match(footer, /render 'yarn-cart-address-paste', placement: 'page'/);
  assert.match(drawer, /yarn-address-paste\.js/);
  assert.match(footer, /yarn-address-paste\.js/);
  for (const [code] of PREFECTURES) {
    assert.ok(snippet.includes(`JP-`) && snippet.includes(code), `snippet missing ${code}`);
  }
});

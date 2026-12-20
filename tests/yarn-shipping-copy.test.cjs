const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const readJsonc = (file) =>
  JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\s*\/\*[\s\S]*?\*\//, ''));

test('templates/product.json uses finalized trilingual shipping and returns copy without placeholder wording', () => {
  const raw = fs.readFileSync('templates/product.json', 'utf8');
  assert.doesNotMatch(
    raw,
    /確認中|确认中|being confirmed|正式公開までに確定|正式公开前确定|finalised before public launch|ご購入前にお問い合わせください|购买前请先咨询|contact us before purchasing/i,
    'templates/product.json 不得残留待确认占位文案'
  );

  const productTemplate = readJsonc('templates/product.json');
  const blocks = productTemplate.sections.main.blocks;

  assert.match(blocks['shopping-note'].settings.text, /重さに応じて自動計算/);
  assert.match(blocks['shopping-note'].settings.text_zh, /按订单重量自动计算/);
  assert.match(blocks['shopping-note'].settings.text_en, /calculated automatically by weight/i);

  assert.match(blocks['purchase-collapsible-row-1'].settings.content, /8,800円以上.*10,000円以上.*12,000円以上/);
  assert.match(blocks['purchase-collapsible-row-1'].settings.content_zh, /¥8,800.*¥10,000.*¥12,000/);
  assert.match(blocks['purchase-collapsible-row-1'].settings.content_en, /¥8,800.*¥10,000.*¥12,000/);

  assert.match(blocks['purchase-collapsible-row-2'].settings.content, /7日以内/);
  assert.match(blocks['purchase-collapsible-row-2'].settings.content_zh, /7 日内/);
  assert.match(blocks['purchase-collapsible-row-2'].settings.content_en, /7 days of delivery/);
});

test('locale files do not retain the unused trust_ship key', () => {
  for (const file of ['locales/ja.json', 'locales/zh-CN.json', 'locales/en.default.json']) {
    const raw = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(raw, /"trust_ship"\s*:/, `${file} 不应保留未使用的死键 trust_ship`);
    const parsed = readJsonc(file);
    assert.equal(parsed.yarn_pdp.trust_ship, undefined, `${file}: yarn_pdp.trust_ship 应已删除`);
  }
});

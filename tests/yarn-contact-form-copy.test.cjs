const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const proofConfig = require('../scripts/proof.config.cjs');

const readJsonc = (file) =>
  JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\s*\/\*[\s\S]*?\*\//, ''));

test('contact form locale labels use natural trilingual copy across zh-CN, ja, and en', () => {
  const zhForm = readJsonc('locales/zh-CN.json').templates.contact.form;
  const jaForm = readJsonc('locales/ja.json').templates.contact.form;
  const enForm = readJsonc('locales/en.default.json').templates.contact.form;

  assert.equal(zhForm.comment, '咨询内容');
  assert.equal(zhForm.name, '姓名');
  assert.equal(zhForm.title, '联系表单');
  assert.notEqual(zhForm.comment, '评论');
  assert.notEqual(zhForm.name, '名称');
  assert.notEqual(zhForm.title, '联系表');

  assert.equal(jaForm.comment, 'お問い合わせ内容');
  assert.equal(jaForm.name, 'お名前');
  assert.equal(jaForm.title, 'お問い合わせフォーム');

  assert.equal(enForm.comment, 'Message');
  assert.equal(enForm.name, 'Name');
  assert.equal(enForm.title, 'Contact form');
});

test('proof.config.cjs includes all four Shopify policy pages for mixed-language patrol', () => {
  const paths = new Set(proofConfig.pages.map((page) => page.path));
  const keys = proofConfig.pages.map((page) => page.key);

  assert.equal(new Set(keys).size, keys.length, 'proof.config.cjs 页面 key 不能重复');

  for (const policyPath of [
    '/policies/shipping-policy',
    '/policies/refund-policy',
    '/policies/terms-of-service',
    '/policies/privacy-policy',
  ]) {
    assert.ok(paths.has(policyPath), `proof.config.cjs 应包含政策页路径 ${policyPath}`);
  }
});

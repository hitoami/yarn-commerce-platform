const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const layout = fs.readFileSync('layout/theme.liquid', 'utf8');

test('same-origin font stylesheet and critical styles precede content_for_header and global scripts', () => {
  const cfh = layout.indexOf('{{ content_for_header }}');
  assert.ok(cfh > 0, 'content_for_header exists');
  assert.doesNotMatch(layout, /fonts\.googleapis\.com|fonts\.gstatic\.com/);
  assert.ok(layout.indexOf('{{ yarn_fonts_file | file_url | stylesheet_tag }}') < cfh);
  assert.ok(layout.indexOf("'base.css'") < cfh);
  assert.ok(layout.indexOf("'yarn-design-tokens.css'") < cfh);
  assert.ok(layout.indexOf("'yarn-prototype.css'") < cfh);
  assert.ok(layout.indexOf("'yarn-header.css'") < cfh);
  assert.ok(layout.indexOf("'yarn-foundation.css'") < cfh);
  assert.ok(layout.indexOf("'global.js'") > cfh, 'global.js comes after critical CSS and content_for_header');
});

test('theme.liquid does not emit unused Shopify Murecho font_face declarations', () => {
  assert.doesNotMatch(layout, /\|\s*font_face\b/);
  assert.doesNotMatch(layout, /\|\s*font_modify\b/);
});

test('off-screen cart drawer and localization form stylesheets are non-blocking and dead yarn-discovery.css is removed', () => {
  assert.doesNotMatch(layout, /component-localization-form\.css[^}\n]*preload:\s*true/);
  assert.doesNotMatch(layout, /yarn-discovery\.css/);
  for (const sheet of [
    'component-cart-drawer.css',
    'component-localization-form.css',
  ]) {
    assert.match(layout, new RegExp(`href="\\{\\{\\s*'${sheet.replace('.', '\\.')}'\\s*\\|\\s*asset_url\\s*\\}\\}"\\s+media="print"\\s+onload="this\\.media='all'"`));
  }
});

test('cart disclosure scripts load unconditionally and cart-drawer renders after footer-group', () => {
  // 空车 AJAX 加购后抽屉里的 <cart-disclosure-modal> 需要已定义
  assert.doesNotMatch(layout, /if template\.name == 'cart' or cart != empty/);
  assert.match(layout, /cart-disclosure-modal\.js[\s\S]*cart-disclosure-tooltip\.js/);
  assert.ok(layout.indexOf("{% sections 'footer-group' %}") < layout.indexOf("render 'cart-drawer'"));
});

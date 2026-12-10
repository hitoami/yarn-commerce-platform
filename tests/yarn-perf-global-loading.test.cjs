const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const layout = fs.readFileSync('layout/theme.liquid', 'utf8');

test('font preconnects and critical styles precede content_for_header and global scripts', () => {
  const cfh = layout.indexOf('{{ content_for_header }}');
  assert.ok(cfh > 0, 'content_for_header exists');
  assert.ok(layout.indexOf('rel="preconnect" href="https://fonts.googleapis.com"') < cfh);
  assert.ok(layout.indexOf('rel="preconnect" href="https://fonts.gstatic.com"') < cfh);
  assert.ok(layout.indexOf('href="{{ yarn_fonts_url }}"') < cfh);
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

test('off-screen cart drawer, localization form, and legacy discovery stylesheets are non-blocking', () => {
  assert.doesNotMatch(layout, /component-localization-form\.css[^}\n]*preload:\s*true/);
  for (const sheet of [
    'component-cart-drawer.css',
    'component-localization-form.css',
    'yarn-discovery.css',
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

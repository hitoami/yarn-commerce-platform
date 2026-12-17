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

test('homepage preloads yarn-cards.css after content_for_header via preload_tag without blocking hero paint', () => {
  const cfh = layout.indexOf('{{ content_for_header }}');
  const afterCfh = layout.slice(cfh);
  assert.match(afterCfh, /if template\.name == 'index'[\s\S]*'yarn-cards\.css' \| asset_url \| preload_tag: as: 'style'/);
  assert.doesNotMatch(layout.slice(0, cfh), /yarn-cards\.css/);
  assert.doesNotMatch(layout, /<link[^>]+rel="preload"[^>]+yarn-cards\.css/);
});

test('/cart skips duplicate cart component stylesheets in theme.liquid while non-cart pages keep async loading', async () => {
  const { Liquid } = require('liquidjs');
  const cartCssBlock = layout.slice(
    layout.indexOf("{%- unless template.name == 'cart' -%}"),
    layout.indexOf('{%- if localization.available_countries.size')
  );
  const engine = new Liquid();
  engine.registerFilter('asset_url', (file) => `/assets/${file}`);
  engine.registerFilter('stylesheet_tag', (url) => `<link href="${url}" rel="stylesheet" type="text/css">`);

  const cartHtml = await engine.parseAndRender(cartCssBlock, {
    template: { name: 'cart' },
    settings: { cart_type: 'drawer' },
  });
  assert.match(cartHtml, /component-cart-drawer\.css/);
  for (const dup of ['component-cart.css', 'component-cart-items.css', 'component-totals.css', 'component-discounts.css', 'component-price.css']) {
    assert.ok(!cartHtml.includes(dup), `/cart theme.liquid must not duplicate ${dup} (loaded by main-cart-items.liquid)`);
  }

  const indexHtml = await engine.parseAndRender(cartCssBlock, {
    template: { name: 'index' },
    settings: { cart_type: 'drawer' },
  });
  for (const sheet of ['component-cart-drawer.css', 'component-cart.css', 'component-cart-items.css', 'component-totals.css', 'component-discounts.css', 'component-price.css']) {
    assert.match(indexHtml, new RegExp(`href="/assets/${sheet.replace('.', '\\.')}"\\s+media="print"\\s+onload="this\\.media='all'"`), `non-cart page keeps async ${sheet}`);
  }
});

test('yarn-scroll-cat skips loading JS on mobile (<990px) and injects once on desktop or viewport change', () => {
  const vm = require('node:vm');
  const section = fs.readFileSync('sections/yarn-scroll-cat.liquid', 'utf8');
  assert.doesNotMatch(section, /<script\s+src=/, 'scroll cat must not unconditionally emit a script tag');
  assert.ok(section.indexOf('</yarn-scroll-cat>') < section.lastIndexOf('<script>'), 'inline loader runs after <yarn-scroll-cat> is parsed');

  const rawLoader = section.match(/<script>([\s\S]*?)<\/script>/)[1];
  const loaderJs = rawLoader.replace(/\{\{\s*'yarn-scroll-cat\.js'\s*\|\s*asset_url\s*\|\s*json\s*\}\}/, '"/assets/yarn-scroll-cat.js"');

  const runLoader = (initialMatches) => {
    let matches = initialMatches;
    let changeHandler = null;
    const appended = [];
    const sandbox = {
      window: {
        matchMedia: (q) => {
          assert.equal(q, '(min-width: 990px)');
          return {
            get matches() { return matches; },
            addEventListener(type, fn) { if (type === 'change') changeHandler = fn; },
            removeEventListener(type, fn) { if (type === 'change' && changeHandler === fn) changeHandler = null; },
          };
        },
      },
      customElements: { get: () => undefined },
      document: {
        querySelector: () => (appended.length ? appended[0] : null),
        createElement: (tag) => ({ tag, dataset: {} }),
        head: { appendChild: (el) => appended.push(el) },
      },
    };
    vm.runInNewContext(loaderJs, sandbox);
    return {
      appended,
      enterDesktop() {
        matches = true;
        changeHandler?.();
      },
    };
  };

  // Mobile (<990px): 0 script injections initially; injects once when resized/rotated to desktop
  const mobile = runLoader(false);
  assert.equal(mobile.appended.length, 0);
  mobile.enterDesktop();
  assert.equal(mobile.appended.length, 1);
  assert.equal(mobile.appended[0].src, '/assets/yarn-scroll-cat.js');
  assert.equal(mobile.appended[0].defer, true);
  // Firing again must not inject a second script
  mobile.enterDesktop();
  assert.equal(mobile.appended.length, 1);

  // Desktop (>=990px): injects immediately once
  const desktop = runLoader(true);
  assert.equal(desktop.appended.length, 1);
  assert.equal(desktop.appended[0].src, '/assets/yarn-scroll-cat.js');
});

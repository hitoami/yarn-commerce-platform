const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const read = (path) => fs.readFileSync(path, 'utf8');
const stripComment = (raw) => raw.slice(raw.indexOf('{'));

test('product media modal markup includes mobile counter and accessible live region', () => {
  const modal = read('snippets/product-media-modal.liquid');
  assert.match(modal, /class="product-media-modal__counter"[^>]*aria-live="polite"[^>]*aria-atomic="true"[^>]*hidden/);
  assert.match(modal, /class="product-media-modal__counter-text"[^>]*aria-hidden="true"/);
  assert.match(modal, /class="visually-hidden"[^>]*data-counter-sr/);
  assert.match(modal, /'products\.modal\.counter'\s*\|\s*t:\s*current:\s*'__CURRENT__',\s*total:\s*'__TOTAL__'/);
});

test('products.modal.counter exists in ja, zh-CN and en with current and total placeholders', () => {
  for (const file of ['ja.json', 'zh-CN.json', 'en.default.json']) {
    const json = JSON.parse(stripComment(read(`locales/${file}`)));
    const counter = json.products?.modal?.counter;
    assert.ok(counter, `${file}: missing products.modal.counter`);
    assert.match(counter, /\{\{\s*current\s*\}\}/, `${file}: missing {{ current }}`);
    assert.match(counter, /\{\{\s*total\s*\}\}/, `${file}: missing {{ total }}`);
  }
});

test('mobile lightbox counter is hidden on desktop, safe-area aware, and clears the 3D XR button', () => {
  const css = read('assets/section-main-product.css');
  assert.match(css, /\.product-media-modal__counter\s*\{\s*display:\s*none;\s*\}/);
  assert.match(css, /@media screen and \(max-width:\s*749px\)[\s\S]*\.product-media-modal__counter:not\(\[hidden\]\)\s*\{/);
  assert.match(css, /\.product-media-modal__counter:not\(\[hidden\]\)\s*\{[^}]*env\(safe-area-inset-bottom/);
  assert.match(css, /\.product-media-modal__counter:not\(\[hidden\]\)\s*\{[^}]*line-height:\s*var\(--yarn-leading\)/);
  assert.match(css, /\.product-media-modal\[data-has-counter\][\s\S]*\.product__xr-button\s*\{[^}]*bottom:/);
});

test('product-modal.js counts only visible media items, hides for <=1, and syncs on open, scroll, and resize', () => {
  const js = read('assets/product-modal.js');
  assert.match(js, /getComputedStyle\(el\)\.display !== 'none'/);
  assert.match(js, /const show = total > 1/);
  assert.match(js, /addEventListener\(\s*'scroll'/);
  assert.match(js, /addEventListener\('resize', this\.onResize\)/);
  assert.match(js, /behavior: 'instant'/);
  assert.match(js, /Math\.round\(this\.content\.scrollLeft \/ width\)/);
  assert.match(js, /this\.updateCounter\(activeMedia\)/);
});

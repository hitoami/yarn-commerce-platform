const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const read = (path) => fs.readFileSync(path, 'utf8');
const stripComment = (raw) => raw.slice(raw.indexOf('{'));

test('product media modal markup provides unified gallery structure, counter, nav, caption, thumbnails, and media badges', () => {
  const modal = read('snippets/product-media-modal.liquid');
  assert.match(modal, /class="product-media-modal__header"/);
  assert.match(modal, /class="product-media-modal__stage"/);
  assert.match(modal, /class="product-media-modal__footer"/);
  assert.match(modal, /class="product-media-modal__counter"[^>]*aria-live="polite"[^>]*aria-atomic="true"[^>]*hidden/);
  assert.match(modal, /class="product-media-modal__counter-text"[^>]*aria-hidden="true"/);
  assert.match(modal, /class="visually-hidden"[^>]*data-counter-sr/);
  assert.match(modal, /'products\.modal\.counter'\s*\|\s*t:\s*current:\s*'__CURRENT__',\s*total:\s*'__TOTAL__'/);
  assert.match(modal, /data-gallery-step="-1"/);
  assert.match(modal, /data-gallery-step="1"/);
  assert.match(modal, /data-gallery-caption/);
  assert.match(modal, /data-gallery-thumbs/);
  assert.match(modal, /data-icon-play/);
  assert.match(modal, /data-icon-model/);
});

test('product-media snippet tags image, video, external_video, and model items for unified gallery', () => {
  const media = read('snippets/product-media.liquid');
  assert.match(media, /data-media-type="image"/);
  assert.match(media, /data-media-type="model"/);
  assert.match(media, /data-media-type="\{\{\s*media\.media_type\s*\}\}"/);
  assert.match(media, /data-media-alt="\{\{\s*media\.alt\s*\|\s*escape\s*\}\}"/);
  assert.match(media, /'icon-3d-model\.svg'\s*\|\s*inline_asset_content/);
});

test('products.modal gallery keys exist in ja, zh-CN and en', () => {
  for (const file of ['ja.json', 'zh-CN.json', 'en.default.json']) {
    const json = JSON.parse(stripComment(read(`locales/${file}`)));
    const modal = json.products?.modal;
    assert.ok(modal?.counter, `${file}: missing products.modal.counter`);
    assert.match(modal.counter, /\{\{\s*current\s*\}\}/, `${file}: missing {{ current }}`);
    assert.match(modal.counter, /\{\{\s*total\s*\}\}/, `${file}: missing {{ total }}`);
    for (const key of ['previous', 'next', 'thumbnails', 'video_badge', 'model_badge']) {
      assert.ok(modal?.[key], `${file}: missing products.modal.${key}`);
    }
  }
});

test('unified gallery CSS uses horizontal snap track on all viewports, hides non-active variant images, supports video/iframe/3D, and respects safe areas', () => {
  const css = read('assets/section-main-product.css');
  assert.match(css, /\.product-media-modal__dialog\s*\{[^}]*display:\s*grid;[^}]*grid-template-rows:\s*auto minmax\(0,\s*1fr\) auto;/);
  assert.match(css, /\.product-media-modal__content\s*\{[^}]*display:\s*flex;[^}]*overflow-x:\s*auto;[^}]*scroll-snap-type:\s*x mandatory;/);
  assert.match(css, /\.product-media-modal__content > \.product__media-item--variant:not\(:first-child\)\s*\{\s*display:\s*none;\s*\}/);
  assert.match(css, /\.product-media-modal__content \.deferred-media > template,\s*\.product-media-modal__content \.deferred-media\[loaded\] > \.deferred-media__poster\s*\{\s*display:\s*none !important;\s*\}/);
  assert.match(css, /\.product-media-modal__content \.deferred-media > iframe\s*\{[^}]*aspect-ratio:\s*16\s*\/\s*9;/);
  assert.match(css, /\.product-media-modal__counter:not\(\[hidden\]\)\s*\{[^}]*line-height:\s*var\(--yarn-leading\)/);
  assert.match(css, /\.product-media-modal__footer\s*\{[^}]*env\(safe-area-inset-bottom/);
  assert.match(css, /\.product-media-modal\[data-has-counter\][\s\S]*\.product__xr-button\s*\{[^}]*bottom:/);
  assert.match(css, /@media screen and \(min-width:\s*750px\)[\s\S]*\.product-media-modal__nav:not\(\[hidden\]\)\s*\{/);
  // Ensure old desktop vertical stacking margin-top is removed
  assert.doesNotMatch(css, /\.product-media-modal__content > \* \+ \*\s*\{[^}]*margin-top:/);
});

test('product-modal.js supports unified gallery navigation, thumbnails, keyboard, captions, media pause on slide change, and backdrop click guard', () => {
  const js = read('assets/product-modal.js');
  const globalJs = read('assets/global.js');
  assert.match(globalJs, /!this\.matches\('product-modal'\)/);
  assert.match(js, /getComputedStyle\(el\)\.display !== 'none'/);
  assert.match(js, /const hasMultiple = total > 1/);
  assert.match(js, /addEventListener\(\s*'scroll'/);
  assert.match(js, /addEventListener\('resize', this\.onResize\)/);
  assert.match(js, /addEventListener\('keydown', this\.onKeyDown\)/);
  assert.match(js, /event\.key === 'ArrowLeft'/);
  assert.match(js, /event\.key === 'ArrowRight'/);
  assert.match(js, /window\.pauseAllMedia\?\.\(\)/);
  assert.match(js, /buildThumbnails\(items\)/);
  assert.match(js, /isPointOutsideContainedImage/);
  assert.match(js, /Math\.round\(this\.content\.scrollLeft \/ width\)/);
});

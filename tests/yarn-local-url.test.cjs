const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { Liquid } = require('liquidjs');

function createEngine() {
  const engine = new Liquid({ root: [path.resolve('snippets'), path.resolve('sections')], extname: '.liquid' });
  engine.registerFilter('t', (key) => key);
  engine.registerFilter('asset_url', (name) => `/assets/${name}`);
  engine.registerFilter('inline_asset_content', (name) => `<svg data-icon="${name}"></svg>`);
  return engine;
}

async function renderLocalUrl(url, rootUrl = '/en') {
  const engine = createEngine();
  const out = await engine.renderFile('yarn-local-url', {
    url,
    routes: { root_url: rootUrl },
  });
  return out.trim();
}

test('yarn-local-url prefixes all root-relative storefront paths on non-default locales', async () => {
  assert.equal(await renderLocalUrl('/pages/ig', '/en'), '/en/pages/ig');
  assert.equal(await renderLocalUrl('/pages/season?view=season', '/zh'), '/zh/pages/season?view=season');
  assert.equal(await renderLocalUrl('/collections/yarn', '/en'), '/en/collections/yarn');
  assert.equal(await renderLocalUrl('/products/mvp-yarn-18', '/ja'), '/ja/products/mvp-yarn-18');
  assert.equal(await renderLocalUrl('/', '/en'), '/en/');
  // Does not confuse /english-yarn with already-prefixed /en/
  assert.equal(await renderLocalUrl('/english-yarn', '/en'), '/en/english-yarn');
});

test('yarn-local-url leaves default locale, already-prefixed, external, protocol-relative, and asset paths untouched', async () => {
  assert.equal(await renderLocalUrl('/pages/ig', '/'), '/pages/ig');
  assert.equal(await renderLocalUrl('/collections/yarn', '/'), '/collections/yarn');
  assert.equal(await renderLocalUrl('/en/pages/ig', '/en'), '/en/pages/ig');
  assert.equal(await renderLocalUrl('/en/collections/yarn', '/en'), '/en/collections/yarn');
  assert.equal(await renderLocalUrl('/en', '/en'), '/en');
  assert.equal(await renderLocalUrl('/en?sort=price', '/en'), '/en?sort=price');
  assert.equal(await renderLocalUrl('https://www.instagram.com/hitoami_official/', '/en'), 'https://www.instagram.com/hitoami_official/');
  assert.equal(await renderLocalUrl('//cdn.shopify.com/s/files/a.js', '/en'), '//cdn.shopify.com/s/files/a.js');
  assert.equal(await renderLocalUrl('/cdn/shop/files/a.jpg', '/en'), '/cdn/shop/files/a.jpg');
  assert.equal(await renderLocalUrl('/s/files/1/a.jpg', '/en'), '/s/files/1/a.jpg');
  assert.equal(await renderLocalUrl('/assets/yarn-ig.css', '/en'), '/assets/yarn-ig.css');
  assert.equal(await renderLocalUrl('#section', '/en'), '#section');
  assert.equal(await renderLocalUrl('', '/en'), '');
});

test('IG lightbox hides LINE icon and copy when yarn_line_url is blank and shows them when configured', async () => {
  const engine = createEngine();
  const baseCtx = {
    routes: { root_url: '/en' },
    pages: { contact: { url: '/en/pages/contact' } },
    collections: { yarn: { url: '/en/collections/yarn' } },
    avatar: '',
  };

  const withoutLine = await engine.renderFile('yarn-ig-lightbox', { ...baseCtx, settings: { yarn_line_url: '' } });
  assert.doesNotMatch(withoutLine, /line-brand-icon\.png/);
  assert.match(withoutLine, /yarn_ig\.ask_contact/);
  assert.match(withoutLine, /yarn_ig\.fallback_body_contact/);
  assert.match(withoutLine, /data-fallback-url="\/en\/collections\/yarn"/);
  assert.match(withoutLine, /yig-lightbox__close/, 'keeps unified yarn-close-button from #501');

  const withLine = await engine.renderFile('yarn-ig-lightbox', { ...baseCtx, settings: { yarn_line_url: 'https://lin.ee/test' } });
  assert.match(withLine, /line-brand-icon\.png/);
  assert.match(withLine, /yarn_ig\.ask_line/);
  assert.match(withLine, /href="https:\/\/lin\.ee\/test" target="_blank" rel="noopener noreferrer"/);
});

test('yarn-line-contact falls back from LINE copy when primary_link and yarn_line_url are blank', () => {
  const src = fs.readFileSync('sections/yarn-line-contact.liquid', 'utf8');
  assert.doesNotMatch(src, /routes\.contact_url/);
  assert.match(src, /pages\.contact\.url/);
  assert.match(src, /target="_blank" rel="noopener noreferrer"/);
  assert.match(src, /compact_action_lower contains 'line'/);
});

test('IG lightbox uses object-fit contain, dvh panel height, 44px mute button, and keeps mobile hub season link visible (C10, C17)', () => {
  const igCss = fs.readFileSync('assets/yarn-ig.css', 'utf8');
  assert.match(igCss, /\.yig-lightbox__video,\s*\.yig-lightbox__img-wrap,\s*\.yig-lightbox__img-wrap img\s*\{[^}]*object-fit:\s*contain;/);
  assert.match(igCss, /\.yig-lightbox\s*\{[^}]*height:\s*100dvh;[^}]*max-height:\s*100dvh;/);
  assert.match(igCss, /\.yig-lightbox__mute\s*\{[^}]*width:\s*var\(--yarn-touch\);[^}]*height:\s*var\(--yarn-touch\);/);
  assert.doesNotMatch(igCss, /\.yig-hub__season-link\s*\{\s*display:\s*none;/);
});

test('support pages restrict two-column table layout to commercial-disclosure and faq and align standard pages with contact form width (C01, C12, C13)', () => {
  const mainPage = fs.readFileSync('sections/main-page.liquid', 'utf8');
  const supportCss = fs.readFileSync('assets/yarn-support-page.css', 'utf8');
  assert.match(mainPage, /page\.handle == 'commercial-disclosure' or page\.handle == 'faq'/);
  assert.match(mainPage, /class="main-page-title page-title/);
  assert.doesNotMatch(mainPage, /class="main-page-title page-title h0/);
  assert.match(supportCss, /\.yarn-support-page,\s*\.contact\.page-width--narrow\s*\{[^}]*width:\s*min\(72\.6rem,/);
  assert.match(supportCss, /\.yarn-support-page--table \.rte\s*\{[^}]*grid-template-columns:/);
});

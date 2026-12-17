const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const read = (path) => fs.readFileSync(path, 'utf8');
const stripComments = (text) => text.replace(/^\s*\/\*[\s\S]*?\*\//, '');

test('footer-group defaults implement Scheme C: 2 directory columns, LINE + IG + contact, and trimmed legacy controls', () => {
  const group = JSON.parse(stripComments(read('sections/footer-group.json')));
  const footer = group.sections.footer;

  assert.deepEqual(footer.block_order, ['shop_links', 'support_pages']);
  assert.equal(footer.blocks.shop_links.settings.menu, 'main-menu');
  assert.equal(footer.blocks.support_pages.settings.menu, 'support');
  assert.equal(footer.blocks.shop_links.settings.heading_zh, '选购');
  assert.equal(footer.blocks.support_pages.settings.heading_zh, '帮助与说明');

  assert.equal(footer.settings.newsletter_enable, false);
  assert.equal(footer.settings.enable_follow_on_shop, false);
  assert.equal(footer.settings.enable_country_selector, false);
  assert.equal(footer.settings.enable_language_selector, true);
  assert.equal(footer.settings.payment_enable, true);
  assert.equal(footer.settings.show_social, true);
  assert.equal(footer.settings.show_contact_link, true);
  assert.equal(footer.settings.line_url, 'https://lin.ee/p5xrDGo');
  assert.equal(footer.settings.instagram_handle, '@hitoami_official');
  assert.equal(footer.settings.contact_email, 'info@hitoami.com');
  assert.equal(footer.settings.contact_hours, '');
});

test('footer template wires official LINE/IG assets, trilingual settings, and deduplicated policies', () => {
  const liquid = read('sections/footer.liquid');

  assert.match(liquid, /'line-brand-icon\.png'\s*\|\s*asset_url/);
  assert.match(liquid, /'icon-instagram-color\.svg'\s*\|\s*asset_url/);
  assert.match(liquid, /render 'yarn-setting-text', settings: section\.settings, key: 'tagline'/);
  assert.match(liquid, /render 'yarn-setting-text', settings: section\.settings, key: 'line_label'/);
  assert.match(liquid, /render 'yarn-setting-text', settings: section\.settings, key: 'contact_label'/);
  assert.match(liquid, /render 'yarn-setting-text', settings: block\.settings, key: 'heading'/);

  // Deduplicated legal bar renders privacy policy & terms of service only (no full shop.policies loop).
  assert.match(liquid, /shop\.privacy_policy/);
  assert.match(liquid, /shop\.terms_of_service/);
  assert.doesNotMatch(liquid, /for policy in shop\.policies/);

  // Secondary social icons exclude Instagram when shown as primary pill.
  assert.match(liquid, /render 'social-icons',[\s\S]*exclude_instagram: has_ig_pill/);

  // Contact link fallback uses pages.contact.url (routes.contact_url does not exist in Shopify Liquid).
  assert.match(liquid, /default: pages\.contact\.url/);
  assert.doesNotMatch(liquid, /routes\.contact_url/);
});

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
  assert.match(liquid, /'icon-youtube-color\.svg'\s*\|\s*asset_url/);
  assert.match(liquid, /render 'yarn-setting-text', settings: section\.settings, key: 'tagline'/);
  assert.match(liquid, /render 'yarn-setting-text', settings: section\.settings, key: 'line_label'/);
  assert.match(liquid, /render 'yarn-setting-text', settings: section\.settings, key: 'contact_label'/);
  assert.match(liquid, /render 'yarn-setting-text', settings: block\.settings, key: 'heading'/);

  // Deduplicated legal bar renders privacy policy & terms of service only (no full shop.policies loop).
  assert.match(liquid, /shop\.privacy_policy/);
  assert.match(liquid, /shop\.terms_of_service/);
  assert.doesNotMatch(liquid, /for policy in shop\.policies/);

  // Secondary social icons exclude Instagram and YouTube when shown as primary pills.
  assert.match(liquid, /render 'social-icons',[\s\S]*exclude_instagram: has_ig_pill, exclude_youtube: has_yt_pill/);

  // Contact link fallback uses pages.contact.url (routes.contact_url does not exist in Shopify Liquid).
  assert.match(liquid, /default: pages\.contact\.url/);
  assert.doesNotMatch(liquid, /routes\.contact_url/);
});

test('YouTube channel, FAQ policy copy, and finished-goods contact stay aligned across theme config and templates', () => {
  const settingsData = JSON.parse(stripComments(read('config/settings_data.json')));
  assert.equal(settingsData.current.social_youtube_link, 'https://youtube.com/@hitoami_official');

  const socialIcons = read('snippets/social-icons.liquid');
  assert.match(socialIcons, /social_youtube_link != blank and exclude_youtube != true/);
  assert.match(socialIcons, /href="\{\{ settings\.social_youtube_link \}\}"[^>]*target="_blank"[^>]*rel="noopener noreferrer"/);

  const indexJson = JSON.parse(stripComments(read('templates/index.json')));
  const faqBlocks = indexJson.sections.faq.blocks;
  assert.equal(indexJson.sections.faq.block_order.length, 7);
  assert.match(faqBlocks['item-4'].settings.text_zh, /8,800[\s\S]*10,000[\s\S]*12,000/);
  assert.match(faqBlocks['item-5'].settings.text_zh, /3–5[\s\S]*7–12/);
  assert.match(faqBlocks['item-6'].settings.text_zh, /已拆封[\s\S]*7 天/);
  assert.match(faqBlocks['item-6'].settings.text, /返品・交換を承ります/);
  assert.doesNotMatch(JSON.stringify(faqBlocks), /hitoamisupport@gmail\.com/i);

  const productJson = JSON.parse(stripComments(read('templates/product.json')));
  const shipTab = productJson.sections.main.blocks['purchase-collapsible-row-1'].settings;
  const returnTab = productJson.sections.main.blocks['purchase-collapsible-row-2'].settings;
  assert.match(shipTab.content_zh, /不计包材[\s\S]*3–5 个工作日[\s\S]*7–12 个工作日/);
  assert.match(returnTab.content_zh, /不论是否拆封[\s\S]*已拆封/);

  const collectionJson = read('templates/collection.json');
  const lineContact = read('sections/yarn-line-contact.liquid');
  assert.doesNotMatch(collectionJson, /礼赠包装|gift wrap|ギフトのご相談/i);
  assert.doesNotMatch(lineContact, /礼赠包装|gift wrap|ギフトのご相談/i);
});

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const read = (path) => fs.readFileSync(path, 'utf8');

test('global settings wire social_instagram_link to @hitoami_official', () => {
  const raw = read('config/settings_data.json').replace(/^\s*\/\*[\s\S]*?\*\//, '');
  const settings = JSON.parse(raw);
  assert.equal(settings.current.social_instagram_link, 'https://www.instagram.com/hitoami_official/');
});

test('all Instagram integration theme files exist and templates wire properly', () => {
  const requiredFiles = [
    'sections/yarn-ig-showcase.liquid',
    'sections/yarn-ig-hub.liquid',
    'snippets/yarn-ig-posts-json.liquid',
    'snippets/yarn-ig-card.liquid',
    'snippets/yarn-ig-lightbox.liquid',
    'snippets/yarn-pdp-ig.liquid',
    'templates/page.ig.json',
    'assets/yarn-ig.css',
    'assets/yarn-ig.js',
    'docs/design/instagram-integration.md',
  ];
  for (const file of requiredFiles) {
    assert.ok(fs.existsSync(file), `${file} exists`);
  }

  const indexJson = JSON.parse(read('templates/index.json').replace(/^\s*\/\*[\s\S]*?\*\//, ''));
  assert.equal(indexJson.sections['ig-showcase']?.type, 'yarn-ig-showcase');
  assert.ok(indexJson.order.includes('ig-showcase'), 'homepage order includes ig-showcase');

  const pageIgJson = JSON.parse(read('templates/page.ig.json'));
  assert.equal(pageIgJson.sections.main?.type, 'yarn-ig-hub');

  const pdpDetails = read('snippets/yarn-pdp-details.liquid');
  assert.match(pdpDetails, /render 'yarn-pdp-ig'/);
});

test('lightbox dialog stays outside horizontal scroll strip for iOS WebKit safety', () => {
  const showcase = read('sections/yarn-ig-showcase.liquid');
  const stripPos = showcase.indexOf('class="yig-strip"');
  const lightboxPos = showcase.indexOf("render 'yarn-ig-lightbox'");
  assert.ok(stripPos !== -1 && lightboxPos > stripPos, 'lightbox renders after .yig-strip');
  assert.doesNotMatch(
    showcase.slice(stripPos, lightboxPos),
    /render 'yarn-ig-lightbox'/,
    'lightbox must not sit inside .yig-strip'
  );
});

test('PDP reverse-lookup snippet renders nothing when match_count is zero', () => {
  const pdpIg = read('snippets/yarn-pdp-ig.liquid');
  assert.match(pdpIg, /assign match_count = 0/);
  assert.match(pdpIg, /\{%-\s*if match_count > 0\s*-%\}/);
});

test('hybrid video playback supports Shopify video sources and canonical Instagram embed iframe fallback', () => {
  const jsonSnippet = read('snippets/yarn-ig-posts-json.liquid');
  const igJs = read('assets/yarn-ig.js');
  const lightbox = read('snippets/yarn-ig-lightbox.liquid');
  assert.match(jsonSnippet, /p_video\.sources/);
  assert.match(igJs, /videoSources/);
  assert.match(igJs, /getCanonicalEmbedUrl/);
  assert.match(igJs, /\/embed\//);
  assert.match(igJs, /mountInstagramEmbed/);
  assert.match(lightbox, /<video[^>]*muted[^>]*playsinline/);
});

test('Instagram and LINE buttons use official color brand icons and IG yarn cards have no quick-add cart button', () => {
  const showcase = read('sections/yarn-ig-showcase.liquid');
  const lightbox = read('snippets/yarn-ig-lightbox.liquid');
  const hub = read('sections/yarn-ig-hub.liquid');
  const pdpIg = read('snippets/yarn-pdp-ig.liquid');
  const faq = read('sections/yarn-home-guide.liquid');
  const card = read('snippets/yarn-ig-card.liquid');

  assert.ok(fs.existsSync('assets/icon-instagram-color.svg'), 'centered official Instagram color SVG exists');
  assert.ok(fs.existsSync('assets/icon-instagram-color.svg.source.json'), 'Instagram color SVG source metadata exists');
  assert.match(showcase, /'icon-instagram-color\.svg'\s*\|\s*asset_url/);
  assert.match(showcase, /class="yig-btn-social"/);
  assert.match(showcase, /class="yig-link-more"/);
  assert.match(pdpIg, /'icon-instagram-color\.svg'\s*\|\s*asset_url/);
  assert.match(pdpIg, /class="yig-btn-social"/);
  assert.match(pdpIg, /variant:\s*'pdp'/);
  assert.match(pdpIg, /class="yig-profile__avatar"/);
  assert.match(lightbox, /'icon-instagram-color\.svg'\s*\|\s*asset_url/);
  assert.match(lightbox, /'line-brand-icon\.png'\s*\|\s*asset_url/);
  assert.match(hub, /'line-brand-icon\.png'\s*\|\s*asset_url/);
  assert.match(faq, /'line-brand-icon\.png'\s*\|\s*asset_url/);
  assert.doesNotMatch(card, /yarn-card-cart|cart\/add/i);
  assert.doesNotMatch(read('assets/yarn-ig.js'), /cart\/add/i);
  for (const file of ['sections/yarn-ig-hub.liquid', 'snippets/yarn-ig-card.liquid', 'snippets/yarn-ig-posts-json.liquid']) {
    assert.doesNotMatch(read(file), /yarn-ig-short-title/, `${file} uses full product.title`);
  }
});

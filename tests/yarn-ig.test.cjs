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

test('IG LCP optimization: grid top-4 eager (index 0 high), reel stays lazy, hub merges loops, showcase CSS is async', async () => {
  const { Liquid } = require('liquidjs');
  const engine = new Liquid({
    globals: {
      settings: { social_instagram_link: 'https://www.instagram.com/hitoami_official/' },
    },
  });
  engine.registerFilter('t', (key) => key);
  engine.registerFilter('money', (v) => `¥${Math.round(Number(v) / 100)}`);
  engine.registerFilter('strip_html', (v) => String(v || '').replace(/<[^>]*>/g, ''));
  engine.registerFilter('inline_asset_content', () => '<svg></svg>');
  engine.registerFilter('image_url', (img) => (typeof img === 'string' ? img : (img && img.src) || ''));
  engine.registerFilter('image_tag', (url, ...args) => {
    const attrs = args
      .filter((a) => Array.isArray(a))
      .map(([k, v]) => `${k}="${v}"`)
      .join(' ');
    return `<img src="${url}" ${attrs}>`;
  });

  const item = {
    caption: { value: 'Test caption' },
    ig_url: { value: 'https://www.instagram.com/p/abc/' },
    cover: { value: { src: '/img/ig.jpg' } },
    video: { value: null },
    note: { value: '' },
    products: { value: [] },
  };
  const cardTpl = read('snippets/yarn-ig-card.liquid');

  const grid0 = await engine.parseAndRender(cardTpl, { item, source_type: 'metaobject', index: 0, variant: 'grid' });
  assert.match(grid0, /loading="eager"/);
  assert.match(grid0, /fetchpriority="high"/);

  const grid3 = await engine.parseAndRender(cardTpl, { item, source_type: 'metaobject', index: 3, variant: 'grid' });
  assert.match(grid3, /loading="eager"/);
  assert.doesNotMatch(grid3, /fetchpriority="high"/);

  const grid4 = await engine.parseAndRender(cardTpl, { item, source_type: 'metaobject', index: 4, variant: 'grid' });
  assert.match(grid4, /loading="lazy"/);
  assert.doesNotMatch(grid4, /fetchpriority="high"/);

  const reel0 = await engine.parseAndRender(cardTpl, { item, source_type: 'metaobject', index: 0, variant: 'reel' });
  assert.match(reel0, /loading="lazy"/);
  assert.doesNotMatch(reel0, /fetchpriority="high"/);

  const hub = read('sections/yarn-ig-hub.liquid');
  assert.equal((hub.match(/for item in raw_items/g) || []).length, 2, 'single pass per source_type branch (metaobject + block fallback)');
  assert.match(hub, /capture grid_cards_html/);
  assert.match(hub, /\{\{\s*grid_cards_html\s*\}\}/);

  const showcase = read('sections/yarn-ig-showcase.liquid');
  assert.match(showcase, /href="\{\{\s*'yarn-ig\.css'\s*\|\s*asset_url\s*\}\}"\s+media="print"\s+onload="this\.media='all'"/);
  assert.match(showcase, /<noscript>\{\{\s*'yarn-ig\.css'\s*\|\s*asset_url\s*\|\s*stylesheet_tag\s*\}\}<\/noscript>/);

  const pdpIg = read('snippets/yarn-pdp-ig.liquid');
  assert.match(pdpIg, /\{\{\s*'yarn-ig\.css'\s*\|\s*asset_url\s*\|\s*stylesheet_tag\s*\}\}/);
});

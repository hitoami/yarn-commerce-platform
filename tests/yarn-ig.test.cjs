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
  assert.equal((hub.match(/for (?:item in raw_items|entry in iter_list)/g) || []).length, 2, 'single pass per source_type branch (metaobject + block fallback)');
  assert.match(hub, /capture grid_cards_html/);
  assert.match(hub, /\{\{\s*grid_cards_html\s*\}\}/);

  const showcase = read('sections/yarn-ig-showcase.liquid');
  assert.match(showcase, /href="\{\{\s*'yarn-ig\.css'\s*\|\s*asset_url\s*\}\}"\s+media="print"\s+onload="this\.media='all'"/);
  assert.match(showcase, /<noscript>\{\{\s*'yarn-ig\.css'\s*\|\s*asset_url\s*\|\s*stylesheet_tag\s*\}\}<\/noscript>/);

  const pdpIg = read('snippets/yarn-pdp-ig.liquid');
  assert.match(pdpIg, /\{\{\s*'yarn-ig\.css'\s*\|\s*asset_url\s*\|\s*stylesheet_tag\s*\}\}/);
});

function createIgLiquidEngine() {
  const { Liquid } = require('liquidjs');
  const engine = new Liquid({
    root: 'snippets',
    extname: '.liquid',
    globals: {
      routes: { root_url: '/' },
      settings: { social_instagram_link: 'https://www.instagram.com/hitoami_official/' },
    },
  });
  engine.registerFilter('t', (key, ...args) => {
    const params = Object.fromEntries(args.filter((a) => Array.isArray(a)));
    if (key === 'yarn_project.kit_price_from' && params.price) return `From ${params.price}`;
    return key;
  });
  engine.registerFilter('money', (v) => `¥${Math.round(Number(v) / 100)}`);
  engine.registerFilter('money_without_trailing_zeros', (v) => `¥${Math.round(Number(v) / 100)}`);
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
  return engine;
}

function makeKit({ id = 101, url = '/pages/kits/bucket-bag', title = '透かし編みバッグキット', price1 = 68000, qty1 = 2, price2 = null, qty2 = 0, available = true, stock = 10 } = {}) {
  const cw1 = {
    yarn_1: {
      value: {
        id: 9001,
        price: price1,
        available,
        inventory_management: 'shopify',
        inventory_policy: 'deny',
        inventory_quantity: stock,
        product: { title: 'きらめきコード' },
      },
    },
    qty_1: { value: qty1 },
    yarn_2: { value: null },
    qty_2: { value: 0 },
    yarn_3: { value: null },
    qty_3: { value: 0 },
  };
  const colorways = [cw1];
  if (price2 !== null) {
    colorways.push({
      yarn_1: {
        value: {
          id: 9002,
          price: price2,
          available,
          inventory_management: 'shopify',
          inventory_policy: 'deny',
          inventory_quantity: stock,
          product: { title: 'コットンコード' },
        },
      },
      qty_1: { value: qty2 || qty1 },
      yarn_2: { value: null },
      qty_2: { value: 0 },
      yarn_3: { value: null },
      qty_3: { value: 0 },
    });
  }
  return {
    system: { id, url },
    title: { value: title },
    cover: { value: { src: '/img/kit.jpg' } },
    colorways: { value: colorways },
  };
}

function makeYarn({ id = 501, url = '/products/sparkle-cord', title = 'きらめきコード', price = 68000, priceVaries = false, priceMin = null } = {}) {
  return {
    id,
    url,
    title,
    price,
    price_varies: priceVaries,
    price_min: priceMin ?? price,
    selected_or_first_available_variant: { price },
    featured_image: { src: '/img/yarn.jpg' },
    metafields: { yarn: { card_image: { value: null }, spec_line: { value: '100g' } } },
  };
}

test('ig_post knit_kit support: backwards compatible without kits field, prioritizes kits, never renders ¥0', async () => {
  const engine = createIgLiquidEngine();

  // 1. Pre-migration ig_post without kits property (kits === undefined)
  const legacyItem = {
    caption: { value: 'Legacy post' },
    ig_url: { value: 'https://www.instagram.com/reel/abc/' },
    cover: { value: { src: '/img/legacy.jpg' } },
    video: { value: null },
    note: { value: '' },
    products: { value: [makeYarn({ price: 68000 })] },
  };
  const legacyHtml = await engine.renderFile('yarn-ig-card', { item: legacyItem, source_type: 'metaobject', index: 0, variant: 'grid' });
  assert.match(legacyHtml, /yarn_ig\.tag_has_yarn/);
  assert.match(legacyHtml, /きらめきコード/);
  assert.match(legacyHtml, /¥680/);

  // 2. Zero-price product must never render ¥0
  const zeroProdItem = {
    ...legacyItem,
    products: { value: [makeYarn({ price: 0 })] },
  };
  const zeroProdHtml = await engine.renderFile('yarn-ig-card', { item: zeroProdItem, source_type: 'metaobject', index: 0, variant: 'grid' });
  assert.doesNotMatch(zeroProdHtml, /¥0/);
  assert.match(zeroProdHtml, /yarn_project\.kit_not_on_sale/);

  // 3. Kit + Product: kit takes priority, shows tag_has_kit and computed kit price
  const kitAndProdItem = {
    ...legacyItem,
    kits: { value: [null, makeKit({ price1: 68000, qty1: 2, price2: 80000, qty2: 2 })] },
  };
  const kitHtml = await engine.renderFile('yarn-ig-card', { item: kitAndProdItem, source_type: 'metaobject', index: 0, variant: 'reel' });
  assert.match(kitHtml, /yarn_ig\.tag_has_kit/);
  assert.match(kitHtml, /透かし編みバッグキット/);
  assert.match(kitHtml, /From ¥1360/);

  // 4. Sold-out and pending kits show status copy, never ¥0
  const soldOutKitItem = {
    ...legacyItem,
    kits: { value: [makeKit({ price1: 68000, qty1: 2, available: false })] },
    products: { value: [] },
  };
  const soldOutHtml = await engine.renderFile('yarn-ig-card', { item: soldOutKitItem, source_type: 'metaobject', index: 0, variant: 'grid' });
  assert.match(soldOutHtml, /yarn_project\.kit_card_sold_out/);
  assert.doesNotMatch(soldOutHtml, /¥0/);

  const pendingKitItem = {
    ...legacyItem,
    kits: { value: [makeKit({ price1: 0, qty1: 2 })] },
    products: { value: [] },
  };
  const pendingHtml = await engine.renderFile('yarn-ig-card', { item: pendingKitItem, source_type: 'metaobject', index: 0, variant: 'grid' });
  assert.match(pendingHtml, /yarn_project\.kit_card_pending/);
  assert.doesNotMatch(pendingHtml, /¥0/);
});

test('yarn-ig-posts-json outputs valid JSON for all 4 combinations of kits and products', async () => {
  const engine = createIgLiquidEngine();
  const base = {
    ig_url: { value: 'https://www.instagram.com/reel/test1/' },
    cover: { value: { src: '/img/post.jpg' } },
    video: { value: null },
    note: { value: 'かぎ針5/0号' },
  };
  const items = [
    {
      ...base,
      system: { id: 'gid://shopify/Metaobject/1' },
      caption: { value: 'Both kit and yarn' },
      kits: { value: [makeKit({ price1: 50000, qty1: 2 })] },
      products: { value: [makeYarn({ id: 501, price: 50000 })] },
    },
    {
      ...base,
      system: { id: 'gid://shopify/Metaobject/2' },
      caption: { value: 'Kit only (sold out)' },
      kits: { value: [makeKit({ title: '品切れキット', price1: 50000, qty1: 2, available: false })] },
      products: { value: [] },
    },
    {
      ...base,
      system: { id: 'gid://shopify/Metaobject/3' },
      caption: { value: 'Yarn only (legacy undefined kits)' },
      products: { value: [makeYarn({ id: 502, title: 'パールレース', price: 42000 })] },
    },
    {
      ...base,
      system: { id: 'gid://shopify/Metaobject/4' },
      caption: { value: 'Neither kit nor yarn' },
      kits: { value: [] },
      products: { value: [] },
    },
  ];

  const html = await engine.renderFile('yarn-ig-posts-json', { items, source_type: 'metaobject', limit: 24 });
  const match = html.match(/<script type="application\/json" data-yig-items>([\s\S]*?)<\/script>/);
  assert.ok(match, 'JSON script tag rendered');
  const parsed = JSON.parse(match[1]);
  assert.equal(parsed.length, 4);

  assert.equal(parsed[0].id, 'gid://shopify/Metaobject/1');
  assert.equal(parsed[0].categoryLabel, 'yarn_ig.tag_has_kit');
  assert.equal(parsed[0].products.length, 2);
  assert.equal(parsed[0].products[0].kind, 'kit');
  assert.equal(parsed[0].products[0].state, 'ready');
  assert.equal(parsed[0].products[0].price, '¥1000');
  assert.equal(parsed[0].products[1].kind, 'yarn');
  assert.equal(parsed[0].products[1].price, '¥500');

  assert.equal(parsed[1].categoryLabel, 'yarn_ig.tag_has_kit');
  assert.equal(parsed[1].products.length, 1);
  assert.equal(parsed[1].products[0].kind, 'kit');
  assert.equal(parsed[1].products[0].state, 'sold_out');
  assert.equal(parsed[1].products[0].price, '');

  assert.equal(parsed[2].categoryLabel, 'yarn_ig.tag_has_yarn');
  assert.equal(parsed[2].products.length, 1);
  assert.equal(parsed[2].products[0].kind, 'yarn');
  assert.equal(parsed[2].products[0].title, 'パールレース');

  assert.equal(parsed[3].categoryLabel, 'yarn_ig.tag_course');
  assert.equal(parsed[3].products.length, 0);

  // PDP filter_product_id only includes posts matching that product, while preserving kit links on that post
  const pdpHtml = await engine.renderFile('yarn-ig-posts-json', {
    items,
    source_type: 'metaobject',
    limit: 6,
    filter_product_id: 501,
  });
  const pdpParsed = JSON.parse(pdpHtml.match(/<script type="application\/json" data-yig-items>([\s\S]*?)<\/script>/)[1]);
  assert.equal(pdpParsed.length, 1);
  assert.equal(pdpParsed[0].id, 'gid://shopify/Metaobject/1');
  assert.equal(pdpParsed[0].products[0].kind, 'kit');
});

test('IG lightbox JS omits raw unicode arrows and admin script marks kits non-translatable', () => {
  const igJs = read('assets/yarn-ig.js');
  assert.doesNotMatch(igJs, /[→↗]/, 'assets/yarn-ig.js must not inject raw unicode arrows into pill CTAs');
  assert.match(igJs, /yig-lightbox__prod-badge/);
  assert.match(igJs, /i18nViewKit/);
  assert.match(igJs, /i18nBrowseYarnShort/);

  const adminJs = read('scripts/shopify-admin.cjs');
  assert.match(adminJs, /ig_post:\s*new Set\(\[[^\]]*'kits'[^\]]*\]\)/);

  for (const file of ['sections/yarn-ig-showcase.liquid', 'sections/yarn-ig-hub.liquid']) {
    assert.doesNotMatch(read(file), /关联毛线或材料包/, `${file} block product setting should not claim to pick knit_kit`);
  }
});

test('yarn-ig-hub featured banner prefers knit_kit, formats kit_price_from, and never renders ¥0', async () => {
  const engine = createIgLiquidEngine();
  engine.registerFilter('asset_url', (f) => `/assets/${f}`);
  engine.registerFilter('stylesheet_tag', (u) => `<link rel="stylesheet" href="${u}">`);
  const hubLiquid = read('sections/yarn-ig-hub.liquid').replace(/\{%-?\s*schema\s*-?%\}[\s\S]*?\{%-?\s*endschema\s*-?%\}/, '');

  const kitPost = {
    system: { id: 'gid://shopify/Metaobject/10' },
    caption: { value: '透かし編みバケットバッグ' },
    ig_url: { value: 'https://www.instagram.com/reel/kit1/' },
    cover: { value: { src: '/img/kit-post.jpg' } },
    video: { value: null },
    note: { value: '' },
    kits: { value: [makeKit({ title: '水桶包材料包', price1: 68000, qty1: 2, price2: 80000, qty2: 2 })] },
    products: { value: [makeYarn({ price: 0 })] },
  };
  const ctx = {
    section: { id: 'main', settings: {}, blocks: [] },
    shop: { metaobjects: { ig_post: { values: [kitPost] } } },
    collections: { yarn: { url: '/collections/yarn' } },
    pages: { kits: { url: '/pages/kits' }, contact: { url: '/pages/contact' } },
    settings: { social_instagram_link: 'https://www.instagram.com/hitoami_official/', yarn_line_url: '' },
    localization: { language: { iso_code: 'ja' } },
  };
  const html = await engine.parseAndRender(hubLiquid, ctx);
  assert.match(html, /class="yig-hub__featured"/);
  assert.match(html, /水桶包材料包 · From ¥1360/);
  assert.doesNotMatch(html, /¥0/);

  // Zero-price yarn fallback in featured banner also avoids ¥0
  const zeroYarnPost = {
    ...kitPost,
    kits: undefined,
    products: { value: [makeYarn({ title: '未定价毛线', price: 0 })] },
  };
  const htmlZero = await engine.parseAndRender(hubLiquid, {
    ...ctx,
    shop: { metaobjects: { ig_post: { values: [zeroYarnPost] } } },
  });
  assert.match(htmlZero, /未定价毛线 · yarn_project\.kit_not_on_sale/);
  assert.doesNotMatch(htmlZero, /¥0/);
});

test('yarn-ig-sort-order sorts ig_post by hot_score descending via 0-based indices without handle lookups', async () => {
  const engine = createIgLiquidEngine();
  const makePost = (handle, score) => ({
    system: { id: `gid://shopify/Metaobject/${handle}`, handle },
    caption: { value: `Post ${handle}` },
    ig_url: { value: `https://www.instagram.com/reel/${handle}/` },
    cover: { value: { src: `/img/${handle}.jpg` } },
    video: { value: null },
    note: { value: '' },
    products: { value: [] },
    ...(score !== undefined ? { hot_score: { value: score } } : {}),
  });

  // 1. All missing/zero hot_score -> outputs empty string (zero overhead, preserves original single pass)
  const legacyPosts = [makePost('ig-a'), makePost('ig-b'), makePost('ig-c')];
  const legacyOrder = (await engine.renderFile('yarn-ig-sort-order', { items: legacyPosts })).trim();
  assert.equal(legacyOrder, '');

  // 2. Mixed hot_score -> highest first, ties preserve original order
  const mixedPosts = [
    makePost('ig-old-1', 120),
    makePost('ig-viral-1', 2500),
    makePost('ig-unset'),
    makePost('ig-viral-2', 2500),
    makePost('ig-mid', 680),
  ];
  const sortedIndices = (await engine.renderFile('yarn-ig-sort-order', { items: mixedPosts })).trim();
  assert.equal(sortedIndices, '1,3,4,0,2');

  // 3. yarn-ig-posts-json honors sorted_indices without any shop.metaobjects.ig_post[handle] lookup
  const jsonHtml = await engine.renderFile('yarn-ig-posts-json', {
    items: mixedPosts,
    sorted_indices: sortedIndices,
    source_type: 'metaobject',
    limit: 3,
  });
  const parsed = JSON.parse(jsonHtml.match(/<script type="application\/json" data-yig-items>([\s\S]*?)<\/script>/)[1]);
  assert.deepEqual(
    parsed.map((p) => p.caption),
    ['Post ig-viral-1', 'Post ig-viral-2', 'Post ig-mid']
  );

  // 4. Guard against Shopify's 20-unique-handle lookup limit across all IG templates
  for (const file of ['sections/yarn-ig-showcase.liquid', 'sections/yarn-ig-hub.liquid', 'snippets/yarn-ig-posts-json.liquid']) {
    assert.doesNotMatch(read(file), /shop\.metaobjects\.ig_post\[/, `${file} must not do per-handle metaobject lookups (20-handle Shopify limit)`);
  }
});

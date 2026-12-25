const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const zlib = require('node:zlib');

const read = (file) => fs.readFileSync(file, 'utf8');

function readPngMetaAndCorners(file) {
  const buf = fs.readFileSync(file);
  assert.deepEqual(buf.subarray(0, 8), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), `${file} must be a valid PNG`);
  let offset = 8;
  let width = 0;
  let height = 0;
  let colorType = -1;
  const idatChunks = [];
  while (offset < buf.length) {
    const len = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString('ascii');
    const data = buf.subarray(offset + 8, offset + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      colorType = data[9];
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
    offset += 12 + len;
  }
  const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : 0;
  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const stride = width * bpp;
  const rows = [];
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const row = Buffer.alloc(stride);
    const prev = y > 0 ? rows[y - 1] : Buffer.alloc(stride);
    for (let i = 0; i < stride; i++) {
      const x = raw[y * (stride + 1) + 1 + i];
      const a = i >= bpp ? row[i - bpp] : 0;
      const b = prev[i];
      const c = i >= bpp ? prev[i - bpp] : 0;
      let val = x;
      if (filter === 1) val = (x + a) & 0xff;
      else if (filter === 2) val = (x + b) & 0xff;
      else if (filter === 3) val = (x + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        const pr = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
        val = (x + pr) & 0xff;
      }
      row[i] = val;
    }
    rows.push(row);
  }
  const pixelAt = (px, py) => [...rows[py].subarray(px * bpp, px * bpp + bpp)];
  return {
    width,
    height,
    colorType,
    corners: [
      pixelAt(0, 0),
      pixelAt(width - 1, 0),
      pixelAt(0, height - 1),
      pixelAt(width - 1, height - 1),
    ],
    center: pixelAt(Math.floor(width / 2), Math.floor(height / 2)),
  };
}

test('P0-1: yarn-collection-browse defines priceBands before popstate and avoids bare AbortSignal.timeout', () => {
  const src = read('assets/yarn-collection-browse.js');
  assert.match(src, /const priceBands = priceButtons\.map\(\(b\) => b\.dataset\.yfbPrice\);/);
  assert.match(src, /priceBand: activeBand\(nextParams, priceBands\) \|\| ''/);
  assert.doesNotMatch(src, /AbortSignal\.timeout\(/, 'iOS Safari < 16 lacks AbortSignal.timeout');
});

test('P0-2: cart.js registers CartItems cleanly even when external StandardEvents script fails to load', () => {
  const src = read('assets/cart.js');
  const defined = new Map();
  class FakeHTMLElement {
    connectedCallback() {}
  }
  const sandbox = {
    window: {},
    HTMLElement: FakeHTMLElement,
    customElements: { define: (name, ctor) => defined.set(name, ctor), get: (name) => defined.get(name) },
    document: { addEventListener: () => {}, querySelector: () => null },
    subscribe: () => () => {},
    PUB_SUB_EVENTS: { cartUpdate: 'cart-update' },
    ON_CHANGE_DEBOUNCE_TIMER: 300,
    debounce: (fn) => fn,
  };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(src, sandbox, { filename: 'assets/cart.js' });
  assert.ok(defined.has('cart-items'), 'cart-items custom element must still register when StandardEvents is absent');
  const CartItemsCtor = defined.get('cart-items');
  assert.ok(CartItemsCtor.prototype instanceof FakeHTMLElement);
});

const parseJsonc = (file) => JSON.parse(read(file).replace(/^\s*\/\*[\s\S]*?\*\//, ''));

test('P0-4: Chinese and Japanese locale files contain no known mistranslations', () => {
  const zh = parseJsonc('locales/zh-CN.json');
  const ja = parseJsonc('locales/ja.json');
  assert.equal(zh.sections.cart.new_estimated_total, '新的预计总额');
  assert.equal(zh.sections.collection_template.title, '商品系列');
  assert.equal(zh.customer.addresses.edit, '编辑');
  assert.equal(ja.templates.search.products, '商品');
  assert.doesNotMatch(ja.recipient.form.expanded, /ギフトカードカード/);
  assert.doesNotMatch(ja.recipient.form.collapsed, /ギフトカードカード/);
});

test('P0-5: settings_data configures yarn_line_url and theme.liquid provides transparent favicon, apple-touch-icon, theme-color, and safe speculationrules', () => {
  const settings = read('config/settings_data.json');
  assert.match(settings, /"yarn_line_url":\s*"https:\/\/lin\.ee\/p5xrDGo"/);
  assert.ok(fs.existsSync('assets/hitoami-favicon-32.png'));
  assert.ok(fs.existsSync('assets/hitoami-favicon-32.png.source.json'));
  assert.ok(fs.existsSync('assets/hitoami-favicon-96.png'));
  assert.ok(fs.existsSync('assets/hitoami-favicon-96.png.source.json'));
  assert.ok(fs.existsSync('assets/hitoami-apple-touch-icon.png'));
  assert.ok(fs.existsSync('assets/hitoami-apple-touch-icon.png.source.json'));

  for (const [file, expectedSize] of [
    ['assets/hitoami-favicon-32.png', 32],
    ['assets/hitoami-favicon-96.png', 96],
  ]) {
    const png = readPngMetaAndCorners(file);
    assert.equal(png.width, expectedSize, `${file} width`);
    assert.equal(png.height, expectedSize, `${file} height`);
    assert.equal(png.colorType, 6, `${file} must be RGBA with alpha channel`);
    for (const corner of png.corners) {
      assert.equal(corner[3], 0, `${file} corners must be transparent (no solid box background)`);
    }
    assert.equal(png.center[3], 255, `${file} center logo mark must remain opaque`);
  }

  const appleIcon = readPngMetaAndCorners('assets/hitoami-apple-touch-icon.png');
  assert.equal(appleIcon.width, 180);
  assert.equal(appleIcon.height, 180);
  assert.equal(appleIcon.colorType, 2, 'apple-touch-icon must stay opaque RGB for iOS home screen');

  const layout = read('layout/theme.liquid');
  assert.match(layout, /<meta name="theme-color" content="#fffdfa">/);
  assert.match(layout, /hitoami-favicon-32\.png/);
  assert.match(layout, /hitoami-favicon-96\.png/);
  assert.match(layout, /hitoami-apple-touch-icon\.png/);
  for (const fallbackFile of ['layout/password.liquid', 'templates/gift_card.liquid']) {
    const src = read(fallbackFile);
    assert.match(src, /hitoami-favicon-32\.png/, `${fallbackFile} fallback 32px favicon`);
    assert.match(src, /hitoami-favicon-96\.png/, `${fallbackFile} fallback 96px favicon`);
  }
  assert.match(layout, /<script type="speculationrules">/);
  assert.match(layout, /"prefetch":/);
  assert.doesNotMatch(layout, /"prerender":/, 'must not prerender to avoid polluting PageViewEvent');
  assert.match(layout, /"eagerness":\s*"moderate"/);
  assert.match(layout, /spec_prefix \| append: 'products\/\*'/);
  assert.match(layout, /spec_prefix \| append: 'cart\*'/);
  assert.match(layout, /spec_prefix \| append: 'checkout\*'/);
  assert.match(layout, /if page_description != blank/);
});

test('P1 font LCP + WCAG contrast + A11y + SEO + JSON-LD guardrails', () => {
  const cardsCss = read('assets/yarn-cards.css');
  assert.match(cardsCss, /\.yx-product-card__title,\s*\.yx-catalog-card \.card__heading\s*\{[^}]*font-family:\s*var\(--yarn-body\)/);
  assert.match(cardsCss, /\.yx-project-pick__title\s*\{[^}]*font-family:\s*var\(--yarn-body\)/);
  assert.match(cardsCss, /\.yx-quick-add__title\s*\{[^}]*font-family:\s*var\(--yarn-body\)/);
  assert.match(cardsCss, /\.yx-product-card__price,\s*\.yx-catalog-card \.price\s*\{[^}]*color:\s*var\(--yarn-action\)/);
  assert.match(cardsCss, /\.yx-product-card__was\s*\{[^}]*color:\s*var\(--yarn-text-muted\)/);

  const allCss = read('assets/yarn-all-catalog.css');
  assert.match(allCss, /\.yac-tab\[aria-selected='true'\] \.yac-tab__count\s*\{[^}]*background:\s*var\(--yarn-action-strong\)/);

  const pdpCss = read('assets/yarn-pdp.css');
  assert.doesNotMatch(pdpCss, /\.product-form__quantity \.form__label\s*\{\s*display:\s*none;/);

  const pdpIg = read('snippets/yarn-pdp-ig.liquid');
  assert.match(pdpIg, /yig-profile__cat-mobile[\s\S]*width="120"[\s\S]*height="118"/);
  const igShowcase = read('sections/yarn-ig-showcase.liquid');
  assert.match(igShowcase, /yig-profile__cat-mobile[\s\S]*width="120"[\s\S]*height="118"/);
  assert.match(igShowcase, /yig-profile__cat-desktop[\s\S]*width="152"[\s\S]*height="149"/);

  const metaTags = read('snippets/meta-tags.liquid');
  assert.match(metaTags, /if page_description == blank and og_description != blank[\s\S]*<meta name="description"/);

  const header = read('sections/header.liquid');
  assert.doesNotMatch(header, /http:\/\/schema\.org/);
  assert.match(header, /https:\/\/schema\.org/);
  assert.match(header, /"url":\s*\{\{\s*request\.origin \| json\s*\}\}/);

  const buildFonts = read('scripts/build-fonts.py');
  assert.match(buildFonts, /"--chunkSize",\s*"40000"/);

  // Preview Lighthouse follow-ups: WCAG contrast on IG card product link, label-content-name-mismatch, and homepage hero CLS
  const igCss = read('assets/yarn-ig.css');
  assert.match(igCss, /\.yig-card\s*\{[^}]*position:\s*relative;/, '.yig-card must establish positioning context so .visually-hidden does not escape .yig-strip and cause horizontal overflow');
  assert.match(igCss, /\.yig-card__meta--product\s*\{[^}]*color:\s*var\(--yarn-action\)/);

  const igCard = read('snippets/yarn-ig-card.liquid');
  assert.doesNotMatch(igCard, /<button[\s\S]*?class="yig-card[\s\S]*?aria-label=/);
  assert.match(igCard, /<span class="visually-hidden"> — \{\{ 'yarn_ig\.open_post' \| t \}\}<\/span>/);

  const langSwitch = read('snippets/yarn-language-switch.liquid');
  assert.doesNotMatch(langSwitch, /<summary class="yarn-lang__button[^"]*"[^>]*aria-label=/);
  assert.match(langSwitch, /<span class="visually-hidden">\{\{ 'localization\.language_label' \| t \}\}: <\/span>/);

  for (const file of ['sections/yarn-collection-browse.liquid', 'sections/yarn-search.liquid', 'snippets/yarn-all-catalog.liquid']) {
    assert.doesNotMatch(read(file), /yfb__trigger--sort"[^>]*aria-label=/, `${file} sort summary must not override visible sort text with aria-label`);
  }

  const layout = read('layout/theme.liquid');
  assert.match(layout, /if template\.name == 'index'[\s\S]*hitoami-hero\.css/);
  const heroLiquid = read('sections/hitoami-hero.liquid');
  assert.match(heroLiquid, /unless template\.name == 'index'[\s\S]*hitoami-hero\.css/);
});

test('P1 runtime fluidity: Quick-Add timeout/uncertain/incremental DOM, Lightbox cache/guard, CartDrawer rAF/bfcache, DetailsModal lock', () => {
  const cardJs = `${read('assets/yarn-card-actions.js')}\n${read('assets/yarn-quick-add-sheet.js')}`;
  assert.match(cardJs, /CART_TIMEOUT_MS\s*=\s*15000/);
  assert.match(cardJs, /err\.uncertain\s*=\s*isServerErr/);
  assert.match(cardJs, /quickAdd\.uncertain/);
  assert.match(cardJs, /submitSeq/);
  assert.match(cardJs, /buildQuickAddProductDom/);
  assert.match(cardJs, /buildQuickAddKitDom/);
  assert.match(cardJs, /isModifiedNav/);

  const allCatalogLiquid = read('snippets/yarn-all-catalog.liquid');
  assert.match(allCatalogLiquid, /limit: 8/);
  const allCatalogGrid = read('sections/yarn-all-catalog-grid.liquid');
  assert.match(allCatalogGrid, /if current_page == 1/);

  const modalJs = read('assets/product-modal.js');
  assert.match(modalJs, /if \(clamped === this\.currentIndex\) return;/);
  assert.match(modalJs, /this\._visibleMediaCache/);

  const drawerJs = read('assets/cart-drawer.js');
  assert.match(drawerJs, /cancelAnimationFrame\(this\._openRaf1\)/);
  assert.match(drawerJs, /refreshOnBfcache/);

  const detailsModalJs = read('assets/details-modal.js');
  assert.match(detailsModalJs, /YarnScrollLock\.lock\(this\)/);
  assert.match(detailsModalJs, /YarnScrollLock\.unlock\(this\)/);

  const globalJs = read('assets/global.js');
  assert.match(globalJs, /window\.visualViewport/);
  assert.match(globalJs, /vv\.scale <= 1\.01/);
  assert.match(globalJs, /event\.key !== 'Tab'/);
  assert.match(globalJs, /elementToFocus\.focus\(\{ preventScroll: true \}\)/);
});

test('P1 delivery guardrails: release.sh post-publish patrol & ui-patrol covers /collections/all and /pages/kits', () => {
  const release = read('scripts/release.sh');
  assert.match(release, /npm run patrol -- --live --pages home,collection,all,pdp/);
  const patrol = read('scripts/ui-patrol.cjs');
  assert.match(patrol, /'all'/);
  assert.match(patrol, /'kits'/);
  const workflow = read('.github/workflows/ui-patrol.yml');
  assert.match(workflow, /steps\.patrol\.outputs\.exit_code != '0' && steps\.patrol\.outputs\.exit_code != '3'/);
});

test('Shared foundation guardrails: body-font ja tracking, locale copy consistency, and brand tagline key', () => {
  const tokens = read('assets/yarn-design-tokens.css');
  const jaTrackBlock = tokens.match(/:root:lang\(ja\) :is\(([\s\S]*?)\) \{\s*letter-spacing: -0\.05em;/)?.[1] || '';
  assert.ok(jaTrackBlock);
  for (const sel of ['.yx-product-card__title', '.yx-project-pick__title', '.yx-quick-add__title', '.yx-catalog-card .card__heading']) {
    assert.ok(!jaTrackBlock.includes(sel), `${sel} uses --yarn-body and must not sit in the -0.05em display tracking list`);
  }
  assert.match(
    tokens,
    /:root:lang\(ja\) :is\(#YarnQuickAddDialog \.yx-quick-add__title, \.yx-catalog-card \.card__heading\)\s*\{\s*letter-spacing:\s*0;\s*\}/,
  );

  const ja = parseJsonc('locales/ja.json');
  const zh = parseJsonc('locales/zh-CN.json');
  const en = parseJsonc('locales/en.default.json');

  for (const [name, loc] of [['ja', ja], ['zh-CN', zh], ['en.default', en]]) {
    assert.doesNotMatch(loc.yarn_pdp.works_note_editorial, /LINE/, `${name}: yarn_pdp.works_note_editorial must reflect embedded kit video, not LINE`);
    assert.equal(loc.yarn_pdp.ig_tagline, 'One Stitch, More Warmth.', `${name}: yarn_pdp.ig_tagline`);
  }
  assert.equal(ja.yarn_collection.facet_color_variegated, '段染め・グラデーション');
  assert.equal(ja.yarn_project.card_option_colon, '：');
  assert.equal(zh.yarn_project.card_option_colon, '：');
  assert.equal(en.yarn_project.card_option_colon, ': ');

  for (const file of ['snippets/yarn-pdp-ig.liquid', 'sections/yarn-ig-showcase.liquid']) {
    const src = read(file);
    assert.match(src, /'yarn_pdp\.ig_tagline' \| t/, `${file} must read yarn_pdp.ig_tagline via locale`);
    assert.doesNotMatch(src, /One Stitch, More Warmth\./, `${file} must not hardcode brand tagline`);
  }
});

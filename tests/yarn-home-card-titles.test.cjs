const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Liquid } = require('liquidjs');

const read = (file) => fs.readFileSync(path.resolve(file), 'utf8');

function createEngine() {
  const engine = new Liquid({
    root: [path.resolve('sections'), path.resolve('snippets')],
    extname: '.liquid',
    globals: {
      request: { locale: { iso_code: 'ja' }, design_mode: false },
      settings: { social_instagram_link: 'https://www.instagram.com/hitoami_official/' },
    },
  });
  engine.registerFilter('t', (key) => key);
  engine.registerFilter('money', (value) => `¥${Math.round(Number(value) / 100)}`);
  engine.registerFilter('strip_html', (value) => String(value || '').replace(/<[^>]*>/g, ''));
  engine.registerFilter('inline_asset_content', () => '<svg></svg>');
  engine.registerFilter('image_url', (img) => (typeof img === 'string' ? img : (img && img.src) || ''));
  engine.registerFilter('image_tag', (url, ...args) => {
    const altArg = args.find((a) => Array.isArray(a) && a[0] === 'alt');
    const alt = altArg ? altArg[1] : '';
    return `<img src="${url}" alt="${alt}">`;
  });
  return engine;
}

test('storefront product, kit, yarn-tile, cart-addon, and native card titles never clamp or truncate', () => {
  const noClipPattern = /line-clamp|text-overflow:\s*ellipsis|white-space:\s*nowrap|overflow:\s*hidden/;

  const cardsCss = read('assets/yarn-cards.css');
  assert.doesNotMatch(
    cardsCss,
    /\.yx-product-card__title[^{]*\{[^}]*(?:line-clamp|text-overflow:\s*ellipsis|white-space:\s*nowrap|overflow:\s*hidden)/
  );
  assert.doesNotMatch(
    cardsCss,
    /\.yx-catalog-card\s+\.card__heading[^{]*\{[^}]*(?:line-clamp|text-overflow:\s*ellipsis|white-space:\s*nowrap|overflow:\s*hidden)/
  );
  assert.doesNotMatch(cardsCss, /#MainContent\[data-template='index'\]\s+\.yx-product-card__title/);
  assert.match(cardsCss, /\.yx-product-card__title,\s*\.yx-catalog-card\s+\.card__heading\s*\{[^}]*overflow-wrap:\s*anywhere;/);

  const kitTitleRule = cardsCss.match(/\.yx-project-pick__title\s*\{[^}]*\}/);
  assert.ok(kitTitleRule, '.yx-project-pick__title rule exists');
  assert.doesNotMatch(kitTitleRule[0], noClipPattern);

  const allCatalogCss = read('assets/yarn-all-catalog.css');
  assert.doesNotMatch(allCatalogCss, /\.yac-kit-card\s+\.yx-project-pick__title\s*\{[^}]*(?:line-clamp|ellipsis|nowrap|overflow:\s*hidden)/);
  assert.match(allCatalogCss, /\.yac-kit-card\s+\.yx-project-pick__head\s*\{[^}]*flex-wrap:\s*wrap;/);

  const kitCss = read('assets/yarn-kit.css');
  const kitListTitleRule = kitCss.match(/\.yk-list__card\s+\.yx-project-pick__title\s*\{[^}]*\}/);
  assert.ok(kitListTitleRule, '.yk-list__card .yx-project-pick__title rule exists');
  assert.doesNotMatch(kitListTitleRule[0], noClipPattern);
  assert.match(kitListTitleRule[0], /overflow-wrap:\s*anywhere;/);

  const kitPdpCss = read('assets/yarn-kit-pdp.css');
  const yarnTileNameRule = kitPdpCss.match(/\.yk-yarn-tile__name\s*\{[^}]*\}/);
  assert.ok(yarnTileNameRule, '.yk-yarn-tile__name rule exists');
  assert.doesNotMatch(yarnTileNameRule[0], noClipPattern);
  assert.match(yarnTileNameRule[0], /overflow-wrap:\s*anywhere;/);

  const cartCss = read('assets/yarn-cart.css');
  const addonTitleRule = cartCss.match(/^\.yarn-cart-addon__text > span\s*\{[^}]*\}/m);
  assert.ok(addonTitleRule, '.yarn-cart-addon__text > span rule exists');
  assert.doesNotMatch(addonTitleRule[0], noClipPattern);

  const protoCss = read('assets/yarn-prototype.css');
  const nativeHeadingRule = protoCss.match(/^\.card__heading\s*\{[^}]*\}/m);
  assert.ok(nativeHeadingRule, '.card__heading rule exists');
  assert.doesNotMatch(nativeHeadingRule[0], noClipPattern);
  const nativeProductHeadingRule = protoCss.match(/\.product-card-wrapper\s+\.card__heading\s*\{[^}]*\}/);
  assert.ok(nativeProductHeadingRule, '.product-card-wrapper .card__heading rule exists');
  assert.doesNotMatch(nativeProductHeadingRule[0], noClipPattern);

  const articleCard = read('snippets/article-card.liquid');
  assert.doesNotMatch(articleCard, /article\.title\s*\|\s*truncate/);
});

test('IG cards and lightbox product cards render full caption and product titles across all pages', async () => {
  const igCss = read('assets/yarn-ig.css');
  for (const selector of [
    /^\.yig-card__title\s*\{[^}]*\}/m,
    /^\.yig-card__meta\s*\{[^}]*\}/m,
    /^\.yig-card__meta--product\s*\{[^}]*\}/m,
    /^\.yig-card__meta-name\s*\{[^}]*\}/m,
    /^\.yig-card--pdp\s+\.yig-card__meta--product\s*\{[^}]*\}/m,
    /^\.yig-lightbox__m-info\s+strong\s*\{[^}]*\}/m,
    /^\.yig-lightbox__prod-info\s+strong\s*\{[^}]*\}/m,
  ]) {
    const match = igCss.match(selector);
    assert.ok(match, `expected rule ${selector}`);
    assert.doesNotMatch(match[0], /line-clamp|ellipsis|nowrap|overflow:\s*hidden/, `rule must not clamp or ellipsis: ${match[0]}`);
  }
  assert.doesNotMatch(igCss, /\.yig-home\s+\.yig-card__title/);

  const engine = createEngine();
  const longCaption = '【新作毛糸】ふわふわやわらかな秋冬ウール混毛糸で編む、初心者さんにもおすすめのかわいいバケットバッグの作り方と色合わせ紹介';
  assert.ok(longCaption.length > 42, 'fixture caption exceeds legacy 42-char truncate threshold');
  const longProductTitle = '【柔软蓬松・羊毛混纺】雪ちゃん（纯色）｜秋冬毛绒编织线｜100g 大团毛线适合围巾帽子';

  const item = {
    caption: { value: longCaption },
    ig_url: { value: 'https://www.instagram.com/reel/abc/' },
    cover: { value: { src: '/img/cover.jpg' } },
    video: { value: null },
    note: { value: '' },
    products: {
      value: [
        {
          id: 101,
          title: longProductTitle,
          url: '/products/yarn-1',
          price: 98000,
        },
      ],
    },
  };

  const tpl = read('snippets/yarn-ig-card.liquid');
  const escapedCaption = longCaption.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const escapedProduct = longProductTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  for (const variant of ['reel', 'grid', 'pdp', 'row']) {
    const html = await engine.parseAndRender(tpl, {
      item,
      source_type: 'metaobject',
      index: 0,
      variant,
    });
    assert.match(html, new RegExp(`<span class="yig-card__title">${escapedCaption}</span>`), `${variant} keeps full caption`);
    assert.doesNotMatch(html, /<span class="yig-card__title">[^<]*\.\.\.<\/span>/, `${variant} must not truncate caption`);
    if (variant === 'reel' || variant === 'grid') {
      assert.match(html, new RegExp(`<span class="yig-card__meta-name">${escapedProduct}</span>`), `${variant} keeps full product title`);
    }
  }
});

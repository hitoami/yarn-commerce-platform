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

test('homepage product cards disable line clamping and show full titles without ellipsis', () => {
  const themeLayout = read('layout/theme.liquid');
  assert.match(themeLayout, /id="MainContent"[\s\S]*data-template="\{\{\s*template\.name\s*\}\}"/);

  const cardsCss = read('assets/yarn-cards.css');
  assert.match(
    cardsCss,
    /#MainContent\[data-template='index'\]\s+\.yx-product-card__title[\s\S]*?display:\s*block;[\s\S]*?-webkit-line-clamp:\s*unset;[\s\S]*?overflow:\s*visible;[\s\S]*?text-overflow:\s*clip;/
  );

  const kitTitleRule = cardsCss.match(/\.yx-project-pick__title\s*\{[^}]*\}/);
  assert.ok(kitTitleRule, '.yx-project-pick__title rule exists');
  assert.doesNotMatch(kitTitleRule[0], /line-clamp|ellipsis/);
});

test('homepage IG cards render full caption and disable title/product ellipsis via CSS', async () => {
  const igCss = read('assets/yarn-ig.css');
  assert.match(
    igCss,
    /\.yig-home\s+\.yig-card__title\s*\{[\s\S]*?display:\s*block;[\s\S]*?-webkit-line-clamp:\s*unset;[\s\S]*?overflow:\s*visible;[\s\S]*?text-overflow:\s*clip;/
  );
  assert.match(
    igCss,
    /\.yig-home\s+\.yig-card__meta--product\s*\{[\s\S]*?display:\s*block;[\s\S]*?overflow:\s*visible;[\s\S]*?white-space:\s*normal;/
  );
  assert.match(
    igCss,
    /\.yig-home\s+\.yig-card__meta-name\s*\{[\s\S]*?display:\s*inline;[\s\S]*?overflow:\s*visible;[\s\S]*?white-space:\s*normal;/
  );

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
  const reelHtml = await engine.parseAndRender(tpl, {
    item,
    source_type: 'metaobject',
    index: 0,
    variant: 'reel',
  });
  assert.match(reelHtml, new RegExp(`<span class="yig-card__title">${longCaption.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}</span>`));
  assert.doesNotMatch(reelHtml, /<span class="yig-card__title">[^<]*\.\.\.<\/span>/);
  assert.match(reelHtml, new RegExp(`<span class="yig-card__meta-name">${longProductTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}</span>`));

  const gridHtml = await engine.parseAndRender(tpl, {
    item,
    source_type: 'metaobject',
    index: 0,
    variant: 'grid',
  });
  assert.match(gridHtml, /<span class="yig-card__title">[^<]*\.\.\.<\/span>/, 'non-homepage grid cards keep legacy truncation');
});

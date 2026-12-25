const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const hero = fs.readFileSync('sections/yarn-hero.liquid', 'utf8');
const heroCss = fs.readFileSync('assets/yarn-hero-b.css', 'utf8');
const indexSource = fs.readFileSync('templates/index.json', 'utf8').replace(/^\/\*[\s\S]*?\*\//, '').trim();
const index = JSON.parse(indexSource);
const schema = JSON.parse(hero.match(/{% schema %}([\s\S]*?){% endschema %}/)[1]);

test('hero shows three clickable intent nodes using real raster assets (Issue #55)', () => {
  // 三来意:看编织包(作品原画)/挑毛线(毛线球原画)/带成品回家(与原型一致的花束插画)。
  for (const asset of ['mewool-hero-project-node-v2.png', 'mewool-hero-yarn-node.png', 'mewool-hero-finished-node.png']) {
    assert.match(hero, new RegExp(asset.replaceAll('.', '\\.')));
  }
  assert.doesNotMatch(hero, /mewool-hero-tools-node\.png/);
  assert.doesNotMatch(hero, /mewool-hero-tutorial-node\.png/);
  assert.match(hero, /yarn-hero__thread--desktop/);
  assert.equal((hero.match(/class="yarn-hero__node /g) || []).length, 3);
  // 每个节点都是链接,分别指向材料包内容页入口与毛线/成品集合。
  assert.match(hero, /pages\.kits\.url/);
  for (const handle of ['yarn', 'finished-goods']) {
    assert.match(hero, new RegExp(`collections\\['${handle}'\\]\\.url`));
  }
  assert.match(heroCss, /\.yarn-hero--connected \.yarn-hero__thread/);
});

test('homepage hero v5: unified W2 caramel-blanket studio hero with terracotta pill CTA (2026-12-08)', () => {
  // 2026-12-08：首页首屏改为单帧 W2 焦糖手织毯全品类棚拍主视觉，CTA 改为暖陶土实心胶囊并直达全部商品；
  // 多帧轮播能力、各默认场景图与活动图模式（全部留空 / 浅色占位）仍由 section 完整支持。
  const home = index.sections.hero;
  assert.equal(home.type, 'hitoami-hero');
  assert.deepEqual(home.block_order.map(id => home.blocks[id].settings.scene), ['all']);
  for (const id of home.block_order) {
    const settings = home.blocks[id].settings;
    for (const key of ['heading', 'heading_zh', 'heading_en', 'text', 'text_zh', 'text_en', 'cta', 'cta_zh', 'cta_en']) assert.ok(settings[key], `${id}.${key}`);
    assert.equal(settings.link || '', '', `${id}.link falls back to the localized all-products route`);
  }
  const section = fs.readFileSync('sections/hitoami-hero.liquid', 'utf8');
  const css = fs.readFileSync('assets/hitoami-hero.css', 'utf8');
  assert.match(section, /routes\.all_products_collection_url/);
  assert.match(section, /pages\['kits'\]\.url/);
  for (const asset of ['hitoami-yarn-wide', 'hitoami-yarn-mobile', 'hitoami-kit-wide', 'hitoami-room-mobile']) {
    assert.match(section, new RegExp(`'${asset}\\.webp'`));
    assert.ok(fs.existsSync(`assets/${asset}.webp`), asset);
    assert.ok(fs.existsSync(`assets/${asset}.webp.source.json`), `${asset} source record`);
  }
  const cta = css.match(/^\.hitoami-cta \{[^}]*\}/m)[0];
  assert.match(cta, /background: var\(--yarn-home-action\)/);
  assert.match(cta, /color: var\(--yarn-text-on-action\)/);
  assert.match(cta, /border-radius: var\(--yarn-radius-pill\)/);
  // 2026-12-24 方案 A：首屏胶囊尾嵌全站圆钮折角箭（奶白圆底 + 陶土折角），移除旧长杆 icon-arrow.svg。
  assert.match(section, /<a class="hitoami-cta"[^>]*><span class="hitoami-cta__label">\{\{\s*cta \| escape\s*\}\}<\/span>\{%\s*render 'yarn-all-arrow'\s*%\}<\/a>/);
  assert.doesNotMatch(section, /icon-arrow\.svg/);
  assert.match(css, /\.hitoami-hero a\.hitoami-cta > \.yx-all-arrow\s*\{[^}]*background: var\(--yarn-bg-page\)[^}]*color: var\(--yarn-action\)/);
  assert.match(css, /\.hitoami-hero a\.hitoami-cta:hover > \.yx-all-arrow\s*\{[^}]*background: var\(--yarn-bg-page\)/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.hitoami-hero a\.hitoami-cta:hover > \.yx-all-arrow svg\s*\{\s*transform: none;\s*\}/);
  assert.match(section, /heading == blank and text == blank and cta == blank/);
  assert.match(section, /class="hitoami-slide__link"/);
  assert.match(section, /<h1 class="visually-hidden">/);
  assert.equal(index.order[0], 'hero');
  assert.equal(index.sections['yarn-hero'].disabled, true);
});

test('hero has no capsule tabs, autoplays and still swipes on phones (2026-11-14)', () => {
  // 2026-11-14 锦晨决定去掉首屏底部的名字胶囊（原 #274 N1），改成自动轮播；手机左右滑与键盘左右键照常可用。
  const section = fs.readFileSync('sections/hitoami-hero.liquid', 'utf8');
  const css = fs.readFileSync('assets/hitoami-hero.css', 'utf8');
  const js = fs.readFileSync('assets/hitoami-hero.js', 'utf8');
  assert.doesNotMatch(section, /hitoami-(controls|tabs|tab|count)\b|data-page|data-slide-number/);
  assert.doesNotMatch(css, /hitoami-(controls|tabs|tab|count)\b/);
  for (const locale of ['ja', 'zh-CN', 'en.default']) {
    const strings = JSON.parse(fs.readFileSync(`locales/${locale}.json`, 'utf8').replace(/^\/\*[\s\S]*?\*\//, '')).hitoami_home;
    assert.ok(!Object.keys(strings).some((key) => key.startsWith('hero_tab')), `${locale} hero_tab*`);
  }
  // 窗边系列满版铺图：不再保留 #167 的「桌面贴右、不裁切」。
  assert.doesNotMatch(css, /object-fit: contain/);
  assert.match(js, /pointermove/);
  // 自动轮播：每 6 秒换一张；鼠标停留、焦点在首屏内、页面在后台、主题编辑器里暂停；减少动态效果时不自动换。
  assert.match(js, /this\.delay = 6000/);
  assert.match(js, /setTimeout\(\(\) => this\.show\(this\.index \+ 1, true, 0, true\)/);
  assert.match(js, /this\.holds\.size \|\| this\.reduce\.matches \|\| window\.Shopify\?\.designMode/);
  for (const reason of ['hover', 'focus', 'hidden', 'drag']) assert.match(js, new RegExp(`hold\\('${reason}'`));
  // 自动换张不朗读，免得屏幕阅读器每 6 秒被打断。
  assert.match(js, /const status = auto \? null :/);
});

test('home frosted header lives in head-blocking yarn-header.css and keeps the phone language sheet on screen (Issue 290, A03)', () => {
  // backdrop-filter / transform / filter on the header wrapper make it the containing block for position: fixed,
  // which pinned the bottom language sheet above the screen on the home page. The blur lives on ::before instead.
  // Homepage header overlap & announcement-bar hiding live in yarn-header.css (loaded in <head>) to prevent hero CLS.
  const headerCss = fs.readFileSync('assets/yarn-header.css', 'utf8');
  const heroCss = fs.readFileSync('assets/hitoami-hero.css', 'utf8');
  for (const [name, css] of [['yarn-header.css', headerCss], ['hitoami-hero.css', heroCss]]) {
    for (const rule of css.match(/[^{}]*\.header-wrapper[^{}]*\{[^}]*\}/g) || []) {
      const [selector, body] = rule.split('{');
      const targetsWrapper = selector.split(',').some((s) => /\.header-wrapper(?::[a-z-]+(?:\([^)]*\))?)*\s*$/i.test(s.trim()));
      if (!targetsWrapper) continue;
      if (/::before\s*$/.test(selector.trim())) continue;
      assert.doesNotMatch(body, /backdrop-filter|(^|[^-])transform:|(^|[^-])filter:|contain:|will-change/, `${name}: ${selector.trim()}`);
    }
  }
  const layout = fs.readFileSync('layout/theme.liquid', 'utf8');
  assert.match(layout, /<body class="[^"]*\{% if request\.page_type == 'index' %\} yarn-home-page\{% endif %\}/, 'index body carries yarn-home-page for first-paint hero rules');
  const earlyHome = /body\.yarn-home-page:not\(:has\(#MainContent > \.shopify-section:first-child:not\(\.hitoami-hero-section\)\)\)/;
  assert.match(headerCss, new RegExp(`${earlyHome.source} \\.announcement-bar-section,`), 'early first-paint rule hides announcement bar on homepage');
  assert.match(headerCss, new RegExp(`${earlyHome.source} \\.section-header,[\\s\\S]*?margin-bottom: -66px;`));
  assert.match(headerCss, new RegExp(`${earlyHome.source} \\.header-wrapper:not\\(\\.scrolled-past-header \\.header-wrapper\\)::before,`));
  assert.match(headerCss, /\.header-wrapper:not\(\.scrolled-past-header \.header-wrapper\)::before \{[^}]*backdrop-filter: blur/);
  assert.match(headerCss, /color-mix\(in srgb, var\(--yarn-bg-surface\) 92%, transparent\)/, 'keeps main 92% sticky frosted header on homepage');
  assert.match(headerCss, /body:has\(#MainContent > \.shopify-section:first-child hitoami-hero\) \.announcement-bar-section \{ display: none; \}/);
  assert.doesNotMatch(heroCss, /body:has\(#MainContent > \.shopify-section:first-child hitoami-hero\)/);
});

test('home FAQ section keeps standard vertical padding and participates in band alternation', () => {
  const faqCss = fs.readFileSync('assets/yarn-home-faq-chat.css', 'utf8');
  const homeCss = fs.readFileSync('assets/yarn-home-mobile.css', 'utf8');
  assert.doesNotMatch(faqCss, /padding-top:\s*0/, 'FAQ section must not zero out its top padding');
  assert.match(homeCss, /:has\(\.yarn-home-guide--faq\)\) \{\s*background:\s*var\(--yarn-bg-page\);/);
  assert.match(homeCss, /:has\(\.yarn-home-guide--faq\)\) \{\s*padding-block:\s*48px;/);
  assert.match(homeCss, /@media \(min-width:\s*750px\)[\s\S]*:has\(\.yarn-home-guide--faq\)\) \{\s*padding-block:\s*80px;/);
  assert.doesNotMatch(homeCss, /:not\(:has\([^)]*\.yarn-home-guide--cat/, 'FAQ section should participate in alternating band counting');
});

test('yarn-home-mobile.css loads in <head> on index and replaces body:has(.hitoami-hero--catalog) with body.yarn-home-page', () => {
  const layout = fs.readFileSync('layout/theme.liquid', 'utf8');
  const heroSection = fs.readFileSync('sections/hitoami-hero.liquid', 'utf8');
  const homeCss = fs.readFileSync('assets/yarn-home-mobile.css', 'utf8');
  const cfh = layout.indexOf('{{ content_for_header }}');

  assert.match(layout.slice(0, cfh), /if template\.name == 'index'[\s\S]*yarn-home-mobile\.css/);
  assert.doesNotMatch(heroSection, /yarn-home-mobile\.css/, 'hitoami-hero must not emit body-blocking yarn-home-mobile.css');
  assert.doesNotMatch(homeCss, /body:has\(\.hitoami-hero--catalog\)/);
  assert.match(homeCss, /body\.yarn-home-page\s+/);
});

test('built-in all/yarn hero scopes portrait-tablet vertical source without affecting custom uploads (2026-12-23)', () => {
  const section = fs.readFileSync('sections/hitoami-hero.liquid', 'utf8');
  const css = fs.readFileSync('assets/hitoami-hero.css', 'utf8');

  // Custom mobile_image branch must keep (max-width: 749px) so portrait iPads keep high-res desktop_image
  assert.match(
    section,
    /{% if mobile_image != blank %}\s*<source media="\(max-width: 749px\)"/,
    'custom mobile_image must not downscale portrait tablets to 900w',
  );
  // Built-in all/yarn branch serves vertical asset on phones and portrait tablets only
  assert.match(
    section,
    /{% elsif block\.settings\.scene == 'all' or block\.settings\.scene == 'yarn' %}\s*<source media="\(max-width: 749px\), \(max-width: 1023px\) and \(orientation: portrait\)" srcset="\{\{ mobile_asset \| asset_url \}\}">/,
  );
  // CSS splits 750-1023px into landscape (16:9 split-screen) and portrait (9:16 vertical)
  assert.match(css, /@media \(min-width: 750px\) and \(max-width: 1023px\) and \(orientation: landscape\)/);
  assert.match(css, /@media \(min-width: 750px\) and \(max-width: 1023px\) and \(orientation: portrait\)/);
});

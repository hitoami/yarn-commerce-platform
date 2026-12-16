const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const header = fs.readFileSync('sections/header.liquid', 'utf8');
const desktop = fs.readFileSync('snippets/yarn-header-menu.liquid', 'utf8');
const drawer = fs.readFileSync('snippets/yarn-header-drawer.liquid', 'utf8');
const wordmark = fs.readFileSync('snippets/yarn-wordmark.liquid', 'utf8');
const headerCss = fs.readFileSync('assets/yarn-header.css', 'utf8');
const schema = JSON.parse(header.match(/{% schema %}([\s\S]*?){% endschema %}/)[1]);

test('header has one Shopify menu setting and uses it for prototype navigation', () => {
  const menuSettings = schema.settings.filter(setting => setting.type === 'link_list');
  assert.equal(menuSettings.length, 1);
  assert.equal(menuSettings[0].id, 'menu');
  assert.match(header, /assign navigation_menu = section\.settings\.menu/);
  assert.doesNotMatch(header, /prototype_menu/);
  assert.match(header, /render 'yarn-header-menu', navigation_menu: navigation_menu/);
  assert.match(header, /render 'yarn-header-drawer', navigation_menu: navigation_menu/);
});

test('desktop and drawer render the same Shopify link tree with escaped labels and URLs', () => {
  for (const source of [desktop, drawer]) {
    assert.match(source, /for link in navigation_menu\.links/);
    assert.match(source, /for childlink in link\.links/);
    assert.match(source, /for grandchildlink in childlink\.links/);
    assert.match(source, /link\.title \| escape/);
    assert.match(source, /link\.url \| escape/);
    assert.match(source, /childlink\.title \| escape/);
    assert.match(source, /childlink\.url \| escape/);
    assert.match(source, /grandchildlink\.title \| escape/);
    assert.match(source, /grandchildlink\.url \| escape/);
  }
});

test('prototype navigation contains no locale, product-copy or tag-search overrides', () => {
  for (const source of [desktop, drawer]) {
    assert.doesNotMatch(source, /request\.locale|url_encode|(?<!image_)tag:|routes\.all_products_collection_url/);
    assert.doesNotMatch(source, /新品|新着|New arrivals|编织套装|編み物キット/);
  }
  assert.doesNotMatch(desktop, /routes\.search_url/);
  // 抽屉里唯一的搜索地址是收藏入口（手机页头隐藏了收藏图标），不能拼搜索词替代菜单。
  assert.deepEqual(drawer.match(/routes\.search_url[^"]*/g), ['routes.search_url }}?browse=favorites']);
});

test('mobile drawer leads with account and quick actions, then plain shop rows (#258)', () => {
  const nav = drawer.slice(drawer.indexOf('menu-drawer__navigation'));
  // 账户与常用功能排在菜单前；本季主推不再是大图横条，毛线行直达毛线目录。
  assert.ok(nav.indexOf('yarn-drawer-account') < nav.indexOf('menu-drawer__menu has-submenu'));
  assert.ok(nav.indexOf('yarn-drawer-quick') < nav.indexOf('menu-drawer__menu has-submenu'));
  assert.match(drawer, /routes\.account_login_url/);
  assert.match(drawer, /routes\.account_addresses_url/);
  assert.doesNotMatch(drawer, /yarn-drawer-feature|drawer_season_text/);
  // #355：手机上毛线、织什么都是抽屉子面板；其他行是普通链接。没有商品的分类不输出。
  assert.doesNotMatch(drawer, /nav_tiles|YarnDrawerTiles|yarn-drawer-yarn/);
  assert.match(drawer, /drawer_yarn_collection\.handle and nav_facets != blank[\s\S]*yarn-drawer-row__total/);
  assert.match(drawer, /link\.object\.all_products_count == 0[\s\S]*'sections\.header\.coming_soon' \| t/);
  for (const key of ['drawer_login_title', 'drawer_welcome', 'drawer_orders', 'drawer_addresses', 'drawer_shipping', 'drawer_contact', 'drawer_shop']) {
    assert.match(drawer, new RegExp(`'sections\\.header\\.${key}' \\| t`), key);
  }
  // 旧的「毛线入口」图块（#131）不再渲染；block 类型保留，后台已有的 header-group 数据仍能通过校验。
  const blockTypes = schema.blocks.map(block => block.type);
  assert.deepEqual(blockTypes, ['@app', 'yarn_entry']);
  // 本季文案设置保留在 schema 里，旧的 header-group 数据仍能通过校验。
  for (const key of ['drawer_season_text', 'drawer_season_text_zh', 'drawer_season_text_en', 'drawer_yarn_collection']) {
    assert.ok(schema.settings.some(setting => setting.id === key), key);
  }
  for (const locale of ['ja', 'zh-CN', 'en.default']) {
    const copy = fs.readFileSync(`locales/${locale}.json`, 'utf8');
    for (const key of ['coming_soon', 'language_short', 'language_note', 'drawer_login_title', 'drawer_shop']) {
      assert.match(copy, new RegExp(`"${key}": "[^"]+"`), `${locale} ${key}`);
    }
  }
});

test('hitoami uses the supplied wordmark image with an accessible name', () => {
  assert.match(wordmark, /alt="hitoami"/);
  assert.match(wordmark, /hitoami-logo\.webp/);
  assert.doesNotMatch(wordmark, /inline_asset_content|毛线工作室/);
  assert.match(wordmark, /width="1200"[\s\S]*height="316"/);
  assert.match(headerCss, /object-fit: contain/);
  assert.match(header, /assign yarn_brand_name = 'hitoami'/);
  assert.match(header, /"name": \{\{ yarn_brand_name \| json \}\}/);
});

test('one language switch serves header and drawer, opening the same page in each language (#258)', () => {
  const sw = fs.readFileSync('snippets/yarn-language-switch.liquid', 'utf8');
  assert.match(header, /render 'yarn-language-switch'/);
  assert.doesNotMatch(header, /render 'language-localization', localPosition: 'HeaderLanguage'/);
  assert.match(sw, /for language in localization\.available_languages/);
  assert.match(sw, /href="\{\{ language_url \}\}"/);
  assert.match(sw, /hreflang="\{\{ language\.iso_code \}\}"/);
  assert.match(sw, /aria-current="true"/);
  assert.match(sw, /'sections\.header\.language_short' \| t/);
  // #337：抽屉不再重复语言行，语言只用页头始终可见的同一个按钮；抽屉里也不放语言胶囊。
  assert.doesNotMatch(drawer, /data-lang-open/);
  assert.doesNotMatch(drawer, /for language in localization\.available_languages/);
  assert.match(headerCss, /\.header-wrapper \.header__icon--account \{ display: none; \}/);
  assert.match(headerCss, /\.yarn-lang__option\[aria-current='true'\]/);
});

test('header computes the yarn facets once; yarn opens three filter groups and 织什么 follows it (#355)', () => {
  // Exclusive branches: ?page>=2 skips paginate to avoid mutating the active collection drop, while page 1 paginates by 250; desktop & drawer never recompute facets.
  assert.equal((header.match(/render 'yarn-facets'/g) || []).length, 2);
  assert.doesNotMatch(desktop, /render 'yarn-facets'/);
  assert.doesNotMatch(drawer, /render 'yarn-facets'/);
  assert.match(header, /if current_page and current_page > 1[\s\S]*for nav_product in section\.settings\.drawer_yarn_collection\.products[\s\S]*else[\s\S]*paginate section\.settings\.drawer_yarn_collection\.products by 250[\s\S]*for nav_product in section\.settings\.drawer_yarn_collection\.products/);
  assert.match(header, /render 'yarn-header-drawer', navigation_menu: navigation_menu, nav_facets: nav_facets/);
  assert.match(header, /render 'yarn-header-menu', navigation_menu: navigation_menu, nav_facets: nav_facets/);
  assert.match(desktop, /link\.object\.handle == section\.settings\.drawer_yarn_collection\.handle and nav_facets != blank/);
  assert.match(desktop, /<header-menu>\s*<details[^>]*class="mega-menu yarn-mega"/);
  for (const source of [desktop, drawer]) {
    assert.match(source, /assign yarn_nav_groups = 'thick,color,fiber' \| split: ','/);
    assert.match(source, /render 'yarn-nav-facet-links', group: nav_group/);
    assert.match(source, /render 'yarn-nav-facet-links', group: 'works'/);
    assert.match(source, /'yarn_collection\.nav_works' \| t/);
  }
  const links = fs.readFileSync('snippets/yarn-nav-facet-links.liquid', 'utf8');
  assert.match(links, /unless facets contains nfl_token/, 'options without products are not rendered');
  assert.match(links, /href="\{\{ base_url \}\}\?\{\{ nfl_query \}\}"/);
  assert.match(links, /assign nfl_query = 'ycb_' \| append: nfl_group \| append: '=' \| append: nfl_value/);
  // 分类定稿（2026-11-19）：花色只分纯色 / 段染渐变，马海毛并进羊毛混纺。
  for (const [group, values] of Object.entries({ thick: 'fine,medium,chunky', color: 'solid,variegated', fiber: 'wool,wool_blend,cotton,synthetic', works: 'sweater,hat,scarf,blanket,bag,doll' })) {
    const listed = (group === 'works' ? 'beginner:yes,' : '') + values.split(',').map((v) => `${group}:${v}`).join(',');
    assert.ok(links.includes(`when '${group}'\n      assign nfl_values = '${listed}'`), group);
    for (const locale of ['ja', 'zh-CN', 'en.default']) {
      const copy = JSON.parse(fs.readFileSync(`locales/${locale}.json`, 'utf8').replace(/^\/\*[\s\S]*?\*\//, '')).yarn_collection;
      assert.ok(copy[`facet_group_${group}`], `${locale} group ${group}`);
      for (const value of values.split(',')) assert.ok(copy[`facet_${group}_${value}`], `${locale} ${group} ${value}`);
    }
  }
  assert.ok(!fs.existsSync('snippets/yarn-nav-tiles.liquid'));
  // 用户 2026-11-14：紧凑三栏浮层挂在按钮下方；粗细是手绘波浪线、花色是小毛线球，颜色只用 token。
  assert.match(headerCss, /\.yarn-main-menu \.mega-menu__content\.yarn-mega__content \{[^}]*width: max-content;/);
  assert.match(headerCss, /\.yarn-mega__group \+ \.yarn-mega__group \{ border-left: 1px solid var\(--yarn-border-subtle\); \}/);
  assert.match(links, /render 'yarn-facet-icon', group: nfl_group, value: nfl_value, uid: id_prefix/);
  const icon = fs.readFileSync('snippets/yarn-facet-icon.liquid', 'utf8');
  assert.doesNotMatch(icon.replace(/\{%- comment -%\}[\s\S]*?\{%- endcomment -%\}/, ''), /(fill|stroke|stop-color)="#/i, 'icon colours come from CSS tokens');
  for (const value of ['solid', 'variegated']) assert.match(icon, new RegExp(`when '${value}'`), value);
  assert.match(icon, /id="\{\{ yfi_id \}\}-c"/, 'clip ids are unique per menu (desktop / drawer)');
  assert.match(headerCss, /\.yarn-drawer-facets \.menu-drawer__menu-item \{ min-height: var\(--yarn-touch\); \}/);
});

test('织什么 opens with 新手推荐 (#365); no third-layer 推荐 column (2026-11-19)', () => {
  const facets = fs.readFileSync('snippets/yarn-facets.liquid', 'utf8');
  assert.match(facets, /if yf_beginner_handles contains product\.handle\s*echo 'beginner:yes '/);
  const links = fs.readFileSync('snippets/yarn-nav-facet-links.liquid', 'utf8');
  assert.ok(links.includes("when 'works'\n      assign nfl_values = 'beginner:yes,works:"), '新手推荐是想织什么第一项');
  assert.ok(!links.includes("when 'picks'"), '不做推荐栏');
  assert.match(links, /assign nfl_query = 'ycb_beginner=1'/);
  assert.match(links, /<li\{% if nfl_group == 'beginner' %\} class="yarn-nav-beginner"/);
  for (const [locale, name] of Object.entries({ ja: 'はじめての毛糸', 'zh-CN': '新手推荐', 'en.default': 'Beginner picks' })) {
    const copy = JSON.parse(fs.readFileSync(`locales/${locale}.json`, 'utf8').replace(/^\/\*[\s\S]*?\*\//, '')).yarn_collection;
    assert.equal(copy.beginner, name, locale);
  }
  assert.match(fs.readFileSync('snippets/yarn-facet-icon.liquid', 'utf8'), /elsif group == 'beginner'/);
  assert.match(headerCss, /\.yarn-nav-beginner \{[^}]*border-bottom: 1px solid var\(--yarn-border-subtle\);/);
  const browseCss = fs.readFileSync('assets/yarn-collection-browse.css', 'utf8');
  assert.doesNotMatch(browseCss, /ycb-reason/);
});

test('desktop header docks with a drop-in and compact bar, honouring reduced motion (#131)', () => {
  assert.match(header, /this\.desktopQuery = window\.matchMedia\('\(min-width: 1340px\)'\)/);
  assert.match(header, /if \(this\.desktopQuery\.matches\) \{\s*this\.dock\(scrollTop\);/);
  assert.match(header, /classList\.add\('shopify-section-header-sticky', 'scrolled-past-header', 'yarn-header-docked'\)/);
  assert.doesNotMatch(header + headerCss, /yarn-scroll-thread|--header-scroll-progress/, 'no scroll-progress thread (user 2026-10-17)');
  assert.match(headerCss, /\.section-header\.yarn-header-docked \.header-wrapper \{[\s\S]*animation: yarn-header-drop/);
  assert.match(headerCss, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*\.section-header\.yarn-header-docked \.header-wrapper \{ animation: none; \}/);
  const hero = fs.readFileSync('assets/hitoami-hero.css', 'utf8');
  assert.doesNotMatch(hero, /yarn-wordmark \{ width:/, 'homepage must not resize the logo');
  assert.doesNotMatch(hero, /header__icon--favorites \{ display: none/, 'homepage keeps the same header icons');
  assert.match(headerCss, /width: 190px;/);
});

test('desktop yarn strand draws on hover / focus / open; the current page yields so one item reads as selected (#190)', () => {
  assert.equal((desktop.match(/<span>\{\{ link\.title \| escape \}\}\{%- render 'yarn-nav-strand' -%\}<\/span>/g) || []).length, 3, 'every top-level label carries the strand');
  assert.match(desktop, /<pattern id="YarnNavPly"/, 'twist pattern defined once, outside the loop');
  assert.doesNotMatch(desktop.split('{%- for link in')[1], /id="YarnNavPly"/);
  const strand = fs.readFileSync('snippets/yarn-nav-strand.liquid', 'utf8');
  assert.match(strand, /aria-hidden="true"/);
  assert.match(strand, /pathLength="1"/);
  const shown = headerCss.match(/([^{}]*)\{\s*stroke-dashoffset: 0;/);
  assert.ok(shown, 'strand visible rule present');
  assert.match(shown[1], /\.header__menu-item:is\(:hover, :focus-visible\) \.yarn-nav-strand path/);
  assert.match(shown[1], /details\[open\] > \.header__menu-item \.yarn-nav-strand path/);
  assert.match(shown[1], /:not\(:has\(\.header__menu-item:is\(:hover, :focus-visible\), details\[open\]\)\) :is\(\.header__active-menu-item, \[aria-current='page'\]\)/);
  assert.doesNotMatch(headerCss, /span:first-child::after/, 'old repeating wave removed');
  assert.match(headerCss, /details\[open\] > :is\(\.yarn-mega__content, \.header__submenu\) \{\s*animation: yarn-menu-unroll/);
  assert.match(headerCss, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*\.yarn-nav-strand path \{ transition: none !important; \}/);
  assert.match(headerCss, /\.yarn-main-menu details\[open\]:hover > \.header__menu-item,[\s\S]*?\{ text-decoration: none; \}/);
  // Issue 337: the logo sits vertically centred in the capsule; the old Issue 131 lift pushed the cat ears to the edge.
  assert.doesNotMatch(headerCss, /yarn-wordmark[^}]*translateY/, 'logo is not lifted inside the capsule');
  assert.match(headerCss, /\.header-wrapper \.header__heading-link \{[^}]*display: inline-flex;\s*align-items: center;/);
});

test('open language sheet or menu drawer lifts the sticky header above page bottom bars and announcement bar (Issue 305, A01)', () => {
  // 页头 section 吸顶时自成一层（z-index 3），语言弹层与全屏抽屉再高也出不去；商品/材料包底栏（z-index 3）和公告条（z-index 4）会盖住它们。
  const lift = headerCss.match(/\.section-header:has\(\.yarn-lang\[open\], #Details-menu-drawer-container\[open\]\) \{ z-index: (\d+); \}/);
  assert.ok(lift, 'header lifts while the language menu or mobile drawer is open');
  assert.match(headerCss, /\.section-header:is\(\.menu-open, :has\(details\[open\] > \.search-modal\)\) \{ z-index: 40; \}/);
  const pdpCss = fs.readFileSync('assets/yarn-pdp.css', 'utf8');
  const kitCss = fs.readFileSync('assets/yarn-kit.css', 'utf8');
  const pdpBar = Number(pdpCss.match(/\.yp-sticky \{[^}]*z-index: (\d+)/)[1]);
  const kitBar = Number(kitCss.match(/\.yk-sticky \{[^}]*z-index: (\d+)/)[1]);
  assert.ok(Number(lift[1]) > Math.max(pdpBar, kitBar, 4), `header ${lift[1]} must sit above sticky bars and announcement bar`);
  assert.doesNotMatch(headerCss, /yarn-scroll-cat \{ visibility: hidden;/, 'lifting header replaces scroll-cat visibility workaround');
});

test('language panel toggle recalculates StickyHeader dock/scroll state on close and locks mobile scroll with body fixed (A05)', () => {
  const vm = require('node:vm');

  // 1) 行为测试：StickyHeader 在 #YarnLang 打开时跳过滚动，关闭时（toggle）更新 currentScrollTop 并重算 dock/undock/direction。
  const headerJs = header.match(/\{% javascript %\}([\s\S]*?)\{% endjavascript %\}/)[1];
  const createClassList = () => {
    const set = new Set();
    return {
      add: (...names) => names.forEach((n) => set.add(n)),
      remove: (...names) => names.forEach((n) => set.delete(n)),
      contains: (n) => set.has(n),
    };
  };
  const makeTarget = () => {
    const map = new Map();
    return {
      addEventListener(type, fn) { (map.get(type) || map.set(type, []).get(type)).push(fn); },
      removeEventListener(type, fn) { const list = map.get(type); if (list) map.set(type, list.filter((f) => f !== fn)); },
      dispatch(type, event = {}) { (map.get(type) || []).forEach((fn) => fn(event)); },
    };
  };

  let desktopMatches = true;
  let scrollY = 0;
  let StickyHeaderCtor;
  const headerEl = { classList: createClassList(), offsetHeight: 74, querySelectorAll: () => [] };
  const langEl = { open: false, ...makeTarget() };
  const winTarget = makeTarget();
  const docTarget = makeTarget();

  class FakeHTMLElement {
    constructor() { this._events = makeTarget(); }
    getAttribute(k) { return k === 'data-sticky-type' ? 'on-scroll-up' : null; }
    addEventListener(t, fn) { this._events.addEventListener(t, fn); }
    removeEventListener(t, fn) { this._events.removeEventListener(t, fn); }
    querySelectorAll() { return []; }
    querySelector(sel) {
      if (sel === '#YarnLang') return langEl;
      if (sel === '#YarnLang[open]') return langEl.open ? langEl : null;
      return null;
    }
  }

  const sandbox = {
    HTMLElement: FakeHTMLElement,
    IntersectionObserver: class {
      constructor(cb) { this.cb = cb; }
      observe() { this.cb([{ intersectionRect: { top: 0, bottom: 74 }, boundingClientRect: { height: 74 } }], this); }
      disconnect() {}
    },
    customElements: { define(name, ctor) { if (name === 'sticky-header') StickyHeaderCtor = ctor; } },
    requestAnimationFrame: (cb) => { cb(); return 1; },
    cancelAnimationFrame: () => {},
    setTimeout,
    clearTimeout,
    window: {
      get pageYOffset() { return scrollY; },
      matchMedia: (q) => ({
        get matches() { return q.includes('1340px') ? desktopMatches : false; },
        addEventListener() {},
        removeEventListener() {},
      }),
      addEventListener: winTarget.addEventListener,
      removeEventListener: winTarget.removeEventListener,
      clearTimeout,
    },
    document: {
      documentElement: {
        get scrollTop() { return scrollY; },
        style: { setProperty() {}, removeProperty() {} },
      },
      querySelector: (sel) => (sel === '.section-header' ? headerEl : null),
      addEventListener: docTarget.addEventListener,
    },
  };
  vm.runInNewContext(headerJs, sandbox);

  const sticky = new StickyHeaderCtor();
  sticky.connectedCallback();

  // 桌面 ≥1340：打开浮层 → 滚过吸顶阈值 → 仍不吸顶 → 关闭浮层（不再滚）→ 立刻吸顶并同步 currentScrollTop。
  langEl.open = true;
  scrollY = 300;
  winTarget.dispatch('scroll');
  assert.equal(sticky.docked, false);
  assert.equal(headerEl.classList.contains('yarn-header-docked'), false);

  langEl.open = false;
  langEl.dispatch('toggle');
  assert.equal(sticky.docked, true);
  assert.equal(headerEl.classList.contains('yarn-header-docked'), true);
  assert.equal(sticky.currentScrollTop, 300);

  // 桌面：开着浮层滚回顶部 → 关闭浮层 → 立刻取消吸顶。
  langEl.open = true;
  scrollY = 0;
  winTarget.dispatch('scroll');
  assert.equal(sticky.docked, true);
  langEl.open = false;
  langEl.dispatch('toggle');
  assert.equal(sticky.docked, false);
  assert.equal(headerEl.classList.contains('yarn-header-docked'), false);

  // 非桌面（如平板 750-1339）：开着浮层滚到 400 → 关闭浮层同步 currentScrollTop=400 → 下一次向上微滚到 380 触发 reveal 而非误判 hide。
  desktopMatches = false;
  langEl.open = true;
  scrollY = 400;
  winTarget.dispatch('scroll');
  langEl.open = false;
  langEl.dispatch('toggle');
  assert.equal(sticky.currentScrollTop, 400);
  scrollY = 380;
  winTarget.dispatch('scroll');
  assert.equal(headerEl.classList.contains('shopify-section-header-hidden'), false);
  assert.equal(headerEl.classList.contains('shopify-section-header-sticky'), true);

  sticky.disconnectedCallback();

  // 2) 行为测试：手机端（<750px）#YarnLang 打开时固定 body 并记下 scrollY，关闭时还原样式并 scrollTo 原位。
  const sw = fs.readFileSync('snippets/yarn-language-switch.liquid', 'utf8');
  const swJs = sw.match(/<script>([\s\S]*?)<\/script>/)[1].replace(/\{%-? comment -?%\}[\s\S]*?\{%-? endcomment -?%\}/g, '');
  let mobileMatches = true;
  let mobileY = 520;
  const scrollToCalls = [];
  const bodyStyle = {};
  const swLang = { open: false, dataset: {}, ...makeTarget(), contains: () => true, querySelector: () => ({ focus() {} }) };
  const mqTarget = makeTarget();
  vm.runInNewContext(swJs, {
    window: {
      get scrollY() { return mobileY; },
      scrollTo: (x, y) => { scrollToCalls.push([x, y]); mobileY = y; },
      matchMedia: () => ({
        get matches() { return mobileMatches; },
        addEventListener: mqTarget.addEventListener,
      }),
      addEventListener() {},
    },
    document: {
      documentElement: { get scrollTop() { return mobileY; } },
      body: { style: bodyStyle },
      getElementById: (id) => (id === 'YarnLang' ? swLang : null),
      addEventListener() {},
      querySelector: () => null,
    },
  });

  swLang.open = true;
  swLang.dispatch('toggle');
  assert.equal(bodyStyle.position, 'fixed');
  assert.equal(bodyStyle.top, '-520px');
  assert.equal(bodyStyle.width, '100%');

  // 模拟 iOS/浏览器把 body fixed 后 scrollY 归零，关闭面板时必须恢复原位 520。
  mobileY = 0;
  swLang.open = false;
  swLang.dispatch('toggle');
  assert.equal(bodyStyle.position, '');
  assert.equal(bodyStyle.top, '');
  assert.equal(bodyStyle.width, '');
  assert.deepEqual(scrollToCalls, [[0, 520]]);
  assert.equal(mobileY, 520);
});

test('#450: StickyHeader ResizeObserver falls back to offsetHeight when borderBoxSize is absent', () => {
  const roBlock = header.match(/new ResizeObserver\(\(entries\) => \{([\s\S]*?)\}\);/);
  assert.ok(roBlock, 'ResizeObserver callback present');
  assert.match(roBlock[1], /borderBoxSize\?\.\[0\]\?\.blockSize/);
  assert.match(roBlock[1], /this\.header\.offsetHeight/);
  assert.doesNotMatch(roBlock[1], /contentRect\.height/);
});

test('2026-12-16: retired season feature link is excluded from desktop nav, mobile drawer, and footer menu', () => {
  const footer = fs.readFileSync('sections/footer.liquid', 'utf8');
  for (const [name, source] of [['desktop', desktop], ['drawer', drawer], ['footer', footer]]) {
    assert.match(source, /link\.object\.handle == 'season'/, `${name} filters season page_link`);
    assert.match(source, /link\.url contains '\/pages\/season'/, `${name} filters /pages/season url`);
  }
});

test('2026-12-16: mobile and tablet header (Plan A) shows favorites on the right, moves language left, and keeps Logo truly centred', () => {
  assert.doesNotMatch(headerCss, /\.header-wrapper \.header__icon--favorites \{ display: none; \}/, 'favorites icon stays visible below 1340px');
  assert.match(headerCss, /#YarnHeader:not\(\.header--project\) \{[^}]*grid-template-areas: 'left-icons lang heading search fav cart';/);
  assert.match(headerCss, /#YarnHeader:not\(\.header--project\) \{[^}]*grid-template-columns: 44px 88px minmax\(0, 1fr\) 44px 44px 44px;/);
  assert.match(headerCss, /#YarnHeader:not\(\.header--project\) \.header__icons \{\s*display: contents;/);
  assert.match(headerCss, /#YarnHeader > \.header__search \{\s*display: none;/);
  assert.match(headerCss, /#YarnHeader:not\(\.header--project\) \.header__icons > \.header__search \{[^}]*display: inline-flex;[^}]*grid-area: search;/);
  assert.match(headerCss, /#YarnHeader:not\(\.header--project\) \.header__icon--favorites \{[^}]*display: inline-flex;[^}]*grid-area: fav;/);
  // Tablet (750–1339px) language popover opens from the left edge; desktop (>=1340px) returns to right alignment.
  assert.match(headerCss, /@media screen and \(min-width: 750px\) \{[\s\S]*?\.yarn-lang__panel \{[^}]*left: 0;\s*right: auto;/);
  assert.match(headerCss, /@media screen and \(min-width: 1340px\) \{[\s\S]*?\.yarn-lang__panel \{ left: auto; right: 0; \}/);
  // Mobile (<750px) uses symmetric 106px side tracks, 56px capsule, 20px icons, 34px circles with expanded vertical touch area, and 108px max Logo.
  assert.match(headerCss, /@media screen and \(max-width: 749px\) \{[\s\S]*?grid-template-columns: 34px 70px minmax\(0, 1fr\) 34px 34px 34px;[\s\S]*?min-height: 56px;/);
  assert.match(headerCss, /@media screen and \(max-width: 749px\) \{[\s\S]*?\.section-header \.header__heading-link > \.yarn-wordmark \{ width: min\(108px, 100%\); \}/);
});

test('mobile header CLS fix scopes shopify-account :not(:defined) placeholder to desktop >=1340px', () => {
  const inlineStyle = header.match(/<style>([\s\S]*?)<\/style>/)[1];
  assert.match(
    inlineStyle,
    /@media screen and \(min-width: 1340px\)\s*\{\s*shopify-account\.header__icon:not\(:defined\)\s*\{[^}]*display:\s*flex;[^}]*\}\s*\}/,
    'shopify-account :not(:defined) flex placeholder must be scoped to >=1340px so <1340px display:none is not overridden'
  );
  const withoutDesktopMedia = inlineStyle.replace(
    /@media screen and \(min-width: 1340px\)\s*\{[\s\S]*?\}\s*\}/g,
    ''
  );
  assert.doesNotMatch(withoutDesktopMedia, /shopify-account\.header__icon:not\(:defined\)/);
  assert.match(headerCss, /\.header-wrapper \.header__icon--account \{ display: none; \}/);
});

test('header yarn-facets loops break early once all 16 fixed tokens are collected (and distinguish fiber:wool from fiber:wool_blend)', async () => {
  const path = require('node:path');
  const { Liquid } = require('liquidjs');

  const facetSlice = header.slice(
    header.indexOf('{%- assign nav_beginner_handles ='),
    header.indexOf("{%- render 'yarn-header-drawer'")
  );
  assert.ok(facetSlice.includes('{%- break -%}'), 'header facet loop contains early break');

  const engine = new Liquid({ root: path.resolve('snippets'), extname: '.liquid' });
  engine.registerTag('paginate', {
    parse(tagToken, remainTokens) {
      this.tpls = [];
      this.liquid.parser.parseStream(remainTokens)
        .on('tag:endpaginate', function () { this.stop(); })
        .on('template', (tpl) => this.tpls.push(tpl))
        .on('end', () => { throw new Error('unclosed paginate'); })
        .start();
    },
    * render(ctx, emitter) {
      yield this.liquid.renderer.renderTemplates(this.tpls, ctx, emitter);
    },
  });

  const makeProduct = (handle, { thickness, fiber, colorType, works }, visited) => ({
    handle,
    get metafields() {
      visited.push(handle);
      return {
        yarn: {
          thickness: { value: thickness },
          fiber: { value: fiber },
          color_type: { type: 'single_line_text_field', value: colorType },
          works: { value: works },
        },
      };
    },
  });

  const tpl = `{%- assign nav_facets = '' -%}${facetSlice}{{ nav_facets }}`;

  for (const currentPage of [1, 2]) {
    const visited = [];
    const products = [
      makeProduct('p1', { thickness: '轻柔细线', fiber: '羊毛混纺', colorType: '纯色', works: ['毛衣', '帽子'] }, visited),
      makeProduct('p2', { thickness: '粗细适中', fiber: '棉', colorType: '段染渐变', works: ['围巾', '毯子'] }, visited),
      makeProduct('p3', { thickness: '蓬蓬粗线', fiber: '合成纤维', colorType: '纯色', works: ['包包', '玩偶'] }, visited),
      // p4 supplies fiber:wool (p1 only had fiber:wool_blend) -> completes all 16 tokens
      makeProduct('p4', { thickness: '轻柔细线', fiber: '羊毛', colorType: '纯色', works: ['毛衣'] }, visited),
      makeProduct('p5', { thickness: '轻柔细线', fiber: '羊毛', colorType: '纯色', works: ['毛衣'] }, visited),
      makeProduct('p6', { thickness: '粗细适中', fiber: '棉', colorType: '纯色', works: ['帽子'] }, visited),
    ];
    const out = await engine.parseAndRender(tpl, {
      current_page: currentPage,
      collections: { 'beginner-picks': { products: [{ handle: 'p1' }] } },
      section: { settings: { drawer_yarn_collection: { products } } },
    });
    const uniqueVisited = [...new Set(visited)];
    assert.deepEqual(uniqueVisited, ['p1', 'p2', 'p3', 'p4'], `page ${currentPage} must stop right after p4 completes all 16 tokens`);
    for (const token of [
      'thick:fine', 'thick:medium', 'thick:chunky',
      'color:solid', 'color:variegated',
      'fiber:wool', 'fiber:wool_blend', 'fiber:cotton', 'fiber:synthetic',
      'works:sweater', 'works:hat', 'works:scarf', 'works:blanket', 'works:bag', 'works:doll',
      'beginner:yes',
    ]) {
      assert.ok(out.includes(` ${token} `), `page ${currentPage} missing token ${token}`);
    }
  }
});

const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, readdirSync } = require('node:fs');

const read = (path) => readFileSync(path, 'utf8');

const stripNonRenderedLiquid = (text) =>
  text
    .replace(/\{%-?\s*comment\s*-?%\}[\s\S]*?\{%-?\s*endcomment\s*-?%\}/g, '')
    .replace(/\{%-?\s*schema\s*-?%\}[\s\S]*?\{%-?\s*endschema\s*-?%\}/g, '')
    .replace(/<!--[\s\S]*?-->/g, '');

test('shared yarn-all-arrow snippet renders accessible SVG chevron with optional sm modifier', () => {
  const snippet = read('snippets/yarn-all-arrow.liquid');
  assert.match(snippet, /class="yx-all-arrow\{% if size == 'sm' %\} yx-all-arrow--sm\{% endif %\}"[^>]*aria-hidden="true"/);
  assert.match(snippet, /<svg\b[^>]*viewBox="0 0 16 16"[^>]*focusable="false"/);
  assert.match(snippet, /stroke="currentColor"/);
});

test('global yarn-foundation.css defines Variant B arrow primitive, sm variant, band inversion, and reduced-motion', () => {
  const foundation = read('assets/yarn-foundation.css');
  assert.match(foundation, /\.yx-all-arrow\s*\{[^}]*background:\s*var\(--yx-all-arrow-bg,\s*var\(--yarn-bg-sunken\)\)/);
  assert.match(foundation, /\.yx-all-arrow--sm\s*\{/);
  assert.match(foundation, /:is\(\.yarn-footer,[^)]*\)\s*\{[^}]*--yx-all-arrow-bg:\s*var\(--yarn-bg-surface\)/);
  assert.match(foundation, /:where\(a,\s*button\):has\(>\s*\.yx-all-arrow\):hover\s*>\s*\.yx-all-arrow/);
  assert.match(foundation, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.yx-all-arrow,/);

  const homeCss = read('assets/yarn-home-mobile.css');
  assert.match(homeCss, /--yx-all-arrow-bg:\s*var\(--yarn-bg-surface\)/);
  assert.match(homeCss, /--yx-all-arrow-ring:\s*inset 0 0 0 1px var\(--yarn-border-subtle\)/);
});

test('site-wide action links render yarn-all-arrow instead of raw text arrows or bare icon-arrow.svg', () => {
  const targets = [
    ['sections/hitoami-hero.liquid', 'hitoami-cta'],
    ['sections/yarn-picks.liquid', 'yx-picks__all'],
    ['sections/yarn-picks.liquid', 'yx-teaser__link'],
    ['sections/yarn-project-picks.liquid', 'yx-picks__all'],
    ['sections/yarn-content-pick.liquid', 'yx-picks__all'],
    ['sections/yarn-filter-switch.liquid', 'yx-picks__all'],
    ['sections/yarn-home-guide.liquid', 'yarn-faq-chat__all'],
    ['sections/yarn-home-guide.liquid', 'yarn-home-guide__all'],
    ['sections/yarn-ig-showcase.liquid', 'yig-link-more'],
    ['snippets/yarn-pdp-ig.liquid', 'yig-link-more'],
    ['sections/footer.liquid', 'yarn-footer__contact-link'],
    ['snippets/yarn-header-menu.liquid', 'yarn-mega__all'],
    ['snippets/yarn-header-drawer.liquid', 'menu-drawer__menu-item link link--text list-menu__item focus-inset yarn-drawer-facets__all'],
    ['sections/yarn-search.liquid', 'yd-search__group-link'],
    ['sections/main-list-collections.liquid', 'ydir__dims-all'],
    ['snippets/yarn-all-catalog.liquid', 'yac-group__all'],
    ['snippets/yarn-pdp-status.liquid', 'yp-status__link'],
    ['snippets/yarn-card-quick-add.liquid', 'yx-quick-add__details'],
    ['sections/yarn-kit-page.liquid', 'yk-shortage-link'],
    ['sections/yarn-kit-page.liquid', 'yk-page__cart-link'],
    ['sections/yarn-kit-page.liquid', 'yk-video__ext'],
  ];

  for (const [file, cls] of targets) {
    const text = stripNonRenderedLiquid(read(file));
    const links = [...text.matchAll(new RegExp(`<a class="${cls.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*>[\\s\\S]*?<\\/a>`, 'g'))].map((m) => m[0]);
    assert.ok(links.length > 0, `${file} should contain .${cls}`);
    for (const link of links) {
      assert.match(link, /\{%-?\s*render 'yarn-all-arrow'(?:,\s*size:\s*'sm')?\s*-?%\}/, `${file} .${cls} should render yarn-all-arrow`);
      assert.doesNotMatch(link, /[→↗]/, `${file} .${cls} must not render raw unicode arrow`);
      assert.doesNotMatch(link, /icon-arrow\.svg/, `${file} .${cls} must not render bare icon-arrow.svg`);
    }
  }
});

test('harness gate: no storefront locale string embeds raw unicode arrow characters', () => {
  for (const file of ['locales/en.default.json', 'locales/ja.json', 'locales/zh-CN.json']) {
    const text = read(file);
    const matches = [...text.matchAll(/"([^"]+)":\s*"([^"]*[→↗][^"]*)"/g)];
    assert.deepEqual(
      matches.map((m) => `${file} :: ${m[1]} = ${m[2]}`),
      [],
      '禁止在 locales/*.json 文案里写裸字符箭头 → / ↗，改用 snippets/yarn-all-arrow.liquid（见 DESIGN.md）'
    );
  }
});

test('harness gate: no yarn or storefront Liquid template outputs raw unicode arrows in UI links or buttons', () => {
  // 仅允许非文字链的结构装饰图标（材料包用线卡右向小指示、旧圆图滑块下一张按钮）。
  const allowedLines = new Set([
    'sections/yarn-entry-circles.liquid:<button class="yarn-entries__arrow" type="button" data-entries-next aria-label="{{ \'general.slider.next_slide\' | t }}"><span aria-hidden="true">→</span></button>',
    'sections/yarn-kit-page.liquid:<span class="yk-yarn-tile__arrow" aria-hidden="true">→</span>',
  ]);

  const files = [
    ...readdirSync('sections').filter((f) => /^(yarn-|hitoami-|footer|main-list-collections|main-collection-product-grid|main-blog)/.test(f) && f.endsWith('.liquid')).map((f) => `sections/${f}`),
    ...readdirSync('snippets').filter((f) => f.startsWith('yarn-') && f.endsWith('.liquid')).map((f) => `snippets/${f}`),
  ];

  const violations = [];
  for (const file of files) {
    const rendered = stripNonRenderedLiquid(read(file));
    for (const rawLine of rendered.split('\n')) {
      const line = rawLine.trim();
      if (!/[→↗]/.test(line)) continue;
      if (allowedLines.has(`${file}:${line}`)) continue;
      violations.push(`${file}: ${line}`);
    }
  }

  assert.deepEqual(
    violations,
    [],
    '禁止在模板里输出裸字符箭头 → / ↗：跳转文字链改用 {% render \'yarn-all-arrow\' %}，胶囊按钮去掉裸箭头（见 DESIGN.md）'
  );
});

test('Instagram social buttons omit raw text arrows and stay compact next to view-all', () => {
  for (const file of ['sections/yarn-ig-showcase.liquid', 'snippets/yarn-pdp-ig.liquid']) {
    const text = read(file);
    const links = [...text.matchAll(/<a class="yig-btn-social"[^>]*>[\s\S]*?<\/a>/g)].map((m) => m[0]);
    assert.ok(links.length > 0, `${file} should contain .yig-btn-social`);
    for (const link of links) {
      assert.doesNotMatch(link, /[→↗]/, `${file} .yig-btn-social should not render raw unicode arrow`);
    }
  }
  const igCss = read('assets/yarn-ig.css');
  assert.match(igCss, /\.yig-profile__btns \.yig-btn-social\s*\{\s*flex:\s*0 1 auto;\s*\}/);
});

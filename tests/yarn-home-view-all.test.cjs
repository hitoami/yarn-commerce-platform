const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');

const read = (path) => readFileSync(path, 'utf8');

test('shared yarn-all-arrow snippet renders accessible SVG chevron', () => {
  const snippet = read('snippets/yarn-all-arrow.liquid');
  assert.match(snippet, /class="yx-all-arrow"[^>]*aria-hidden="true"/);
  assert.match(snippet, /<svg\b[^>]*viewBox="0 0 16 16"[^>]*focusable="false"/);
  assert.match(snippet, /stroke="currentColor"/);
});

test('homepage section view-all links use yarn-all-arrow instead of raw text arrow', () => {
  const targets = [
    ['sections/yarn-picks.liquid', 'yx-picks__all'],
    ['sections/yarn-project-picks.liquid', 'yx-picks__all'],
    ['sections/yarn-content-pick.liquid', 'yx-picks__all'],
    ['sections/yarn-filter-switch.liquid', 'yx-picks__all'],
    ['sections/yarn-home-guide.liquid', 'yarn-faq-chat__all'],
    ['sections/yarn-ig-showcase.liquid', 'yig-link-more'],
    ['snippets/yarn-pdp-ig.liquid', 'yig-link-more'],
  ];
  for (const [file, cls] of targets) {
    const text = read(file);
    const links = [...text.matchAll(new RegExp(`<a class="${cls}"[^>]*>[\\s\\S]*?<\\/a>`, 'g'))].map((m) => m[0]);
    assert.ok(links.length > 0, `${file} should contain .${cls}`);
    for (const link of links) {
      assert.match(link, /\{%-?\s*render 'yarn-all-arrow'\s*-?%\}/, `${file} .${cls} should render yarn-all-arrow`);
      assert.doesNotMatch(link, /[→↗]/, `${file} .${cls} should not render raw unicode arrow`);
    }
  }
});

test('Instagram social buttons omit raw text arrows to stay consistent with LINE social buttons', () => {
  for (const file of ['sections/yarn-ig-showcase.liquid', 'snippets/yarn-pdp-ig.liquid']) {
    const text = read(file);
    const links = [...text.matchAll(/<a class="yig-btn-social"[^>]*>[\s\S]*?<\/a>/g)].map((m) => m[0]);
    assert.ok(links.length > 0, `${file} should contain .yig-btn-social`);
    for (const link of links) {
      assert.doesNotMatch(link, /[→↗]/, `${file} .yig-btn-social should not render raw unicode arrow`);
    }
  }
});

test('Variant B styles use design tokens, reduced-motion, and band-aware circle inversion', () => {
  const cardsCss = read('assets/yarn-cards.css');
  assert.match(cardsCss, /\.yx-picks__all\s*\{[^}]*color:\s*var\(--yarn-text-heading\)/);
  assert.match(cardsCss, /\.yx-all-arrow\s*\{[^}]*background:\s*var\(--yx-all-arrow-bg,\s*var\(--yarn-bg-sunken\)\)/);
  assert.match(cardsCss, /\.yx-picks__all:hover \.yx-all-arrow\s*\{[^}]*background:\s*var\(--yarn-action\)/);
  assert.match(cardsCss, /@media \(prefers-reduced-motion: reduce\)\s*\{[\s\S]*?\.yx-all-arrow\s*\{\s*transition:\s*none;/);

  const faqCss = read('assets/yarn-home-faq-chat.css');
  assert.match(faqCss, /\.yarn-faq-chat__all\s*\{[^}]*color:\s*var\(--yarn-text-heading\)/);
  assert.match(faqCss, /\.yarn-faq-chat__all \.yx-all-arrow\s*\{[^}]*background:\s*var\(--yx-all-arrow-bg,\s*var\(--yarn-bg-sunken\)\)/);

  const igCss = read('assets/yarn-ig.css');
  assert.match(igCss, /\.yig-link-more\s*\{[^}]*color:\s*var\(--yarn-text-heading\)/);
  assert.match(igCss, /\.yig-link-more \.yx-all-arrow\s*\{[^}]*background:\s*var\(--yx-all-arrow-bg,\s*var\(--yarn-bg-sunken\)\)/);
  assert.match(igCss, /\.yig-profile__btns \.yig-btn-social\s*\{\s*flex:\s*0 1 auto;\s*\}/);

  const homeCss = read('assets/yarn-home-mobile.css');
  assert.match(homeCss, /--yx-all-arrow-bg:\s*var\(--yarn-bg-surface\)/);
  assert.match(homeCss, /--yx-all-arrow-ring:\s*inset 0 0 0 1px var\(--yarn-border-subtle\)/);
});

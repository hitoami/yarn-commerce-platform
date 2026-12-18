const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const drawerCss = fs.readFileSync('assets/component-cart-drawer.css', 'utf8');
const drawerLiquid = fs.readFileSync('snippets/cart-drawer.liquid', 'utf8');
const mobileRule = drawerCss.match(/@media screen and \(max-width: 749px\) \{([\s\S]*?)\n\}/)?.[1] || '';

test('cart-drawer flex wrapper docks drawer right and spans full width on mobile without left offset', () => {
  assert.match(drawerCss, /\.cart-drawer\s*\{[^}]*display:\s*flex;[^}]*justify-content:\s*flex-end;[^}]*(?<![-\w])width:\s*100%;/);
  assert.match(drawerCss, /\.drawer__inner\s*\{[^}]*max-width:\s*calc\(100% - 3rem\);/);
  assert.match(mobileRule, /\.cart-drawer \.drawer__inner\s*\{[^}]*(?<![-\w])width:\s*100%;[^}]*max-width:\s*100%;[^}]*border:\s*0;/);
});

test('mobile cart drawer shows items before spare-ball upsell and compacts shipping card without clipping spare copy', () => {
  const shipPos = drawerLiquid.indexOf("render 'yarn-cart-shipping'");
  const itemsPos = drawerLiquid.indexOf('class="drawer__cart-items-wrapper"');
  const sparePos = drawerLiquid.indexOf("render 'yarn-cart-addons', part: 'spare'");
  const addonsPos = drawerLiquid.indexOf("render 'yarn-cart-addons', part: 'addons'");
  assert.ok(shipPos > -1 && itemsPos > shipPos, 'shipping bar renders above cart items');
  assert.ok(sparePos > itemsPos && addonsPos > sparePos, 'spare-ball card renders below cart items and before addons');
  const yarnCartCss = fs.readFileSync('assets/yarn-cart.css', 'utf8');
  assert.match(yarnCartCss, /^\.cart-drawer \.yarn-cart-ship\s*\{[^}]*padding:\s*10px 14px;/m);
  const spareTitleRule = yarnCartCss.match(/^\.yarn-cart-spare__title\s*\{([^}]*)\}/m)?.[1] || '';
  const spareNoteRule = yarnCartCss.match(/^\.yarn-cart-spare__note\s*\{([^}]*)\}/m)?.[1] || '';
  assert.doesNotMatch(spareTitleRule, /line-clamp/);
  assert.doesNotMatch(spareNoteRule, /line-clamp/);
});

test('mobile cart drawer gives product identity the full content width and separates rows cleanly', () => {
  assert.match(mobileRule, /\.cart-drawer \.cart-item\s*\{[^}]*grid-template:\s*auto auto \/ 8rem minmax\(0, 1fr\) auto;[^}]*border-bottom:\s*1px solid var\(--yarn-border-subtle\);/);
  assert.match(mobileRule, /\.cart-drawer \.cart-item__details\s*\{[^}]*grid-column:\s*2 \/ 4;[^}]*min-width:\s*0;/);
  assert.match(mobileRule, /\.cart-drawer \.cart-item__media\s*\{[^}]*(?<![-\w])width:\s*8rem;/);
  const protoCss = fs.readFileSync('assets/yarn-prototype.css', 'utf8');
  const yarnCartCss = fs.readFileSync('assets/yarn-cart.css', 'utf8');
  assert.match(protoCss, /\.cart-drawer \.drawer__inner,\s*#MainContent:has\(#main-cart-items\) cart-items,\s*#MainContent:has\(#main-cart-items\) #main-cart-footer\s*\{[^}]*background:\s*var\(--yarn-bg-page\);/);
  assert.match(protoCss, /\.cart-items,\s*\.cart__footer\s*\{[^}]*background:\s*transparent;/);
  assert.match(yarnCartCss, /#main-cart-items \.cart-items thead tr\s*\{\s*margin-bottom:\s*0;\s*\}/);
});

test('mobile titles are visually clamped to 2 lines without changing Shopify link text, and multi-card addons peek', () => {
  assert.match(mobileRule, /\.cart-drawer \.cart-item__name\s*\{[^}]*-webkit-line-clamp:\s*2;/);
  const titleLink = drawerLiquid.match(/<a href="\{\{ item\.url \}\}" class="cart-item__name h4 break">[\s\S]*?<\/a>/)?.[0] || '';
  assert.match(titleLink, /localized_cart_title \| strip \| escape/);
  assert.doesNotMatch(titleLink, /truncate|slice:|truncatewords/);
  const yarnCartCss = fs.readFileSync('assets/yarn-cart.css', 'utf8');
  assert.match(yarnCartCss, /#main-cart-items \.cart-item__name\s*\{[^}]*-webkit-line-clamp:\s*2;[^}]*line-break:\s*strict;/);
  const addonTitleRule = yarnCartCss.match(/^\.yarn-cart-addon__text > span\s*\{([^}]*)\}/m)?.[1] || '';
  assert.doesNotMatch(addonTitleRule, /line-clamp/);
  assert.match(yarnCartCss, /\.yarn-cart-addon:not\(:only-child\)\s*\{\s*width:\s*min\(84%, 304px\);\s*\}/);
});

test('mobile quantity stepper cannot collapse, keeps safe remove gap, and shares bottom row with line total', () => {
  assert.match(mobileRule, /\.cart-drawer \.cart-items \.cart-item__quantity\s*\{[^}]*align-self:\s*start;[^}]*grid-column:\s*1 \/ 3;[^}]*grid-row:\s*2;/);
  assert.match(mobileRule, /\.cart-drawer \.cart-item__quantity-wrapper\s*\{[^}]*display:\s*flex;[^}]*gap:\s*1\.8rem;/);
  assert.match(mobileRule, /\.cart-drawer \.cart-item__quantity \.quantity-popover-container\s*\{[^}]*padding-right:\s*0;/);
  assert.match(mobileRule, /\.cart-drawer \.cart-item__quantity \.quantity-popover-container,\s*\.cart-drawer \.cart-item__quantity \.quantity\s*\{[^}]*flex:\s*0 0 13\.2rem;[^}]*min-width:\s*13\.2rem;[^}]*(?<![-\w])width:\s*13\.2rem;/);
  assert.match(mobileRule, /\.cart-drawer \.cart-item__totals\s*\{[^}]*align-self:\s*start;[^}]*display:\s*flex;[^}]*grid-column:\s*3;[^}]*grid-row:\s*2;[^}]*justify-content:\s*flex-end;[^}]*min-height:\s*4\.5rem;/);
  assert.match(mobileRule, /\.cart-drawer \.cart-item__totals \.price:not\(\.cart-item__old-price\)\s*\{[^}]*font-size:\s*var\(--yarn-fs-15\);/);
  assert.match(mobileRule, /\.cart-drawer \.cart-item__totals \.cart-item__old-price\s*\{[^}]*font-size:\s*var\(--yarn-fs-13\);[^}]*font-weight:\s*400;/);
  assert.match(mobileRule, /\.cart-drawer \.cart-item \.loading__spinner\s*\{[^}]*bottom:\s*auto;/);
});

test('cart thumbnails lazy-load inside hidden drawer, eager-load first four on /cart, and lock 1:1 cover framing with sunken placeholder', () => {
  const mainCartItems = fs.readFileSync('sections/main-cart-items.liquid', 'utf8');
  const mainCartFooter = fs.readFileSync('sections/main-cart-footer.liquid', 'utf8');
  const yarnCartCss = fs.readFileSync('assets/yarn-cart.css', 'utf8');
  assert.match(drawerLiquid, /class="cart-item__image"[\s\S]*?loading="lazy"\s*decoding="async"/);
  assert.doesNotMatch(drawerLiquid, /loading="\{% if forloop\.index <= 4 %\}eager/);
  assert.match(mainCartItems, /loading="\{% if forloop\.index <= 4 %\}eager\{% else %\}lazy\{% endif %\}"/);
  assert.match(mainCartItems, /component-cart\.css/);
  assert.match(mainCartFooter, /unless request\.page_type == 'cart'/);
  assert.match(drawerLiquid, /unless request\.page_type == 'cart'/);
  assert.match(yarnCartCss, /^\.cart-item \.cart-item__image\s*\{[^}]*aspect-ratio:\s*1 \/ 1;[^}]*object-fit:\s*cover;[^}]*background:\s*var\(--yarn-bg-sunken\);/m);
  assert.match(yarnCartCss, /^\.cart-item:not\(\.cart-item__nested-line\) \.cart-item__image\s*\{\s*width:\s*100%;\s*\}/m);
  assert.doesNotMatch(yarnCartCss, /^\.cart-item__image-container\s*\{/m, 'nested-line image container must not get full-width sunken background');
});

test('mobile cart drawer thead spreads left/right even when /cart CSS is loaded, and header provides full-cart exit', () => {
  const yarnCartCss = fs.readFileSync('assets/yarn-cart.css', 'utf8');
  const cartMobileBlock = yarnCartCss.match(/@media \(max-width: 749px\) \{([\s\S]*?)\n\}/)?.[1] || '';
  assert.match(cartMobileBlock, /\.cart-drawer \.cart-items thead\s*\{\s*display:\s*block;\s*width:\s*100%;\s*\}/);
  assert.match(cartMobileBlock, /\.cart-drawer \.cart-items thead tr\s*\{[^}]*display:\s*flex;[^}]*width:\s*100%;/);
  assert.match(cartMobileBlock, /\.cart-drawer \.cart-items thead th:nth-child\(2\)\s*\{[^}]*margin-right:\s*auto;/);
  assert.match(drawerLiquid, /if cart != empty and request\.page_type != 'cart'[\s\S]*class="yarn-cart-drawer__view-link"/);
  assert.match(yarnCartCss, /^\.yarn-cart-drawer__view-link\s*\{[^}]*min-height:\s*var\(--yarn-touch\);/m);
});

test('mobile cart drawer only scrolls vertically (Issue 297)', () => {
  const yarnCartCss = fs.readFileSync('assets/yarn-cart.css', 'utf8');
  const addonList = yarnCartCss.match(/^\.yarn-cart-addons__list\s*\{([^}]*)\}/m)?.[1] || '';
  assert.match(addonList, /overflow-x:\s*auto/);
  assert.doesNotMatch(addonList, /margin[^;]*-/);
  assert.match(yarnCartCss, /\.cart-drawer cart-drawer-items, \.cart-drawer \.drawer__inner\s*\{\s*overflow-x:\s*clip/);
});

test('removed cart items mount undo toast inside #CartDrawer modal dialog with permanent live region and focus scroll margin', () => {
  const mainCartItems = fs.readFileSync('sections/main-cart-items.liquid', 'utf8');
  const yarnCartCss = fs.readFileSync('assets/yarn-cart.css', 'utf8');
  const cartJs = fs.readFileSync('assets/cart.js', 'utf8');
  assert.match(drawerLiquid, /id="CartDrawer"[\s\S]*?role="dialog"[\s\S]*?aria-modal="true"/);
  assert.match(drawerLiquid, /data-item-variant-id="\{\{ item\.variant_id \}\}"[\s\S]*data-item-properties="\{\{ item\.properties \| json \| escape \}\}"/);
  assert.match(drawerLiquid, /data-yarn-cart-undo="drawer"[\s\S]*data-yarn-cart-undo-btn[\s\S]*data-yarn-cart-undo-live="drawer"/);
  assert.match(mainCartItems, /data-yarn-cart-undo="page"[\s\S]*data-yarn-cart-undo-btn[\s\S]*data-yarn-cart-undo-live="page"/);
  assert.ok(mainCartItems.indexOf('data-yarn-cart-undo="page"') > mainCartItems.indexOf('</cart-items>'), '/cart undo toast must sit outside <cart-items class="... isolate"> so footer never covers it');
  assert.ok(cartJs.indexOf('if (undoBtn)') < cartJs.indexOf('else if (focusTarget)'), 'undo focus must take priority over focusTarget on 1->0 minus removal');
  assert.match(yarnCartCss, /\.cart-drawer \.cart-item__name\s*\{[^}]*scroll-margin-top:\s*88px;/);
  assert.match(yarnCartCss, /#main-cart-items \.cart-item__name\s*\{\s*scroll-margin-top:\s*96px;\s*\}/);
  assert.match(yarnCartCss, /\.yarn-cart-undo--page\s*\{[^}]*position:\s*fixed;/);
});

test('mobile /cart renders sticky checkout bar outside isolate footer and hides on desktop/empty', () => {
  const footerLiquid = fs.readFileSync('sections/main-cart-footer.liquid', 'utf8');
  const yarnCartCss = fs.readFileSync('assets/yarn-cart.css', 'utf8');
  assert.match(footerLiquid, /yarn-cart\.js/);
  assert.match(footerLiquid, /data-yarn-cart-sticky[\s\S]*data-yarn-cart-sticky-checkout/);
  assert.ok(footerLiquid.indexOf('data-yarn-cart-sticky') > footerLiquid.indexOf('id="cart-errors"'), 'sticky bar sits outside .cart__footer.isolate');
  assert.match(yarnCartCss, /\.yarn-cart-sticky\[hidden\],\s*#main-cart-footer\.is-empty \.yarn-cart-sticky\s*\{\s*display:\s*none;\s*\}/);
  assert.match(yarnCartCss, /@media \(min-width: 750px\) \{\s*\.yarn-cart-sticky\s*\{\s*display:\s*none;\s*\}\s*\}/);
});

test('cart polish enforces 44px link touch targets, Japanese phrase wrapping, palt kerning, old-price muted color, and unified zh shipping copy', () => {
  const yarnCartCss = fs.readFileSync('assets/yarn-cart.css', 'utf8');
  const cartMobileBlock = yarnCartCss.match(/@media \(max-width: 749px\) \{([\s\S]*?)\n\}/)?.[1] || '';
  const zhLocale = fs.readFileSync('locales/zh-CN.json', 'utf8');
  const jaLocale = fs.readFileSync('locales/ja.json', 'utf8');
  const headerGroup = fs.readFileSync('sections/header-group.json', 'utf8');
  assert.match(yarnCartCss, /cart-items \.title-wrapper-with-link a\s*\{[^}]*min-height:\s*var\(--yarn-touch\);/);
  assert.match(yarnCartCss, /\.cart__login-paragraph\s*\{[^}]*line-break:\s*strict;[^}]*word-break:\s*auto-phrase;/);
  assert.match(yarnCartCss, /\.cart__login-paragraph \.nowrap\s*\{\s*white-space:\s*nowrap;\s*\}/);
  assert.match(jaLocale, /<span class=\\"nowrap\\">スピーディーに<\/span>/);
  assert.match(yarnCartCss, /\.cart-drawer \.totals__total,\s*#main-cart-footer \.totals__total,\s*\.yarn-cart-sticky__label\s*\{\s*font-feature-settings:\s*'palt' 1;\s*\}/);
  assert.match(yarnCartCss, /\.cart-item__totals \.cart-item__old-price\s*\{\s*color:\s*var\(--yarn-text-muted\);\s*opacity:\s*1;\s*\}/);
  assert.match(cartMobileBlock, /#main-cart-footer \.totals\s*\{\s*justify-content:\s*space-between;\s*\}/);
  assert.match(cartMobileBlock, /#main-cart-footer \.tax-note\s*\{[^}]*text-align:\s*left;[^}]*line-break:\s*strict;/);
  assert.match(cartMobileBlock, /#MainContent:has\(cart-items\.is-empty\) \.yarn-cart-undo--page\s*\{/);
  assert.doesNotMatch(zhLocale, /免邮/);
  assert.doesNotMatch(headerGroup, /免邮/);
});

test('desktop /cart wraps the item table (not #main-cart-items itself) in the padded white card', () => {
  const yarnCartCss = fs.readFileSync('assets/yarn-cart.css', 'utf8');
  const itemsSection = fs.readFileSync('sections/main-cart-items.liquid', 'utf8');
  // #main-cart-items is itself .cart__items, so a descendant .cart__items selector never matches.
  assert.match(itemsSection, /class="cart__items" id="main-cart-items"/);
  assert.doesNotMatch(yarnCartCss, /#main-cart-items \.cart__items/);
  assert.match(yarnCartCss, /#main-cart-items \.cart-items \{[\s\S]*?padding: 20px;[\s\S]*?background: var\(--yarn-bg-surface\)/);
});

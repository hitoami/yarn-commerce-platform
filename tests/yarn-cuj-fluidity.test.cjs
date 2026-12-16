const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const read = (path) => fs.readFileSync(path, 'utf8');

test('CUJ 1: global foundation enforces app-like touch ergonomics, scroll stability and non-fixed gradient paint', () => {
  const foundation = read('assets/yarn-foundation.css');
  const igCss = read('assets/yarn-ig.css');
  const seasonCss = read('assets/yarn-season-page.css');
  assert.match(foundation, /scrollbar-gutter:\s*stable/);
  assert.match(foundation, /#MainContent\s*\{[^}]*overflow-x:\s*clip;/);
  assert.doesNotMatch(foundation, /(?:^|[\s,}])(?:html|body)[^{]*\{[^}]*overflow-x:\s*(?:clip|hidden)/m);
  assert.match(foundation, /touch-action:\s*manipulation/);
  assert.match(foundation, /-webkit-tap-highlight-color:\s*transparent/);
  assert.match(foundation, /\.gradient\s*\{[^}]*background-attachment:\s*scroll/);
  // Scroll lock MUST target body only (never html) so position:sticky headers stay pinned at top:0 on scrolled pages.
  assert.doesNotMatch(foundation, /html\.yarn-scroll-locked/);
  assert.match(foundation, /body\.yarn-scroll-locked\s*\{[^}]*overflow:\s*hidden;[^}]*overscroll-behavior:\s*none/);
  assert.doesNotMatch(igCss, /html\.yig-lightbox-open\s*\{/);
  assert.match(igCss, /html\.yig-lightbox-open body\s*\{[^}]*overflow:\s*hidden/);
  assert.doesNotMatch(seasonCss, /\.yx-lightbox-open,\s*\.yx-lightbox-open body/);
});

test('CUJ 1: YarnScrollLock reference-counts multiple owners, locks body only, and clears on bfcache pageshow', () => {
  const globalJs = read('assets/global.js');
  const lockSource = globalJs.slice(0, globalJs.indexOf('function getFocusableElements'));
  const htmlClasses = new Set();
  const bodyClasses = new Set();
  const props = new Map();
  let pageshowHandler = null;
  let clientWidth = 1200;

  const makeClassList = (set, affectsWidth) => ({
    add: (...names) => names.forEach((n) => { set.add(n); if (affectsWidth && n === 'yarn-scroll-locked') clientWidth = 1215; }),
    remove: (...names) => names.forEach((n) => { set.delete(n); if (affectsWidth && n === 'yarn-scroll-locked') clientWidth = 1200; }),
    contains: (n) => set.has(n),
  });

  const sandbox = {
    window: {
      addEventListener: (name, fn) => { if (name === 'pageshow') pageshowHandler = fn; },
    },
    document: {
      documentElement: {
        get clientWidth() { return clientWidth; },
        classList: makeClassList(htmlClasses, false),
        style: {
          setProperty: (k, v) => props.set(k, v),
          removeProperty: (k) => props.delete(k),
        },
      },
      body: {
        classList: makeClassList(bodyClasses, true),
      },
    },
  };
  vm.runInNewContext(lockSource, sandbox);
  const lock = sandbox.window.YarnScrollLock;
  assert.ok(lock);

  lock.lock('drawer');
  assert.equal(lock.isLocked(), true);
  assert.equal(htmlClasses.has('yarn-scroll-locked'), false);
  assert.equal(bodyClasses.has('yarn-scroll-locked'), true);
  assert.equal(props.get('--scrollbar-comp'), '15px');

  // Nested lock/unlock keeps scroll locked until all owners release
  lock.lock('modal');
  lock.unlock('drawer');
  assert.equal(lock.isLocked(), true);
  assert.equal(bodyClasses.has('yarn-scroll-locked'), true);

  lock.unlock('modal');
  assert.equal(lock.isLocked(), false);
  assert.equal(bodyClasses.has('yarn-scroll-locked'), false);
  assert.equal(props.has('--scrollbar-comp'), false);

  // Persisted bfcache restore forcibly clears stale locks
  lock.lock('stale-overlay');
  pageshowHandler({ persisted: true });
  assert.equal(lock.isLocked(), false);
  assert.equal(bodyClasses.has('yarn-scroll-locked'), false);
});

test('CUJ 1: desktop sticky header avoids layout height shifts and never traps fixed mega-menu scrims', () => {
  const headerCss = read('assets/yarn-header.css');
  const heroCss = read('assets/hitoami-hero.css');
  const baseCss = read('assets/base.css');
  const globalJs = read('assets/global.js');
  const disclosureJs = read('assets/details-disclosure.js');
  const faqCss = read('assets/yarn-home-faq-chat.css');

  // Docked header keeps backdrop-filter on ::before and uses backwards fill-mode
  const dockedBlock = headerCss.match(/\.section-header\.yarn-header-docked \.header-wrapper \{([^}]*)\}/)?.[1] || '';
  assert.doesNotMatch(dockedBlock, /backdrop-filter/);
  assert.match(dockedBlock, /animation:\s*yarn-header-drop[^;]*backwards/);
  assert.doesNotMatch(headerCss, /\.section-header\.yarn-header-docked #YarnHeader\s*\{/);
  assert.doesNotMatch(heroCss, /\.shopify-section-header-sticky \.header-wrapper\s*\{/);

  // Header lifts above mobile PDP sticky bar for menu drawer and search too
  assert.match(headerCss, /\.section-header:is\(\.menu-open,\s*:has\(details\[open\] > \.search-modal\)\)\s*\{\s*z-index:\s*40;\s*\}/);

  // Sticky header hide uses compositor transform instead of layout top
  assert.match(baseCss, /\.shopify-section-header-hidden\s*\{\s*transform:\s*translateY\(-100%\)/);

  // MenuDrawer cancels stale closeAnimation rAF and fixes matchMedia().matches
  assert.match(globalJs, /cancelCloseAnimation\(detailsElement\)/);
  assert.match(globalJs, /window\.matchMedia\('\(max-width: 1339px\)'\)\.matches/);
  assert.match(globalJs, /function throttle\(fn, delay = 100\)/);

  // HeaderMenu refreshes --header-bottom-position-desktop on open
  assert.doesNotMatch(disclosureJs, /getPropertyValue\('--header-bottom-position-desktop'\) !== ''\) return/);

  // Shop Cat FAQ prevents post-load CLS collapse under .js
  assert.match(faqCss, /\.js \.yarn-faq-chat:not\(\.is-ready\) \.yarn-faq-chat__bubble:nth-child\(n \+ 2\)\s*\{\s*display:\s*none;\s*\}/);
});

test('CUJ 1: predictive search and /search guard CJK IME composition and regex special characters', () => {
  const searchForm = read('assets/search-form.js');
  const predictive = read('assets/predictive-search.js');
  const yarnSearch = read('assets/yarn-search.js');

  assert.match(searchForm, /compositionstart/);
  assert.match(searchForm, /compositionend/);
  assert.match(predictive, /event\.isComposing \|\| this\.isComposing \|\| event\.keyCode === 229/);
  assert.doesNotMatch(predictive, /new RegExp\(previousTerm/);
  assert.match(predictive, /this\.abortController\.abort\(\)/);
  assert.match(yarnSearch, /compositionstart/);
  assert.match(yarnSearch, /event\.isComposing \|\| isComposing \|\| event\.keyCode === 229/);
});

test('CUJ 2: shared YarnFilterBar controller eliminates duplicated popover code and adds mobile scrim + safe-area', () => {
  const filterBarJs = read('assets/yarn-filter-bar.js');
  const filterBarCss = read('assets/yarn-filter-bar.css');
  const browseJs = read('assets/yarn-collection-browse.js');
  const searchJs = read('assets/yarn-search.js');
  const cardsCss = read('assets/yarn-cards.css');
  const favJs = read('assets/yarn-favorites.js');
  const facetsJs = read('assets/facets.js');

  assert.match(filterBarJs, /window\.YarnFilterBar = \{ bind \}/);
  assert.match(filterBarJs, /yfb__scrim/);
  assert.match(filterBarJs, /YarnScrollLock\?\.lock/);
  assert.match(filterBarJs, /openAbove = spaceBelow < 220/);
  assert.match(filterBarCss, /env\(safe-area-inset-bottom/);
  assert.match(filterBarCss, /overscroll-behavior:\s*contain/);
  assert.match(browseJs, /window\.YarnFilterBar\?\.bind/);
  assert.match(browseJs, /addEventListener\('popstate'/);
  assert.match(searchJs, /window\.YarnFilterBar\?\.bind/);
  assert.match(searchJs, /const catalogsReady =/);

  // Container query moved to .yx-product-card so iOS 16 doesn't clip card photo overlay link
  assert.match(cardsCss, /\.yx-product-card\s*\{[^}]*container-type:\s*inline-size/);
  assert.doesNotMatch(cardsCss, /\.yx-product-card__body\s*\{\s*container-type:\s*inline-size/);

  // Local favorites refresh on bfcache pageshow
  assert.match(favJs, /if \(this\.local\) \{\s*if \(refresh && this\.enabled\) this\.acceptLocal\(\);/);

  // Native FacetFiltersForm aborts stale fetches and re-syncs Favorites
  assert.match(facetsJs, /FacetFiltersForm\.abortController\?\.abort\(\)/);
  assert.match(facetsJs, /window\.YarnFavorites\?\.render\?\.\(\)/);
});

test('CUJ 3: PDP quantity rules order, swatch state preservation, sticky bar busy sync, and kit preflight safety', () => {
  const productInfo = read('assets/product-info.js');
  const productForm = read('assets/product-form.js');
  const mediaGallery = read('assets/media-gallery.js');
  const pdpJs = read('assets/yarn-pdp.js');
  const pdpCss = read('assets/yarn-pdp.css');
  const kitBuyJs = read('assets/yarn-kit-buy.js');

  // updateQuantityRules copies attributes BEFORE calling setQuantityBoundries()
  const updateQtyBody = productInfo.slice(productInfo.indexOf('updateQuantityRules(sectionId, html)'), productInfo.indexOf('get productForm()'));
  assert.ok(updateQtyBody.indexOf('setAttribute(attribute') < updateQtyBody.indexOf('this.setQuantityBoundries()'));
  assert.match(productInfo, /expandedControls/);
  assert.match(productInfo, /focus\(\{ preventScroll: true \}\)/);

  // product-form handles network errors & bfcache pageshow
  assert.match(productForm, /addEventListener\('pageshow'/);
  assert.match(productForm, /this\.handleErrorMessage\(fallbackMsg\)/);

  // media-gallery no longer flickers via image.src = image.src or hijacks mobile scroll
  assert.doesNotMatch(mediaGallery, /image\.src = image\.src/);
  assert.match(mediaGallery, /if \(!this\.mql\.matches\) return;/);

  // yarn-pdp sticky buy syncs loading/aria-disabled + quantityUpdate + safe-area footer padding
  assert.match(pdpJs, /PUB_SUB_EVENTS\.quantityUpdate/);
  assert.match(pdpJs, /const isLoading = Boolean\(main\?\.classList\.contains\('loading'\)\)/);
  assert.match(pdpCss, /\.product-form__submit\.loading\s*\{\s*color:\s*transparent;\s*\}/);
  assert.match(pdpCss, /padding-bottom:\s*calc\(118px \+ env\(safe-area-inset-bottom/);

  // yarn-kit-buy distinguishes preflight failure from POST failure and recovers on pageshow
  assert.match(kitBuyJs, /let postStarted = false/);
  assert.match(kitBuyJs, /else if \(postStarted\)/);
  assert.match(kitBuyJs, /addEventListener\?\.\('pageshow'/);
});

test('CUJ 4: Cart 1->0 removal, scroll preservation, per-line debounce, mobile totals, and Japanese IME safety', () => {
  const cartJs = read('assets/cart.js');
  const cartDrawerJs = read('assets/cart-drawer.js');
  const drawerCss = read('assets/component-cart-drawer.css');
  const yarnCartCss = read('assets/yarn-cart.css');
  const protoCss = read('assets/yarn-prototype.css');
  const addrJs = read('assets/yarn-address-paste.js');
  const drawerLiquid = read('snippets/cart-drawer.liquid');
  const cartItemsLiquid = read('sections/main-cart-items.liquid');

  // 1 -> 0 removal allowed and drawer resetQuantityInput falls back to #Drawer-quantity-*
  assert.match(cartJs, /inputValue === 0 && minAttr === 0/);
  assert.match(cartJs, /#Drawer-quantity-\$\{id\}/);
  // Per-line debounce + FIFO queue + lineKey mutation + scroll/shipping snapshot
  assert.match(cartJs, /this\.lineTimers = new Map\(\)/);
  assert.match(cartJs, /static mutationQueue = Promise\.resolve\(\)/);
  assert.match(cartJs, /if \(lineKey\) \{\s*requestPayload\.id = lineKey;/);
  assert.match(cartJs, /window\.YarnCartUI = \{ snapshot: snapshotCartUI, restore: restoreCartUI \}/);

  // CartRemoveButton carries data-line-key and cart-drawer.liquid has no duplicate class attr
  assert.match(drawerLiquid, /data-line-key="\{\{ item\.key \}\}"/);
  assert.match(cartItemsLiquid, /data-line-key="\{\{ item\.key \}\}"/);
  assert.doesNotMatch(drawerLiquid, /data-variant-id="\{\{ item\.variant\.id \}\}"\s*\{% if item\.instructions and item\.instructions\.can_remove == false %\}\s*class="hidden"/);

  // Cart drawer uses 100dvh, overscroll-behavior: contain, safe-area bottom padding, overflow: hidden -> clip fallback on .drawer, and YarnScrollLock
  assert.match(cartDrawerJs, /window\.YarnScrollLock\?\.lock\(this\)/);
  assert.match(cartDrawerJs, /window\.YarnCartUI\?\.snapshot\(this\)/);
  assert.match(drawerCss, /^\.drawer\s*\{[^}]*overflow:\s*hidden;\s*overflow:\s*clip;/m);
  assert.match(drawerLiquid, /\.drawer\s*\{[^}]*overflow:\s*hidden;\s*overflow:\s*clip;/);
  assert.match(drawerCss, /height:\s*100dvh/);
  assert.match(drawerCss, /overscroll-behavior:\s*contain/);
  assert.match(drawerCss, /env\(safe-area-inset-bottom/);

  // Mobile /cart no longer hides line-item totals/spinners; free shipping checkmark matches 40px spot icon
  assert.doesNotMatch(protoCss, /\.cart-items \.cart-item__totals\s*\{\s*display:\s*none;\s*\}/);
  assert.match(yarnCartCss, /\.yarn-cart-ship__done\s*\{[^}]*width:\s*40px;\s*height:\s*40px/);
  assert.match(yarnCartCss, /\.ycb-kit-source\s*\{/);

  // Address paste guards Japanese IME Enter + compositionend + same-frame hydration
  assert.match(addrJs, /event\.key !== 'Enter' \|\| event\.isComposing \|\| event\.keyCode === 229/);
  assert.match(addrJs, /addEventListener\('compositionend'/);
  assert.match(addrJs, /const fastStored = readStoredAddress\(cachedCartToken\)/);
});

test('Review regressions: drawer empty-space click, sticky header bounds on bfcache, null variant subscribers, cart focus, lang trap, kit video fallback', () => {
  const globalJs = read('assets/global.js');
  const drawerLiquid = read('snippets/yarn-header-drawer.liquid');
  const headerLiquid = read('sections/header.liquid');
  const pricePerItem = read('assets/price-per-item.js');
  const recipientForm = read('assets/recipient-form.js');
  const cartDrawerJs = read('assets/cart-drawer.js');
  const langSwitch = read('snippets/yarn-language-switch.liquid');
  const kitVideoJs = read('assets/yarn-kit-video.js');
  const cardsCss = read('assets/yarn-cards.css');

  // Major #2: #menu-drawer has tabindex="-1" and onFocusOut ignores blurs to document.body
  assert.match(drawerLiquid, /id="menu-drawer"[^>]*tabindex="-1"/);
  assert.match(globalJs, /active !== document\.body/);

  // Major #3: sticky header does not poison headerBounds.top with sticky offsetTop on ResizeObserver / bfcache pageshow
  assert.match(headerLiquid, /measureHeaderTop\(\)/);
  assert.match(headerLiquid, /!this\.header\.classList\.contains\('shopify-section-header-sticky'\) \|\| scrollTop <= 0/);
  const pageshowBlock = headerLiquid.slice(headerLiquid.indexOf('this.onPageShow ='), headerLiquid.indexOf("window.addEventListener('pageshow'"));
  assert.doesNotMatch(pageshowBlock, /updateHeaderBounds/);

  // Minor #1: variantChange subscribers guard null variant
  assert.match(pricePerItem, /if \(!event\.data\.variant\) return;/);
  assert.match(recipientForm, /event\.data\.sectionId === this\.dataset\.sectionId && event\.data\.variant/);

  // Minor #2: CartDrawer restores focus when re-rendered while already .active
  assert.match(cartDrawerJs, /if \(this\.classList\.contains\('active'\)\)\s*\{\s*if \(!this\.contains\(document\.activeElement\)\) this\.trapDrawerFocus\(\);\s*return;/);

  // Minor #3: Language switch only removes focus trap when it set one
  assert.match(langSwitch, /let focusTrapped = false/);
  assert.match(langSwitch, /if \(focusTrapped && typeof removeTrapFocus === 'function'\)/);

  // Minor #4: Kit video does not swallow clicks while loading and has fallback + error cleanup
  assert.match(kitVideoJs, /iframe\.style\.pointerEvents = 'none'/);
  assert.match(kitVideoJs, /setTimeout\(reveal,\s*2500\)/);
  assert.match(kitVideoJs, /addEventListener\(\s*'error'/);

  // Minor #5: Card media avoids per-card GPU layer promotion via translateZ(0)
  const cardMediaRule = cardsCss.match(/\.yx-product-card__media\s*\{([^}]*)\}/)?.[1] || '';
  assert.doesNotMatch(cardMediaRule, /translateZ\(0\)/);
});

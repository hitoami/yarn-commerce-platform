const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const {
  PREFECTURES,
  createSeqGuard,
  toHalfWidth,
  splitName,
  parseJapaneseAddress,
  countFilledFields,
  isValidJapaneseAddress,
  formatAddressSlip,
  getCheckoutPath,
  buildCheckoutUrl,
} = require('../assets/yarn-address-paste.js');

test('normalizes full-width digits and digit dashes while keeping katakana long vowel intact', () => {
  assert.equal(
    toHalfWidth('１５０ー０００１　パークタワー３０５'),
    '150-0001 パークタワー305'
  );
});

test('parses standard multi-line Japanese memo address', () => {
  const parsed = parseJapaneseAddress([
    '〒150-0001',
    '東京都渋谷区神宮前1-2-3 テストマンション201',
    '山田 花子',
    '090-1234-5678',
  ].join('\n'));

  assert.equal(parsed.zip, '150-0001');
  assert.equal(parsed.province, '東京都');
  assert.equal(parsed.province_code, 'JP-13');
  assert.equal(parsed.city, '渋谷区');
  assert.equal(parsed.address1, '神宮前1-2-3');
  assert.equal(parsed.address2, 'テストマンション201');
  assert.equal(parsed.last_name, '山田');
  assert.equal(parsed.first_name, '花子');
  assert.equal(parsed.phone, '09012345678');
  assert.equal(countFilledFields(parsed), 8);
  assert.equal(isValidJapaneseAddress(parsed), true);
});

test('parses WeChat-style Chinese-labeled Japanese address with full-width digits and simplified prefecture', () => {
  const parsed = parseJapaneseAddress([
    '收件人：李华',
    '电话：07098765432',
    '邮编：１５００００１',
    '地址：东京都渋谷区神宮前２丁目３−４ さくらマンション305号室',
  ].join('\n'));

  assert.equal(parsed.last_name, '李');
  assert.equal(parsed.first_name, '华');
  assert.equal(parsed.phone, '07098765432');
  assert.equal(parsed.zip, '150-0001');
  assert.equal(parsed.province, '東京都');
  assert.equal(parsed.province_code, 'JP-13');
  assert.equal(parsed.city, '渋谷区');
  assert.equal(parsed.address1, '神宮前2丁目3-4');
  assert.equal(parsed.address2, 'さくらマンション305号室');
  assert.equal(isValidJapaneseAddress(parsed), true);
});

test('parses single-line compact Osaka address with designated city, building, name, phone and zip', () => {
  const parsed = parseJapaneseAddress(
    '大阪府大阪市北区梅田1-2-3 梅田グランドビル502 佐藤花子 080-1111-2222 〒530-0001'
  );

  assert.equal(parsed.zip, '530-0001');
  assert.equal(parsed.province, '大阪府');
  assert.equal(parsed.province_code, 'JP-27');
  assert.equal(parsed.city, '大阪市北区');
  assert.equal(parsed.address1, '梅田1-2-3');
  assert.equal(parsed.address2, '梅田グランドビル502');
  assert.equal(parsed.last_name, '佐藤');
  assert.equal(parsed.first_name, '花子');
  assert.equal(parsed.phone, '08011112222');
});

test('parses Hokkaido address with +81 international phone and katakana building', () => {
  const parsed = parseJapaneseAddress(
    '北海道札幌市中央区北1条西2丁目1-1 パークハイツ101 〒060-0001 鈴木一郎 +81 90-2222-3333'
  );

  assert.equal(parsed.zip, '060-0001');
  assert.equal(parsed.province_code, 'JP-01');
  assert.equal(parsed.city, '札幌市中央区');
  assert.equal(parsed.address1, '北1条西2丁目1-1');
  assert.equal(parsed.address2, 'パークハイツ101');
  assert.equal(parsed.last_name, '鈴木');
  assert.equal(parsed.first_name, '一郎');
  assert.equal(parsed.phone, '09022223333');
});

test('handles tricky Japanese city names without over-matching (Opus P1-3)', () => {
  const shinjuku = parseJapaneseAddress('東京都新宿区市谷加賀町1-2-3');
  assert.equal(shinjuku.city, '新宿区');
  assert.equal(shinjuku.address1, '市谷加賀町1-2-3');

  const himeji = parseJapaneseAddress('兵庫県姫路市市之郷123');
  assert.equal(himeji.city, '姫路市');
  assert.equal(himeji.address1, '市之郷123');

  const yamatokoriyama = parseJapaneseAddress('奈良県大和郡山市北郡山町1-2');
  assert.equal(yamatokoriyama.city, '大和郡山市');
  assert.equal(yamatokoriyama.address1, '北郡山町1-2');

  const yokkaichi = parseJapaneseAddress('三重県四日市市諏訪町1-5');
  assert.equal(yokkaichi.city, '四日市市');
  assert.equal(yokkaichi.address1, '諏訪町1-5');

  const okutama = parseJapaneseAddress('東京都西多摩郡奥多摩町氷川1-1');
  assert.equal(okutama.city, '西多摩郡奥多摩町');
  assert.equal(okutama.address1, '氷川1-1');
});

test('handles spaced chome/banchi and standalone numbered building lines (Opus P1-4)', () => {
  const spaced = parseJapaneseAddress('東京都渋谷区神宮前1丁目 2-3');
  assert.equal(spaced.address1, '神宮前1丁目 2-3');
  assert.equal(spaced.address2, '');

  const buildingOnly = parseJapaneseAddress([
    '〒150-0001',
    '東京都渋谷区神宮前1-2-3',
    'サンシャイン201',
  ].join('\n'));
  assert.equal(buildingOnly.address1, '神宮前1-2-3');
  assert.equal(buildingOnly.address2, 'サンシャイン201');
  assert.equal(buildingOnly.last_name, '');
  assert.equal(buildingOnly.first_name, '');
});

test('parses glued 7-digit postal code directly before prefecture', () => {
  const glued = parseJapaneseAddress('1500001東京都渋谷区神宮前1-2-3');
  assert.equal(glued.zip, '150-0001');
  assert.equal(glued.province_code, 'JP-13');
  assert.equal(glued.city, '渋谷区');
  assert.equal(glued.address1, '神宮前1-2-3');
});

test('rejects unrelated chat text, foreign addresses, and Latin substring false positives (Opus P1-2, P1-5)', () => {
  const chat = parseJapaneseAddress('谢谢老板，麻烦尽快发货');
  assert.equal(isValidJapaneseAddress(chat), false);
  assert.equal(chat.last_name, '');

  const hello = parseJapaneseAddress('hello world');
  assert.equal(isValidJapaneseAddress(hello), false);

  const usAddr = parseJapaneseAddress('123 Main St, New York, NY 10001');
  assert.equal(isValidJapaneseAddress(usAddr), false);

  const jamie = parseJapaneseAddress('Jamie Smith 555-1234');
  assert.equal(jamie.province_code, '');
  assert.equal(isValidJapaneseAddress(jamie), false);
});

test('splits Chinese, Japanese 3-char, and Latin names sensibly', () => {
  assert.deepEqual(splitName('王小明'), { last_name: '王', first_name: '小明' });
  assert.deepEqual(splitName('五十嵐健一'), { last_name: '五十嵐', first_name: '健一' });
  assert.deepEqual(splitName('佐々木'), { last_name: '佐々木', first_name: '' });
  assert.deepEqual(splitName('LI HUA'), { last_name: 'LI', first_name: 'HUA' });
  assert.deepEqual(splitName('山田太郎様'), { last_name: '山田', first_name: '太郎' });
});

test('sequence guard invalidates stale async lookups on clear or re-parse (Opus P1-1)', () => {
  const guard = createSeqGuard();
  const req1 = guard.next();
  assert.equal(guard.isCurrent(req1), true);
  // User clears while req1 is still awaiting zipcloud
  guard.invalidate();
  assert.equal(guard.isCurrent(req1), false);
  // Rapid double-parse invalidates earlier parse
  const req2 = guard.next();
  const req3 = guard.next();
  assert.equal(guard.isCurrent(req2), false);
  assert.equal(guard.isCurrent(req3), true);
});

test('derives locale checkout paths and skips query params for invalid/empty addresses', () => {
  assert.equal(getCheckoutPath('/cart'), '/checkout');
  assert.equal(getCheckoutPath('/zh/cart'), '/zh/checkout');
  assert.equal(getCheckoutPath('/zh-jp/cart'), '/zh-jp/checkout');
  assert.equal(getCheckoutPath('/ja/cart'), '/ja/checkout');
  assert.equal(getCheckoutPath('/en/cart'), '/en/checkout');
  assert.equal(buildCheckoutUrl('/zh/cart', {}), '/zh/checkout');
  assert.equal(buildCheckoutUrl('/zh/cart', { last_name: '李', first_name: '华' }), '/zh/checkout');

  const url = buildCheckoutUrl('/zh-jp/cart', {
    last_name: '李',
    first_name: '华',
    zip: '150-0001',
    province_code: 'JP-13',
    city: '渋谷区',
    address1: '神宮前2-3-4',
    address2: 'さくらマンション305',
    phone: '07098765432',
  });
  assert.ok(url.startsWith('/zh-jp/checkout?'));
  const params = new URLSearchParams(url.split('?')[1]);
  assert.equal(params.get('skip_shop_pay'), 'true');
  assert.equal(params.get('checkout[shipping_address][country]'), 'JP');
  assert.equal(params.get('checkout[shipping_address][last_name]'), '李');
  assert.equal(params.get('checkout[shipping_address][first_name]'), '华');
  assert.equal(params.get('checkout[shipping_address][zip]'), '150-0001');
  assert.equal(params.get('checkout[shipping_address][province]'), 'JP-13');
  assert.equal(params.get('checkout[shipping_address][city]'), '渋谷区');
  assert.equal(params.get('checkout[shipping_address][address1]'), '神宮前2-3-4');
  assert.equal(params.get('checkout[shipping_address][address2]'), 'さくらマンション305');
  assert.equal(params.get('checkout[shipping_address][phone]'), '07098765432');
});

test('formats 3-line shipping slip and compact checkout linkage summary', () => {
  const slip = formatAddressSlip({
    last_name: '李',
    first_name: '华',
    zip: '150-0001',
    province_code: 'JP-13',
    city: '渋谷区',
    address1: '神宮前1-2-3',
    address2: 'さくらマンション305',
    phone: '09012345678',
  });
  assert.equal(slip.line1, '〒150-0001  東京都 渋谷区');
  assert.equal(slip.line2, '神宮前1-2-3 · さくらマンション305');
  assert.equal(slip.line3, '李 华 · 09012345678');
  assert.equal(slip.summary, '東京都渋谷区神宮前1-2-3 · 李 华');

  const partial = formatAddressSlip({
    zip: '0600001',
    province_code: 'JP-01',
    city: '札幌市中央区',
    address1: '北1条西2丁目1-1',
  });
  assert.equal(partial.line1, '〒060-0001  北海道 札幌市中央区');
  assert.equal(partial.line2, '北1条西2丁目1-1');
  assert.equal(partial.line3, '');
  assert.ok(partial.summary.endsWith('…'));
});

test('theme wires Scheme C address card in cart content areas, logged-in fallback, linkage hint, and [count]/[summary] placeholders', () => {
  assert.equal(PREFECTURES.length, 47);
  const snippet = fs.readFileSync('snippets/yarn-cart-address-paste.liquid', 'utf8');
  const drawer = fs.readFileSync('snippets/cart-drawer.liquid', 'utf8');
  const items = fs.readFileSync('sections/main-cart-items.liquid', 'utf8');
  const footer = fs.readFileSync('sections/main-cart-footer.liquid', 'utf8');
  const css = fs.readFileSync('assets/yarn-cart.css', 'utf8');
  const js = fs.readFileSync('assets/yarn-address-paste.js', 'utf8');

  assert.match(js, /fetch\('\/cart\.js'/);
  assert.match(js, /pageshow/);
  assert.match(js, /requestSubmit/);
  assert.match(js, /quantityLineKey/);

  // Scheme C: address card lives in cart content area, not inside pinned checkout footer
  const drawerItemsIdx = drawer.indexOf('id="CartDrawer-CartItems"');
  const drawerFooterIdx = drawer.indexOf('class="drawer__footer"');
  const drawerCardIdx = drawer.indexOf("render 'yarn-cart-address-paste', placement: 'drawer'");
  assert.ok(drawerCardIdx > drawerItemsIdx && drawerCardIdx < drawerFooterIdx, 'drawer card must live inside CartDrawer-CartItems');
  assert.match(drawer, /data-yarn-addr-linkage="drawer"/);

  assert.match(items, /render 'yarn-cart-address-paste', placement: 'page'/);
  assert.doesNotMatch(footer, /render 'yarn-cart-address-paste'/);
  assert.match(footer, /data-yarn-addr-linkage="page"/);

  // Delivery spot icon, default collapsed entry for Shop Pay regulars, logged-in saved-address collapse & caveat, no redundant parse button
  assert.match(snippet, /render 'yarn-spot-icon', name: 'delivery'/);
  assert.match(snippet, /assign initial_state = 'collapsed'/);
  assert.match(snippet, /data-addr-collapsed-view/);
  assert.match(snippet, /data-addr-expand/);
  assert.match(snippet, /data-addr-collapse/);
  assert.match(snippet, /customer\.default_address/);
  assert.match(snippet, /data-addr-caveat/);
  assert.doesNotMatch(snippet, /data-addr-parse-btn/);
  assert.match(js, /params\.set\('skip_shop_pay', 'true'\)/);

  // Cart/checkout consistency: obsolete kit tutorial reminder removed, /cart footer matches drawer CTA & trust line without duplicate dynamic buttons
  assert.doesNotMatch(drawer, /yarn-cart-kit-note/);
  assert.doesNotMatch(items, /yarn-cart-kit-note/);
  assert.equal(fs.existsSync('snippets/yarn-cart-kit-note.liquid'), false);
  assert.doesNotMatch(footer, /additional_checkout_buttons/);
  assert.match(footer, /icon-padlock\.svg/);
  assert.match(footer, /yarn_cart\.footer_trust/);
  assert.match(drawer, /yarn_cart\.estimated_total_with_count/);
  assert.match(footer, /yarn_cart\.estimated_total_with_count/);
  assert.match(drawer, /money_with_currency/);
  assert.match(footer, /money_with_currency/);
  assert.match(css, /\.cart-drawer \.cart-item__name\s*\{[\s\S]*line-break:\s*strict/);

  // Drawer scroll hack removed; warm-paper surface & 44px touch inputs used
  assert.doesNotMatch(css, /\.cart-drawer \.drawer__inner:has\(\.yarn-addr-paste\[open\]\)/);
  assert.match(css, /\.yarn-addr-card\s*\{[\s\S]*background:\s*var\(--yarn-bg-band\)/);
  assert.match(css, /\.yarn-addr-field input[\s\S]*min-height:\s*var\(--yarn-touch\)/);

  for (const [code] of PREFECTURES) {
    assert.ok(snippet.includes(code), `snippet missing ${code}`);
  }
  for (const file of ['locales/ja.json', 'locales/zh-CN.json', 'locales/en.default.json']) {
    const raw = fs.readFileSync(file, 'utf8');
    assert.match(raw, /"addr_ready":\s*"[^"]*\[count\][^"]*"/, `${file} should use [count] placeholder`);
    assert.match(raw, /"addr_count_pill":\s*"[^"]*\[count\][^"]*"/, `${file} should use [count] placeholder in pill`);
    assert.match(raw, /"addr_checkout_hint":\s*"[^"]*\[summary\][^"]*"/, `${file} should use [summary] placeholder in linkage hint`);
    assert.doesNotMatch(raw, /"addr_ready":\s*"[^"]*\{\{\s*count\s*\}\}/, `${file} must not leave uninterpolated {{ count }}`);
  }
});

test('multi-persona address flows (Path A/B/C/D): default collapsed, expand/paste/edit/collapse, and skip_shop_pay=true routing', async () => {
  const vm = require('node:vm');
  const scriptSrc = fs.readFileSync('assets/yarn-address-paste.js', 'utf8');

  function makeEl(attrs = {}) {
    const el = {
      dataset: { ...(attrs.dataset || {}) },
      hidden: Boolean(attrs.hidden),
      disabled: false,
      value: attrs.value || '',
      textContent: '',
      focused: false,
      attributes: {},
      form: attrs.form || null,
      focus() { this.focused = true; },
      setAttribute(k, v) { this.attributes[k] = String(v); },
      removeAttribute(k) { delete this.attributes[k]; },
      closest(sel) {
        if (attrs.matches?.includes(sel)) return this;
        if (sel.split(',').map(s => s.trim()).some(s => attrs.matches?.includes(s))) return this;
        return attrs.parent ? attrs.parent.closest(sel) : null;
      },
      querySelector(sel) { return (attrs.children && attrs.children[sel]) || null; },
      querySelectorAll(sel) { return (attrs.childrenAll && attrs.childrenAll[sel]) || []; },
    };
    return el;
  }

  async function runScenario({ hasSavedAddr }) {
    const storage = new Map();
    const listeners = {};
    const fetchCalls = [];
    let navigatedUrl = '';
    let submittedFallback = false;

    const savedView = makeEl({ hidden: !hasSavedAddr });
    const collapsedView = makeEl({ hidden: hasSavedAddr });
    const mainView = makeEl({ hidden: true });
    const pasteView = makeEl();
    const slipBox = makeEl({ hidden: true });
    const resultsBox = makeEl({ hidden: true });
    const caveat = makeEl({ hidden: true });
    const titleEmpty = makeEl();
    const subEmpty = makeEl();
    const titleReady = makeEl({ hidden: true });
    const subReady = makeEl({ hidden: true });
    const statusEl = makeEl();
    const countPill = makeEl();
    const line1 = makeEl();
    const line2 = makeEl({ hidden: true });
    const line3 = makeEl({ hidden: true });
    const rawInput = makeEl({ matches: ['[data-addr-input]'] });
    const fields = {};
    for (const f of ['last_name', 'first_name', 'zip', 'province_code', 'city', 'address1', 'address2', 'phone']) {
      fields[f] = makeEl({ matches: ['[data-addr-field]'] });
    }

    const widget = makeEl({
      dataset: {
        yarnAddrPaste: 'drawer',
        addrState: hasSavedAddr ? 'saved' : 'collapsed',
        hasSavedAddr: hasSavedAddr ? '1' : '0',
        msgCount: '已识别 [count] 项',
        msgNotFound: 'not found',
      },
      matches: ['[data-yarn-addr-paste]'],
      children: {
        '[data-addr-saved-view]': hasSavedAddr ? savedView : null,
        '[data-addr-collapsed-view]': hasSavedAddr ? null : collapsedView,
        '[data-addr-main-view]': mainView,
        '[data-addr-paste-view]': pasteView,
        '[data-addr-slip]': slipBox,
        '[data-addr-results]': resultsBox,
        '[data-addr-caveat]': hasSavedAddr ? caveat : null,
        '[data-addr-title-empty]': titleEmpty,
        '[data-addr-sub-empty]': subEmpty,
        '[data-addr-title-ready]': titleReady,
        '[data-addr-sub-ready]': subReady,
        '[data-addr-status]': statusEl,
        '[data-addr-count-pill]': countPill,
        '[data-addr-line1]': line1,
        '[data-addr-line2]': line2,
        '[data-addr-line3]': line3,
        '[data-addr-input]': rawInput,
        ...Object.fromEntries(Object.entries(fields).map(([k, v]) => [`[data-addr-field="${k}"]`, v])),
      },
    });
    rawInput.closest = (sel) => (sel === '[data-addr-input]' ? rawInput : sel === '[data-yarn-addr-paste]' ? widget : null);
    for (const f of Object.values(fields)) {
      f.closest = (sel) => (sel === '[data-addr-field]' ? f : sel === '[data-yarn-addr-paste]' ? widget : null);
    }

    const linkageText = makeEl();
    const linkage = makeEl({
      hidden: true,
      dataset: { yarnAddrLinkage: 'drawer', tpl: '结账时自动填入：[summary]' },
      children: { '[data-addr-linkage-text]': linkageText },
    });

    const qtyInput = makeEl({ value: '2', dataset: { quantityLineKey: 'line-key-1' } });
    const form = {
      querySelectorAll: (sel) => (sel === 'input[name="updates[]"]' ? [qtyInput] : []),
      requestSubmit() { submittedFallback = true; },
      submit() { submittedFallback = true; },
    };
    const drawerContainer = makeEl({ matches: ['cart-drawer'] });
    const checkoutBtn = makeEl({
      matches: ['#CartDrawer-Checkout', '#checkout, #CartDrawer-Checkout'],
      parent: drawerContainer,
      form,
    });

    const expandBtn = makeEl({ matches: ['[data-addr-expand]'], parent: widget });
    const collapseBtn = makeEl({ matches: ['[data-addr-collapse]'], parent: widget });
    const useOtherBtn = makeEl({ matches: ['[data-addr-use-other]'], parent: widget });
    const useSavedBtn = makeEl({ matches: ['[data-addr-use-saved]'], parent: widget });
    const editBtn = makeEl({ matches: ['[data-addr-edit-btn]'], parent: widget });
    const doneBtn = makeEl({ matches: ['[data-addr-done-btn]'], parent: widget });
    const clearBtn = makeEl({ matches: ['[data-addr-clear]'], parent: widget });

    const sandbox = {
      URLSearchParams,
      AbortController,
      setTimeout: (fn) => { fn(); return 1; },
      clearTimeout() {},
      sessionStorage: {
        getItem: (k) => (storage.has(k) ? storage.get(k) : null),
        setItem: (k, v) => storage.set(k, String(v)),
        removeItem: (k) => storage.delete(k),
      },
      fetch: async (url, opts) => {
        fetchCalls.push({ url, opts });
        if (url === '/cart.js') {
          return { ok: true, json: async () => ({ token: 'tok-abc', item_count: 2 }) };
        }
        return { ok: true, json: async () => ({}) };
      },
      window: {
        routes: { cart_url: '/zh-jp/cart', cart_update_url: '/cart/update' },
        location: { assign: (u) => { navigatedUrl = u; } },
        addEventListener: (type, fn) => { listeners[`win:${type}`] = fn; },
      },
      document: {
        readyState: 'complete',
        addEventListener: (type, fn) => { listeners[type] = fn; },
        querySelector: (sel) => (sel === '[data-yarn-addr-paste="drawer"]' ? widget : null),
        querySelectorAll: (sel) => {
          if (sel === '[data-yarn-addr-paste]') return [widget];
          if (sel === '[data-yarn-addr-linkage]') return [linkage];
          return [];
        },
      },
    };
    sandbox.globalThis = sandbox;
    vm.runInNewContext(scriptSrc, sandbox);
    await new Promise((r) => setTimeout(r, 0));

    async function click(target) {
      let prevented = false;
      await listeners.click({
        target,
        preventDefault() { prevented = true; },
        stopPropagation() {},
      });
      return prevented;
    }

    return {
      widget, savedView, collapsedView, mainView, slipBox, resultsBox, caveat,
      rawInput, fields, line1, line2, line3, linkage, linkageText, checkoutBtn,
      expandBtn, collapseBtn, useOtherBtn, useSavedBtn, editBtn, doneBtn, clearBtn,
      click, listeners, fetchCalls, getNavigatedUrl: () => navigatedUrl, getSubmittedFallback: () => submittedFallback,
    };
  }

  // Path A: Guest / Shop Pay regular — collapsed by default, 0 /cart.js fetch, checkout NOT intercepted
  const pathA = await runScenario({ hasSavedAddr: false });
  assert.equal(pathA.widget.dataset.addrState, 'collapsed');
  assert.equal(pathA.collapsedView.hidden, false);
  assert.equal(pathA.mainView.hidden, true);
  assert.equal(pathA.linkage.hidden, true);
  assert.equal(pathA.fetchCalls.length, 0, 'undisturbed Shop Pay regular makes 0 /cart.js requests');
  const pathAIntercepted = await pathA.click(pathA.checkoutBtn);
  assert.equal(pathAIntercepted, false, 'Path A checkout proceeds directly to default /checkout (Shop Pay)');

  // Path B & C: Expand -> Paste -> Ready slip -> Edit -> Done -> Checkout routes with skip_shop_pay=true
  await pathA.click(pathA.expandBtn);
  assert.equal(pathA.widget.dataset.addrState, 'empty');
  assert.equal(pathA.mainView.hidden, false);
  assert.equal(pathA.rawInput.focused, true);

  pathA.rawInput.value = '〒150-0001 東京都渋谷区神宮前1-2-3 さくらマンション305 李华 090-1234-5678';
  pathA.listeners.paste({ target: pathA.rawInput });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(pathA.widget.dataset.addrState, 'ready');
  assert.equal(pathA.slipBox.hidden, false);
  assert.equal(pathA.linkage.hidden, false);
  assert.match(pathA.linkageText.textContent, /東京都渋谷区/);

  await pathA.click(pathA.editBtn);
  assert.equal(pathA.widget.dataset.addrState, 'edit');
  assert.equal(pathA.resultsBox.hidden, false);
  pathA.fields.address2.value = 'さくらマンション808';
  await pathA.click(pathA.doneBtn);
  assert.equal(pathA.widget.dataset.addrState, 'ready');
  assert.match(pathA.line2.textContent, /808/);

  const pathBIntercepted = await pathA.click(pathA.checkoutBtn);
  assert.equal(pathBIntercepted, true);
  assert.ok(pathA.getNavigatedUrl().startsWith('/zh-jp/checkout?'));
  const navParams = new URLSearchParams(pathA.getNavigatedUrl().split('?')[1]);
  assert.equal(navParams.get('skip_shop_pay'), 'true');
  assert.equal(navParams.get('checkout[shipping_address][country]'), 'JP');
  assert.equal(navParams.get('checkout[shipping_address][address2]'), 'さくらマンション808');

  // User clears and collapses -> checkout is no longer intercepted (falls back to default Shop Pay)
  await pathA.click(pathA.clearBtn);
  assert.equal(pathA.widget.dataset.addrState, 'empty');
  assert.equal(pathA.linkage.hidden, true);
  await pathA.click(pathA.collapseBtn);
  assert.equal(pathA.widget.dataset.addrState, 'collapsed');
  assert.equal(await pathA.click(pathA.checkoutBtn), false);

  // Path D: Logged-in store customer with default_address
  const pathD = await runScenario({ hasSavedAddr: true });
  assert.equal(pathD.widget.dataset.addrState, 'saved');
  assert.equal(pathD.savedView.hidden, false);
  assert.equal(pathD.mainView.hidden, true);
  assert.equal(await pathD.click(pathD.checkoutBtn), false, 'Path D1 default address does not intercept');

  await pathD.click(pathD.useOtherBtn);
  assert.equal(pathD.widget.dataset.addrState, 'empty');
  pathD.rawInput.value = '〒150-0001 東京都渋谷区神宮前1-2-3 李华 090-1234-5678';
  pathD.listeners.paste({ target: pathD.rawInput });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(pathD.widget.dataset.addrState, 'ready');
  assert.equal(pathD.caveat.hidden, false, 'Path D2 shows honest logged-in caveat');

  await pathD.click(pathD.useSavedBtn);
  assert.equal(pathD.widget.dataset.addrState, 'saved');
  assert.equal(pathD.linkage.hidden, true);
});

test('Liquid render: cart drawer deduplicates visible kit property while preserving checkout attribution, count, currency, and ¥8,800 shipping bar', async () => {
  const { Liquid } = require('liquidjs');
  const zh = JSON.parse(fs.readFileSync('locales/zh-CN.json', 'utf8').replace(/^\/\*[\s\S]*?\*\/\s*/, ''));
  const settingsData = JSON.parse(fs.readFileSync('config/settings_data.json', 'utf8').replace(/^\/\*[\s\S]*?\*\/\s*/, ''));
  assert.equal(settingsData.current.yarn_free_shipping_threshold, 8800);

  const ctx = {
    settings: {
      yarn_free_shipping_threshold: 8800,
      currency_code_enabled: true,
      cart_color_scheme: 'scheme-1',
      show_vendor: false,
      show_cart_note: false,
    },
    routes: { cart_url: '/zh-jp/cart', all_products_collection_url: '/zh-jp/collections/all' },
    customer: null,
    shop: {
      shipping_policy: { body: 'policy', url: '/policies/shipping-policy' },
      metaobjects: {
        knit_kit: {
          'yukichan-scarf': {
            title: { value: '雪宝 | 蓬松渐变围巾材料包' },
            system: { url: '/zh-jp/pages/kits/yukichan-scarf' },
          },
        },
      },
    },
    cart: {
      item_count: 4,
      total_price: 560000,
      taxes_included: true,
      duties_included: false,
      cart_level_discount_applications: [],
      items: [
        {
          index: 0,
          key: 'k1',
          url: '/products/yuki',
          image: { alt: 'yuki', aspect_ratio: 1 },
          original_price: 140000,
          final_price: 140000,
          original_line_price: 280000,
          final_line_price: 280000,
          quantity: 2,
          variant_id: 101,
          variant: { id: 101, available: true, quantity_rule: { increment: 1, min: 1, max: null }, quantity_price_breaks: [] },
          product: { id: 1, title: '【38%羊毛】雪ちゃん', type: '毛线', has_only_default_variant: false, metafields: {} },
          options_with_values: [{ name: '色号', value: '63' }],
          properties: { _kit: 'yukichan-scarf', 材料包: '雪宝 | 蓬松渐变围巾材料包', 备注: '礼袋' },
          line_level_discount_allocations: [],
          parent_relationship: { parent: null },
        },
      ],
    },
    collections: {},
  };

  const engine = new Liquid({ root: ['snippets', 'sections'], extname: '.liquid', globals: ctx });
  engine.registerTag('paginate', {
    parse(tagToken, remainTokens) {
      this.tpls = [];
      const stream = this.liquid.parser.parseStream(remainTokens);
      stream.on('tag:endpaginate', () => stream.stop());
      stream.on('template', (tpl) => this.tpls.push(tpl));
      stream.start();
    },
    *render(renderCtx, emitter) {
      yield this.liquid.renderer.renderTemplates(this.tpls, renderCtx, emitter);
    },
  });
  engine.registerFilter('item_count_for_variant', () => 2);
  engine.registerFilter('asset_url', (v) => `/assets/${v}`);
  engine.registerFilter('stylesheet_tag', (v) => `<link rel="stylesheet" href="${v}">`);
  engine.registerFilter('inline_asset_content', (v) => `<svg data-icon="${v}"></svg>`);
  engine.registerFilter('image_url', (v) => v || '/img.jpg');
  engine.registerFilter('image_tag', (v) => `<img src="${v}">`);
  engine.registerFilter('money', (v) => `¥${Math.round(Number(v) / 100).toLocaleString('en-US')}`);
  engine.registerFilter('money_with_currency', (v) => `¥${Math.round(Number(v) / 100).toLocaleString('en-US')} JPY`);
  engine.registerFilter('standard_event_data', () => '{}');
  engine.registerFilter('t', function (key, ...args) {
    let val = key.split('.').reduce((acc, part) => (acc && acc[part] !== undefined ? acc[part] : undefined), zh);
    const params = Object.fromEntries(args.filter(Array.isArray));
    if (val && typeof val === 'object') {
      val = Number(params.count) === 1 && val.one ? val.one : (val.other || '');
    }
    let out = String(val || key);
    for (const [k, v] of Object.entries(params)) {
      out = out.replace(new RegExp(`\\{\\{\\s*${k}\\s*\\}\\}`, 'g'), String(v));
    }
    return out;
  });

  const html = await engine.renderFile('cart-drawer', ctx);
  assert.match(html, /再买 ¥3,200 即可免运费/, 'shows ¥8,800 free shipping progress');
  assert.match(html, /本州・四国・九州订单含税满 ¥8,800 免运费/, 'states regional condition accurately');
  assert.match(html, /预计总额 · 4 件商品/, 'shows item count in totals');
  assert.match(html, /¥5,600 JPY/, 'shows currency code when currency_code_enabled is true');
  assert.match(html, /来自材料包：雪宝 \| 蓬松渐变围巾材料包/, 'renders clickable kit link');
  assert.doesNotMatch(html, /<dt>材料包:<\/dt>/, 'deduplicates visible kit property inside cart drawer');
  assert.match(html, /<dt>备注:<\/dt>/, 'preserves unrelated visible custom properties');
  assert.match(html, /data-addr-state="collapsed"/, 'defaults address card to collapsed single row');
});

test('non-/cart pages lazy-load yarn-address-paste.js on drawer open or idle when saved address exists', () => {
  const vm = require('node:vm');
  const drawerLiquid = fs.readFileSync('snippets/cart-drawer.liquid', 'utf8');
  const footerLiquid = fs.readFileSync('sections/main-cart-footer.liquid', 'utf8');
  const cartDrawerJs = fs.readFileSync('assets/cart-drawer.js', 'utf8');

  assert.doesNotMatch(drawerLiquid, /<script[^>]*yarn-address-paste\.js/);
  assert.match(drawerLiquid, /data-address-paste-src="\{\{ 'yarn-address-paste\.js' \| asset_url \}\}"/);
  assert.match(footerLiquid, /<script src="\{\{ 'yarn-address-paste\.js' \| asset_url \}\}" defer="defer"><\/script>/);

  function loadCartDrawer({ storedAddress = null } = {}) {
    const defined = new Map();
    const appendedScripts = [];
    const idleQueue = [];
    const classes = new Set();
    class FakeElement {
      constructor() {
        this.dataset = { addressPasteSrc: '/assets/yarn-address-paste.js' };
        this.classList = {
          add: (...n) => n.forEach((c) => classes.add(c)),
          remove: (...n) => n.forEach((c) => classes.delete(c)),
          toggle: (c, f) => (f ? classes.add(c) : classes.delete(c)),
          contains: (c) => classes.has(c),
        };
      }
      addEventListener() {}
      querySelector() { return null; }
      contains() { return false; }
    }
    class FakeCartItems {}
    const storage = new Map();
    if (storedAddress) storage.set('yarn_jp_addr_paste_v2', storedAddress);

    const sandbox = {
      HTMLElement: FakeElement,
      CartItems: FakeCartItems,
      customElements: { define: (n, c) => defined.set(n, c) },
      setTimeout: (fn) => { fn(); return 1; },
      clearTimeout() {},
      trapFocus() {},
      removeTrapFocus() {},
      onKeyUpEscape() {},
      window: {
        sessionStorage: { getItem: (k) => (storage.has(k) ? storage.get(k) : null) },
        requestIdleCallback: (fn) => { idleQueue.push(fn); return idleQueue.length; },
        matchMedia: () => ({ matches: true }),
        requestAnimationFrame: (fn) => { fn(); return 1; },
        cancelAnimationFrame() {},
        addEventListener() {},
      },
      document: {
        body: { classList: { add() {}, remove() {} } },
        head: { appendChild: (s) => { appendedScripts.push(s); return s; } },
        querySelector: () => null,
        getElementById: () => null,
        createElement: (tag) => {
          const listeners = new Map();
          return {
            tagName: tag.toUpperCase(),
            dataset: {},
            src: '',
            async: false,
            addEventListener: (t, fn) => listeners.set(t, fn),
            dispatchError: () => listeners.get('error')?.(),
            remove() {
              const i = appendedScripts.indexOf(this);
              if (i !== -1) appendedScripts.splice(i, 1);
            },
          };
        },
      },
    };
    vm.runInNewContext(cartDrawerJs, sandbox, { filename: 'assets/cart-drawer.js' });
    const CartDrawer = defined.get('cart-drawer');
    const drawer = new CartDrawer();
    return { drawer, classes, appendedScripts, idleQueue, sandbox };
  }

  // 1. Fresh visitor with empty sessionStorage: 0 scripts on construct, loads once on non-empty open(), retries after error
  const fresh = loadCartDrawer();
  assert.equal(fresh.appendedScripts.length, 0);
  assert.equal(fresh.idleQueue.length, 0);
  fresh.drawer.open();
  assert.equal(fresh.appendedScripts.length, 1);
  assert.equal(fresh.appendedScripts[0].src, '/assets/yarn-address-paste.js');
  fresh.classes.delete('active');
  fresh.drawer.open();
  assert.equal(fresh.appendedScripts.length, 1, 'never injects duplicate script');
  fresh.appendedScripts[0].dispatchError();
  assert.equal(fresh.appendedScripts.length, 0);
  fresh.classes.delete('active');
  fresh.drawer.open();
  assert.equal(fresh.appendedScripts.length, 1, 'retries injection after load error');

  // 2. Returning visitor with saved address in sessionStorage: preloads on requestIdleCallback
  const returning = loadCartDrawer({ storedAddress: '{"token":"t1","address":{"zip":"150-0001"}}' });
  assert.equal(returning.appendedScripts.length, 0);
  assert.equal(returning.idleQueue.length, 1);
  returning.idleQueue[0]();
  assert.equal(returning.appendedScripts.length, 1);
  assert.equal(returning.appendedScripts[0].src, '/assets/yarn-address-paste.js');
});

test('iOS Paste guidance visibility and coarse-pointer denied-paste / clear never force-focus keyboard', async () => {
  const vm = require('node:vm');
  const scriptSrc = fs.readFileSync('assets/yarn-address-paste.js', 'utf8');

  for (const file of ['locales/ja.json', 'locales/zh-CN.json', 'locales/en.default.json']) {
    const raw = fs.readFileSync(file, 'utf8');
    assert.match(raw, /"addr_ios_paste_note":\s*"[^"]+"/, `${file} must define addr_ios_paste_note`);
  }

  function createEnv({ userAgent, coarse }) {
    const listeners = {};
    const makeEl = (attrs = {}) => ({
      dataset: { ...(attrs.dataset || {}) },
      hidden: Boolean(attrs.hidden),
      value: '',
      textContent: '',
      focused: false,
      scrolled: false,
      attributes: {},
      setAttribute(k, v) { this.attributes[k] = String(v); },
      focus() { this.focused = true; },
      scrollIntoView() { this.scrolled = true; },
      closest(sel) { return attrs.closest?.[sel] || null; },
    });

    const widget = makeEl({
      dataset: {
        yarnAddrPaste: 'drawer',
        addrState: 'collapsed',
        hasSavedAddr: '0',
        msgClipboardDenied: 'denied-msg',
      },
    });
    const rawInput = makeEl({ closest: { '[data-yarn-addr-paste]': widget } });
    const statusEl = makeEl();
    const iosNoteEl = makeEl({ hidden: true });
    const expandBtn = makeEl({ closest: { '[data-yarn-addr-paste]': widget } });
    const pasteBtn = makeEl({ closest: { '[data-yarn-addr-paste]': widget } });
    const clearBtn = makeEl({ closest: { '[data-yarn-addr-paste]': widget } });
    expandBtn.closest = (s) => (s === '[data-addr-expand]' ? expandBtn : s === '[data-yarn-addr-paste]' ? widget : null);
    pasteBtn.closest = (s) => (s === '[data-addr-paste-btn]' ? pasteBtn : s === '[data-yarn-addr-paste]' ? widget : null);
    clearBtn.closest = (s) => (s === '[data-addr-clear]' ? clearBtn : s === '[data-yarn-addr-paste]' ? widget : null);

    const map = {
      '[data-addr-input]': rawInput,
      '[data-addr-status]': statusEl,
      '[data-addr-ios-note]': iosNoteEl,
      '[data-addr-expand]': expandBtn,
    };
    widget.querySelector = (sel) => map[sel] || null;

    const sandbox = {
      console,
      URL,
      URLSearchParams,
      setTimeout,
      clearTimeout,
      fetch: async () => ({ ok: true, json: async () => ({ token: 'tok-ios' }) }),
      sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
      navigator: {
        userAgent,
        platform: 'iPhone',
        maxTouchPoints: coarse ? 5 : 0,
        clipboard: { readText: async () => { throw new Error('denied'); } },
      },
      window: {
        matchMedia: (q) => ({ matches: coarse && q === '(pointer: coarse)' }),
        addEventListener() {},
        routes: { cart_url: '/cart' },
      },
      document: {
        readyState: 'complete',
        activeElement: null,
        querySelector: () => null,
        querySelectorAll: (sel) => (sel === '[data-yarn-addr-paste]' ? [widget] : []),
        addEventListener: (t, fn) => { (listeners[t] ||= []).push(fn); },
      },
    };
    sandbox.self = sandbox.window;
    vm.runInNewContext(scriptSrc, sandbox, { filename: 'assets/yarn-address-paste.js' });
    const click = async (target) => {
      for (const fn of listeners.click || []) await fn({ target });
    };
    return { widget, rawInput, statusEl, iosNoteEl, expandBtn, pasteBtn, clearBtn, click };
  }

  // iOS touch device: shows iOS Paste note in empty state, denied clipboard & clear do NOT force-focus textarea
  const ios = createEnv({
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15',
    coarse: true,
  });
  await ios.click(ios.expandBtn);
  assert.equal(ios.iosNoteEl.hidden, false, 'iOS note should be visible when expanded on iOS');
  assert.equal(ios.rawInput.focused, false, 'expand on touch should not force-focus textarea');

  await ios.click(ios.pasteBtn);
  assert.equal(ios.rawInput.focused, false, 'denied clipboard on touch must not force-open iOS keyboard');
  assert.equal(ios.statusEl.textContent, 'denied-msg');

  await ios.click(ios.clearBtn);
  assert.equal(ios.rawInput.focused, false, 'clear on touch must not force-open iOS keyboard');
  assert.equal(ios.widget.scrolled, true);

  // Desktop non-iOS: keeps iOS note hidden, denied clipboard focuses textarea
  const desktop = createEnv({
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
    coarse: false,
  });
  await desktop.click(desktop.expandBtn);
  assert.equal(desktop.iosNoteEl.hidden, true, 'iOS note must stay hidden on desktop');
  desktop.rawInput.focused = false;
  await desktop.click(desktop.pasteBtn);
  assert.equal(desktop.rawInput.focused, true, 'denied clipboard on desktop should still focus textarea');
});

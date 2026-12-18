// Unified card actions: one-click add-to-cart for single-variant products and single-colorway kits,
// in-page Quick-Add sheet (<dialog>) for multi-variant products and multi-colorway kits,
// plus favorite heart pop & flying dot animations. Favorite state itself stays with yarn-favorites.js.
(function () {
  const ADDED_MS = 2400;
  const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let live;
  let cartRenderVersion = 0;
  const productCache = new Map();

  function announce(message) {
    if (!message) return;
    if (!live) {
      live = document.createElement('p');
      live.className = 'visually-hidden';
      live.setAttribute('role', 'status');
      document.body.appendChild(live);
    }
    live.textContent = '';
    requestAnimationFrame(() => { live.textContent = message; });
  }

  function rootBase() {
    const root = window.Shopify?.routes?.root || '/';
    return root.endsWith('/') ? root : `${root}/`;
  }

  function formatMoney(cents, template) {
    const n = Number(cents || 0);
    const amountNoDecimals = Math.round(n / 100).toLocaleString('en-US');
    const amountFixed = (n / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const fmt = template || '¥{{amount_no_decimals}}';
    return fmt
      .replace(/\{\{\s*amount_no_decimals_with_comma_separator\s*\}\}/g, amountNoDecimals)
      .replace(/\{\{\s*amount_no_decimals\s*\}\}/g, amountNoDecimals)
      .replace(/\{\{\s*amount_with_comma_separator\s*\}\}/g, amountFixed)
      .replace(/\{\{\s*amount\s*\}\}/g, amountFixed);
  }

  function sectionInner(html, selector) {
    return new DOMParser().parseFromString(html, 'text/html').querySelector(selector)?.innerHTML;
  }

  // Refresh the header bubble and the drawer contents the way Rise does, without opening the drawer.
  function renderCart(sections, version) {
    if (version !== undefined && version !== cartRenderVersion) return document.getElementById('cart-icon-bubble');
    const bubble = document.getElementById('cart-icon-bubble');
    const bubbleHtml = sections?.['cart-icon-bubble'] && sectionInner(sections['cart-icon-bubble'], '.shopify-section');
    if (bubble && bubbleHtml) bubble.innerHTML = bubbleHtml;
    const drawer = document.querySelector('cart-drawer');
    const drawerHtml = sections?.['cart-drawer'] && sectionInner(sections['cart-drawer'], '#CartDrawer');
    const drawerTarget = document.getElementById('CartDrawer');
    if (drawer && drawerTarget && drawerHtml) {
      const itemsEl = drawerTarget.querySelector('cart-drawer-items');
      const prevScroll = itemsEl ? itemsEl.scrollTop : 0;
      drawerTarget.innerHTML = drawerHtml;
      drawer.classList.remove('is-empty');
      drawer.querySelector('.drawer__inner')?.classList.remove('is-empty');
      drawer.querySelector('#CartDrawer-Overlay')?.addEventListener('click', () => drawer.close());
      const nextItems = drawerTarget.querySelector('cart-drawer-items');
      if (nextItems && prevScroll) nextItems.scrollTop = prevScroll;
    }
    return bubble;
  }

  function bump(bubble) {
    if (!bubble) return;
    clearTimeout(bubble._yxBumpTimer);
    bubble.classList.remove('is-bumping');
    void bubble.offsetWidth;
    bubble.classList.add('is-bumping');
    bubble._yxBumpTimer = setTimeout(() => bubble.classList.remove('is-bumping'), 600);
  }

  function popHeart(heart, saved = true) {
    if (!heart || !heart.classList.contains('yx-card-fav')) return;
    clearTimeout(heart._yxPopTimer);
    heart.classList.remove('is-popping', 'is-unpopping');
    void heart.offsetWidth;
    const cls = saved ? 'is-popping' : 'is-unpopping';
    heart.classList.add(cls);
    heart._yxPopTimer = setTimeout(() => heart.classList.remove(cls), saved ? 620 : 320);
    if (saved) burstSparks(heart, 6);
  }

  // Tactile radial micro-sparks around the button so feedback is immediately visible right where the user tapped (mobile & desktop).
  function burstSparks(from, count = 6, measuredRect = null) {
    if (reduceMotion() || (!measuredRect && (!from || !from.getClientRects().length))) return;
    const rect = measuredRect || from.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const frag = document.createDocumentFragment();
    const specs = [];
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count - Math.PI / 2;
      const dist = 22 + (i % 2) * 7;
      const dx = Math.cos(angle) * dist;
      const dy = Math.sin(angle) * dist;
      const spark = document.createElement('span');
      spark.className = i % 2 === 0 ? 'yx-action-spark' : 'yx-action-spark yx-action-spark--warm';
      frag.appendChild(spark);
      specs.push({ spark, dx, dy });
    }
    document.body.appendChild(frag);
    specs.forEach(({ spark, dx, dy }) => {
      const anim = spark.animate([
        { transform: `translate(${cx}px, ${cy}px) scale(0.4)`, opacity: 1 },
        { transform: `translate(${cx + dx * 0.72}px, ${cy + dy * 0.72}px) scale(1.1)`, opacity: 0.95, offset: 0.45 },
        { transform: `translate(${cx + dx}px, ${cy + dy}px) scale(0)`, opacity: 0 },
      ], { duration: 500, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
      anim.finished.catch(() => {}).finally(() => spark.remove());
    });
  }

  // Rising "+1" / "+N" badge right above the cart button: zero width expansion on the photo, unmistakable confirmation.
  function floatDelta(from, count = 1, measuredRect = null) {
    if (reduceMotion() || (!measuredRect && (!from || !from.getClientRects().length))) return;
    const rect = measuredRect || from.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const top = rect.top - 4;
    const badge = document.createElement('span');
    badge.className = 'yx-action-float';
    badge.setAttribute('aria-hidden', 'true');
    badge.textContent = `+${Math.max(1, Number(count) || 1)}`;
    document.body.appendChild(badge);
    const anim = badge.animate([
      { transform: `translate(${cx}px, ${top}px) translate(-50%, 4px) scale(0.7)`, opacity: 0 },
      { transform: `translate(${cx}px, ${top - 14}px) translate(-50%, 0) scale(1.06)`, opacity: 1, offset: 0.25 },
      { transform: `translate(${cx}px, ${top - 30}px) translate(-50%, 0) scale(1)`, opacity: 1, offset: 0.65 },
      { transform: `translate(${cx}px, ${top - 42}px) translate(-50%, 0) scale(0.92)`, opacity: 0 },
    ], { duration: 780, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
    anim.finished.catch(() => {}).finally(() => badge.remove());
  }

  const HEART = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.2s-7.6-4.5-9.3-9.3C1.5 7.5 3.7 4.3 7.1 4.3c2.1 0 3.7 1.2 4.9 3 1.2-1.8 2.8-3 4.9-3 3.4 0 5.6 3.2 4.4 6.6-1.7 4.8-9.3 9.3-9.3 9.3z"/></svg>';

  // A yarn-coloured dot drops from the card button into the header cart icon (#175: a heart for favorites).
  function fly(from, to, kind = 'cart', fromRect = null, toRect = null) {
    const target = to?.querySelector('.svg-wrapper') || to;
    if (reduceMotion()) return Promise.resolve();
    const a = fromRect || (from && from.getClientRects().length ? from.getBoundingClientRect() : null);
    const b = toRect || (target && target.getClientRects().length ? target.getBoundingClientRect() : null);
    if (!a || !b) return Promise.resolve();
    if (b.bottom < 0 || b.top > window.innerHeight) return Promise.resolve();
    const x0 = a.left + a.width / 2; const y0 = a.top + a.height / 2;
    const x1 = b.left + b.width / 2; const y1 = b.top + b.height / 2;
    const peak = Math.min(y0, y1) - 80;
    const dot = document.createElement('span');
    dot.className = kind === 'heart' ? 'yx-cart-dot yx-cart-dot--heart' : 'yx-cart-dot';
    if (kind === 'heart') dot.innerHTML = HEART;
    document.body.appendChild(dot);
    const animation = dot.animate([
      { transform: `translate(${x0}px, ${y0}px) scale(1)`, opacity: 1 },
      { transform: `translate(${(x0 + x1) / 2}px, ${peak}px) scale(1.1)`, opacity: 1, offset: 0.45 },
      { transform: `translate(${x1}px, ${y1}px) scale(0.4)`, opacity: 0.6 },
    ], { duration: 720, easing: 'cubic-bezier(0.5, 0, 0.3, 1)' });
    return animation.finished.catch(() => {}).finally(() => dot.remove());
  }

  function formatQtyActionLabel(template, title, fallback) {
    if (!template) return fallback;
    const cleanTitle = (title || '').trim();
    if (cleanTitle) return template.replace(/__TITLE__/g, cleanTitle);
    return template
      .replace(/^__TITLE__の/, '')
      .replace(/\s*__TITLE__\s*的/, '')
      .replace(/\s+for\s+__TITLE__\s*$/i, '')
      .replace(/__TITLE__/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim() || fallback;
  }

  function optimizeThumbUrl(src, width = 240) {
    if (!src || typeof src !== 'string') return '';
    const isShopifyCdn = /(?:^https?:)?\/\/[^/]*(?:cdn\.shopify\.com\/s\/files\/|\/cdn\/shop\/)/i.test(src)
      || /^\/cdn\/shop\//i.test(src);
    if (!isShopifyCdn) return src;
    try {
      const hasProtocol = /^https?:/i.test(src);
      const isProtocolRelative = src.startsWith('//');
      const base = typeof window !== 'undefined' && window.location?.origin ? window.location.origin : 'https://hitoami.com';
      const parsed = new URL(isProtocolRelative ? `https:${src}` : src, base);
      parsed.searchParams.set('width', String(width));
      if (isProtocolRelative) return `//${parsed.host}${parsed.pathname}${parsed.search}${parsed.hash}`;
      if (!hasProtocol && src.startsWith('/')) return `${parsed.pathname}${parsed.search}${parsed.hash}`;
      return parsed.toString();
    } catch {
      if (/[?&]width=\d+/i.test(src)) return src.replace(/([?&])width=\d+/i, `$1width=${width}`);
      return `${src}${src.includes('?') ? '&' : '?'}width=${width}`;
    }
  }

  function findCardErrorAnchor(button) {
    const buyRow = button.closest?.('.yx-card-buy, .yx-catalog-card__buy');
    if (buyRow) return { target: buyRow, position: 'afterend' };
    const card = button.closest?.('.yx-product-card, .yx-project-pick');
    const body = card?.querySelector?.('.yx-product-card__body, .yx-project-pick__body');
    if (body) return { target: body, position: 'afterbegin' };
    if (card) return { target: card, position: 'beforeend' };
    return { target: button, position: 'afterend' };
  }

  function clearCardError(button) {
    if (!button) return;
    clearTimeout(button.yxErrorTimer);
    if (button._yxErrorEl) {
      button._yxErrorEl.remove();
      button._yxErrorEl = null;
    }
  }

  function showCardError(button, message, { persist = false } = {}) {
    clearCardError(button);
    if (!button || !message) return null;
    const el = document.createElement('p');
    el.className = 'yx-card-error';
    el.setAttribute('data-card-error-msg', '');
    el.textContent = message;
    const { target, position } = findCardErrorAnchor(button);
    target.insertAdjacentElement(position, el);
    button._yxErrorEl = el;
    if (!persist) {
      button.yxErrorTimer = setTimeout(() => clearCardError(button), 5500);
    }
    return el;
  }

  function markButtonAdded(button, sections, version, productVariantId, addedQty = 1) {
    if (!button) return;
    clearTimeout(button.yxTimer);
    clearCardError(button);
    // Batch all geometry reads before any DOM mutation to avoid consecutive forced reflows.
    const bubble = document.getElementById('cart-icon-bubble');
    const bubbleTarget = bubble?.querySelector('.svg-wrapper') || bubble;
    const buttonRect = button.getClientRects().length ? button.getBoundingClientRect() : null;
    const bubbleRect = bubbleTarget && bubbleTarget.getClientRects().length ? bubbleTarget.getBoundingClientRect() : null;

    button.dataset.state = 'added';
    announce(button.dataset.added);
    burstSparks(button, 5, buttonRect);
    floatDelta(button, addedQty, buttonRect);
    fly(button, bubble, 'cart', buttonRect, bubbleRect).then(() => bump(document.getElementById('cart-icon-bubble')));
    // Defer drawer innerHTML replacement to the next frame so micro-animations paint cleanly on frame 1.
    requestAnimationFrame(() => {
      renderCart(sections, version);
      if (typeof publish === 'function' && typeof PUB_SUB_EVENTS !== 'undefined') {
        publish(PUB_SUB_EVENTS.cartUpdate, { source: 'yarn-card', productVariantId, sections });
      }
    });
    button.yxTimer = setTimeout(() => { button.dataset.state = 'idle'; }, ADDED_MS);
  }

  function markButtonError(button, message, { uncertain = false } = {}) {
    if (!button) return;
    clearTimeout(button.yxTimer);
    const displayMsg = message || button.dataset.error || document.getElementById('YarnQuickAddDialog')?.dataset.cartErrorLabel || '';
    if (uncertain) {
      // Request outcome is unknown (5xx/timeout/network): visually dim & lock button until pageshow/reload to prevent double-add.
      button.dataset.state = 'uncertain';
      button.setAttribute('aria-disabled', 'true');
      if (displayMsg) button.setAttribute('title', displayMsg);
      showCardError(button, displayMsg, { persist: true });
      announce(displayMsg);
      return;
    }
    button.dataset.state = 'error';
    showCardError(button, displayMsg);
    announce(displayMsg);
    button.yxTimer = setTimeout(() => { button.dataset.state = 'idle'; }, 600);
  }

  // #175: the favorites page pairs the add button with a quantity stepper.
  function quantityFor(button) {
    const input = button.closest('[data-card-buy]')?.querySelector('[data-card-qty]');
    const value = Math.floor(Number(input?.value));
    return Number.isFinite(value) && value >= 1 ? Math.min(value, 99) : 1;
  }

  function step(control) {
    const input = control.closest('[data-card-buy]')?.querySelector('[data-card-qty]');
    if (!input) return;
    const next = Math.min(99, Math.max(1, (Math.floor(Number(input.value)) || 1) + Number(control.dataset.qtyStep)));
    input.value = String(next);
    syncSteppers(input);
  }

  function syncSteppers(input) {
    const value = Math.floor(Number(input.value)) || 1;
    input.closest('[data-card-buy]')?.querySelectorAll('[data-qty-step]').forEach((control) => {
      control.disabled = Number(control.dataset.qtyStep) < 0 ? value <= 1 : value >= 99;
    });
  }

  const CART_TIMEOUT_MS = 15000;

  async function postCartAdd(items) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), CART_TIMEOUT_MS);
    try {
      const response = await fetch(`${rootBase()}cart/add.js`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          items,
          sections: 'cart-drawer,cart-icon-bubble',
          sections_url: window.location.pathname,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const isServerErr = response.status >= 500;
        const err = new Error(isServerErr ? '' : (data.description || data.message || ''));
        err.status = response.status;
        err.uncertain = isServerErr;
        throw err;
      }
      return data;
    } catch (error) {
      if (error && typeof error.uncertain === 'boolean') throw error;
      // Leave message empty on abort/network error so callers show localized storefront copy, never raw English browser errors.
      const err = new Error('');
      err.uncertain = true;
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  // Preflight stock check for knit_kit batch adds (mirrors yarn-kit-buy.js to prevent silent short-adds).
  async function checkKitStock(rawItems, limitTemplate) {
    const cartRes = await fetch(`${rootBase()}cart.js`, { headers: { Accept: 'application/json' } }).catch(() => null);
    if (!cartRes || !cartRes.ok) return null;
    const cartData = await cartRes.json().catch(() => null);
    if (!cartData || !Array.isArray(cartData.items)) return null;

    const inCartById = new Map();
    for (const line of cartData.items) {
      const vid = Number(line.variant_id || line.id);
      if (!vid) continue;
      inCartById.set(vid, (inCartById.get(vid) || 0) + Number(line.quantity || 0));
    }
    const needById = new Map();
    for (const item of rawItems) {
      const vid = Number(item.id);
      const prev = needById.get(vid) || { qty: 0, max: item.max, name: item.name || '' };
      prev.qty += Number(item.quantity || 0);
      needById.set(vid, prev);
    }
    for (const [vid, info] of needById.entries()) {
      if (typeof info.max === 'number' && info.max >= 0) {
        const inCart = inCartById.get(vid) || 0;
        if (inCart + info.qty > info.max) {
          return (limitTemplate || '')
            .replace('[name]', info.name)
            .replace('[in_cart]', String(inCart))
            .replace('[need]', String(info.qty));
        }
      }
    }
    return null;
  }

  function parseJsonSafe(raw) {
    try {
      const parsed = JSON.parse(raw || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  async function addSingleProduct(button) {
    if (button.dataset.state === 'loading' || button.dataset.state === 'added' || button.dataset.state === 'uncertain') return;
    clearTimeout(button.yxTimer);
    clearCardError(button);
    button.dataset.state = 'loading';
    button.setAttribute('aria-busy', 'true');
    const version = ++cartRenderVersion;
    try {
      const qty = quantityFor(button);
      const data = await postCartAdd([{ id: Number(button.dataset.cardAdd), quantity: qty }]);
      markButtonAdded(button, data.sections, version, button.dataset.cardAdd, qty);
    } catch (error) {
      markButtonError(button, error.message, { uncertain: Boolean(error?.uncertain) });
    } finally {
      button.removeAttribute('aria-busy');
    }
  }

  async function addSingleKit(button) {
    if (button.dataset.state === 'loading' || button.dataset.state === 'added' || button.dataset.state === 'uncertain') return;
    const rawItems = parseJsonSafe(button.dataset.kitItems);
    if (!rawItems.length) return;
    const dialog = document.getElementById('YarnQuickAddDialog');
    const limitTemplate = dialog?.dataset.kitLimitTemplate || '';

    clearTimeout(button.yxTimer);
    clearCardError(button);
    button.dataset.state = 'loading';
    button.setAttribute('aria-busy', 'true');
    try {
      const limitErr = await checkKitStock(rawItems, limitTemplate);
      if (limitErr) throw new Error(limitErr);
      const kitHandle = button.dataset.kitHandle || '';
      const kitTitle = (button.dataset.kitTitle || '').trim();
      const kitPropLabel = (button.dataset.kitPropLabel || '').trim();
      const itemProperties = {};
      if (kitHandle) {
        itemProperties._kit = kitHandle;
        if (kitPropLabel && kitTitle) itemProperties[kitPropLabel] = kitTitle;
      }
      const items = rawItems.map((item) => ({
        id: Number(item.id),
        quantity: Number(item.quantity),
        properties: itemProperties,
      }));
      const version = ++cartRenderVersion;
      const data = await postCartAdd(items);
      const totalQty = items.reduce((sum, item) => sum + item.quantity, 0);
      markButtonAdded(button, data.sections, version, kitHandle, totalQty);
    } catch (error) {
      markButtonError(button, error.message, { uncertain: Boolean(error?.uncertain) });
    } finally {
      button.removeAttribute('aria-busy');
    }
  }

  // ---- Shared Quick-Add Sheet (<dialog id="YarnQuickAddDialog">) ----
  // Keep fold thresholds aligned with snippets/product-variant-picker.liquid (guarded by tests/audit-quick-add.test.cjs).
  const SWATCH_FOLD_LIMIT = 20;
  const SWATCH_FOLD_OOS_LIMIT = 10;

  const quickAdd = {
    trigger: null,
    controller: null,
    mode: null,
    product: null,
    selectedOptions: [],
    selectedVariant: null,
    qty: 1,
    kitHandle: '',
    kitTitle: '',
    kitPropLabel: '',
    colorways: [],
    selectedCwIndex: 0,
    submitting: false,
    uncertain: false,
    submitSeq: 0,
    renderedKey: '',
    productRefs: null,
    kitRefs: null,
  };

  function qaEls() {
    const dialog = document.getElementById('YarnQuickAddDialog');
    if (!dialog) return null;
    return {
      dialog,
      thumb: dialog.querySelector('[data-qa-thumb]'),
      title: dialog.querySelector('[data-qa-title]'),
      price: dialog.querySelector('[data-qa-price]'),
      was: dialog.querySelector('[data-qa-was]'),
      body: dialog.querySelector('[data-qa-body]'),
      note: dialog.querySelector('[data-qa-note]'),
      error: dialog.querySelector('[data-qa-error]'),
      qtyWrap: dialog.querySelector('[data-qa-qty]'),
      qtyDec: dialog.querySelector('[data-qa-qty-dec]'),
      qtyInput: dialog.querySelector('[data-qa-qty-input]'),
      qtyInc: dialog.querySelector('[data-qa-qty-inc]'),
      submit: dialog.querySelector('[data-qa-submit]'),
      submitLabel: dialog.querySelector('[data-qa-submit-label]'),
      submitTotal: dialog.querySelector('[data-qa-submit-total]'),
      details: dialog.querySelector('[data-qa-details]'),
      caretTpl: dialog.querySelector('[data-qa-caret-tpl]'),
    };
  }

  function qaSetError(els, msg) {
    if (!els?.error) return;
    els.error.textContent = msg || '';
    els.error.hidden = !msg;
  }

  function qaSyncStepper(els, { visible, disabled, title = '' }) {
    if (!els?.qtyWrap) return;
    els.qtyWrap.hidden = !visible;
    if (!visible) {
      els.qtyWrap.inert = false;
      if (els.qtyDec) els.qtyDec.disabled = true;
      if (els.qtyInc) els.qtyInc.disabled = true;
      if (els.qtyInput) els.qtyInput.disabled = true;
      return;
    }
    const locked = Boolean(disabled || quickAdd.submitting);
    els.qtyWrap.inert = Boolean(quickAdd.submitting);
    if (els.qtyDec) {
      els.qtyDec.setAttribute('aria-label', formatQtyActionLabel(els.dialog.dataset.qtyDec, title, '-'));
      els.qtyDec.disabled = locked || quickAdd.qty <= 1;
    }
    if (els.qtyInc) {
      els.qtyInc.setAttribute('aria-label', formatQtyActionLabel(els.dialog.dataset.qtyInc, title, '+'));
      els.qtyInc.disabled = locked || quickAdd.qty >= 99;
    }
    if (els.qtyInput) {
      els.qtyInput.disabled = locked;
      if (els.qtyInput.value !== String(quickAdd.qty)) els.qtyInput.value = String(quickAdd.qty);
    }
  }

  function qaSetSubmitText(els, label, total = '') {
    if (!els?.submitLabel) return;
    if (els.submitTotal) {
      els.submitLabel.textContent = label || '';
      els.submitTotal.textContent = total ? ` · ${total}` : '';
      els.submitTotal.hidden = !total;
    } else {
      els.submitLabel.textContent = total ? `${label} · ${total}` : (label || '');
    }
  }

  function qaClose() {
    const els = qaEls();
    quickAdd.submitSeq += 1;
    quickAdd.controller?.abort();
    quickAdd.controller = null;
    quickAdd.submitting = false;
    quickAdd.uncertain = false;
    quickAdd.renderedKey = '';
    quickAdd.productRefs = null;
    quickAdd.kitRefs = null;
    if (els?.body) els.body.inert = false;
    if (els?.qtyWrap) els.qtyWrap.inert = false;
    if (els?.dialog.open) els.dialog.close();
  }

  function qaSetThumb(els, src, alt) {
    if (!els?.thumb) return;
    if (!src) {
      els.thumb.innerHTML = '';
      els.thumb.hidden = true;
      return;
    }
    let img = els.thumb.querySelector('img');
    if (!img) {
      img = document.createElement('img');
      img.width = 80;
      img.height = 80;
      img.loading = 'eager';
      img.decoding = 'async';
      els.thumb.appendChild(img);
    }
    img.src = optimizeThumbUrl(src, 240);
    img.alt = alt || '';
    els.thumb.hidden = false;
  }

  function qaOpenDialog(els, { title, url, image, price, was, showQty = false }) {
    quickAdd.uncertain = false;
    quickAdd.renderedKey = '';
    quickAdd.productRefs = null;
    quickAdd.kitRefs = null;
    if (els.body) {
      els.body.inert = false;
      els.body.scrollTop = 0;
    }
    if (els.title) els.title.textContent = title || '';
    if (els.details) {
      els.details.href = url || '#';
      els.details.hidden = !url;
    }
    qaSetThumb(els, image, title);
    if (els.price) els.price.textContent = price || '';
    if (els.was) {
      els.was.textContent = was || '';
      els.was.hidden = !was;
    }
    if (els.note) { els.note.textContent = ''; els.note.hidden = true; }
    qaSetError(els, '');
    qaSyncStepper(els, { visible: showQty, disabled: true, title });
    qaSetSubmitText(els, els.dialog.dataset.addLabel || '');
    if (els.submit) els.submit.disabled = true;
    if (!els.dialog.open) {
      els.dialog.showModal();
      window.YarnScrollLock?.lock('quick-add');
    }
  }

  function resolveVariant(product, options) {
    return (product.variants || []).find((v) =>
      options.every((val, idx) => v[`option${idx + 1}`] === val)
    ) || null;
  }

  function isOptionValueAvailable(product, optIndex, value, currentOptions) {
    return (product.variants || []).some((v) => {
      if (!v.available) return false;
      if (v[`option${optIndex + 1}`] !== value) return false;
      for (let i = 0; i < optIndex; i++) {
        if (currentOptions[i] && v[`option${i + 1}`] !== currentOptions[i]) return false;
      }
      return true;
    });
  }

  function isOptionValueAnyAvailable(product, optIndex, value) {
    return (product.variants || []).some((v) => v.available && v[`option${optIndex + 1}`] === value);
  }

  function findOptionVariantImage(product, optIndex, value) {
    const variants = product.variants || [];
    const match = variants.find((v) => v[`option${optIndex + 1}`] === value && v.featured_image?.src);
    return match?.featured_image?.src || '';
  }

  function parseQuickAddSectionHtml(html) {
    if (!html || typeof html !== 'string' || typeof DOMParser !== 'function') return null;
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const jsonEl = doc.querySelector('[data-qa-product-json]');
    if (!jsonEl || !jsonEl.textContent) return null;
    let data;
    try {
      data = JSON.parse(jsonEl.textContent);
    } catch {
      return null;
    }
    if (!data || !Array.isArray(data.variants)) return null;
    const metaByPos = new Map();
    doc.querySelectorAll('[data-qa-opt-meta]').forEach((el) => {
      const pos = Number(el.getAttribute('data-qa-opt-meta') || 0);
      if (!pos) return;
      metaByPos.set(pos, {
        label: el.getAttribute('data-opt-label') || '',
        expandLabel: el.getAttribute('data-expand-label') || '',
        collapseLabel: el.getAttribute('data-collapse-label') || '',
        oosLabel: el.getAttribute('data-oos-label') || '',
      });
    });
    const options = Array.isArray(data.options)
      ? data.options.map((opt, idx) => {
        const meta = metaByPos.get(Number(opt.position || idx + 1)) || {};
        return {
          ...opt,
          name: meta.label || opt.raw_name || opt.name || '',
          expandLabel: meta.expandLabel || '',
          collapseLabel: meta.collapseLabel || '',
          oosLabel: meta.oosLabel || '',
        };
      })
      : [];
    return { ...data, options, _qaRich: true };
  }

  async function fetchQuickAddProduct(handle, signal) {
    const encoded = encodeURIComponent(handle);
    const sectionUrl = `${rootBase()}products/${encoded}?section_id=yarn-quick-add-data`;
    const sectionRes = await fetch(sectionUrl, {
      headers: { Accept: 'text/html' },
      signal,
    });
    let allowFallback = false;
    if (sectionRes.ok) {
      if (typeof sectionRes.text === 'function') {
        const parsed = parseQuickAddSectionHtml(await sectionRes.text());
        if (parsed) return parsed;
      }
      allowFallback = true;
    } else if (sectionRes.status === 404) {
      allowFallback = true;
    }
    if (!allowFallback) throw new Error('load_failed');

    const jsRes = await fetch(`${rootBase()}products/${encoded}.js`, {
      headers: { Accept: 'application/json' },
      signal,
    });
    if (!jsRes.ok) throw new Error('load_failed');
    const product = await jsRes.json();
    return { ...product, _qaRich: false };
  }

  function qaCreateCaret(els, extraClass) {
    const wrap = document.createElement('span');
    wrap.className = `svg-wrapper ${extraClass}`;
    wrap.setAttribute('aria-hidden', 'true');
    if (els.caretTpl && els.caretTpl.innerHTML) {
      wrap.innerHTML = els.caretTpl.innerHTML;
    } else {
      wrap.innerHTML = '<svg viewBox="0 0 10 6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M1 1l4 4 4-4"/></svg>';
    }
    return wrap;
  }

  function scrollBodyToEl(body, targetEl, stickyLabel) {
    if (!body || !targetEl || typeof body.getBoundingClientRect !== 'function' || typeof targetEl.getBoundingClientRect !== 'function') return;
    const bodyRect = body.getBoundingClientRect();
    const targetRect = targetEl.getBoundingClientRect();
    if (!bodyRect || !targetRect) return;
    const stickyHeight = stickyLabel && typeof stickyLabel.getBoundingClientRect === 'function'
      ? (stickyLabel.getBoundingClientRect().height || 0)
      : 0;
    const relTop = targetRect.top - bodyRect.top + body.scrollTop;
    const nextTop = Math.max(0, relTop - stickyHeight - 8);
    if (targetRect.top < bodyRect.top + stickyHeight || targetRect.bottom > bodyRect.bottom) {
      body.scrollTop = nextTop;
    }
  }

  function buildQuickAddProductDom(els, product) {
    els.body.innerHTML = '';
    const optionColon = els.dialog.dataset.optionColon ?? ': ';
    const unavailSrText = els.dialog.dataset.variantUnavailableLabel || els.dialog.dataset.soldOutLabel || '';
    const options = Array.isArray(product.options) ? product.options : [];
    const isRich = Boolean(product._qaRich);
    const optionGroups = [];
    let initialScrollTarget = null;

    options.forEach((opt, optIdx) => {
      const optName = typeof opt === 'string' ? opt : (opt.name || opt.raw_name || '');
      const rawValues = Array.isArray(opt.values)
        ? opt.values
        : [...new Set((product.variants || []).map((v) => v[`option${optIdx + 1}`]).filter(Boolean))];
      const values = rawValues.map((item) => (typeof item === 'string' ? { value: item } : item));
      if ((isRich && opt.hide_single) || values.length <= 1) return;

      const otherOptionsSingle = options.every((other, i) => {
        if (i === optIdx) return true;
        const otherVals = Array.isArray(other.values)
          ? other.values
          : [...new Set((product.variants || []).map((v) => v[`option${i + 1}`]).filter(Boolean))];
        return otherVals.length <= 1;
      });
      const isColor = isRich && Boolean(opt.is_color);
      const isSwatch = isRich && opt.picker_type === 'swatch';

      let colorGroupMode = 'none';
      let availValues = values;
      let oosValues = [];
      if (isRich && isColor && otherOptionsSingle) {
        availValues = [];
        oosValues = [];
        values.forEach((item) => {
          if (isOptionValueAnyAvailable(product, optIdx, item.value)) {
            availValues.push(item);
          } else {
            oosValues.push(item);
          }
        });
        if (availValues.length > 0 && oosValues.length > 0) {
          colorGroupMode = 'split';
        } else if (availValues.length === 0 && oosValues.length > 0) {
          colorGroupMode = 'all_unavailable';
        }
      }

      let foldLimit = 0;
      if (isRich && isColor && opt.expandLabel) {
        if (colorGroupMode === 'all_unavailable' && oosValues.length > SWATCH_FOLD_OOS_LIMIT) {
          foldLimit = SWATCH_FOLD_OOS_LIMIT;
        } else if (colorGroupMode === 'split' && availValues.length > SWATCH_FOLD_LIMIT) {
          foldLimit = SWATCH_FOLD_LIMIT;
        } else if (colorGroupMode === 'none' && values.length > SWATCH_FOLD_LIMIT) {
          foldLimit = SWATCH_FOLD_LIMIT;
        }
      }

      const mainValues = colorGroupMode === 'split' ? availValues : values;
      const initialVal = quickAdd.selectedOptions[optIdx] || '';
      const initialMainIdx = mainValues.findIndex((item) => item.value === initialVal);
      const selectedBeyondLimit = foldLimit > 0 && initialMainIdx >= foldLimit;
      const selectedIsOos = colorGroupMode === 'split' && oosValues.some((item) => item.value === initialVal);

      const group = document.createElement('fieldset');
      group.className = 'yx-quick-add__group';
      if (colorGroupMode === 'split') group.classList.add('yx-quick-add__group--split');
      if (colorGroupMode === 'all_unavailable') group.classList.add('yx-quick-add__group--all-out');

      const legend = document.createElement('legend');
      legend.className = 'visually-hidden';
      legend.textContent = optName;

      const label = document.createElement('p');
      label.className = 'yx-quick-add__label';
      label.setAttribute('aria-hidden', 'true');
      const nameSpan = document.createElement('span');
      nameSpan.textContent = `${optName}${optionColon}`;
      const valStrong = document.createElement('strong');
      label.append(nameSpan, valStrong);

      const listContainer = document.createElement('div');
      listContainer.className = isSwatch ? 'yx-quick-add__swatches' : 'yx-quick-add__pills';

      const radioName = `yx-qa-opt-${optIdx}`;
      const itemRefs = [];
      let itemSeq = 0;

      const makeOptionControl = (item, inOosGroup) => {
        const val = item.value;
        const inputId = `YarnQaOpt-${optIdx}-${itemSeq++}`;
        const input = document.createElement('input');
        input.type = 'radio';
        input.className = 'yx-quick-add__radio';
        input.id = inputId;
        input.name = radioName;
        input.value = val;

        const lbl = document.createElement('label');
        lbl.setAttribute('for', inputId);
        lbl.setAttribute('title', val);

        if (isSwatch) {
          lbl.className = 'yx-quick-add__swatch-label';
          const circle = document.createElement('span');
          circle.className = 'yx-quick-add__swatch-circle';
          const swatch = document.createElement('span');
          if (item.swatch_bg) {
            swatch.className = 'swatch';
            if (swatch.style?.setProperty) {
              swatch.style.setProperty('--swatch--background', item.swatch_bg);
              if (item.swatch_focal_point) {
                swatch.style.setProperty('--swatch-focal-point', item.swatch_focal_point);
              }
            }
          } else {
            swatch.className = 'swatch swatch--unavailable';
          }
          circle.appendChild(swatch);
          const valueText = document.createElement('span');
          valueText.className = 'yx-quick-add__swatch-value';
          valueText.textContent = val;
          lbl.append(circle, valueText);
        } else {
          lbl.className = 'yx-quick-add__pill';
          if (isRich) {
            const vImg = findOptionVariantImage(product, optIdx, val);
            if (vImg) {
              lbl.classList.add('yx-quick-add__pill--photo');
              const photoWrap = document.createElement('span');
              photoWrap.className = 'yx-quick-add__pill-photo';
              photoWrap.setAttribute('aria-hidden', 'true');
              const photoImg = document.createElement('img');
              photoImg.src = optimizeThumbUrl(vImg, 56);
              photoImg.width = 28;
              photoImg.height = 28;
              photoImg.loading = 'lazy';
              photoImg.decoding = 'async';
              photoImg.alt = '';
              photoWrap.appendChild(photoImg);
              lbl.appendChild(photoWrap);
            }
          }
          const textSpan = document.createElement('span');
          textSpan.textContent = val;
          lbl.appendChild(textSpan);
        }

        const unavailSpan = document.createElement('span');
        unavailSpan.className = 'visually-hidden';
        unavailSpan.textContent = unavailSrText;
        unavailSpan.hidden = true;
        lbl.appendChild(unavailSpan);

        input.addEventListener('change', () => {
          if (quickAdd.submitting) {
            renderQuickAddProduct(els);
            return;
          }
          quickAdd.selectedOptions[optIdx] = val;
          if (!otherOptionsSingle) {
            const exact = resolveVariant(product, quickAdd.selectedOptions);
            if (!exact || !exact.available) {
              const fallback = (product.variants || []).find((v) =>
                v.available && v[`option${optIdx + 1}`] === val
              );
              if (fallback) {
                quickAdd.selectedOptions = options.map((_, i) => fallback[`option${i + 1}`]);
              }
            }
          }
          qaSetError(els, '');
          renderQuickAddProduct(els);
        });

        itemRefs.push({ input, label: lbl, unavailSpan, val, inOosGroup });
        if ((selectedBeyondLimit || selectedIsOos) && val === initialVal && !initialScrollTarget) {
          initialScrollTarget = { targetEl: lbl, stickyLabel: label };
        }
        return [input, lbl];
      };

      if (foldLimit > 0) {
        mainValues.slice(0, foldLimit).forEach((item) => {
          listContainer.append(...makeOptionControl(item, false));
        });
        const extra = document.createElement('div');
        extra.className = 'yx-quick-add__swatches-extra';
        extra.id = `YarnQaSwatchesExtra-${optIdx}`;
        extra.hidden = !selectedBeyondLimit;
        mainValues.slice(foldLimit).forEach((item) => {
          extra.append(...makeOptionControl(item, false));
        });
        listContainer.appendChild(extra);

        const toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.className = 'yx-quick-add__swatches-toggle';
        toggle.setAttribute('aria-expanded', String(selectedBeyondLimit));
        toggle.setAttribute('aria-controls', extra.id);
        toggle.setAttribute('data-qa-swatch-toggle', '');

        const moreSpan = document.createElement('span');
        moreSpan.setAttribute('data-swatch-more', '');
        moreSpan.textContent = opt.expandLabel;
        moreSpan.hidden = selectedBeyondLimit;

        const lessSpan = document.createElement('span');
        lessSpan.setAttribute('data-swatch-less', '');
        lessSpan.textContent = opt.collapseLabel || '';
        lessSpan.hidden = !selectedBeyondLimit;

        toggle.append(moreSpan, lessSpan, qaCreateCaret(els, 'yx-quick-add__swatches-caret'));
        toggle.addEventListener('click', () => {
          if (quickAdd.submitting) return;
          const nextExpanded = extra.hidden;
          extra.hidden = !nextExpanded;
          toggle.setAttribute('aria-expanded', String(nextExpanded));
          moreSpan.hidden = nextExpanded;
          lessSpan.hidden = !nextExpanded;
          if (!nextExpanded) {
            scrollBodyToEl(els.body, toggle, label);
          }
        });
        listContainer.appendChild(toggle);
      } else {
        mainValues.forEach((item) => {
          listContainer.append(...makeOptionControl(item, false));
        });
      }

      group.append(legend, label, listContainer);

      if (colorGroupMode === 'split' && oosValues.length > 0 && opt.oosLabel) {
        const oosDetails = document.createElement('details');
        oosDetails.className = 'yx-quick-add__oos';
        oosDetails.setAttribute('data-qa-oos-group', '');
        if (selectedIsOos) oosDetails.open = true;

        const summary = document.createElement('summary');
        summary.className = 'yx-quick-add__oos-summary';
        const titleSpan = document.createElement('span');
        titleSpan.className = 'yx-quick-add__oos-title';
        titleSpan.textContent = opt.oosLabel;
        summary.append(titleSpan, qaCreateCaret(els, 'yx-quick-add__oos-caret'));

        const oosList = document.createElement('div');
        oosList.className = isSwatch ? 'yx-quick-add__oos-list' : 'yx-quick-add__oos-list yx-quick-add__oos-list--pills';
        oosValues.forEach((item) => {
          oosList.append(...makeOptionControl(item, true));
        });

        oosDetails.append(summary, oosList);
        group.appendChild(oosDetails);
      }

      els.body.appendChild(group);
      optionGroups.push({ optIdx, valStrong, itemRefs, otherOptionsSingle, isRich });
    });

    return { optionGroups, initialScrollTarget };
  }

  function renderQuickAddProduct(els) {
    const product = quickAdd.product;
    if (!product) return;
    const fmt = els.dialog.dataset.moneyFormat;
    const variant = resolveVariant(product, quickAdd.selectedOptions);
    quickAdd.selectedVariant = variant;

    const vImg = variant?.featured_image?.src || product.featured_image || '';
    if (vImg) qaSetThumb(els, vImg, product.title || '');

    const displayPrice = variant ? variant.price : product.price;
    const displayCompare = variant ? variant.compare_at_price : product.compare_at_price;
    if (els.price) els.price.textContent = formatMoney(displayPrice, fmt);
    if (els.was) {
      if (displayCompare && displayCompare > displayPrice) {
        els.was.textContent = formatMoney(displayCompare, fmt);
        els.was.hidden = false;
      } else {
        els.was.hidden = true;
      }
    }

    const key = `product:${product.id || product.handle || ''}`;
    let justBuilt = false;
    if (quickAdd.renderedKey !== key || !quickAdd.productRefs) {
      quickAdd.renderedKey = key;
      quickAdd.kitRefs = null;
      quickAdd.productRefs = buildQuickAddProductDom(els, product);
      justBuilt = true;
    }

    const { optionGroups, initialScrollTarget } = quickAdd.productRefs;
    optionGroups.forEach(({ optIdx, valStrong, itemRefs, otherOptionsSingle, isRich }) => {
      valStrong.textContent = quickAdd.selectedOptions[optIdx] || '';
      itemRefs.forEach(({ input, label, unavailSpan, val }) => {
        const isSelected = quickAdd.selectedOptions[optIdx] === val;
        input.checked = isSelected;
        const available = isOptionValueAvailable(product, optIdx, val, quickAdd.selectedOptions);
        const allowOosClick = isRich;
        input.disabled = allowOosClick ? false : !available;
        label.classList.toggle('is-unavailable', !available && otherOptionsSingle);
        label.classList.toggle('is-combo-unavailable', !available && !otherOptionsSingle);
        if (unavailSpan) unavailSpan.hidden = available;
      });
    });

    if (justBuilt && initialScrollTarget) {
      requestAnimationFrame(() => {
        scrollBodyToEl(els.body, initialScrollTarget.targetEl, initialScrollTarget.stickyLabel);
      });
    }

    const canBuy = Boolean(variant && variant.available);
    const productTitle = (product.title || els.title?.textContent || '').trim();
    qaSyncStepper(els, { visible: true, disabled: !canBuy, title: productTitle });

    els.submit.disabled = !canBuy || quickAdd.submitting || quickAdd.uncertain;
    if (canBuy) {
      const total = formatMoney(variant.price * quickAdd.qty, fmt);
      qaSetSubmitText(els, els.dialog.dataset.addLabel || '', total);
    } else {
      qaSetSubmitText(els, els.dialog.dataset.soldOutLabel || '');
    }
  }

  async function openProductQuickAdd(trigger) {
    const els = qaEls();
    const handle = trigger.dataset.cardQuickAdd;
    if (!els || !handle) {
      if (trigger.href) window.location.assign(trigger.href);
      return;
    }
    quickAdd.trigger = trigger;
    quickAdd.mode = 'product';
    quickAdd.qty = 1;
    quickAdd.product = null;
    quickAdd.selectedVariant = null;
    quickAdd.controller?.abort();
    quickAdd.controller = new AbortController();

    qaOpenDialog(els, {
      title: trigger.dataset.quickTitle || '',
      url: trigger.dataset.quickUrl || trigger.href || '',
      image: trigger.dataset.quickImage || '',
      price: trigger.dataset.quickPrice || '',
      was: trigger.dataset.quickWas || '',
      showQty: true,
    });

    const loading = document.createElement('div');
    loading.className = 'yx-quick-add__loading';
    loading.setAttribute('role', 'status');
    loading.innerHTML =
      '<div class="yx-quick-add__skeleton" aria-hidden="true">' +
        '<span class="yx-quick-add__skel-line"></span>' +
        '<div class="yx-quick-add__skel-pills">' +
          '<span class="yx-quick-add__skel-swatch"></span>' +
          '<span class="yx-quick-add__skel-swatch"></span>' +
          '<span class="yx-quick-add__skel-swatch"></span>' +
          '<span class="yx-quick-add__skel-swatch"></span>' +
          '<span class="yx-quick-add__skel-swatch"></span>' +
          '<span class="yx-quick-add__skel-swatch"></span>' +
        '</div>' +
      '</div>';
    const loadingText = document.createElement('p');
    loadingText.className = 'yx-quick-add__loading-text';
    loadingText.textContent = els.dialog.dataset.loadingLabel || '';
    loading.appendChild(loadingText);
    els.body.innerHTML = '';
    els.body.appendChild(loading);

    try {
      let product = productCache.get(handle);
      if (!product) {
        product = await fetchQuickAddProduct(handle, quickAdd.controller.signal);
        productCache.set(handle, product);
      }
      if (!els.dialog.open || quickAdd.trigger !== trigger) return;
      // shortcut: >250 variants exceed Liquid's product.variants window; redirect to PDP for full catalog.
      if (product.variants_overflow) {
        const fallbackUrl = trigger.dataset.quickUrl || trigger.href;
        qaClose();
        if (fallbackUrl) window.location.assign(fallbackUrl);
        return;
      }
      quickAdd.product = product;
      const targetId = Number(trigger.dataset.quickVariant || 0);
      const initial =
        (targetId && (product.variants || []).find((v) => v.id === targetId && v.available)) ||
        (targetId && (product.variants || []).find((v) => v.id === targetId)) ||
        (product.variants || []).find((v) => v.available) ||
        product.variants?.[0];
      const optCount = Array.isArray(product.options) ? product.options.length : 1;
      quickAdd.selectedOptions = Array.from({ length: optCount }, (_, i) => initial?.[`option${i + 1}`] || '');
      renderQuickAddProduct(els);
    } catch (error) {
      if (error.name === 'AbortError') return;
      els.body.innerHTML = '';
      qaSyncStepper(els, { visible: false, disabled: true });
      qaSetError(els, els.dialog.dataset.loadErrorLabel || '');
      els.submit.disabled = true;
    }
  }

  function buildQuickAddKitDom(els, cws) {
    els.body.innerHTML = '';
    const optionColon = els.dialog.dataset.optionColon ?? ': ';
    const group = document.createElement('div');
    group.className = 'yx-quick-add__group';
    const label = document.createElement('p');
    label.className = 'yx-quick-add__label';
    const nameSpan = document.createElement('span');
    nameSpan.textContent = `${els.dialog.dataset.kitChooseLabel || ''}${optionColon}`;
    const valStrong = document.createElement('strong');
    label.append(nameSpan, valStrong);

    const list = document.createElement('div');
    list.className = 'yx-quick-add__cw-list';
    const buttons = [];
    cws.forEach((cw, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'yx-quick-add__cw';
      if (!cw.ready) btn.disabled = true;

      const imgWrap = document.createElement('span');
      imgWrap.className = 'yx-quick-add__cw-img';
      if (cw.image) {
        const img = document.createElement('img');
        img.src = cw.image;
        img.alt = '';
        img.width = 44;
        img.height = 44;
        imgWrap.appendChild(img);
      }

      const info = document.createElement('span');
      info.className = 'yx-quick-add__cw-info';
      const cwName = document.createElement('span');
      cwName.className = 'yx-quick-add__cw-name';
      cwName.textContent = cw.name || '';
      const cwSub = document.createElement('span');
      cwSub.className = 'yx-quick-add__cw-sub';
      cwSub.textContent = (els.dialog.dataset.kitBallsTemplate || '').replace('__N__', String(cw.balls || 0));
      info.append(cwName, cwSub);

      const price = document.createElement('span');
      price.className = 'yx-quick-add__cw-price';
      price.textContent = cw.ready ? (cw.price || '') : (els.dialog.dataset.kitOosTag || '');

      btn.append(imgWrap, info, price);
      btn.addEventListener('click', () => {
        if (quickAdd.submitting) return;
        quickAdd.selectedCwIndex = idx;
        qaSetError(els, '');
        renderQuickAddKit(els);
      });
      list.appendChild(btn);
      buttons.push(btn);
    });

    group.append(label, list);
    els.body.appendChild(group);
    return { valStrong, buttons };
  }

  function renderQuickAddKit(els) {
    const cws = quickAdd.colorways;
    const active = cws[quickAdd.selectedCwIndex] || cws[0];
    if (!active) return;

    if (active.image) qaSetThumb(els, active.image, els.title.textContent || '');
    if (els.price) els.price.textContent = active.price || '';
    if (els.was) els.was.hidden = true;
    if (els.note) {
      els.note.textContent = els.dialog.dataset.kitNote || '';
      els.note.hidden = !els.note.textContent;
    }

    const key = `kit:${quickAdd.kitHandle}`;
    if (quickAdd.renderedKey !== key || !quickAdd.kitRefs) {
      quickAdd.renderedKey = key;
      quickAdd.productRefs = null;
      quickAdd.kitRefs = buildQuickAddKitDom(els, cws);
    }

    quickAdd.kitRefs.valStrong.textContent = active.name || '';
    quickAdd.kitRefs.buttons.forEach((btn, idx) => {
      btn.setAttribute('aria-pressed', String(idx === quickAdd.selectedCwIndex));
    });

    const canBuy = Boolean(active.ready && Array.isArray(active.items) && active.items.length);
    qaSyncStepper(els, { visible: false, disabled: true });
    els.submit.disabled = !canBuy || quickAdd.submitting || quickAdd.uncertain;
    if (canBuy) {
      const base = (els.dialog.dataset.kitAddTemplate || els.dialog.dataset.addLabel || '').replace('__N__', String(active.balls || 0));
      qaSetSubmitText(els, active.price ? `${base} · ${active.price}` : base);
    } else {
      qaSetSubmitText(els, els.dialog.dataset.soldOutLabel || '');
    }
  }

  function openKitQuickAdd(trigger) {
    const els = qaEls();
    const colorways = parseJsonSafe(trigger.dataset.kitColorways);
    if (!els || !colorways.length) {
      if (trigger.href) window.location.assign(trigger.href);
      return;
    }
    quickAdd.trigger = trigger;
    quickAdd.mode = 'kit';
    quickAdd.kitHandle = trigger.dataset.kitHandle || '';
    quickAdd.kitTitle = (trigger.dataset.quickTitle || '').trim();
    quickAdd.kitPropLabel = (trigger.dataset.kitPropLabel || '').trim();
    quickAdd.colorways = colorways;
    const firstReady = colorways.findIndex((c) => c.ready);
    quickAdd.selectedCwIndex = firstReady >= 0 ? firstReady : 0;

    qaOpenDialog(els, {
      title: trigger.dataset.quickTitle || '',
      url: trigger.dataset.quickUrl || trigger.href || '',
      image: trigger.dataset.quickImage || '',
      price: trigger.dataset.quickPrice || '',
      was: '',
      showQty: false,
    });
    renderQuickAddKit(els);
  }

  async function submitQuickAdd() {
    const els = qaEls();
    if (!els || quickAdd.submitting) return;
    quickAdd.submitting = true;
    const seq = ++quickAdd.submitSeq;
    const triggerSnapshot = quickAdd.trigger;
    els.submit.disabled = true;
    if (els.body) els.body.inert = true;
    if (els.qtyWrap) els.qtyWrap.inert = true;
    if (els.qtyDec) els.qtyDec.disabled = true;
    if (els.qtyInc) els.qtyInc.disabled = true;
    if (els.qtyInput) els.qtyInput.disabled = true;
    const prevLabel = els.submitLabel.textContent;
    const prevTotal = els.submitTotal ? els.submitTotal.textContent : '';
    const prevTotalHidden = els.submitTotal ? els.submitTotal.hidden : true;
    qaSetSubmitText(els, els.dialog.dataset.addingLabel || prevLabel);
    qaSetError(els, '');

    let uncertainLocked = false;
    try {
      let data;
      let eventKey = '';
      let addedQty = 1;
      let version;
      if (quickAdd.mode === 'product') {
        const variant = quickAdd.selectedVariant;
        if (!variant || !variant.available) return;
        eventKey = String(variant.id);
        addedQty = quickAdd.qty;
        version = ++cartRenderVersion;
        data = await postCartAdd([{ id: Number(variant.id), quantity: quickAdd.qty }]);
      } else if (quickAdd.mode === 'kit') {
        const cw = quickAdd.colorways[quickAdd.selectedCwIndex];
        if (!cw || !cw.ready || !cw.items?.length) return;
        const limitErr = await checkKitStock(cw.items, els.dialog.dataset.kitLimitTemplate);
        if (seq !== quickAdd.submitSeq) return;
        if (limitErr) {
          qaSetError(els, limitErr);
          return;
        }
        eventKey = quickAdd.kitHandle;
        const itemProperties = {};
        if (quickAdd.kitHandle) {
          itemProperties._kit = quickAdd.kitHandle;
          if (quickAdd.kitPropLabel && quickAdd.kitTitle) itemProperties[quickAdd.kitPropLabel] = quickAdd.kitTitle;
        }
        const items = cw.items.map((item) => ({
          id: Number(item.id),
          quantity: Number(item.quantity),
          properties: itemProperties,
        }));
        addedQty = items.reduce((sum, item) => sum + item.quantity, 0);
        version = ++cartRenderVersion;
        data = await postCartAdd(items);
      }
      if (!data) return;
      if (seq !== quickAdd.submitSeq || !els.dialog.open) {
        // User closed dialog or opened another product while request was in flight: still sync cart header/drawer quietly.
        renderCart(data.sections, version);
        return;
      }
      qaClose();
      markButtonAdded(triggerSnapshot, data.sections, version, eventKey, addedQty);
    } catch (error) {
      if (seq !== quickAdd.submitSeq) return;
      uncertainLocked = Boolean(error?.uncertain);
      if (uncertainLocked) quickAdd.uncertain = true;
      qaSetError(els, error.message || els.dialog.dataset.cartErrorLabel || '');
    } finally {
      if (seq === quickAdd.submitSeq) {
        quickAdd.submitting = false;
        if (els.body) els.body.inert = false;
        if (els.qtyWrap) els.qtyWrap.inert = false;
        if (els.dialog.open) {
          if (uncertainLocked) {
            // Outcome uncertain (5xx/timeout/network): keep submit disabled across option clicks to prevent duplicate adds.
            els.submit.disabled = true;
            els.submitLabel.textContent = prevLabel;
            if (els.submitTotal) {
              els.submitTotal.textContent = prevTotal;
              els.submitTotal.hidden = prevTotalHidden;
            }
            if (quickAdd.mode === 'product') {
              const title = (quickAdd.product?.title || els.title?.textContent || '').trim();
              qaSyncStepper(els, { visible: true, disabled: !quickAdd.selectedVariant?.available, title });
            }
          } else if (quickAdd.mode === 'product') {
            renderQuickAddProduct(els);
          } else if (quickAdd.mode === 'kit') {
            renderQuickAddKit(els);
          }
        }
      }
    }
  }

  function bindDialogEvents() {
    const dialog = document.getElementById('YarnQuickAddDialog');
    if (!dialog || dialog.dataset.bound) return;
    dialog.dataset.bound = 'true';
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) qaClose();
      if (event.target.closest?.('[data-qa-close]')) qaClose();
      if (event.target.closest?.('[data-qa-submit]')) submitQuickAdd();
      if (event.target.closest?.('[data-qa-qty-dec]')) {
        if (quickAdd.submitting || quickAdd.mode !== 'product') return;
        quickAdd.qty = Math.max(1, quickAdd.qty - 1);
        renderQuickAddProduct(qaEls());
      }
      if (event.target.closest?.('[data-qa-qty-inc]')) {
        if (quickAdd.submitting || quickAdd.mode !== 'product') return;
        quickAdd.qty = Math.min(99, quickAdd.qty + 1);
        renderQuickAddProduct(qaEls());
      }
    });
    dialog.addEventListener('change', (event) => {
      const input = event.target.closest?.('[data-qa-qty-input]');
      if (!input || quickAdd.submitting || quickAdd.mode !== 'product') return;
      quickAdd.qty = Math.min(99, Math.max(1, Math.floor(Number(input.value)) || 1));
      renderQuickAddProduct(qaEls());
    });
    dialog.addEventListener('close', () => {
      window.YarnScrollLock?.unlock('quick-add');
      quickAdd.submitSeq += 1;
      quickAdd.controller?.abort();
      quickAdd.controller = null;
      quickAdd.submitting = false;
      quickAdd.uncertain = false;
      quickAdd.renderedKey = '';
      quickAdd.productRefs = null;
      quickAdd.kitRefs = null;
      const bodyEl = dialog.querySelector('[data-qa-body]');
      if (bodyEl) bodyEl.inert = false;
      const qtyEl = dialog.querySelector('[data-qa-qty]');
      if (qtyEl) qtyEl.inert = false;
      const focusTarget = quickAdd.trigger;
      quickAdd.trigger = null;
      if (focusTarget && document.contains(focusTarget)) {
        focusTarget.focus({ preventScroll: true });
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindDialogEvents, { once: true });
  } else {
    bindDialogEvents();
  }

  document.addEventListener('click', (event) => {
    const stepper = event.target.closest?.('[data-qty-step]');
    if (stepper) { event.preventDefault(); step(stepper); return; }
    const addButton = event.target.closest?.('[data-card-add]');
    if (addButton) { event.preventDefault(); addSingleProduct(addButton); return; }
    const kitAddButton = event.target.closest?.('[data-kit-card-add]');
    if (kitAddButton) { event.preventDefault(); addSingleKit(kitAddButton); return; }
    const isModifiedNav = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0;
    const quickProduct = event.target.closest?.('[data-card-quick-add]');
    if (quickProduct) {
      if (isModifiedNav) return;
      event.preventDefault();
      bindDialogEvents();
      openProductQuickAdd(quickProduct);
      return;
    }
    const quickKit = event.target.closest?.('[data-kit-quick-add]');
    if (quickKit) {
      if (isModifiedNav) return;
      event.preventDefault();
      bindDialogEvents();
      openKitQuickAdd(quickKit);
      return;
    }
  });

  document.addEventListener('change', (event) => {
    const input = event.target.closest?.('[data-card-qty]');
    if (!input) return;
    input.value = String(Math.min(99, Math.max(1, Math.floor(Number(input.value)) || 1)));
    syncSteppers(input);
  });

  // #175: a saved favorite pops with sparks & flies into the header heart; unsave gives a subtle deflate.
  document.addEventListener('yarn:favorite-toggled', (event) => {
    popHeart(event.detail?.button, Boolean(event.detail?.saved));
    const header = Array.from(document.querySelectorAll('[data-favorites-header]')).find((link) => link.getClientRects().length);
    if (!header) return;
    const landing = event.detail?.saved ? fly(event.detail.button, header, 'heart') : Promise.resolve();
    landing.then(() => bump(header));
  });

  window.addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
    productCache.clear();
    qaClose();
    document.querySelectorAll('[data-card-add], [data-kit-card-add], [data-card-quick-add], [data-kit-quick-add]').forEach((btn) => {
      clearTimeout(btn.yxTimer);
      clearCardError(btn);
      btn.dataset.state = 'idle';
      btn.removeAttribute('aria-busy');
      btn.removeAttribute('aria-disabled');
      btn.removeAttribute('title');
    });
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      formatMoney,
      checkKitStock,
      formatQtyActionLabel,
      optimizeThumbUrl,
      parseQuickAddSectionHtml,
      SWATCH_FOLD_LIMIT,
      SWATCH_FOLD_OOS_LIMIT,
    };
  }
})();

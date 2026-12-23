// Unified card actions: one-click add-to-cart for single-variant products and single-colorway kits,
// in-page Quick-Add sheet (<dialog>) for multi-variant products and multi-colorway kits,
// plus favorite heart pop & flying dot animations. Favorite state itself stays with yarn-favorites.js.
(function () {
  const ADDED_MS = 2400;
  const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let live;
  let cartRenderVersion = 0;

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

  function visibleCartBubble() {
    const primary = document.getElementById('cart-icon-bubble');
    if (primary && primary.getClientRects?.().length) return primary;
    if (typeof document.querySelectorAll === 'function') {
      const mirror = Array.from(document.querySelectorAll('[data-cart-bubble-mirror]'))
        .find((el) => el.getClientRects?.().length);
      if (mirror) return mirror;
    }
    return primary;
  }

  // Refresh the header bubble and the drawer contents the way Rise does, without opening the drawer.
  function renderCart(sections, version) {
    if (version !== undefined && version !== cartRenderVersion) return visibleCartBubble();
    const bubble = document.getElementById('cart-icon-bubble');
    const bubbleHtml = sections?.['cart-icon-bubble'] && sectionInner(sections['cart-icon-bubble'], '.shopify-section');
    if (bubbleHtml) {
      if (bubble) bubble.innerHTML = bubbleHtml;
      if (typeof document.querySelectorAll === 'function') {
        document.querySelectorAll('[data-cart-bubble-mirror]').forEach((mirror) => {
          mirror.innerHTML = bubbleHtml;
        });
      }
    }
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
    return visibleCartBubble();
  }

  let drawerRefreshCtrl = null;
  function refreshCartDrawerAsync(version) {
    if (typeof fetch !== 'function') return;
    if (!document.querySelector('cart-drawer') || !document.getElementById('CartDrawer')) return;
    drawerRefreshCtrl?.abort?.();
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    drawerRefreshCtrl = ctrl;
    const base = window.location?.pathname || '/';
    // Omit Accept: application/json so Shopify returns section rendering HTML instead of resource JSON.
    const opts = { credentials: 'same-origin', cache: 'no-store' };
    if (ctrl) opts.signal = ctrl.signal;
    fetch(`${base}?sections=cart-drawer,cart-icon-bubble`, opts)
      .then((res) => (res.ok && !res.redirected ? res.json() : null))
      .then((sections) => {
        if (!sections || typeof sections !== 'object') return;
        if (version !== cartRenderVersion) return;
        const next = {};
        if (typeof sections['cart-drawer'] === 'string' && sections['cart-drawer']) {
          next['cart-drawer'] = sections['cart-drawer'];
        }
        if (typeof sections['cart-icon-bubble'] === 'string' && sections['cart-icon-bubble']) {
          next['cart-icon-bubble'] = sections['cart-icon-bubble'];
        }
        if (Object.keys(next).length) renderCart(next, version);
      })
      .catch(() => {})
      .finally(() => {
        if (drawerRefreshCtrl === ctrl) drawerRefreshCtrl = null;
      });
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
    if (!heart || (!heart.classList.contains('yx-card-fav') && !heart.classList.contains('yarn-favorite'))) return;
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
    if (body) return { target: body, position: 'beforeend' };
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
    const bubble = visibleCartBubble();
    const bubbleTarget = bubble?.querySelector('.svg-wrapper') || bubble;
    const buttonRect = button.getClientRects().length ? button.getBoundingClientRect() : null;
    const bubbleRect = bubbleTarget && bubbleTarget.getClientRects().length ? bubbleTarget.getBoundingClientRect() : null;

    button.dataset.state = 'added';
    announce(button.dataset.added);
    burstSparks(button, 5, buttonRect);
    floatDelta(button, addedQty, buttonRect);
    fly(button, bubble, 'cart', buttonRect, bubbleRect).then(() => bump(visibleCartBubble()));
    // Defer drawer sync to the next frame so micro-animations paint cleanly on frame 1.
    requestAnimationFrame(() => {
      renderCart(sections, version);
      if (!sections?.['cart-drawer']) refreshCartDrawerAsync(version);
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
  function maxQtyForInput(input) {
    const raw = Number(input?.max || input?.getAttribute?.('max'));
    return Number.isFinite(raw) && raw >= 1 ? Math.min(99, Math.floor(raw)) : 99;
  }

  function quantityFor(button) {
    const input = button.closest('[data-card-buy]')?.querySelector('[data-card-qty]');
    const max = maxQtyForInput(input);
    const value = Math.floor(Number(input?.value));
    return Number.isFinite(value) && value >= 1 ? Math.min(value, max) : 1;
  }

  function step(control) {
    const input = control.closest('[data-card-buy]')?.querySelector('[data-card-qty]');
    if (!input) return;
    const max = maxQtyForInput(input);
    const next = Math.min(max, Math.max(1, (Math.floor(Number(input.value)) || 1) + Number(control.dataset.qtyStep)));
    input.value = String(next);
    syncSteppers(input);
  }

  function syncSteppers(input) {
    const max = maxQtyForInput(input);
    const value = Math.min(max, Math.max(1, Math.floor(Number(input.value)) || 1));
    input.closest('[data-card-buy]')?.querySelectorAll('[data-qty-step]').forEach((control) => {
      control.disabled = Number(control.dataset.qtyStep) < 0 ? value <= 1 : value >= max;
    });
  }

  const CART_TIMEOUT_MS = 15000;

  async function postCartAdd(items, { includeDrawer = false } = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), CART_TIMEOUT_MS);
    try {
      const response = await fetch(`${rootBase()}cart/add.js`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          items,
          sections: includeDrawer ? 'cart-drawer,cart-icon-bubble' : 'cart-icon-bubble',
          sections_url: window.location.pathname,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const isServerErr = response.status >= 500;
        const limitLabel = response.status === 422
          ? document.getElementById('YarnQuickAddDialog')?.dataset.cartLimitLabel
          : '';
        const err = new Error(isServerErr ? '' : (limitLabel || data.description || data.message || ''));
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

  // Expose minimal shared helpers for lazy-loaded assets/yarn-quick-add-sheet.js.
  if (typeof window !== 'undefined') {
    window.__YarnCardActionsCore = {
      rootBase,
      formatMoney,
      formatQtyActionLabel,
      optimizeThumbUrl,
      checkKitStock,
      postCartAdd,
      renderCart,
      refreshCartDrawerAsync,
      nextCartRenderVersion: () => ++cartRenderVersion,
      markButtonAdded,
      parseJsonSafe,
    };
  }

  let sheetLoadPromise = null;
  function loadQuickAddSheet() {
    if (typeof window !== 'undefined' && window.__YarnQuickAddSheet) {
      return Promise.resolve(window.__YarnQuickAddSheet);
    }
    if (sheetLoadPromise) return sheetLoadPromise;
    const src = document.getElementById('YarnQuickAddDialog')?.dataset.sheetSrc;
    if (!src) return Promise.reject(new Error('missing_sheet_src'));
    sheetLoadPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = src;
      script.async = true;
      script.onload = () => {
        if (window.__YarnQuickAddSheet) {
          resolve(window.__YarnQuickAddSheet);
        } else {
          sheetLoadPromise = null;
          reject(new Error('sheet_init_failed'));
        }
      };
      script.onerror = () => {
        sheetLoadPromise = null;
        reject(new Error('sheet_load_failed'));
      };
      document.head.appendChild(script);
    });
    return sheetLoadPromise;
  }

  function invokeQuickAdd(kind, trigger) {
    const method = kind === 'kit' ? 'openKitQuickAdd' : 'openProductQuickAdd';
    const ready = typeof window !== 'undefined' ? window.__YarnQuickAddSheet : null;
    if (ready && typeof ready[method] === 'function') {
      ready.bindDialogEvents?.();
      ready[method](trigger);
      return;
    }
    if (trigger.getAttribute('aria-busy') === 'true') return;
    trigger.dataset.state = 'loading';
    trigger.setAttribute('aria-busy', 'true');
    loadQuickAddSheet()
      .then((sheet) => {
        trigger.dataset.state = 'idle';
        trigger.removeAttribute('aria-busy');
        sheet.bindDialogEvents?.();
        sheet[method](trigger);
      })
      .catch(() => {
        trigger.dataset.state = 'idle';
        trigger.removeAttribute('aria-busy');
        const fallbackUrl = trigger.dataset.quickUrl || trigger.href;
        if (fallbackUrl) window.location.assign(fallbackUrl);
      });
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
      invokeQuickAdd('product', quickProduct);
      return;
    }
    const quickKit = event.target.closest?.('[data-kit-quick-add]');
    if (quickKit) {
      if (isModifiedNav) return;
      event.preventDefault();
      invokeQuickAdd('kit', quickKit);
      return;
    }
  });

  document.addEventListener('change', (event) => {
    const input = event.target.closest?.('[data-card-qty]');
    if (!input) return;
    const max = maxQtyForInput(input);
    input.value = String(Math.min(max, Math.max(1, Math.floor(Number(input.value)) || 1)));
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
    window.__YarnQuickAddSheet?.onPageShow?.();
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
    let sheetExports = {};
    if (typeof require === 'function') {
      try { sheetExports = require('./yarn-quick-add-sheet.js'); } catch {}
    }
    module.exports = {
      formatMoney,
      checkKitStock,
      formatQtyActionLabel,
      optimizeThumbUrl,
      ...sheetExports,
    };
  }
})();

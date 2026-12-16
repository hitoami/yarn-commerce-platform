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
    heart._yxPopTimer = setTimeout(() => heart.classList.remove(cls), 620);
    if (saved) burstSparks(heart, 6);
  }

  // Tactile radial micro-sparks around the button so feedback is immediately visible right where the user tapped (mobile & desktop).
  function burstSparks(from, count = 6) {
    if (reduceMotion() || !from || !from.getClientRects().length) return;
    const rect = from.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count - Math.PI / 2;
      const dist = 22 + (i % 2) * 7;
      const dx = Math.cos(angle) * dist;
      const dy = Math.sin(angle) * dist;
      const spark = document.createElement('span');
      spark.className = i % 2 === 0 ? 'yx-action-spark' : 'yx-action-spark yx-action-spark--warm';
      document.body.appendChild(spark);
      const anim = spark.animate([
        { transform: `translate(${cx}px, ${cy}px) scale(0.4)`, opacity: 1 },
        { transform: `translate(${cx + dx * 0.72}px, ${cy + dy * 0.72}px) scale(1.1)`, opacity: 0.95, offset: 0.45 },
        { transform: `translate(${cx + dx}px, ${cy + dy}px) scale(0)`, opacity: 0 },
      ], { duration: 500, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
      anim.finished.catch(() => {}).finally(() => spark.remove());
    }
  }

  // Rising "+1" / "+N" badge right above the cart button: zero width expansion on the photo, unmistakable confirmation.
  function floatDelta(from, count = 1) {
    if (reduceMotion() || !from || !from.getClientRects().length) return;
    const rect = from.getBoundingClientRect();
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
  function fly(from, to, kind = 'cart') {
    const target = to?.querySelector('.svg-wrapper') || to;
    if (reduceMotion() || !from || !target || !target.getClientRects().length) return Promise.resolve();
    const a = from.getBoundingClientRect();
    const b = target.getBoundingClientRect();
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

  function markButtonAdded(button, sections, version, productVariantId, addedQty = 1) {
    if (!button) return;
    clearTimeout(button.yxTimer);
    button.dataset.state = 'added';
    announce(button.dataset.added);
    burstSparks(button, 5);
    floatDelta(button, addedQty);
    const bubble = document.getElementById('cart-icon-bubble');
    renderCart(sections, version);
    fly(button, bubble).then(() => bump(document.getElementById('cart-icon-bubble')));
    if (typeof publish === 'function' && typeof PUB_SUB_EVENTS !== 'undefined') {
      publish(PUB_SUB_EVENTS.cartUpdate, { source: 'yarn-card', productVariantId, sections });
    }
    button.yxTimer = setTimeout(() => { button.dataset.state = 'idle'; }, ADDED_MS);
  }

  function markButtonError(button, message) {
    if (!button) return;
    clearTimeout(button.yxTimer);
    button.dataset.state = 'error';
    announce(message || button.dataset.error);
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

  async function postCartAdd(items) {
    const response = await fetch(`${rootBase()}cart/add.js`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        items,
        sections: 'cart-drawer,cart-icon-bubble',
        sections_url: window.location.pathname,
      }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.description || data.message || '');
    return data;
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
    if (button.dataset.state === 'loading' || button.dataset.state === 'added') return;
    clearTimeout(button.yxTimer);
    button.dataset.state = 'loading';
    button.setAttribute('aria-busy', 'true');
    const version = ++cartRenderVersion;
    try {
      const qty = quantityFor(button);
      const data = await postCartAdd([{ id: Number(button.dataset.cardAdd), quantity: qty }]);
      markButtonAdded(button, data.sections, version, button.dataset.cardAdd, qty);
    } catch (error) {
      markButtonError(button, error.message);
    } finally {
      button.removeAttribute('aria-busy');
    }
  }

  async function addSingleKit(button) {
    if (button.dataset.state === 'loading' || button.dataset.state === 'added') return;
    const rawItems = parseJsonSafe(button.dataset.kitItems);
    if (!rawItems.length) return;
    const dialog = document.getElementById('YarnQuickAddDialog');
    const limitTemplate = dialog?.dataset.kitLimitTemplate || '';

    clearTimeout(button.yxTimer);
    button.dataset.state = 'loading';
    button.setAttribute('aria-busy', 'true');
    const version = ++cartRenderVersion;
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
      const data = await postCartAdd(items);
      const totalQty = items.reduce((sum, item) => sum + item.quantity, 0);
      markButtonAdded(button, data.sections, version, kitHandle, totalQty);
    } catch (error) {
      markButtonError(button, error.message);
    } finally {
      button.removeAttribute('aria-busy');
    }
  }

  // ---- Shared Quick-Add Sheet (<dialog id="YarnQuickAddDialog">) ----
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
  };

  function qaEls() {
    const dialog = document.getElementById('YarnQuickAddDialog');
    if (!dialog) return null;
    return {
      dialog,
      thumb: dialog.querySelector('[data-qa-thumb]'),
      img: dialog.querySelector('[data-qa-img]'),
      title: dialog.querySelector('[data-qa-title]'),
      price: dialog.querySelector('[data-qa-price]'),
      was: dialog.querySelector('[data-qa-was]'),
      body: dialog.querySelector('[data-qa-body]'),
      note: dialog.querySelector('[data-qa-note]'),
      error: dialog.querySelector('[data-qa-error]'),
      submit: dialog.querySelector('[data-qa-submit]'),
      submitLabel: dialog.querySelector('[data-qa-submit-label]'),
      details: dialog.querySelector('[data-qa-details]'),
    };
  }

  function qaSetError(els, msg) {
    if (!els?.error) return;
    els.error.textContent = msg || '';
    els.error.hidden = !msg;
  }

  function qaClose() {
    const els = qaEls();
    quickAdd.controller?.abort();
    quickAdd.controller = null;
    quickAdd.submitting = false;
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
      img.width = 68;
      img.height = 68;
      img.loading = 'eager';
      img.decoding = 'async';
      els.thumb.appendChild(img);
    }
    img.src = src;
    img.alt = alt || '';
    els.thumb.hidden = false;
  }

  function qaOpenDialog(els, { title, url, image }) {
    if (els.title) els.title.textContent = title || '';
    if (els.details) {
      els.details.href = url || '#';
      els.details.hidden = !url;
    }
    qaSetThumb(els, image, title);
    if (els.price) els.price.textContent = '';
    if (els.was) { els.was.textContent = ''; els.was.hidden = true; }
    if (els.note) { els.note.textContent = ''; els.note.hidden = true; }
    qaSetError(els, '');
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

  function renderQuickAddProduct(els) {
    const product = quickAdd.product;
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

    els.body.innerHTML = '';
    const options = Array.isArray(product.options) ? product.options : [];
    options.forEach((opt, optIdx) => {
      const optName = typeof opt === 'string' ? opt : opt.name;
      const values = Array.isArray(opt.values)
        ? opt.values
        : [...new Set((product.variants || []).map((v) => v[`option${optIdx + 1}`]).filter(Boolean))];
      if (values.length <= 1) return;

      const group = document.createElement('div');
      group.className = 'yx-quick-add__group';
      const label = document.createElement('p');
      label.className = 'yx-quick-add__label';
      const nameSpan = document.createElement('span');
      nameSpan.textContent = `${optName}：`;
      const valStrong = document.createElement('strong');
      valStrong.textContent = quickAdd.selectedOptions[optIdx] || '';
      label.append(nameSpan, valStrong);

      const pills = document.createElement('div');
      pills.className = 'yx-quick-add__pills';
      values.forEach((val) => {
        const pill = document.createElement('button');
        pill.type = 'button';
        pill.className = 'yx-quick-add__pill';
        pill.textContent = val;
        pill.setAttribute('aria-pressed', String(quickAdd.selectedOptions[optIdx] === val));
        const avail = isOptionValueAvailable(product, optIdx, val, quickAdd.selectedOptions);
        if (!avail) pill.disabled = true;
        pill.addEventListener('click', () => {
          quickAdd.selectedOptions[optIdx] = val;
          // If current combo is unavailable, snap later options to the first available match for this choice.
          const exact = resolveVariant(product, quickAdd.selectedOptions);
          if (!exact || !exact.available) {
            const fallback = (product.variants || []).find((v) =>
              v.available && v[`option${optIdx + 1}`] === val
            );
            if (fallback) {
              quickAdd.selectedOptions = options.map((_, i) => fallback[`option${i + 1}`]);
            }
          }
          qaSetError(els, '');
          renderQuickAddProduct(els);
        });
        pills.appendChild(pill);
      });
      group.append(label, pills);
      els.body.appendChild(group);
    });

    // Quantity row
    const qtyRow = document.createElement('div');
    qtyRow.className = 'yx-quick-add__qty-row';
    const qtyLabel = document.createElement('span');
    qtyLabel.className = 'yx-quick-add__label';
    qtyLabel.textContent = els.dialog.dataset.qtyLabel || '';
    const stepper = document.createElement('div');
    stepper.className = 'yx-card-buy__qty';
    const dec = document.createElement('button');
    dec.type = 'button';
    dec.disabled = quickAdd.qty <= 1;
    dec.setAttribute('aria-label', els.dialog.dataset.qtyDec || '-');
    dec.innerHTML = '<svg viewBox="0 0 12 2" aria-hidden="true"><path d="M1 1h10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
    const qtyInput = document.createElement('input');
    qtyInput.type = 'number';
    qtyInput.inputMode = 'numeric';
    qtyInput.min = '1';
    qtyInput.max = '99';
    qtyInput.value = String(quickAdd.qty);
    qtyInput.setAttribute('aria-label', els.dialog.dataset.qtyLabel || '');
    const inc = document.createElement('button');
    inc.type = 'button';
    inc.disabled = quickAdd.qty >= 99;
    inc.setAttribute('aria-label', els.dialog.dataset.qtyInc || '+');
    inc.innerHTML = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 1v10M1 6h10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
    dec.addEventListener('click', () => { quickAdd.qty = Math.max(1, quickAdd.qty - 1); renderQuickAddProduct(els); });
    inc.addEventListener('click', () => { quickAdd.qty = Math.min(99, quickAdd.qty + 1); renderQuickAddProduct(els); });
    qtyInput.addEventListener('change', () => {
      quickAdd.qty = Math.min(99, Math.max(1, Math.floor(Number(qtyInput.value)) || 1));
      renderQuickAddProduct(els);
    });
    stepper.append(dec, qtyInput, inc);
    qtyRow.append(qtyLabel, stepper);
    els.body.appendChild(qtyRow);

    const canBuy = Boolean(variant && variant.available);
    els.submit.disabled = !canBuy || quickAdd.submitting;
    if (canBuy) {
      const total = formatMoney(variant.price * quickAdd.qty, fmt);
      els.submitLabel.textContent = `${els.dialog.dataset.addLabel} · ${total}`;
    } else {
      els.submitLabel.textContent = els.dialog.dataset.soldOutLabel || '';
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
    });

    const loading = document.createElement('p');
    loading.className = 'yx-quick-add__loading';
    loading.textContent = els.dialog.dataset.loadingLabel || '';
    els.body.innerHTML = '';
    els.body.appendChild(loading);

    try {
      let product = productCache.get(handle);
      if (!product) {
        const res = await fetch(`${rootBase()}products/${encodeURIComponent(handle)}.js`, {
          headers: { Accept: 'application/json' },
          signal: quickAdd.controller.signal,
        });
        if (!res.ok) throw new Error('load_failed');
        product = await res.json();
        productCache.set(handle, product);
      }
      if (!els.dialog.open || quickAdd.trigger !== trigger) return;
      quickAdd.product = product;
      const targetId = Number(trigger.dataset.quickVariant || 0);
      const initial =
        (targetId && (product.variants || []).find((v) => v.id === targetId && v.available)) ||
        (product.variants || []).find((v) => v.available) ||
        product.variants?.[0];
      const optCount = Array.isArray(product.options) ? product.options.length : 1;
      quickAdd.selectedOptions = Array.from({ length: optCount }, (_, i) => initial?.[`option${i + 1}`] || '');
      renderQuickAddProduct(els);
    } catch (error) {
      if (error.name === 'AbortError') return;
      els.body.innerHTML = '';
      qaSetError(els, els.dialog.dataset.loadErrorLabel || '');
      els.submit.disabled = true;
    }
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

    els.body.innerHTML = '';
    const group = document.createElement('div');
    group.className = 'yx-quick-add__group';
    const label = document.createElement('p');
    label.className = 'yx-quick-add__label';
    const nameSpan = document.createElement('span');
    nameSpan.textContent = `${els.dialog.dataset.kitChooseLabel || ''}：`;
    const valStrong = document.createElement('strong');
    valStrong.textContent = active.name || '';
    label.append(nameSpan, valStrong);

    const list = document.createElement('div');
    list.className = 'yx-quick-add__cw-list';
    cws.forEach((cw, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'yx-quick-add__cw';
      btn.setAttribute('aria-pressed', String(idx === quickAdd.selectedCwIndex));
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
        quickAdd.selectedCwIndex = idx;
        qaSetError(els, '');
        renderQuickAddKit(els);
      });
      list.appendChild(btn);
    });

    group.append(label, list);
    els.body.appendChild(group);

    const canBuy = Boolean(active.ready && Array.isArray(active.items) && active.items.length);
    els.submit.disabled = !canBuy || quickAdd.submitting;
    if (canBuy) {
      const base = (els.dialog.dataset.kitAddTemplate || els.dialog.dataset.addLabel || '').replace('__N__', String(active.balls || 0));
      els.submitLabel.textContent = active.price ? `${base} · ${active.price}` : base;
    } else {
      els.submitLabel.textContent = els.dialog.dataset.soldOutLabel || '';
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
    });
    renderQuickAddKit(els);
  }

  async function submitQuickAdd() {
    const els = qaEls();
    if (!els || quickAdd.submitting) return;
    quickAdd.submitting = true;
    els.submit.disabled = true;
    const prevLabel = els.submitLabel.textContent;
    els.submitLabel.textContent = els.dialog.dataset.addingLabel || prevLabel;
    qaSetError(els, '');

    const version = ++cartRenderVersion;
    try {
      let data;
      let eventKey = '';
      let addedQty = 1;
      if (quickAdd.mode === 'product') {
        const variant = quickAdd.selectedVariant;
        if (!variant || !variant.available) return;
        eventKey = String(variant.id);
        addedQty = quickAdd.qty;
        data = await postCartAdd([{ id: Number(variant.id), quantity: quickAdd.qty }]);
      } else if (quickAdd.mode === 'kit') {
        const cw = quickAdd.colorways[quickAdd.selectedCwIndex];
        if (!cw || !cw.ready || !cw.items?.length) return;
        const limitErr = await checkKitStock(cw.items, els.dialog.dataset.kitLimitTemplate);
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
        data = await postCartAdd(items);
      }
      const trigger = quickAdd.trigger;
      qaClose();
      markButtonAdded(trigger, data.sections, version, eventKey, addedQty);
    } catch (error) {
      qaSetError(els, error.message || els.dialog.dataset.cartErrorLabel || '');
    } finally {
      quickAdd.submitting = false;
      if (els.dialog.open) {
        els.submit.disabled = false;
        els.submitLabel.textContent = prevLabel;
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
    });
    dialog.addEventListener('close', () => {
      window.YarnScrollLock?.unlock('quick-add');
      quickAdd.controller?.abort();
      quickAdd.controller = null;
      quickAdd.submitting = false;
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
    const quickProduct = event.target.closest?.('[data-card-quick-add]');
    if (quickProduct) { event.preventDefault(); bindDialogEvents(); openProductQuickAdd(quickProduct); return; }
    const quickKit = event.target.closest?.('[data-kit-quick-add]');
    if (quickKit) { event.preventDefault(); bindDialogEvents(); openKitQuickAdd(quickKit); return; }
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
    qaClose();
    document.querySelectorAll('[data-card-add], [data-kit-card-add], [data-card-quick-add], [data-kit-quick-add]').forEach((btn) => {
      clearTimeout(btn.yxTimer);
      btn.dataset.state = 'idle';
      btn.removeAttribute('aria-busy');
    });
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { formatMoney, checkKitStock };
  }
})();

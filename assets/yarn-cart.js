/* Drawer add-ons use explicit Variant IDs; spare-ball '+1' buttons carrying
 * data-cart-line-key / data-cart-next-qty increment the existing line in place
 * via /cart/change.js (preserving line properties such as _kit; cross-tab
 * concurrent edits to the same line may send a stale target quantity).
 * A rejected request or clamped change quantity is reported to the user;
 * an uncertain transport result must be checked in Cart before retrying. */
(() => {
  if (window.yarnCartQuickAdd) return;
  window.yarnCartQuickAdd = true;
  document.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-cart-quick-add]');
    if (!button || button.disabled) return;
    const drawer = document.querySelector('cart-drawer');
    const inDrawer = Boolean(button.closest?.('cart-drawer'));
    const scopeRoot = button.closest?.('cart-drawer, cart-items') || document;
    const status = scopeRoot.querySelector('[data-cart-quick-status]') || document.querySelector('[data-cart-quick-status]');
    const cartLink = scopeRoot.querySelector('[data-cart-quick-review]') || document.querySelector('[data-cart-quick-review]');
    const cartUrl = cartLink?.href || window.routes?.cart_url || '/cart';
    const variantId = Number(button.dataset.cartQuickAdd);
    const lineKey = button.dataset.cartLineKey || '';
    const nextQty = Number(button.dataset.cartNextQty);
    const useChange = Boolean(lineKey && Number.isInteger(nextQty) && nextQty > 0);
    const body = useChange
      ? { id: lineKey, quantity: nextQty }
      : { items: [{ id: variantId, quantity: 1 }] };
    if (drawer) {
      body.sections = drawer.getSectionsToRender().map((section) => section.id);
      body.sections_url = window.location.pathname;
      if (!drawer.classList?.contains('active')) drawer.setActiveElement?.(button);
    }
    if (status) { status.hidden = true; status.textContent = ''; }
    if (cartLink) cartLink.hidden = true;
    button.disabled = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    let confirmed = false;
    let rejected = false;
    let description = '';
    try {
      const root = useChange
        ? (window.routes?.cart_change_url || '/cart/change')
        : (window.routes?.cart_add_url || '/cart/add');
      const response = await fetch(`${root}.js`, {
        method: 'POST', signal: controller.signal,
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body),
      });
      confirmed = response.ok;
      rejected = response.status >= 400 && response.status < 500;
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        description = typeof result.description === 'string'
          ? result.description
          : (typeof result.errors === 'string' ? result.errors : '');
        throw new Error('Cart request failed');
      }
      let clampedMessage = '';
      if (useChange && Array.isArray(result.items)) {
        const matched = result.items.find((item) => item.key === lineKey);
        if (!matched || matched.quantity < nextQty) {
          clampedMessage = matched && window.cartStrings?.quantityError
            ? window.cartStrings.quantityError.replace('[quantity]', String(matched.quantity))
            : '';
          rejected = true;
        }
      }
      if (drawer && drawer.getSectionsToRender().every(section => result.sections?.[section.id])) {
        drawer.classList?.remove('is-empty');
        if (inDrawer || drawer.classList?.contains('active')) {
          drawer.renderContents({ ...result, id: variantId });
        } else {
          drawer.syncSections?.(result.sections);
        }
        if (typeof publish === 'function' && typeof PUB_SUB_EVENTS !== 'undefined') {
          publish(PUB_SUB_EVENTS.cartUpdate, { source: 'yarn-cart-quick-add', cartData: result });
        }
        if (rejected) {
          const liveScope = inDrawer ? document.querySelector('cart-drawer') : document.querySelector('cart-items');
          const liveStatus = (liveScope || document).querySelector('[data-cart-quick-status]');
          if (liveStatus) {
            liveStatus.textContent = clampedMessage || liveStatus.dataset.error || '';
            liveStatus.hidden = false;
            liveStatus.scrollIntoView?.({ block: 'nearest' });
          }
        }
      } else if (rejected) {
        confirmed = false;
        description = clampedMessage;
        throw new Error('Cart quantity clamped');
      } else window.location.assign(cartUrl);
    } catch {
      if (confirmed) { window.location.assign(cartUrl); return; }
      button.disabled = !rejected;
      if (status) {
        status.textContent = rejected ? `${status.dataset.error} ${description}`.trim() : status.dataset.uncertain;
        status.hidden = false;
      }
      if (cartLink) cartLink.hidden = rejected;
      (rejected ? status : cartLink || status)?.scrollIntoView?.({ block: 'nearest' });
      if (!rejected) cartLink?.focus?.({ preventScroll: true });
    } finally { clearTimeout(timeout); }
  });
})();

/* Mobile /cart sticky checkout bar: mirrors live #main-cart-footer totals,
 * shows only while the native .cart__ctas block is still below the viewport
 * (never flashing on short carts, never covering footer after scrolling past,
 * and hiding while typing in inputs), and forwards clicks to #checkout. */
(() => {
  if (window.yarnCartStickyBar) return;
  const sticky = document.querySelector?.('[data-yarn-cart-sticky]');
  const footer = document.getElementById?.('main-cart-footer');
  if (!sticky || !footer) return;
  window.yarnCartStickyBar = true;

  const mql = typeof window.matchMedia === 'function' ? window.matchMedia('(max-width: 749px)') : null;
  let ctaBelow = null;
  let fieldFocused = false;
  const isField = (el) => Boolean(el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName || ''));

  const sync = () => {
    const liveSticky = footer.querySelector('[data-yarn-cart-sticky]') || sticky;
    const labelEl = liveSticky.querySelector('[data-yarn-cart-sticky-label]');
    const totalEl = liveSticky.querySelector('[data-yarn-cart-sticky-total]');
    const stickyBtn = liveSticky.querySelector('[data-yarn-cart-sticky-checkout]');
    const isEmpty = footer.classList.contains('is-empty');
    const isMobile = mql ? mql.matches : true;
    const srcLabel = footer.querySelector('.totals__total');
    const srcTotal = footer.querySelector('.totals__total-value');
    const nativeBtn = document.getElementById('checkout');
    const nextLabel = srcLabel ? srcLabel.textContent.trim() : '';
    const nextTotal = srcTotal ? srcTotal.textContent.trim() : '';
    if (labelEl && srcLabel && labelEl.textContent !== nextLabel) labelEl.textContent = nextLabel;
    if (totalEl && srcTotal && totalEl.textContent !== nextTotal) totalEl.textContent = nextTotal;
    if (stickyBtn) {
      stickyBtn.disabled = Boolean(isEmpty || nativeBtn?.disabled);
    }
    const shouldShow = isMobile && !isEmpty && !fieldFocused && ctaBelow === true;
    liveSticky.hidden = isEmpty || !isMobile;
    liveSticky.dataset.visible = shouldShow ? 'true' : 'false';
  };

  footer.addEventListener?.('click', (event) => {
    if (!event.target?.closest?.('[data-yarn-cart-sticky-checkout]')) return;
    const nativeBtn = document.getElementById('checkout');
    if (nativeBtn && !nativeBtn.disabled) nativeBtn.click();
  });

  document.addEventListener('focusin', (event) => {
    const next = isField(event.target);
    if (next !== fieldFocused) {
      fieldFocused = next;
      sync();
    }
  });
  document.addEventListener('focusout', () => {
    if (!fieldFocused) return;
    setTimeout(() => {
      const next = isField(document.activeElement);
      if (next !== fieldFocused) {
        fieldFocused = next;
        sync();
      }
    }, 0);
  });

  if (typeof IntersectionObserver === 'function') {
    const ctaTarget = footer.querySelector('.cart__ctas');
    if (ctaTarget) {
      const io = new IntersectionObserver(
        (entries) => {
          const entry = entries[entries.length - 1];
          if (!entry) return;
          ctaBelow = !entry.isIntersecting && (entry.boundingClientRect?.top ?? 1) > 0;
          sync();
        },
        { threshold: 0.1 }
      );
      io.observe(ctaTarget);
    }
  }

  if (typeof MutationObserver === 'function') {
    const mo = new MutationObserver(sync);
    mo.observe(footer, { attributes: true, attributeFilter: ['class'] });
    const liveSummary = footer.querySelector('.js-contents');
    if (liveSummary) mo.observe(liveSummary, { childList: true, subtree: true });
    const nativeBtn = document.getElementById('checkout');
    if (nativeBtn) mo.observe(nativeBtn, { attributes: true, attributeFilter: ['disabled'] });
  }

  if (mql) {
    if (typeof mql.addEventListener === 'function') mql.addEventListener('change', sync);
    else if (typeof mql.addListener === 'function') mql.addListener(sync);
  }

  sync();
})();

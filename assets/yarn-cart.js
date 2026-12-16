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
    const status = document.querySelector('[data-cart-quick-status]');
    const cartLink = document.querySelector('[data-cart-quick-review]');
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
        drawer.renderContents({ ...result, id: variantId });
        if (typeof publish === 'function' && typeof PUB_SUB_EVENTS !== 'undefined') {
          publish(PUB_SUB_EVENTS.cartUpdate, { source: 'yarn-cart-quick-add', cartData: result });
        }
        if (rejected) {
          const liveStatus = document.querySelector('[data-cart-quick-status]');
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

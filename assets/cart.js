class CartRemoveButton extends HTMLElement {
  constructor() {
    super();

    this.addEventListener('click', (event) => {
      event.preventDefault();
      const cartItems = this.closest('cart-items') || this.closest('cart-drawer-items');
      cartItems.updateQuantity(this.dataset.index, 0, event, null, null, this.dataset.lineKey);
    });
  }
}

customElements.define('cart-remove-button', CartRemoveButton);

function hasCompleteCartSections(sections, ids) {
  if (!sections || typeof sections !== 'object') return false;
  return ids.every((id) => typeof sections[id] === 'string' && sections[id].trim().length > 0);
}

async function ensureCartSections(state, ids, { signal } = {}) {
  const uniqueIds = Array.from(new Set((ids || []).filter(Boolean)));
  if (!uniqueIds.length) return state?.sections || {};
  if (hasCompleteCartSections(state?.sections, uniqueIds)) return state.sections;
  if (typeof fetch !== 'function') return null;
  const base = window.location?.pathname || '/';
  const opts = { credentials: 'same-origin', cache: 'no-store' };
  if (signal) opts.signal = signal;
  try {
    // Omit Accept: application/json so Shopify returns section rendering HTML rather than resource JSON.
    const res = await fetch(`${base}?sections=${uniqueIds.join(',')}`, opts);
    if (!res || !res.ok || res.redirected) return null;
    const fetched = await res.json().catch(() => null);
    if (!fetched || typeof fetched !== 'object') return null;
    const merged = {
      ...(state?.sections && typeof state.sections === 'object' ? state.sections : {}),
      ...fetched,
    };
    return hasCompleteCartSections(merged, uniqueIds) ? merged : null;
  } catch {
    return null;
  }
}

function syncCartBubbleMirrors(bubbleHtml) {
  if (!bubbleHtml || typeof document?.querySelectorAll !== 'function') return;
  document.querySelectorAll('[data-cart-bubble-mirror]').forEach((mirror) => {
    mirror.innerHTML = bubbleHtml;
  });
}

if (typeof window !== 'undefined') {
  window.YarnCartSections = {
    hasAll: hasCompleteCartSections,
    ensure: ensureCartSections,
  };
}

function snapshotCartUI(root) {
  if (!root) return null;
  const drawerItems = root.querySelector('cart-drawer-items');
  const drawerInner = root.querySelector('.drawer__inner');
  const addonsList = root.querySelector('.yarn-cart-addons__list');
  const shipBars = typeof root.querySelectorAll === 'function'
    ? Array.from(root.querySelectorAll('.yarn-cart-ship__bar'))
    : [root.querySelector('.yarn-cart-ship__bar')].filter(Boolean);
  const shipBar = shipBars.find((bar) => bar.getClientRects?.().length) || shipBars[0] || null;
  const shipRatio = shipBar ? Number(shipBar.getAttribute('aria-valuenow')) : null;
  return {
    itemsTop: drawerItems ? drawerItems.scrollTop : 0,
    innerTop: drawerInner ? drawerInner.scrollTop : 0,
    addonsLeft: addonsList ? addonsList.scrollLeft : 0,
    shipRatio: Number.isFinite(shipRatio) ? shipRatio : null,
  };
}

function restoreCartUI(root, snap) {
  if (!root || !snap) return;
  const drawerItems = root.querySelector('cart-drawer-items');
  if (drawerItems && snap.itemsTop > 0) drawerItems.scrollTop = snap.itemsTop;
  const drawerInner = root.querySelector('.drawer__inner');
  if (drawerInner && snap.innerTop > 0) drawerInner.scrollTop = snap.innerTop;
  const addonsList = root.querySelector('.yarn-cart-addons__list');
  if (addonsList && snap.addonsLeft > 0) addonsList.scrollLeft = snap.addonsLeft;
  if (snap.shipRatio !== null && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const nextBars = typeof root.querySelectorAll === 'function'
      ? Array.from(root.querySelectorAll('.yarn-cart-ship__bar'))
      : [root.querySelector('.yarn-cart-ship__bar')].filter(Boolean);
    nextBars.forEach((nextBar) => {
      const nextFill = nextBar?.querySelector('span');
      const nextRatio = nextBar ? Number(nextBar.getAttribute('aria-valuenow')) : null;
      if (nextFill && Number.isFinite(nextRatio) && nextRatio !== snap.shipRatio) {
        nextFill.style.transition = 'none';
        nextFill.style.width = `${snap.shipRatio}%`;
        void nextFill.offsetWidth;
        nextFill.style.transition = '';
        window.requestAnimationFrame(() => {
          nextFill.style.width = `${nextRatio}%`;
        });
      }
    });
  }
}

window.YarnCartUI = { snapshot: snapshotCartUI, restore: restoreCartUI };

function parseLineProperties(raw) {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    const out = {};
    if (Array.isArray(parsed)) {
      for (const pair of parsed) {
        if (Array.isArray(pair) && pair[0] && pair[1] !== '' && pair[1] != null) {
          out[String(pair[0])] = String(pair[1]);
        }
      }
    } else if (parsed && typeof parsed === 'object') {
      for (const [k, v] of Object.entries(parsed)) {
        if (k && v !== '' && v != null) out[String(k)] = String(v);
      }
    }
    return Object.keys(out).length ? out : null;
  } catch {
    return null;
  }
}

const undoTimers = new Map();
const undoTokens = new Map();

function announceCartUndo(surface, message) {
  const live = document.querySelector(`[data-yarn-cart-undo-live="${surface}"]`);
  if (!live) return;
  live.textContent = '';
  const write = () => {
    live.textContent = message;
  };
  if (typeof window.requestAnimationFrame === 'function') window.requestAnimationFrame(write);
  else write();
}

function hideCartUndo(surface, fallbackFocusEl) {
  clearTimeout(undoTimers.get(surface));
  undoTimers.delete(surface);
  const toast = document.querySelector(`[data-yarn-cart-undo="${surface}"]`);
  if (!toast || toast.hidden) return;
  if (toast.contains?.(document.activeElement)) {
    const fallback =
      (fallbackFocusEl?.isConnected && fallbackFocusEl) ||
      (surface === 'drawer'
        ? document.querySelector('cart-drawer .cart-item__name') ||
          document.querySelector('cart-drawer .drawer__inner-empty a') ||
          document.querySelector('cart-drawer .drawer__close')
        : document.querySelector('#main-cart-items .cart-item__name') ||
          document.querySelector('.cart__warnings a'));
    fallback?.focus?.({ preventScroll: true });
  }
  toast.hidden = true;
}

function showCartUndo(surface, snapshot, cartItemsInstance, fallbackFocusEl, focusUndo) {
  if (!snapshot || !snapshot.variantId) return null;
  const toast = document.querySelector(`[data-yarn-cart-undo="${surface}"]`);
  const textEl = toast?.querySelector('[data-yarn-cart-undo-text]');
  const btn = toast?.querySelector('[data-yarn-cart-undo-btn]');
  if (!toast || !textEl || !btn) return null;

  const token = (undoTokens.get(surface) || 0) + 1;
  undoTokens.set(surface, token);
  let inErrorState = false;
  let ignoreProgrammaticFocus = false;

  const tplEl = document.querySelector(`[data-yarn-cart-undo-tpl="${surface}"]`);
  const errEl = document.querySelector(`[data-yarn-cart-undo-err="${surface}"]`);
  const tpl = tplEl?.textContent?.trim() || '__TITLE__';
  const message = tpl.replace('__TITLE__', () => snapshot.title || '');
  textEl.textContent = message;
  btn.hidden = false;
  btn.removeAttribute?.('aria-disabled');
  toast.hidden = false;
  announceCartUndo(surface, message);

  const scheduleHide = (ms = 10000) => {
    clearTimeout(undoTimers.get(surface));
    undoTimers.set(
      surface,
      setTimeout(() => {
        if (undoTokens.get(surface) === token) hideCartUndo(surface, fallbackFocusEl);
      }, ms)
    );
  };
  scheduleHide(10000);

  toast.onpointerenter = (e) => {
    if (e?.pointerType === 'mouse') clearTimeout(undoTimers.get(surface));
  };
  toast.onpointerleave = (e) => {
    if (e?.pointerType === 'mouse') scheduleHide(inErrorState ? 5000 : 4000);
  };
  toast.onfocusin = (e) => {
    if (ignoreProgrammaticFocus) {
      ignoreProgrammaticFocus = false;
      return;
    }
    const target = e?.target;
    if (!target?.matches || target.matches(':focus-visible')) {
      clearTimeout(undoTimers.get(surface));
    }
  };
  toast.onfocusout = () => {
    ignoreProgrammaticFocus = false;
    if (toast.hidden) return;
    if (!inErrorState) scheduleHide(4000);
  };

  if (typeof focusUndo === 'function') {
    ignoreProgrammaticFocus = true;
    try {
      focusUndo(btn);
    } finally {
      ignoreProgrammaticFocus = false;
    }
  }

  btn.onclick = () => {
    if (btn.getAttribute?.('aria-disabled') === 'true') return;
    btn.setAttribute?.('aria-disabled', 'true');
    clearTimeout(undoTimers.get(surface));
    const runUndo = () => {
      const itemPayload = { id: snapshot.variantId, quantity: snapshot.quantity };
      if (snapshot.properties) itemPayload.properties = snapshot.properties;
      const body = { items: [itemPayload], sections_url: window.location.pathname };
      const drawer = surface === 'drawer' ? document.querySelector('cart-drawer') : null;
      const pageSections = surface === 'page' && cartItemsInstance ? cartItemsInstance.getSectionsToRender() : null;
      if (drawer) {
        body.sections = drawer.getSectionsToRender().map((s) => s.id);
      } else if (pageSections) {
        body.sections = pageSections.map((s) => s.section);
      }
      const addRoot = window.routes?.cart_add_url || '/cart/add';
      return fetch(`${addRoot}.js`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body),
      })
        .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
        .then(({ ok, data }) => {
          if (!ok || data?.errors) throw new Error(data?.description || data?.errors || 'Undo failed');
          if (undoTokens.get(surface) === token) hideCartUndo(surface);
          if (drawer && drawer.getSectionsToRender().every((s) => data.sections?.[s.id])) {
            drawer.classList.remove('is-empty');
            if (drawer.classList.contains?.('active') !== false) {
              drawer.renderContents({ ...data, id: snapshot.variantId });
            } else {
              drawer.getSectionsToRender().forEach((section) => {
                const el = section.selector
                  ? document.querySelector(section.selector)
                  : document.getElementById(section.id);
                if (el && drawer.getSectionInnerHTML) {
                  const nextHtml = drawer.getSectionInnerHTML(data.sections[section.id], section.selector);
                  if (nextHtml) el.innerHTML = nextHtml;
                }
              });
            }
          } else if (pageSections && cartItemsInstance) {
            cartItemsInstance.classList.remove('is-empty');
            document.getElementById('main-cart-footer')?.classList.remove('is-empty');
            document.querySelector('cart-drawer')?.classList.remove('is-empty');
            pageSections.forEach((section) => {
              const host = document.getElementById(section.id);
              if (!host || !data.sections?.[section.section]) return;
              const target = host.querySelector(section.selector) || host;
              const nextHtml = cartItemsInstance.getSectionInnerHTML(data.sections[section.section], section.selector);
              if (nextHtml !== null) {
                target.innerHTML = nextHtml;
                if (section.section === 'cart-icon-bubble') syncCartBubbleMirrors(nextHtml);
              }
            });
            const restoredLink =
              document.querySelector(`#main-cart-items .cart-item[data-item-variant-id="${snapshot.variantId}"] .cart-item__name`) ||
              document.querySelector('#main-cart-items .cart-item__name');
            restoredLink?.focus({ preventScroll: true });
            restoredLink?.scrollIntoView?.({ block: 'nearest' });
          } else {
            window.location.reload();
          }
          if (typeof publish === 'function' && typeof PUB_SUB_EVENTS !== 'undefined') {
            publish(PUB_SUB_EVENTS.cartUpdate, { source: 'cart-items', cartData: data, variantId: snapshot.variantId });
          }
        })
        .catch(() => {
          if (undoTokens.get(surface) !== token) return;
          if (drawer && drawer.classList.contains?.('active') === false) return;
          inErrorState = true;
          const errMsg = errEl?.textContent?.trim() || window.cartStrings?.error || '';
          textEl.textContent = errMsg;
          announceCartUndo(surface, errMsg);
          if (document.activeElement === btn) {
            textEl.focus?.({ preventScroll: true });
          }
          btn.hidden = true;
          toast.hidden = false;
          scheduleHide(5000);
        });
    };
    CartItems.mutationQueue = CartItems.mutationQueue.then(runUndo, runUndo);
  };
  return btn;
}

window.YarnCartUndo = { parseLineProperties, show: showCartUndo, hide: hideCartUndo };

const CartItemsBase = window.StandardEvents?.createViewEventElement
  ? window.StandardEvents.createViewEventElement(HTMLElement)
  : HTMLElement;

class CartItems extends CartItemsBase {
  constructor() {
    super();
    this.isDrawer = this.tagName === 'CART-DRAWER-ITEMS';
    this.lineItemStatusElement = this.isDrawer
      ? document.getElementById('CartDrawer-LineItemStatus') || document.getElementById('shopping-cart-line-item-status')
      : document.getElementById('shopping-cart-line-item-status') || document.getElementById('CartDrawer-LineItemStatus');

    // Per-line debounce map so rapid edits on different rows never cancel each other.
    this.lineTimers = new Map();
    this.addEventListener('change', (event) => {
      const target = event.target;
      const key = target?.dataset?.quantityLineKey || target?.dataset?.index || 'default';
      clearTimeout(this.lineTimers.get(key));
      this.lineTimers.set(
        key,
        setTimeout(() => {
          this.lineTimers.delete(key);
          this.onChange(event);
        }, ON_CHANGE_DEBOUNCE_TIMER)
      );
    });
  }

  cartUpdateUnsubscriber = undefined;

  static pendingCartDataPromise = null;
  static mutationQueue = Promise.resolve();

  connectedCallback() {
    // The factory base class auto-dispatches cart:view from the
    // `view-event-payload` attribute (Liquid filter output). The drawer
    // sets `view-event-trigger="manual"` to skip auto-dispatch.
    super.connectedCallback?.();

    this.cartUpdateUnsubscriber = subscribe(PUB_SUB_EVENTS.cartUpdate, (event) => {
      const isDrawer = this.isDrawer || this.tagName === 'CART-DRAWER-ITEMS';
      if (isDrawer && event.source === 'cart-drawer-items') return;
      if (!isDrawer && event.source === 'cart-items') return;
      if (isDrawer && (event.source === 'product-form' || event.source === 'yarn-cart-quick-add' || event.source === 'yarn-card' || event.source === 'yarn-kit-page')) return;
      return this.onCartUpdate();
    });
  }

  // Fetches the full cart shape (used to resolve the cart:lines-update event
  // promise after /cart/add.js, which only returns the added line — not the
  // post-mutation cart aggregates). De-duplicated across concurrent callers.
  static fetchCartData() {
    if (!CartItems.pendingCartDataPromise) {
      const pendingCartDataPromise = fetch(`${routes.cart_url}.json`)
        .then((response) => response.json())
        .catch(() => null)
        .finally(() => {
          if (CartItems.pendingCartDataPromise === pendingCartDataPromise) CartItems.pendingCartDataPromise = null;
        });

      CartItems.pendingCartDataPromise = pendingCartDataPromise;
    }
    return CartItems.pendingCartDataPromise;
  }

  disconnectedCallback() {
    this.lineTimers?.forEach((t) => clearTimeout(t));
    this.lineTimers?.clear();
    if (this.cartUpdateUnsubscriber) {
      this.cartUpdateUnsubscriber();
    }
  }

  resetQuantityInput(id) {
    const input = this.querySelector(`#Quantity-${id}`) || this.querySelector(`#Drawer-quantity-${id}`);
    if (!input) return;
    input.value = input.getAttribute('value');
    this.isEnterPressed = false;
  }

  setValidity(event, index, message) {
    event.target.setCustomValidity(message);
    event.target.reportValidity();
    this.resetQuantityInput(index);
    event.target.select();
  }

  validateQuantity(event) {
    const inputValue = parseInt(event.target.value, 10);
    const index = event.target.dataset.index;
    const minAttr = parseInt(event.target.min, 10);
    const dataMin = parseInt(event.target.dataset.min, 10);
    const maxAttr = event.target.max !== '' ? parseInt(event.target.max, 10) : NaN;
    const stepAttr = parseInt(event.target.step, 10) || 1;
    let message = '';

    if (Number.isNaN(inputValue) || inputValue < 0) {
      message = window.quickOrderListStrings.min_error.replace('[min]', event.target.dataset.min || '1');
    } else if (inputValue === 0 && minAttr === 0) {
      // Allow stepping down from 1 -> 0 to remove the line item cleanly.
      message = '';
    } else if (!Number.isNaN(dataMin) && inputValue < dataMin) {
      message = window.quickOrderListStrings.min_error.replace('[min]', event.target.dataset.min);
    } else if (!Number.isNaN(maxAttr) && inputValue > maxAttr) {
      message = window.quickOrderListStrings.max_error.replace('[max]', event.target.max);
    } else if (inputValue > 0 && inputValue % stepAttr !== 0) {
      message = window.quickOrderListStrings.step_error.replace('[step]', event.target.step);
    }

    if (message) {
      this.setValidity(event, index, message);
    } else {
      event.target.setCustomValidity('');
      event.target.reportValidity();
      this.updateQuantity(
        index,
        inputValue,
        event,
        document.activeElement?.getAttribute?.('name'),
        event.target.dataset.quantityVariantId,
        event.target.dataset.quantityLineKey
      );
    }
  }

  onChange(event) {
    this.validateQuantity(event);
  }

  onCartUpdate() {
    if (this.tagName === 'CART-DRAWER-ITEMS') {
      return fetch(`${routes.cart_url}?section_id=cart-drawer`)
        .then((response) => response.text())
        .then((responseText) => {
          const drawerRoot = document.querySelector('cart-drawer');
          const snap = snapshotCartUI(drawerRoot);
          const html = new DOMParser().parseFromString(responseText, 'text/html');
          const selectors = ['cart-drawer-items', '.cart-drawer__footer'];
          for (const selector of selectors) {
            const targetElement = document.querySelector(selector);
            const sourceElement = html.querySelector(selector);
            if (targetElement && sourceElement) {
              targetElement.replaceWith(sourceElement);
            }
          }
          restoreCartUI(drawerRoot, snap);
        })
        .catch((e) => {
          console.error(e);
        });
    } else {
      const footerEl = document.getElementById('main-cart-footer');
      const itemsSectionId = document.getElementById('main-cart-items')?.dataset.id || 'main-cart-items';
      const footerSectionId = footerEl?.dataset.id || 'main-cart-footer';
      const snap = snapshotCartUI(document.getElementById('MainContent') || document.body);
      return Promise.all([
        fetch(`${routes.cart_url}?section_id=${itemsSectionId}`).then((r) => r.text()),
        footerEl ? fetch(`${routes.cart_url}?section_id=${footerSectionId}`).then((r) => r.text()) : Promise.resolve(''),
      ])
        .then(([itemsText, footerText]) => {
          const itemsDoc = new DOMParser().parseFromString(itemsText, 'text/html');
          const sourceQty = itemsDoc.querySelector('cart-items');
          if (sourceQty) {
            this.innerHTML = sourceQty.innerHTML;
            this.classList.toggle('is-empty', sourceQty.classList.contains('is-empty'));
          }
          if (footerEl && footerText) {
            const footerDoc = new DOMParser().parseFromString(footerText, 'text/html');
            const sourceFooter = footerDoc.getElementById('main-cart-footer');
            const sourceContents = sourceFooter?.querySelector('.js-contents');
            const targetContents = footerEl.querySelector('.js-contents');
            if (sourceContents && targetContents) targetContents.innerHTML = sourceContents.innerHTML;
            if (sourceFooter) footerEl.classList.toggle('is-empty', sourceFooter.classList.contains('is-empty'));
          }
          restoreCartUI(document.getElementById('MainContent') || document.body, snap);
        })
        .catch((e) => {
          console.error(e);
        });
    }
  }

  getSectionsToRender() {
    return [
      {
        id: 'main-cart-items',
        section: document.getElementById('main-cart-items').dataset.id,
        selector: '.js-contents',
      },
      {
        id: 'cart-icon-bubble',
        section: 'cart-icon-bubble',
        selector: '.shopify-section',
      },
      {
        id: 'cart-live-region-text',
        section: 'cart-live-region-text',
        selector: '.shopify-section',
      },
      {
        id: 'main-cart-footer',
        section: document.getElementById('main-cart-footer').dataset.id,
        selector: '.js-contents',
      },
    ];
  }

  updateQuantity(line, quantity, event, name, variantId, explicitLineKey) {
    const eventTarget = event?.currentTarget instanceof CartRemoveButton ? 'clear' : 'change';
    const cartPerformanceUpdateMarker = CartPerformance.createStartingMarker(`${eventTarget}:user-action`);

    const quantityInput = this.isDrawer
      ? this.querySelector(`#Drawer-quantity-${line}`)
      : this.querySelector(`#Quantity-${line}`);
    const lineVariantId = variantId || quantityInput?.dataset.quantityVariantId;
    const lineKey = explicitLineKey || quantityInput?.dataset.quantityLineKey;
    const rowEl = this.isDrawer
      ? document.getElementById(`CartDrawer-Item-${line}`)
      : document.getElementById(`CartItem-${line}`);
    const removedSnapshot =
      quantity === 0 && rowEl
        ? {
            variantId: Number(rowEl.dataset.itemVariantId || lineVariantId),
            quantity: Math.max(1, Number(rowEl.dataset.itemQuantity || quantityInput?.getAttribute('value') || 1)),
            title: rowEl.dataset.itemTitle || rowEl.querySelector('.cart-item__name')?.textContent?.trim() || '',
            properties: parseLineProperties(rowEl.dataset.itemProperties),
          }
        : null;

    const runMutation = () => {
      this.enableLoading(line);

      const action = quantity === 0 ? 'remove' : 'update';
      const linesUpdateDeferred = this.createCartLinesUpdateEvent(action, lineVariantId, quantity, lineKey);

      // Cache sections before the fetch so we read dataset.id while elements still exist in the DOM
      const sectionsToRender = this.getSectionsToRender();

      const requestPayload = {
        quantity,
        sections: sectionsToRender.map((section) => section.section),
        sections_url: window.location.pathname,
      };
      if (lineKey) {
        requestPayload.id = lineKey;
      } else {
        requestPayload.line = line;
      }
      const body = JSON.stringify(requestPayload);

      return fetch(`${routes.cart_change_url}`, { ...fetchConfig(), ...{ body } })
        .then((response) => {
          return response.text();
        })
        .then(async (state) => {
          const parsedState = JSON.parse(state);

          if (parsedState.errors) {
            this.dispatchCartErrorEvent(parsedState.errors, 'INVALID');
            linesUpdateDeferred?.reject(new Error(parsedState.errors));
          } else {
            this.resolveCartLinesUpdate(linesUpdateDeferred, parsedState);
          }

          if (!parsedState.errors && sectionsToRender.length) {
            const requiredIds = sectionsToRender.map((section) => section.section);
            if (!hasCompleteCartSections(parsedState.sections, requiredIds)) {
              const recovered = await ensureCartSections(parsedState, requiredIds);
              if (!recovered) {
                if (typeof window?.location?.reload === 'function') window.location.reload();
                return;
              }
              parsedState.sections = recovered;
            }
          }

          CartPerformance.measure(`${eventTarget}:paint-updated-sections`, () => {
            const isDrawer = this.isDrawer || this.tagName === 'CART-DRAWER-ITEMS';
            const surfaceRoot = isDrawer ? document.querySelector('cart-drawer') : this.closest('#main-cart-items') || this;
            const primaryQtyId = isDrawer ? `Drawer-quantity-${line}` : `Quantity-${line}`;
            const quantityElement =
              (this.isConnected !== false && this.querySelector(`#${primaryQtyId}`)) ||
              document.getElementById(primaryQtyId);
            const items = surfaceRoot ? surfaceRoot.querySelectorAll('.cart-item') : document.querySelectorAll('.cart-item');

            if (parsedState.errors) {
              if (quantityElement) quantityElement.value = quantityElement.getAttribute('value');
              this.updateLiveRegions(line, parsedState.errors);
              return;
            }

            const snap = snapshotCartUI(this.isDrawer ? document.querySelector('cart-drawer') : document.querySelector('#MainContent'));

            this.classList.toggle('is-empty', parsedState.item_count === 0);
            const cartDrawerWrapper = document.querySelector('cart-drawer');
            const cartFooter = document.getElementById('main-cart-footer');
            const activeDrawer = this.isDrawer && cartDrawerWrapper?.classList.contains('active') ? cartDrawerWrapper : null;

            if (cartFooter) cartFooter.classList.toggle('is-empty', parsedState.item_count === 0);
            if (cartDrawerWrapper) cartDrawerWrapper.classList.toggle('is-empty', parsedState.item_count === 0);

            sectionsToRender.forEach((section) => {
              const host = document.getElementById(section.id);
              if (!host || !parsedState.sections?.[section.section]) return;
              const elementToReplace = host.querySelector(section.selector) || host;
              const nextHtml = this.getSectionInnerHTML(parsedState.sections[section.section], section.selector);
              if (nextHtml !== null) {
                elementToReplace.innerHTML = nextHtml;
                if (section.section === 'cart-icon-bubble') syncCartBubbleMirrors(nextHtml);
              }
            });

            restoreCartUI(this.isDrawer ? document.querySelector('cart-drawer') : document.querySelector('#MainContent'), snap);

            const matchedItem = lineKey
              ? parsedState.items.find((it) => it.key === lineKey)
              : parsedState.items[line - 1];
            const updatedValue = matchedItem ? matchedItem.quantity : undefined;
            let message = '';
            if (
              quantityElement &&
              items.length === parsedState.items.length &&
              updatedValue !== parseInt(quantityElement.value, 10)
            ) {
              if (typeof updatedValue === 'undefined') {
                message = window.cartStrings.error;
              } else {
                message = window.cartStrings.quantityError.replace('[quantity]', updatedValue);
              }
            }
            this.updateLiveRegions(line, message);

            const fallbackFocusEl = parsedState.item_count === 0
              ? (activeDrawer
                  ? activeDrawer.querySelector('.drawer__inner-empty a')
                  : document.querySelector('.cart__warnings a'))
              : (activeDrawer
                  ? (document.getElementById(`CartDrawer-Item-${Math.max(1, Number(line) - 1)}`) || activeDrawer.querySelector('.cart-item'))?.querySelector('.cart-item__name') || activeDrawer.querySelector('.drawer__close')
                  : (document.getElementById(`CartItem-${Math.max(1, Number(line) - 1)}`) || document.querySelector('#main-cart-items .cart-item'))?.querySelector('.cart-item__name'));

            const undoBtn = removedSnapshot
              ? showCartUndo(this.isDrawer ? 'drawer' : 'page', removedSnapshot, this, fallbackFocusEl, (btnEl) => {
                  if (activeDrawer) {
                    trapFocus(activeDrawer, btnEl, { preventScroll: true });
                  } else {
                    btnEl.focus({ preventScroll: true });
                  }
                })
              : null;

            const lineId = this.isDrawer ? `CartDrawer-Item-${line}` : `CartItem-${line}`;
            const lineItem = document.getElementById(lineId);
            const focusTarget = lineItem && name ? lineItem.querySelector(`[name="${name}"]`) : null;
            if (undoBtn) {
              // Focus already moved to undo button inside showCartUndo (covers both trash and 1->0 minus removal).
            } else if (focusTarget) {
              activeDrawer
                ? trapFocus(activeDrawer, focusTarget, { preventScroll: true })
                : focusTarget.focus({ preventScroll: true });
            } else if (parsedState.item_count === 0) {
              if (activeDrawer && activeDrawer.querySelector('.drawer__inner-empty')) {
                trapFocus(activeDrawer.querySelector('.drawer__inner-empty'), fallbackFocusEl, { preventScroll: true });
              } else {
                fallbackFocusEl?.focus({ preventScroll: true });
              }
            } else if (activeDrawer) {
              if (fallbackFocusEl) {
                trapFocus(activeDrawer, fallbackFocusEl, { preventScroll: true });
                fallbackFocusEl.scrollIntoView?.({ block: 'nearest' });
              }
            } else if (fallbackFocusEl) {
              fallbackFocusEl.focus({ preventScroll: true });
              fallbackFocusEl.scrollIntoView?.({ block: 'nearest' });
            }
          });

          const updateSource = this.isDrawer || this.tagName === 'CART-DRAWER-ITEMS' ? 'cart-drawer-items' : 'cart-items';
          publish(PUB_SUB_EVENTS.cartUpdate, { source: updateSource, cartData: parsedState, variantId: variantId });
        })
        .catch((e) => {
          this.querySelectorAll('.loading__spinner').forEach((overlay) => overlay.classList.add('hidden'));
          const errors = this.isDrawer
            ? document.getElementById('CartDrawer-CartErrors')
            : document.getElementById('cart-errors');
          if (errors) errors.textContent = window.cartStrings.error;
          this.dispatchCartErrorEvent(window.cartStrings.error, 'SERVICE_UNAVAILABLE');
          linesUpdateDeferred?.reject(e);
        })
        .finally(() => {
          this.disableLoading(line);
          CartPerformance.measureFromMarker(`${eventTarget}:user-action`, cartPerformanceUpdateMarker);
        });
    };

    CartItems.mutationQueue = CartItems.mutationQueue.then(runMutation, runMutation);
    return CartItems.mutationQueue;
  }

  createCartLinesUpdateEvent(action, variantId, quantity, lineKey) {
    const { CartLinesUpdateEvent } = window.StandardEvents || {};
    if (!CartLinesUpdateEvent || !variantId) return null;
    // No AJAX line key on the row — likely cached HTML rendered before this
    // attribute landed. Skip dispatch rather than emit an event with id: ''.
    if (!lineKey) return null;

    const deferred = CartLinesUpdateEvent.createPromise();
    this.dispatchEvent(
      new CartLinesUpdateEvent({
        action,
        context: 'cart',
        lines: [{ id: lineKey, quantity }],
        promise: deferred.promise,
      })
    );
    return deferred;
  }

  resolveCartLinesUpdate(deferred, parsedState) {
    if (!deferred) return;
    const { CartLinesUpdateEvent } = window.StandardEvents || {};
    if (!CartLinesUpdateEvent) return;

    deferred.resolve({ cart: CartLinesUpdateEvent.createCartFromAjaxResponse(parsedState) });
  }

  dispatchCartErrorEvent(message, code) {
    const { CartErrorEvent } = window.StandardEvents || {};
    if (!CartErrorEvent) return;
    this.dispatchEvent(new CartErrorEvent({ error: message, code }));
  }

  updateLiveRegions(line, message) {
    const isDrawer = this.isDrawer || this.tagName === 'CART-DRAWER-ITEMS';
    const primaryErrorId = isDrawer ? `CartDrawer-LineItemError-${line}` : `Line-item-error-${line}`;
    const lineItemError =
      (this.isConnected !== false && this.querySelector(`#${primaryErrorId}`)) ||
      document.getElementById(primaryErrorId);
    const errorText = lineItemError?.querySelector('.cart-item__error-text');
    if (errorText) errorText.textContent = message;

    this.lineItemStatusElement?.setAttribute('aria-hidden', true);

    const cartStatus = isDrawer
      ? document.getElementById('CartDrawer-LiveRegionText') || document.getElementById('cart-live-region-text')
      : document.getElementById('cart-live-region-text') || document.getElementById('CartDrawer-LiveRegionText');
    if (!cartStatus) return;
    cartStatus.setAttribute('aria-hidden', false);

    setTimeout(() => {
      cartStatus.setAttribute('aria-hidden', true);
    }, 1000);
  }

  getSectionInnerHTML(html, selector) {
    if (typeof html !== 'string' || !html) return null;
    return new DOMParser().parseFromString(html, 'text/html').querySelector(selector)?.innerHTML ?? null;
  }

  enableLoading(line) {
    const container = this.isDrawer
      ? document.getElementById('CartDrawer-CartItems')
      : document.getElementById('main-cart-items');
    container?.classList.add('cart__items--disabled');

    const rowSelector = this.isDrawer ? `#CartDrawer-Item-${line} .loading__spinner` : `#CartItem-${line} .loading__spinner`;
    this.querySelectorAll(rowSelector).forEach((overlay) => overlay.classList.remove('hidden'));

    this.lineItemStatusElement?.setAttribute('aria-hidden', false);
  }

  disableLoading(line) {
    const container = this.isDrawer
      ? document.getElementById('CartDrawer-CartItems')
      : document.getElementById('main-cart-items');
    container?.classList.remove('cart__items--disabled');

    const rowSelector = this.isDrawer ? `#CartDrawer-Item-${line} .loading__spinner` : `#CartItem-${line} .loading__spinner`;
    this.querySelectorAll(rowSelector).forEach((overlay) => overlay.classList.add('hidden'));
  }
}

customElements.define('cart-items', CartItems);

if (!customElements.get('cart-note')) {
  customElements.define(
    'cart-note',
    class CartNote extends HTMLElement {
      constructor() {
        super();

        this.addEventListener(
          'input',
          debounce((event) => {
            const newNote = event.target.value;
            const noteDeferred = this.dispatchNoteUpdateEvent(newNote);

            const body = JSON.stringify({ note: newNote });
            fetch(`${routes.cart_update_url}`, { ...fetchConfig(), ...{ body } })
              .then((r) => r.json())
              .then((cart) => {
                if (!cart || cart.errors) {
                  throw Object.assign(new Error(cart?.errors), { code: 'INVALID' });
                }

                if (noteDeferred) {
                  const { CartNoteUpdateEvent } = window.StandardEvents || {};
                  if (CartNoteUpdateEvent) {
                    noteDeferred.resolve({ cart: CartNoteUpdateEvent.createCartFromAjaxResponse(cart) });
                  }
                }
                CartPerformance.measureFromEvent('note-update:user-action', event);
              })
              .catch((e) => {
                noteDeferred?.reject(e);
                const { CartErrorEvent } = window.StandardEvents || {};
                if (CartErrorEvent) {
                  this.dispatchEvent(
                    new CartErrorEvent({
                      error: e.message || 'Note update failed',
                      code: e.code || 'SERVICE_UNAVAILABLE',
                    })
                  );
                }
              });
          }, ON_CHANGE_DEBOUNCE_TIMER)
        );
      }

      dispatchNoteUpdateEvent(newNote) {
        const { CartNoteUpdateEvent } = window.StandardEvents || {};
        if (!CartNoteUpdateEvent) return null;

        const context = this.closest('dialog') || this.closest('cart-drawer') ? 'dialog' : 'cart';
        const deferred = CartNoteUpdateEvent.createPromise();

        this.dispatchEvent(
          new CartNoteUpdateEvent({
            context,
            note: newNote,
            promise: deferred.promise,
          })
        );

        return deferred;
      }
    }
  );
}

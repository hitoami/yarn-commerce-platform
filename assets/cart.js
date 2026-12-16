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

function snapshotCartUI(root) {
  if (!root) return null;
  const drawerItems = root.querySelector('cart-drawer-items');
  const drawerInner = root.querySelector('.drawer__inner');
  const addonsList = root.querySelector('.yarn-cart-addons__list');
  const shipBar = root.querySelector('.yarn-cart-ship__bar');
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
    const nextBar = root.querySelector('.yarn-cart-ship__bar');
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
  }
}

window.YarnCartUI = { snapshot: snapshotCartUI, restore: restoreCartUI };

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
      if (event.source === 'cart-items') return;
      if (this.isDrawer && (event.source === 'yarn-cart-quick-add' || event.source === 'yarn-card')) return;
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
      return fetch(`${routes.cart_url}?section_id=main-cart-items`)
        .then((response) => response.text())
        .then((responseText) => {
          const html = new DOMParser().parseFromString(responseText, 'text/html');
          const sourceQty = html.querySelector('cart-items');
          if (sourceQty) this.innerHTML = sourceQty.innerHTML;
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
        .then((state) => {
          const parsedState = JSON.parse(state);

          if (parsedState.errors) {
            this.dispatchCartErrorEvent(parsedState.errors, 'INVALID');
            linesUpdateDeferred?.reject(new Error(parsedState.errors));
          } else {
            this.resolveCartLinesUpdate(linesUpdateDeferred, parsedState);
          }

          CartPerformance.measure(`${eventTarget}:paint-updated-sections`, () => {
            const surfaceRoot = this.isDrawer ? document.querySelector('cart-drawer') : this.closest('#main-cart-items') || this;
            const quantityElement = this.isDrawer
              ? document.getElementById(`Drawer-quantity-${line}`)
              : document.getElementById(`Quantity-${line}`);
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
              if (nextHtml !== null) elementToReplace.innerHTML = nextHtml;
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

            const lineId = this.isDrawer ? `CartDrawer-Item-${line}` : `CartItem-${line}`;
            const lineItem = document.getElementById(lineId);
            const focusTarget = lineItem && name ? lineItem.querySelector(`[name="${name}"]`) : null;
            if (focusTarget) {
              activeDrawer
                ? trapFocus(activeDrawer, focusTarget, { preventScroll: true })
                : focusTarget.focus({ preventScroll: true });
            } else if (parsedState.item_count === 0) {
              if (activeDrawer && activeDrawer.querySelector('.drawer__inner-empty')) {
                trapFocus(activeDrawer.querySelector('.drawer__inner-empty'), activeDrawer.querySelector('a'), { preventScroll: true });
              } else {
                document.querySelector('.cart__warnings a')?.focus({ preventScroll: true });
              }
            } else if (activeDrawer) {
              const fallbackRow =
                document.getElementById(`CartDrawer-Item-${Math.max(1, Number(line) - 1)}`) ||
                activeDrawer.querySelector('.cart-item');
              const target = fallbackRow?.querySelector('.cart-item__name') || activeDrawer.querySelector('.drawer__close');
              if (target) trapFocus(activeDrawer, target, { preventScroll: true });
            } else {
              const fallbackRow =
                document.getElementById(`CartItem-${Math.max(1, Number(line) - 1)}`) ||
                document.querySelector('#main-cart-items .cart-item');
              fallbackRow?.querySelector('.cart-item__name')?.focus({ preventScroll: true });
            }
          });

          publish(PUB_SUB_EVENTS.cartUpdate, { source: 'cart-items', cartData: parsedState, variantId: variantId });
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
    const lineItemError = this.isDrawer
      ? document.getElementById(`CartDrawer-LineItemError-${line}`)
      : document.getElementById(`Line-item-error-${line}`);
    const errorText = lineItemError?.querySelector('.cart-item__error-text');
    if (errorText) errorText.textContent = message;

    this.lineItemStatusElement?.setAttribute('aria-hidden', true);

    const cartStatus = this.isDrawer
      ? document.getElementById('CartDrawer-LiveRegionText') || document.getElementById('cart-live-region-text')
      : document.getElementById('cart-live-region-text') || document.getElementById('CartDrawer-LiveRegionText');
    if (!cartStatus) return;
    cartStatus.setAttribute('aria-hidden', false);

    setTimeout(() => {
      cartStatus.setAttribute('aria-hidden', true);
    }, 1000);
  }

  getSectionInnerHTML(html, selector) {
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

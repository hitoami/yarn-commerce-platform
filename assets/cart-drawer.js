const ADDR_PASTE_STORAGE_KEY = 'yarn_jp_addr_paste_v2';

class CartDrawer extends HTMLElement {
  constructor() {
    super();

    this._bfcacheToken = 0;
    this._bfcacheAbort = null;
    this._renderToken = 0;
    this._renderAbort = null;
    this._sheetTouchStart = null;
    this.addEventListener('keyup', (evt) => evt.code === 'Escape' && this.close());
    this.addEventListener('click', (evt) => {
      if (evt.target?.closest?.('[data-cart-drawer-continue]')) this.close();
    });
    this.addEventListener(
      'touchstart',
      (evt) => {
        if (!this.classList.contains('active') || evt.touches?.length !== 1) {
          this._sheetTouchStart = null;
          return;
        }
        const target = evt.target;
        if (!target?.closest?.('.yarn-cart-drawer__handle, .drawer__header') || target.closest('a, button')) {
          this._sheetTouchStart = null;
          return;
        }
        this._sheetTouchStart = { x: evt.touches[0].clientX, y: evt.touches[0].clientY };
      },
      { passive: true }
    );
    this.addEventListener(
      'touchcancel',
      () => {
        this._sheetTouchStart = null;
      },
      { passive: true }
    );
    this.addEventListener(
      'touchend',
      (evt) => {
        if (!this._sheetTouchStart || evt.changedTouches?.length !== 1) return;
        const dy = evt.changedTouches[0].clientY - this._sheetTouchStart.y;
        const dx = Math.abs(evt.changedTouches[0].clientX - this._sheetTouchStart.x);
        this._sheetTouchStart = null;
        if (dy > 80 && dy > dx * 1.4) this.close();
      },
      { passive: true }
    );
    this.querySelector('#CartDrawer-Overlay')?.addEventListener('click', this.close.bind(this));
    this.setHeaderCartIconAccessibility();
    this.scheduleAddressPastePreload();
    if (typeof subscribe === 'function' && typeof PUB_SUB_EVENTS !== 'undefined') {
      this._cartUpdateUnsub = subscribe(PUB_SUB_EVENTS.cartUpdate, () => this.cancelBfcacheRefresh());
    }
    window.addEventListener('pageshow', (event) => {
      if (!event.persisted) return;
      if (this.classList.contains('active')) this.close({ fromBfcache: true });
      this.refreshOnBfcache();
    });
  }

  ensureAddressPasteLoaded() {
    if (window.yarnAddressPaste) {
      window.yarnAddressPaste.init?.();
      return;
    }
    const src = this.dataset?.addressPasteSrc;
    if (!src || window.__yarnAddressPasteLoading) return;
    if (document.querySelector('script[data-yarn-address-paste-script], script[src*="yarn-address-paste.js"]')) {
      return;
    }
    window.__yarnAddressPasteLoading = true;
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.dataset.yarnAddressPasteScript = '1';
    script.addEventListener(
      'error',
      () => {
        window.__yarnAddressPasteLoading = false;
        script.remove();
      },
      { once: true }
    );
    document.head.appendChild(script);
  }

  scheduleAddressPastePreload() {
    let hasStored = false;
    try {
      hasStored = Boolean(window.sessionStorage?.getItem(ADDR_PASTE_STORAGE_KEY));
    } catch {
      hasStored = false;
    }
    if (!hasStored) return;
    const load = () => this.ensureAddressPasteLoaded();
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(load, { timeout: 2000 });
    } else {
      setTimeout(load, 200);
    }
  }

  cancelBfcacheRefresh() {
    this._bfcacheToken = (this._bfcacheToken || 0) + 1;
    this._bfcacheAbort?.abort();
    this._bfcacheAbort = null;
  }

  syncSections(sections) {
    if (!sections || typeof sections !== 'object') return false;
    let updated = false;
    const bubbleRaw = sections['cart-icon-bubble'];
    if (typeof bubbleRaw === 'string' && bubbleRaw) {
      const bubbleHtml = this.getSectionInnerHTML(bubbleRaw, '.shopify-section');
      if (bubbleHtml) {
        const bubble = document.getElementById('cart-icon-bubble');
        if (bubble) {
          bubble.innerHTML = bubbleHtml;
          updated = true;
        }
        if (typeof document.querySelectorAll === 'function') {
          document.querySelectorAll('[data-cart-bubble-mirror]').forEach((mirror) => {
            mirror.innerHTML = bubbleHtml;
            updated = true;
          });
        }
      }
    }
    const drawerRaw = sections['cart-drawer'];
    if (typeof drawerRaw === 'string' && drawerRaw) {
      const drawerTarget = document.getElementById('CartDrawer');
      const parsedDrawer = new DOMParser().parseFromString(drawerRaw, 'text/html');
      const nextDrawerEl = parsedDrawer.querySelector('cart-drawer');
      const nextInner = parsedDrawer.querySelector('#CartDrawer')?.innerHTML ?? null;
      if (drawerTarget && nextInner) {
        const snap = window.YarnCartUI?.snapshot(this);
        drawerTarget.innerHTML = nextInner;
        const isEmpty = Boolean(nextDrawerEl?.classList.contains('is-empty'));
        this.classList.toggle('is-empty', isEmpty);
        this.querySelector('.drawer__inner')?.classList.toggle('is-empty', isEmpty);
        this.querySelector('#CartDrawer-Overlay')?.addEventListener('click', this.close.bind(this));
        window.YarnCartUI?.restore(this, snap);
        if (this.classList.contains('active') && !this.contains(document.activeElement)) {
          this.trapDrawerFocus();
        }
        if (!isEmpty) this.scheduleAddressPastePreload();
        updated = true;
      }
    }
    return updated;
  }

  refreshOnBfcache() {
    if (typeof fetch !== 'function') return;
    this.cancelBfcacheRefresh();
    const token = this._bfcacheToken;
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    this._bfcacheAbort = ctrl;
    const base = window.location.pathname || '/';
    const fetchOpts = {
      credentials: 'same-origin',
      cache: 'no-store',
    };
    if (ctrl) fetchOpts.signal = ctrl.signal;
    // Omit `Accept: application/json`: Shopify content-negotiates /products/*, /collections/*,
    // /pages/*, and /cart to resource JSON and ignores ?sections=.
    fetch(`${base}?sections=cart-icon-bubble,cart-drawer`, fetchOpts)
      .then((res) => (res.ok ? res.json() : null))
      .then((sections) => {
        if (ctrl?.signal.aborted || token !== this._bfcacheToken) return;
        this.syncSections(sections);
      })
      .catch(() => {})
      .finally(() => {
        if (this._bfcacheAbort === ctrl) this._bfcacheAbort = null;
      });
  }

  setHeaderCartIconAccessibility() {
    const mirrors = typeof document.querySelectorAll === 'function'
      ? Array.from(document.querySelectorAll('[data-cart-bubble-mirror]'))
      : [];
    const cartLinks = [
      document.querySelector('#cart-icon-bubble'),
      ...mirrors,
    ].filter(Boolean);
    if (!cartLinks.length) return;

    cartLinks.forEach((cartLink) => {
      if (cartLink.dataset?.cartDrawerBound === 'true') return;
      if (cartLink.dataset) cartLink.dataset.cartDrawerBound = 'true';
      cartLink.setAttribute('role', 'button');
      cartLink.setAttribute('aria-haspopup', 'dialog');
      cartLink.addEventListener('click', (event) => {
        event.preventDefault();
        this.open(cartLink);
      });
      cartLink.addEventListener('keydown', (event) => {
        if (event.code.toUpperCase() === 'SPACE') {
          event.preventDefault();
          this.open(cartLink);
        }
      });
    });
  }

  trapDrawerFocus() {
    if (!this.classList.contains('active')) return;
    const containerToTrapFocusOn = this.classList.contains('is-empty')
      ? this.querySelector('.drawer__inner-empty')
      : document.getElementById('CartDrawer');
    const focusElement = this.querySelector('.drawer__inner') || this.querySelector('.drawer__close');
    if (containerToTrapFocusOn && focusElement) {
      trapFocus(containerToTrapFocusOn, focusElement, { preventScroll: true });
    }
  }

  open(triggeredBy) {
    if (this.classList.contains('active')) {
      if (!this.contains(document.activeElement)) this.trapDrawerFocus();
      return;
    }
    if (!this.classList.contains('is-empty')) this.ensureAddressPasteLoaded();
    if (triggeredBy) this.setActiveElement(triggeredBy);
    const cartDrawerNote = this.querySelector('[id^="Details-"] summary');
    if (cartDrawerNote && !cartDrawerNote.hasAttribute('role')) this.setSummaryAccessibility(cartDrawerNote);

    clearTimeout(this.unlockTimer);
    window.YarnScrollLock?.lock(this);
    document.body.classList.add('overflow-hidden');
    window.YarnOverlayHistory?.push(this, () => {
      if (this.classList.contains('active') || this._openRaf1 || this._openRaf2) {
        this.close({ fromHistory: true });
      }
    });

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const inner = this.querySelector('.drawer__inner');
    this._cancelFocusWait?.();
    window.cancelAnimationFrame(this._openRaf1);
    window.cancelAnimationFrame(this._openRaf2);

    this._openRaf1 = window.requestAnimationFrame(() => {
      this._openRaf2 = window.requestAnimationFrame(() => {
        this._openRaf1 = null;
        this._openRaf2 = null;
        this.classList.add('animate', 'active');
        if (reducedMotion || !inner) {
          this.trapDrawerFocus();
        } else {
          let settled = false;
          const done = () => {
            if (settled) return;
            settled = true;
            this._cancelFocusWait?.();
            this.trapDrawerFocus();
          };
          const onEnd = (e) => {
            if (e.target !== inner || e.propertyName !== 'transform') return;
            done();
          };
          const fallbackTimer = setTimeout(done, 260);
          this._cancelFocusWait = () => {
            clearTimeout(fallbackTimer);
            inner.removeEventListener('transitionend', onEnd);
            this._cancelFocusWait = null;
          };
          inner.addEventListener('transitionend', onEnd);
        }
      });
    });

    // cart-drawer-items is a CartItems subclass that extends createViewEventElement.
    // Its `view-event-trigger="manual"` skips auto-dispatch on connect; we fire
    // it here when the drawer opens, with `context: 'dialog'` from the payload attribute.
    this.querySelector('cart-drawer-items')?.dispatchViewEvent?.();
  }

  close(options) {
    const skipHistory = Boolean(options && typeof options === 'object' && (options.fromHistory || options.fromBfcache));
    if (skipHistory) {
      window.YarnOverlayHistory?.discard(this);
    } else {
      window.YarnOverlayHistory?.pop(this);
    }
    this._sheetTouchStart = null;
    window.cancelAnimationFrame(this._openRaf1);
    window.cancelAnimationFrame(this._openRaf2);
    this._openRaf1 = null;
    this._openRaf2 = null;
    this._cancelFocusWait?.();
    window.YarnCartUndo?.hide('drawer');
    this.classList.remove('active');
    removeTrapFocus(this.activeElement?.isConnected ? this.activeElement : document.getElementById('cart-icon-bubble'));
    const unlock = () => {
      if (this.classList.contains('active')) return;
      document.body.classList.remove('overflow-hidden');
      window.YarnScrollLock?.unlock(this);
    };
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    clearTimeout(this.unlockTimer);
    if (reducedMotion) {
      unlock();
    } else {
      this.unlockTimer = setTimeout(unlock, 220);
    }
  }

  setSummaryAccessibility(cartDrawerNote) {
    cartDrawerNote.setAttribute('role', 'button');
    cartDrawerNote.setAttribute('aria-expanded', 'false');

    if (cartDrawerNote.nextElementSibling.getAttribute('id')) {
      cartDrawerNote.setAttribute('aria-controls', cartDrawerNote.nextElementSibling.id);
    }

    cartDrawerNote.addEventListener('click', (event) => {
      event.currentTarget.setAttribute('aria-expanded', !event.currentTarget.closest('details').hasAttribute('open'));
    });

    cartDrawerNote.parentElement.addEventListener('keyup', onKeyUpEscape);
  }

  isDrawerSectionValid(rawHtml, { requireNonEmpty = false } = {}) {
    if (typeof rawHtml !== 'string' || !rawHtml.trim()) return false;
    const parsed = new DOMParser().parseFromString(rawHtml, 'text/html');
    const nextInner = parsed.querySelector('#CartDrawer')?.innerHTML ?? null;
    if (!nextInner) return false;
    if (requireNonEmpty) {
      const nextDrawerEl = parsed.querySelector('cart-drawer');
      const nextItemsEl = parsed.querySelector('cart-drawer-items');
      if (nextDrawerEl?.classList?.contains('is-empty') || nextItemsEl?.classList?.contains('is-empty')) {
        return false;
      }
    }
    return true;
  }

  async fetchCartSectionsFallback(ids, signal) {
    if (typeof window?.YarnCartSections?.ensure === 'function') {
      return window.YarnCartSections.ensure({ sections: null }, ids, { signal });
    }
    if (typeof fetch !== 'function') return null;
    const base = window.location?.pathname || '/';
    const opts = { credentials: 'same-origin', cache: 'no-store' };
    if (signal) opts.signal = signal;
    try {
      // Omit Accept: application/json so Shopify returns section rendering HTML rather than resource JSON.
      const res = await fetch(`${base}?sections=${ids.join(',')}`, opts);
      if (!res || !res.ok || res.redirected) return null;
      const fetched = await res.json().catch(() => null);
      if (!fetched || typeof fetched !== 'object') return null;
      return ids.every((id) => typeof fetched[id] === 'string' && fetched[id].trim()) ? fetched : null;
    } catch {
      return null;
    }
  }

  renderContents(parsedState) {
    this.cancelBfcacheRefresh();
    this._renderToken = (this._renderToken || 0) + 1;
    const token = this._renderToken;
    this._renderAbort?.abort();
    this._renderAbort = null;
    this.productId = parsedState?.id;

    const requiredIds = this.getSectionsToRender().map((section) => section.id);
    const hasValidSections = (sections) =>
      Boolean(
        sections &&
          requiredIds.every((id) => typeof sections[id] === 'string' && sections[id].trim()) &&
          this.isDrawerSectionValid(sections['cart-drawer'], { requireNonEmpty: true })
      );

    const applyAndOpen = (sections) => {
      this.syncSections(sections);
      if (!this.classList.contains('is-empty')) this.ensureAddressPasteLoaded();
      setTimeout(() => {
        this.querySelector('#CartDrawer-Overlay')?.addEventListener('click', this.close.bind(this));
        this.open();
      });
    };

    if (hasValidSections(parsedState?.sections)) {
      applyAndOpen(parsedState.sections);
      return;
    }

    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    this._renderAbort = ctrl;
    return this.fetchCartSectionsFallback(requiredIds, ctrl?.signal)
      .then((sections) => {
        if (ctrl?.signal.aborted || token !== this._renderToken) return;
        if (hasValidSections(sections)) {
          applyAndOpen(sections);
          return;
        }
        const cartUrl = window.routes?.cart_url || '/cart';
        if (typeof window?.location?.assign === 'function') {
          window.location.assign(cartUrl);
        }
      })
      .finally(() => {
        if (this._renderAbort === ctrl) this._renderAbort = null;
      });
  }

  getSectionInnerHTML(html, selector = '.shopify-section') {
    if (typeof html !== 'string' || !html) return null;
    return new DOMParser().parseFromString(html, 'text/html').querySelector(selector)?.innerHTML ?? null;
  }

  getSectionsToRender() {
    return [
      {
        id: 'cart-drawer',
        selector: '#CartDrawer',
      },
      {
        id: 'cart-icon-bubble',
      },
    ];
  }

  getSectionDOM(html, selector = '.shopify-section') {
    return new DOMParser().parseFromString(html, 'text/html').querySelector(selector);
  }

  setActiveElement(element) {
    this.activeElement = element;
  }
}

customElements.define('cart-drawer', CartDrawer);

class CartDrawerItems extends CartItems {
  getSectionsToRender() {
    return [
      {
        id: 'CartDrawer',
        section: 'cart-drawer',
        selector: '.drawer__inner',
      },
      {
        id: 'cart-icon-bubble',
        section: 'cart-icon-bubble',
        selector: '.shopify-section',
      },
    ];
  }
}

customElements.define('cart-drawer-items', CartDrawerItems);

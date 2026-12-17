const ADDR_PASTE_STORAGE_KEY = 'yarn_jp_addr_paste_v2';

class CartDrawer extends HTMLElement {
  constructor() {
    super();

    this.addEventListener('keyup', (evt) => evt.code === 'Escape' && this.close());
    this.querySelector('#CartDrawer-Overlay')?.addEventListener('click', this.close.bind(this));
    this.setHeaderCartIconAccessibility();
    this.scheduleAddressPastePreload();
    window.addEventListener('pageshow', (event) => {
      if (!event.persisted) return;
      if (this.classList.contains('active')) this.close();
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

  refreshOnBfcache() {
    if (typeof fetch !== 'function') return;
    const base = window.location.pathname || '/';
    fetch(`${base}?sections=cart-icon-bubble,cart-drawer`, {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((sections) => {
        if (!sections) return;
        const bubble = document.getElementById('cart-icon-bubble');
        const bubbleHtml = sections['cart-icon-bubble'] && this.getSectionInnerHTML(sections['cart-icon-bubble'], '.shopify-section');
        if (bubble && bubbleHtml !== null) bubble.innerHTML = bubbleHtml;
        const drawerTarget = document.getElementById('CartDrawer');
        const parsedDrawer = sections['cart-drawer'] && new DOMParser().parseFromString(sections['cart-drawer'], 'text/html');
        const nextDrawerEl = parsedDrawer?.querySelector('cart-drawer');
        const nextInner = parsedDrawer?.querySelector('#CartDrawer')?.innerHTML ?? null;
        if (drawerTarget && nextInner !== null) {
          drawerTarget.innerHTML = nextInner;
          const isEmpty = Boolean(nextDrawerEl?.classList.contains('is-empty'));
          this.classList.toggle('is-empty', isEmpty);
          this.querySelector('.drawer__inner')?.classList.toggle('is-empty', isEmpty);
          this.querySelector('#CartDrawer-Overlay')?.addEventListener('click', this.close.bind(this));
          if (!isEmpty) this.scheduleAddressPastePreload();
        }
      })
      .catch(() => {});
  }

  setHeaderCartIconAccessibility() {
    const cartLink = document.querySelector('#cart-icon-bubble');
    if (!cartLink) return;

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

  close() {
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

  renderContents(parsedState) {
    const snap = window.YarnCartUI?.snapshot(this);
    this.classList.remove('is-empty');
    this.querySelector('.drawer__inner')?.classList.remove('is-empty');
    this.ensureAddressPasteLoaded();
    this.productId = parsedState.id;
    this.getSectionsToRender().forEach((section) => {
      const sectionElement = section.selector
        ? document.querySelector(section.selector)
        : document.getElementById(section.id);

      if (!sectionElement || !parsedState.sections?.[section.id]) return;
      const nextHtml = this.getSectionInnerHTML(parsedState.sections[section.id], section.selector);
      if (nextHtml !== null) sectionElement.innerHTML = nextHtml;
    });

    window.YarnCartUI?.restore(this, snap);

    setTimeout(() => {
      this.querySelector('#CartDrawer-Overlay')?.addEventListener('click', this.close.bind(this));
      this.open();
    });
  }

  getSectionInnerHTML(html, selector = '.shopify-section') {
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

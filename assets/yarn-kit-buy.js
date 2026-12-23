/* Single-inventory kit content page controller:
 * 1. Instant 0-network colorway switching (pre-rendered SSR panels + unified <media-gallery> sync).
 * 2. Gallery thumbnails, mobile swipe & fullscreen lightbox are handled by Rise's shared
 *    <media-gallery>, <slider-component>, <modal-opener>, and <product-modal>.
 * 3. All-or-nothing real yarn batch add: GET /cart.js preflight stock check against in-cart qty,
 *    then POST /cart/add.js with {_kit: handle}. Non-200 reloads drawer sections so cart truth is visible;
 *    5xx/network errors lock the button and direct the customer to check the cart. */
class YarnKitPage extends HTMLElement {
  connectedCallback() {
    if (this.dataset.enhanced) return;
    this.dataset.enhanced = 'true';
    this.busy = false;
    this.uncertain = false;

    this.mediaGallery = this.querySelector('media-gallery');
    this.slides = [...this.querySelectorAll('media-gallery .product__media-item[data-media-id]')];
    this.panels = [...this.querySelectorAll('[data-kit-panel]')];
    this.radios = [...this.querySelectorAll('[data-kit-colorway]')];
    this.status = this.querySelector('[data-kit-status]');
    this.cartLink = this.querySelector('[data-kit-cart]');
    this.addButton = this.querySelector('[data-kit-add]');

    this.addEventListener('change', (event) => {
      const radio = event.target.closest('[data-kit-colorway]');
      if (!radio || this.busy || this.uncertain) return;
      this.selectColorway(radio.value);
    });

    this.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-kit-add]');
      if (btn && !btn.disabled) {
        this.addSelected(btn);
      }
    });

    const initial = this.radios.find((r) => r.checked) || this.radios[0];
    if (initial) this.selectColorway(initial.value, { skipImage: true });

    window.addEventListener?.('pageshow', (event) => {
      if (!event.persisted) return;
      this.busy = false;
      this.uncertain = false;
      this.radios.forEach((r) => { r.disabled = false; });
      this.syncButton(this.radios.find((r) => r.value === this.activeIndex));
    });
  }

  findSlideForRadio(radio) {
    if (!radio || !this.slides.length) return null;
    const rawSrc = radio.dataset.mediaSrc || '';
    if (rawSrc) {
      const bySrc = this.slides.find((slide) => slide.dataset.kitSrc === rawSrc);
      if (bySrc) return bySrc;
    }
    const imgSrc = radio.dataset.imageSrc || '';
    if (imgSrc) {
      const byUrl = this.slides.find((slide) => slide.dataset.imageSrc === imgSrc);
      if (byUrl) return byUrl;
    }
    return null;
  }

  getProductModal() {
    if (this.dataset.section && typeof document !== 'undefined' && typeof document.getElementById === 'function') {
      const byId = document.getElementById(`ProductModal-${this.dataset.section}`);
      if (byId) return byId;
    }
    return this.querySelector('product-modal');
  }

  activateSlide(slide) {
    if (!slide) return;
    const mediaId = slide.dataset.mediaId;
    if (!mediaId) return;

    if (this.mediaGallery && typeof this.mediaGallery.setActiveMedia === 'function') {
      this.mediaGallery.setActiveMedia(mediaId, false);
    } else {
      this.slides.forEach((el) => {
        el.classList.toggle('is-active', el === slide);
      });
      const thumbItems = [...this.querySelectorAll('media-gallery [data-target]')];
      thumbItems.forEach((item) => {
        const btn = item.querySelector?.('button');
        if (!btn) return;
        if (item.dataset.target === mediaId) btn.setAttribute('aria-current', 'true');
        else btn.removeAttribute?.('aria-current');
      });
    }

    if (slide.dataset.kitModalId) {
      this.getProductModal()?.onMediaUpdated?.(slide.dataset.kitModalId);
    }
  }

  selectColorway(index, opts = {}) {
    this.activeIndex = String(index);
    const radio = this.radios.find((r) => r.value === this.activeIndex);
    this.panels.forEach((panel) => {
      panel.hidden = panel.dataset.kitPanel !== this.activeIndex;
    });

    if (this.status) {
      this.status.hidden = true;
      this.status.textContent = '';
    }
    if (this.cartLink) this.cartLink.hidden = true;

    if (!opts.skipImage && radio) {
      this.activateSlide(this.findSlideForRadio(radio));
    }

    this.syncButton(radio);
  }

  syncButton(radio) {
    if (!this.addButton || !radio) return;
    const ready = radio.dataset.ready === 'true';
    this.addButton.disabled = Boolean(this.busy || this.uncertain || !ready);
    this.addButton.textContent = ready ? (radio.dataset.addLabel || this.dataset.defaultAddLabel) : (this.dataset.insufficientLabel || '');
  }

  cartUrlBase() {
    return (this.dataset.cartUrl || window.routes?.cart_url || '/cart').replace(/\/$/, '');
  }

  addUrlBase() {
    return (this.dataset.addUrl || window.routes?.cart_add_url || '/cart/add').replace(/\/$/, '');
  }

  parseItems(radio) {
    try {
      const parsed = JSON.parse(radio?.dataset.items || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  showStatus(message, { showCartLink = false } = {}) {
    if (this.status) {
      this.status.textContent = message;
      this.status.hidden = !message;
    }
    if (this.cartLink) {
      this.cartLink.hidden = !showCartLink;
    }
  }

  async refreshDrawerSections(drawer) {
    if (!drawer || typeof drawer.getSectionsToRender !== 'function') return;
    const required = drawer.getSectionsToRender();
    const ids = required.map((s) => s.id).join(',');
    // Omit `Accept: application/json`: Shopify content-negotiates /pages/kits/* to page JSON and ignores ?sections=.
    const res = await fetch(`${window.location.pathname || '/'}?sections=${encodeURIComponent(ids)}`, {
      credentials: 'same-origin',
      cache: 'no-store',
    }).catch(() => null);
    if (!res || !res.ok) return;
    const sections = await res.json().catch(() => null);
    if (
      !sections ||
      typeof sections !== 'object' ||
      !required.every((s) => typeof sections[s.id] === 'string' && sections[s.id].length > 0)
    ) {
      return;
    }
    if (typeof drawer.syncSections === 'function') {
      drawer.syncSections(sections);
    } else if (typeof drawer.renderContents === 'function') {
      drawer.classList?.remove('is-empty');
      drawer.renderContents({ sections });
    }
  }

  async addSelected(button) {
    if (this.busy || this.uncertain) return;
    const radio = this.radios.find((r) => r.value === this.activeIndex);
    if (!radio || radio.dataset.ready !== 'true') return;

    const rawItems = this.parseItems(radio);
    if (!rawItems.length) return;

    const drawer = document.querySelector('cart-drawer');
    const prevLabel = button.textContent;
    this.busy = true;
    this.radios.forEach((r) => { r.disabled = true; });
    button.disabled = true;
    button.textContent = this.dataset.pending || prevLabel;
    this.showStatus('');

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    let confirmed = false;
    let postStarted = false;

    try {
      // Preflight: GET /cart.js to combine existing cart quantities with kit demand (prevents silent short-adds).
      const cartRes = await fetch(`${this.cartUrlBase()}.js`, {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      }).catch(() => null);
      if (cartRes && cartRes.ok) {
        const cartData = await cartRes.json().catch(() => null);
        if (cartData && Array.isArray(cartData.items)) {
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
                const msg = (this.dataset.cartLimitTemplate || '')
                  .replace('[name]', info.name)
                  .replace('[in_cart]', String(inCart))
                  .replace('[need]', String(info.qty));
                this.showStatus(msg || this.dataset.insufficientLabel || '', { showCartLink: true });
                return;
              }
            }
          }
        }
      }

      const kitHandle = this.dataset.kitHandle || '';
      const kitTitle = (this.dataset.kitTitle || '').trim();
      const kitPropLabel = (this.dataset.kitPropLabel || '').trim();
      const itemProperties = {};
      if (kitHandle) {
        itemProperties._kit = kitHandle;
        if (kitPropLabel && kitTitle) {
          itemProperties[kitPropLabel] = kitTitle;
        }
      }
      const payloadItems = rawItems.map((item) => ({
        id: Number(item.id),
        quantity: Number(item.quantity),
        properties: itemProperties,
      }));
      const body = { items: payloadItems };
      if (drawer && typeof drawer.getSectionsToRender === 'function') {
        body.sections = drawer.getSectionsToRender().map((s) => s.id);
        body.sections_url = window.location.pathname;
        drawer.setActiveElement?.(button);
      }

      postStarted = true;
      const response = await fetch(`${this.addUrlBase()}.js`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!response.ok && response.status >= 500) throw new Error('uncertain');
      const result = await response.json().catch((err) => {
        if (response.ok) throw err;
        return {};
      });

      if (!response.ok) {
        const desc = typeof result.description === 'string' ? result.description : '';
        this.showStatus(`${this.dataset.error || ''}${desc}`, { showCartLink: true });
        await this.refreshDrawerSections(drawer);
      } else {
        confirmed = true;
        this.showStatus(this.dataset.success || '', { showCartLink: true });
        if (typeof publish === 'function' && typeof PUB_SUB_EVENTS !== 'undefined') {
          publish(PUB_SUB_EVENTS.cartUpdate, { source: 'yarn-kit-page', sections: result.sections });
        }
        if (drawer && typeof drawer.getSectionsToRender === 'function' && drawer.getSectionsToRender().every((s) => result.sections?.[s.id])) {
          drawer.classList?.remove('is-empty');
          drawer.renderContents(result);
        } else if (drawer && this.cartLink) {
          window.location.assign(this.cartLink.href);
        }
      }
    } catch {
      if (confirmed && this.cartLink) {
        window.location.assign(this.cartLink.href);
      } else if (postStarted) {
        this.uncertain = true;
        this.showStatus(this.dataset.uncertain || '', { showCartLink: true });
      } else {
        this.showStatus(this.dataset.error || '', { showCartLink: false });
      }
    } finally {
      clearTimeout(timeout);
      this.busy = false;
      this.radios.forEach((r) => { r.disabled = Boolean(this.uncertain); });
      this.syncButton(this.radios.find((r) => r.value === this.activeIndex));
    }
  }
}

if (!customElements.get('yarn-kit-page')) {
  customElements.define('yarn-kit-page', YarnKitPage);
}

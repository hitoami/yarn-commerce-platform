// 毛线详情页（Issue #120）：「要买几团？」估算与手机常驻购买栏。
// 两者都只改写或触发 Shopify 原生商品表单（Quantity-{section} 与原加购按钮），不自行加购、不保存价格。
(() => {
  // Rise 会按购物车已有数量改写输入框的 min / max，优先读实际属性，再退回 Variant 数量规则。
  const quantityBounds = (input) => ({
    min: Number(input.min || input.dataset.min) || 1,
    max: input.max ? Number(input.max) : input.dataset.max ? Number(input.dataset.max) : Infinity,
    step: Number(input.step) || 1,
  });

  const setQuantity = (input, wanted) => {
    const { min, max, step } = quantityBounds(input);
    let next = min + Math.max(0, Math.round((wanted - min) / step)) * step;
    while (next > max && next - step >= min) next -= step;
    input.value = next;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return next;
  };

  // Shopify money_format（如 ¥{{amount_no_decimals}}）；cents 为 Liquid / variant JSON 的最小单位金额。
  const formatMoney = (cents, format) => {
    const value = Number(cents) / 100;
    const group = (precision, thousands, decimal) => {
      const [whole, fraction] = value.toFixed(precision).split('.');
      return whole.replace(/\B(?=(\d{3})+(?!\d))/g, thousands) + (fraction ? decimal + fraction : '');
    };
    return format.replace(/\{\{\s*(\w+)\s*\}\}/, (_, key) => {
      if (key === 'amount_no_decimals') return group(0, ',', '.');
      if (key === 'amount_with_comma_separator') return group(2, '.', ',');
      if (key === 'amount_no_decimals_with_comma_separator') return group(0, '.', ',');
      if (key === 'amount_with_apostrophe_separator') return group(2, "'", '.');
      return group(2, ',', '.');
    });
  };

  const isElementHidden = (el) => {
    if (!el) return true;
    if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
      return window.getComputedStyle(el).display === 'none';
    }
    return false;
  };

  // 手机端毛线页保留页内加购区，底部吸底栏在首屏默认显示（与 SSR 一致）；
  // 当页内加购区真实可见且进入视口时隐藏吸底栏，滚离后再出现。
  const shouldShowStickyBuy = ({ buyIntersecting, buyHidden = false }) => Boolean(buyHidden) || !buyIntersecting;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { setQuantity, formatMoney, isElementHidden, shouldShowStickyBuy };
    return;
  }

  class YarnUsageEstimate extends HTMLElement {
    connectedCallback() {
      this.input = document.getElementById(this.dataset.quantityInput);
      this.options = [...this.querySelectorAll('[data-usage-option]')];
      this.results = [...this.querySelectorAll('[data-usage-result]')];
      this.status = this.querySelector('[data-usage-status]');
      const group = this.querySelector('[data-usage-options]');
      if (group && this.options.length > 1) group.hidden = false;
      this.options.forEach((button) =>
        button.addEventListener('click', () => this.select(button.dataset.usageOption))
      );
      if (!this.input) return;
      this.querySelectorAll('[data-usage-fill]').forEach((button) => {
        button.hidden = false;
        button.addEventListener('click', () => {
          const value = setQuantity(this.input, Number(button.dataset.usageFill));
          if (this.status) this.status.textContent = this.dataset.filled.replace('[quantity]', value);
        });
      });
    }

    select(index) {
      this.options.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.usageOption === index)));
      this.results.forEach((result) => (result.hidden = result.dataset.usageResult !== index));
    }
  }

  class YarnStickyBuy extends HTMLElement {
    connectedCallback() {
      this.sectionId = this.dataset.section;
      this.price = Number(this.dataset.price);
      this.addButton = this.querySelector('[data-sticky-add]');
      this.qtyValue = this.querySelector('[data-sticky-qty-value]');
      this.error = this.querySelector('[data-sticky-error]');
      this.stepButtons = [...this.querySelectorAll('[data-step]')];
      this.chip = this.querySelector(`#YarnStickyChip-${this.sectionId}`);
      const main = this.mainButton();
      if (!main) return;

      this.chip?.addEventListener('click', () => {
        const root = this.closest('product-info') || document;
        const selects = root.querySelector('variant-selects');
        if (!selects) return;
        const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
        selects.scrollIntoView({ behavior: reduced ? 'instant' : 'smooth', block: 'center' });
        const checked = selects.querySelector('input[type="radio"]:checked, select');
        const target =
          checked && !checked.closest('[hidden]')
            ? checked
            : selects.querySelector('[data-swatch-toggle], input[type="radio"], select');
        target?.focus?.({ preventScroll: true });
      });

      this.stepButtons.forEach((button) =>
        button.addEventListener('click', () => {
          if (button.disabled) return;
          const input = this.quantityInput();
          if (!input) return;
          setQuantity(input, Number(input.value) + Number(button.dataset.step) * (Number(input.step) || 1));
        })
      );
      this.addButton.addEventListener('click', () => {
        const button = this.mainButton();
        if (!button || button.disabled || button.getAttribute('aria-disabled') === 'true') return;
        this.showError('');
        button.click();
      });

      this.onChange = (event) => {
        if (event.target === this.quantityInput()) this.render();
      };
      document.addEventListener('change', this.onChange);
      document.addEventListener('input', this.onChange);

      this.buttonObserver = new MutationObserver(() => this.render());
      this.buttonObserver.observe(main, { attributes: true, attributeFilter: ['disabled', 'aria-disabled', 'class'] });

      this.buyTarget = main.closest('.product-form__buttons') || main;
      this.buyIntersecting = false; // 与首屏 SSR 一致，避免 IntersectionObserver 首帧回调前闪隐
      this.syncVisibility = () => {
        const buyHidden = isElementHidden(this.buyTarget);
        this.setVisible(shouldShowStickyBuy({ buyIntersecting: this.buyIntersecting, buyHidden }));
      };
      this.viewObserver = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (entry.target === this.buyTarget) this.buyIntersecting = entry.isIntersecting;
        }
        this.syncVisibility();
      });
      this.viewObserver.observe(this.buyTarget);
      this.mobileQuery = window.matchMedia?.('(max-width: 749px)') || null;
      this.onMediaChange = () => this.syncVisibility();
      this.mobileQuery?.addEventListener?.('change', this.onMediaChange);
      this.syncVisibility();

      if (typeof subscribe === 'function') {
        this.unsubscribers = [
          subscribe(PUB_SUB_EVENTS.variantChange, ({ data }) => {
            if (data.sectionId !== this.sectionId) return;
            if (data.variant) this.price = data.variant.price;
            const chip = this.querySelector(`#YarnStickyChip-${this.sectionId}`);
            const nextChip = data.html?.getElementById?.(`YarnStickyChip-${this.sectionId}`);
            if (chip && nextChip) {
              chip.innerHTML = nextChip.innerHTML;
              this.pulseChip(chip);
            }
            this.showError('');
            this.render();
          }),
          subscribe(PUB_SUB_EVENTS.quantityUpdate, () => this.render()),
          subscribe(PUB_SUB_EVENTS.cartError, (event) => {
            if (event.source !== 'product-form' || !this.visible) return;
            const errors = typeof event.errors === 'string' ? event.errors : event.message;
            this.showError(errors || '');
          }),
          subscribe(PUB_SUB_EVENTS.cartUpdate, () => this.showError('')),
        ];
      }
      this.render();
    }

    disconnectedCallback() {
      clearTimeout(this.chipPulseTimer);
      document.removeEventListener('change', this.onChange);
      document.removeEventListener('input', this.onChange);
      this.mobileQuery?.removeEventListener?.('change', this.onMediaChange);
      this.buttonObserver?.disconnect();
      this.viewObserver?.disconnect();
      this.unsubscribers?.forEach((unsubscribe) => unsubscribe());
    }

    pulseChip(chip) {
      if (!chip || window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return;
      clearTimeout(this.chipPulseTimer);
      chip.classList.remove('is-updated');
      void chip.offsetWidth;
      chip.classList.add('is-updated');
      this.chipPulseTimer = setTimeout(() => chip.classList.remove('is-updated'), 480);
    }

    mainButton() {
      return document.getElementById(`ProductSubmitButton-${this.sectionId}`);
    }

    quantityInput() {
      return document.getElementById(`Quantity-${this.sectionId}`);
    }

    setVisible(visible) {
      this.visible = visible;
      this.dataset.visible = String(visible);
      this.inert = !visible;
    }

    showError(message) {
      this.error.textContent = message;
      this.error.hidden = !message;
    }

    render() {
      const main = this.mainButton();
      const input = this.quantityInput();
      const qty = input ? Math.max(1, Number(input.value) || 1) : 1;
      this.qtyValue.textContent = qty;
      this.querySelector('[data-sticky-qty]').hidden = !input;
      const isLoading = Boolean(main?.classList.contains('loading'));
      const ariaDisabled = main?.getAttribute('aria-disabled') === 'true';
      const disabled = !main || main.disabled || ariaDisabled || isLoading;
      if (input) {
        const { min, max, step } = quantityBounds(input);
        this.stepButtons[0].disabled = disabled || qty - step < min;
        this.stepButtons[1].disabled = disabled || qty + step > max;
      }
      this.addButton.disabled = disabled;
      this.addButton.classList.toggle('is-busy', isLoading);
      this.addButton.setAttribute('aria-busy', String(isLoading));
      if (isLoading) {
        this.addButton.textContent = this.dataset.label.replace('[price]', formatMoney(this.price * qty, this.dataset.moneyFormat));
      } else if (disabled) {
        const soldOutText = main?.querySelector('.sold-out-message:not(.hidden)')?.textContent.trim();
        this.addButton.textContent = soldOutText || main?.querySelector('span')?.textContent.trim() || '';
      } else {
        this.addButton.textContent = this.dataset.label.replace('[price]', formatMoney(this.price * qty, this.dataset.moneyFormat));
      }
    }
  }

  const DESKTOP_ABOUT_QUERY = '(min-width: 990px)';

  class YarnAboutClamp extends HTMLElement {
    connectedCallback() {
      this.abortController?.abort();
      this.resizeObserver?.disconnect();

      this.text = this.querySelector('[data-about-text]');
      this.toggle = this.querySelector('[data-about-toggle]');
      this.moreLabel = this.querySelector('[data-about-label-more]');
      this.lessLabel = this.querySelector('[data-about-label-less]');
      this.details = this.closest('details');
      this.summary = this.details?.querySelector('summary') || null;
      if (!this.text || !this.toggle) return;

      this.abortController = new AbortController();
      const { signal } = this.abortController;
      this.desktopQuery = window.matchMedia(DESKTOP_ABOUT_QUERY);
      this.lastWidth = 0;
      this.measureRaf = 0;
      const scheduleMeasure = () => {
        if (this.measureRaf) return;
        this.measureRaf = requestAnimationFrame(() => {
          this.measureRaf = 0;
          if (this.isConnected) this.measure();
        });
      };

      this.toggle.addEventListener('click', () => this.handleToggle(), { signal });
      this.desktopQuery.addEventListener('change', scheduleMeasure, { signal });
      window.addEventListener('resize', scheduleMeasure, { passive: true, signal });
      this.details?.addEventListener('toggle', () => {
        if (this.details.open) scheduleMeasure();
      }, { signal });

      if (typeof ResizeObserver === 'function') {
        this.resizeObserver = new ResizeObserver((entries) => {
          const width = Math.round(entries[0]?.contentRect?.width || 0);
          if (width === this.lastWidth) return;
          this.lastWidth = width;
          scheduleMeasure();
        });
        this.resizeObserver.observe(this);
      }

      if (this.desktopQuery.matches) {
        scheduleMeasure();
        document.fonts?.ready?.then(() => {
          if (this.isConnected) scheduleMeasure();
        });
      }
    }

    disconnectedCallback() {
      cancelAnimationFrame(this.measureRaf);
      this.abortController?.abort();
      this.resizeObserver?.disconnect();
    }

    handleToggle() {
      const nextExpanded = this.dataset.expanded !== 'true';
      this.dataset.expanded = String(nextExpanded);
      this.syncButton();
      if (!nextExpanded && this.summary) {
        this.summary.scrollIntoView({ block: 'nearest' });
      }
    }

    syncButton() {
      const expanded = this.dataset.expanded === 'true';
      this.toggle.setAttribute('aria-expanded', String(expanded));
      if (this.moreLabel) this.moreLabel.hidden = expanded;
      if (this.lessLabel) this.lessLabel.hidden = !expanded;
    }

    measure() {
      if (!this.desktopQuery.matches) {
        this.dataset.overflowing = 'false';
        this.toggle.hidden = true;
        this.syncButton();
        return;
      }
      if (this.details && !this.details.open) return;

      const wasExpanded = this.dataset.expanded === 'true';
      if (wasExpanded) this.dataset.expanded = 'false';
      const overflows = this.text.scrollHeight > this.text.clientHeight + 1;
      this.dataset.expanded = overflows && wasExpanded ? 'true' : 'false';
      this.dataset.overflowing = String(overflows);
      this.toggle.hidden = !overflows;
      this.syncButton();
    }
  }

  if (!customElements.get('yarn-about-clamp')) customElements.define('yarn-about-clamp', YarnAboutClamp);
  if (!customElements.get('yarn-usage-estimate')) customElements.define('yarn-usage-estimate', YarnUsageEstimate);
  if (!customElements.get('yarn-sticky-buy')) customElements.define('yarn-sticky-buy', YarnStickyBuy);

  // 多色色板折叠开关（>20 色有货 / >10 色全缺货）：事件委托兼容 Shopify Section Rendering 局部替换 DOM。
  // 桌面（≥990px）方案 1A 编辑体区块常开、无折角图标，阻止误点标题栏折叠。
  document.addEventListener('click', (event) => {
    const editorialSummary = event.target.closest('product-info.yarn-product-page--yarn .yp-acc--editorial .yp-acc__summary');
    if (editorialSummary && window.matchMedia(DESKTOP_ABOUT_QUERY).matches) {
      event.preventDefault();
      return;
    }
    const button = event.target.closest('[data-swatch-toggle]');
    if (!button) return;
    const panel = document.getElementById(button.getAttribute('aria-controls'));
    if (!panel) return;
    const next = button.getAttribute('aria-expanded') !== 'true';
    panel.hidden = !next;
    button.setAttribute('aria-expanded', String(next));
    const more = button.querySelector('[data-swatch-more]');
    const less = button.querySelector('[data-swatch-less]');
    if (more) more.hidden = next;
    if (less) less.hidden = !next;
  });
})();

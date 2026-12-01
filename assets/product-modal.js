if (!customElements.get('product-modal')) {
  customElements.define(
    'product-modal',
    class ProductModal extends ModalDialog {
      constructor() {
        super();
        this.content = this.querySelector('.product-media-modal__content');
        this.counter = this.querySelector('.product-media-modal__counter');
        this.counterText = this.counter?.querySelector('.product-media-modal__counter-text');
        this.counterSr = this.counter?.querySelector('[data-counter-sr]');
        this.counterTemplate = this.querySelector('[data-counter-template]')?.textContent?.trim() || '';
        this.currentIndex = 0;
        this.onResize = () => {
          if (!this.hasAttribute('open')) return;
          window.cancelAnimationFrame(this.scrollFrame);
          const target = this.getVisibleMedia()[this.currentIndex];
          if (target) target.scrollIntoView({ block: 'start', inline: 'center', behavior: 'instant' });
          this.updateCounter(target);
        };
        this.content?.addEventListener(
          'scroll',
          () => {
            if (!this.hasAttribute('open') || this.content.scrollWidth <= this.content.clientWidth) return;
            window.cancelAnimationFrame(this.scrollFrame);
            this.scrollFrame = window.requestAnimationFrame(() => this.updateCounter());
          },
          { passive: true }
        );
      }

      disconnectedCallback() {
        window.removeEventListener('resize', this.onResize);
      }

      hide() {
        window.cancelAnimationFrame(this.scrollFrame);
        window.removeEventListener('resize', this.onResize);
        if (this.counter) this.counter.hidden = true;
        this.removeAttribute('data-has-counter');
        this.lastCounterKey = '';
        super.hide();
      }

      show(opener) {
        super.show(opener);
        window.addEventListener('resize', this.onResize);
        this.showActiveMedia();
      }

      getVisibleMedia() {
        if (!this.content) return [];
        return [...this.content.children].filter(
          (el) => el.hasAttribute('data-media-id') && window.getComputedStyle(el).display !== 'none'
        );
      }

      updateCounter(activeMedia) {
        if (!this.counter || !this.content) return;
        const items = this.getVisibleMedia();
        const total = items.length;
        const show = total > 1;
        this.counter.hidden = !show;
        this.toggleAttribute('data-has-counter', show);
        if (!show) {
          this.lastCounterKey = '';
          return;
        }
        let index = activeMedia ? items.indexOf(activeMedia) : -1;
        if (index === -1) {
          const width = this.content.clientWidth;
          index = width > 0 ? Math.round(this.content.scrollLeft / width) : 0;
        }
        const current = Math.max(1, Math.min(total, index + 1));
        this.currentIndex = current - 1;
        const key = `${current}/${total}`;
        if (this.lastCounterKey === key) return;
        this.lastCounterKey = key;
        if (this.counterText) this.counterText.textContent = `${current} / ${total}`;
        if (this.counterSr) {
          this.counterSr.textContent = this.counterTemplate
            ? this.counterTemplate.replace('__CURRENT__', current).replace('__TOTAL__', total)
            : `${current} / ${total}`;
        }
      }

      showActiveMedia() {
        this.querySelectorAll(
          `[data-media-id]:not([data-media-id="${this.openedBy.getAttribute('data-media-id')}"])`
        ).forEach((element) => {
          element.classList.remove('active');
        });
        const activeMedia = this.querySelector(`[data-media-id="${this.openedBy.getAttribute('data-media-id')}"]`);
        const activeMediaTemplate = activeMedia.querySelector('template');
        const activeMediaContent = activeMediaTemplate ? activeMediaTemplate.content : null;
        activeMedia.classList.add('active');
        // 手机上灯箱横向翻页，要横向滚到被点的那张；图片已不超宽，不再需要居中 scrollLeft
        activeMedia.scrollIntoView({ block: 'start', inline: 'center', behavior: 'instant' });
        this.lastCounterKey = '';
        this.updateCounter(activeMedia);

        if (
          activeMedia.nodeName == 'DEFERRED-MEDIA' &&
          activeMediaContent &&
          activeMediaContent.querySelector('.js-youtube')
        )
          activeMedia.loadContent();
      }
    }
  );
}

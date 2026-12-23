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
        this.prevBtn = this.querySelector('[data-gallery-step="-1"]');
        this.nextBtn = this.querySelector('[data-gallery-step="1"]');
        this.footer = this.querySelector('.product-media-modal__footer');
        this.caption = this.querySelector('[data-gallery-caption]');
        this.thumbs = this.querySelector('[data-gallery-thumbs]');
        this.videoBadgeLabel = this.querySelector('[data-badge-video]')?.textContent?.trim() || 'Video';
        this.modelBadgeLabel = this.querySelector('[data-badge-model]')?.textContent?.trim() || '3D';
        this.playIconTpl = this.querySelector('[data-icon-play]');
        this.modelIconTpl = this.querySelector('[data-icon-model]');
        this.productTitle = (this.dataset.productTitle || '').trim();

        this.currentIndex = 0;
        this.lastCounterKey = '';
        this.lastThumbSignature = '';
        this.pointerDownPos = null;
        this.touchStart = null;
        this.programmaticTarget = null;
        this.programmaticTimer = null;
        this.lastContentWidth = 0;

        this.onResize = () => {
          if (!this.hasAttribute('open')) return;
          const nextWidth = this.content?.clientWidth || 0;
          // Ignore vertical-only resize from mobile Safari URL bar collapse/expand so swipes are never interrupted.
          if (nextWidth > 0 && nextWidth === this.lastContentWidth) return;
          this.lastContentWidth = nextWidth;
          window.cancelAnimationFrame(this.scrollFrame);
          const items = this.getVisibleMedia();
          if (!items.length) return;
          const idx = Math.max(0, Math.min(items.length - 1, this.currentIndex));
          this.scrollToIndex(idx, 'instant');
          this.syncUI(items, idx);
        };

        window.addEventListener('pageshow', (event) => {
          if (event.persisted && this.hasAttribute('open')) this.hide({ fromBfcache: true });
        });

        this.onKeyDown = (event) => {
          if (!this.hasAttribute('open')) return;
          if (event.altKey || event.ctrlKey || event.metaKey) return;
          const tag = event.target?.tagName;
          if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
          if (event.key === 'ArrowLeft') {
            event.preventDefault();
            this.goToIndex(this.currentIndex - 1);
          } else if (event.key === 'ArrowRight') {
            event.preventDefault();
            this.goToIndex(this.currentIndex + 1);
          } else if (event.key === 'Home') {
            event.preventDefault();
            this.goToIndex(0);
          } else if (event.key === 'End') {
            event.preventDefault();
            const items = this.getVisibleMedia();
            if (items.length) this.goToIndex(items.length - 1);
          }
        };

        this.querySelectorAll('[data-gallery-step]').forEach((btn) => {
          btn.addEventListener('click', (event) => {
            event.stopPropagation();
            this.goToIndex(this.currentIndex + Number(btn.dataset.galleryStep || 0));
          });
        });

        this.thumbs?.addEventListener('click', (event) => {
          const thumb = event.target.closest('[data-gallery-index]');
          if (!thumb) return;
          event.stopPropagation();
          this.goToIndex(Number(thumb.dataset.galleryIndex));
        });

        this.content?.addEventListener(
          'scroll',
          () => {
            if (!this.hasAttribute('open')) return;
            window.cancelAnimationFrame(this.scrollFrame);
            this.scrollFrame = window.requestAnimationFrame(() => {
              const items = this.getVisibleMedia();
              if (!items.length) return;
              const width = this.content.clientWidth;
              const nextIndex = width > 0 ? Math.round(this.content.scrollLeft / width) : 0;
              const clamped = Math.max(0, Math.min(items.length - 1, nextIndex));
              if (this.programmaticTarget !== null) {
                if (clamped === this.programmaticTarget) {
                  this.programmaticTarget = null;
                  window.clearTimeout(this.programmaticTimer);
                } else {
                  return;
                }
              }
              if (clamped === this.currentIndex) return;
              window.pauseAllMedia?.();
              this.syncUI(items, clamped);
            });
          },
          { passive: true }
        );

        this.content?.addEventListener(
          'scrollend',
          () => {
            if (this.programmaticTarget !== null) {
              this.programmaticTarget = null;
              window.clearTimeout(this.programmaticTimer);
            }
          },
          { passive: true }
        );

        this.addEventListener('pointerdown', (event) => {
          this.programmaticTarget = null;
          window.clearTimeout(this.programmaticTimer);
          if (event.pointerType === 'mouse' && event.button === 0) {
            this.pointerDownPos = { x: event.clientX, y: event.clientY };
          } else {
            this.pointerDownPos = null;
          }
        });

        this.addEventListener('pointerup', (event) => {
          if (event.pointerType !== 'mouse' || event.button !== 0) return;
          const down = this.pointerDownPos;
          this.pointerDownPos = null;
          if (down && Math.hypot(event.clientX - down.x, event.clientY - down.y) > 8) return;
          if (this.shouldCloseOnBackdropClick(event)) this.hide();
        });

        this.content?.addEventListener(
          'touchstart',
          (event) => {
            this.programmaticTarget = null;
            window.clearTimeout(this.programmaticTimer);
            if (event.touches.length !== 1) {
              this.touchStart = null;
              return;
            }
            if (event.target.closest('video, iframe, model-viewer, button')) {
              this.touchStart = null;
              return;
            }
            this.touchStart = { x: event.touches[0].clientX, y: event.touches[0].clientY };
          },
          { passive: true }
        );

        this.content?.addEventListener(
          'touchcancel',
          () => {
            this.touchStart = null;
          },
          { passive: true }
        );

        this.content?.addEventListener(
          'touchend',
          (event) => {
            if (!this.touchStart || event.changedTouches.length !== 1) return;
            const dy = event.changedTouches[0].clientY - this.touchStart.y;
            const dx = Math.abs(event.changedTouches[0].clientX - this.touchStart.x);
            this.touchStart = null;
            if (dy > 100 && dy > dx * 1.6) this.hide();
          },
          { passive: true }
        );
      }

      disconnectedCallback() {
        window.removeEventListener('resize', this.onResize);
        this.removeEventListener('keydown', this.onKeyDown);
      }

      hide(options) {
        window.cancelAnimationFrame(this.scrollFrame);
        window.clearTimeout(this.programmaticTimer);
        this.programmaticTarget = null;
        window.removeEventListener('resize', this.onResize);
        this.removeEventListener('keydown', this.onKeyDown);
        if (this.counter) this.counter.hidden = true;
        if (this.prevBtn) this.prevBtn.hidden = true;
        if (this.nextBtn) this.nextBtn.hidden = true;
        if (this.footer) this.footer.hidden = true;
        this.removeAttribute('data-has-counter');
        this.removeAttribute('data-has-footer');
        this.lastCounterKey = '';
        super.hide(options);
      }

      show(opener) {
        super.show(opener);
        window.addEventListener('resize', this.onResize);
        this.addEventListener('keydown', this.onKeyDown);
        this.showActiveMedia();
      }

      shouldCloseOnBackdropClick(event) {
        const target = event.target;
        if (!target) return false;
        if (
          target.closest(
            'button, a, video, iframe, model-viewer, deferred-media, product-model, .product-media-modal__thumbs, .product-media-modal__caption, .product-media-modal__counter'
          )
        ) {
          return false;
        }
        if (target.tagName === 'IMG' && target.parentElement === this.content) {
          return this.isPointOutsideContainedImage(target, event.clientX, event.clientY);
        }
        return Boolean(
          target.closest(
            '.product-media-modal__dialog, .product-media-modal__header, .product-media-modal__stage, .product-media-modal__footer, .product-media-modal__content'
          ) || target === this
        );
      }

      isPointOutsideContainedImage(img, clientX, clientY) {
        const rect = img.getBoundingClientRect();
        if (!rect.width || !rect.height || !img.naturalWidth || !img.naturalHeight) return false;
        const style = window.getComputedStyle(img);
        const padLeft = parseFloat(style.paddingLeft) || 0;
        const padRight = parseFloat(style.paddingRight) || 0;
        const padTop = parseFloat(style.paddingTop) || 0;
        const padBottom = parseFloat(style.paddingBottom) || 0;
        const cLeft = rect.left + padLeft;
        const cTop = rect.top + padTop;
        const cW = Math.max(0, rect.width - padLeft - padRight);
        const cH = Math.max(0, rect.height - padTop - padBottom);
        if (cW <= 0 || cH <= 0) return false;

        const natRatio = img.naturalWidth / img.naturalHeight;
        let drawnW = cW;
        let drawnH = cH;
        if (cW / cH > natRatio) {
          drawnH = cH;
          drawnW = cH * natRatio;
        } else {
          drawnW = cW;
          drawnH = cW / natRatio;
        }
        const drawnLeft = cLeft + (cW - drawnW) / 2;
        const drawnTop = cTop + (cH - drawnH) / 2;
        return (
          clientX < drawnLeft ||
          clientX > drawnLeft + drawnW ||
          clientY < drawnTop ||
          clientY > drawnTop + drawnH
        );
      }

      getVisibleMedia(forceRefresh = false) {
        if (!this.content) return [];
        if (!forceRefresh && Array.isArray(this._visibleMediaCache) && this._visibleMediaCache.length) {
          return this._visibleMediaCache;
        }
        this._visibleMediaCache = [...this.content.children].filter(
          (el) => el.hasAttribute('data-media-id') && window.getComputedStyle(el).display !== 'none'
        );
        return this._visibleMediaCache;
      }

      getMediaType(el) {
        if (!el) return 'image';
        if (el.dataset.mediaType) return el.dataset.mediaType;
        if (el.classList.contains('product-media-modal__model')) return 'model';
        if (el.tagName === 'DEFERRED-MEDIA') return 'video';
        return 'image';
      }

      getMediaAlt(el) {
        if (!el) return '';
        const raw = el.tagName === 'IMG' ? el.getAttribute('alt') : el.dataset.mediaAlt || el.querySelector('img')?.getAttribute('alt');
        const text = (raw || '').trim();
        if (!text) return '';
        if (this.productTitle && text === this.productTitle) return '';
        if (/^[\w-]+\.(jpe?g|png|webp|gif|avif|mp4|mov)$/i.test(text)) return '';
        return text;
      }

      getThumbSource(el) {
        const img = el.tagName === 'IMG' ? el : el.querySelector('.deferred-media__poster img, img');
        if (!img) return '';
        return img.dataset?.thumbSrc || img.currentSrc || img.getAttribute('src') || '';
      }

      applyGalleryPlaceholder(mediaEl, img) {
        if (!img || !img.style || typeof img.addEventListener !== 'function') return;
        if (img.complete && img.naturalWidth > 0) return;
        const mediaId = mediaEl?.getAttribute?.('data-media-id') || '';
        let fallbackSrc = img.dataset?.thumbSrc || '';
        if (mediaId && typeof document !== 'undefined' && typeof document.querySelectorAll === 'function') {
          const candidates = document.querySelectorAll(`[data-media-id$="-${mediaId}"] img, [data-media-id="${mediaId}"] img`);
          for (const candidate of candidates) {
            if (typeof this.contains === 'function' && this.contains(candidate)) continue;
            if (candidate.complete && candidate.naturalWidth > 0 && candidate.currentSrc) {
              fallbackSrc = candidate.currentSrc;
              break;
            }
          }
        }
        if (!fallbackSrc || fallbackSrc === img.currentSrc) return;
        const safeUrl = fallbackSrc.replace(/["\\]/g, '\\$&');
        img.style.backgroundImage = `url("${safeUrl}")`;
        img.style.backgroundSize = 'contain';
        img.style.backgroundPosition = 'center';
        img.style.backgroundRepeat = 'no-repeat';
        const clear = () => {
          img.style.backgroundImage = '';
          img.style.backgroundSize = '';
          img.style.backgroundPosition = '';
          img.style.backgroundRepeat = '';
        };
        img.addEventListener('load', clear, { once: true });
        img.addEventListener('error', clear, { once: true });
      }

      prioritizeNearbyMedia(items, index) {
        const total = items.length;
        if (!total) return;
        const clamped = Math.max(0, Math.min(total - 1, index));
        items.forEach((el, i) => {
          const img = el.tagName === 'IMG' ? el : el.querySelector('.deferred-media__poster img, img');
          if (!img) return;
          if (Math.abs(i - clamped) <= 1) {
            img.loading = 'eager';
            img.fetchPriority = 'high';
            this.applyGalleryPlaceholder(el, img);
          } else if (img.fetchPriority === 'high') {
            img.fetchPriority = 'auto';
          }
        });
      }

      onMediaUpdated() {
        this._visibleMediaCache = null;
        this.lastThumbSignature = '';
        if (!this.hasAttribute('open')) return;
        this.showActiveMedia();
      }

      buildThumbnails(items) {
        if (!this.thumbs) return;
        const signature = items.map((el) => el.getAttribute('data-media-id')).join(',');
        if (items.length <= 1) {
          this.lastThumbSignature = '';
          this.thumbs.replaceChildren();
          this.thumbs.hidden = true;
          return;
        }
        this.thumbs.hidden = false;
        if (signature === this.lastThumbSignature && this.thumbs.children.length === items.length) return;
        this.lastThumbSignature = signature;

        const total = items.length;
        const buttons = items.map((el, i) => {
          const type = this.getMediaType(el);
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'product-media-modal__thumb';
          btn.dataset.galleryIndex = String(i);

          const baseLabel = this.counterTemplate
            ? this.counterTemplate.replace('__CURRENT__', i + 1).replace('__TOTAL__', total)
            : `${i + 1} / ${total}`;
          const typeSuffix =
            type === 'video' || type === 'external_video'
              ? ` (${this.videoBadgeLabel})`
              : type === 'model'
                ? ` (${this.modelBadgeLabel})`
                : '';
          btn.setAttribute('aria-label', `${baseLabel}${typeSuffix}`);

          const src = this.getThumbSource(el);
          if (src) {
            const thumbImg = document.createElement('img');
            thumbImg.src = src;
            thumbImg.alt = '';
            thumbImg.decoding = 'async';
            btn.append(thumbImg);
          }

          if (type === 'video' || type === 'external_video' || type === 'model') {
            const badge = document.createElement('span');
            badge.className = 'product-media-modal__thumb-badge';
            badge.setAttribute('aria-hidden', 'true');
            const tpl = type === 'model' ? this.modelIconTpl : this.playIconTpl;
            if (tpl) badge.append(tpl.content.cloneNode(true));
            btn.append(badge);
          }

          return btn;
        });

        this.thumbs.replaceChildren(...buttons);
      }

      scrollToIndex(index, behavior) {
        if (!this.content) return;
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const resolved = behavior || (reduced ? 'instant' : 'smooth');
        const width = this.content.clientWidth;
        window.clearTimeout(this.programmaticTimer);
        if (resolved === 'smooth' && width > 0) {
          this.programmaticTarget = index;
          this.programmaticTimer = window.setTimeout(() => {
            this.programmaticTarget = null;
          }, 500);
        } else {
          this.programmaticTarget = null;
        }
        if (width > 0) {
          this.content.scrollTo({ left: index * width, behavior: resolved });
        } else {
          const target = this.getVisibleMedia()[index];
          target?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'instant' });
        }
      }

      goToIndex(index, behavior) {
        const items = this.getVisibleMedia();
        if (!items.length) return;
        const next = Math.max(0, Math.min(items.length - 1, index));
        if (next !== this.currentIndex) window.pauseAllMedia?.();
        this.scrollToIndex(next, behavior);
        this.syncUI(items, next);
      }

      updateCounter(activeMedia) {
        const items = this.getVisibleMedia();
        if (!items.length) return;
        let index = activeMedia ? items.indexOf(activeMedia) : -1;
        if (index === -1 && this.content) {
          const width = this.content.clientWidth;
          index = width > 0 ? Math.round(this.content.scrollLeft / width) : 0;
        }
        const clamped = Math.max(0, Math.min(items.length - 1, index));
        this.syncUI(items, clamped);
      }

      syncUI(items, index) {
        const total = items.length;
        const clamped = Math.max(0, Math.min(Math.max(0, total - 1), index));
        const activeMedia = items[clamped];
        this.currentIndex = clamped;

        items.forEach((el, i) => {
          el.classList.toggle('active', i === clamped);
        });
        this.prioritizeNearbyMedia(items, clamped);

        const hasMultiple = total > 1;
        if (this.counter) {
          this.counter.hidden = !hasMultiple;
          this.toggleAttribute('data-has-counter', hasMultiple);
          if (!hasMultiple) {
            this.lastCounterKey = '';
          } else {
            const current = clamped + 1;
            const key = `${current}/${total}`;
            if (this.lastCounterKey !== key) {
              this.lastCounterKey = key;
              if (this.counterText) this.counterText.textContent = `${current} / ${total}`;
              if (this.counterSr) {
                this.counterSr.textContent = this.counterTemplate
                  ? this.counterTemplate.replace('__CURRENT__', current).replace('__TOTAL__', total)
                  : `${current} / ${total}`;
              }
            }
          }
        }

        if (this.prevBtn) {
          this.prevBtn.hidden = !hasMultiple;
          this.prevBtn.disabled = clamped <= 0;
        }
        if (this.nextBtn) {
          this.nextBtn.hidden = !hasMultiple;
          this.nextBtn.disabled = clamped >= total - 1;
        }

        const captionText = this.getMediaAlt(activeMedia);
        if (this.caption) {
          this.caption.textContent = captionText;
          this.caption.hidden = !captionText;
        }

        if (this.thumbs) {
          this.thumbs.hidden = !hasMultiple;
          if (hasMultiple) {
            const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            [...this.thumbs.children].forEach((thumb, i) => {
              if (i === clamped) {
                thumb.setAttribute('aria-current', 'true');
                thumb.scrollIntoView({ block: 'nearest', inline: 'center', behavior: reduced ? 'instant' : 'smooth' });
              } else {
                thumb.removeAttribute('aria-current');
              }
            });
          }
        }

        const showFooter = hasMultiple || Boolean(captionText);
        if (this.footer) this.footer.hidden = !showFooter;
        this.toggleAttribute('data-has-footer', showFooter);
      }

      showActiveMedia() {
        const items = this.getVisibleMedia(true);
        if (!items.length) return;
        const requestedId = this.openedBy?.getAttribute('data-media-id');
        let activeMedia = requestedId ? items.find((el) => el.getAttribute('data-media-id') === requestedId) : null;
        if (!activeMedia) activeMedia = items[0];

        this.querySelectorAll('[data-media-id]').forEach((element) => {
          element.classList.toggle('active', element === activeMedia);
        });

        this.buildThumbnails(items);
        const targetIndex = Math.max(0, items.indexOf(activeMedia));
        this.prioritizeNearbyMedia(items, targetIndex);
        this.lastCounterKey = '';
        this.scrollToIndex(targetIndex, 'instant');
        this.syncUI(items, targetIndex);

        const activeMediaTemplate = activeMedia.querySelector('template');
        const activeMediaContent = activeMediaTemplate ? activeMediaTemplate.content : null;
        if (
          activeMedia.nodeName === 'DEFERRED-MEDIA' &&
          activeMediaContent &&
          activeMediaContent.querySelector('.js-youtube')
        ) {
          activeMedia.loadContent();
        }
      }
    }
  );
}

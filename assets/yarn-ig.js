// hitoami Instagram gallery & Mobbin-inspired lightbox controller.
// Supports native Shopify HLS/MP4 videos and lazy-loaded Instagram Embed fallback on demand.
class YarnIgGallery extends HTMLElement {
  connectedCallback() {
    if (this.dataset.yigBound === 'true') return;
    this.dataset.yigBound = 'true';

    const jsonEl = this.querySelector('[data-yig-items]');
    this.dialog = this.querySelector('[data-yig-dialog]');
    if (!jsonEl || !this.dialog) return;

    try {
      this.items = JSON.parse(jsonEl.textContent || '[]');
    } catch {
      this.items = [];
    }
    if (!this.items.length) return;

    this.index = 0;
    this.opener = null;
    this.videoEl = this.dialog.querySelector('[data-yig-video]');
    this.imgWrap = this.dialog.querySelector('[data-yig-img-wrap]');
    this.embedEl = this.dialog.querySelector('[data-yig-embed]');
    this.playBtn = this.dialog.querySelector('[data-yig-play]');
    this.scrimEl = this.dialog.querySelector('[data-yig-scrim]');
    this.timeEl = this.dialog.querySelector('[data-yig-time]');
    this.progressEl = this.dialog.querySelector('[data-yig-progress]');
    this.muteBtn = this.dialog.querySelector('[data-yig-mute]');
    this.muteBtnM = this.dialog.querySelector('[data-yig-mute-m]');
    this.prevBtn = this.dialog.querySelector('[data-yig-prev]');
    this.nextBtn = this.dialog.querySelector('[data-yig-next]');
    this.mThumb = this.dialog.querySelector('[data-yig-m-thumb]');

    this.addEventListener('click', (event) => {
      const trigger = event.target.closest('[data-yig-open]');
      if (!trigger) return;
      const idx = Number(trigger.dataset.yigOpen);
      if (!Number.isNaN(idx)) this.open(idx, trigger);
    });

    this.dialog.querySelectorAll('[data-yig-close], [data-yig-close-m]').forEach((btn) => {
      btn.addEventListener('click', () => this.dialog.close());
    });

    this.prevBtn?.addEventListener('click', () => this.show(this.index - 1));
    this.nextBtn?.addEventListener('click', () => this.show(this.index + 1));

    this.playBtn?.addEventListener('click', () => this.togglePlay());
    this.videoEl?.addEventListener('click', () => this.togglePlay());

    const handleMute = () => {
      if (!this.videoEl) return;
      this.videoEl.muted = !this.videoEl.muted;
      this.syncMuteUI();
    };
    this.muteBtn?.addEventListener('click', handleMute);
    this.muteBtnM?.addEventListener('click', handleMute);

    this.videoEl?.addEventListener('timeupdate', () => this.syncProgress());
    this.videoEl?.addEventListener('loadedmetadata', () => this.syncProgress());
    this.videoEl?.addEventListener('play', () => this.dialog.setAttribute('data-playing', 'true'));
    this.videoEl?.addEventListener('pause', () => this.dialog.setAttribute('data-playing', 'false'));

    const seekOnBar = (barEl, event) => {
      if (!this.videoEl || !this.videoEl.duration) return;
      const rect = barEl.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / (rect.width || 1)));
      this.videoEl.currentTime = ratio * this.videoEl.duration;
    };
    this.dialog.querySelector('[data-yig-bar]')?.addEventListener('click', (e) => seekOnBar(e.currentTarget, e));
    this.dialog.querySelector('[data-yig-m-bar]')?.addEventListener('click', (e) => seekOnBar(e.currentTarget, e));

    this.dialog.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowLeft') this.show(this.index - 1);
      if (event.key === 'ArrowRight') this.show(this.index + 1);
    });

    this.dialog.addEventListener('click', (event) => {
      if (event.target === this.dialog || event.target.dataset.yigStage !== undefined) {
        this.dialog.close();
      }
    });

    this.dialog.addEventListener('close', () => {
      if (this.dialog._yarnSkipHistory) {
        this.dialog._yarnSkipHistory = false;
        window.YarnOverlayHistory?.discard(this.dialog);
      } else {
        window.YarnOverlayHistory?.pop(this.dialog);
      }
      this.teardownMedia();
      document.documentElement.classList.remove('yig-lightbox-open');
      window.YarnScrollLock?.unlock(this);
      if (this.opener && typeof this.opener.focus === 'function') {
        this.opener.focus({ preventScroll: true });
      }
    });

    window.addEventListener('pageshow', (event) => {
      if (event.persisted && this.dialog?.open) {
        this.dialog._yarnSkipHistory = true;
        this.dialog.close();
      }
    });

    const mediaEl = this.dialog.querySelector('[data-yig-media]');
    if (mediaEl) {
      let startX = 0;
      let startY = 0;
      let tracking = false;
      mediaEl.addEventListener('touchstart', (e) => {
        if (e.touches.length !== 1 || e.target.closest('a, button, iframe, [data-yig-bar], [data-yig-m-bar], .yig-lightbox__m-card')) {
          tracking = false;
          return;
        }
        tracking = true;
        startX = e.touches[0].clientX;
        startY = e.touches[0].clientY;
      }, { passive: true });
      mediaEl.addEventListener('touchcancel', () => { tracking = false; }, { passive: true });
      mediaEl.addEventListener('touchend', (e) => {
        if (!tracking || e.changedTouches.length !== 1) {
          tracking = false;
          return;
        }
        tracking = false;
        const dx = e.changedTouches[0].clientX - startX;
        const dy = e.changedTouches[0].clientY - startY;
        if (dy > 90 && dy > Math.abs(dx) * 1.5) {
          this.dialog.close();
        } else if (this.items.length > 1 && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
          this.show(dx < 0 ? this.index + 1 : this.index - 1);
        }
      }, { passive: true });
    }
  }

  open(index, opener) {
    this.opener = opener;
    document.documentElement.classList.add('yig-lightbox-open');
    window.YarnScrollLock?.lock(this);
    if (!this.dialog.open) {
      this.dialog._yarnSkipHistory = false;
      this.dialog.showModal();
      window.YarnOverlayHistory?.push(this.dialog, () => {
        if (this.dialog.open) {
          this.dialog._yarnSkipHistory = true;
          this.dialog.close();
        }
      });
    }
    this.show(index);
    const closeBtn = Array.from(this.dialog.querySelectorAll('[data-yig-close], [data-yig-close-m]')).find(
      (btn) => btn.offsetParent !== null
    );
    if (closeBtn) {
      closeBtn.focus({ preventScroll: true });
    }
    this.resetBodyScroll();
  }

  show(rawIndex) {
    if (!this.items.length) return;
    const count = this.items.length;
    this.index = ((rawIndex % count) + count) % count;
    const item = this.items[this.index];

    this.teardownMedia();
    this.renderMedia(item);
    this.renderDetails(item, count);
    this.renderMobileOverlay(item);
    this.resetBodyScroll();

    const single = count < 2;
    if (this.prevBtn) this.prevBtn.hidden = single;
    if (this.nextBtn) this.nextBtn.hidden = single;
  }

  resetBodyScroll() {
    const body = this.dialog.querySelector('.yig-lightbox__body');
    if (body) body.scrollTop = 0;
  }

  teardownMedia() {
    if (this.videoEl) {
      this.videoEl.pause();
      this.videoEl.removeAttribute('src');
      this.videoEl.replaceChildren();
      this.videoEl.load();
      this.videoEl.hidden = true;
    }
    if (this.imgWrap) {
      this.imgWrap.replaceChildren();
      this.imgWrap.hidden = true;
    }
    if (this.embedEl) {
      this.embedEl.replaceChildren();
      this.embedEl.hidden = true;
    }
    this.dialog.removeAttribute('data-playing');
    this.dialog.removeAttribute('data-mode');
  }

  getCardPreviewSrc(index) {
    const trigger =
      (this.opener?.dataset?.yigOpen === String(index) ? this.opener : null) ||
      this.querySelector(`[data-yig-open="${index}"]`);
    const cardImg = trigger?.querySelector('img');
    if (!cardImg) return '';
    if ('complete' in cardImg && (!cardImg.complete || cardImg.naturalWidth === 0)) return '';
    return cardImg.currentSrc || cardImg.getAttribute('src') || '';
  }

  mountProgressiveImage(targetImg, fullUrl, previewSrc, item) {
    if (previewSrc && fullUrl && previewSrc !== fullUrl) {
      targetImg.src = previewSrc;
      const hiRes = new Image();
      hiRes.decoding = 'async';
      hiRes.addEventListener(
        'load',
        () => {
          if (targetImg.isConnected && this.items[this.index] === item) {
            targetImg.src = fullUrl;
          }
        },
        { once: true }
      );
      hiRes.src = fullUrl;
      if (hiRes.complete && hiRes.naturalWidth > 0) {
        targetImg.src = fullUrl;
      }
      return;
    }
    targetImg.src = fullUrl || previewSrc || '';
  }

  renderMedia(item) {
    const hasVideoSources = Array.isArray(item.videoSources) && item.videoSources.length > 0;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const previewSrc = this.getCardPreviewSrc(this.index);

    if (hasVideoSources && this.videoEl) {
      this.dialog.setAttribute('data-mode', 'video');
      this.videoEl.hidden = false;
      this.videoEl.defaultMuted = true;
      this.videoEl.muted = true;
      this.videoEl.poster = previewSrc || item.coverUrl || '';
      item.videoSources.forEach((src) => {
        if (!src || !src.url) return;
        const source = document.createElement('source');
        source.src = src.url;
        if (src.mimeType) source.type = src.mimeType;
        this.videoEl.appendChild(source);
      });
      this.videoEl.load();
      if (!reduced) {
        this.videoEl.play().catch(() => {});
      }
      if (this.playBtn) this.playBtn.hidden = false;
      if (this.scrimEl) this.scrimEl.hidden = false;
      if (this.muteBtnM) this.muteBtnM.hidden = false;
      const mBar = this.dialog.querySelector('[data-yig-m-bar]');
      if (mBar) mBar.hidden = false;
      this.syncMuteUI();
      this.syncProgress();
      return;
    }

    if (item.isVideo && item.igUrl && this.embedEl) {
      this.dialog.setAttribute('data-mode', 'embed');
      this.embedEl.hidden = false;
      if (this.playBtn) this.playBtn.hidden = true;
      if (this.scrimEl) this.scrimEl.hidden = true;
      if (this.muteBtnM) this.muteBtnM.hidden = true;
      const mBar = this.dialog.querySelector('[data-yig-m-bar]');
      if (mBar) mBar.hidden = true;
      this.mountInstagramEmbed(item);
      return;
    }

    this.dialog.setAttribute('data-mode', 'image');
    if (this.imgWrap && (item.coverUrl || previewSrc)) {
      const img = document.createElement('img');
      img.alt = item.caption || '';
      img.decoding = 'async';
      this.mountProgressiveImage(img, item.coverUrl, previewSrc, item);
      this.imgWrap.appendChild(img);
      this.imgWrap.hidden = false;
    }
    if (this.playBtn) this.playBtn.hidden = true;
    if (this.scrimEl) this.scrimEl.hidden = true;
    if (this.muteBtnM) this.muteBtnM.hidden = true;
    const mBar = this.dialog.querySelector('[data-yig-m-bar]');
    if (mBar) mBar.hidden = true;
  }

  getCanonicalEmbedUrl(rawUrl) {
    if (!rawUrl) return '';
    const match = rawUrl.match(/instagram\.com\/(?:[^/?#]+\/)?(reel|p|tv)\/([^/?#]+)/i);
    if (!match) return '';
    return `https://www.instagram.com/${match[1].toLowerCase()}/${match[2]}/embed/`;
  }

  mountInstagramEmbed(item) {
    if (!this.embedEl || !item?.igUrl) return;
    const cleanUrl = item.igUrl.split('?')[0];
    const embedUrl = this.getCanonicalEmbedUrl(cleanUrl);

    if (embedUrl) {
      const iframe = document.createElement('iframe');
      iframe.className = 'yig-lightbox__embed-frame';
      iframe.src = embedUrl;
      iframe.title = item.caption || 'Instagram';
      iframe.loading = 'lazy';
      iframe.allowFullscreen = true;
      iframe.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture; web-share');
      iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
      this.embedEl.appendChild(iframe);
      return;
    }

    const a = document.createElement('a');
    a.className = 'yig-lightbox__embed-fallback';
    a.href = cleanUrl;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';

    if (item.coverUrl) {
      const img = document.createElement('img');
      img.className = 'yig-lightbox__embed-cover';
      img.src = item.coverUrl;
      img.alt = item.caption || '';
      img.decoding = 'async';
      a.appendChild(img);
    }

    const cta = document.createElement('span');
    cta.className = 'yig-lightbox__embed-cta';
    const label = this.dialog.dataset.i18nViewOnIg || 'Instagram';
    cta.textContent = label;
    a.appendChild(cta);

    this.embedEl.appendChild(a);
  }

  getFallbackUrl(item) {
    if (item && item.fallbackUrl) return item.fallbackUrl;
    if (this.dialog && this.dialog.dataset.fallbackUrl) return this.dialog.dataset.fallbackUrl;
    const root = (window.Shopify && window.Shopify.routes && window.Shopify.routes.root) || '/';
    return `${root.replace(/\/+$/, '')}/collections/yarn`;
  }

  formatLinkedPrice(prod, d) {
    if (prod && prod.kind === 'kit') {
      if (prod.state === 'sold_out') {
        return { text: d.dataset.i18nKitSoldOut || '', muted: true };
      }
      if (prod.state === 'pending' || !prod.price) {
        return { text: d.dataset.i18nKitPending || '', muted: true };
      }
    }
    return { text: (prod && prod.price) || '', muted: false };
  }

  renderDetails(item, count) {
    const d = this.dialog;
    d.querySelector('[data-yig-category]').textContent = item.categoryLabel || '';
    d.querySelector('[data-yig-counter]').textContent = count > 1 ? `${this.index + 1} / ${count}` : '';

    const titleEl = d.querySelector('[data-yig-title]');
    titleEl.textContent = item.caption || '';
    titleEl.hidden = !titleEl.textContent;

    const products = Array.isArray(item.products) ? item.products : [];
    const prodWrap = d.querySelector('[data-yig-products-wrap]');
    const prodList = d.querySelector('[data-yig-products]');
    const secHead = d.querySelector('[data-yig-sec-head]');
    const fallbackWrap = d.querySelector('[data-yig-fallback-wrap]');
    const noteWrap = d.querySelector('[data-yig-note-wrap]');
    const noteEl = d.querySelector('[data-yig-note]');
    const primaryCta = d.querySelector('[data-yig-primary-cta]');
    const igLink = d.querySelector('[data-yig-ig-link]');

    if (igLink) {
      igLink.href = item.igUrl || 'https://www.instagram.com/hitoami_official/';
    }

    prodList.replaceChildren();
    if (products.length > 0) {
      prodWrap.hidden = false;
      fallbackWrap.hidden = true;

      const hasKit = products.some((p) => p && p.kind === 'kit');
      const hasYarn = products.some((p) => !p || p.kind !== 'kit');
      if (secHead) {
        if (hasKit && hasYarn) {
          secHead.textContent = d.dataset.i18nUsedKitsAndYarns || d.dataset.i18nUsedYarns || '';
        } else if (hasKit) {
          secHead.textContent = d.dataset.i18nUsedKits || d.dataset.i18nUsedYarns || '';
        } else {
          secHead.textContent = d.dataset.i18nUsedYarns || '';
        }
      }

      products.forEach((prod) => {
        const card = document.createElement('a');
        card.className = 'yig-lightbox__prod-card';
        card.href = prod.url || '#';

        if (prod.imageUrl) {
          const img = document.createElement('img');
          img.src = prod.imageUrl;
          img.width = 62;
          img.height = 62;
          img.alt = '';
          img.loading = 'lazy';
          card.appendChild(img);
        }

        const info = document.createElement('div');
        info.className = 'yig-lightbox__prod-info';
        if (prod.kind === 'kit' && d.dataset.i18nKitBadge) {
          const badgeEl = document.createElement('span');
          badgeEl.className = 'yig-lightbox__prod-badge';
          badgeEl.textContent = d.dataset.i18nKitBadge;
          info.appendChild(badgeEl);
        }
        const nameEl = document.createElement('strong');
        nameEl.textContent = prod.title || '';
        info.appendChild(nameEl);
        if (prod.spec) {
          const specEl = document.createElement('span');
          specEl.className = 'yig-lightbox__prod-spec';
          specEl.textContent = prod.spec;
          info.appendChild(specEl);
        }
        const priceInfo = this.formatLinkedPrice(prod, d);
        if (priceInfo.text) {
          const priceEl = document.createElement('span');
          priceEl.className = priceInfo.muted
            ? 'yig-lightbox__prod-price yig-lightbox__prod-price--muted'
            : 'yig-lightbox__prod-price';
          priceEl.textContent = priceInfo.text;
          info.appendChild(priceEl);
        }
        card.appendChild(info);

        const chevron = document.createElement('span');
        chevron.className = 'yig-lightbox__prod-chevron';
        chevron.setAttribute('aria-hidden', 'true');
        chevron.textContent = '›';
        card.appendChild(chevron);

        prodList.appendChild(card);
      });

      if (item.note) {
        noteEl.textContent = item.note;
        noteWrap.hidden = false;
      } else {
        noteWrap.hidden = true;
      }

      const first = products[0];
      primaryCta.href = first.url || '#';
      primaryCta.textContent = first.kind === 'kit'
        ? (d.dataset.i18nViewKit || d.dataset.i18nViewYarn || '')
        : (d.dataset.i18nViewYarn || '');
    } else {
      prodWrap.hidden = true;
      fallbackWrap.hidden = false;
      primaryCta.href = this.getFallbackUrl(item);
      primaryCta.textContent = d.dataset.i18nBrowseBeginner || '';
    }
  }

  renderMobileOverlay(item) {
    const d = this.dialog;
    const products = Array.isArray(item.products) ? item.products : [];
    const mTitle = d.querySelector('[data-yig-m-title]');
    const mSub = d.querySelector('[data-yig-m-sub]');
    const mProdTitle = d.querySelector('[data-yig-m-prod-title]');
    const mProdMeta = d.querySelector('[data-yig-m-prod-meta]');
    const mCta = d.querySelector('[data-yig-m-cta]');
    const mIg = d.querySelector('[data-yig-m-ig]');

    mTitle.textContent = item.caption || '';
    mSub.textContent = item.note || '';
    mSub.hidden = !mSub.textContent;
    if (mIg) mIg.href = item.igUrl || 'https://www.instagram.com/hitoami_official/';

    this.mThumb.replaceChildren();
    if (products.length > 0) {
      const p = products[0];
      if (p.imageUrl) {
        const img = document.createElement('img');
        img.src = p.imageUrl;
        img.width = 52;
        img.height = 52;
        img.alt = '';
        this.mThumb.appendChild(img);
      }
      const priceInfo = this.formatLinkedPrice(p, d);
      mProdTitle.textContent = p.title || '';
      if (p.kind === 'kit') {
        mProdMeta.textContent = [d.dataset.i18nKitTag, priceInfo.text, item.note].filter(Boolean).join(' · ');
        mCta.textContent = d.dataset.i18nViewKitShort || d.dataset.i18nViewYarnShort || '';
      } else {
        mProdMeta.textContent = [priceInfo.text, item.note].filter(Boolean).join(' · ');
        mCta.textContent = d.dataset.i18nViewYarnShort || '';
      }
      mCta.href = p.url || '#';
    } else {
      if (item.coverUrl) {
        const img = document.createElement('img');
        img.src = item.coverUrl;
        img.width = 52;
        img.height = 52;
        img.alt = '';
        this.mThumb.appendChild(img);
      }
      mProdTitle.textContent = d.dataset.i18nFallbackTitle || '';
      mProdMeta.textContent = item.categoryLabel || '';
      mCta.href = this.getFallbackUrl(item);
      mCta.textContent = d.dataset.i18nBrowseYarnShort || d.dataset.i18nBrowseBeginner || '';
    }
  }

  togglePlay() {
    if (!this.videoEl) return;
    if (this.videoEl.paused) {
      this.videoEl.play().catch(() => {});
    } else {
      this.videoEl.pause();
    }
  }

  syncMuteUI() {
    const muted = Boolean(this.videoEl?.muted);
    [this.muteBtn, this.muteBtnM].forEach((btn) => {
      if (!btn) return;
      btn.setAttribute('aria-pressed', muted ? 'true' : 'false');
      btn.classList.toggle('is-muted', muted);
    });
  }

  syncProgress() {
    if (!this.videoEl) return;
    const cur = this.videoEl.currentTime || 0;
    const dur = this.videoEl.duration || 0;
    const fmt = (sec) => {
      const s = Math.floor(sec);
      return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    };
    const text = dur ? `${fmt(cur)} / ${fmt(dur)}` : '0:00';
    if (this.timeEl) this.timeEl.textContent = text;
    const mTime = this.dialog.querySelector('[data-yig-m-time]');
    if (mTime) mTime.textContent = dur ? text : '';
    const ratio = dur ? Math.min(1, Math.max(0, cur / dur)) : 0;
    const scale = `scaleX(${ratio})`;
    if (this.progressEl) this.progressEl.style.transform = scale;
    const mProg = this.dialog.querySelector('[data-yig-m-progress]');
    if (mProg) mProg.style.transform = scale;
  }
}

if (!customElements.get('yarn-ig-gallery')) {
  customElements.define('yarn-ig-gallery', YarnIgGallery);
}

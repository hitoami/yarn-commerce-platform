/* Shared filter-bar popover controller for Collection browse & Search pages.
   Handles top-layer popovers, read-then-write viewport clamping/flipping, rAF scroll syncing,
   mobile click-absorbing scrim + scroll lock, Escape focus return, and bfcache cleanup. */
(() => {
  if (window.YarnFilterBar) return;

  function ensureScrim() {
    let scrim = document.querySelector('.yfb__scrim');
    if (!scrim) {
      scrim = document.createElement('div');
      scrim.className = 'yfb__scrim';
      scrim.hidden = true;
      scrim.setAttribute('aria-hidden', 'true');
      document.body.appendChild(scrim);
    }
    return scrim;
  }

  function bind(root, { menus, scroller = null, signal } = {}) {
    if (!root || !menus || !menus.length) return { closeAll() {} };
    const isMobile = () => window.innerWidth <= 749;
    const scrim = ensureScrim();
    const lockOwner = { root };
    let rafId = 0;
    let fadeRafId = 0;
    let tracking = false;
    let scrollerObserver = null;

    const getOpenMenu = () => menus.find((m) => m.open) || null;

    function syncScrollerFade() {
      if (!scroller || scroller.clientWidth <= 0) return;
      const maxScroll = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
      const hasOverflow = maxScroll > 2;
      const left = hasOverflow && scroller.scrollLeft > 2;
      const right = hasOverflow && scroller.scrollLeft < maxScroll - 2;
      scroller.classList.add('is-scroll-ready');
      scroller.classList.toggle('is-fade-left', left);
      scroller.classList.toggle('is-fade-right', right);
    }

    function scheduleFadeSync() {
      if (fadeRafId || !scroller) return;
      fadeRafId = window.requestAnimationFrame(() => {
        fadeRafId = 0;
        syncScrollerFade();
      });
    }

    function hidePop(menu) {
      const pop = menu.querySelector('.yfb__popover');
      if (pop?.popover && pop.matches?.(':popover-open')) {
        try { pop.hidePopover(); } catch {}
      }
    }

    function positionPopover(menu) {
      const pop = menu.querySelector('.yfb__popover');
      const trigger = menu.querySelector('.yfb__trigger');
      if (!pop || !trigger) return;
      if (isMobile()) {
        pop.style.top = '';
        pop.style.bottom = '';
        pop.style.left = '';
        pop.style.right = '';
        pop.style.maxHeight = '';
        return;
      }
      // Read geometry before any style writes to avoid forced synchronous reflow loops.
      const rect = trigger.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      if (rect.bottom < 0 || rect.top > vh) {
        menu.open = false;
        return;
      }
      const popWidth = pop.offsetWidth || 264;
      const spaceBelow = vh - rect.bottom - 16;
      const spaceAbove = rect.top - 16;
      const openAbove = spaceBelow < 220 && spaceAbove > spaceBelow;
      const maxH = Math.min(420, Math.max(160, Math.floor((openAbove ? spaceAbove : spaceBelow) - 8)));

      if (openAbove) {
        pop.style.top = 'auto';
        pop.style.bottom = `${Math.round(vh - rect.top + 8)}px`;
      } else {
        pop.style.bottom = 'auto';
        pop.style.top = `${Math.round(rect.bottom + 8)}px`;
      }
      pop.style.maxHeight = `${maxH}px`;

      if (menu.dataset.yfbMenu === 'sort') {
        pop.style.left = 'auto';
        pop.style.right = `${Math.max(16, Math.round(vw - rect.right))}px`;
      } else {
        pop.style.right = 'auto';
        pop.style.left = `${Math.max(16, Math.min(Math.round(rect.left), vw - popWidth - 16))}px`;
      }
    }

    function scheduleSync() {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        const open = getOpenMenu();
        if (open) {
          positionPopover(open);
          syncScrim(open);
        }
      });
    }

    function syncScrim(open) {
      const mobileOpen = Boolean(open && isMobile());
      scrim.hidden = !mobileOpen;
      if (mobileOpen) {
        window.YarnScrollLock?.lock(lockOwner);
      } else {
        window.YarnScrollLock?.unlock(lockOwner);
      }
    }

    function setTracking(active) {
      if (tracking === active) return;
      tracking = active;
      if (active) {
        window.addEventListener('scroll', scheduleSync, { passive: true, signal });
        window.addEventListener('resize', scheduleSync, { passive: true, signal });
        scroller?.addEventListener('scroll', scheduleSync, { passive: true, signal });
      } else {
        window.removeEventListener('scroll', scheduleSync);
        window.removeEventListener('resize', scheduleSync);
        scroller?.removeEventListener('scroll', scheduleSync);
        if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
      }
    }

    function closeAll({ returnFocus = false } = {}) {
      const open = getOpenMenu();
      menus.forEach((m) => {
        if (m.open) {
          hidePop(m);
          m.open = false;
        }
      });
      syncScrim(null);
      setTracking(false);
      if (returnFocus && open) {
        open.querySelector('summary')?.focus({ preventScroll: true });
      }
    }

    menus.forEach((menu) => {
      const pop = menu.querySelector('.yfb__popover');
      if (pop?.showPopover) pop.popover = 'manual';
      menu.addEventListener('toggle', () => {
        if (menu.open) {
          // Synchronously close any previously open popover before showing the new one (no 1-frame double stack).
          menus.forEach((other) => {
            if (other !== menu && other.open) {
              hidePop(other);
              other.open = false;
            }
          });
          if (pop?.popover && !pop.matches?.(':popover-open')) {
            try { pop.showPopover(); } catch {}
          }
          positionPopover(menu);
          syncScrim(menu);
          setTracking(true);
        } else {
          hidePop(menu);
          const stillOpen = getOpenMenu();
          syncScrim(stillOpen);
          if (!stillOpen) setTracking(false);
        }
      }, { signal });
      menu.querySelectorAll('[data-yfb-close]').forEach((btn) => {
        btn.addEventListener('click', (event) => {
          event.preventDefault();
          event.stopPropagation();
          closeAll({ returnFocus: true });
        }, { signal });
      });
    });

    if (scroller) {
      scroller.addEventListener('scroll', scheduleFadeSync, { passive: true, signal });
      window.addEventListener('resize', scheduleFadeSync, { passive: true, signal });
      if (typeof ResizeObserver !== 'undefined') {
        scrollerObserver = new ResizeObserver(scheduleFadeSync);
        scrollerObserver.observe(scroller);
      }
      syncScrollerFade();
    }

    scrim.addEventListener('click', (event) => {
      if (!getOpenMenu()) return;
      event.preventDefault();
      event.stopPropagation();
      closeAll({ returnFocus: true });
    }, { signal });

    document.addEventListener('click', (event) => {
      if (!getOpenMenu()) return;
      if (!event.target.closest('[data-yfb-menu]')) closeAll();
    }, { signal });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && getOpenMenu()) {
        event.preventDefault();
        closeAll({ returnFocus: true });
      }
    }, { signal });

    window.addEventListener('pageshow', (event) => {
      if (event.persisted && getOpenMenu()) closeAll();
    }, { signal });

    signal?.addEventListener('abort', () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      if (fadeRafId) window.cancelAnimationFrame(fadeRafId);
      scrollerObserver?.disconnect();
      window.YarnScrollLock?.unlock(lockOwner);
      scrim.hidden = true;
    }, { once: true });

    return { closeAll, positionPopover, syncScrollerFade };
  }

  window.YarnFilterBar = { bind };
})();

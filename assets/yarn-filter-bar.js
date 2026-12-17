/* Shared filter-bar popover controller & facet state engine for Collection browse, All-catalog & Search pages.
   Handles top-layer popovers, read-then-write viewport clamping/flipping, rAF scroll syncing,
   mobile click-absorbing scrim + scroll lock, Escape focus return, bfcache cleanup,
   and shared facet/price/stock state parsing, matching, option counting, sorting and tag rendering. */
(() => {
  const FACET_ALLOWED = {
    thick: ['fine', 'medium', 'chunky'],
    color: ['solid', 'variegated'],
    fiber: ['wool', 'wool_blend', 'cotton', 'synthetic'],
    works: ['sweater', 'hat', 'scarf', 'blanket', 'bag', 'doll'],
  };
  const FACET_GROUPS = Object.keys(FACET_ALLOWED);
  const PRICE_KEYS = ['filter.v.price.gte', 'filter.v.price.lte'];
  const STOCK_KEY = 'filter.v.availability';
  const VALUE_RE = /^[a-z_]{1,24}$/;

  const noFacets = () => Object.fromEntries(FACET_GROUPS.map((group) => [group, []]));
  const facetsActive = (facets) => FACET_GROUPS.filter((group) => facets?.[group]?.length);
  const hasToken = (tokens, token) => ` ${tokens || ''} `.includes(` ${token} `);

  function isAllowedFacet(group, value, allowed = null) {
    if (!VALUE_RE.test(value)) return false;
    if (allowed instanceof Set && allowed.size > 0) return allowed.has(`${group}:${value}`);
    if (group === 'beginner') return value === 'yes';
    return Boolean(FACET_ALLOWED[group]?.includes(value));
  }

  const bandCache = new Map();
  function parseBand(band) {
    if (!band) return null;
    if (bandCache.has(band)) return bandCache.get(band);
    const p = new URLSearchParams(band);
    const gte = p.has('filter.v.price.gte') ? Number(p.get('filter.v.price.gte')) : null;
    const lte = p.has('filter.v.price.lte') ? Number(p.get('filter.v.price.lte')) : null;
    const validGte = gte !== null && Number.isFinite(gte) ? gte : null;
    const validLte = lte !== null && Number.isFinite(lte) ? lte : null;
    const result = validGte === null && validLte === null ? null : { gte: validGte, lte: validLte };
    bandCache.set(band, result);
    return result;
  }

  function matchesPrice(price, band, { requirePositive = false } = {}) {
    const range = parseBand(band);
    if (!range) return true;
    if (price == null || !Number.isFinite(price)) return false;
    if (requirePositive && price <= 0) return false;
    if (range.gte !== null && price < range.gte) return false;
    if (range.lte !== null && price > range.lte) return false;
    return true;
  }

  function applyBand(params, band) {
    const next = new URLSearchParams(params);
    PRICE_KEYS.forEach((key) => next.delete(key));
    new URLSearchParams(band || '').forEach((value, key) => {
      if (PRICE_KEYS.includes(key)) next.set(key, value);
    });
    next.delete('ycb_price');
    next.delete('page');
    return next;
  }

  function activeBand(params, bands) {
    const same = (band) => PRICE_KEYS.every((key) => {
      const a = params.get(key);
      const b = new URLSearchParams(band).get(key);
      return a === null || b === null ? a === b : Number(a) === Number(b);
    });
    return bands.find(same) ?? null;
  }

  function priceParamFromSearch(params) {
    const out = new URLSearchParams();
    const gte = params.get('filter.v.price.gte');
    const lte = params.get('filter.v.price.lte');
    if (gte !== null && gte !== '' && Number.isFinite(Number(gte))) out.set('filter.v.price.gte', String(Number(gte)));
    if (lte !== null && lte !== '' && Number.isFinite(Number(lte))) out.set('filter.v.price.lte', String(Number(lte)));
    return out.toString();
  }

  function readFacets(params, allowed = null) {
    return Object.fromEntries(FACET_GROUPS.map((group) => {
      const values = (params.get(`ycb_${group}`) || '').split(',').filter((value) => isAllowedFacet(group, value, allowed));
      return [group, [...new Set(values)]];
    }));
  }

  function matches(tokens, state, skip = null) {
    if (skip !== 'beginner' && state.beginner && !hasToken(tokens, 'beginner:yes')) return false;
    return facetsActive(state.facets).every(
      (group) => group === skip || state.facets[group].some((value) => hasToken(tokens, `${group}:${value}`))
    );
  }

  function matchesItem(item, state, skip = null, { requirePositivePrice = false } = {}) {
    const tokens = item.tokens ?? item.facets ?? '';
    if (!matches(tokens, state, skip)) return false;
    const inStock = Boolean(state.inStock ?? state.stock);
    const priceBand = state.priceBand ?? state.price ?? '';
    if (skip !== 'stock' && inStock && item.available === false) return false;
    if (skip !== 'price' && priceBand && !matchesPrice(item.price, priceBand, { requirePositive: requirePositivePrice })) return false;
    return true;
  }

  function countOptions(tokenList, state) {
    const counts = { all: 0, 'beginner:yes': 0 };
    tokenList.forEach((entry) => {
      const isObj = entry && typeof entry === 'object';
      const tokens = isObj ? (entry.tokens ?? entry.facets ?? '') : entry;
      const ok = (skip) => (isObj ? matchesItem(entry, state, skip) : matches(tokens, state, skip));
      if (ok(null)) counts.all += 1;
      if (ok('beginner') && hasToken(tokens, 'beginner:yes')) counts['beginner:yes'] += 1;
      FACET_GROUPS.forEach((group) => {
        if (!ok(group)) return;
        ` ${tokens} `.split(' ').filter((token) => token.startsWith(`${group}:`)).forEach((token) => {
          counts[token] = (counts[token] || 0) + 1;
        });
      });
    });
    return counts;
  }

  function compareItems(a, b, sortKey) {
    if (sortKey === 'price-ascending') {
      const pa = a.price != null && a.price > 0 ? a.price : Number.POSITIVE_INFINITY;
      const pb = b.price != null && b.price > 0 ? b.price : Number.POSITIVE_INFINITY;
      return pa - pb || a.order - b.order;
    }
    if (sortKey === 'price-descending') {
      const pa = a.price != null && a.price > 0 ? a.price : -1;
      const pb = b.price != null && b.price > 0 ? b.price : -1;
      return pb - pa || a.order - b.order;
    }
    if (sortKey === 'created-descending') {
      return (b.created || 0) - (a.created || 0) || a.order - b.order;
    }
    return a.order - b.order;
  }

  function sortItems(items, sortKey) {
    return [...items].sort((a, b) => compareItems(a, b, sortKey));
  }

  const fillTemplate = (tpl, vals) => Object.entries(vals).reduce((text, [key, value]) => text.replace(`__${key}__`, String(value)), tpl || '');

  function colonForLang() {
    if (typeof document === 'undefined') return '：';
    return /^en/i.test(document.documentElement?.lang || '') ? ': ' : '：';
  }

  function updateMenuBadge(menu, picked) {
    menu.classList.toggle('has-active', picked > 0);
    const badge = menu.querySelector('[data-yfb-menu-count]');
    if (badge) {
      badge.hidden = picked === 0;
      badge.textContent = picked ? `· ${picked}` : '';
    }
    const sel = menu.querySelector('[data-yfb-selected]');
    if (sel) sel.textContent = fillTemplate(sel.dataset.t, { N: picked });
  }

  function renderPriceStockMenu({ menu, items, state, stockButton, priceButtons, requirePositivePrice = false }) {
    const inStock = Boolean(state.inStock ?? state.stock);
    const priceBand = state.priceBand ?? state.price ?? '';
    let picked = 0;
    if (stockButton) {
      stockButton.setAttribute('aria-pressed', String(inStock));
      if (inStock) picked += 1;
      const stockN = items.filter((item) => matchesItem(item, state, 'stock', { requirePositivePrice }) && item.available !== false).length;
      stockButton.disabled = stockN === 0 && !inStock;
      const sc = stockButton.querySelector('[data-yfb-stock-count]');
      if (sc) sc.textContent = `(${stockN})`;
    }
    priceButtons.forEach((btn) => {
      const band = btn.dataset.yfbPrice;
      const on = priceBand === band;
      btn.setAttribute('aria-pressed', String(on));
      if (on) picked += 1;
      const pn = items.filter((item) => matchesItem(item, state, 'price', { requirePositivePrice }) && matchesPrice(item.price, band, { requirePositive: requirePositivePrice })).length;
      btn.disabled = pn === 0 && !on;
      const pc = btn.querySelector('[data-yfb-price-count]');
      if (pc) pc.textContent = `(${pn})`;
    });
    updateMenuBadge(menu, picked);
  }

  function renderActiveTags({ container, tags, removeLabel = '', clearLabel = '', onClearAll, tagAttr = '', clearAttr = '', preserveExisting = false }) {
    if (!container) return 0;
    if (preserveExisting && tagAttr) {
      const selector = `[${tagAttr}]${clearAttr ? `, [${clearAttr}]` : ''}`;
      container.querySelectorAll(selector).forEach((node) => node.remove());
    } else {
      container.replaceChildren();
    }
    tags.forEach(({ text, remove }) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'yfb__tag';
      if (tagAttr) btn.setAttribute(tagAttr, '');
      btn.setAttribute('aria-label', removeLabel ? `${text} · ${removeLabel}` : text);
      btn.append(document.createTextNode(text));
      const x = document.createElement('span');
      x.className = 'yfb__tag-x';
      x.setAttribute('aria-hidden', 'true');
      x.textContent = '×';
      btn.append(x);
      btn.addEventListener('click', remove);
      container.append(btn);
    });
    if (tags.length && onClearAll) {
      const clear = document.createElement('button');
      clear.type = 'button';
      clear.className = 'yfb__clear';
      if (clearAttr) clear.setAttribute(clearAttr, '');
      clear.textContent = clearLabel;
      clear.addEventListener('click', onClearAll);
      container.append(clear);
    }
    container.hidden = container.children.length === 0;
    return tags.length;
  }

  function renderNearMatches({ nearEl, nearGrid, items, matched, state, picked, entryGroup = '', itemAttr = '' }) {
    if (!nearEl || !nearGrid) return;
    nearGrid.replaceChildren();
    if (!picked || matched.length >= 4) {
      nearEl.hidden = true;
      return;
    }
    const taken = new Set(matched.map((item) => item.handle));
    const refinedGroups = facetsActive(state.facets).filter((group) => group !== entryGroup);
    if (state.beginner && state.entry !== 'beginner:yes') refinedGroups.push('beginner');
    if (state.inStock) refinedGroups.push('stock');
    if (state.priceBand) refinedGroups.push('price');
    const relaxed = items
      .filter((item) => !taken.has(item.handle) && refinedGroups.some((group) => matchesItem(item, state, group)))
      .slice(0, 4);
    relaxed.forEach((item) => {
      const copy = item.li.cloneNode(true);
      copy.hidden = false;
      if (itemAttr) copy.removeAttribute(itemAttr);
      nearGrid.append(copy);
    });
    nearEl.hidden = relaxed.length === 0;
    if (relaxed.length > 0) window.YarnFavorites?.render?.();
  }

  const YarnFacetState = {
    FACET_ALLOWED,
    FACET_GROUPS,
    PRICE_KEYS,
    STOCK_KEY,
    noFacets,
    facetsActive,
    hasToken,
    isAllowedFacet,
    parseBand,
    matchesPrice,
    applyBand,
    activeBand,
    priceParamFromSearch,
    readFacets,
    matches,
    matchesItem,
    countOptions,
    compareItems,
    sortItems,
    fillTemplate,
    colonForLang,
    updateMenuBadge,
    renderPriceStockMenu,
    renderActiveTags,
    renderNearMatches,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = YarnFacetState;
  }

  if (typeof window === 'undefined') return;
  if (!window.YarnFacetState) window.YarnFacetState = YarnFacetState;
  if (window.YarnFilterBar) return;

  function ensureScrim() {
    let scrim = document.querySelector?.('.yfb__scrim') || null;
    if (!scrim) {
      scrim = document.createElement('div');
      scrim.className = 'yfb__scrim';
      scrim.hidden = true;
      scrim.setAttribute('aria-hidden', 'true');
      document.body?.appendChild(scrim);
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

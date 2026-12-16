/* 毛线目录（Woobles 轻下拉胶囊 + 暖色波浪页头）：
   与 Header 1:1 对齐的 5 个下拉胶囊（粗细 / 花色 / 材质 / 想织什么 / 价格与现货）；
   入口所在组自动隐去，同一组内多选取并集，不同组取交集；价格区间与「仅看现货」即时筛选并同步 URL 参数。 */
(() => {
  const PRICE_KEYS = ['filter.v.price.gte', 'filter.v.price.lte'];
  const STOCK_KEY = 'filter.v.availability';

  function applyBand(params, band) {
    const next = new URLSearchParams(params);
    PRICE_KEYS.forEach((key) => next.delete(key));
    new URLSearchParams(band || '').forEach((value, key) => { if (PRICE_KEYS.includes(key)) next.set(key, value); });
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

  const bandCache = new Map();
  function parseBand(band) {
    if (!band) return null;
    if (bandCache.has(band)) return bandCache.get(band);
    const p = new URLSearchParams(band);
    const result = {
      gte: p.has('filter.v.price.gte') ? Number(p.get('filter.v.price.gte')) : null,
      lte: p.has('filter.v.price.lte') ? Number(p.get('filter.v.price.lte')) : null,
    };
    bandCache.set(band, result);
    return result;
  }

  function matchesPrice(price, band) {
    const range = parseBand(band);
    if (!range) return true;
    if (price == null || Number.isNaN(price)) return false;
    if (range.gte !== null && price < range.gte) return false;
    if (range.lte !== null && price > range.lte) return false;
    return true;
  }

  const FACET_ALLOWED = {
    thick: ['fine', 'medium', 'chunky'],
    color: ['solid', 'variegated'],
    fiber: ['wool', 'wool_blend', 'cotton', 'synthetic'],
    works: ['sweater', 'hat', 'scarf', 'blanket', 'bag', 'doll'],
  };
  const FACET_GROUPS = Object.keys(FACET_ALLOWED);
  const ENTRY_NONE_KEY = 'ycb_entry';
  const STATE_KEYS = ['ycb_beginner', ENTRY_NONE_KEY, ...FACET_GROUPS.map((group) => `ycb_${group}`)];
  const RETIRED_KEYS = ['ycb_view', 'ycb_here', 'ycb_weight', 'ycb_cmp', 'ycb_grams', 'ycb_feature'];
  const VALUE = /^[a-z_]{1,24}$/;
  const noFacets = () => Object.fromEntries(FACET_GROUPS.map((group) => [group, []]));

  function isAllowedFacet(group, value, allowed = null) {
    if (!VALUE.test(value)) return false;
    if (allowed instanceof Set && allowed.size > 0) return allowed.has(`${group}:${value}`);
    if (group === 'beginner') return value === 'yes';
    return Boolean(FACET_ALLOWED[group]?.includes(value));
  }

  function readFacets(params, allowed = null) {
    return Object.fromEntries(FACET_GROUPS.map((group) => {
      const values = (params.get(`ycb_${group}`) || '').split(',').filter((value) => isAllowedFacet(group, value, allowed));
      return [group, [...new Set(values)]];
    }));
  }
  const facetsActive = (facets) => FACET_GROUPS.filter((group) => facets[group]?.length);
  const hasToken = (tokens, token) => ` ${tokens} `.includes(` ${token} `);

  function readEntry(params, allowed = null) {
    if (params.get(ENTRY_NONE_KEY) === 'none') return '';
    for (const [key, value] of params) {
      if (key === 'ycb_beginner') return value === '1' && isAllowedFacet('beginner', 'yes', allowed) ? 'beginner:yes' : '';
      const group = key.startsWith('ycb_') ? key.slice(4) : '';
      if (FACET_GROUPS.includes(group)) return isAllowedFacet(group, value, allowed) ? `${group}:${value}` : '';
    }
    return '';
  }

  function readState(params, allowed = null) {
    return {
      facets: readFacets(params, allowed),
      beginner: params.get('ycb_beginner') === '1' && isAllowedFacet('beginner', 'yes', allowed),
      entry: readEntry(params, allowed),
      inStock: params.get(STOCK_KEY) === '1',
      priceBand: '',
    };
  }
  const isFiltered = (state) => state.beginner || facetsActive(state.facets).length > 0 || Boolean(state.inStock) || Boolean(state.priceBand);

  function matches(tokens, state, skip = null) {
    if (skip !== 'beginner' && state.beginner && !hasToken(tokens, 'beginner:yes')) return false;
    return facetsActive(state.facets).every((group) => group === skip || state.facets[group].some((value) => hasToken(tokens, `${group}:${value}`)));
  }

  function matchesItem(item, state, skip = null) {
    if (!matches(item.tokens, state, skip)) return false;
    if (skip !== 'stock' && state.inStock && !item.available) return false;
    if (skip !== 'price' && state.priceBand && !matchesPrice(item.price, state.priceBand)) return false;
    return true;
  }

  function countOptions(tokenList, state) {
    const counts = { all: 0, 'beginner:yes': 0 };
    tokenList.forEach((entry) => {
      const isObj = entry && typeof entry === 'object';
      const tokens = isObj ? entry.tokens : entry;
      const ok = (skip) => (isObj ? matchesItem(entry, state, skip) : matches(tokens, state, skip));
      if (ok(null)) counts.all += 1;
      if (ok('beginner') && hasToken(tokens, 'beginner:yes')) counts['beginner:yes'] += 1;
      FACET_GROUPS.forEach((group) => {
        if (!ok(group)) return;
        ` ${tokens} `.split(' ').filter((token) => token.startsWith(`${group}:`)).forEach((token) => { counts[token] = (counts[token] || 0) + 1; });
      });
    });
    return counts;
  }

  function writeState(params, state) {
    const next = new URLSearchParams(params);
    [...STATE_KEYS, ...RETIRED_KEYS].forEach((key) => next.delete(key));
    const [entryGroup] = (state.entry || '').split(':');
    const order = entryGroup === 'beginner' ? ['beginner', ...FACET_GROUPS] : [entryGroup, 'beginner', ...FACET_GROUPS];
    [...new Set(order.filter(Boolean))].forEach((group) => {
      if (group === 'beginner') { if (state.beginner) next.set('ycb_beginner', '1'); return; }
      if (state.facets?.[group]?.length) next.set(`ycb_${group}`, state.facets[group].join(','));
    });
    if (!state.entry && readEntry(next)) next.set(ENTRY_NONE_KEY, 'none');
    return next;
  }

  function needsImmediateRest(params) {
    for (const [key, value] of params) {
      if (!value) continue;
      if (key.startsWith('ycb_') || key.startsWith('filter.') || key === 'sort_by') return true;
    }
    return false;
  }

  if (typeof module !== 'undefined') module.exports = { FACET_ALLOWED, applyBand, activeBand, parseBand, matchesPrice, readFacets, readState, writeState, matches, matchesItem, countOptions, isFiltered, readEntry, needsImmediateRest };
  if (typeof document === 'undefined') return;

  const el = (tag, className, text) => Object.assign(document.createElement(tag), className ? { className } : {}, text != null ? { textContent: text } : {});
  const fill = (template, values) => Object.entries(values).reduce((text, [key, value]) => text.replace(`__${key}__`, value), template || '');

  function connect(root) {
    root.querySelectorAll('[data-ycb]').forEach((section) => {
      if (section.dataset.connected) return;
      section.dataset.connected = 'true';
      setup(section);
    });
  }

  function setup(section) {
    const grid = section.querySelector('[data-ycb-grid]');
    const more = section.querySelector('[data-ycb-more]');
    const reveal = section.querySelector('[data-ycb-reveal]');
    const status = section.querySelector('[data-ycb-status]');
    const count = section.querySelector('[data-ycb-count]');
    const none = section.querySelector('[data-ycb-none]');
    const active = section.querySelector('[data-ycb-active]');
    const near = section.querySelector('[data-ycb-near]');
    const nearGrid = section.querySelector('[data-ycb-near-grid]');
    const title = section.querySelector('[data-ycb-title]');
    const lead = section.querySelector('[data-ycb-lead]');
    const crumb = section.querySelector('[data-ycb-crumb-entry]');
    const crumbParent = section.querySelector('[data-ycb-crumb-parent]');
    const step = Number(grid?.dataset.ycbStep) || 12;
    const labelMap = Object.fromEntries(Array.from(section.querySelectorAll('[data-ycb-facet]'), (node) => [node.dataset.ycbFacet, node.textContent.trim()]));
    const allowedTokens = new Set(Object.keys(labelMap));
    const groupLabelMap = Object.fromEntries(Array.from(section.querySelectorAll('[data-ycb-group-label]'), (node) => [node.dataset.ycbGroupLabel, node.textContent.trim()]));
    const label = (token) => labelMap[token] || '';
    const groupLabel = (grp) => groupLabelMap[grp] || '';
    const entries = Object.fromEntries(Array.from(section.querySelector('[data-ycb-entries]')?.content.children || [], (node) => [node.dataset.entry, node]));
    const defaults = { title: title?.dataset.default ?? title?.textContent ?? '', lead: lead?.dataset.default ?? lead?.innerHTML ?? '' };
    const menus = Array.from(section.querySelectorAll('[data-yfb-menu]'));
    const priceButtons = Array.from(section.querySelectorAll('[data-yfb-price]'));
    const priceBands = priceButtons.map((b) => b.dataset.yfbPrice);
    const stockButton = section.querySelector('[data-yfb-stock]');

    const initialParams = new URLSearchParams(window.location.search);
    let state = readState(initialParams, allowedTokens);
    state.priceBand = activeBand(initialParams, priceBands) || '';
    let items = [];
    let limit = step;

    section._ycbAbort?.abort();
    const controller = new AbortController();
    section._ycbAbort = controller;
    const { signal } = controller;

    section.querySelectorAll('[data-ycb-js]').forEach((node) => { if (node !== reveal) node.hidden = false; });
    section.querySelector('[data-ycb-next]')?.remove();
    section.querySelectorAll('.ycb-grid__item--later').forEach((li) => li.classList.remove('ycb-grid__item--later'));

    const filterBar = window.YarnFilterBar?.bind(section, {
      menus,
      scroller: section.querySelector('[data-yfb-filters]'),
      signal,
    });
    if (!filterBar) {
      menus.forEach((menu) => {
        menu.addEventListener('toggle', () => {
          if (!menu.open) return;
          menus.forEach((other) => { if (other !== menu) other.open = false; });
        }, { signal });
      });
      document.addEventListener('click', (event) => {
        if (!event.target.closest('[data-yfb-menu]')) menus.forEach((m) => { m.open = false; });
      }, { signal });
      document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') menus.forEach((m) => { m.open = false; });
      }, { signal });
    }

    section.querySelectorAll('[data-ycb-sort-opt]').forEach((link) => link.addEventListener('click', (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      let next = writeState(new URLSearchParams(window.location.search), state);
      if (state.inStock) next.set(STOCK_KEY, '1'); else next.delete(STOCK_KEY);
      if (state.priceBand) next = applyBand(next, state.priceBand);
      else PRICE_KEYS.forEach((k) => next.delete(k));
      next.set('sort_by', link.dataset.ycbSortOpt || 'manual');
      next.delete('page');
      window.location.assign(`${window.location.pathname}?${next}`);
    }));

    if (!grid) return;

    const readItem = (li) => ({
      li,
      tokens: li.dataset.ycbFacets || '',
      handle: li.dataset.ycbItem,
      price: li.dataset.ycbPrice !== undefined && li.dataset.ycbPrice !== '' ? Number(li.dataset.ycbPrice) : null,
      available: li.dataset.ycbAvailable !== 'false',
    });
    items = Array.from(grid.children, readItem);

    const loadErrors = section.querySelectorAll('[data-ycb-load-error]');
    const showLoadError = (shown) => loadErrors.forEach((node) => { node.hidden = !shown; });
    const totalPages = Number(grid.dataset.ycbPages) || 1;
    let restLoading = null;
    let restLoaded = totalPages <= 1;
    let idleRestHandle = null;
    let idleRestTimer = null;

    function cancelIdleRest() {
      if (idleRestHandle !== null && typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(idleRestHandle);
        idleRestHandle = null;
      }
      if (idleRestTimer !== null) {
        clearTimeout(idleRestTimer);
        idleRestTimer = null;
      }
    }
    signal.addEventListener('abort', cancelIdleRest, { once: true });

    function triggerRestLoad(opts) {
      if (totalPages <= 1 || restLoaded) return Promise.resolve(true);
      cancelIdleRest();
      return loadRest(opts).then((complete) => {
        if (complete) render({ sync: false });
        return complete;
      });
    }

    if (totalPages > 1) {
      menus.forEach((menu) => {
        menu.addEventListener('toggle', () => {
          if (menu.open && !restLoaded) triggerRestLoad();
        }, { signal });
      });
    }

    async function loadRest({ blocking = false } = {}) {
      const pages = Number(grid.dataset.ycbPages) || 1;
      if (pages <= 1 || restLoaded) return true;
      if (restLoading) return restLoading;
      showLoadError(false);
      // Only dim/block clicks when a filter is active or the user explicitly asked to retry; keep page-1 products immediately clickable during passive prefetch.
      const shouldBlock = blocking || isFiltered(state);
      if (shouldBlock) grid.setAttribute('aria-busy', 'true');
      restLoading = Promise.all(Array.from({ length: pages - 1 }, async (_, index) => {
        const url = new URL(window.location.href);
        url.searchParams.set('page', String(index + 2));
        url.searchParams.set('section_id', section.dataset.sectionId);
        // iOS Safari < 16 lacks AbortSignal.timeout; use a linked AbortController with 15s timeout.
        const reqCtrl = new AbortController();
        const onParentAbort = () => reqCtrl.abort();
        if (signal.aborted) reqCtrl.abort();
        else signal.addEventListener('abort', onParentAbort, { once: true });
        const timer = setTimeout(() => reqCtrl.abort(), 15000);
        let response;
        try {
          response = await fetch(url, { credentials: 'same-origin', signal: reqCtrl.signal, headers: { Accept: 'text/html' } });
        } finally {
          clearTimeout(timer);
          signal.removeEventListener('abort', onParentAbort);
        }
        if (!response.ok) throw new Error('Collection page failed');
        const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
        const nodes = doc.querySelectorAll('[data-ycb-grid] > li');
        if (!nodes.length) throw new Error('Collection page is empty');
        return Array.from(nodes, (li) => document.importNode(li, true));
      })).then((rest) => {
        const lis = rest.flat();
        lis.forEach((li) => li.classList.remove('ycb-grid__item--later'));
        grid.append(...lis);
        items = items.concat(lis.map(readItem));
        restLoaded = true;
        window.YarnFavorites?.render?.();
        return true;
      }).catch(() => {
        // Keep page 1 products intact and show a visible retry prompt.
        showLoadError(true);
        return false;
      }).finally(() => {
        grid.removeAttribute('aria-busy');
        restLoading = null;
      });
      return restLoading;
    }

    const entryGroup = () => (state.entry || '').split(':')[0];
    const isWorksEntry = () => {
      const grp = entryGroup();
      return grp === 'works' || grp === 'beginner';
    };

    function syncHeaderActive() {
      const worksOn = isWorksEntry();
      const yarnNav = document.querySelector('.yarn-mega > .header__menu-item');
      const worksNav = document.getElementById('YarnHeaderMenu-works');
      if (yarnNav && worksNav) {
        yarnNav.classList.toggle('header__active-menu-item', !worksOn);
        worksNav.classList.toggle('header__active-menu-item', worksOn);
      }
      const yarnDrawer = document.querySelector('#Details-yarn-menu-drawer-yarn > summary');
      const worksDrawer = document.getElementById('YarnHeaderDrawer-works');
      if (yarnDrawer && worksDrawer) {
        yarnDrawer.classList.toggle('menu-drawer__menu-item--active', !worksOn);
        worksDrawer.classList.toggle('menu-drawer__menu-item--active', worksOn);
      }
    }

    function renderHead() {
      const node = entries[state.entry];
      const entryLabel = label(state.entry);
      if (title) title.textContent = node?.dataset.title || entryLabel || defaults.title;
      if (lead) lead.innerHTML = node ? node.innerHTML : (state.entry ? '' : defaults.lead);
      if (lead) lead.hidden = !lead.textContent.trim();
      if (crumbParent) {
        crumbParent.textContent = isWorksEntry() && crumbParent.dataset.works ? crumbParent.dataset.works : (crumbParent.dataset.default || crumbParent.textContent);
      }
      if (crumb) { crumb.hidden = !state.entry || !entryLabel; crumb.querySelector('[data-ycb-crumb-label]').textContent = entryLabel; }
      syncHeaderActive();
      document.title = `${title?.textContent || ''} – ${document.title.split(' – ').pop()}`;
    }

    function renderCircles(baseCounts) {
      if (state.entry) section.setAttribute('data-ycb-group', isWorksEntry() ? 'works' : entryGroup()); else section.removeAttribute('data-ycb-group');
      section.querySelectorAll('[data-ycb-circle]').forEach((link) => {
        const token = link.dataset.ycbCircle;
        const on = token === 'all' ? !state.entry : token === state.entry;
        link.classList.toggle('is-current', on);
        if (on) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current');
        const n = token === 'all' ? items.length : baseCounts[token] || 0;
        if (link.parentElement) link.parentElement.hidden = token !== 'all' && n === 0 && !on;
        const counter = link.querySelector('[data-ycb-circle-count]');
        if (counter) counter.textContent = fill(counter.dataset.t, { N: n });
      });
    }

    function renderMenus(counts, baseCounts) {
      menus.forEach((menu) => {
        const key = menu.dataset.yfbMenu;
        if (key === 'sort') return;
        if (key === 'price_stock') {
          let pickedInMenu = 0;
          if (stockButton) {
            stockButton.setAttribute('aria-pressed', String(Boolean(state.inStock)));
            if (state.inStock) pickedInMenu += 1;
            const stockN = items.filter((item) => matchesItem(item, state, 'stock') && item.available).length;
            stockButton.disabled = stockN === 0 && !state.inStock;
            const sc = stockButton.querySelector('[data-yfb-stock-count]');
            if (sc) sc.textContent = `(${stockN})`;
          }
          priceButtons.forEach((btn) => {
            const on = state.priceBand === btn.dataset.yfbPrice;
            btn.setAttribute('aria-pressed', String(on));
            if (on) pickedInMenu += 1;
            const pn = items.filter((item) => matchesItem(item, state, 'price') && matchesPrice(item.price, btn.dataset.yfbPrice)).length;
            btn.disabled = pn === 0 && !on;
            const pc = btn.querySelector('[data-yfb-price-count]');
            if (pc) pc.textContent = `(${pn})`;
          });
          menu.classList.toggle('has-active', pickedInMenu > 0);
          const badge = menu.querySelector('[data-yfb-menu-count]');
          if (badge) { badge.hidden = pickedInMenu === 0; badge.textContent = pickedInMenu ? `· ${pickedInMenu}` : ''; }
          const sel = menu.querySelector('[data-yfb-selected]');
          if (sel) sel.textContent = fill(sel.dataset.t, { N: pickedInMenu });
          return;
        }

        let shown = 0;
        let pickedInMenu = 0;
        menu.querySelectorAll('[data-ycb-opt]').forEach((button) => {
          const opt = button.dataset.ycbOpt;
          const [group, value] = opt.split(':');
          const on = group === 'beginner' ? state.beginner : state.facets[group]?.includes(value);
          button.hidden = group === entryGroup() || ((baseCounts[opt] || 0) === 0 && !on);
          if (!button.hidden) shown += 1;
          if (on && opt !== state.entry) pickedInMenu += 1;
          const n = counts[opt] || 0;
          button.setAttribute('aria-pressed', String(Boolean(on)));
          button.disabled = n === 0 && !on;
          const cntEl = button.querySelector('[data-ycb-opt-count]');
          if (cntEl) cntEl.textContent = `(${n})`;
        });
        menu.hidden = key === entryGroup() || shown === 0;
        menu.classList.toggle('has-active', pickedInMenu > 0);
        const badge = menu.querySelector('[data-yfb-menu-count]');
        if (badge) { badge.hidden = pickedInMenu === 0; badge.textContent = pickedInMenu ? `· ${pickedInMenu}` : ''; }
        const sel = menu.querySelector('[data-yfb-selected]');
        if (sel) sel.textContent = fill(sel.dataset.t, { N: pickedInMenu });
      });
    }

    function renderActive() {
      active.querySelectorAll('[data-ycb-tag], [data-ycb-clear]').forEach((node) => node.remove());
      const tag = (text, clear) => {
        const button = el('button', 'yfb__tag', text);
        button.type = 'button';
        button.dataset.ycbTag = '';
        button.append(el('span', 'yfb__tag-x', '×'));
        button.setAttribute('aria-label', `${text} · ${active.dataset.tRemove || ''}`);
        button.addEventListener('click', clear);
        active.append(button);
      };
      if (state.beginner && state.entry !== 'beginner:yes') {
        tag(label('beginner:yes'), () => update({ beginner: false }));
      }
      const colon = /^en/i.test(document.documentElement.lang) ? ': ' : '：';
      facetsActive(state.facets).forEach((group) => state.facets[group].forEach((value) => {
        if (`${group}:${value}` === state.entry) return;
        const g = groupLabel(group);
        const v = label(`${group}:${value}`);
        if (!v) return;
        tag(g ? `${g}${colon}${v}` : v, () => update({ facets: { ...state.facets, [group]: state.facets[group].filter((x) => x !== value) } }));
      }));
      if (state.inStock) {
        const stockLabel = active.dataset.tStock || stockButton?.querySelector('.yfb__opt-name')?.textContent.trim() || '';
        tag(stockLabel, () => update({ inStock: false }));
      }
      if (state.priceBand) {
        const pb = priceButtons.find((b) => b.dataset.yfbPrice === state.priceBand);
        const pLabel = pb?.querySelector('.yfb__opt-name')?.textContent.trim() || state.priceBand;
        tag(pLabel, () => update({ priceBand: '' }));
      }
      const picked = active.querySelectorAll('[data-ycb-tag]').length;
      if (picked) {
        const clear = el('button', 'yfb__clear', active.dataset.tClear || '');
        clear.type = 'button';
        clear.dataset.ycbClear = '';
        clear.addEventListener('click', () => update(entryOnly()));
        active.append(clear);
      }
      active.hidden = !active.children.length;
      return picked;
    }

    function entryOnly() {
      const facets = noFacets();
      const [group, value] = (state.entry || '').split(':');
      if (FACET_GROUPS.includes(group)) facets[group] = [value];
      return { facets, beginner: state.entry === 'beginner:yes', inStock: false, priceBand: '' };
    }

    let cachedBaseCounts = null;
    let cachedBaseCountSize = -1;
    const emptyBaseState = { facets: noFacets(), beginner: false, entry: '', inStock: false, priceBand: '' };
    function getBaseCounts() {
      if (cachedBaseCounts && cachedBaseCountSize === items.length) return cachedBaseCounts;
      cachedBaseCounts = countOptions(items, emptyBaseState);
      cachedBaseCountSize = items.length;
      return cachedBaseCounts;
    }

    function renderList(picked) {
      const matched = items.filter((item) => matchesItem(item, state));
      const visibleSet = new Set(matched.slice(0, limit));
      items.forEach((item) => {
        const nextHidden = !visibleSet.has(item);
        if (item.li.hidden !== nextHidden) item.li.hidden = nextHidden;
      });
      const shown = Math.min(limit, matched.length);
      if (none) none.hidden = matched.length > 0;
      if (more) more.hidden = matched.length === 0;
      if (status) status.textContent = fill(more?.dataset.tShown, { S: shown, T: matched.length });
      if (reveal) reveal.hidden = shown >= matched.length;
      if (count) count.textContent = fill(count.dataset.t, { N: matched.length });
      renderNear(matched, picked);
    }

    function renderNear(matched, picked) {
      if (!near) return;
      nearGrid.replaceChildren();
      if (!picked || matched.length >= 4) { near.hidden = true; return; }
      const taken = new Set(matched.map((item) => item.handle));
      const refinedGroups = facetsActive(state.facets).filter((group) => group !== entryGroup());
      if (state.beginner && state.entry !== 'beginner:yes') refinedGroups.push('beginner');
      if (state.inStock) refinedGroups.push('stock');
      if (state.priceBand) refinedGroups.push('price');
      const relaxed = items.filter((item) => !taken.has(item.handle) && refinedGroups.some((group) => matchesItem(item, state, group))).slice(0, 4);
      relaxed.forEach((item) => {
        const copy = item.li.cloneNode(true);
        copy.hidden = false;
        copy.removeAttribute('data-ycb-item');
        nearGrid.append(copy);
      });
      near.hidden = relaxed.length === 0;
      if (relaxed.length > 0) window.YarnFavorites?.render?.();
    }

    function syncUrl({ push = false } = {}) {
      let params = writeState(new URLSearchParams(window.location.search), state);
      if (state.inStock) params.set(STOCK_KEY, '1'); else params.delete(STOCK_KEY);
      if (state.priceBand) params = applyBand(params, state.priceBand);
      else PRICE_KEYS.forEach((k) => params.delete(k));
      const nextUrl = `${window.location.pathname}${params.size ? `?${params}` : ''}`;
      if (push && nextUrl !== `${window.location.pathname}${window.location.search}`) {
        window.history.pushState(null, '', nextUrl);
      } else {
        window.history.replaceState(null, '', nextUrl);
      }
    }

    function render({ sync = true, push = false } = {}) {
      const baseCounts = getBaseCounts();
      const counts = isFiltered(state) ? countOptions(items, state) : baseCounts;
      renderHead();
      renderCircles(baseCounts);
      renderMenus(counts, baseCounts);
      filterBar?.syncScrollerFade?.();
      renderList(renderActive());
      if (sync) syncUrl({ push });
    }

    function update(change, options) {
      state = { ...state, ...change };
      limit = step;
      if (totalPages > 1 && !restLoaded && isFiltered(state)) triggerRestLoad();
      render(options);
    }

    window.addEventListener('popstate', () => {
      const nextParams = new URLSearchParams(window.location.search);
      state = {
        ...readState(nextParams, allowedTokens),
        inStock: nextParams.get(STOCK_KEY) === '1',
        priceBand: activeBand(nextParams, priceBands) || '',
      };
      limit = step;
      filterBar?.closeAll();
      if (totalPages > 1 && !restLoaded && (needsImmediateRest(nextParams) || isFiltered(state))) triggerRestLoad();
      render({ sync: false });
    }, { signal });

    reveal?.addEventListener('click', async () => {
      const before = limit;
      limit += step;
      if (totalPages > 1 && !restLoaded) {
        if (limit > items.length) {
          await triggerRestLoad({ blocking: true });
        } else {
          triggerRestLoad();
        }
      }
      renderList(active.querySelectorAll('[data-ycb-tag]').length);
      const first = items.filter((item) => matchesItem(item, state))[before];
      first?.li.querySelector('a')?.focus({ preventScroll: true });
    });

    section.querySelectorAll('[data-ycb-circle]').forEach((link) => link.addEventListener('click', (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      const token = link.dataset.ycbCircle;
      const facets = noFacets();
      let entry = '';
      let beginner = false;
      if (token === 'beginner:yes') {
        beginner = true;
        entry = token;
      } else if (token !== 'all') {
        const [group, value] = token.split(':');
        facets[group] = [value];
        entry = token;
      }
      filterBar ? filterBar.closeAll() : menus.forEach((m) => { m.open = false; });
      update({ facets, beginner, entry, inStock: false, priceBand: '' }, { push: true });
    }));

    section.querySelectorAll('[data-ycb-opt]').forEach((button) => button.addEventListener('click', () => {
      const [group, value] = button.dataset.ycbOpt.split(':');
      if (group === 'beginner') { update({ beginner: !state.beginner }); return; }
      const values = state.facets[group] || [];
      update({ facets: { ...state.facets, [group]: values.includes(value) ? values.filter((v) => v !== value) : [...values, value] } });
    }));

    stockButton?.addEventListener('click', () => update({ inStock: !state.inStock }));
    priceButtons.forEach((btn) => btn.addEventListener('click', () => {
      update({ priceBand: state.priceBand === btn.dataset.yfbPrice ? '' : btn.dataset.yfbPrice });
    }));

    section.querySelectorAll('[data-yfb-reset]').forEach((btn) => btn.addEventListener('click', () => {
      const grp = btn.dataset.yfbReset;
      if (grp === 'price_stock') { update({ inStock: false, priceBand: '' }); return; }
      update({ facets: { ...state.facets, [grp]: [] } });
    }));

    section.querySelector('[data-ycb-empty-clear]')?.addEventListener('click', (event) => {
      if (section.querySelector('[data-ycb-shop-tag]')) return;
      event.preventDefault();
      update({ facets: noFacets(), beginner: false, entry: '', inStock: false, priceBand: '' });
    });

    section.querySelectorAll('[data-ycb-load-retry]').forEach((button) => button.addEventListener('click', async () => {
      const restoreFocus = document.activeElement === button;
      button.disabled = true;
      const complete = await loadRest({ blocking: true });
      if (complete) render();
      else button.closest('[data-ycb-load-error]')?.scrollIntoView?.({ block: 'nearest' });
      button.disabled = false;
      if (restoreFocus) {
        const next = complete ? grid.querySelector('li:not([hidden]) a') : button;
        next?.focus({ preventScroll: true });
      }
    }));

    render();
    const currentCircle = section.querySelector('.ycb-circle.is-current');
    if (currentCircle && window.innerWidth < 750) {
      currentCircle.scrollIntoView?.({ inline: 'center', block: 'nearest', behavior: 'instant' });
    }
    if (totalPages > 1) {
      if (needsImmediateRest(initialParams) || isFiltered(state)) {
        triggerRestLoad();
      } else if (typeof window.requestIdleCallback === 'function') {
        idleRestHandle = window.requestIdleCallback(() => {
          idleRestHandle = null;
          triggerRestLoad();
        }, { timeout: 2500 });
      } else {
        idleRestTimer = setTimeout(() => {
          idleRestTimer = null;
          triggerRestLoad();
        }, 2500);
      }
    }
  }

  connect(document);
  document.addEventListener('shopify:section:load', (event) => connect(event.target));
})();

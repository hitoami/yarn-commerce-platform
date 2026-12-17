/* 全部商品总目录页（/collections/all）交互：
   - 4 态分类切换（全部 / 毛线 / 材料包 / 手织成品），同步 URL ?tab= 参数与面包屑；
   - 毛线页签：5 组手绘胶囊下拉筛选（粗细 / 花色 / 材质 / 想织什么 / 价格与现货）、动态款数、已选奶油胶囊、放宽一个条件与前端排序/展开；
   - 手织成品页签：前端排序（推荐 / 价格升序 / 价格降序 / 最新上架）；
   - 复用 window.YarnFilterBar 统一处理浮层定位、遮罩、滚动锁与 Esc 返回焦点。 */
(() => {
  const VALID_TABS = ['all', 'yarn', 'kit', 'finished'];
  const FACET_ALLOWED = {
    thick: ['fine', 'medium', 'chunky'],
    color: ['solid', 'variegated'],
    fiber: ['wool', 'wool_blend', 'cotton', 'synthetic'],
    works: ['sweater', 'hat', 'scarf', 'blanket', 'bag', 'doll'],
  };
  const FACET_GROUPS = Object.keys(FACET_ALLOWED);
  const PRICE_KEYS = ['filter.v.price.gte', 'filter.v.price.lte'];
  const STOCK_KEY = 'filter.v.availability';
  const VALUE = /^[a-z_]{1,24}$/;
  const noFacets = () => Object.fromEntries(FACET_GROUPS.map((g) => [g, []]));

  function isAllowedFacet(group, value, allowed = null) {
    if (!VALUE.test(value)) return false;
    if (allowed instanceof Set && allowed.size > 0) return allowed.has(`${group}:${value}`);
    return Boolean(FACET_ALLOWED[group]?.includes(value));
  }

  function readTab(params) {
    const raw = params.get('tab');
    return VALID_TABS.includes(raw) ? raw : 'all';
  }

  function parseBand(band) {
    if (!band) return null;
    const p = new URLSearchParams(band);
    return {
      gte: p.has('filter.v.price.gte') ? Number(p.get('filter.v.price.gte')) : null,
      lte: p.has('filter.v.price.lte') ? Number(p.get('filter.v.price.lte')) : null,
    };
  }

  function matchesPrice(price, band) {
    const range = parseBand(band);
    if (!range) return true;
    if (price == null || Number.isNaN(price)) return false;
    if (range.gte !== null && price < range.gte) return false;
    if (range.lte !== null && price > range.lte) return false;
    return true;
  }

  function activeBand(params, bands) {
    const same = (band) => PRICE_KEYS.every((key) => {
      const a = params.get(key);
      const b = new URLSearchParams(band).get(key);
      return a === null || b === null ? a === b : Number(a) === Number(b);
    });
    return bands.find(same) ?? null;
  }

  function readFacets(params, allowed = null) {
    return Object.fromEntries(FACET_GROUPS.map((group) => {
      const values = (params.get(`ycb_${group}`) || '').split(',').filter((v) => isAllowedFacet(group, v, allowed));
      return [group, [...new Set(values)]];
    }));
  }

  const hasToken = (tokens, token) => ` ${tokens} `.includes(` ${token} `);
  const facetsActive = (facets) => FACET_GROUPS.filter((g) => facets[g]?.length);

  function matchesItem(item, state, skip = null) {
    if (skip !== 'beginner' && state.beginner && !hasToken(item.tokens, 'beginner:yes')) return false;
    const facetOk = facetsActive(state.facets).every(
      (group) => group === skip || state.facets[group].some((val) => hasToken(item.tokens, `${group}:${val}`))
    );
    if (!facetOk) return false;
    if (skip !== 'stock' && state.inStock && !item.available) return false;
    if (skip !== 'price' && state.priceBand && !matchesPrice(item.price, state.priceBand)) return false;
    return true;
  }

  function countOptions(items, state) {
    const counts = { all: 0, 'beginner:yes': 0 };
    items.forEach((item) => {
      if (matchesItem(item, state, null)) counts.all += 1;
      if (matchesItem(item, state, 'beginner') && hasToken(item.tokens, 'beginner:yes')) counts['beginner:yes'] += 1;
      FACET_GROUPS.forEach((group) => {
        if (!matchesItem(item, state, group)) return;
        ` ${item.tokens} `.split(' ').filter((t) => t.startsWith(`${group}:`)).forEach((token) => {
          counts[token] = (counts[token] || 0) + 1;
        });
      });
    });
    return counts;
  }

  function sortItems(items, sortKey) {
    const list = [...items];
    if (sortKey === 'price-ascending') {
      list.sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity) || a.order - b.order);
    } else if (sortKey === 'price-descending') {
      list.sort((a, b) => (b.price ?? -Infinity) - (a.price ?? -Infinity) || a.order - b.order);
    } else if (sortKey === 'created-descending') {
      list.sort((a, b) => (b.created || 0) - (a.created || 0) || a.order - b.order);
    } else {
      list.sort((a, b) => a.order - b.order);
    }
    return list;
  }

  function buildGridSectionUrl(pathname, search) {
    const params = new URLSearchParams();
    const current = new URLSearchParams(search || '');
    const previewId = current.get('preview_theme_id');
    if (previewId) params.set('preview_theme_id', previewId);
    params.set('section_id', 'yarn-all-catalog-grid');
    return `${pathname || '/collections/all'}?${params.toString()}`;
  }

  if (typeof module !== 'undefined') {
    module.exports = { VALID_TABS, FACET_ALLOWED, readTab, parseBand, matchesPrice, activeBand, readFacets, matchesItem, countOptions, sortItems, buildGridSectionUrl };
  }
  if (typeof document === 'undefined') return;

  const el = (tag, className, text) => Object.assign(document.createElement(tag), className ? { className } : {}, text != null ? { textContent: text } : {});
  const fill = (tpl, vals) => Object.entries(vals).reduce((s, [k, v]) => s.replace(`__${k}__`, v), tpl || '');

  function connect(root) {
    root.querySelectorAll('[data-yac]').forEach((section) => {
      if (section.dataset.connected) return;
      section.dataset.connected = 'true';
      setup(section);
    });
  }

  function setup(section) {
    section._yacAbort?.abort();
    const controller = new AbortController();
    section._yacAbort = controller;
    const { signal } = controller;

    const tabList = section.querySelector('[role="tablist"]');
    const tabBtns = Array.from(section.querySelectorAll('[data-yac-tab-btn]'));
    const tabPanel = section.querySelector('#YacBody') || section.querySelector('[role="tabpanel"]');
    const crumbTab = section.querySelector('[data-yac-crumb-tab]');
    const crumbLabel = section.querySelector('[data-yac-crumb-label]');
    const crumbRoot = section.querySelector('[data-yac-crumb-root]');

    const yarnGrid = section.querySelector('[data-yac-yarn-grid]');
    const yarnStep = Number(yarnGrid?.dataset.yacStep) || 12;
    const yarnCountEl = section.querySelector('[data-yac-yarn-count]');
    const yarnActiveEl = section.querySelector('[data-yac-active]');
    const yarnNoneEl = section.querySelector('[data-yac-yarn-none]');
    const yarnNearEl = section.querySelector('[data-yac-yarn-near]');
    const yarnNearGrid = section.querySelector('[data-yac-yarn-near-grid]');
    const yarnMoreEl = section.querySelector('[data-yac-yarn-more]');
    const yarnStatusEl = section.querySelector('[data-yac-yarn-status]');
    const yarnRevealBtn = section.querySelector('[data-yac-yarn-reveal]');
    const yarnAllLinkEl = section.querySelector('[data-yac-yarn-all-link]');
    const finishedGrid = section.querySelector('[data-yac-finished-grid]');
    const finishedMoreEl = section.querySelector('[data-yac-finished-more]');
    const finishedStatusEl = section.querySelector('[data-yac-finished-status]');

    const labelMap = Object.fromEntries(Array.from(section.querySelectorAll('[data-yac-facet]'), (n) => [n.dataset.yacFacet, n.textContent.trim()]));
    const allowedTokens = new Set(Object.keys(labelMap));
    const groupLabelMap = Object.fromEntries(Array.from(section.querySelectorAll('[data-yac-group-label]'), (n) => [n.dataset.yacGroupLabel, n.textContent.trim()]));
    const menus = Array.from(section.querySelectorAll('[data-yfb-menu]'));
    const priceButtons = Array.from(section.querySelectorAll('[data-yfb-price]'));
    const priceBands = priceButtons.map((b) => b.dataset.yfbPrice);
    const stockButton = section.querySelector('[data-yfb-stock]');

    const readYarnItem = (li) => ({
      li,
      handle: li.dataset.yacYarnItem || '',
      order: Number(li.dataset.yacOrder) || 0,
      tokens: li.dataset.yacFacets || '',
      price: li.dataset.yacPrice !== '' && li.dataset.yacPrice != null ? Number(li.dataset.yacPrice) : null,
      available: li.dataset.yacAvailable !== 'false',
      created: Number(li.dataset.yacCreated) || 0,
    });
    const readFinishedItem = (li) => ({
      li,
      handle: li.dataset.yacFinishedItem || '',
      order: Number(li.dataset.yacOrder) || 0,
      price: li.dataset.yacPrice !== '' && li.dataset.yacPrice != null ? Number(li.dataset.yacPrice) : null,
      created: Number(li.dataset.yacCreated) || 0,
    });

    let yarnItems = yarnGrid ? Array.from(yarnGrid.children, readYarnItem) : [];
    let finishedItems = finishedGrid ? Array.from(finishedGrid.children, readFinishedItem) : [];

    const initParams = new URLSearchParams(window.location.search);
    let currentTab = readTab(initParams);
    let yarnState = {
      facets: readFacets(initParams, allowedTokens),
      beginner: initParams.get('ycb_beginner') === '1',
      inStock: initParams.get(STOCK_KEY) === '1',
      priceBand: activeBand(initParams, priceBands) || '',
    };
    let yarnLimit = yarnStep;
    let yarnSort = 'manual';
    let finishedSort = 'manual';

    const needsFull = section.dataset.yacNeedsFull === 'true' && typeof fetch === 'function' && typeof DOMParser === 'function';
    let fullLoaded = !needsFull;
    let activeFetchCtrl = null;
    let activeFetchPromise = null;
    const fallbackUrl = section.dataset.yacFallbackUrl || '/collections/yarn';
    const finishedFallbackUrl = section.dataset.yacFinishedFallbackUrl || '/collections/finished-goods';

    const filterBar = window.YarnFilterBar?.bind(section, {
      menus,
      scroller: section.querySelector('[data-yac-subbar="yarn"] [data-yfb-filters]'),
      signal,
    });

    const emptyBase = { facets: noFacets(), beginner: false, inStock: false, priceBand: '' };
    let baseCounts = countOptions(yarnItems, emptyBase);
    const isYarnFiltered = () =>
      yarnState.beginner || facetsActive(yarnState.facets).length > 0 || Boolean(yarnState.inStock) || Boolean(yarnState.priceBand);

    function abortPendingGridFetch() {
      if (activeFetchCtrl) {
        activeFetchCtrl.abort();
        activeFetchCtrl = null;
      }
      activeFetchPromise = null;
      yarnGrid?.removeAttribute('aria-busy');
      finishedGrid?.removeAttribute('aria-busy');
    }
    signal.addEventListener('abort', abortPendingGridFetch, { once: true });

    async function ensureFullGrid({ abortPrevious = false, fallbackOnError = true } = {}) {
      if (fullLoaded) return true;
      if (activeFetchPromise && !abortPrevious) return activeFetchPromise;
      abortPendingGridFetch();
      const reqCtrl = new AbortController();
      activeFetchCtrl = reqCtrl;
      const onParentAbort = () => reqCtrl.abort();
      if (signal.aborted) reqCtrl.abort();
      else signal.addEventListener('abort', onParentAbort, { once: true });
      let timedOut = false;
      const timeoutId = setTimeout(() => {
        timedOut = true;
        reqCtrl.abort();
      }, 15000);
      yarnGrid?.setAttribute('aria-busy', 'true');
      finishedGrid?.setAttribute('aria-busy', 'true');
      const run = (async () => {
        try {
          const url = buildGridSectionUrl(window.location.pathname, window.location.search);
          const res = await fetch(url, {
            credentials: 'same-origin',
            signal: reqCtrl.signal,
            headers: { Accept: 'text/html' },
          });
          if (!res.ok) throw new Error('All-catalog grid section failed');
          const html = await res.text();
          if (reqCtrl.signal.aborted) return false;
          const doc = new DOMParser().parseFromString(html, 'text/html');
          const fullYarnNodes = Array.from(doc.querySelectorAll('[data-yac-yarn-grid-full] > li'));
          const fullFinishedNodes = Array.from(doc.querySelectorAll('[data-yac-finished-grid-full] > li'));
          if (!fullYarnNodes.length && !fullFinishedNodes.length) {
            throw new Error('All-catalog grid payload is empty');
          }

          if (yarnGrid && fullYarnNodes.length) {
            const existingYarn = new Map(yarnItems.map((item) => [item.handle, item.li]));
            const mergedYarn = [];
            const toAppend = [];
            fullYarnNodes.forEach((node) => {
              const handle = node.dataset.yacYarnItem || '';
              let li = existingYarn.get(handle);
              if (li) {
                li.dataset.yacOrder = node.dataset.yacOrder || li.dataset.yacOrder || '';
              } else {
                li = typeof document.importNode === 'function' ? document.importNode(node, true) : node;
                toAppend.push(li);
              }
              mergedYarn.push(readYarnItem(li));
            });
            if (toAppend.length) yarnGrid.append(...toAppend);
            yarnItems = mergedYarn;
            baseCounts = countOptions(yarnItems, emptyBase);
            lastYarnSortApplied = 'manual';
            if (yarnAllLinkEl) {
              const total = Number(yarnGrid.dataset.yacTotal) || yarnItems.length;
              yarnAllLinkEl.hidden = yarnItems.length >= total;
            }
          }

          if (finishedGrid && fullFinishedNodes.length) {
            const existingFinished = new Map(finishedItems.map((item) => [item.handle, item.li]));
            const mergedFinished = [];
            const toAppend = [];
            fullFinishedNodes.forEach((node) => {
              const handle = node.dataset.yacFinishedItem || '';
              let li = existingFinished.get(handle);
              if (li) {
                li.dataset.yacOrder = node.dataset.yacOrder || li.dataset.yacOrder || '';
              } else {
                li = typeof document.importNode === 'function' ? document.importNode(node, true) : node;
                toAppend.push(li);
              }
              mergedFinished.push(readFinishedItem(li));
            });
            if (toAppend.length) finishedGrid.append(...toAppend);
            finishedItems = mergedFinished;
            lastFinishedSortApplied = 'manual';
          }

          fullLoaded = true;
          window.YarnFavorites?.render?.();
          return true;
        } catch (err) {
          if (!timedOut && (reqCtrl.signal.aborted || err?.name === 'AbortError')) return false;
          if (fallbackOnError) {
            window.location.assign(currentTab === 'finished' ? finishedFallbackUrl : fallbackUrl);
          }
          return false;
        } finally {
          clearTimeout(timeoutId);
          signal.removeEventListener('abort', onParentAbort);
          if (activeFetchCtrl === reqCtrl) {
            activeFetchCtrl = null;
            activeFetchPromise = null;
            yarnGrid?.removeAttribute('aria-busy');
            finishedGrid?.removeAttribute('aria-busy');
          }
        }
      })();
      activeFetchPromise = run;
      return run;
    }

    async function loadAndRender({ sync = false, abortPrevious = false } = {}) {
      const ready = await ensureFullGrid({ abortPrevious });
      if (!ready) return;
      render({ sync });
    }

    function renderTabs() {
      section.setAttribute('data-yac-tab', currentTab);
      let activeLabel = '';
      let activeTabId = '';
      tabBtns.forEach((btn) => {
        const on = btn.dataset.yacTabBtn === currentTab;
        btn.setAttribute('aria-selected', String(on));
        btn.tabIndex = on ? 0 : -1;
        if (on) {
          activeLabel = btn.dataset.label || '';
          activeTabId = btn.id || '';
        }
      });
      if (tabPanel && activeTabId) {
        tabPanel.setAttribute('aria-labelledby', activeTabId);
      }
      if (crumbTab && crumbLabel) {
        const showSub = currentTab !== 'all';
        crumbTab.hidden = !showSub;
        crumbLabel.textContent = showSub ? activeLabel : '';
      }
      if (crumbRoot) {
        if (currentTab === 'all') crumbRoot.setAttribute('aria-current', 'page');
        else crumbRoot.removeAttribute('aria-current');
      }
    }

    function renderYarnMenus(counts) {
      menus.forEach((menu) => {
        const key = menu.dataset.yfbMenu;
        if (key === 'sort') return;
        if (key === 'price_stock') {
          let picked = 0;
          if (stockButton) {
            stockButton.setAttribute('aria-pressed', String(Boolean(yarnState.inStock)));
            if (yarnState.inStock) picked += 1;
            const sn = yarnItems.filter((item) => matchesItem(item, yarnState, 'stock') && item.available).length;
            stockButton.disabled = sn === 0 && !yarnState.inStock;
            const sc = stockButton.querySelector('[data-yfb-stock-count]');
            if (sc) sc.textContent = `(${sn})`;
          }
          priceButtons.forEach((btn) => {
            const on = yarnState.priceBand === btn.dataset.yfbPrice;
            btn.setAttribute('aria-pressed', String(on));
            if (on) picked += 1;
            const pn = yarnItems.filter((item) => matchesItem(item, yarnState, 'price') && matchesPrice(item.price, btn.dataset.yfbPrice)).length;
            btn.disabled = pn === 0 && !on;
            const pc = btn.querySelector('[data-yfb-price-count]');
            if (pc) pc.textContent = `(${pn})`;
          });
          menu.classList.toggle('has-active', picked > 0);
          const badge = menu.querySelector('[data-yfb-menu-count]');
          if (badge) { badge.hidden = picked === 0; badge.textContent = picked ? `· ${picked}` : ''; }
          const sel = menu.querySelector('[data-yfb-selected]');
          if (sel) sel.textContent = fill(sel.dataset.t, { N: picked });
          return;
        }
        let shown = 0;
        let picked = 0;
        menu.querySelectorAll('[data-ycb-opt]').forEach((btn) => {
          const opt = btn.dataset.ycbOpt;
          const [grp, val] = opt.split(':');
          const on = grp === 'beginner' ? yarnState.beginner : yarnState.facets[grp]?.includes(val);
          btn.hidden = (baseCounts[opt] || 0) === 0 && !on;
          if (!btn.hidden) shown += 1;
          if (on) picked += 1;
          const n = counts[opt] || 0;
          btn.setAttribute('aria-pressed', String(Boolean(on)));
          btn.disabled = n === 0 && !on;
          const cnt = btn.querySelector('[data-ycb-opt-count]');
          if (cnt) cnt.textContent = `(${n})`;
        });
        menu.hidden = shown === 0;
        menu.classList.toggle('has-active', picked > 0);
        const badge = menu.querySelector('[data-yfb-menu-count]');
        if (badge) { badge.hidden = picked === 0; badge.textContent = picked ? `· ${picked}` : ''; }
        const sel = menu.querySelector('[data-yfb-selected]');
        if (sel) sel.textContent = fill(sel.dataset.t, { N: picked });
      });
    }

    function renderYarnActive() {
      if (!yarnActiveEl) return 0;
      yarnActiveEl.replaceChildren();
      const addTag = (text, onRemove) => {
        const btn = el('button', 'yfb__tag', text);
        btn.type = 'button';
        btn.append(el('span', 'yfb__tag-x', '×'));
        btn.setAttribute('aria-label', `${text} · ${yarnActiveEl.dataset.tRemove || ''}`);
        btn.addEventListener('click', onRemove);
        yarnActiveEl.append(btn);
      };
      if (yarnState.beginner) {
        addTag(labelMap['beginner:yes'] || '', () => updateYarn({ beginner: false }));
      }
      const colon = /^en/i.test(document.documentElement.lang) ? ': ' : '：';
      facetsActive(yarnState.facets).forEach((grp) => {
        yarnState.facets[grp].forEach((val) => {
          const g = groupLabelMap[grp] || '';
          const v = labelMap[`${grp}:${val}`] || '';
          if (!v) return;
          addTag(g ? `${g}${colon}${v}` : v, () => updateYarn({
            facets: { ...yarnState.facets, [grp]: yarnState.facets[grp].filter((x) => x !== val) },
          }));
        });
      });
      if (yarnState.inStock) {
        addTag(yarnActiveEl.dataset.tStock || '', () => updateYarn({ inStock: false }));
      }
      if (yarnState.priceBand) {
        const pb = priceButtons.find((b) => b.dataset.yfbPrice === yarnState.priceBand);
        const pLabel = pb?.querySelector('.yfb__opt-name')?.textContent.trim() || yarnState.priceBand;
        addTag(pLabel, () => updateYarn({ priceBand: '' }));
      }
      const count = yarnActiveEl.children.length;
      if (count) {
        const clear = el('button', 'yfb__clear', yarnActiveEl.dataset.tClear || '');
        clear.type = 'button';
        clear.addEventListener('click', () => updateYarn({ facets: noFacets(), beginner: false, inStock: false, priceBand: '' }));
        yarnActiveEl.append(clear);
      }
      yarnActiveEl.hidden = count === 0;
      return count;
    }

    let lastYarnSortApplied = 'manual';
    let lastFinishedSortApplied = 'manual';

    function renderYarnList(picked) {
      if (!yarnGrid) return;
      if (currentTab === 'all') {
        const ordered = sortItems(yarnItems, 'manual');
        if (lastYarnSortApplied !== 'manual') {
          yarnGrid.append(...ordered.map((item) => item.li));
          lastYarnSortApplied = 'manual';
        }
        ordered.forEach((item, idx) => {
          if (item.li.hidden) item.li.hidden = false;
          item.li.classList.toggle('yac-overview-extra', idx >= 8);
        });
        if (yarnNoneEl) yarnNoneEl.hidden = true;
        if (yarnNearEl) yarnNearEl.hidden = true;
        return;
      }

      const sorted = sortItems(yarnItems, yarnSort);
      if (lastYarnSortApplied !== yarnSort) {
        yarnGrid.append(...sorted.map((item) => item.li));
        lastYarnSortApplied = yarnSort;
      }
      sorted.forEach((item) => {
        item.li.classList.remove('yac-overview-extra');
      });

      const matched = sorted.filter((item) => matchesItem(item, yarnState));
      const visibleSet = new Set(matched.slice(0, yarnLimit));
      sorted.forEach((item) => {
        const nextHidden = !visibleSet.has(item);
        if (item.li.hidden !== nextHidden) item.li.hidden = nextHidden;
      });

      const shown = Math.min(yarnLimit, matched.length);
      if (yarnNoneEl) yarnNoneEl.hidden = matched.length > 0;
      if (yarnMoreEl) yarnMoreEl.hidden = matched.length === 0;
      if (yarnStatusEl) yarnStatusEl.textContent = fill(yarnMoreEl?.dataset.tShown, { S: shown, T: matched.length });
      if (yarnRevealBtn) yarnRevealBtn.hidden = shown >= matched.length;
      if (yarnCountEl) yarnCountEl.textContent = fill(yarnCountEl.dataset.t, { N: matched.length });

      if (yarnNearEl && yarnNearGrid) {
        yarnNearGrid.replaceChildren();
        if (!picked || matched.length >= 4) {
          yarnNearEl.hidden = true;
        } else {
          const taken = new Set(matched.map((item) => item.handle));
          const activeGroups = facetsActive(yarnState.facets);
          if (yarnState.beginner) activeGroups.push('beginner');
          if (yarnState.inStock) activeGroups.push('stock');
          if (yarnState.priceBand) activeGroups.push('price');
          const relaxed = sorted.filter((item) => !taken.has(item.handle) && activeGroups.some((g) => matchesItem(item, yarnState, g))).slice(0, 4);
          relaxed.forEach((item) => {
            const copy = item.li.cloneNode(true);
            copy.hidden = false;
            copy.removeAttribute('data-yac-yarn-item');
            yarnNearGrid.append(copy);
          });
          yarnNearEl.hidden = relaxed.length === 0;
          if (relaxed.length > 0) window.YarnFavorites?.render?.();
        }
      }
    }

    function renderFinishedList() {
      if (!finishedGrid) return;
      const key = currentTab === 'finished' ? finishedSort : 'manual';
      const sorted = sortItems(finishedItems, key);
      if (lastFinishedSortApplied !== key) {
        finishedGrid.append(...sorted.map((item) => item.li));
        lastFinishedSortApplied = key;
      }
      sorted.forEach((item, idx) => {
        if (item.li.hidden) item.li.hidden = false;
        item.li.classList.toggle('yac-overview-extra', currentTab === 'all' && idx >= 8);
      });
      if (finishedStatusEl) {
        finishedStatusEl.textContent = fill(finishedMoreEl?.dataset.tShown, { S: sorted.length, T: sorted.length });
      }
    }

    function syncUrl({ push = false } = {}) {
      const params = new URLSearchParams();
      if (currentTab !== 'all') params.set('tab', currentTab);
      if (currentTab === 'yarn') {
        if (yarnState.beginner) params.set('ycb_beginner', '1');
        FACET_GROUPS.forEach((g) => {
          if (yarnState.facets[g]?.length) params.set(`ycb_${g}`, yarnState.facets[g].join(','));
        });
        if (yarnState.inStock) params.set(STOCK_KEY, '1');
        if (yarnState.priceBand) {
          new URLSearchParams(yarnState.priceBand).forEach((v, k) => {
            if (PRICE_KEYS.includes(k)) params.set(k, v);
          });
        }
      }
      const nextUrl = `${window.location.pathname}${params.size ? `?${params}` : ''}`;
      const curUrl = `${window.location.pathname}${window.location.search}`;
      if (push && nextUrl !== curUrl) window.history.pushState(null, '', nextUrl);
      else window.history.replaceState(null, '', nextUrl);
    }

    function render({ sync = true, push = false } = {}) {
      renderTabs();
      if (currentTab === 'all' || currentTab === 'yarn') {
        const counts = isYarnFiltered() ? countOptions(yarnItems, yarnState) : baseCounts;
        renderYarnMenus(counts);
        if (currentTab === 'yarn') filterBar?.syncScrollerFade?.();
        const picked = renderYarnActive();
        renderYarnList(picked);
      }
      if (currentTab === 'all' || currentTab === 'finished') {
        renderFinishedList();
      }
      if (sync) syncUrl({ push });
    }

    function updateYarn(change) {
      yarnState = { ...yarnState, ...change };
      yarnLimit = yarnStep;
      if (!fullLoaded) {
        syncUrl({ push: false });
        loadAndRender({ sync: false });
        return;
      }
      render();
    }

    function switchTab(nextTab, { scrollTop = false } = {}) {
      if (!VALID_TABS.includes(nextTab)) return;
      if (nextTab === currentTab) return;
      currentTab = nextTab;
      yarnLimit = yarnStep;
      filterBar?.closeAll();
      if (scrollTop) {
        const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        section.scrollIntoView?.({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
      }
      if (!fullLoaded && (nextTab === 'yarn' || nextTab === 'finished')) {
        renderTabs();
        syncUrl({ push: true });
        loadAndRender({ sync: false, abortPrevious: true });
        return;
      }
      if (!fullLoaded) abortPendingGridFetch();
      render({ push: true });
    }

    menus.forEach((menu) => {
      menu.addEventListener('toggle', () => {
        if (menu.open && !fullLoaded) loadAndRender({ sync: false });
      }, { signal });
    });

    tabBtns.forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.yacTabBtn), { signal });
    });

    tabList?.addEventListener('keydown', (event) => {
      const targetTab = event.target.closest?.('[role="tab"]') || event.target;
      const currentIndex = tabBtns.indexOf(targetTab);
      if (currentIndex === -1 || !tabBtns.length) return;
      let nextIndex = -1;
      if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % tabBtns.length;
      else if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + tabBtns.length) % tabBtns.length;
      else if (event.key === 'Home') nextIndex = 0;
      else if (event.key === 'End') nextIndex = tabBtns.length - 1;
      if (nextIndex === -1) return;
      event.preventDefault();
      const nextBtn = tabBtns[nextIndex];
      switchTab(nextBtn.dataset.yacTabBtn);
      nextBtn.focus();
    }, { signal });

    section.querySelectorAll('[data-yac-switch]').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.yacSwitch, { scrollTop: true }), { signal });
    });

    crumbRoot?.addEventListener('click', (event) => {
      if (currentTab === 'all' || event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      switchTab('all', { scrollTop: true });
    }, { signal });

    section.querySelectorAll('[data-ycb-opt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [grp, val] = btn.dataset.ycbOpt.split(':');
        if (grp === 'beginner') { updateYarn({ beginner: !yarnState.beginner }); return; }
        const cur = yarnState.facets[grp] || [];
        updateYarn({ facets: { ...yarnState.facets, [grp]: cur.includes(val) ? cur.filter((x) => x !== val) : [...cur, val] } });
      }, { signal });
    });

    stockButton?.addEventListener('click', () => updateYarn({ inStock: !yarnState.inStock }), { signal });
    priceButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        updateYarn({ priceBand: yarnState.priceBand === btn.dataset.yfbPrice ? '' : btn.dataset.yfbPrice });
      }, { signal });
    });

    section.querySelectorAll('[data-yfb-reset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const grp = btn.dataset.yfbReset;
        if (grp === 'price_stock') { updateYarn({ inStock: false, priceBand: '' }); return; }
        updateYarn({ facets: { ...yarnState.facets, [grp]: [] } });
      }, { signal });
    });

    section.querySelector('[data-yac-yarn-clear]')?.addEventListener('click', () => {
      updateYarn({ facets: noFacets(), beginner: false, inStock: false, priceBand: '' });
    }, { signal });

    yarnRevealBtn?.addEventListener('click', async () => {
      const before = yarnLimit;
      yarnLimit += yarnStep;
      if (!fullLoaded) {
        const ready = await ensureFullGrid();
        if (!ready) return;
      }
      renderYarnList(yarnActiveEl?.querySelectorAll('.yfb__tag').length || 0);
      const matched = sortItems(yarnItems, yarnSort).filter((item) => matchesItem(item, yarnState));
      matched[before]?.li.querySelector('a')?.focus({ preventScroll: true });
    }, { signal });

    section.querySelectorAll('[data-yac-sort-opt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.yacSortTarget;
        const key = btn.dataset.yacSortOpt || 'manual';
        const menu = section.querySelector(`[data-yac-sort-menu="${target}"]`);
        menu?.querySelectorAll('[data-yac-sort-opt]').forEach((opt) => {
          if (opt === btn) opt.setAttribute('aria-current', 'true');
          else opt.removeAttribute('aria-current');
        });
        const labelNode = menu?.querySelector('[data-yac-sort-label]');
        const optName = btn.querySelector('.yfb__opt-name')?.textContent.trim() || '';
        if (labelNode && optName) labelNode.textContent = fill(labelNode.dataset.t, { NAME: optName });
        filterBar?.closeAll();
        if (target === 'yarn') {
          yarnSort = key;
          yarnLimit = yarnStep;
          if (!fullLoaded) {
            loadAndRender({ sync: false });
            return;
          }
          renderYarnList(yarnActiveEl?.querySelectorAll('.yfb__tag').length || 0);
        } else if (target === 'finished') {
          finishedSort = key;
          if (!fullLoaded) {
            loadAndRender({ sync: false });
            return;
          }
          renderFinishedList();
        }
      }, { signal });
    });

    window.addEventListener('popstate', () => {
      const p = new URLSearchParams(window.location.search);
      currentTab = readTab(p);
      yarnState = {
        facets: readFacets(p, allowedTokens),
        beginner: p.get('ycb_beginner') === '1',
        inStock: p.get(STOCK_KEY) === '1',
        priceBand: activeBand(p, priceBands) || '',
      };
      yarnLimit = yarnStep;
      filterBar?.closeAll();
      if (!fullLoaded && (currentTab === 'yarn' || currentTab === 'finished' || isYarnFiltered())) {
        renderTabs();
        loadAndRender({ sync: false });
        return;
      }
      if (!fullLoaded) abortPendingGridFetch();
      render({ sync: false });
    }, { signal });

    window.addEventListener('pageshow', (event) => {
      if (!event.persisted) return;
      abortPendingGridFetch();
      const p = new URLSearchParams(window.location.search);
      currentTab = readTab(p);
      yarnState = {
        facets: readFacets(p, allowedTokens),
        beginner: p.get('ycb_beginner') === '1',
        inStock: p.get(STOCK_KEY) === '1',
        priceBand: activeBand(p, priceBands) || '',
      };
      if (!fullLoaded && (currentTab === 'yarn' || currentTab === 'finished' || isYarnFiltered())) {
        renderTabs();
        loadAndRender({ sync: false, abortPrevious: true });
        return;
      }
      render({ sync: false });
    }, { signal });

    if (!fullLoaded && (currentTab === 'yarn' || currentTab === 'finished' || isYarnFiltered())) {
      renderTabs();
      loadAndRender({ sync: false });
    } else {
      render({ sync: false });
    }
  }

  connect(document);
  document.addEventListener('shopify:section:load', (event) => connect(event.target));
})();

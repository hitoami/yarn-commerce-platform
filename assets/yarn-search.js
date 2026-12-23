(function () {
  // #149 + 2026-11-21: results are grouped as yarn / kit / finished with unified capsule facet/price/stock filtering and sorting.
  // Shared facet state, price matching, option counting and tag rendering come from assets/yarn-filter-bar.js (YarnFacetState).
  const F = (typeof window !== 'undefined' && window.YarnFacetState)
    || (typeof require === 'function' ? require('./yarn-filter-bar.js') : null);
  if (!F) return;

  const {
    FACET_ALLOWED,
    FACET_GROUPS,
    noFacets: emptyFacets,
    priceParamFromSearch,
    matchesItem,
    compareItems: compareEntities,
    colonForLang,
    updateMenuBadge,
    renderPriceStockMenu,
    renderActiveTags,
  } = F;

  const GROUPS = ['yarn', 'kit', 'finished'];
  const BROWSE_MODES = ['favorites'];
  const SORT_VALUES = ['price-ascending', 'price-descending', 'created-descending'];
  // In the「全部」view the yarn group previews this many cards; the rest stay one tap away on the「毛线」tab.
  const YARN_PREVIEW = 8;

  function normalizeText(value) {
    return String(value || '').normalize('NFKD').replace(/(\p{Script=Latin})\p{Mark}+/gu, '$1')
      .normalize('NFC')
      .replace(/[\u30A1-\u30F6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60))
      .toLocaleLowerCase().replace(/\s+/g, ' ').trim();
  }

  function stateFromSearch(search) {
    const params = new URLSearchParams(search || '');
    const group = GROUPS.includes(params.get('group')) ? params.get('group') : '';
    const dropYarnFacets = group === 'kit' || group === 'finished';
    const facets = emptyFacets();
    if (!dropYarnFacets) {
      for (const facetGroup of FACET_GROUPS) {
        const raw = (params.get(`ycb_${facetGroup}`) || '').split(',');
        facets[facetGroup] = [...new Set(raw.filter((value) => FACET_ALLOWED[facetGroup].includes(value)))];
      }
    }
    const sort = params.get('sort_by') || '';
    return {
      q: String(params.get('q') || '').trim(),
      group,
      browse: BROWSE_MODES.includes(params.get('browse')) ? params.get('browse') : '',
      facets,
      beginner: !dropYarnFacets && params.get('ycb_beginner') === '1',
      stock: params.get('filter.v.availability') === '1',
      price: priceParamFromSearch(params),
      sort: SORT_VALUES.includes(sort) ? sort : '',
    };
  }

  function queryState(query) {
    return {
      q: String(query || '').trim(),
      group: '',
      browse: '',
      facets: emptyFacets(),
      beginner: false,
      stock: false,
      price: '',
      sort: '',
    };
  }

  function hasFacetFilters(state) {
    if (!state) return false;
    const facets = state.facets || {};
    return Boolean(state.beginner || state.stock || state.price || FACET_GROUPS.some((group) => (facets[group] || []).length > 0));
  }

  function urlWithState(href, state) {
    const url = new URL(href);
    for (const key of [...url.searchParams.keys()]) {
      if (key.startsWith('project_') || key === 'page' || key.startsWith('page_') || key === 'section_id' || key === 'type'
        || key === 'category' || key === 'purchase' || key.startsWith('ycb_')
        || key === 'filter.v.availability' || key === 'filter.v.price.gte' || key === 'filter.v.price.lte' || key === 'sort_by') {
        url.searchParams.delete(key);
      }
    }
    for (const key of ['q', 'group', 'browse']) {
      if (state[key]) url.searchParams.set(key, state[key]);
      else url.searchParams.delete(key);
    }
    const facets = state.facets || {};
    for (const group of FACET_GROUPS) {
      if ((facets[group] || []).length) url.searchParams.set(`ycb_${group}`, facets[group].join(','));
    }
    if (state.beginner) url.searchParams.set('ycb_beginner', '1');
    if (state.stock) url.searchParams.set('filter.v.availability', '1');
    if (state.price) {
      for (const [k, v] of new URLSearchParams(state.price)) url.searchParams.set(k, v);
    }
    if (state.sort && SORT_VALUES.includes(state.sort)) url.searchParams.set('sort_by', state.sort);
    url.hash = '';
    return url;
  }

  function entityKey(entity) { return `${entity.type}:${entity.id}`; }

  function matchesFacets(entity, state) {
    return matchesItem(entity, state, null, { requirePositivePrice: true });
  }

  function matchesEntity(entity, state, favorites = new Set(), preNormalizedTerms = null) {
    if (state.group && entity.group !== state.group) return false;
    if (state.browse === 'favorites' && !favorites.has(entityKey(entity))) return false;
    const terms = preNormalizedTerms || normalizeText(state.q).split(' ').filter(Boolean);
    if (terms.length) {
      const ownCopy = entity._searchCopy ?? normalizeText(`${entity.title || ''} ${entity.summary || ''} ${entity.tags || ''}`);
      if (!terms.every((term) => ownCopy.includes(term))) return false;
    }
    return matchesFacets(entity, state);
  }

  // A keyword links to a yarn category only when it names that category (name or maintained alias),
  // e.g.「段染」→「段染渐变」. Colours, fibres or projects stay inside search.
  function categoryForQuery(query, categories) {
    const q = normalizeText(query);
    if (!q) return null;
    return categories.find((category) => [category.name, ...(category.aliases || [])]
      .map(normalizeText).filter(Boolean)
      .some((label) => label === q || (q.length >= 2 && label.includes(q)) || (label.length >= 2 && q.includes(label)))) || null;
  }

  function entityFromCard(card, order) {
    const rawPrice = card.dataset.price;
    const price = rawPrice !== undefined && rawPrice !== '' ? Number(rawPrice) : null;
    const title = card.dataset.title || '';
    const summary = card.dataset.summary || '';
    const tags = card.dataset.tags || '';
    return {
      type: card.dataset.entityType,
      id: card.dataset.entityId,
      group: card.dataset.group || '',
      title,
      summary,
      tags,
      _searchCopy: normalizeText(`${title} ${summary} ${tags}`),
      facets: card.dataset.facets ? ` ${card.dataset.facets.trim()} ` : '',
      price: Number.isFinite(price) ? price : null,
      available: card.dataset.available !== 'false',
      created: Number(card.dataset.created || 0),
      order,
    };
  }

  function paginationUrl(value, currentHref, sectionId) {
    const url = new URL(value, currentHref);
    const current = new URL(currentHref);
    if (url.origin !== current.origin || url.pathname !== current.pathname || url.searchParams.get('section_id') !== sectionId) throw new Error('Invalid discovery pagination URL');
    const preview = current.searchParams.get('preview_theme_id');
    if (preview) url.searchParams.set('preview_theme_id', preview);
    url.hash = '';
    return url;
  }

  function fill(template, values) {
    return Object.entries(values).reduce((text, [key, value]) => text.split(`[${key}]`).join(String(value)), template || '');
  }

  // Splits a locale template into text parts; `key` marks parts that echo shopper or Shopify content (the keyword, a category name).
  function templateParts(template, values) {
    return String(template || '').split(/(\[\w+\])/).filter(Boolean).map((part) => {
      const key = part.match(/^\[(\w+)\]$/)?.[1];
      return key && key in values ? { text: String(values[key]), key } : { text: part };
    });
  }

  // Shopper input is never parsed as HTML; content parts are tagged so language checks do not treat them as theme copy.
  function renderTemplate(element, template, values, contentKeys) {
    element.replaceChildren(...templateParts(template, values).map((part) => {
      if (!part.key || !contentKeys.includes(part.key)) return document.createTextNode(part.text);
      const span = document.createElement('span');
      span.dataset.proofContent = '';
      span.textContent = part.text;
      return span;
    }));
  }

  const ElementBase = typeof HTMLElement === 'undefined' ? class {} : HTMLElement;
  class YarnDiscoverySearch extends ElementBase {
    connectedCallback() {
      if (this.controller) return;
      this.controller = new AbortController();
      const signal = this.controller.signal;
      this.form = this.querySelector('[data-search-form]');
      this.input = this.form?.querySelector('[name="q"]');
      this.results = this.querySelector('[data-search-results]');
      this.browsePanel = this.querySelector('[data-search-browse]');
      this.empty = this.querySelector('[data-search-empty]');
      this.emptyTitle = this.querySelector('[data-search-empty-title]');
      this.emptyClear = this.querySelector('[data-search-empty-clear]');
      this.favoritesEmpty = this.querySelector('[data-favorites-empty]');
      this.localNote = this.querySelector('[data-favorites-local-note]');
      this.loginState = this.querySelector('[data-favorites-login]');
      this.unavailableState = this.querySelector('[data-favorites-unavailable]');
      this.error = this.querySelector('[data-search-error]');
      this.loading = this.querySelector('[data-search-loading]');
      this.clearButton = this.querySelector('[data-search-clear]');
      this.tabsNav = this.querySelector('[data-search-tabs]');
      this.hotRow = this.querySelector('[data-search-hot]');
      this.tabs = Array.from(this.querySelectorAll('[data-search-tab]'));
      this.toolbar = this.querySelector('[data-search-toolbar]');
      this.countWrap = this.querySelector('[data-search-count-wrap]');
      this.count = this.querySelector('[data-search-count]');
      this.sortLabel = this.querySelector('[data-yfb-sort-label]');
      this.sortOptions = Array.from(this.querySelectorAll('[data-yfb-sort-opt]'));
      this.activeWrap = this.querySelector('[data-search-active]');
      this.menus = Array.from(this.querySelectorAll('[data-yfb-menu]'));
      this.optButtons = Array.from(this.querySelectorAll('[data-yfb-opt]'));
      this.stockButton = this.querySelector('[data-yfb-stock]');
      this.priceButtons = Array.from(this.querySelectorAll('[data-yfb-price]'));
      this.heading = this.querySelector('[data-search-title]');
      this.scopeNote = this.querySelector('[data-search-scope]');
      this.categoryLink = this.querySelector('[data-search-category-link]');
      this.yarnAllLink = this.querySelector('[data-search-yarn-all-link]');
      this.showAll = this.querySelector('[data-search-show-all]');
      this.finishedNote = this.querySelector('[data-search-finished-note]');
      if (!this.input || !this.results) return;
      this.categories = Array.from(this.querySelectorAll('[data-search-category]'), (link) => ({
        name: link.dataset.categoryName || '',
        aliases: String(link.dataset.categoryAliases || '').split(/[,，、]/).map((value) => value.trim()).filter(Boolean),
        href: link.href,
      }));
      this.state = stateFromSearch(window.location.search);
      this.catalogs = Object.fromEntries(GROUPS.map((group) => [group, {
        element: this.querySelector(`[data-search-catalog="${group}"]`),
        next: this.querySelector(`[data-search-next="${group}"]`)?.href || '',
        visited: new Set(),
      }]).filter(([, source]) => source.element));
      this.readCards();
      const listen = (target, event, handler) => target?.addEventListener(event, handler, { signal });
      let isComposing = false;
      listen(this.input, 'compositionstart', () => { isComposing = true; });
      listen(this.input, 'compositionend', () => { isComposing = false; });
      listen(this.input, 'keydown', (event) => {
        if (event.key === 'Enter' && (event.isComposing || isComposing || event.keyCode === 229)) event.preventDefault();
      });
      listen(this.form, 'submit', (event) => {
        event.preventDefault();
        if (isComposing) return;
        this.setState(queryState(this.input.value));
      });
      listen(this.input, 'input', () => { this.clearButton.hidden = !this.input.value; });
      listen(this.clearButton, 'click', () => { this.setState(queryState('')); this.input.focus(); });
      listen(this.querySelector('[data-search-retry]'), 'click', () => this.present());
      this.querySelectorAll('[data-search-suggestion]').forEach((link) => listen(link, 'click', (event) => {
        event.preventDefault(); this.setState(queryState(link.dataset.searchSuggestion));
      }));
      this.tabs.forEach((tab) => listen(tab, 'click', () => {
        if (tab.disabled) return;
        const nextGroup = tab.dataset.searchTab;
        const dropYarnFacets = nextGroup === 'kit' || nextGroup === 'finished';
        const nextSort = nextGroup === 'kit' && this.state.sort === 'created-descending' ? '' : this.state.sort;
        this.filterBar?.closeAll();
        this.setState({
          ...this.state,
          group: nextGroup,
          browse: this.state.browse,
          facets: dropYarnFacets ? emptyFacets() : this.state.facets,
          beginner: dropYarnFacets ? false : this.state.beginner,
          sort: nextSort,
        });
      }));
      listen(this.showAll, 'click', () => {
        this.setState({ ...this.state, group: 'yarn' });
        // #210: showAll hides after expanding, so hand focus to the selected yarn tab to keep keyboard order.
        this.focusGroupTab('yarn');
      });
      this.sortOptions.forEach((button) => listen(button, 'click', () => {
        this.filterBar?.closeAll();
        this.setState({ ...this.state, sort: button.dataset.yfbSortOpt || '' });
      }));
      this.filterBar = window.YarnFilterBar?.bind(this, {
        menus: this.menus,
        scroller: this.toolbar?.querySelector('.yfb__bar > .yfb__filters'),
        signal,
      });
      this.optButtons.forEach((button) => listen(button, 'click', () => this.toggleFacet(button.dataset.yfbOpt)));
      listen(this.stockButton, 'click', () => this.setState({ ...this.state, stock: !this.state.stock }));
      this.priceButtons.forEach((button) => listen(button, 'click', () => {
        const nextPrice = this.state.price === button.dataset.yfbPrice ? '' : button.dataset.yfbPrice;
        this.setState({ ...this.state, price: nextPrice });
      }));
      this.querySelectorAll('[data-yfb-reset]').forEach((button) => listen(button, 'click', () => this.resetMenu(button.dataset.yfbReset)));
      this.clearAllFilters = () => this.setState({ ...this.state, facets: emptyFacets(), beginner: false, stock: false, price: '' });
      listen(this.emptyClear, 'click', this.clearAllFilters);
      listen(this.querySelector('[data-favorites-login-button]'), 'click', () => window.YarnFavorites?.showLogin());
      listen(window, 'popstate', () => { this.state = stateFromSearch(window.location.search); this.present(); });
      listen(document, 'yarn:favorites-changed', () => { if (this.state.browse === 'favorites' && this.presentationReady) this.render(); });
      this.present();
    }

    disconnectedCallback() { this.controller?.abort(); this.controller = null; this.loadPromise = null; }

    readCards() {
      this.cards = Array.from(this.results.querySelectorAll('[data-discovery-card]'));
      this.entities = new Map(this.cards.map((card, index) => [card, entityFromCard(card, index)]));
    }

    toggleFacet(token) {
      const [group, value] = String(token || '').split(':');
      if (group === 'beginner') {
        this.setState({ ...this.state, beginner: !this.state.beginner });
        return;
      }
      if (!FACET_ALLOWED[group]?.includes(value)) return;
      const current = this.state.facets[group] || [];
      const nextList = current.includes(value) ? current.filter((item) => item !== value) : [...current, value];
      this.setState({ ...this.state, facets: { ...this.state.facets, [group]: nextList } });
    }

    resetMenu(menuKey) {
      if (menuKey === 'price_stock') {
        this.setState({ ...this.state, stock: false, price: '' });
        return;
      }
      if (FACET_ALLOWED[menuKey]) {
        this.setState({ ...this.state, facets: { ...this.state.facets, [menuKey]: [] } });
      }
    }

    setState(state) {
      this.state = state;
      const url = urlWithState(window.location.href, state);
      if (url.href !== window.location.href) window.history.pushState({ discovery: true }, '', url.href);
      this.present();
    }

    focusGroupTab(group) {
      const tab = this.tabs.find((item) => item.dataset.searchTab === group && !item.disabled && !item.hidden);
      tab?.focus();
    }

    async loadCatalogs() {
      if (this.loadPromise) return this.loadPromise;
      const controller = this.controller;
      const task = Promise.all(Object.entries(this.catalogs).map(async ([group, source]) => {
        const known = new Set(Array.from(source.element.querySelectorAll('[data-discovery-card]'), (card) => card.dataset.entityId));
        while (source.next) {
          const url = paginationUrl(source.next, window.location.href, this.dataset.sectionId);
          if (source.visited.has(url.href)) throw new Error('Discovery pagination loop');
          const response = await fetch(url.href, { credentials: 'same-origin', headers: { Accept: 'text/html' }, signal: controller.signal });
          if (!response.ok) throw new Error('Discovery page failed');
          const html = await response.text();
          if (this.controller !== controller) return;
          const doc = new DOMParser().parseFromString(html, 'text/html');
          const page = doc.querySelector(`[data-search-catalog="${group}"]`);
          if (!page) throw new Error('Discovery catalog is missing');
          for (const card of page.querySelectorAll('[data-discovery-card]')) {
            if (known.has(card.dataset.entityId)) continue;
            known.add(card.dataset.entityId);
            source.element.append(document.importNode(card, true));
          }
          source.visited.add(url.href);
          source.next = doc.querySelector(`[data-search-next="${group}"]`)?.getAttribute('href') || '';
        }
      }));
      this.loadPromise = task;
      try { await task; if (this.controller === controller) this.readCards(); }
      finally { if (this.controller === controller && this.loadPromise === task) this.loadPromise = null; }
    }

    hideStates() {
      for (const element of [this.empty, this.favoritesEmpty, this.loginState, this.unavailableState, this.error, this.results]) {
        if (element) element.hidden = true;
      }
    }

    async present() {
      this.presentationReady = false;
      const version = this.presentationVersion = (this.presentationVersion || 0) + 1;
      const controller = this.controller;
      const isFavorites = this.state.browse === 'favorites';
      const active = Boolean(this.state.q || this.state.group || this.state.browse || hasFacetFilters(this.state));
      this.input.value = this.state.q;
      this.clearButton.hidden = !this.state.q;
      this.heading.textContent = isFavorites ? this.heading.dataset.favoritesTitle : this.heading.dataset.title;
      if (this.scopeNote) this.scopeNote.hidden = isFavorites;
      this.classList.toggle('is-favorites', isFavorites);
      this.querySelector('[data-favorites-link]').hidden = isFavorites;
      this.tabs.forEach((tab) => tab.setAttribute('aria-pressed', String(tab.dataset.searchTab === this.state.group)));
      const currentSort = (this.state.group === 'kit' && this.state.sort === 'created-descending') ? '' : (this.state.sort || '');
      this.sortOptions.forEach((button) => {
        const optVal = button.dataset.yfbSortOpt || '';
        const hideForKit = this.state.group === 'kit' && optVal === 'created-descending';
        button.hidden = hideForKit;
        const activeSort = optVal === currentSort;
        if (activeSort) button.setAttribute('aria-current', 'true');
        else button.removeAttribute('aria-current');
        if (activeSort && this.sortLabel) {
          this.sortLabel.textContent = (this.sortLabel.dataset.t || '__N__').replace('__N__', button.dataset.sortName || '');
        }
      });
      const catalogsReady = !Object.values(this.catalogs).some((source) => Boolean(source.next));
      const favoritesReady = !isFavorites || Boolean(window.YarnFavorites?.local && window.YarnFavorites?.loaded);
      if (active && catalogsReady && favoritesReady) {
        if (this.localNote) this.localNote.hidden = true;
        if (this.tabsNav) this.tabsNav.hidden = false;
        if (this.hotRow) this.hotRow.hidden = true;
        if (this.toolbar) this.toolbar.hidden = false;
        this.browsePanel.hidden = true;
        this.loading.hidden = true;
        this.presentationReady = true;
        this.render();
        return;
      }
      this.hideStates();
      if (this.localNote) this.localNote.hidden = true;
      if (this.tabsNav) this.tabsNav.hidden = !active;
      if (this.hotRow) this.hotRow.hidden = active;
      if (this.toolbar) this.toolbar.hidden = !active;
      this.browsePanel.hidden = active;
      this.count.textContent = '';
      if (this.countWrap) this.countWrap.hidden = true;
      else this.count.hidden = true;
      this.loading.hidden = !active;
      if (!active) { this.updateTabCounts(null); window.YarnFavorites?.render?.(); return; }
      try {
        if (isFavorites) {
          if (!window.YarnFavorites) throw new Error('Favorites runtime unavailable');
          const state = await window.YarnFavorites.load({ refresh: true });
          if (this.controller !== controller || this.presentationVersion !== version) return;
          if (state.unavailable) { this.unavailableState.hidden = false; if (this.toolbar) this.toolbar.hidden = true; return; }
          if (!state.authenticated) { this.loginState.hidden = false; if (this.toolbar) this.toolbar.hidden = true; return; }
        }
        await this.loadCatalogs();
        if (this.controller !== controller || this.presentationVersion !== version) return;
        this.presentationReady = true;
        this.render();
      } catch (error) {
        if (this.controller === controller && this.presentationVersion === version && error.name !== 'AbortError') this.error.hidden = false;
      } finally {
        if (this.controller === controller && this.presentationVersion === version) this.loading.hidden = true;
      }
    }

    updateTabCounts(counts) {
      this.tabs.forEach((tab) => {
        const output = tab.querySelector('[data-search-tab-count]');
        if (!output || tab.disabled) return;
        const group = tab.dataset.searchTab;
        output.textContent = counts ? String(group ? counts[group] : counts.yarn + counts.kit + counts.finished) : '';
      });
    }

    sortCatalogs() {
      const sort = this.state.sort || '';
      let reordered = false;
      for (const source of Object.values(this.catalogs)) {
        const current = Array.from(source.element.children);
        const sorted = [...current].sort((a, b) => compareEntities(this.entities.get(a), this.entities.get(b), sort));
        const changed = sorted.some((node, index) => node !== current[index]);
        if (changed) {
          source.element.append(...sorted);
          reordered = true;
        }
      }
      if (reordered) this.cards = Array.from(this.results.querySelectorAll('[data-discovery-card]'));
    }

    updateFilterUI(favorites, preNormalizedTerms = null) {
      if (!this.toolbar) return;
      const baseQueryState = { q: this.state.q, group: this.state.group, browse: this.state.browse };
      const terms = preNormalizedTerms || normalizeText(this.state.q).split(' ').filter(Boolean);
      const baseEntities = [];
      for (const card of this.cards) {
        const entity = this.entities.get(card);
        if (matchesEntity(entity, baseQueryState, favorites, terms)) baseEntities.push(entity);
      }

      // Hide yarn-only facet menus on kit / finished tabs so shoppers never see 4 all-zero disabled pills.
      const hideYarnFacets = this.state.group === 'kit' || this.state.group === 'finished';

      this.optButtons.forEach((button) => {
        const [group, value] = String(button.dataset.yfbOpt || '').split(':');
        const active = group === 'beginner' ? this.state.beginner : (this.state.facets[group] || []).includes(value);
        button.setAttribute('aria-pressed', String(active));
        const probeState = group === 'beginner'
          ? { ...this.state, beginner: true }
          : { ...this.state, facets: { ...this.state.facets, [group]: [value] } };
        const n = baseEntities.filter((entity) => matchesFacets(entity, probeState)).length;
        const countEl = button.querySelector('[data-yfb-opt-count]');
        if (countEl) countEl.textContent = `(${n})`;
        button.disabled = n === 0 && !active;
      });

      this.menus.forEach((menu) => {
        const key = menu.dataset.yfbMenu;
        if (key === 'sort') return;
        if (key === 'price_stock') {
          renderPriceStockMenu({
            menu,
            items: baseEntities,
            state: this.state,
            stockButton: this.stockButton,
            priceButtons: this.priceButtons,
            requirePositivePrice: true,
          });
          return;
        }
        menu.hidden = hideYarnFacets;
        const selected = this.state.facets[key]?.length || 0;
        updateMenuBadge(menu, selected);
      });

      this.filterBar?.syncScrollerFade?.();

      if (!this.activeWrap) return;
      const tags = [];
      const groupName = (g) => this.dataset[`group${g[0].toUpperCase()}${g.slice(1)}`] || '';
      const optLabel = (token) => this.optButtons.find((b) => b.dataset.yfbOpt === token)?.querySelector('.yfb__opt-name')?.textContent.trim() || token;
      const colon = colonForLang();
      for (const group of FACET_GROUPS) {
        for (const value of this.state.facets[group] || []) {
          const token = `${group}:${value}`;
          tags.push({ text: `${groupName(group)}${colon}${optLabel(token)}`, remove: () => this.toggleFacet(token) });
        }
      }
      if (this.state.beginner) {
        const beginnerLabel = this.optButtons.find((b) => b.dataset.yfbOpt === 'beginner:yes')?.querySelector('.yfb__opt-name')?.textContent.trim()
          || this.dataset.labelBeginner
          || 'beginner:yes';
        tags.push({ text: beginnerLabel, remove: () => this.toggleFacet('beginner:yes') });
      }
      if (this.state.stock) {
        tags.push({ text: this.dataset.labelStock || '', remove: () => this.setState({ ...this.state, stock: false }) });
      }
      if (this.state.price) {
        const priceName = this.priceButtons.find((b) => b.dataset.yfbPrice === this.state.price)?.querySelector('.yfb__opt-name')?.textContent.trim() || this.state.price;
        tags.push({ text: priceName, remove: () => this.setState({ ...this.state, price: '' }) });
      }
      renderActiveTags({
        container: this.activeWrap,
        tags,
        removeLabel: this.dataset.labelRemove || '',
        clearLabel: this.dataset.labelClear || '',
        onClearAll: this.clearAllFilters,
      });
    }

    render() {
      if (this.localNote) this.localNote.hidden = !(this.state.browse === 'favorites' && window.YarnFavorites?.local && window.YarnFavorites?.enabled);
      if (this.state.browse === 'favorites' && !window.YarnFavorites?.enabled) {
        this.hideStates(); this.unavailableState.hidden = false; if (this.toolbar) this.toolbar.hidden = true;
        return;
      }
      if (this.state.browse === 'favorites' && !window.YarnFavorites?.authenticated) {
        this.hideStates(); this.loginState.hidden = false; if (this.toolbar) this.toolbar.hidden = true;
        return;
      }
      this.sortCatalogs();
      const favorites = window.YarnFavorites?.keys() || new Set();
      const matches = { yarn: 0, kit: 0, finished: 0 };
      const counts = { yarn: 0, kit: 0, finished: 0 };
      const groupState = { ...this.state, group: '' };
      const nonYarnTabState = { ...this.state, group: '', facets: emptyFacets(), beginner: false };
      const queryTerms = normalizeText(this.state.q).split(' ').filter(Boolean);
      for (const card of this.cards) {
        const entity = this.entities.get(card);
        const matchedInView = matchesEntity(entity, groupState, favorites, queryTerms);
        const tabState = (entity.group === 'kit' || entity.group === 'finished') ? nonYarnTabState : groupState;
        const matchedForTab = tabState === groupState ? matchedInView : matchesEntity(entity, tabState, favorites, queryTerms);
        if (matchedForTab && entity.group in counts) counts[entity.group] += 1;
        const inView = matchedInView && (!this.state.group || entity.group === this.state.group);
        const previewed = !(entity.group === 'yarn' && !this.state.group && matches.yarn >= YARN_PREVIEW);
        const nextHidden = !(inView && previewed);
        if (card.hidden !== nextHidden) card.hidden = nextHidden;
        if (inView && entity.group in matches) matches[entity.group] += 1;
      }
      for (const group of GROUPS) {
        const section = this.querySelector(`[data-search-group="${group}"]`);
        if (section) section.hidden = matches[group] === 0;
        const groupCount = this.querySelector(`[data-search-group-count="${group}"]`);
        if (groupCount) groupCount.textContent = matches[group] > 0 ? `(${matches[group]})` : '';
      }
      this.updateTabCounts(counts);
      this.updateFilterUI(favorites, queryTerms);
      const total = matches.yarn + matches.kit + matches.finished;
      const filtered = hasFacetFilters(this.state);
      const noResults = total === 0;
      this.results.hidden = noResults;
      const showsYarn = !this.state.group || this.state.group === 'yarn';
      if (this.showAll) {
        this.showAll.hidden = !(showsYarn && !this.state.group && counts.yarn > YARN_PREVIEW);
        this.showAll.textContent = fill(this.showAll.dataset.template, { count: counts.yarn });
      }
      const category = showsYarn && this.state.browse !== 'favorites' ? categoryForQuery(this.state.q, this.categories) : null;
      if (this.categoryLink) {
        this.categoryLink.hidden = !category;
        if (category) {
          this.categoryLink.href = category.href;
          const labelTarget = this.categoryLink.querySelector('[data-search-category-label]') || this.categoryLink;
          renderTemplate(labelTarget, this.categoryLink.dataset.template, { name: category.name }, ['name']);
        }
      }
      if (this.yarnAllLink) {
        this.yarnAllLink.hidden = Boolean(category) || this.state.browse === 'favorites';
      }
      if (this.finishedNote) this.finishedNote.hidden = noResults || this.state.browse === 'favorites' || filtered;
      const noFavorites = this.state.browse === 'favorites' && favorites.size === 0;
      this.empty.hidden = !noResults || noFavorites;
      if (this.emptyClear) this.emptyClear.hidden = !filtered;
      this.favoritesEmpty.hidden = !noResults || !noFavorites;
      const showBrowseFallback = noResults && !noFavorites && this.state.browse !== 'favorites' && !filtered;
      this.browsePanel.hidden = !showBrowseFallback;
      if (this.hotRow) this.hotRow.hidden = !showBrowseFallback;
      if (this.toolbar) this.toolbar.hidden = noFavorites;
      if (noResults && !noFavorites && this.emptyTitle) {
        if (this.state.q && !filtered) renderTemplate(this.emptyTitle, this.emptyTitle.dataset.queryTemplate, { query: this.state.q }, ['query']);
        else this.emptyTitle.textContent = this.emptyTitle.dataset.title;
      }
      if (this.countWrap) this.countWrap.hidden = noResults;
      else this.count.hidden = noResults;
      if (!noResults) {
        const shortTpl = this.count.dataset.shortTemplate;
        if (shortTpl) this.count.textContent = fill(shortTpl, { count: total });
        else if (this.state.q) renderTemplate(this.count, this.count.dataset.template, { count: total, query: this.state.q }, ['query']);
        else this.count.textContent = '';
      }
      window.YarnFavorites?.render();
    }
  }

  if (typeof customElements !== 'undefined' && !customElements.get('yarn-discovery-search')) customElements.define('yarn-discovery-search', YarnDiscoverySearch);
  if (typeof module !== 'undefined' && module.exports) module.exports = { GROUPS, YARN_PREVIEW, normalizeText, stateFromSearch, queryState, urlWithState, hasFacetFilters, entityKey, matchesEntity, compareEntities, categoryForQuery, paginationUrl, fill, templateParts, YarnDiscoverySearch };
})();

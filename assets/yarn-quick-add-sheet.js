// Lazy-loaded Quick-Add sheet (<dialog id="YarnQuickAddDialog">) for multi-variant products and multi-colorway kits.
// Loaded on demand by assets/yarn-card-actions.js on first Quick-Add click so initial page loads stay lean.
(function () {
  const core = (typeof window !== 'undefined' && window.__YarnCardActionsCore) || {};
  const {
    rootBase = () => '/',
    formatMoney = (c) => String(c || 0),
    formatQtyActionLabel = (_t, _ti, fb) => fb || '',
    optimizeThumbUrl = (s) => s || '',
    checkKitStock = async () => null,
    postCartAdd = async () => ({}),
    renderCart = () => null,
    refreshCartDrawerAsync = () => {},
    nextCartRenderVersion = () => 1,
    markButtonAdded = () => {},
    parseJsonSafe = (raw) => { try { const p = JSON.parse(raw || '[]'); return Array.isArray(p) ? p : []; } catch { return []; } },
  } = core;

  const productCache = new Map();

  // ---- Shared Quick-Add Sheet (<dialog id="YarnQuickAddDialog">) ----
  // Keep fold thresholds aligned with snippets/product-variant-picker.liquid (guarded by tests/audit-quick-add.test.cjs).
  const SWATCH_FOLD_LIMIT = 20;
  const SWATCH_FOLD_OOS_LIMIT = 10;

  const quickAdd = {
    trigger: null,
    controller: null,
    mode: null,
    product: null,
    selectedOptions: [],
    selectedVariant: null,
    qty: 1,
    kitHandle: '',
    kitTitle: '',
    kitPropLabel: '',
    colorways: [],
    selectedCwIndex: 0,
    submitting: false,
    uncertain: false,
    submitSeq: 0,
    renderedKey: '',
    productRefs: null,
    kitRefs: null,
  };

  function qaEls() {
    const dialog = document.getElementById('YarnQuickAddDialog');
    if (!dialog) return null;
    return {
      dialog,
      thumb: dialog.querySelector('[data-qa-thumb]'),
      title: dialog.querySelector('[data-qa-title]'),
      price: dialog.querySelector('[data-qa-price]'),
      was: dialog.querySelector('[data-qa-was]'),
      body: dialog.querySelector('[data-qa-body]'),
      note: dialog.querySelector('[data-qa-note]'),
      error: dialog.querySelector('[data-qa-error]'),
      qtyWrap: dialog.querySelector('[data-qa-qty]'),
      qtyDec: dialog.querySelector('[data-qa-qty-dec]'),
      qtyInput: dialog.querySelector('[data-qa-qty-input]'),
      qtyInc: dialog.querySelector('[data-qa-qty-inc]'),
      submit: dialog.querySelector('[data-qa-submit]'),
      submitLabel: dialog.querySelector('[data-qa-submit-label]'),
      submitTotal: dialog.querySelector('[data-qa-submit-total]'),
      details: dialog.querySelector('[data-qa-details]'),
      caretTpl: dialog.querySelector('[data-qa-caret-tpl]'),
    };
  }

  function qaSetError(els, msg) {
    if (!els?.error) return;
    els.error.textContent = msg || '';
    els.error.hidden = !msg;
  }

  function variantMaxQty(variant) {
    const raw = Number(variant?.max_qty);
    return Number.isFinite(raw) && raw >= 1 ? Math.min(99, Math.floor(raw)) : 99;
  }

  function qaSyncStepper(els, { visible, disabled, title = '', maxQty = 99 }) {
    if (!els?.qtyWrap) return;
    els.qtyWrap.hidden = !visible;
    if (!visible) {
      els.qtyWrap.inert = false;
      if (els.qtyDec) els.qtyDec.disabled = true;
      if (els.qtyInc) els.qtyInc.disabled = true;
      if (els.qtyInput) els.qtyInput.disabled = true;
      return;
    }
    const max = Math.min(99, Math.max(1, Math.floor(Number(maxQty) || 99)));
    if (quickAdd.qty > max) quickAdd.qty = max;
    const locked = Boolean(disabled || quickAdd.submitting);
    els.qtyWrap.inert = Boolean(quickAdd.submitting);
    if (els.qtyDec) {
      els.qtyDec.setAttribute('aria-label', formatQtyActionLabel(els.dialog.dataset.qtyDec, title, '-'));
      els.qtyDec.disabled = locked || quickAdd.qty <= 1;
    }
    if (els.qtyInc) {
      els.qtyInc.setAttribute('aria-label', formatQtyActionLabel(els.dialog.dataset.qtyInc, title, '+'));
      els.qtyInc.disabled = locked || quickAdd.qty >= max;
    }
    if (els.qtyInput) {
      els.qtyInput.max = String(max);
      els.qtyInput.disabled = locked;
      if (els.qtyInput.value !== String(quickAdd.qty)) els.qtyInput.value = String(quickAdd.qty);
    }
  }

  function qaSetSubmitText(els, label, total = '') {
    if (!els?.submitLabel) return;
    if (els.submitTotal) {
      els.submitLabel.textContent = label || '';
      els.submitTotal.textContent = total ? `· ${total}` : '';
      els.submitTotal.hidden = !total;
    } else {
      els.submitLabel.textContent = total ? `${label} · ${total}` : (label || '');
    }
  }

  function qaClose() {
    const els = qaEls();
    quickAdd.submitSeq += 1;
    quickAdd.controller?.abort();
    quickAdd.controller = null;
    quickAdd.submitting = false;
    quickAdd.uncertain = false;
    quickAdd.renderedKey = '';
    quickAdd.productRefs = null;
    quickAdd.kitRefs = null;
    if (els?.body) els.body.inert = false;
    if (els?.qtyWrap) els.qtyWrap.inert = false;
    if (els?.dialog.open) els.dialog.close();
  }

  function qaSetThumb(els, src, alt) {
    if (!els?.thumb) return;
    if (!src) {
      els.thumb.innerHTML = '';
      els.thumb.hidden = true;
      return;
    }
    let img = els.thumb.querySelector('img');
    if (!img) {
      img = document.createElement('img');
      img.width = 80;
      img.height = 80;
      img.loading = 'eager';
      img.decoding = 'async';
      els.thumb.appendChild(img);
    }
    img.src = optimizeThumbUrl(src, 240);
    img.alt = alt || '';
    els.thumb.hidden = false;
  }

  function qaOpenDialog(els, { title, url, image, price, was, showQty = false }) {
    quickAdd.uncertain = false;
    quickAdd.renderedKey = '';
    quickAdd.productRefs = null;
    quickAdd.kitRefs = null;
    if (els.body) {
      els.body.inert = false;
      els.body.scrollTop = 0;
    }
    if (els.title) els.title.textContent = title || '';
    if (els.details) {
      els.details.href = url || '#';
      els.details.hidden = !url;
    }
    qaSetThumb(els, image, title);
    if (els.price) els.price.textContent = price || '';
    if (els.was) {
      els.was.textContent = was || '';
      els.was.hidden = !was;
    }
    if (els.note) { els.note.textContent = ''; els.note.hidden = true; }
    qaSetError(els, '');
    qaSyncStepper(els, { visible: showQty, disabled: true, title });
    qaSetSubmitText(els, els.dialog.dataset.addLabel || '');
    if (els.submit) els.submit.disabled = true;
    if (!els.dialog.open) {
      els.dialog._yarnSkipHistory = false;
      els.dialog.showModal();
      window.YarnScrollLock?.lock('quick-add');
      window.YarnOverlayHistory?.push(els.dialog, () => {
        if (els.dialog.open) {
          els.dialog._yarnSkipHistory = true;
          els.dialog.close();
        }
      });
    }
  }

  function resolveVariant(product, options) {
    return (product.variants || []).find((v) =>
      options.every((val, idx) => v[`option${idx + 1}`] === val)
    ) || null;
  }

  function isOptionValueAvailable(product, optIndex, value, currentOptions) {
    return (product.variants || []).some((v) => {
      if (!v.available) return false;
      if (v[`option${optIndex + 1}`] !== value) return false;
      for (let i = 0; i < optIndex; i++) {
        if (currentOptions[i] && v[`option${i + 1}`] !== currentOptions[i]) return false;
      }
      return true;
    });
  }

  function isOptionValueAnyAvailable(product, optIndex, value) {
    return (product.variants || []).some((v) => v.available && v[`option${optIndex + 1}`] === value);
  }

  function findOptionVariantImage(product, optIndex, value) {
    const variants = product.variants || [];
    const match = variants.find((v) => v[`option${optIndex + 1}`] === value && v.featured_image?.src);
    return match?.featured_image?.src || '';
  }

  function parseQuickAddSectionHtml(html) {
    if (!html || typeof html !== 'string' || typeof DOMParser !== 'function') return null;
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const jsonEl = doc.querySelector('[data-qa-product-json]');
    if (!jsonEl || !jsonEl.textContent) return null;
    let data;
    try {
      data = JSON.parse(jsonEl.textContent);
    } catch {
      return null;
    }
    if (!data || !Array.isArray(data.variants)) return null;
    const metaByPos = new Map();
    doc.querySelectorAll('[data-qa-opt-meta]').forEach((el) => {
      const pos = Number(el.getAttribute('data-qa-opt-meta') || 0);
      if (!pos) return;
      metaByPos.set(pos, {
        label: el.getAttribute('data-opt-label') || '',
        expandLabel: el.getAttribute('data-expand-label') || '',
        collapseLabel: el.getAttribute('data-collapse-label') || '',
        oosLabel: el.getAttribute('data-oos-label') || '',
      });
    });
    const options = Array.isArray(data.options)
      ? data.options.map((opt, idx) => {
        const meta = metaByPos.get(Number(opt.position || idx + 1)) || {};
        return {
          ...opt,
          name: meta.label || opt.raw_name || opt.name || '',
          expandLabel: meta.expandLabel || '',
          collapseLabel: meta.collapseLabel || '',
          oosLabel: meta.oosLabel || '',
        };
      })
      : [];
    return { ...data, options, _qaRich: true };
  }

  async function fetchQuickAddProduct(handle, signal) {
    const encoded = encodeURIComponent(handle);
    const sectionUrl = `${rootBase()}products/${encoded}?section_id=yarn-quick-add-data`;
    const sectionRes = await fetch(sectionUrl, {
      headers: { Accept: 'text/html' },
      signal,
    });
    let allowFallback = false;
    if (sectionRes.ok) {
      if (typeof sectionRes.text === 'function') {
        const parsed = parseQuickAddSectionHtml(await sectionRes.text());
        if (parsed) return parsed;
      }
      allowFallback = true;
    } else if (sectionRes.status === 404) {
      allowFallback = true;
    }
    if (!allowFallback) throw new Error('load_failed');

    const jsRes = await fetch(`${rootBase()}products/${encoded}.js`, {
      headers: { Accept: 'application/json' },
      signal,
    });
    if (!jsRes.ok) throw new Error('load_failed');
    const product = await jsRes.json();
    return { ...product, _qaRich: false };
  }

  function qaCreateCaret(els, extraClass) {
    const wrap = document.createElement('span');
    wrap.className = `svg-wrapper ${extraClass}`;
    wrap.setAttribute('aria-hidden', 'true');
    if (els.caretTpl && els.caretTpl.innerHTML) {
      wrap.innerHTML = els.caretTpl.innerHTML;
    } else {
      wrap.innerHTML = '<svg viewBox="0 0 10 6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M1 1l4 4 4-4"/></svg>';
    }
    return wrap;
  }

  function scrollBodyToEl(body, targetEl, stickyLabel) {
    if (!body || !targetEl || typeof body.getBoundingClientRect !== 'function' || typeof targetEl.getBoundingClientRect !== 'function') return;
    const bodyRect = body.getBoundingClientRect();
    const targetRect = targetEl.getBoundingClientRect();
    if (!bodyRect || !targetRect) return;
    const stickyHeight = stickyLabel && typeof stickyLabel.getBoundingClientRect === 'function'
      ? (stickyLabel.getBoundingClientRect().height || 0)
      : 0;
    const relTop = targetRect.top - bodyRect.top + body.scrollTop;
    const nextTop = Math.max(0, relTop - stickyHeight - 8);
    if (targetRect.top < bodyRect.top + stickyHeight || targetRect.bottom > bodyRect.bottom) {
      body.scrollTop = nextTop;
    }
  }

  function buildQuickAddProductDom(els, product) {
    els.body.innerHTML = '';
    const optionColon = els.dialog.dataset.optionColon ?? ': ';
    const unavailSrText = els.dialog.dataset.variantUnavailableLabel || els.dialog.dataset.soldOutLabel || '';
    const options = Array.isArray(product.options) ? product.options : [];
    const isRich = Boolean(product._qaRich);
    const optionGroups = [];
    let initialScrollTarget = null;

    options.forEach((opt, optIdx) => {
      const optName = typeof opt === 'string' ? opt : (opt.name || opt.raw_name || '');
      const rawValues = Array.isArray(opt.values)
        ? opt.values
        : [...new Set((product.variants || []).map((v) => v[`option${optIdx + 1}`]).filter(Boolean))];
      const values = rawValues.map((item) => (typeof item === 'string' ? { value: item } : item));
      if ((isRich && opt.hide_single) || values.length <= 1) return;

      const otherOptionsSingle = options.every((other, i) => {
        if (i === optIdx) return true;
        const otherVals = Array.isArray(other.values)
          ? other.values
          : [...new Set((product.variants || []).map((v) => v[`option${i + 1}`]).filter(Boolean))];
        return otherVals.length <= 1;
      });
      const isColor = isRich && Boolean(opt.is_color);
      const isSwatch = isRich && opt.picker_type === 'swatch';

      let colorGroupMode = 'none';
      let availValues = values;
      let oosValues = [];
      if (isRich && isColor && otherOptionsSingle) {
        availValues = [];
        oosValues = [];
        values.forEach((item) => {
          if (isOptionValueAnyAvailable(product, optIdx, item.value)) {
            availValues.push(item);
          } else {
            oosValues.push(item);
          }
        });
        if (availValues.length > 0 && oosValues.length > 0) {
          colorGroupMode = 'split';
        } else if (availValues.length === 0 && oosValues.length > 0) {
          colorGroupMode = 'all_unavailable';
        }
      }

      let foldLimit = 0;
      if (isRich && isColor && opt.expandLabel) {
        if (colorGroupMode === 'all_unavailable' && oosValues.length > SWATCH_FOLD_OOS_LIMIT) {
          foldLimit = SWATCH_FOLD_OOS_LIMIT;
        } else if (colorGroupMode === 'split' && availValues.length > SWATCH_FOLD_LIMIT) {
          foldLimit = SWATCH_FOLD_LIMIT;
        } else if (colorGroupMode === 'none' && values.length > SWATCH_FOLD_LIMIT) {
          foldLimit = SWATCH_FOLD_LIMIT;
        }
      }

      const mainValues = colorGroupMode === 'split' ? availValues : values;
      const initialVal = quickAdd.selectedOptions[optIdx] || '';
      const initialMainIdx = mainValues.findIndex((item) => item.value === initialVal);
      const selectedBeyondLimit = foldLimit > 0 && initialMainIdx >= foldLimit;
      const selectedIsOos = colorGroupMode === 'split' && oosValues.some((item) => item.value === initialVal);

      const group = document.createElement('fieldset');
      group.className = 'yx-quick-add__group';
      if (colorGroupMode === 'split') group.classList.add('yx-quick-add__group--split');
      if (colorGroupMode === 'all_unavailable') group.classList.add('yx-quick-add__group--all-out');

      const legend = document.createElement('legend');
      legend.className = 'visually-hidden';
      legend.textContent = optName;

      const label = document.createElement('p');
      label.className = 'yx-quick-add__label';
      label.setAttribute('aria-hidden', 'true');
      const nameSpan = document.createElement('span');
      nameSpan.textContent = `${optName}${optionColon}`;
      const valStrong = document.createElement('strong');
      label.append(nameSpan, valStrong);

      const listContainer = document.createElement('div');
      listContainer.className = isSwatch ? 'yx-quick-add__swatches' : 'yx-quick-add__pills';

      const radioName = `yx-qa-opt-${optIdx}`;
      const itemRefs = [];
      let itemSeq = 0;

      const makeOptionControl = (item, inOosGroup) => {
        const val = item.value;
        const inputId = `YarnQaOpt-${optIdx}-${itemSeq++}`;
        const input = document.createElement('input');
        input.type = 'radio';
        input.className = 'yx-quick-add__radio';
        input.id = inputId;
        input.name = radioName;
        input.value = val;

        const lbl = document.createElement('label');
        lbl.setAttribute('for', inputId);
        lbl.setAttribute('title', val);

        if (isSwatch) {
          lbl.className = 'yx-quick-add__swatch-label';
          const circle = document.createElement('span');
          circle.className = 'yx-quick-add__swatch-circle';
          const swatch = document.createElement('span');
          if (item.swatch_bg) {
            swatch.className = 'swatch';
            if (swatch.style?.setProperty) {
              swatch.style.setProperty('--swatch--background', item.swatch_bg);
              if (item.swatch_focal_point) {
                swatch.style.setProperty('--swatch-focal-point', item.swatch_focal_point);
              }
            }
          } else {
            swatch.className = 'swatch swatch--unavailable';
          }
          circle.appendChild(swatch);
          const valueText = document.createElement('span');
          valueText.className = 'yx-quick-add__swatch-value';
          valueText.textContent = val;
          lbl.append(circle, valueText);
        } else {
          lbl.className = 'yx-quick-add__pill';
          if (isRich) {
            const vImg = findOptionVariantImage(product, optIdx, val);
            if (vImg) {
              lbl.classList.add('yx-quick-add__pill--photo');
              const photoWrap = document.createElement('span');
              photoWrap.className = 'yx-quick-add__pill-photo';
              photoWrap.setAttribute('aria-hidden', 'true');
              const photoImg = document.createElement('img');
              photoImg.src = optimizeThumbUrl(vImg, 56);
              photoImg.width = 28;
              photoImg.height = 28;
              photoImg.loading = 'lazy';
              photoImg.decoding = 'async';
              photoImg.alt = '';
              photoWrap.appendChild(photoImg);
              lbl.appendChild(photoWrap);
            }
          }
          const textSpan = document.createElement('span');
          textSpan.textContent = val;
          lbl.appendChild(textSpan);
        }

        const unavailSpan = document.createElement('span');
        unavailSpan.className = 'visually-hidden';
        unavailSpan.textContent = unavailSrText;
        unavailSpan.hidden = true;
        lbl.appendChild(unavailSpan);

        input.addEventListener('change', () => {
          if (quickAdd.submitting) {
            renderQuickAddProduct(els);
            return;
          }
          quickAdd.selectedOptions[optIdx] = val;
          if (!otherOptionsSingle) {
            const exact = resolveVariant(product, quickAdd.selectedOptions);
            if (!exact || !exact.available) {
              const fallback = (product.variants || []).find((v) =>
                v.available && v[`option${optIdx + 1}`] === val
              );
              if (fallback) {
                quickAdd.selectedOptions = options.map((_, i) => fallback[`option${i + 1}`]);
              }
            }
          }
          if (!quickAdd.uncertain) qaSetError(els, '');
          renderQuickAddProduct(els);
        });

        itemRefs.push({ input, label: lbl, unavailSpan, val, inOosGroup });
        if ((selectedBeyondLimit || selectedIsOos) && val === initialVal && !initialScrollTarget) {
          initialScrollTarget = { targetEl: lbl, stickyLabel: label };
        }
        return [input, lbl];
      };

      if (foldLimit > 0) {
        mainValues.slice(0, foldLimit).forEach((item) => {
          listContainer.append(...makeOptionControl(item, false));
        });
        const extra = document.createElement('div');
        extra.className = 'yx-quick-add__swatches-extra';
        extra.id = `YarnQaSwatchesExtra-${optIdx}`;
        extra.hidden = !selectedBeyondLimit;
        mainValues.slice(foldLimit).forEach((item) => {
          extra.append(...makeOptionControl(item, false));
        });
        listContainer.appendChild(extra);

        const toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.className = 'yx-quick-add__swatches-toggle';
        toggle.setAttribute('aria-expanded', String(selectedBeyondLimit));
        toggle.setAttribute('aria-controls', extra.id);
        toggle.setAttribute('data-qa-swatch-toggle', '');

        const moreSpan = document.createElement('span');
        moreSpan.setAttribute('data-swatch-more', '');
        moreSpan.textContent = opt.expandLabel;
        moreSpan.hidden = selectedBeyondLimit;

        const lessSpan = document.createElement('span');
        lessSpan.setAttribute('data-swatch-less', '');
        lessSpan.textContent = opt.collapseLabel || '';
        lessSpan.hidden = !selectedBeyondLimit;

        toggle.append(moreSpan, lessSpan, qaCreateCaret(els, 'yx-quick-add__swatches-caret'));
        toggle.addEventListener('click', () => {
          if (quickAdd.submitting) return;
          const nextExpanded = extra.hidden;
          extra.hidden = !nextExpanded;
          toggle.setAttribute('aria-expanded', String(nextExpanded));
          moreSpan.hidden = nextExpanded;
          lessSpan.hidden = !nextExpanded;
          if (!nextExpanded) {
            scrollBodyToEl(els.body, toggle, label);
          }
        });
        listContainer.appendChild(toggle);
      } else {
        mainValues.forEach((item) => {
          listContainer.append(...makeOptionControl(item, false));
        });
      }

      group.append(legend, label, listContainer);

      if (colorGroupMode === 'split' && oosValues.length > 0 && opt.oosLabel) {
        const oosDetails = document.createElement('details');
        oosDetails.className = 'yx-quick-add__oos';
        oosDetails.setAttribute('data-qa-oos-group', '');
        if (selectedIsOos) oosDetails.open = true;

        const summary = document.createElement('summary');
        summary.className = 'yx-quick-add__oos-summary';
        const titleSpan = document.createElement('span');
        titleSpan.className = 'yx-quick-add__oos-title';
        titleSpan.textContent = opt.oosLabel;
        summary.append(titleSpan, qaCreateCaret(els, 'yx-quick-add__oos-caret'));

        const oosList = document.createElement('div');
        oosList.className = isSwatch ? 'yx-quick-add__oos-list' : 'yx-quick-add__oos-list yx-quick-add__oos-list--pills';
        oosValues.forEach((item) => {
          oosList.append(...makeOptionControl(item, true));
        });

        oosDetails.append(summary, oosList);
        group.appendChild(oosDetails);
      }

      els.body.appendChild(group);
      optionGroups.push({ optIdx, valStrong, itemRefs, otherOptionsSingle, isRich });
    });

    return { optionGroups, initialScrollTarget };
  }

  function renderQuickAddProduct(els) {
    const product = quickAdd.product;
    if (!product) return;
    const fmt = els.dialog.dataset.moneyFormat;
    const variant = resolveVariant(product, quickAdd.selectedOptions);
    quickAdd.selectedVariant = variant;

    const vImg = variant?.featured_image?.src || product.featured_image || '';
    if (vImg) qaSetThumb(els, vImg, product.title || '');

    const displayPrice = variant ? variant.price : product.price;
    const displayCompare = variant ? variant.compare_at_price : product.compare_at_price;
    const isPriced = Number(displayPrice) > 0;
    if (els.price) {
      els.price.textContent = isPriced ? formatMoney(displayPrice, fmt) : (els.dialog.dataset.notOnSaleLabel || '');
    }
    if (els.was) {
      if (isPriced && displayCompare && displayCompare > displayPrice) {
        els.was.textContent = formatMoney(displayCompare, fmt);
        els.was.hidden = false;
      } else {
        els.was.hidden = true;
      }
    }

    const key = `product:${product.id || product.handle || ''}`;
    let justBuilt = false;
    if (quickAdd.renderedKey !== key || !quickAdd.productRefs) {
      quickAdd.renderedKey = key;
      quickAdd.kitRefs = null;
      quickAdd.productRefs = buildQuickAddProductDom(els, product);
      justBuilt = true;
    }

    const { optionGroups, initialScrollTarget } = quickAdd.productRefs;
    optionGroups.forEach(({ optIdx, valStrong, itemRefs, otherOptionsSingle, isRich }) => {
      valStrong.textContent = quickAdd.selectedOptions[optIdx] || '';
      itemRefs.forEach(({ input, label, unavailSpan, val }) => {
        const isSelected = quickAdd.selectedOptions[optIdx] === val;
        input.checked = isSelected;
        const available = isOptionValueAvailable(product, optIdx, val, quickAdd.selectedOptions);
        const allowOosClick = isRich;
        input.disabled = allowOosClick ? false : !available;
        label.classList.toggle('is-unavailable', !available && otherOptionsSingle);
        label.classList.toggle('is-combo-unavailable', !available && !otherOptionsSingle);
        if (unavailSpan) unavailSpan.hidden = available;
      });
    });

    if (justBuilt && initialScrollTarget) {
      requestAnimationFrame(() => {
        scrollBodyToEl(els.body, initialScrollTarget.targetEl, initialScrollTarget.stickyLabel);
      });
    }

    const variantPriced = Boolean(variant && Number(variant.price) > 0);
    const canBuy = Boolean(variant && variant.available && variantPriced);
    const productTitle = (product.title || els.title?.textContent || '').trim();
    qaSyncStepper(els, { visible: true, disabled: !canBuy, title: productTitle, maxQty: variantMaxQty(variant) });

    els.submit.disabled = !canBuy || quickAdd.submitting || quickAdd.uncertain;
    if (canBuy) {
      const total = formatMoney(variant.price * quickAdd.qty, fmt);
      qaSetSubmitText(els, els.dialog.dataset.addLabel || '', total);
    } else if (variant && variant.available && !variantPriced) {
      qaSetSubmitText(els, els.dialog.dataset.notOnSaleLabel || els.dialog.dataset.soldOutLabel || '');
    } else {
      qaSetSubmitText(els, els.dialog.dataset.soldOutLabel || '');
    }
  }

  async function openProductQuickAdd(trigger) {
    const els = qaEls();
    const handle = trigger.dataset.cardQuickAdd;
    if (!els || !handle) {
      if (trigger.href) window.location.assign(trigger.href);
      return;
    }
    quickAdd.trigger = trigger;
    quickAdd.mode = 'product';
    quickAdd.qty = 1;
    quickAdd.product = null;
    quickAdd.selectedVariant = null;
    quickAdd.controller?.abort();
    quickAdd.controller = new AbortController();

    qaOpenDialog(els, {
      title: trigger.dataset.quickTitle || '',
      url: trigger.dataset.quickUrl || trigger.href || '',
      image: trigger.dataset.quickImage || '',
      price: trigger.dataset.quickPrice || '',
      was: trigger.dataset.quickWas || '',
      showQty: true,
    });

    const loading = document.createElement('div');
    loading.className = 'yx-quick-add__loading';
    loading.setAttribute('role', 'status');
    loading.innerHTML =
      '<div class="yx-quick-add__skeleton" aria-hidden="true">' +
        '<span class="yx-quick-add__skel-line"></span>' +
        '<div class="yx-quick-add__skel-pills">' +
          '<span class="yx-quick-add__skel-swatch"></span>' +
          '<span class="yx-quick-add__skel-swatch"></span>' +
          '<span class="yx-quick-add__skel-swatch"></span>' +
          '<span class="yx-quick-add__skel-swatch"></span>' +
          '<span class="yx-quick-add__skel-swatch"></span>' +
          '<span class="yx-quick-add__skel-swatch"></span>' +
        '</div>' +
      '</div>';
    const loadingText = document.createElement('p');
    loadingText.className = 'yx-quick-add__loading-text';
    loadingText.textContent = els.dialog.dataset.loadingLabel || '';
    loading.appendChild(loadingText);
    els.body.innerHTML = '';
    els.body.appendChild(loading);

    try {
      let product = productCache.get(handle);
      if (!product) {
        product = await fetchQuickAddProduct(handle, quickAdd.controller.signal);
        productCache.set(handle, product);
      }
      if (!els.dialog.open || quickAdd.trigger !== trigger) return;
      // shortcut: >250 variants exceed Liquid's product.variants window; redirect to PDP for full catalog.
      if (product.variants_overflow) {
        const fallbackUrl = trigger.dataset.quickUrl || trigger.href;
        qaClose();
        if (fallbackUrl) window.location.assign(fallbackUrl);
        return;
      }
      quickAdd.product = product;
      const targetId = Number(trigger.dataset.quickVariant || 0);
      const isPurchasable = (v) => Boolean(v && v.available && Number(v.price) > 0);
      const initial =
        (targetId && (product.variants || []).find((v) => v.id === targetId && isPurchasable(v))) ||
        (targetId && (product.variants || []).find((v) => v.id === targetId)) ||
        (product.variants || []).find((v) => isPurchasable(v)) ||
        (product.variants || []).find((v) => v.available) ||
        product.variants?.[0];
      const optCount = Array.isArray(product.options) ? product.options.length : 1;
      quickAdd.selectedOptions = Array.from({ length: optCount }, (_, i) => initial?.[`option${i + 1}`] || '');
      renderQuickAddProduct(els);
    } catch (error) {
      if (error.name === 'AbortError') return;
      els.body.innerHTML = '';
      qaSyncStepper(els, { visible: false, disabled: true });
      qaSetError(els, els.dialog.dataset.loadErrorLabel || '');
      els.submit.disabled = true;
    }
  }

  function buildQuickAddKitDom(els, cws) {
    els.body.innerHTML = '';
    const optionColon = els.dialog.dataset.optionColon ?? ': ';
    const group = document.createElement('div');
    group.className = 'yx-quick-add__group';
    const label = document.createElement('p');
    label.className = 'yx-quick-add__label';
    const nameSpan = document.createElement('span');
    nameSpan.textContent = `${els.dialog.dataset.kitChooseLabel || ''}${optionColon}`;
    const valStrong = document.createElement('strong');
    label.append(nameSpan, valStrong);

    const list = document.createElement('div');
    list.className = 'yx-quick-add__cw-list';
    const buttons = [];
    cws.forEach((cw, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'yx-quick-add__cw';
      if (!cw.ready) btn.disabled = true;

      const imgWrap = document.createElement('span');
      imgWrap.className = 'yx-quick-add__cw-img';
      if (cw.image) {
        const img = document.createElement('img');
        img.src = cw.image;
        img.alt = '';
        img.width = 44;
        img.height = 44;
        imgWrap.appendChild(img);
      }

      const info = document.createElement('span');
      info.className = 'yx-quick-add__cw-info';
      const cwName = document.createElement('span');
      cwName.className = 'yx-quick-add__cw-name';
      cwName.textContent = cw.name || '';
      const cwSub = document.createElement('span');
      cwSub.className = 'yx-quick-add__cw-sub';
      cwSub.textContent = (els.dialog.dataset.kitBallsTemplate || '').replace('__N__', String(cw.balls || 0));
      info.append(cwName, cwSub);

      const price = document.createElement('span');
      price.className = 'yx-quick-add__cw-price';
      price.textContent = cw.ready ? (cw.price || '') : (els.dialog.dataset.kitOosTag || '');

      btn.append(imgWrap, info, price);
      btn.addEventListener('click', () => {
        if (quickAdd.submitting) return;
        quickAdd.selectedCwIndex = idx;
        if (!quickAdd.uncertain) qaSetError(els, '');
        renderQuickAddKit(els);
      });
      list.appendChild(btn);
      buttons.push(btn);
    });

    group.append(label, list);
    els.body.appendChild(group);
    return { valStrong, buttons };
  }

  function renderQuickAddKit(els) {
    const cws = quickAdd.colorways;
    const active = cws[quickAdd.selectedCwIndex] || cws[0];
    if (!active) return;

    if (active.image) qaSetThumb(els, active.image, els.title.textContent || '');
    if (els.price) els.price.textContent = active.price || '';
    if (els.was) els.was.hidden = true;
    if (els.note) {
      els.note.textContent = els.dialog.dataset.kitNote || '';
      els.note.hidden = !els.note.textContent;
    }

    const key = `kit:${quickAdd.kitHandle}`;
    if (quickAdd.renderedKey !== key || !quickAdd.kitRefs) {
      quickAdd.renderedKey = key;
      quickAdd.productRefs = null;
      quickAdd.kitRefs = buildQuickAddKitDom(els, cws);
    }

    quickAdd.kitRefs.valStrong.textContent = active.name || '';
    quickAdd.kitRefs.buttons.forEach((btn, idx) => {
      btn.setAttribute('aria-pressed', String(idx === quickAdd.selectedCwIndex));
    });

    const canBuy = Boolean(active.ready && Array.isArray(active.items) && active.items.length);
    qaSyncStepper(els, { visible: false, disabled: true });
    els.submit.disabled = !canBuy || quickAdd.submitting || quickAdd.uncertain;
    if (canBuy) {
      const base = (els.dialog.dataset.kitAddTemplate || els.dialog.dataset.addLabel || '').replace('__N__', String(active.balls || 0));
      qaSetSubmitText(els, base, active.price || '');
    } else {
      qaSetSubmitText(els, els.dialog.dataset.soldOutLabel || '');
    }
  }

  function openKitQuickAdd(trigger) {
    const els = qaEls();
    const colorways = parseJsonSafe(trigger.dataset.kitColorways);
    if (!els || !colorways.length) {
      if (trigger.href) window.location.assign(trigger.href);
      return;
    }
    quickAdd.trigger = trigger;
    quickAdd.mode = 'kit';
    quickAdd.kitHandle = trigger.dataset.kitHandle || '';
    quickAdd.kitTitle = (trigger.dataset.quickTitle || '').trim();
    quickAdd.kitPropLabel = (trigger.dataset.kitPropLabel || '').trim();
    quickAdd.colorways = colorways;
    const firstReady = colorways.findIndex((c) => c.ready);
    quickAdd.selectedCwIndex = firstReady >= 0 ? firstReady : 0;

    qaOpenDialog(els, {
      title: trigger.dataset.quickTitle || '',
      url: trigger.dataset.quickUrl || trigger.href || '',
      image: trigger.dataset.quickImage || '',
      price: trigger.dataset.quickPrice || '',
      was: '',
      showQty: false,
    });
    renderQuickAddKit(els);
  }

  async function submitQuickAdd() {
    const els = qaEls();
    if (!els || quickAdd.submitting) return;
    quickAdd.submitting = true;
    const seq = ++quickAdd.submitSeq;
    const triggerSnapshot = quickAdd.trigger;
    els.submit.disabled = true;
    if (els.body) els.body.inert = true;
    if (els.qtyWrap) els.qtyWrap.inert = true;
    if (els.qtyDec) els.qtyDec.disabled = true;
    if (els.qtyInc) els.qtyInc.disabled = true;
    if (els.qtyInput) els.qtyInput.disabled = true;
    const prevLabel = els.submitLabel.textContent;
    const prevTotal = els.submitTotal ? els.submitTotal.textContent : '';
    const prevTotalHidden = els.submitTotal ? els.submitTotal.hidden : true;
    qaSetSubmitText(els, els.dialog.dataset.addingLabel || prevLabel);
    qaSetError(els, '');

    let uncertainLocked = false;
    try {
      let data;
      let eventKey = '';
      let addedQty = 1;
      let version;
      if (quickAdd.mode === 'product') {
        const variant = quickAdd.selectedVariant;
        if (!variant || !variant.available || !(Number(variant.price) > 0)) return;
        eventKey = String(variant.id);
        addedQty = quickAdd.qty;
        version = nextCartRenderVersion();
        data = await postCartAdd([{ id: Number(variant.id), quantity: quickAdd.qty }]);
      } else if (quickAdd.mode === 'kit') {
        const cw = quickAdd.colorways[quickAdd.selectedCwIndex];
        if (!cw || !cw.ready || !cw.items?.length) return;
        const limitErr = await checkKitStock(cw.items, els.dialog.dataset.kitLimitTemplate);
        if (seq !== quickAdd.submitSeq) return;
        if (limitErr) {
          qaSetError(els, limitErr);
          return;
        }
        eventKey = quickAdd.kitHandle;
        const itemProperties = {};
        if (quickAdd.kitHandle) {
          itemProperties._kit = quickAdd.kitHandle;
          if (quickAdd.kitPropLabel && quickAdd.kitTitle) itemProperties[quickAdd.kitPropLabel] = quickAdd.kitTitle;
        }
        const items = cw.items.map((item) => ({
          id: Number(item.id),
          quantity: Number(item.quantity),
          properties: itemProperties,
        }));
        addedQty = items.reduce((sum, item) => sum + item.quantity, 0);
        version = nextCartRenderVersion();
        data = await postCartAdd(items);
      }
      if (!data) return;
      if (seq !== quickAdd.submitSeq || !els.dialog.open) {
        // User closed dialog or opened another product while request was in flight: still sync cart header/drawer quietly.
        renderCart(data.sections, version);
        if (!data.sections?.['cart-drawer']) refreshCartDrawerAsync(version);
        return;
      }
      qaClose();
      markButtonAdded(triggerSnapshot, data.sections, version, eventKey, addedQty);
    } catch (error) {
      if (seq !== quickAdd.submitSeq) return;
      uncertainLocked = Boolean(error?.uncertain);
      if (uncertainLocked) quickAdd.uncertain = true;
      qaSetError(els, error.message || els.dialog.dataset.cartErrorLabel || '');
    } finally {
      if (seq === quickAdd.submitSeq) {
        quickAdd.submitting = false;
        if (els.body) els.body.inert = false;
        if (els.qtyWrap) els.qtyWrap.inert = false;
        if (els.dialog.open) {
          if (uncertainLocked) {
            // Outcome uncertain (5xx/timeout/network): keep submit disabled across option clicks to prevent duplicate adds.
            els.submit.disabled = true;
            els.submitLabel.textContent = prevLabel;
            if (els.submitTotal) {
              els.submitTotal.textContent = prevTotal;
              els.submitTotal.hidden = prevTotalHidden;
            }
            if (quickAdd.mode === 'product') {
              const title = (quickAdd.product?.title || els.title?.textContent || '').trim();
              qaSyncStepper(els, { visible: true, disabled: !quickAdd.selectedVariant?.available, title, maxQty: variantMaxQty(quickAdd.selectedVariant) });
            }
          } else if (quickAdd.mode === 'product') {
            renderQuickAddProduct(els);
          } else if (quickAdd.mode === 'kit') {
            renderQuickAddKit(els);
          }
        }
      }
    }
  }

  function bindDialogEvents() {
    const dialog = document.getElementById('YarnQuickAddDialog');
    if (!dialog || dialog.dataset.bound) return;
    dialog.dataset.bound = 'true';
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) qaClose();
      if (event.target.closest?.('[data-qa-close]')) qaClose();
      if (event.target.closest?.('[data-qa-submit]')) submitQuickAdd();
      if (event.target.closest?.('[data-qa-qty-dec]')) {
        if (quickAdd.submitting || quickAdd.mode !== 'product') return;
        quickAdd.qty = Math.max(1, quickAdd.qty - 1);
        renderQuickAddProduct(qaEls());
      }
      if (event.target.closest?.('[data-qa-qty-inc]')) {
        if (quickAdd.submitting || quickAdd.mode !== 'product') return;
        const max = variantMaxQty(quickAdd.selectedVariant);
        quickAdd.qty = Math.min(max, quickAdd.qty + 1);
        renderQuickAddProduct(qaEls());
      }
    });
    dialog.addEventListener('change', (event) => {
      const input = event.target.closest?.('[data-qa-qty-input]');
      if (!input || quickAdd.submitting || quickAdd.mode !== 'product') return;
      const max = variantMaxQty(quickAdd.selectedVariant);
      quickAdd.qty = Math.min(max, Math.max(1, Math.floor(Number(input.value)) || 1));
      renderQuickAddProduct(qaEls());
    });
    dialog.addEventListener('close', () => {
      if (dialog._yarnSkipHistory) {
        dialog._yarnSkipHistory = false;
        window.YarnOverlayHistory?.discard(dialog);
      } else {
        window.YarnOverlayHistory?.pop(dialog);
      }
      window.YarnScrollLock?.unlock('quick-add');
      quickAdd.submitSeq += 1;
      quickAdd.controller?.abort();
      quickAdd.controller = null;
      quickAdd.submitting = false;
      quickAdd.uncertain = false;
      quickAdd.renderedKey = '';
      quickAdd.productRefs = null;
      quickAdd.kitRefs = null;
      const bodyEl = dialog.querySelector('[data-qa-body]');
      if (bodyEl) bodyEl.inert = false;
      const qtyEl = dialog.querySelector('[data-qa-qty]');
      if (qtyEl) qtyEl.inert = false;
      const focusTarget = quickAdd.trigger;
      quickAdd.trigger = null;
      if (focusTarget && document.contains(focusTarget)) {
        focusTarget.focus({ preventScroll: true });
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindDialogEvents, { once: true });
  } else {
    bindDialogEvents();
  }

  function onPageShow() {
    productCache.clear();
    const els = qaEls();
    if (els.dialog) els.dialog._yarnSkipHistory = true;
    qaClose();
  }

  const sheetApi = {
    openProductQuickAdd,
    openKitQuickAdd,
    qaClose,
    bindDialogEvents,
    onPageShow,
    parseQuickAddSectionHtml,
    SWATCH_FOLD_LIMIT,
    SWATCH_FOLD_OOS_LIMIT,
  };

  if (typeof window !== 'undefined') {
    window.__YarnQuickAddSheet = sheetApi;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      parseQuickAddSectionHtml,
      SWATCH_FOLD_LIMIT,
      SWATCH_FOLD_OOS_LIMIT,
    };
  }
})();

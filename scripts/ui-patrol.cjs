#!/usr/bin/env node
// npm run patrol：线上或未发布预览主题的 UI 巡检（第一周只报告，不拦 PR）。
// 复用 scripts/proof.cjs 的参数解析、目标解析、预览主题 ID 校验与噪声过滤；使用 Playwright Chromium
// 模拟 iPhone 14（去掉 defaultBrowserType: webkit）与 1440 桌面，覆盖 5 页关键交互与不变量 A/B/C/D。
//
// 用法：npm run patrol -- [--live | --preview <themeId>] [--base <url>] [--locales ja] [--pages home,collection,search,pdp,cart-drawer] [--viewports iphone,desktop] [--concurrency 2]

const fs = require('node:fs');
const path = require('node:path');
const { execSync } = require('node:child_process');
const proof = require('./proof.cjs');
const config = require('./proof.config.cjs');
const {
  buildDeviceContextOptions,
  detectInfraBlock,
  evaluateImageAspect,
  evaluateInvariantA,
  evaluateIosClipRisk,
  evaluateLightboxImage,
  evaluateLightboxSwipe,
  pruneRunDirectories,
} = require('./proof-invariants.cjs');

const OUT_ROOT = path.join('output', 'patrol');
const MAX_CONCURRENCY = 2;
const KEEP_RUNS = 30;
const ALL_PAGES = ['home', 'collection', 'search', 'pdp', 'cart-drawer'];
const ALL_VIEWPORTS = ['iphone', 'desktop'];

class InfraBlockError extends Error {
  constructor(reason) {
    super(reason);
    this.name = 'InfraBlockError';
  }
}

function resolvePatrolTarget(args, env = process.env) {
  const hasExplicit = Boolean(args.base || env.PROOF_BASE_URL || args.preview !== undefined || env.PROOF_PREVIEW_THEME_ID);
  const useLiveDefault = Boolean(args.live || env.PROOF_LIVE || !hasExplicit);
  const patched = { ...args };
  if (useLiveDefault && !args.base && !env.PROOF_BASE_URL && args.preview === undefined && !env.PROOF_PREVIEW_THEME_ID) {
    patched.live = true;
    patched.base = proof.DEFAULT_PREVIEW_BASE_URL;
  }
  return proof.resolveTarget(patched, env);
}

function pickList(allowed, csv, label) {
  if (!csv) return allowed;
  const items = csv.split(',').map(s => s.trim()).filter(Boolean);
  const unknown = items.filter(item => !allowed.includes(item));
  if (unknown.length) throw new Error(`未知${label}：${unknown.join(', ')}（可选：${allowed.join(', ')}）`);
  return items;
}

function clampConcurrency(raw) {
  if (raw === undefined || raw === null || raw === '') return MAX_CONCURRENCY;
  const n = Number(raw);
  return !Number.isFinite(n) || n < 1 ? 1 : Math.min(MAX_CONCURRENCY, Math.floor(n));
}

function getViewportProfile(playwright, key) {
  if (key === 'iphone') {
    const desc = playwright.devices['iPhone 14'];
    if (!desc) throw new Error('Playwright 缺少 iPhone 14 设备描述符');
    return {
      key: 'iphone',
      isMobile: true,
      viewport: { ...desc.viewport },
      contextOptions: locale => buildDeviceContextOptions(desc, locale.browserLocale),
    };
  }
  if (key === 'desktop') {
    const viewport = { width: 1440, height: 900 };
    return {
      key: 'desktop',
      isMobile: false,
      viewport,
      contextOptions: locale => ({ viewport, deviceScaleFactor: 1, isMobile: false, hasTouch: false, locale: locale.browserLocale }),
    };
  }
  throw new Error(`未知视口：${key}`);
}

async function launchBrowser(playwright, env = process.env) {
  const channel = env.PATROL_BROWSER_CHANNEL || env.PROOF_BROWSER_CHANNEL;
  if (channel) return playwright.chromium.launch({ channel });
  try {
    const bundled = playwright.chromium.executablePath();
    if (bundled && fs.existsSync(bundled)) return playwright.chromium.launch();
  } catch {}
  return playwright.chromium.launch({ channel: 'chrome' });
}

function buildPageUrl(baseUrl, locale, pagePath, previewThemeId) {
  const raw = `${baseUrl}${locale.prefix}${pagePath === '/' && locale.prefix ? '' : pagePath}`;
  return proof.withPreviewTheme(raw, previewThemeId);
}

async function discoverProductPaths(baseUrl, locale, previewThemeId, browser) {
  // 不写死商品名/handle：从毛线集合（必要时扩到全店）动态选第一个有现货/多图商品。
  let yarnProducts = [];
  let allProducts = [];
  for (const [idx, ep] of ['/collections/yarn/products.json?limit=250', '/products.json?limit=250'].entries()) {
    const jsonUrl = proof.withPreviewTheme(`${baseUrl}${ep}`, previewThemeId);
    try {
      const res = await fetch(jsonUrl, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
      const text = await res.text();
      const block = detectInfraBlock({ status: res.status, url: res.url || jsonUrl, bodyText: text.slice(0, 4000) });
      if (block.blocked) throw new InfraBlockError(block.reason);
      if (res.ok) {
        const list = JSON.parse(text).products || [];
        if (idx === 0) yarnProducts = list; else allProducts = list;
        if (idx === 0 && list.some(p => p.variants?.some(v => v.available && Number(v.price) > 0))) break;
      }
    } catch (error) {
      if (error instanceof InfraBlockError) throw error;
    }
  }

  const pool = yarnProducts.length ? yarnProducts : allProducts;
  const cartPool = allProducts.length ? allProducts : yarnProducts;
  const firstAvail = p => (p.variants || []).find(v => v.available && Number(v.price) > 0);
  const defaultAvail = p => Boolean(p.variants?.[0]?.available && Number(p.variants[0].price) > 0);
  const hasLightboxMulti = p => (p.images || []).length >= 2 && (p.images || []).some(i => !i.variant_ids?.length);
  const hasAnyMulti = p => (p.images || []).length >= 2;

  const pdp = pool.find(p => defaultAvail(p) && hasLightboxMulti(p)) || pool.find(hasLightboxMulti)
    || pool.find(p => defaultAvail(p) && hasAnyMulti(p)) || pool.find(hasAnyMulti) || pool[0];
  const availCart = cartPool.find(p => defaultAvail(p) && hasLightboxMulti(p)) || cartPool.find(defaultAvail) || cartPool.find(p => Boolean(firstAvail(p)));
  const cart = availCart || pdp;
  if (pdp && cart) {
    const v = availCart && !defaultAvail(cart) ? firstAvail(cart) : null;
    return {
      pdpPath: `/products/${pdp.handle}`,
      cartPath: v ? `/products/${cart.handle}?variant=${v.id}` : `/products/${cart.handle}`,
      hasAvailableCartProduct: Boolean(availCart),
      catalogProductCount: Math.max(yarnProducts.length, allProducts.length),
    };
  }

  // 兜底：从集合页 DOM 取第一个商品链接
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: locale.browserLocale });
  const page = await context.newPage();
  try {
    const url = buildPageUrl(baseUrl, locale, '/collections/yarn', previewThemeId);
    const res = await page.goto(url, { waitUntil: 'load', timeout: 60000 });
    await checkInfraOnPage(page, res);
    const href = await page.evaluate(() => {
      const a = document.querySelector('.ycb-grid a[href*="/products/"], main a[href*="/products/"]');
      return a ? new URL(a.href).pathname : null;
    });
    if (!href) throw new Error('未能从 /collections/yarn 页面找到可用商品链接');
    const clean = locale.prefix && href.startsWith(locale.prefix) ? href.slice(locale.prefix.length) || '/' : href;
    return { pdpPath: clean, cartPath: clean, hasAvailableCartProduct: false, catalogProductCount: 0 };
  } finally {
    await context.close();
  }
}

async function checkInfraOnPage(page, response) {
  const status = response ? response.status() : 0;
  const title = await page.title().catch(() => '');
  const html = await page.content().catch(() => '');
  const block = detectInfraBlock({ status, url: page.url(), title, bodyText: html.slice(0, 8000) });
  if (block.blocked) throw new InfraBlockError(block.reason);
  return { status, html };
}

async function freezeForDiff(page, hidePreviewBar) {
  await page.evaluate(hideBar => {
    let style = document.getElementById('__patrol_freeze');
    if (!style) { style = document.createElement('style'); style.id = '__patrol_freeze'; document.head.appendChild(style); }
    style.textContent = [
      '*, *::before, *::after { transition: none !important; transition-duration: 0s !important; transition-delay: 0s !important;',
      'animation: none !important; animation-duration: 0s !important; animation-delay: 0s !important; scroll-behavior: auto !important; caret-color: transparent !important; }',
      hideBar ? '#preview-bar-iframe, #PBarNextFrameWrapper, iframe[id*="preview-bar"] { display: none !important; visibility: hidden !important; }' : '',
    ].join('\n');
    for (const v of document.querySelectorAll('video')) { try { v.pause(); } catch {} }
  }, Boolean(hidePreviewBar));
}

async function collectImages(page, rootSelector = null) {
  return page.evaluate(selector => {
    const root = selector ? document.querySelector(selector) : document;
    if (!root) return [];
    const describe = el => {
      const parts = [];
      for (let n = el; n && n !== document.body && parts.length < 3; n = n.parentElement) {
        const cls = typeof n.className === 'string' ? n.className.trim().split(/\s+/).filter(Boolean).slice(0, 2) : [];
        parts.unshift(n.tagName.toLowerCase() + (n.id ? `#${n.id}` : '') + cls.map(c => `.${c}`).join(''));
      }
      return parts.join(' > ');
    };
    const isShown = el => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) !== 0
        && !el.closest('details:not([open]) > :not(summary)');
    };
    return [...root.querySelectorAll('img')].filter(img => img.currentSrc && isShown(img)).map(img => {
      const r = img.getBoundingClientRect();
      const s = getComputedStyle(img);
      const px = k => Number.parseFloat(s[k]) || 0;
      return {
        where: describe(img),
        src: img.currentSrc || img.getAttribute('src') || '',
        complete: img.complete,
        visible: true,
        naturalWidth: img.naturalWidth,
        naturalHeight: img.naturalHeight,
        objectFit: s.objectFit,
        objectPosition: s.objectPosition,
        rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height },
        padding: { top: px('paddingTop'), right: px('paddingRight'), bottom: px('paddingBottom'), left: px('paddingLeft') },
        border: { top: px('borderTopWidth'), right: px('borderRightWidth'), bottom: px('borderBottomWidth'), left: px('borderLeftWidth') },
      };
    });
  }, rootSelector);
}

async function collectPageHealth(page) {
  const layout = await page.evaluate(async () => {
    const step = Math.max(300, window.innerHeight - 100);
    for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise(r => setTimeout(r, 70));
    }
    window.scrollTo(0, 0);
    const visible = () => [...document.images].filter(img => {
      if (!img.currentSrc || img.closest('details:not([open]) > :not(summary)')) return false;
      const r = img.getBoundingClientRect(), s = getComputedStyle(img);
      return r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden';
    });
    for (let w = 0; w < 5000 && visible().some(img => !img.complete); w += 200) await new Promise(r => setTimeout(r, 200));

    const vw = document.documentElement.clientWidth;
    const overflowBy = document.documentElement.scrollWidth - vw;
    const offenders = [];
    if (overflowBy > 1) {
      const clips = el => {
        if (getComputedStyle(el).position === 'fixed') return true;
        for (let n = el.parentElement; n && n !== document.documentElement; n = n.parentElement) {
          const s = getComputedStyle(n);
          if (s.position === 'fixed' || /(hidden|clip|auto|scroll)/.test(s.overflowX)) return true;
        }
        return false;
      };
      for (const el of document.body.querySelectorAll('*')) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.right > vw + 1 && !clips(el)) {
          const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(c => `.${c}`).join('') : '';
          offenders.push(`${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${cls}（右缘 ${Math.round(r.right)}px）`);
        }
        if (offenders.length >= 5) break;
      }
    }
    return { overflowBy: overflowBy > 1 ? overflowBy : 0, offenders };
  });
  const images = await collectImages(page);
  const brokenImages = images.filter(img => img.complete && img.naturalWidth === 0).map(img => img.src).slice(0, 5);
  return { ...layout, brokenImages, images };
}

async function collectPopupSnapshot(locator) {
  return locator.evaluate(el => {
    const desc = n => {
      const cls = typeof n.className === 'string' ? n.className.trim().split(/\s+/).filter(Boolean).slice(0, 2) : [];
      return n.tagName.toLowerCase() + (n.id ? `#${n.id}` : '') + cls.map(c => `.${c}`).join('');
    };
    const isTop = n => {
      try { if (n.matches(':popover-open') || n.matches('dialog:modal')) return true; } catch {}
      return false;
    };
    const r = el.getBoundingClientRect(), s = getComputedStyle(el);
    const ancestors = [];
    for (let n = el.parentElement; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
      const ns = getComputedStyle(n);
      ancestors.push({
        selector: desc(n), inTopLayer: isTop(n), overflow: ns.overflow, overflowX: ns.overflowX, overflowY: ns.overflowY,
        transform: ns.transform, filter: ns.filter, backdropFilter: ns.backdropFilter || ns.webkitBackdropFilter || 'none',
        perspective: ns.perspective, contain: ns.contain, willChange: ns.willChange, clipPath: ns.clipPath,
      });
    }
    return {
      selector: desc(el), position: s.position, inTopLayer: isTop(el),
      rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height },
      ancestors,
    };
  });
}

async function findVisible(page, selectors, timeout = 12000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    for (const sel of selectors) {
      const loc = page.locator(sel);
      for (let i = 0, n = await loc.count(); i < n; i += 1) {
        if (await loc.nth(i).isVisible().catch(() => false)) return loc.nth(i);
      }
    }
    await page.waitForTimeout(150);
  }
  return null;
}

async function clickPopupAndEvaluate(page, trigger, { viewport, hidePreviewBar, waitAfterClick, getPopup }) {
  await trigger.scrollIntoViewIfNeeded();
  await freezeForDiff(page, hidePreviewBar);
  await page.waitForTimeout(120);
  const beforePng = await page.screenshot({ type: 'png' });
  await trigger.click({ timeout: 10000 });
  const domExpanded = await waitAfterClick();
  const { popupLoc, clipLoc } = domExpanded ? getPopup() : { popupLoc: null, clipLoc: null };
  const snap = popupLoc ? await collectPopupSnapshot(popupLoc).catch(() => null) : null;
  const clipSnap = clipLoc ? await collectPopupSnapshot(clipLoc).catch(() => null) : snap;
  const afterPng = await page.screenshot({ type: 'png' });
  const invariantA = evaluateInvariantA({ domExpanded, rect: snap?.rect || clipSnap?.rect, viewport, beforePng, afterPng });
  const dClip = evaluateIosClipRisk(clipSnap);
  const dPopup = clipSnap === snap ? dClip : evaluateIosClipRisk(snap);
  return {
    domExpanded,
    beforePng,
    afterPng,
    invariantA,
    invariantD: dClip.risk ? dClip : dPopup,
  };
}

async function runPageInteraction(page, pageKey, profile, previewThemeId, { hasAvailableCartProduct } = {}) {
  const { viewport, isMobile } = profile;
  const hidePreviewBar = Boolean(previewThemeId);
  const failMissing = async (actionLabel, msg) => ({
    actionLabel,
    invariantA: { status: 'FAIL', reasons: [msg], metrics: {} },
    invariantBExtra: { status: 'PASS', reasons: [], metrics: {} },
    invariantD: { status: 'PASS', risk: false, reasons: [], message: null },
    beforePng: null,
    afterPng: await page.screenshot({ type: 'png' }),
    extraPng: null,
  });

  if (pageKey === 'home') {
    const actionLabel = isMobile ? '手机导航抽屉展开' : '桌面导航下拉展开';
    const trigger = await findVisible(page, isMobile
      ? ['header-drawer summary.header__icon--menu', '#Details-menu-drawer-container > summary']
      : ['nav.header__inline-menu details > summary', 'header details > summary']);
    if (!trigger) return failMissing(actionLabel, '未找到可见的首页导航展开入口');
    const details = trigger.locator('xpath=ancestor::details[1]');
    const res = await clickPopupAndEvaluate(page, trigger, {
      viewport,
      hidePreviewBar,
      waitAfterClick: async () => { await page.waitForTimeout(200); return details.evaluate(el => Boolean(el?.open)).catch(() => false); },
      getPopup: () => ({ popupLoc: isMobile ? page.locator('#menu-drawer').first() : details.locator(':scope > :not(summary)').first() }),
    });
    return { actionLabel, ...res, invariantBExtra: { status: 'PASS', reasons: [], metrics: {} }, extraPng: null };
  }

  if (pageKey === 'collection' || pageKey === 'search') {
    const actionLabel = pageKey === 'collection' ? '系列页粗细筛选下拉展开' : '搜索页筛选下拉展开';
    if (pageKey === 'search') await page.locator('[data-search-toolbar]:not([hidden])').first().waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
    const trigger = await findVisible(page, ['[data-yfb-menu="thick"] > summary', '.yfb__bar > .yfb__filters [data-yfb-menu] > summary', '[data-yfb-menu] > summary'], 15000);
    if (!trigger) return failMissing(actionLabel, '未找到可见的筛选下拉按钮');
    const details = trigger.locator('xpath=ancestor::details[1]');
    const res = await clickPopupAndEvaluate(page, trigger, {
      viewport,
      hidePreviewBar,
      waitAfterClick: async () => { await page.waitForTimeout(200); return details.evaluate(el => Boolean(el?.open)).catch(() => false); },
      getPopup: () => ({ popupLoc: details.locator('.yfb__popover').first() }),
    });
    return { actionLabel, ...res, invariantBExtra: { status: 'PASS', reasons: [], metrics: {} }, extraPng: null };
  }

  if (pageKey === 'pdp') {
    const actionLabel = '商品页灯箱打开与横向翻页';
    // Dawn 的 .product__media-toggle 自身 0x0、靠 ::after 铺满 modal-opener，点击可见的 modal-opener 中心即可触发灯箱。
    const trigger = await findVisible(page, [
      '.product__media-item.is-active modal-opener.product__modal-opener--image',
      '.product__media-item.is-active modal-opener[data-modal^="#ProductModal-"]',
      'modal-opener.product__modal-opener--image',
      'modal-opener[data-modal^="#ProductModal-"]',
    ], 15000);
    if (!trigger) return failMissing(actionLabel, '未找到商品页灯箱打开按钮');
    const modal = page.locator('product-modal[open]').first();
    const res = await clickPopupAndEvaluate(page, trigger, {
      viewport,
      hidePreviewBar,
      waitAfterClick: async () => {
        const ok = await modal.waitFor({ state: 'visible', timeout: 8000 }).then(() => true).catch(() => false);
        if (ok) {
          await page.waitForTimeout(200);
          await page.evaluate(async () => {
            const imgs = [...document.querySelectorAll('product-modal[open] .product-media-modal__content img')];
            for (let w = 0; w < 5000 && imgs.some(i => i.currentSrc && !i.complete); w += 200) await new Promise(r => setTimeout(r, 200));
          });
        }
        return ok;
      },
      getPopup: () => ({ popupLoc: modal }),
    });

    const reasons = [];
    let metrics = {};
    let extraPng = null;
    if (res.domExpanded) {
      const lbImgs = await collectImages(page, 'product-modal[open] .product-media-modal__content');
      const lbMeta = await page.evaluate(() => {
        const content = document.querySelector('product-modal[open] .product-media-modal__content');
        if (!content) return { activeIdx: -1, mediaCount: 0 };
        const activeImg = content.querySelector('img.active');
        const mediaNodes = [...content.children].filter(el => !el.matches('.product__media-item--variant:not(:first-child)') && (el.hasAttribute('data-media-id') || el.tagName === 'IMG'));
        return { activeSrc: activeImg?.currentSrc || '', mediaCount: mediaNodes.length };
      });
      const activeImg = lbImgs.find(img => lbMeta.activeSrc && img.src === lbMeta.activeSrc) || lbImgs[0];
      if (!activeImg) reasons.push('灯箱打开后未找到当前图片');
      else {
        const imgEval = evaluateLightboxImage(activeImg, viewport);
        if (imgEval.status === 'FAIL') reasons.push(...imgEval.reasons);
        metrics = { ...imgEval.metrics, mediaCount: lbMeta.mediaCount };
        if (isMobile && lbMeta.mediaCount >= 2) {
          const sw = await page.evaluate(async vw => {
            const c = document.querySelector('product-modal[open] .product-media-modal__content');
            if (!c) return { before: 0, after: 0 };
            const before = c.scrollLeft;
            const max = Math.max(0, c.scrollWidth - c.clientWidth);
            c.scrollTo({ left: before + vw <= max + 2 ? before + vw : Math.max(0, before - vw), behavior: 'instant' });
            await new Promise(r => setTimeout(r, 150));
            return { before, after: c.scrollLeft };
          }, viewport.width);
          const swEval = evaluateLightboxSwipe({ mediaCount: lbMeta.mediaCount, isMobile, beforeScrollLeft: sw.before, afterScrollLeft: sw.after, viewportWidth: viewport.width });
          metrics.swipeDeltaPx = swEval.delta;
          if (swEval.status === 'FAIL') { reasons.push(swEval.reason); extraPng = await page.screenshot({ type: 'png' }); }
        }
      }
    }
    return { actionLabel, ...res, invariantBExtra: { status: reasons.length ? 'FAIL' : 'PASS', reasons, metrics }, extraPng };
  }

  if (pageKey === 'cart-drawer') {
    let trigger = hasAvailableCartProduct !== false
      ? await findVisible(page, ['form[action*="/cart/add"] button.product-form__submit:not([disabled])', 'button[name="add"].product-form__submit:not([disabled])', 'button.product-form__submit:not([disabled])'], 6000)
      : null;
    let usedFallback = false;
    let actionLabel = '加购并展开购物车抽屉（不结账）';
    if (!trigger && hasAvailableCartProduct === false) {
      usedFallback = true;
      actionLabel = '购物车抽屉展开（当前全店无现货，未加购，点击页头购物车图标展开）';
      trigger = await findVisible(page, ['#cart-icon-bubble', 'a.header__icon--cart'], 10000);
    }
    if (!trigger) return failMissing(actionLabel, usedFallback ? '未找到页头购物车图标' : '未找到可点击的加购按钮');
    const drawer = page.locator('cart-drawer.active').first();
    const res = await clickPopupAndEvaluate(page, trigger, {
      viewport,
      hidePreviewBar,
      waitAfterClick: async () => {
        const ok = await drawer.waitFor({ state: 'visible', timeout: 15000 }).then(() => true).catch(() => false);
        if (ok) {
          await page.waitForTimeout(300);
          await page.evaluate(async () => {
            const imgs = [...document.querySelectorAll('cart-drawer.active img')];
            for (let w = 0; w < 4000 && imgs.some(i => i.currentSrc && !i.complete); w += 200) await new Promise(r => setTimeout(r, 200));
          });
        }
        return ok;
      },
      getPopup: () => ({ popupLoc: page.locator('cart-drawer.active .drawer__inner').first(), clipLoc: drawer }),
    });
    if (usedFallback) res.invariantA.metrics.emptyDrawerFallback = true;

    const drawerImgs = res.domExpanded ? await collectImages(page, 'cart-drawer.active') : [];
    const bReasons = [];
    for (const img of drawerImgs) {
      const check = evaluateImageAspect(img);
      if (!check.skipped && !check.ok) bReasons.push(`购物车抽屉图片：${check.reason}`);
    }
    return { actionLabel, ...res, invariantBExtra: { status: bReasons.length ? 'FAIL' : 'PASS', reasons: bReasons, metrics: { drawerImageCount: drawerImgs.length } }, extraPng: null };
  }

  throw new Error(`未知页面：${pageKey}`);
}

async function runSingleAttempt(browser, job, options) {
  const { pageKey, pagePath, locale, profile } = job;
  const { baseUrl, previewThemeId, shotsDir, hasAvailableCartProduct } = options;
  const url = buildPageUrl(baseUrl, locale, pagePath, previewThemeId);
  const context = await browser.newContext(profile.contextOptions(locale));
  const page = await context.newPage();

  const pageErrors = [];
  const consoleErrors = [];
  page.on('pageerror', err => { const m = err.message.split('\n')[0]; if (!proof.PLATFORM_NOISE.test(m)) pageErrors.push(`脚本异常：${m}`); });
  page.on('console', msg => { if (msg.type() === 'error' && !proof.PLATFORM_NOISE.test(msg.text())) consoleErrors.push(`控制台错误：${msg.text().slice(0, 160)}`); });

  const record = {
    page: pageKey, viewport: profile.key, locale: locale.key, url, action: '', status: 'PASS',
    invariants: {
      A: { status: 'PASS', reasons: [], metrics: {} },
      B: { status: 'PASS', reasons: [], metrics: {} },
      C: { status: 'PASS', reasons: [], warnings: [] },
      D: { status: 'PASS', reasons: [], message: null },
    },
    screenshots: [], infraBlocked: false, infraReason: null,
  };

  try {
    const response = await page.goto(url, { waitUntil: 'load', timeout: 60000 });
    const { status, html } = await checkInfraOnPage(page, response);
    if (status !== 200) record.invariants.C.reasons.push(`页面状态 ${status}`);
    if (html.includes('Liquid error')) record.invariants.C.reasons.push('页面含 Liquid error');
    if (previewThemeId) {
      const actual = await page.evaluate(() => (window.Shopify?.theme ? { id: window.Shopify.theme.id, role: window.Shopify.theme.role } : null));
      const mismatch = proof.checkPreviewTheme(previewThemeId, actual);
      if (mismatch) record.invariants.C.reasons.push(mismatch);
    }
    await page.evaluate(() => document.fonts.ready).catch(() => {});

    const health = await collectPageHealth(page);
    if (health.overflowBy) record.invariants.C.reasons.push(`横向溢出 ${health.overflowBy}px：${health.offenders.join('；') || '未定位到元素'}`);
    if (health.brokenImages.length) record.invariants.C.reasons.push(`破图：${health.brokenImages.join('、')}`);
    const pageBReasons = health.images.map(img => ({ img, res: evaluateImageAspect(img) }))
      .filter(({ res }) => !res.skipped && !res.ok)
      .map(({ img, res }) => `${img.where}：${res.reason}`);

    const interaction = await runPageInteraction(page, pageKey, profile, previewThemeId, { hasAvailableCartProduct });
    record.action = interaction.actionLabel;
    record.invariants.A = interaction.invariantA;
    record.invariants.D = { status: interaction.invariantD.status, reasons: interaction.invariantD.reasons || [], message: interaction.invariantD.message || null };

    const allB = [...pageBReasons, ...(interaction.invariantBExtra.reasons || [])];
    record.invariants.B = { status: allB.length ? 'FAIL' : 'PASS', reasons: allB.slice(0, 10), metrics: { checkedImages: health.images.length, ...(interaction.invariantBExtra.metrics || {}) } };

    if (pageErrors.length) record.invariants.C.reasons.push(...new Set(pageErrors));
    if (consoleErrors.length) record.invariants.C.warnings.push(...new Set(consoleErrors));
    if (record.invariants.C.reasons.length) record.invariants.C.status = 'FAIL';

    const hasFail = ['A', 'B', 'C'].some(k => record.invariants[k].status === 'FAIL');
    const hasWarn = record.invariants.D.status === 'WARN' || record.invariants.C.warnings.length > 0;
    record.status = hasFail ? 'FAIL' : (hasWarn ? 'WARN' : 'PASS');

    if (hasFail) {
      fs.mkdirSync(shotsDir, { recursive: true });
      const base = `${profile.key}-${pageKey}`;
      const save = (name, buf) => { if (buf) { fs.writeFileSync(path.join(shotsDir, name), buf); record.screenshots.push(path.join('shots', name)); } };
      if (record.invariants.A.status === 'FAIL') save(`${base}-before.png`, interaction.beforePng);
      save(`${base}-fail.png`, interaction.afterPng || await page.screenshot({ type: 'png' }).catch(() => null));
      save(`${base}-swipe.png`, interaction.extraPng);
    }
  } catch (error) {
    if (error instanceof InfraBlockError) {
      record.status = 'INFRA_WARN';
      record.infraBlocked = true;
      record.infraReason = error.message;
    } else {
      record.status = 'FAIL';
      record.invariants.C.status = 'FAIL';
      record.invariants.C.reasons.push(`巡检中断：${error.message.split('\n')[0]}`);
      fs.mkdirSync(shotsDir, { recursive: true });
      const buf = await page.screenshot({ type: 'png' }).catch(() => null);
      if (buf) { fs.writeFileSync(path.join(shotsDir, `${profile.key}-${pageKey}-error.png`), buf); record.screenshots.push(path.join('shots', `${profile.key}-${pageKey}-error.png`)); }
    }
  } finally {
    await context.close();
  }
  return record;
}

function writePatrolReport(runDir, meta, results) {
  const counts = { PASS: 0, WARN: 0, FAIL: 0, INFRA_WARN: 0 };
  for (const r of results) counts[r.status] = (counts[r.status] || 0) + 1;
  const overall = meta.infraAborted ? 'INFRA_WARN' : (counts.FAIL > 0 ? 'FAIL' : (counts.WARN > 0 ? 'WARN' : 'PASS'));

  const lines = [
    '# UI 巡检报告', '',
    `- 时间：${meta.time}`,
    `- 代码：${meta.git}`,
    `- 目标：${meta.targetLabel}`,
    `- 商品样本：PDP \`${meta.pdpPath || '未发现'}\` / 购物车 \`${meta.cartPath || '未发现'}\``,
    `- 耗时：${meta.seconds} 秒（并发 ${meta.concurrency}）`,
    `- 总结：**${overall}**（PASS ${counts.PASS} / WARN ${counts.WARN} / FAIL ${counts.FAIL} / INFRA_WARN ${counts.INFRA_WARN}）`, '',
  ];
  if (meta.infraAborted) lines.push(`> **INFRA_WARN**：检测到限流或挑战页（${meta.infraReason}），已立即停止，未重试。`, '');
  if (meta.hasAvailableCartProduct === false) {
    lines.push(`> 说明：当前店铺检测到的 ${meta.catalogProductCount || 0} 款商品均无现货，\`cart-drawer\` 无法执行真实加购，本轮降级为点击页头购物车图标展开抽屉并完成不变量 A/B/C/D 检查；有现货后将自动恢复加购路径。`, '');
  }
  lines.push(
    '## 巡检矩阵', '',
    '| 页面 | 视口 | 交互 | A（可见反应） | B（图片/灯箱） | C（基础健康） | D（iOS 裁剪） | 结论 | 重试 |',
    '|---|---|---|---|---|---|---|---|---|',
    ...results.map(r => `| ${r.page} | ${r.viewport} | ${r.action || '-'} | ${r.invariants.A.status} | ${r.invariants.B.status} | ${r.invariants.C.status} | ${r.invariants.D.status} | **${r.status}** | ${r.retried ? '是（1次）' : '否'} |`),
  );

  const fails = results.filter(r => r.status === 'FAIL');
  if (fails.length) {
    lines.push('', '## 失败项（FAIL）', '');
    for (const r of fails) {
      lines.push(`### [${r.viewport}] ${r.page}（${r.action || r.url}）`);
      for (const k of ['A', 'B', 'C']) for (const msg of r.invariants[k].reasons || []) lines.push(`- 不变量 ${k}：${msg}`);
      if (r.screenshots.length) lines.push(`- 截图：${r.screenshots.map(s => `\`${s}\``).join('、')}`);
      lines.push('');
    }
  }
  const warns = results.filter(r => r.invariants.D.status === 'WARN' || r.invariants.C.warnings?.length);
  if (warns.length) {
    lines.push('', '## 风险与提醒（WARN）', '');
    for (const r of warns) {
      if (r.invariants.D.status === 'WARN' && r.invariants.D.message) lines.push(`- [${r.viewport}] ${r.page} · 不变量 D：${r.invariants.D.message}`);
      for (const w of r.invariants.C.warnings || []) lines.push(`- [${r.viewport}] ${r.page} · 不变量 C 提醒：${w}`);
    }
  }

  const summary = { overall, counts };
  fs.mkdirSync(runDir, { recursive: true });
  fs.writeFileSync(path.join(runDir, 'report.md'), `${lines.join('\n')}\n`);
  fs.writeFileSync(path.join(runDir, 'report.json'), `${JSON.stringify({ meta, summary, results }, null, 2)}\n`);
  return summary;
}

async function main() {
  const args = proof.parseArgs(process.argv.slice(2));
  const { baseUrl, live, previewThemeId } = resolvePatrolTarget(args, process.env);
  const pageKeys = pickList(ALL_PAGES, args.pages, '页面');
  const viewportKeys = pickList(ALL_VIEWPORTS, args.viewports, '视口');
  const localeKeys = args.locales ? args.locales.split(',').map(s => s.trim()).filter(Boolean) : ['ja'];
  const locales = config.locales.filter(l => localeKeys.includes(l.key)).map(l => (live ? { ...l, prefix: l.livePrefix } : l));
  if (!locales.length) throw new Error(`未知语言：${localeKeys.join(', ')}`);

  const concurrency = clampConcurrency(args.concurrency);
  const runId = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z').replace(/:/g, '-');
  const runDir = path.join(OUT_ROOT, runId);
  const shotsDir = path.join(runDir, 'shots');
  const started = Date.now();

  const playwright = require('playwright-core');
  const profiles = viewportKeys.map(k => getViewportProfile(playwright, k));
  const browser = await launchBrowser(playwright, process.env);

  let infraAborted = false, infraReason = null;
  let pdpPath = null, cartPath = null, hasAvailableCartProduct = true, catalogProductCount = 0;
  const results = [];

  try {
    if (pageKeys.includes('pdp') || pageKeys.includes('cart-drawer')) {
      try {
        ({ pdpPath, cartPath, hasAvailableCartProduct, catalogProductCount } = await discoverProductPaths(baseUrl, locales[0], previewThemeId, browser));
      } catch (error) {
        if (error instanceof InfraBlockError) { infraAborted = true; infraReason = error.message; }
        else throw error;
      }
    }

    if (!infraAborted) {
      const pathMap = { home: '/', collection: '/collections/yarn', search: '/search?group=yarn', pdp: pdpPath, 'cart-drawer': cartPath };
      const jobs = locales.flatMap(locale => pageKeys.flatMap(pageKey => profiles.map(profile => ({ pageKey, pagePath: pathMap[pageKey], locale, profile }))));
      let cursor = 0;
      const worker = async () => {
        while (cursor < jobs.length && !infraAborted) {
          const job = jobs[cursor++];
          const first = await runSingleAttempt(browser, job, { baseUrl, previewThemeId, shotsDir, hasAvailableCartProduct });
          if (first.infraBlocked) { infraAborted = true; infraReason = first.infraReason; results.push(first); return; }
          if (first.status === 'FAIL' && !infraAborted) {
            await new Promise(r => setTimeout(r, 500));
            const second = await runSingleAttempt(browser, job, { baseUrl, previewThemeId, shotsDir, hasAvailableCartProduct });
            if (second.infraBlocked) { infraAborted = true; infraReason = second.infraReason; results.push(second); return; }
            second.retried = true;
            second.firstAttemptStatus = first.status;
            results.push(second);
          } else {
            first.retried = false;
            results.push(first);
          }
        }
      };
      await Promise.all(Array.from({ length: concurrency }, worker));
    }
  } finally {
    await browser.close();
  }

  results.sort((a, b) => (ALL_PAGES.indexOf(a.page) - ALL_PAGES.indexOf(b.page)) || (ALL_VIEWPORTS.indexOf(a.viewport) - ALL_VIEWPORTS.indexOf(b.viewport)));
  let git = 'unknown';
  try { git = execSync('git log -1 --format="%h %s"', { encoding: 'utf8' }).trim(); } catch {}

  const meta = {
    time: new Date().toISOString(), runId, git, baseUrl, previewThemeId: previewThemeId || null,
    targetLabel: previewThemeId ? `${baseUrl}（预览主题 ${previewThemeId}）` : `${baseUrl}（线上 --live）`,
    pdpPath, cartPath, hasAvailableCartProduct, catalogProductCount, concurrency,
    seconds: Number(((Date.now() - started) / 1000).toFixed(1)), infraAborted, infraReason,
  };
  const summary = writePatrolReport(runDir, meta, results);
  pruneRunDirectories(OUT_ROOT, KEEP_RUNS);

  console.log(`UI 巡检报告：${path.join(runDir, 'report.md')}（${meta.seconds} 秒）`);
  console.log(`总结：${summary.overall}（PASS ${summary.counts.PASS} / WARN ${summary.counts.WARN} / FAIL ${summary.counts.FAIL} / INFRA_WARN ${summary.counts.INFRA_WARN}）`);
  if (summary.overall === 'INFRA_WARN') { console.warn(`⚠️ INFRA_WARN：${infraReason}（已停止，未重试）`); process.exit(0); }
  process.exit(summary.counts.FAIL > 0 ? 1 : 0);
}

if (require.main === module) {
  main().catch(err => { console.error(err.message); process.exit(2); });
}

module.exports = { ALL_PAGES, ALL_VIEWPORTS, clampConcurrency, pickList, resolvePatrolTarget };

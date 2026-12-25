#!/usr/bin/env node
// npm run proof：对本地预览（shopify theme dev）或未发布预览主题生成证据包，写到被忽略的 .proof/。
// 语言泄漏 + 首屏截图清单 + 横向溢出 / 图片 / 脚本错误断言。PR 只引用 .proof/report.md 的结论。
//
// 用法：npm run proof -- [--base <url>] [--live] [--preview <theme_id>] [--pages home,yarn-pdp] [--locales zh,en] [--viewports mobile] [--browser webkit]
// --preview <theme_id>（或 PROOF_PREVIEW_THEME_ID）：检查未发布预览主题（默认 https://hitoami.com，隐含线上语言路径，并校验每页实际渲染的主题 ID）。
// --live（或 PROOF_LIVE=1）：按线上语言路径（见 scripts/proof.config.cjs，当前为日文 /ja-jp、中文 /zh-jp、英文 /en-jp）检查 PROOF_BASE_URL / --base 指向的线上店铺。
// --browser webkit（或 PROOF_BROWSER=webkit）：用 Safari 引擎跑，需先下载 WebKit（见 docs/agents/pitfalls.md）。
// #277：页面可在 proof.config.cjs 写 flows（点击流程），首屏截图后逐个从页面初始状态跑，失败记为失败项。

const fs = require('node:fs');
const path = require('node:path');
const { execSync } = require('node:child_process');
const config = require('./proof.config.cjs');
const { detectLeak } = require('./proof-lang.cjs');

const OUT = '.proof';
const DEFAULT_PREVIEW_BASE_URL = 'https://hitoami.com';
const PLATFORM_NOISE = /Failed to load resource|shop\.app|shopifycloud|shopifysvc|origin_trials/;

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--live') { args.live = true; continue; }
    const match = argv[i].match(/^--(base|pages|locales|viewports|concurrency|browser|preview)$/);
    if (!match || argv[i + 1] === undefined) throw new Error(`未知参数：${argv[i]}`);
    args[match[1]] = argv[++i];
  }
  return args;
}

function resolveTarget(args, env = process.env) {
  const rawPreview = args.preview !== undefined ? args.preview : env.PROOF_PREVIEW_THEME_ID;
  const previewThemeId = rawPreview === undefined ? '' : String(rawPreview).trim();
  if (args.preview !== undefined && !previewThemeId) throw new Error('--preview 需要提供预览主题 ID');
  if (previewThemeId && !/^\d+$/.test(previewThemeId)) throw new Error(`预览主题 ID 应为数字：${previewThemeId}`);
  const live = Boolean(args.live || env.PROOF_LIVE || previewThemeId);
  const baseUrl = (args.base || env.PROOF_BASE_URL || (previewThemeId ? DEFAULT_PREVIEW_BASE_URL : config.baseUrl)).replace(/\/$/, '');
  return { baseUrl, live, previewThemeId };
}

function withPreviewTheme(rawUrl, previewThemeId) {
  if (!previewThemeId) return rawUrl;
  const url = new URL(rawUrl);
  url.searchParams.set('preview_theme_id', String(previewThemeId));
  return url.toString();
}

function checkPreviewTheme(expectedThemeId, actualTheme) {
  if (!expectedThemeId) return null;
  const expected = String(expectedThemeId);
  const id = actualTheme && typeof actualTheme === 'object' ? actualTheme.id : actualTheme;
  const role = actualTheme && typeof actualTheme === 'object' ? actualTheme.role : undefined;
  const actual = id === null || id === undefined || id === '' ? '未知' : String(id);
  if (actual !== expected) return `渲染的不是预览主题 ${expected}，实际 ${actual}`;
  if (role === 'main') return `渲染的是线上主题 ${actual}（role: main），不是未发布预览主题`;
  return null;
}

function pick(list, csv, label) {
  if (!csv) return list;
  const keys = csv.split(',');
  const unknown = keys.filter(key => !list.some(item => item.key === key));
  if (unknown.length) throw new Error(`未知${label}：${unknown.join(', ')}（可选：${list.map(item => item.key).join(', ')}）`);
  return list.filter(item => keys.includes(item.key));
}

// #277 点击流程的步骤，每步只做一件事：
//   { click: 选择器 }                     点第一个匹配的元素
//   { waitFor: 选择器 }                   等它出现（最多 15 秒）
//   { wait: 毫秒 }                        固定等待，尽量少用
//   { expect: 选择器, minimum, maximum?, label, present? }
//                                          数看得见的元素（present: true 时数 DOM 里存在的，含隐藏的）
//   { noOverflow: true }                  页面不横向溢出
//   { shot: true }                        截图进报告
const STEP_KEYS = ['click', 'waitFor', 'wait', 'expect', 'noOverflow', 'shot', 'run'];
function validateFlows(pages) {
  for (const page of pages) {
    for (const flow of page.flows || []) {
      if (!flow.key || !flow.label || !Array.isArray(flow.steps) || !flow.steps.length) throw new Error(`${page.key} 的流程缺 key / label / steps`);
      flow.steps.forEach((step, index) => {
        const kinds = STEP_KEYS.filter(key => key in step);
        if (kinds.length !== 1) throw new Error(`${page.key} · ${flow.key} 第 ${index + 1} 步要且只能有一种动作（${STEP_KEYS.join(' / ')}）`);
        if ('run' in step && typeof step.run !== 'function') throw new Error('run 必须是可执行检查');
        if ('expect' in step && (typeof step.minimum !== 'number' || !step.label)) throw new Error(`${page.key} · ${flow.key} 第 ${index + 1} 步 expect 要写 minimum 和 label`);
      });
    }
  }
  return pages;
}

async function countVisible(page, selector) {
  return page.locator(selector).evaluateAll(elements => elements.filter(element => {
    const box = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return box.width > 0 && box.height > 0 && style.display !== 'none' && style.visibility !== 'hidden';
  }).length);
}

async function runFlows(page, url, job, result) {
  const { page: target, locale, viewport } = job;
  for (const flow of target.flows || []) {
    const fail = (index, message) => result.failures.push(`流程「${flow.label}」第 ${index + 1} 步：${message}`);
    try {
      await page.goto(url, { waitUntil: 'load', timeout: 90000 });
      if (target.openCart) {
        await page.click('#cart-icon-bubble');
        await page.locator('cart-drawer.active').waitFor();
      }
      for (const [index, step] of flow.steps.entries()) {
        if (step.run) { const note = await step.run(page); if (note) result.warnings.push(note); }
        else if (step.click) await page.locator(step.click).first().click({ timeout: 10000 });
        else if (step.waitFor) await page.locator(step.waitFor).first().waitFor({ state: 'visible', timeout: 15000 });
        else if (step.wait) await page.waitForTimeout(step.wait);
        else if (step.expect) {
          const found = step.present ? await page.locator(step.expect).count() : await countVisible(page, step.expect);
          if (found < step.minimum || (step.maximum !== undefined && found > step.maximum)) {
            fail(index, `${step.label}（实际 ${found}，应 ${step.maximum === undefined ? `至少 ${step.minimum}` : `${step.minimum}–${step.maximum}`}）`);
          }
        } else if (step.noOverflow) {
          const by = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
          if (by > 1) fail(index, `横向溢出 ${by}px`);
        } else if (step.shot) {
          const shot = path.join('shots', viewport.key, `${locale.key}-${target.key}-${flow.key}.png`);
          await page.screenshot({ path: path.join(OUT, shot) });
          result.flowShots.push({ flow: flow.label, shot });
        }
      }
    } catch (error) {
      result.failures.push(`流程「${flow.label}」中断：${error.message.replace(/\n/g, ' ').slice(0, 600)}`);
    }
  }
}

// 在页面里运行：收集文字、溢出、图片与占位图。只收集，不判断语言。
async function inspectPage({ contentSelectors, ignoreSelectors }) {
  const content = contentSelectors.join(',');
  const ignore = ['script', 'style', 'noscript', 'template', ...ignoreSelectors].join(',');
  const pageLang = document.documentElement.lang.toLowerCase().slice(0, 2);
  const describe = element => {
    const parts = [];
    for (let node = element; node && node !== document.body && parts.length < 3; node = node.parentElement) {
      const classes = typeof node.className === 'string' ? node.className.trim().split(/\s+/).filter(Boolean).slice(0, 2) : [];
      parts.unshift(node.tagName.toLowerCase() + (node.id ? `#${node.id}` : '') + classes.map(c => `.${c}`).join(''));
    }
    return parts.join(' > ');
  };
  const skip = element => {
    if (!element || element.closest(ignore)) return true;
    const tagged = element.closest('[lang]');
    return tagged && tagged !== document.documentElement && tagged.lang.toLowerCase().slice(0, 2) !== pageLang;
  };

  const texts = new Map();
  const add = (text, element) => {
    const clean = text.replace(/\s+/g, ' ').trim();
    if (!clean || skip(element)) return;
    const where = describe(element);
    texts.set(`${clean}\u0000${where}`, { text: clean, where, content: Boolean(element.closest(content)) });
  };
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) add(node.nodeValue, node.parentElement);
  for (const element of document.body.querySelectorAll('[aria-label],[placeholder]')) {
    add(element.getAttribute('aria-label') || '', element);
    add(element.getAttribute('placeholder') || '', element);
  }

  // 触发懒加载后再检查图片。
  const step = Math.max(300, window.innerHeight - 100);
  for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
    window.scrollTo(0, y);
    await new Promise(resolve => setTimeout(resolve, 120));
  }
  window.scrollTo(0, 0);
  const shown = element => {
    const box = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return box.width > 0 && box.height > 0 && style.display !== 'none' && style.visibility !== 'hidden';
  };
  // 收起的 <details> 里的图片（如导航毛线面板）不渲染、也不会懒加载，不算未加载；文字仍照常检查语言。
  const images = () => [...document.images].filter(img => img.currentSrc && shown(img) && !img.closest('details:not([open]) > :not(summary)'));
  for (let waited = 0; waited < 8000 && images().some(img => !img.complete); waited += 250) {
    await new Promise(resolve => setTimeout(resolve, 250));
  }

  const viewportWidth = document.documentElement.clientWidth;
  const overflowBy = document.documentElement.scrollWidth - viewportWidth;
  const offenders = [];
  if (overflowBy > 1) {
    // 被祖先裁切的、固定定位的（抽屉、弹层）不会撑出页面横向滚动，不算。
    const clips = element => {
      if (getComputedStyle(element).position === 'fixed') return true;
      for (let node = element.parentElement; node && node !== document.documentElement; node = node.parentElement) {
        const style = getComputedStyle(node);
        if (style.position === 'fixed' || /(hidden|clip|auto|scroll)/.test(style.overflowX)) return true;
      }
      return false;
    };
    for (const element of document.body.querySelectorAll('*')) {
      const box = element.getBoundingClientRect();
      if (box.width > 0 && box.right > viewportWidth + 1 && !clips(element)) offenders.push(`${describe(element)}（右缘 ${Math.round(box.right)}px）`);
      if (offenders.length >= 5) break;
    }
  }

  return {
    htmlLang: document.documentElement.lang,
    texts: [...texts.values()],
    overflowBy: overflowBy > 1 ? overflowBy : 0,
    offenders,
    brokenImages: images().filter(img => img.complete && img.naturalWidth === 0).map(img => img.currentSrc).slice(0, 5),
    pendingImages: images().filter(img => !img.complete).length,
    placeholders: [...document.querySelectorAll('svg.placeholder-svg')].filter(shown).length,
  };
}

// 购物车 Ajax 地址：取主题自己的 routes（与 product-form.js 同源），去掉语言前缀。
// 购物车不分语言；本地 theme dev 代理里日文页面在 /ja，但 /ja/ 下的 POST 一律 404（#154），
// 线上 hitoami.com 日文在 /、/ja 不存在。店铺根路径的 /cart/*.js 在两边、三种语言都可用。
function cartAjaxUrl(route, localeRoot = '/') {
  const root = localeRoot.endsWith('/') ? localeRoot : `${localeRoot}/`;
  const shopPath = route.startsWith(root) ? `/${route.slice(root.length)}` : route;
  return `${shopPath}.js`;
}

async function openCartDrawer(page) {
  const { routes, localeRoot } = await page.evaluate(() => ({
    routes: window.routes,
    localeRoot: (window.Shopify && window.Shopify.routes && window.Shopify.routes.root) || '/',
  }));
  if (!routes || !routes.cart_add_url || !routes.cart_url) throw new Error('页面缺少 window.routes.cart_add_url / cart_url，无法按主题地址加购');
  const urls = { add: cartAjaxUrl(routes.cart_add_url, localeRoot), cart: cartAjaxUrl(routes.cart_url, localeRoot) };
  await page.evaluate(async ({ add, cart: cartUrl }) => {
    const product = await (await fetch(`${location.pathname}.js`)).json();
    const variant = product.variants.find(v => v.available && v.price > 0);
    if (!variant) throw new Error('购买验收受阻：此商品没有已定价且可售的 Variant，未发送加购请求');
    const response = await fetch(add, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: [{ id: variant.id, quantity: 1 }] }),
    });
    // Opening an empty drawer after a rejected request is not a successful cart check.
    if (!response.ok) throw new Error(`加购失败 ${response.status}：${add}`);
    const cartResponse = await fetch(cartUrl);
    if (!cartResponse.ok) throw new Error(`读取购物车失败 ${cartResponse.status}`);
    const cart = await cartResponse.json();
    if (!cart.items?.some(item => Number(item.variant_id) === Number(variant.id) && item.quantity >= 1)) {
      throw new Error('加购响应成功，但购物车未包含所选 Variant 和数量');
    }
  }, urls);
  await page.reload({ waitUntil: 'load' });
  await page.click('#cart-icon-bubble');
  await page.waitForSelector('cart-drawer.active, cart-drawer .drawer.active, .drawer.active', { timeout: 8000 });
  await page.waitForTimeout(600);
}

// #245：从毛线集合的 products.json 里挑一款已定价、所有色号都缺货的商品，作为缺货页样本。
function pickSoldOut(products) {
  const product = products.find(item => item.variants.length && item.variants.every(v => !v.available) && item.variants.some(v => Number(v.price) > 0));
  return product ? `/products/${product.handle}` : null;
}

async function resolvePages(pages, baseUrl, request = fetch, previewThemeId = '') {
  const skipped = [];
  const resolved = [];
  for (const page of pages) {
    if (page.path || page.find !== 'sold-out-yarn') { resolved.push(page); continue; }
    let found = null;
    let prerequisite = '目录暂无已定价且全部规格缺货的商品';
    try {
      const response = await request(withPreviewTheme(`${baseUrl}/collections/yarn/products.json?limit=250`, previewThemeId), { signal: AbortSignal.timeout(20000) });
      if (!response.ok) throw new Error(`目录读取 HTTP ${response.status}`);
      found = pickSoldOut((await response.json()).products || []);
    } catch (error) { prerequisite = `无法确认真实库存：${error.message}`; }
    if (found) resolved.push({ ...page, path: found });
    else {
      skipped.push(`${page.key}：原生缺货页样例前提未满足（${prerequisite}）；本轮执行隔离 Liquid 缺货样例，不代表原生页面已验收`);
      if (!pages.some(item => item.fixture === 'yarn-sold-out')) {
        resolved.push(config.pages.find(item => item.fixture === 'yarn-sold-out'));
      }
    }
  }
  return { resolved, skipped };
}

async function runJob(browser, job, baseUrl, fixtureBase, previewThemeId = '') {
  const { page: target, locale, viewport } = job;
  const effectiveBrowserLocale = target.browserLocale || locale.browserLocale;
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    deviceScaleFactor: viewport.deviceScaleFactor,
    isMobile: Boolean(viewport.isMobile),
    hasTouch: Boolean(viewport.hasTouch),
    locale: effectiveBrowserLocale,
  });
  const isLocalhost = ['127.0.0.1', 'localhost'].includes(new URL(baseUrl).hostname);
  if (isLocalhost) {
    // Shopify theme dev exposes /ja GET pages but not /ja/cart POST endpoints.
    // Normalize transport only in the local harness; public PR checks use real routes.
    await context.route('**/ja/cart/*', route => {
      const url = new URL(route.request().url());
      url.pathname = url.pathname.replace(/^\/ja/, '');
      return route.continue({ url: url.href });
    });
  }
  const page = await context.newPage();
  const rawUrl = target.fixture
    ? `${fixtureBase}/${target.fixture}?locale=${locale.key === 'zh' ? 'zh-CN' : locale.key}`
    : `${baseUrl}${locale.prefix}${target.path === '/' && locale.prefix ? '' : target.path}`;
  const url = target.fixture ? rawUrl : withPreviewTheme(rawUrl, previewThemeId);
  const result = { source: target.fixture ? 'isolated-liquid-fixture' : 'shopify-preview', page: target.key, locale: locale.key, viewport: viewport.key, url, failures: [], warnings: [], leaks: [], contentLeaks: [], flowShots: [] };
  const origin = new URL(baseUrl).host;

  page.on('pageerror', error => result.failures.push(`脚本异常：${error.message.split('\n')[0]}`));
  // 本地预览固有的平台报错（shop.app 嵌入、Shopify 云端脚本跨域）不算；同源请求失败由下方 response 记录。
  page.on('console', message => {
    if (message.type() === 'error' && !PLATFORM_NOISE.test(message.text())) result.warnings.push(`控制台错误：${message.text().slice(0, 160)}`);
  });
  page.on('response', response => {
    if (response.status() >= 400 && new URL(response.url()).host === origin) {
      result.warnings.push(`请求失败 ${response.status()}：${new URL(response.url()).pathname}`);
    }
  });

  try {
    if (!isLocalhost && !target.fixture && target.warmLocaleRedirect) {
      // 模拟 en-US 浏览器首次访问非英文路径吃掉 Shopify 初始 302，再回到目标语言页。
      await page.goto(url, { waitUntil: 'load', timeout: 90000 });
    }
    const response = await page.goto(url, { waitUntil: 'load', timeout: 90000 });
    if (!response || response.status() !== 200) result.failures.push(`页面状态 ${response ? response.status() : '无响应'}`);
    if ((await page.content()).includes('Liquid error')) result.failures.push('页面含 Liquid error');
    if (previewThemeId && !target.fixture) {
      const actualTheme = await page.evaluate(() => (window.Shopify && window.Shopify.theme ? { id: window.Shopify.theme.id, role: window.Shopify.theme.role } : null));
      const themeMismatch = checkPreviewTheme(previewThemeId, actualTheme);
      if (themeMismatch) result.failures.push(themeMismatch);
    }
    await page.evaluate(() => document.fonts.ready);

    const found = await page.evaluate(inspectPage, { contentSelectors: config.contentSelectors, ignoreSelectors: config.ignoreSelectors });
    if (!found.htmlLang.toLowerCase().startsWith(locale.lang)) result.failures.push(`页面语言是 ${found.htmlLang}，应为 ${locale.lang}`);
    // 主题文案里嵌着的商品名等内容（如「Save 〈商品名〉 to favorites」）先去掉，只判断主题自己的字。
    const contentTexts = [...new Set(found.texts.filter(t => t.content && t.text.length >= 4).map(t => t.text))].sort((a, b) => b.length - a.length);
    for (const { text, where, content } of found.texts) {
      const own = content ? text : contentTexts.reduce((rest, piece) => rest.split(piece).join(' '), text);
      const leaked = detectLeak(own, locale.lang);
      if (leaked) (content ? result.contentLeaks : result.leaks).push({ text: text.slice(0, 80), leaked, where });
    }
    if (found.overflowBy) result.failures.push(`横向溢出 ${found.overflowBy}px：${found.offenders.join('；') || '未定位到元素'}`);
    if (found.brokenImages.length) result.failures.push(`图片加载失败：${found.brokenImages.join('、')}`);
    if (found.pendingImages) result.warnings.push(`${found.pendingImages} 张图片 8 秒内未加载完`);
    if (found.placeholders) result.warnings.push(`${found.placeholders} 个占位图（未设置图片）`);

    // Layout checks alone can pass a blank page. Required content is part of acceptance.
    for (const expected of target.requiredContent || []) {
      const visible = await countVisible(page, expected.selector);
      if (visible < expected.minimum) result.failures.push(`内容未齐：${expected.label}（实际 ${visible}，至少 ${expected.minimum}）`);
    }

    if (target.openCart) await openCartDrawer(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);
    result.shot = path.join('shots', viewport.key, `${locale.key}-${target.key}.png`);
    await page.screenshot({ path: path.join(OUT, result.shot) });
    await runFlows(page, url, job, result);
  } catch (error) {
    result.failures.push(`检查中断：${error.message.split('\n')[0]}`);
  } finally {
    await context.close();
  }
  result.warnings = [...new Set(result.warnings)];
  return result;
}

function writeReport(results, meta) {
  const failed = results.filter(r => r.failures.length || r.leaks.length);
  const count = key => results.reduce((sum, r) => sum + r[key].length, 0);
  const lines = [
    `# 证据包`,
    '',
    `- 时间：${meta.time}`,
    `- 代码：${meta.git}`,
    `- 预览：${meta.baseUrl}`,
    `- 浏览器：${meta.engine}`,
    `- 结论：**${failed.length ? '未通过' : '通过'}**（主题侧语言泄漏 ${count('leaks')}，失败项 ${count('failures')}；内容层混语言 ${count('contentLeaks')}、提醒 ${count('warnings')} 不阻塞）`,
    '',
    ...(meta.skipped && meta.skipped.length ? ['## 跳过', '', ...meta.skipped.map(item => `- ${item}`), ''] : []),
    ...(meta.pages.some(page => page.fixture) ? ['隔离样例（fixture-*）使用当前仓库 Liquid 与固定数据；不代表 Shopify 线上库存或真实结账验收。', ''] : []),
    '## 截图清单',
    '',
    `| 页面 | 语言 | ${meta.viewports.map(v => `${v.key} ${v.width}`).join(' | ')} |`,
    `|---|---|${meta.viewports.map(() => '---').join('|')}|`,
  ];
  for (const page of meta.pages) {
    for (const locale of meta.locales) {
      const cells = meta.viewports.map(viewport => {
        const r = results.find(x => x.page === page.key && x.locale === locale.key && x.viewport === viewport.key);
        return r && r.shot ? `${r.failures.length || r.leaks.length ? '✗' : '✓'} ${r.shot}` : '✗ 无截图';
      });
      lines.push(`| ${page.key} | ${locale.key} | ${cells.join(' | ')} |`);
    }
  }
  const flowShots = results.flatMap(r => r.flowShots.map(item => `| ${r.page} | ${r.locale} · ${r.viewport} | ${item.flow} | ${item.shot} |`));
  if (flowShots.length) lines.push('', '## 点击流程截图', '', '| 页面 | 语言 · 视口 | 流程 | 截图 |', '|---|---|---|---|', ...flowShots);
  const section = (title, key, format) => {
    const rows = results.flatMap(r => r[key].map(item => `- [${r.locale} · ${r.viewport}] ${r.page}：${format(item)}`));
    if (rows.length) lines.push('', `## ${title}`, '', ...[...new Set(rows)]);
  };
  section('主题侧语言泄漏（阻塞）', 'leaks', item => `「${item.text}」混入 ${item.leaked} — \`${item.where}\``);
  section('失败项（阻塞）', 'failures', item => item);
  section('内容层混语言（Shopify 后台内容，归 #60 / #68，不阻塞）', 'contentLeaks', item => `「${item.text}」混入 ${item.leaked}`);
  section('提醒（不阻塞）', 'warnings', item => item);
  fs.writeFileSync(path.join(OUT, 'report.md'), `${lines.join('\n')}\n`);
  fs.writeFileSync(path.join(OUT, 'report.json'), `${JSON.stringify({ meta, results }, null, 2)}\n`);
  return { failed: failed.length, leaks: count('leaks'), failures: count('failures'), contentLeaks: count('contentLeaks'), warnings: count('warnings') };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const { baseUrl, live, previewThemeId } = resolveTarget(args, process.env);
  let pages = pick(config.pages, args.pages, '页面');
  const locales = pick(config.locales, args.locales, '语言').map(locale => (live ? { ...locale, prefix: locale.livePrefix } : locale));
  const viewports = pick(config.viewports, args.viewports, '视口');

  try {
    await fetch(withPreviewTheme(baseUrl, previewThemeId), { signal: AbortSignal.timeout(20000) });
  } catch {
    if (live) console.error(`无法打开 ${baseUrl}。`);
    else console.error(`无法打开 ${baseUrl}。先在另一个终端运行：npx shopify theme dev --store tutaka-54.myshopify.com --live-reload off`);
    process.exit(2);
  }

  const { resolved, skipped } = await resolvePages(pages, baseUrl, fetch, previewThemeId);
  pages = resolved;

  validateFlows(pages);
  const engine = args.browser || process.env.PROOF_BROWSER || 'chromium';
  if (!['chromium', 'webkit'].includes(engine)) throw new Error(`未知浏览器：${engine}（可选：chromium, webkit）`);
  const playwright = require('playwright-core');
  let browser;
  try {
    browser = engine === 'webkit'
      ? await playwright.webkit.launch()
      : await playwright.chromium.launch({ channel: process.env.PROOF_BROWSER_CHANNEL || 'chrome' });
  } catch (error) {
    if (engine === 'webkit' && /Executable doesn't exist/.test(error.message)) {
      console.error('还没有下载 Safari 引擎（WebKit）。下载命令：node node_modules/playwright-core/cli.js install webkit（约百 MB，下载前先问锦晨）。');
      process.exit(2);
    }
    throw error;
  }
  fs.rmSync(OUT, { recursive: true, force: true });
  for (const viewport of viewports) fs.mkdirSync(path.join(OUT, 'shots', viewport.key), { recursive: true });

  const jobs = pages.flatMap(page => locales
    .filter(locale => !Array.isArray(page.locales) || page.locales.includes(locale.key))
    .flatMap(locale => viewports.map(viewport => ({ page, locale, viewport }))));
  const fixtures = pages.some(page => page.fixture) ? await require('./proof-fixtures.cjs').startFixtures() : null;
  const results = [];
  const started = Date.now();
  let next = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const job = jobs[next++];
      let result = await runJob(browser, job, baseUrl, fixtures?.url, previewThemeId);
      // 本地预览偶发的网络请求失败（多为 Shopify 遥测）重跑一次；再失败就如实报告。
      if (result.failures.length && result.failures.every(f => f.startsWith('脚本异常：Failed to fetch'))) result = await runJob(browser, job, baseUrl, fixtures?.url, previewThemeId);
      results.push(result);
    }
  };
  await Promise.all(Array.from({ length: Number(args.concurrency || 4) }, worker));
  await browser.close();
  if (fixtures) await fixtures.close();

  const git = execSync('git log -1 --format="%h %s" && git status --porcelain | wc -l', { encoding: 'utf8' }).trim().split('\n');
  const meta = {
    time: new Date().toISOString(),
    git: `${git[0]}${Number(git[1]) ? `（另有 ${git[1].trim()} 个未提交改动）` : ''}`,
    baseUrl: previewThemeId ? `${baseUrl}（预览主题 ${previewThemeId}）` : (live ? `${baseUrl}（线上语言路径）` : baseUrl),
    previewThemeId: previewThemeId || null,
    pages, locales, viewports, skipped, engine,
    seconds: Math.round((Date.now() - started) / 1000),
  };
  const summary = writeReport(results, meta);
  console.log(`证据包：${OUT}/report.md（${jobs.length} 组截图，${meta.seconds} 秒）`);
  console.log(`主题侧语言泄漏 ${summary.leaks}，失败项 ${summary.failures}，内容层混语言 ${summary.contentLeaks}，提醒 ${summary.warnings}`);
  process.exit(summary.failed ? 1 : 0);
}

if (require.main === module) {
  main().catch(error => {
    console.error(error.message);
    process.exit(2);
  });
}

module.exports = { DEFAULT_PREVIEW_BASE_URL, PLATFORM_NOISE, cartAjaxUrl, checkPreviewTheme, inspectPage, parseArgs, pickSoldOut, resolvePages, resolveTarget, validateFlows, withPreviewTheme };

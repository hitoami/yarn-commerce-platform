// UI 巡检（npm run patrol）的纯判定逻辑：无浏览器依赖，供 node:test 单测。
// 覆盖不变量 A（弹层区域像素变化与视口占比）、B（按实际绘制框算图片比例与灯箱视口/翻页）、
// D（iOS position:fixed 裁剪风险）、403/429/Cloudflare 阻断检测、设备配置与目录保留。

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : (pb <= pc ? b : c);
}

function decodePng(buffer) {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  if (buf.length < 8 || !buf.subarray(0, 8).equals(PNG_SIG)) throw new Error('无效的 PNG 数据');
  let width = 0, height = 0, bitDepth = 0, colorType = 0, interlace = 0;
  const idats = [];
  for (let off = 8; off + 8 <= buf.length;) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const start = off + 8;
    const end = start + len;
    if (end + 4 > buf.length) break;
    if (type === 'IHDR') {
      width = buf.readUInt32BE(start);
      height = buf.readUInt32BE(start + 4);
      bitDepth = buf[start + 8];
      colorType = buf[start + 9];
      interlace = buf[start + 12];
    } else if (type === 'IDAT') idats.push(buf.subarray(start, end));
    else if (type === 'IEND') break;
    off = end + 4;
  }
  const channels = { 0: 1, 2: 3, 4: 2, 6: 4 }[colorType];
  if (!width || !height || bitDepth !== 8 || interlace !== 0 || !channels) {
    throw new Error(`不支持的 PNG 格式（${width}x${height} depth=${bitDepth} color=${colorType}）`);
  }
  const raw = zlib.inflateSync(Buffer.concat(idats));
  const stride = width * channels;
  if (raw.length < height * (stride + 1)) throw new Error('PNG 像素数据不完整');

  const rgba = new Uint8Array(width * height * 4);
  const prev = new Uint8Array(stride);
  const curr = new Uint8Array(stride);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1);
    const filter = raw[rowStart];
    for (let x = 0; x < stride; x += 1) {
      const v = raw[rowStart + 1 + x];
      const a = x >= channels ? curr[x - channels] : 0;
      const b = prev[x];
      const c = x >= channels ? prev[x - channels] : 0;
      curr[x] = (filter === 0 ? v : filter === 1 ? v + a : filter === 2 ? v + b : filter === 3 ? v + ((a + b) >> 1) : v + paeth(a, b, c)) & 0xff;
    }
    prev.set(curr);
    const out = y * width * 4;
    if (channels === 4) rgba.set(curr, out);
    else {
      for (let px = 0; px < width; px += 1) {
        const s = px * channels;
        const d = out + px * 4;
        rgba[d] = curr[s];
        rgba[d + 1] = channels >= 3 ? curr[s + 1] : curr[s];
        rgba[d + 2] = channels >= 3 ? curr[s + 2] : curr[s];
        rgba[d + 3] = channels === 2 ? curr[s + 1] : 255;
      }
    }
  }
  return { width, height, rgba };
}

function clampRectToViewport(rect, viewport) {
  if (!rect || !viewport) return null;
  const left = Math.max(0, Math.min(viewport.width, rect.left));
  const top = Math.max(0, Math.min(viewport.height, rect.top));
  const right = Math.max(0, Math.min(viewport.width, rect.right));
  const bottom = Math.max(0, Math.min(viewport.height, rect.bottom));
  return { left, top, right, bottom, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
}

function evaluatePopupGeometry(rect, viewport, { minVisibleRatio = 0.8 } = {}) {
  if (!rect || rect.width <= 0 || rect.height <= 0) {
    return { ok: false, visibleRatio: 0, reason: '弹层宽高为 0（不可见）' };
  }
  const clipped = clampRectToViewport(rect, viewport);
  const visibleRatio = (clipped.width * clipped.height) / (rect.width * rect.height);
  if (visibleRatio < minVisibleRatio) {
    return {
      ok: false,
      visibleRatio,
      reason: `弹层仅 ${(visibleRatio * 100).toFixed(1)}% 在视口内（需 ≥${Math.round(minVisibleRatio * 100)}%）`,
    };
  }
  return { ok: true, visibleRatio, reason: null };
}

function comparePngRegion(beforeInput, afterInput, rect, viewport, { channelThreshold = 10, minChangedRatio = 0.01 } = {}) {
  const before = Buffer.isBuffer(beforeInput) ? decodePng(beforeInput) : beforeInput;
  const after = Buffer.isBuffer(afterInput) ? decodePng(afterInput) : afterInput;
  if (before.width !== after.width || before.height !== after.height) {
    return { ok: false, totalPixels: 0, changedPixels: 0, changedRatio: 0, reason: '点击前后截图尺寸不一致' };
  }
  const clipped = clampRectToViewport(rect, viewport);
  if (!clipped || clipped.width <= 0 || clipped.height <= 0) {
    return { ok: false, totalPixels: 0, changedPixels: 0, changedRatio: 0, reason: '目标弹层在视口内无有效区域' };
  }
  const sx = before.width / viewport.width;
  const sy = before.height / viewport.height;
  const x0 = Math.max(0, Math.floor(clipped.left * sx));
  const y0 = Math.max(0, Math.floor(clipped.top * sy));
  const x1 = Math.min(before.width, Math.ceil(clipped.right * sx));
  const y1 = Math.min(before.height, Math.ceil(clipped.bottom * sy));
  const totalPixels = Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
  if (!totalPixels) return { ok: false, totalPixels: 0, changedPixels: 0, changedRatio: 0, reason: '目标弹层像素区域为空' };

  let changedPixels = 0;
  const { width: w, rgba: a } = before;
  const b = after.rgba;
  for (let y = y0; y < y1; y += 1) {
    for (let idx = (y * w + x0) * 4, end = (y * w + x1) * 4; idx < end; idx += 4) {
      if (Math.abs(a[idx] - b[idx]) > channelThreshold
        || Math.abs(a[idx + 1] - b[idx + 1]) > channelThreshold
        || Math.abs(a[idx + 2] - b[idx + 2]) > channelThreshold) {
        changedPixels += 1;
      }
    }
  }
  const changedRatio = changedPixels / totalPixels;
  const ok = changedRatio >= minChangedRatio;
  return {
    ok,
    totalPixels,
    changedPixels,
    changedRatio,
    reason: ok ? null : `目标弹层区域像素几乎不变（仅 ${(changedRatio * 100).toFixed(2)}% 变化，需 ≥${(minChangedRatio * 100).toFixed(1)}%）`,
  };
}

function evaluateInvariantA({ domExpanded, rect, viewport, beforePng, afterPng, options = {} }) {
  if (!domExpanded) {
    return { status: 'FAIL', reasons: ['点击后 DOM 未进入展开状态'], metrics: { domExpanded: false } };
  }
  const reasons = [];
  const geo = evaluatePopupGeometry(rect, viewport, options);
  if (!geo.ok) reasons.push(geo.reason);
  const diff = geo.visibleRatio > 0
    ? comparePngRegion(beforePng, afterPng, rect, viewport, options)
    : { ok: false, changedRatio: 0, changedPixels: 0, totalPixels: 0, reason: null };
  if (geo.visibleRatio > 0 && !diff.ok && diff.reason) reasons.push(`DOM 显示展开但${diff.reason}`);
  return {
    status: reasons.length ? 'FAIL' : 'PASS',
    reasons,
    metrics: {
      domExpanded: true,
      visibleRatio: Number(geo.visibleRatio.toFixed(4)),
      changedRatio: Number((diff.changedRatio || 0).toFixed(4)),
      changedPixels: diff.changedPixels || 0,
      totalPixels: diff.totalPixels || 0,
    },
  };
}

function parsePos(token, free) {
  const s = String(token || '50%').trim();
  if (s.endsWith('%')) return Number.isFinite(Number.parseFloat(s)) ? free * (Number.parseFloat(s) / 100) : free * 0.5;
  if (s.endsWith('px')) return Number.isFinite(Number.parseFloat(s)) ? Number.parseFloat(s) : free * 0.5;
  if (s === 'left' || s === 'top') return 0;
  if (s === 'right' || s === 'bottom') return free;
  return free * 0.5;
}

function computeDrawnRect(img) {
  const pad = img.padding || {};
  const bdr = img.border || {};
  const cLeft = img.rect.left + (bdr.left || 0) + (pad.left || 0);
  const cTop = img.rect.top + (bdr.top || 0) + (pad.top || 0);
  const cW = Math.max(0, img.rect.width - (bdr.left || 0) - (bdr.right || 0) - (pad.left || 0) - (pad.right || 0));
  const cH = Math.max(0, img.rect.height - (bdr.top || 0) - (bdr.bottom || 0) - (pad.top || 0) - (pad.bottom || 0));
  if (cW <= 0 || cH <= 0 || !img.naturalWidth || !img.naturalHeight) {
    return { left: cLeft, top: cTop, right: cLeft, bottom: cTop, width: 0, height: 0 };
  }
  const fit = String(img.objectFit || 'fill').toLowerCase();
  const natRatio = img.naturalWidth / img.naturalHeight;
  let w = cW, h = cH;
  if (fit === 'contain' || fit === 'scale-down') {
    if (cW / cH > natRatio) { h = cH; w = cH * natRatio; } else { w = cW; h = cW / natRatio; }
    if (fit === 'scale-down') { w = Math.min(w, img.naturalWidth); h = Math.min(h, img.naturalHeight); }
  } else if (fit === 'none') {
    w = img.naturalWidth; h = img.naturalHeight;
  }
  const [px, py] = String(img.objectPosition || '50% 50%').trim().split(/\s+/);
  let left = cLeft + parsePos(px, cW - w);
  let top = cTop + parsePos(py || px, cH - h);
  let right = left + w;
  let bottom = top + h;
  if (fit === 'none') {
    left = Math.max(cLeft, left);
    top = Math.max(cTop, top);
    right = Math.min(cLeft + cW, right);
    bottom = Math.min(cTop + cH, bottom);
    w = Math.max(0, right - left);
    h = Math.max(0, bottom - top);
  }
  return { left, top, right, bottom, width: w, height: h };
}

function isSvgImage(img) {
  const src = String(img.src || img.currentSrc || '');
  return /^data:image\/svg\+xml/i.test(src) || /\.svg(?:[?#]|$)/i.test(src);
}

function evaluateImageAspect(img, { maxDistortion = 1.15 } = {}) {
  if (!img || !img.visible) return { skipped: true, reason: 'invisible' };
  if (!img.complete || !img.naturalWidth || !img.naturalHeight) return { skipped: true, reason: 'unloaded' };
  if (img.naturalWidth <= 2 && img.naturalHeight <= 2) return { skipped: true, reason: 'pixel' };
  const fit = String(img.objectFit || 'fill').toLowerCase();
  if (fit === 'cover') return { skipped: true, reason: 'object-fit:cover' };
  if (isSvgImage(img)) return { skipped: true, reason: 'svg' };
  const drawn = computeDrawnRect(img);
  if (drawn.width <= 1 || drawn.height <= 1) return { skipped: true, reason: 'tiny' };
  if (fit === 'none') return { skipped: false, ok: true, distortion: 1, drawnRect: drawn, reason: null };

  const natRatio = img.naturalWidth / img.naturalHeight;
  const drawnRatio = drawn.width / drawn.height;
  const distortion = Math.max(drawnRatio / natRatio, natRatio / drawnRatio);
  const ok = distortion <= maxDistortion;
  return {
    skipped: false,
    ok,
    distortion: Number(distortion.toFixed(3)),
    drawnRect: drawn,
    reason: ok ? null : `图片比例变形 ${distortion.toFixed(2)}x（容差 ${maxDistortion}x，natural=${img.naturalWidth}x${img.naturalHeight}，drawn=${Math.round(drawn.width)}x${Math.round(drawn.height)}）`,
  };
}

function evaluateLightboxImage(img, viewport, { overflowTolerancePx = 2, minVisibleAreaRatio = 0.9, maxDistortion = 1.15 } = {}) {
  if (!img || !img.visible || !img.rect || img.rect.width <= 0 || img.rect.height <= 0) {
    return { status: 'FAIL', reasons: ['灯箱当前图片不可见'], metrics: {} };
  }
  const drawn = computeDrawnRect(img);
  if (drawn.width <= 0 || drawn.height <= 0) {
    return { status: 'FAIL', reasons: ['灯箱当前图片绘制尺寸为 0'], metrics: {} };
  }
  const reasons = [];
  const maxOverflow = Math.max(0, -drawn.left, -drawn.top, drawn.right - viewport.width, drawn.bottom - viewport.height);
  if (maxOverflow > overflowTolerancePx) {
    reasons.push(`灯箱图片超出视口 ${Math.round(maxOverflow)}px（允许 ≤${overflowTolerancePx}px，绘制框 ${Math.round(drawn.width)}x${Math.round(drawn.height)}，视口 ${viewport.width}x${viewport.height}）`);
  }
  const clipped = clampRectToViewport(drawn, viewport);
  const visibleAreaRatio = (clipped.width * clipped.height) / (drawn.width * drawn.height);
  if (visibleAreaRatio < minVisibleAreaRatio) {
    reasons.push(`灯箱图片可见面积仅 ${(visibleAreaRatio * 100).toFixed(1)}%（需 ≥${Math.round(minVisibleAreaRatio * 100)}%）`);
  }
  const aspect = evaluateImageAspect(img, { maxDistortion });
  if (!aspect.skipped && !aspect.ok) reasons.push(aspect.reason);
  return {
    status: reasons.length ? 'FAIL' : 'PASS',
    reasons,
    metrics: {
      maxOverflowPx: Number(maxOverflow.toFixed(1)),
      visibleAreaRatio: Number(visibleAreaRatio.toFixed(4)),
      distortion: aspect.distortion ?? 1,
      drawnRect: { left: Math.round(drawn.left), top: Math.round(drawn.top), width: Math.round(drawn.width), height: Math.round(drawn.height) },
    },
  };
}

function evaluateLightboxSwipe({ mediaCount, isMobile, beforeScrollLeft, afterScrollLeft, viewportWidth, minRatio = 0.5 }) {
  if (!isMobile || mediaCount < 2) return { skipped: true, status: 'PASS', delta: 0, reason: null };
  const delta = Math.abs((afterScrollLeft ?? 0) - (beforeScrollLeft ?? 0));
  const threshold = viewportWidth * minRatio;
  if (delta <= threshold) {
    return { skipped: false, status: 'FAIL', delta: Math.round(delta), reason: `灯箱多图（${mediaCount} 张）横向翻页后 scrollLeft 仅变化 ${Math.round(delta)}px（需 >${Math.round(threshold)}px）` };
  }
  return { skipped: false, status: 'PASS', delta: Math.round(delta), reason: null };
}

function pickCenteredLightboxImage(images, viewportWidth) {
  const candidates = (images || []).filter(img => img && img.visible && img.rect && img.rect.width > 0 && img.rect.height > 0);
  if (!candidates.length) return null;
  const center = viewportWidth / 2;
  let best = candidates[0];
  let bestDist = Infinity;
  for (const img of candidates) {
    const mid = (img.rect.left + img.rect.right) / 2;
    const dist = Math.abs(mid - center);
    if (dist < bestDist) { bestDist = dist; best = img; }
  }
  return best;
}

function mergeRetryResult(first, second) {
  if (!first || !second) return second || first;
  if (second.infraBlocked) return second;
  const firstReasons = ['A', 'B', 'C'].flatMap(k => (first.invariants?.[k]?.reasons || []).map(r => `不变量 ${k}：${r}`));
  if (first.status === 'FAIL' && second.status !== 'FAIL') {
    const summary = firstReasons.length ? firstReasons.join('；') : '首次执行失败';
    return {
      ...second,
      status: 'WARN',
      retried: true,
      flaky: true,
      firstAttemptStatus: 'FAIL',
      firstAttemptReasons: firstReasons,
      firstAttemptScreenshots: first.screenshots || [],
      screenshots: [...new Set([...(first.screenshots || []), ...(second.screenshots || [])])],
      flakyWarning: `不稳定（首次失败、重试通过），首次失败原因：${summary}`,
    };
  }
  return {
    ...second,
    retried: true,
    flaky: false,
    firstAttemptStatus: first.status,
    firstAttemptReasons: firstReasons,
  };
}

function evaluateIosClipRisk(snapshot) {
  if (!snapshot || snapshot.position !== 'fixed' || snapshot.inTopLayer) {
    return { status: 'PASS', risk: false, reasons: [], message: null };
  }
  const reasons = [];
  for (const a of snapshot.ancestors || []) {
    if (a.inTopLayer) break;
    const hit = [];
    const ox = a.overflowX || a.overflow || 'visible';
    const oy = a.overflowY || a.overflow || 'visible';
    if (ox !== 'visible' || oy !== 'visible') hit.push(`overflow=${ox}/${oy}`);
    if (a.transform && a.transform !== 'none') hit.push(`transform=${a.transform}`);
    if (a.translate && a.translate !== 'none') hit.push(`translate=${a.translate}`);
    if (a.rotate && a.rotate !== 'none') hit.push(`rotate=${a.rotate}`);
    if (a.scale && a.scale !== 'none') hit.push(`scale=${a.scale}`);
    if (a.filter && a.filter !== 'none') hit.push(`filter=${a.filter}`);
    if (a.backdropFilter && a.backdropFilter !== 'none') hit.push(`backdrop-filter=${a.backdropFilter}`);
    if (a.perspective && a.perspective !== 'none') hit.push(`perspective=${a.perspective}`);
    if (a.contain && /(paint|layout|strict|content)/.test(a.contain)) hit.push(`contain=${a.contain}`);
    if (a.willChange && /(transform|translate|rotate|scale|filter|backdrop-filter|perspective|contain)/.test(a.willChange)) hit.push(`will-change=${a.willChange}`);
    if (a.clipPath && a.clipPath !== 'none') hit.push(`clip-path=${a.clipPath}`);
    if (hit.length) reasons.push(`${a.selector}（${hit.join(', ')}）`);
  }
  return reasons.length
    ? { status: 'WARN', risk: true, reasons, message: `iOS 上可能被裁剪：position:fixed 弹层未进入 top layer，祖先存在裁剪/包含块属性：${reasons.join('；')}` }
    : { status: 'PASS', risk: false, reasons: [], message: null };
}

function detectInfraBlock({ status, url = '', title = '', bodyText = '' } = {}) {
  if (status === 403 || status === 429) return { blocked: true, reason: `HTTP ${status}（限流或访问受限）` };
  const t = String(title || ''), u = String(url || ''), b = String(bodyText || '');
  if (/just a moment|attention required!?\s*\|\s*cloudflare|しばらくお待ちください|请稍候/i.test(t)) {
    return { blocked: true, reason: `Cloudflare 挑战页（${t.slice(0, 60)}）` };
  }
  if (/\/cdn-cgi\/challenge-platform/i.test(u) || /\/cdn-cgi\/challenge-platform|cf-browser-verification|_cf_chl_|challenges\.cloudflare\.com\/turnstile|続行するには接続の確認が必要です/i.test(b)) {
    return { blocked: true, reason: '检测到 Cloudflare 挑战页' };
  }
  if (/\/challenge(?:[?#]|$)/i.test(u) || /shopify-challenge__container/i.test(b)) {
    return { blocked: true, reason: '检测到 Shopify 人机验证挑战页' };
  }
  return { blocked: false, reason: null };
}

function evaluatePerfBudget(metrics, budget = {}) {
  if (!metrics || typeof metrics !== 'object') return { status: 'PASS', warnings: [] };
  const warnings = [];
  const kb = n => Math.round(n / 1024);
  if (typeof metrics.cls === 'number' && typeof budget.maxCls === 'number' && metrics.cls > budget.maxCls) {
    const src = metrics.clsSource ? `，首个偏移元素：${metrics.clsSource}` : '';
    warnings.push(`页面跳动 CLS ${metrics.cls.toFixed(3)} 超预算（>${budget.maxCls}${src}）`);
  }
  if (typeof metrics.fontCount === 'number' && typeof budget.maxFontCount === 'number' && metrics.fontCount > budget.maxFontCount) {
    warnings.push(`字体分片 ${metrics.fontCount} 个超预算（>${budget.maxFontCount}）`);
  }
  if (typeof metrics.fontBytes === 'number' && typeof budget.maxFontBytes === 'number' && metrics.fontBytes > budget.maxFontBytes) {
    warnings.push(`字体体积 ${kb(metrics.fontBytes)}KB 超预算（>${kb(budget.maxFontBytes)}KB）`);
  }
  if (typeof metrics.themeJsBytes === 'number' && typeof budget.maxThemeJsBytes === 'number' && metrics.themeJsBytes > budget.maxThemeJsBytes) {
    warnings.push(`主题 JS 体积 ${kb(metrics.themeJsBytes)}KB 超预算（>${kb(budget.maxThemeJsBytes)}KB）`);
  }
  if (typeof metrics.themeCssBytes === 'number' && typeof budget.maxThemeCssBytes === 'number' && metrics.themeCssBytes > budget.maxThemeCssBytes) {
    warnings.push(`主题 CSS 体积 ${kb(metrics.themeCssBytes)}KB 超预算（>${kb(budget.maxThemeCssBytes)}KB）`);
  }
  // LCP 毫秒数仅记录趋势，不设阈值告警。
  return { status: warnings.length ? 'WARN' : 'PASS', warnings };
}

function decodeHtmlEntities(text) {
  return String(text || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&#x27;/gi, "'");
}

const LEGAL_ENTITY_ALLOW = /H[・·.\s]*C[・·.\s]*L\s*株式会社|〒\s*\d{3}-\d{4}[^\n,。）)]*/g;

function evaluateHtmlLangLeak(html, lang, detectLeakFn, { maxHits = 5 } = {}) {
  const raw = String(html || '');
  const mainMatch = raw.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  const scope = mainMatch ? mainMatch[1] : raw;
  const stripped = scope
    .replace(/<(script|style|noscript|svg|template)\b[^>]*>[\s\S]*?<\/\1>/gi, '\n')
    .replace(/<\/(?:p|div|li|h[1-6]|tr|td|th|dt|dd|section|article|blockquote|label|button|a|span)>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  const chunks = decodeHtmlEntities(stripped)
    .split(/\n+/)
    .map(s => s.replace(LEGAL_ENTITY_ALLOW, ' ').replace(/\s+/g, ' ').trim())
    .filter(s => s.length >= 2);
  const hits = [];
  const seen = new Set();
  for (const chunk of chunks) {
    const found = detectLeakFn(chunk, lang);
    if (found && !seen.has(chunk)) {
      seen.add(chunk);
      hits.push({ found, text: chunk.slice(0, 60) });
      if (hits.length >= maxHits) break;
    }
  }
  return { status: hits.length ? 'WARN' : 'PASS', hits };
}

function evaluateZeroPriceTexts(texts = []) {
  const hits = [];
  for (const raw of texts) {
    const s = String(raw || '').replace(/\s+/g, ' ').trim();
    if (!s) continue;
    // 匹配独立的 ¥0 / ￥0 / ¥0.00（排除 ¥10 / ¥500 等正常价格）
    if (/(?:^|[^\d])[¥￥]\s*0(?:\.00)?(?=$|[^\d,.])/.test(s)) {
      hits.push(s.slice(0, 60));
    }
  }
  return { status: hits.length ? 'FAIL' : 'PASS', hits: [...new Set(hits)] };
}

function buildDeviceContextOptions(descriptor, browserLocale) {
  if (!descriptor || typeof descriptor !== 'object') throw new Error('缺少设备描述符');
  const { defaultBrowserType: _drop, ...rest } = descriptor;
  return { ...rest, locale: browserLocale };
}

function pruneRunDirectories(baseDir, keep = 30) {
  if (!fs.existsSync(baseDir)) return [];
  const dirs = fs.readdirSync(baseDir, { withFileTypes: true })
    .filter(e => e.isDirectory() && /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}/.test(e.name))
    .map(e => e.name)
    .sort((a, b) => b.localeCompare(a));
  const removed = [];
  for (const name of dirs.slice(Math.max(0, keep))) {
    fs.rmSync(path.join(baseDir, name), { recursive: true, force: true });
    removed.push(name);
  }
  return removed;
}

module.exports = {
  buildDeviceContextOptions,
  clampRectToViewport,
  comparePngRegion,
  computeDrawnRect,
  decodePng,
  detectInfraBlock,
  evaluateHtmlLangLeak,
  evaluateImageAspect,
  evaluateInvariantA,
  evaluateIosClipRisk,
  evaluateLightboxImage,
  evaluateLightboxSwipe,
  evaluatePerfBudget,
  evaluatePopupGeometry,
  evaluateZeroPriceTexts,
  isSvgImage,
  mergeRetryResult,
  pickCenteredLightboxImage,
  pruneRunDirectories,
};

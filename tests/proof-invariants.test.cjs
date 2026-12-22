const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const {
  buildDeviceContextOptions,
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
  mergeRetryResult,
  pickCenteredLightboxImage,
  pruneRunDirectories,
} = require('../scripts/proof-invariants.cjs');
const { detectLeak } = require('../scripts/proof-lang.cjs');

// 最小 PNG 编码辅助（只给测试生成合成图用，支持指定 filter 和 colorType 2/6）
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function makeTestPng(width, height, paintPixel, { colorType = 6, filter = 0 } = {}) {
  const channels = colorType === 2 ? 3 : 4;
  const stride = width * channels;
  const raw = Buffer.alloc(height * (stride + 1));
  const prev = new Uint8Array(stride);

  for (let y = 0; y < height; y += 1) {
    const curr = new Uint8Array(stride);
    for (let x = 0; x < width; x += 1) {
      const [r, g, b, a = 255] = paintPixel(x, y);
      curr[x * channels] = r;
      curr[x * channels + 1] = g;
      curr[x * channels + 2] = b;
      if (channels === 4) curr[x * channels + 3] = a;
    }
    const rowStart = y * (stride + 1);
    raw[rowStart] = filter;
    for (let i = 0; i < stride; i += 1) {
      const a = i >= channels ? curr[i - channels] : 0;
      const b = prev[i];
      const c = i >= channels ? prev[i - channels] : 0;
      let encoded = curr[i];
      if (filter === 1) encoded = (curr[i] - a) & 0xff;
      else if (filter === 2) encoded = (curr[i] - b) & 0xff;
      else if (filter === 3) encoded = (curr[i] - ((a + b) >> 1)) & 0xff;
      else if (filter === 4) encoded = (curr[i] - paeth(a, b, c)) & 0xff;
      raw[rowStart + 1 + i] = encoded;
    }
    prev.set(curr);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = colorType;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

test('decodePng accurately decodes RGB/RGBA across all 5 PNG filter types', () => {
  const paint = (x, y) => [(x * 37 + y * 13) & 0xff, (x * 7 + y * 53) & 0xff, (x * 19 + y * 29) & 0xff, 255];
  for (const colorType of [2, 6]) {
    for (const filter of [0, 1, 2, 3, 4]) {
      const buf = makeTestPng(12, 10, paint, { colorType, filter });
      const decoded = decodePng(buf);
      assert.equal(decoded.width, 12);
      assert.equal(decoded.height, 10);
      for (let y = 0; y < 10; y += 1) {
        for (let x = 0; x < 12; x += 1) {
          const idx = (y * 12 + x) * 4;
          const [r, g, b, a] = paint(x, y);
          assert.deepEqual([decoded.rgba[idx], decoded.rgba[idx + 1], decoded.rgba[idx + 2], decoded.rgba[idx + 3]], [r, g, b, a]);
        }
      }
    }
  }
});

test('Invariant A compares only target popup bbox and rejects unchanged or off-screen popups', () => {
  const viewport = { width: 100, height: 100 };
  const popupRect = { left: 50, top: 50, right: 90, bottom: 90, width: 40, height: 40 };

  const base = makeTestPng(200, 200, () => [250, 248, 244, 255]); // DPR=2
  // 只改弹层区域外的像素（左上角），弹层区域内无变化
  const changedOutsideOnly = makeTestPng(200, 200, (x, y) => (x < 60 && y < 60 ? [20, 20, 20, 255] : [250, 248, 244, 255]));
  // 弹层区域内出现深色文字/边框（约 25% 像素变化）
  const changedInside = makeTestPng(200, 200, (x, y) => (x >= 110 && x < 150 && y >= 110 && y < 150 ? [40, 40, 40, 255] : [250, 248, 244, 255]));

  const outsideRes = evaluateInvariantA({ domExpanded: true, rect: popupRect, viewport, beforePng: base, afterPng: changedOutsideOnly });
  assert.equal(outsideRes.status, 'FAIL');
  assert.equal(outsideRes.metrics.changedRatio, 0);

  const insideRes = evaluateInvariantA({ domExpanded: true, rect: popupRect, viewport, beforePng: base, afterPng: changedInside });
  assert.equal(insideRes.status, 'PASS');
  assert.ok(insideRes.metrics.changedRatio >= 0.2);

  // 弹层超过 20% 落在视口外 -> FAIL
  const clippedRect = { left: 75, top: 50, right: 115, bottom: 90, width: 40, height: 40 };
  const geo = evaluatePopupGeometry(clippedRect, viewport);
  assert.equal(geo.ok, false);
  assert.ok(geo.visibleRatio < 0.8);

  const clippedRes = evaluateInvariantA({ domExpanded: true, rect: clippedRect, viewport, beforePng: base, afterPng: changedInside });
  assert.equal(clippedRes.status, 'FAIL');

  const notExpanded = evaluateInvariantA({ domExpanded: false, rect: popupRect, viewport, beforePng: base, afterPng: changedInside });
  assert.equal(notExpanded.status, 'FAIL');
});

test('Invariant B computes drawn content box for object-fit: contain / scale-down and skips cover / SVG / invisible', () => {
  // 手机灯箱 post-#410：正方形图片放进 390x664 容器，object-fit: contain
  const containImg = {
    visible: true,
    complete: true,
    src: 'https://cdn.shopify.com/s/files/yarn.jpg',
    naturalWidth: 1000,
    naturalHeight: 1000,
    objectFit: 'contain',
    objectPosition: '50% 50%',
    rect: { left: 0, top: 0, right: 390, bottom: 664, width: 390, height: 664 },
  };
  const drawn = computeDrawnRect(containImg);
  assert.equal(Math.round(drawn.width), 390);
  assert.equal(Math.round(drawn.height), 390);
  assert.equal(Math.round(drawn.top), 137);
  const aspectContain = evaluateImageAspect(containImg);
  assert.equal(aspectContain.skipped, false);
  assert.equal(aspectContain.ok, true);
  assert.equal(aspectContain.distortion, 1);

  // scale-down（小图不放大）
  const scaleDownImg = {
    ...containImg,
    objectFit: 'scale-down',
    naturalWidth: 200,
    naturalHeight: 100,
  };
  const sdDrawn = computeDrawnRect(scaleDownImg);
  assert.equal(sdDrawn.width, 200);
  assert.equal(sdDrawn.height, 100);
  assert.equal(evaluateImageAspect(scaleDownImg).ok, true);

  // object-fit: fill 拉伸超过 1.15 -> FAIL；在 1.15 内 -> PASS
  const stretched = {
    ...containImg,
    objectFit: 'fill',
    rect: { left: 0, top: 0, right: 300, bottom: 200, width: 300, height: 200 },
  };
  assert.equal(evaluateImageAspect(stretched).ok, false);
  const withinTol = {
    ...containImg,
    objectFit: 'fill',
    rect: { left: 0, top: 0, right: 114, bottom: 100, width: 114, height: 100 },
  };
  assert.equal(evaluateImageAspect(withinTol).ok, true);

  // cover / SVG / invisible 跳过
  assert.equal(evaluateImageAspect({ ...stretched, objectFit: 'cover' }).skipped, true);
  assert.equal(evaluateImageAspect({ ...stretched, src: 'https://hitoami.com/icon.svg?v=1' }).skipped, true);
  assert.equal(evaluateImageAspect({ ...stretched, visible: false }).skipped, true);
});

test('Invariant B lightbox check fails pre-#410 oversized image and passes post-#410 contain image + swipe', () => {
  const mobileViewport = { width: 390, height: 664 };
  // PR #410 之前：1100x1100 按原图像素渲染，居中 scrollLeft 后左右和底部全部超出视口
  const pre410Img = {
    visible: true,
    complete: true,
    src: 'https://cdn.shopify.com/yarn.jpg',
    naturalWidth: 1100,
    naturalHeight: 1100,
    objectFit: 'fill',
    rect: { left: -355, top: 0, right: 745, bottom: 1100, width: 1100, height: 1100 },
  };
  const preRes = evaluateLightboxImage(pre410Img, mobileViewport);
  assert.equal(preRes.status, 'FAIL');
  assert.ok(preRes.reasons.some(r => r.includes('超出视口')));
  assert.ok(preRes.reasons.some(r => r.includes('可见面积')));

  // PR #410 之后：object-fit: contain 完整放入视口
  const post410Img = {
    visible: true,
    complete: true,
    src: 'https://cdn.shopify.com/yarn.jpg',
    naturalWidth: 1100,
    naturalHeight: 1100,
    objectFit: 'contain',
    objectPosition: '50% 50%',
    rect: { left: 0, top: 0, right: 390, bottom: 664, width: 390, height: 664 },
  };
  const postRes = evaluateLightboxImage(post410Img, mobileViewport);
  assert.equal(postRes.status, 'PASS');
  assert.equal(postRes.metrics.visibleAreaRatio, 1);

  // 横向翻页检查
  assert.equal(evaluateLightboxSwipe({ mediaCount: 4, isMobile: true, beforeScrollLeft: 0, afterScrollLeft: 390, viewportWidth: 390 }).status, 'PASS');
  assert.equal(evaluateLightboxSwipe({ mediaCount: 4, isMobile: true, beforeScrollLeft: 0, afterScrollLeft: 50, viewportWidth: 390 }).status, 'FAIL');
  assert.equal(evaluateLightboxSwipe({ mediaCount: 1, isMobile: true, beforeScrollLeft: 0, afterScrollLeft: 0, viewportWidth: 390 }).skipped, true);
  assert.equal(evaluateLightboxSwipe({ mediaCount: 4, isMobile: false, beforeScrollLeft: 0, afterScrollLeft: 0, viewportWidth: 1440 }).skipped, true);
});

test('Invariant D flags iOS clipping risk for non-top-layer fixed popups under overflow/containing-block ancestors', () => {
  // PR #410 前：overflow-x: auto 横向筛选行里的 position:fixed 弹层，未进 top layer -> WARN
  const pre410 = evaluateIosClipRisk({
    position: 'fixed',
    inTopLayer: false,
    ancestors: [
      { selector: 'details.yfb__menu', inTopLayer: false, overflowX: 'visible', overflowY: 'visible', transform: 'none', filter: 'none', contain: 'none' },
      { selector: 'div.yfb__filters', inTopLayer: false, overflowX: 'auto', overflowY: 'auto', transform: 'none', filter: 'none', contain: 'none' },
    ],
  });
  assert.equal(pre410.status, 'WARN');
  assert.equal(pre410.risk, true);
  assert.match(pre410.message, /iOS 上可能被裁剪/);

  // PR #410 后：Popover API 进入 top layer（:popover-open）-> PASS
  const post410 = evaluateIosClipRisk({
    position: 'fixed',
    inTopLayer: true,
    ancestors: [
      { selector: 'div.yfb__filters', inTopLayer: false, overflowX: 'auto', overflowY: 'auto', transform: 'none', filter: 'none', contain: 'none' },
    ],
  });
  assert.equal(post410.status, 'PASS');
  assert.equal(post410.risk, false);

  // 祖先含 transform / contain: paint -> WARN
  const transformAncestor = evaluateIosClipRisk({
    position: 'fixed',
    inTopLayer: false,
    ancestors: [
      { selector: 'div.wrapper', inTopLayer: false, overflowX: 'visible', overflowY: 'visible', transform: 'translateX(0px)', filter: 'none', contain: 'paint' },
    ],
  });
  assert.equal(transformAncestor.status, 'WARN');
  assert.match(transformAncestor.reasons[0], /transform/);
  assert.match(transformAncestor.reasons[0], /contain/);

  // 非 fixed 定位不触发
  assert.equal(evaluateIosClipRisk({ position: 'absolute', inTopLayer: false, ancestors: [{ selector: 'div', overflowX: 'hidden', overflowY: 'hidden' }] }).status, 'PASS');

  // 独立的 translate / rotate / scale 属性同样建立包含块 -> WARN
  for (const [prop, val] of [['translate', '0px 8px'], ['rotate', '15deg'], ['scale', '1.05']]) {
    const res = evaluateIosClipRisk({
      position: 'fixed',
      inTopLayer: false,
      ancestors: [{ selector: 'div.anim-wrap', inTopLayer: false, overflowX: 'visible', overflowY: 'visible', transform: 'none', [prop]: val }],
    });
    assert.equal(res.status, 'WARN');
    assert.match(res.reasons[0], new RegExp(`${prop}=${val.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
  }
});

test('mergeRetryResult turns first-FAIL then retry-PASS into WARN preserving first failure details and screenshots', () => {
  const first = {
    page: 'pdp',
    viewport: 'iphone',
    status: 'FAIL',
    invariants: {
      A: { status: 'PASS', reasons: [] },
      B: { status: 'FAIL', reasons: ['灯箱图片超出视口 120px'] },
      C: { status: 'PASS', reasons: [] },
      D: { status: 'PASS', reasons: [] },
    },
    screenshots: ['shots/iphone-pdp-fail.png'],
  };
  const secondPass = {
    page: 'pdp',
    viewport: 'iphone',
    status: 'PASS',
    invariants: {
      A: { status: 'PASS', reasons: [] },
      B: { status: 'PASS', reasons: [] },
      C: { status: 'PASS', reasons: [] },
      D: { status: 'PASS', reasons: [] },
    },
    screenshots: [],
  };

  const mergedFlaky = mergeRetryResult(first, secondPass);
  assert.equal(mergedFlaky.status, 'WARN');
  assert.equal(mergedFlaky.retried, true);
  assert.equal(mergedFlaky.flaky, true);
  assert.equal(mergedFlaky.firstAttemptStatus, 'FAIL');
  assert.deepEqual(mergedFlaky.firstAttemptScreenshots, ['shots/iphone-pdp-fail.png']);
  assert.deepEqual(mergedFlaky.screenshots, ['shots/iphone-pdp-fail.png']);
  assert.match(mergedFlaky.flakyWarning, /不稳定.*不变量 B：灯箱图片超出视口 120px/);

  // 两次都失败仍为 FAIL
  const secondFail = { ...secondPass, status: 'FAIL', screenshots: ['shots/iphone-pdp-try2-fail.png'] };
  const mergedFail = mergeRetryResult(first, secondFail);
  assert.equal(mergedFail.status, 'FAIL');
  assert.equal(mergedFail.flaky, false);
  assert.equal(mergedFail.retried, true);
});

test('pickCenteredLightboxImage selects the post-swipe slide and evaluates it with evaluateLightboxImage', () => {
  const viewport = { width: 390, height: 664 };
  // 翻页后：第 1 张已滚到左侧视口外，第 2 张居中但被横向拉伸变形
  const slide1 = {
    visible: true, complete: true, src: 'https://cdn.shopify.com/1.jpg',
    naturalWidth: 1000, naturalHeight: 1000, objectFit: 'contain',
    rect: { left: -390, top: 0, right: 0, bottom: 664, width: 390, height: 664 },
  };
  const slide2Bad = {
    visible: true, complete: true, src: 'https://cdn.shopify.com/2.jpg',
    naturalWidth: 1000, naturalHeight: 1000, objectFit: 'fill',
    rect: { left: 0, top: 0, right: 390, bottom: 664, width: 390, height: 664 },
  };
  const slide2Good = { ...slide2Bad, objectFit: 'contain', objectPosition: '50% 50%' };

  const pickedBad = pickCenteredLightboxImage([slide1, slide2Bad], viewport.width);
  assert.equal(pickedBad.src, slide2Bad.src);
  assert.equal(evaluateLightboxImage(pickedBad, viewport).status, 'FAIL');

  const pickedGood = pickCenteredLightboxImage([slide1, slide2Good], viewport.width);
  assert.equal(pickedGood.src, slide2Good.src);
  assert.equal(evaluateLightboxImage(pickedGood, viewport).status, 'PASS');
});

test('detectInfraBlock catches 403/429, EN/JA/ZH Cloudflare challenge, and Shopify captcha without false positives', () => {
  assert.equal(detectInfraBlock({ status: 403 }).blocked, true);
  assert.equal(detectInfraBlock({ status: 429 }).blocked, true);
  assert.equal(detectInfraBlock({ status: 200, title: 'Just a moment...' }).blocked, true);
  assert.equal(detectInfraBlock({ status: 503, title: 'しばらくお待ちください...' }).blocked, true);
  assert.equal(detectInfraBlock({ status: 200, title: '请稍候...' }).blocked, true);
  assert.equal(detectInfraBlock({ status: 200, bodyText: '<p>続行するには接続の確認が必要です</p>' }).blocked, true);
  assert.equal(detectInfraBlock({ status: 200, bodyText: '<script>window._cf_chl_opt={}</script>' }).blocked, true);
  assert.equal(detectInfraBlock({ status: 200, bodyText: '<script src="/cdn-cgi/challenge-platform/h/b"></script>' }).blocked, true);
  assert.equal(detectInfraBlock({ status: 200, url: 'https://hitoami.com/challenge' }).blocked, true);
  assert.equal(detectInfraBlock({ status: 200, title: 'hitoami', url: 'https://hitoami.com/', bodyText: '<main>毛糸</main>' }).blocked, false);

  const iosReproSrc = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'ios-sim-repro.cjs'), 'utf8');
  assert.match(iosReproSrc, /detectInfraBlock/);
});

test('evaluatePerfBudget only emits WARN for deterministic code budgets and never thresholds LCP', () => {
  const budget = { maxCls: 0.1, maxFontCount: 10, maxFontBytes: 300 * 1024, maxThemeJsBytes: 200 * 1024, maxThemeCssBytes: 150 * 1024 };
  const ok = evaluatePerfBudget({
    cls: 0.02, clsSource: '', lcpMs: 9500, fontCount: 8, fontBytes: 250 * 1024, themeJsBytes: 180 * 1024, themeCssBytes: 120 * 1024,
  }, budget);
  assert.equal(ok.status, 'PASS');
  assert.deepEqual(ok.warnings, []);

  const over = evaluatePerfBudget({
    cls: 0.18, clsSource: 'header.site-header', lcpMs: 800, fontCount: 14, fontBytes: 980 * 1024, themeJsBytes: 260 * 1024, themeCssBytes: 210 * 1024,
  }, budget);
  assert.equal(over.status, 'WARN');
  assert.equal(over.warnings.length, 5);
  assert.ok(over.warnings.some(w => w.includes('CLS 0.180') && w.includes('header.site-header')));
  assert.ok(over.warnings.some(w => w.includes('字体分片 14')));
});

test('evaluateHtmlLangLeak inspects main content chunks and ignores scripts/header/legal entity', () => {
  const cleanZh = '<header>カート</header><main><script>const s = "カート";</script><h1>关于我们</h1><p>由 H・C・L株式会社（〒103-0023 東京都中央区日本橋本町）运营。</p></main>';
  assert.equal(evaluateHtmlLangLeak(cleanZh, 'zh', detectLeak).status, 'PASS');

  const dirtyZh = '<main><h1>关于我们</h1><p>カートに追加してください</p></main>';
  const res = evaluateHtmlLangLeak(dirtyZh, 'zh', detectLeak);
  assert.equal(res.status, 'WARN');
  assert.equal(res.hits[0].found, 'ja');
});

test('evaluateZeroPriceTexts flags standalone ¥0 without false positives on normal prices', () => {
  assert.equal(evaluateZeroPriceTexts(['¥531', '¥1,200', '¥500から', '￥200']).status, 'PASS');
  const bad = evaluateZeroPriceTexts(['商品名 · ¥0', '￥0.00', '¥531']);
  assert.equal(bad.status, 'FAIL');
  assert.equal(bad.hits.length, 2);
});

test('buildDeviceContextOptions strips defaultBrowserType for Chromium iPhone emulation', () => {
  const opts = buildDeviceContextOptions({
    userAgent: 'iPhone UA',
    viewport: { width: 390, height: 664 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    defaultBrowserType: 'webkit',
  }, 'ja-JP');
  assert.equal('defaultBrowserType' in opts, false);
  assert.equal(opts.isMobile, true);
  assert.equal(opts.hasTouch, true);
  assert.equal(opts.deviceScaleFactor, 3);
  assert.equal(opts.locale, 'ja-JP');
});

const { parseArgs } = require('../scripts/proof.cjs');
const {
  clampConcurrency,
  resolvePatrolTarget,
} = require('../scripts/ui-patrol.cjs');

test('resolvePatrolTarget defaults --live and bare invocation to https://hitoami.com and reuses proof preview validation', () => {
  assert.deepEqual(resolvePatrolTarget(parseArgs(['--live']), {}), {
    baseUrl: 'https://hitoami.com',
    live: true,
    previewThemeId: '',
  });
  assert.deepEqual(resolvePatrolTarget(parseArgs([]), {}), {
    baseUrl: 'https://hitoami.com',
    live: true,
    previewThemeId: '',
  });
  assert.deepEqual(resolvePatrolTarget(parseArgs(['--preview', '191276581177']), {}), {
    baseUrl: 'https://hitoami.com',
    live: true,
    previewThemeId: '191276581177',
  });
  assert.throws(() => resolvePatrolTarget(parseArgs(['--preview', 'abc']), {}), /应为数字/);
  assert.equal(clampConcurrency(1), 1);
  assert.equal(clampConcurrency(2), 2);
  assert.equal(clampConcurrency(8), 2);
  assert.equal(clampConcurrency(0), 1);
});

test('pruneRunDirectories keeps only the newest N timestamped directories', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'patrol-prune-'));
  try {
    for (let i = 1; i <= 35; i += 1) {
      const day = String(i).padStart(2, '0');
      fs.mkdirSync(path.join(tmp, `2026-11-${day}T00-00-00Z`));
    }
    fs.mkdirSync(path.join(tmp, 'keep-non-timestamp'));
    const removed = pruneRunDirectories(tmp, 30);
    assert.equal(removed.length, 5);
    assert.deepEqual(removed.sort(), [
      '2026-11-01T00-00-00Z',
      '2026-11-02T00-00-00Z',
      '2026-11-03T00-00-00Z',
      '2026-11-04T00-00-00Z',
      '2026-11-05T00-00-00Z',
    ]);
    assert.equal(fs.existsSync(path.join(tmp, 'keep-non-timestamp')), true);
    assert.equal(fs.existsSync(path.join(tmp, '2026-11-35T00-00-00Z')), true);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('ui-patrol explicitly waits for active lightbox image without offscreen lbImgs[0] fallback and collects wire bytes', () => {
  const patrolSrc = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'ui-patrol.cjs'), 'utf8');
  assert.match(patrolSrc, /async function waitForLightboxActiveImage\(/);
  assert.match(patrolSrc, /state\.img\.currentSrc && state\.img\.complete && state\.img\.naturalWidth > 0/);
  assert.doesNotMatch(patrolSrc, /\|\|\s*lbImgs\[0\]/, 'must not silently fall back to offscreen lbImgs[0]');
  assert.match(patrolSrc, /themeJsWireBytes/);
  assert.match(patrolSrc, /themeCssWireBytes/);
  assert.match(patrolSrc, /fontWireBytes/);
  assert.match(patrolSrc, /fontCssBytes/);
});

test('build-fonts.py hot pool includes live PDP overflow characters and storefront scanning option', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'build-fonts.py'), 'utf8');
  assert.match(src, /--storefront-url/);
  assert.match(src, /fetch_storefront_heading_texts/);
  for (const ch of ['光', '花', '沢', '北', '欧', '風', '♡', '寄']) {
    assert.ok(src.includes(ch), `build-fonts.py hot pool should include ${ch}`);
  }
});

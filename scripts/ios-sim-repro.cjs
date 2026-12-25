#!/usr/bin/env node
'use strict';

/* Reusable iOS Simulator + safaridriver reproduction & verification harness.
 * Real iPhone bugs (WKWebView / iOS WebKit fixed layers, overflow clipping, visualViewport,
 * UA-gated UI, computed styles) cannot be trusted to Playwright WebKit.
 *
 * Usage:
 *   npm run ios:repro -- --preview <theme_id>
 *   npm run ios:repro -- --url https://hitoami.com/zh-jp --scenario cart-address-paste
 *   npm run ios:repro -- --preview <theme_id> --scenario open --eval-file /path/to/probe.js
 *
 * Notes:
 * - Output (PNG screenshots + report.json) defaults to .proof/ios-sim (gitignored).
 * - Immediately stops if Cloudflare challenge appears.
 * - safaridriver automated sessions suppress the on-screen iOS software keyboard by WebKit design;
 *   computed-style, fixed-layer, scroll-container, UA, and touch-focus probes run directly here,
 *   while physical keyboard typing should still get a quick real-device spot check.
 */

const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function parseArgs(argv) {
  const args = {
    url: '',
    preview: '',
    lang: 'zh',
    scenario: 'cart-address-paste',
    evalFile: '',
    device: '',
    out: path.resolve(process.cwd(), '.proof/ios-sim'),
    keepBooted: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--url') args.url = argv[++i] || '';
    else if (a === '--preview') args.preview = argv[++i] || '';
    else if (a === '--lang') args.lang = argv[++i] || 'zh';
    else if (a === '--scenario') args.scenario = argv[++i] || 'cart-address-paste';
    else if (a === '--eval-file') args.evalFile = argv[++i] || '';
    else if (a === '--device') args.device = argv[++i] || '';
    else if (a === '--out') args.out = path.resolve(process.cwd(), argv[++i] || '.proof/ios-sim');
    else if (a === '--keep-booted') args.keepBooted = true;
    else if (a === '--help' || a === '-h') {
      console.log(`Usage: npm run ios:repro -- [--preview <theme_id> | --url <url>] [--lang zh|ja|en] [--scenario cart-address-paste|open] [--eval-file <path>] [--device <name|udid>] [--out <dir>] [--keep-booted]`);
      process.exit(0);
    }
  }
  return args;
}

function buildTargetUrl(args) {
  if (args.url) return args.url;
  const langPaths = { ja: '/', zh: '/zh', en: '/en' };
  const p = langPaths[args.lang] || '/zh';
  const base = `https://hitoami.com${p}`;
  if (!args.preview) return base;
  const sep = base.includes('?') ? '&' : '?';
  return `${base}${sep}preview_theme_id=${encodeURIComponent(args.preview)}`;
}

function findFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

function selectSimulator(requested) {
  const raw = execFileSync('xcrun', ['simctl', 'list', 'devices', 'available', '-j'], { encoding: 'utf8' });
  const parsed = JSON.parse(raw);
  const all = [];
  for (const [runtime, list] of Object.entries(parsed.devices || {})) {
    if (!runtime.includes('iOS')) continue;
    for (const d of list || []) {
      if (d.isAvailable === false) continue;
      all.push({ ...d, runtime });
    }
  }
  if (!all.length) {
    throw new Error('No available iOS Simulator found. Install an iOS Simulator runtime in Xcode.');
  }
  if (requested) {
    const match = all.find((d) => d.udid === requested || d.name === requested || d.name.includes(requested));
    if (!match) throw new Error(`Requested iOS Simulator "${requested}" not found.`);
    return match;
  }
  const bootedIphone = all.find((d) => d.state === 'Booted' && /^iPhone\b/.test(d.name));
  if (bootedIphone) return bootedIphone;
  const iphones = all.filter((d) => /^iPhone\b/.test(d.name));
  const pro = iphones.find((d) => /Pro$/.test(d.name));
  return pro || iphones[0] || all[0];
}

function ensureBooted(device) {
  const wasBooted = device.state === 'Booted';
  if (!wasBooted) {
    execFileSync('xcrun', ['simctl', 'boot', device.udid], { stdio: 'ignore' });
  }
  execFileSync('xcrun', ['simctl', 'bootstatus', device.udid, '-b'], { stdio: 'ignore' });
  execFileSync(
    'xcrun',
    ['simctl', 'spawn', device.udid, 'defaults', 'write', 'com.apple.WebInspector', 'RemoteAutomationEnabled', '-bool', 'YES'],
    { stdio: 'ignore' }
  );
  return { wasBooted };
}

function takeScreenshot(udid, outPath) {
  execFileSync('xcrun', ['simctl', 'io', udid, 'screenshot', outPath], { stdio: 'ignore' });
  return outPath;
}

async function createWdClient(port) {
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`${base}/status`);
      if (res.ok) break;
    } catch {}
    await sleep(250);
  }
  return async function wd(method, urlPath, body) {
    const res = await fetch(`${base}${urlPath}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(`WebDriver ${method} ${urlPath} failed (${res.status}): ${JSON.stringify(json)}`);
    }
    return json.value;
  };
}

async function runCartAddressPasteScenario(wd, sessionId, udid, outDir) {
  await wd('POST', `/session/${sessionId}/execute/sync`, {
    script: `window.scrollTo(0, 600); return window.scrollY;`,
    args: [],
  });
  await sleep(400);

  const addResult = await wd('POST', `/session/${sessionId}/execute/async`, {
    script: `
      const done = arguments[arguments.length - 1];
      (async () => {
        try {
          const pData = await (await fetch('/products.json?limit=15')).json();
          let variantId = null;
          for (const p of (pData.products || [])) {
            const v = (p.variants || []).find((x) => x.available);
            if (v) { variantId = v.id; break; }
          }
          if (!variantId) return done({ ok: false, error: 'no available variant found' });
          const drawer = document.querySelector('cart-drawer');
          const sections = drawer ? drawer.getSectionsToRender().map((s) => s.id) : ['cart-drawer', 'cart-icon-bubble'];
          const added = await (await fetch('/cart/add.js', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({ items: [{ id: variantId, quantity: 1 }], sections, sections_url: window.location.pathname }),
          })).json();
          if (drawer) {
            drawer.classList.remove('is-empty');
            drawer.renderContents({ ...added, id: variantId });
          }
          done({ ok: true, variantId });
        } catch (err) {
          done({ ok: false, error: String(err) });
        }
      })();
    `,
    args: [],
  });
  if (!addResult?.ok) throw new Error(`Failed to open cart drawer: ${JSON.stringify(addResult)}`);
  await sleep(1600);

  await wd('POST', `/session/${sessionId}/execute/sync`, {
    script: `
      const expand = document.querySelector('cart-drawer [data-addr-expand]');
      if (expand) expand.click();
      const items = document.querySelector('cart-drawer cart-drawer-items');
      if (items) items.scrollTop = items.scrollHeight;
    `,
    args: [],
  });
  await sleep(700);

  const shotExpanded = takeScreenshot(udid, path.join(outDir, '01-drawer-expanded.png'));

  const checks = await wd('POST', `/session/${sessionId}/execute/async`, {
    script: `
      const done = arguments[arguments.length - 1];
      (async () => {
        const drawer = document.querySelector('cart-drawer');
        const inner = drawer?.querySelector('.drawer__inner');
        const items = drawer?.querySelector('cart-drawer-items');
        const footer = drawer?.querySelector('.drawer__footer');
        const ta = drawer?.querySelector('[data-addr-input]');
        const pasteBtn = drawer?.querySelector('[data-addr-paste-btn]');
        const iosNote = drawer?.querySelector('[data-addr-ios-note]');
        const status = drawer?.querySelector('[data-addr-status]');
        const r = (el) => {
          if (!el) return null;
          const b = el.getBoundingClientRect();
          return { top: Math.round(b.top), bottom: Math.round(b.bottom), height: Math.round(b.height), width: Math.round(b.width) };
        };

        // Regression probe 1: setting legacy --vvt/--vvh vars must not shift or shrink cart-drawer
        const root = document.documentElement;
        root.style.setProperty('--vvt', '180px');
        root.style.setProperty('--vvh', '400px');
        const legacyVarProbe = {
          top: getComputedStyle(drawer).top,
          height: getComputedStyle(drawer).height,
          rectTop: Math.round(drawer.getBoundingClientRect().top),
          rectHeight: Math.round(drawer.getBoundingClientRect().height),
        };
        root.style.removeProperty('--vvt');
        root.style.removeProperty('--vvh');

        // Regression probe 2: denying clipboard on coarse pointer must show guidance WITHOUT focusing textarea
        const origClip = navigator.clipboard;
        let deniedFocusedTa = null;
        let deniedStatusText = '';
        try {
          if (ta && document.activeElement === ta) ta.blur();
          Object.defineProperty(navigator, 'clipboard', {
            configurable: true,
            value: { readText: () => Promise.reject(new DOMException('Denied', 'NotAllowedError')) },
          });
          pasteBtn?.click();
          await new Promise((res) => setTimeout(res, 150));
          deniedFocusedTa = document.activeElement === ta;
          deniedStatusText = (status?.textContent || '').trim();
        } finally {
          if (origClip !== undefined) {
            try { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: origClip }); } catch {}
          }
        }

        const csDrawer = getComputedStyle(drawer);
        const csInner = getComputedStyle(inner);
        const csItems = getComputedStyle(items);
        const csFooter = getComputedStyle(footer);
        const csTa = getComputedStyle(ta);

        done({
          userAgent: navigator.userAgent,
          innerWidth: window.innerWidth,
          innerHeight: window.innerHeight,
          vv: window.visualViewport
            ? { height: Math.round(window.visualViewport.height), offsetTop: Math.round(window.visualViewport.offsetTop), scale: window.visualViewport.scale }
            : null,
          rootKeyboardOpenAttr: root.dataset.keyboardOpen || null,
          pointerCoarse: window.matchMedia('(pointer: coarse)').matches,
          landscapeShortMedia: window.matchMedia('(max-height: 480px) and (min-width: 600px)').matches,
          drawerStyle: { top: csDrawer.top, height: csDrawer.height, overflow: csDrawer.overflow },
          innerStyle: { height: csInner.height, overflowY: csInner.overflowY },
          itemsStyle: { overflowY: csItems.overflowY, scrollTop: Math.round(items.scrollTop), scrollHeight: items.scrollHeight },
          footerDisplay: csFooter.display,
          textareaFontSize: csTa.fontSize,
          iosNoteVisible: Boolean(iosNote && !iosNote.hidden && getComputedStyle(iosNote).display !== 'none'),
          iosNoteText: (iosNote?.textContent || '').trim(),
          rects: { drawer: r(drawer), inner: r(inner), items: r(items), footer: r(footer), ta: r(ta) },
          legacyVarProbe,
          deniedClipboardProbe: { focusedTextarea: deniedFocusedTa, statusText: deniedStatusText },
        });
      })();
    `,
    args: [],
  });

  const shotAfterDenied = takeScreenshot(udid, path.join(outDir, '02-after-denied-paste.png'));

  const failures = [];
  if (checks.legacyVarProbe.rectTop !== 0) {
    failures.push(`drawer shifted when --vvt set: rectTop=${checks.legacyVarProbe.rectTop}`);
  }
  if (checks.legacyVarProbe.rectHeight < checks.innerHeight - 2) {
    failures.push(`drawer shrunk when --vvh set: rectHeight=${checks.legacyVarProbe.rectHeight} vs innerHeight=${checks.innerHeight}`);
  }
  if (checks.itemsStyle.overflowY !== 'auto' && checks.itemsStyle.overflowY !== 'scroll') {
    failures.push(`cart-drawer-items should remain scroll container on portrait iOS, got overflowY=${checks.itemsStyle.overflowY}`);
  }
  if (parseFloat(checks.textareaFontSize) < 16) {
    failures.push(`textarea font-size < 16px (${checks.textareaFontSize}) risks iOS focus zoom`);
  }
  if (!checks.iosNoteVisible || !checks.iosNoteText) {
    failures.push(`iOS Paste confirmation hint not visible on real iOS WebKit`);
  }
  if (checks.pointerCoarse && checks.deniedClipboardProbe.focusedTextarea) {
    failures.push(`denied clipboard read forcibly focused textarea on touch iOS`);
  }
  if (!checks.deniedClipboardProbe.statusText) {
    failures.push(`denied clipboard read did not show fallback guidance text`);
  }

  return {
    ok: failures.length === 0,
    failures,
    screenshots: [shotExpanded, shotAfterDenied],
    checks,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const targetUrl = buildTargetUrl(args);
  fs.mkdirSync(args.out, { recursive: true });

  const device = selectSimulator(args.device);
  const { wasBooted } = ensureBooted(device);
  const port = await findFreePort();
  const driver = spawn('/System/Cryptexes/App/usr/bin/safaridriver', ['-p', String(port)], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let sessionId = null;
  let result = null;
  try {
    const wd = await createWdClient(port);
    const session = await wd('POST', '/session', {
      capabilities: {
        alwaysMatch: {
          browserName: 'safari',
          platformName: 'iOS',
          'safari:useSimulator': true,
          'safari:deviceUDID': device.udid,
        },
      },
    });
    sessionId = session.sessionId;

    await wd('POST', `/session/${sessionId}/url`, { url: targetUrl });
    await sleep(3000);

    const title = await wd('GET', `/session/${sessionId}/title`);
    const { detectInfraBlock } = require('./proof-invariants.cjs');
    const block = detectInfraBlock({ title: title || '' });
    if (block.blocked) {
      throw new Error(`Stopped: ${block.reason} (title="${title}"). Do not bypass.`);
    }

    if (args.evalFile) {
      const code = fs.readFileSync(path.resolve(process.cwd(), args.evalFile), 'utf8');
      const evalOutput = await wd('POST', `/session/${sessionId}/execute/async`, {
        script: `const done = arguments[arguments.length - 1]; (async () => { ${code} })().catch((e) => done({ error: String(e) }));`,
        args: [],
      });
      const shot = takeScreenshot(device.udid, path.join(args.out, 'eval-result.png'));
      result = { ok: !evalOutput?.error, evalOutput, screenshots: [shot] };
    } else if (args.scenario === 'cart-address-paste') {
      result = await runCartAddressPasteScenario(wd, sessionId, device.udid, args.out);
    } else {
      const shot = takeScreenshot(device.udid, path.join(args.out, '01-open.png'));
      result = { ok: true, title, screenshots: [shot] };
    }

    const report = {
      timestamp: new Date().toISOString(),
      targetUrl,
      device: { name: device.name, udid: device.udid, runtime: device.runtime },
      scenario: args.evalFile ? `eval:${args.evalFile}` : args.scenario,
      ...result,
    };
    const reportPath = path.join(args.out, 'report.json');
    fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
    console.log(JSON.stringify({ ok: report.ok, reportPath, screenshots: report.screenshots, failures: report.failures || [] }, null, 2));
    if (!report.ok) process.exitCode = 1;
  } finally {
    if (sessionId) {
      try {
        const wd = await createWdClient(port);
        await wd('DELETE', `/session/${sessionId}`);
      } catch {}
    }
    driver.kill('SIGTERM');
    if (!wasBooted && !args.keepBooted) {
      try { execFileSync('xcrun', ['simctl', 'shutdown', device.udid], { stdio: 'ignore' }); } catch {}
    }
  }
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});

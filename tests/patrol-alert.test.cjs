const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  ALERT_MENTION,
  STATE_ALERT_MARKER,
  STATE_RECOVERED_MARKER,
  detectActiveAlertFromIssue,
  evaluatePatrolAlert,
  extractFailedItems,
  formatPatrolComment,
} = require('../scripts/patrol-alert.cjs');

function makeResult({ page = 'home', viewport = 'iphone', locale = 'ja', action = '首页导航展开', status = 'PASS', failedInvariants = {}, warnings = [] } = {}) {
  const invariants = {
    A: { status: 'PASS', reasons: [], metrics: {} },
    B: { status: 'PASS', reasons: [], metrics: {} },
    C: { status: 'PASS', reasons: [], warnings },
    D: { status: 'PASS', reasons: [], message: null },
  };
  for (const [k, reasons] of Object.entries(failedInvariants)) {
    invariants[k] = { ...invariants[k], status: 'FAIL', reasons };
  }
  const hasFail = Object.keys(failedInvariants).length > 0;
  return {
    page,
    viewport,
    locale,
    url: `https://hitoami.com/${page === 'home' ? '' : page}`,
    action,
    status: hasFail ? 'FAIL' : status,
    invariants,
    screenshots: [],
    infraBlocked: false,
    infraReason: null,
    retried: false,
  };
}

function makeReport(results, { overall, infraAborted = false, infraReason = null, targetLabel = 'https://hitoami.com（线上 --live）' } = {}) {
  const counts = { PASS: 0, WARN: 0, FAIL: 0, INFRA_WARN: 0 };
  for (const r of results) counts[r.status] = (counts[r.status] || 0) + 1;
  const computedOverall = overall || (infraAborted ? 'INFRA_WARN' : (counts.FAIL > 0 ? 'FAIL' : (counts.WARN > 0 ? 'WARN' : 'PASS')));
  return {
    meta: { time: '2026-12-01T00:30:00.000Z', targetLabel, infraAborted, infraReason },
    summary: { overall: computedOverall, counts },
    results,
  };
}

test('同一项（页面+视口+不变量）连续两次 FAIL 触发告警并包含原因、链接与 @NanakoAmber', () => {
  const prev = makeReport([
    makeResult({ page: 'pdp', viewport: 'iphone', action: '商品页灯箱打开与横向翻页', failedInvariants: { B: ['灯箱图片超出视口 40px'] } }),
    makeResult({ page: 'home', viewport: 'desktop', status: 'PASS' }),
  ]);
  const curr = makeReport([
    makeResult({ page: 'pdp', viewport: 'iphone', action: '商品页灯箱打开与横向翻页', failedInvariants: { B: ['灯箱图片超出视口 42px'] } }),
    makeResult({ page: 'home', viewport: 'desktop', status: 'PASS' }),
  ]);

  const decision = evaluatePatrolAlert(prev, curr, { hasActiveAlert: false });
  assert.equal(decision.action, 'alert');
  assert.equal(decision.shouldAlert, true);
  assert.equal(decision.recovered, false);
  assert.equal(decision.infraAlert, null);
  assert.equal(decision.alertItems.length, 1);
  assert.equal(decision.alertItems[0].key, 'ja:pdp:iphone:B');
  assert.deepEqual(decision.alertItems[0].reasons, ['灯箱图片超出视口 42px']);

  const comment = formatPatrolComment(decision, {
    currReport: curr,
    runUrl: 'https://github.com/hitoami/yarn-commerce-platform/actions/runs/999',
  });
  assert.ok(comment.includes(ALERT_MENTION));
  assert.ok(comment.includes('`pdp` / `iphone` / 不变量 `B`'));
  assert.ok(comment.includes('灯箱图片超出视口 42px'));
  assert.ok(comment.includes('https://github.com/hitoami/yarn-commerce-platform/actions/runs/999'));
  assert.ok(comment.includes(STATE_ALERT_MARKER));
});

test('只告警两次都 FAIL 的交集项，单次新增 FAIL 不告警', () => {
  const prev = makeReport([
    makeResult({ page: 'pdp', viewport: 'iphone', failedInvariants: { A: ['灯箱未展开'], B: ['图片变形'] } }),
  ]);
  const curr = makeReport([
    makeResult({ page: 'pdp', viewport: 'iphone', failedInvariants: { B: ['图片变形 1.4x'] } }),
    makeResult({ page: 'search', viewport: 'desktop', failedInvariants: { C: ['横向溢出 12px'] } }),
  ]);

  const decision = evaluatePatrolAlert(prev, curr);
  assert.equal(decision.action, 'alert');
  assert.deepEqual(decision.alertItems.map(i => i.key), ['ja:pdp:iphone:B']);
});

test('不同页面、不同视口或不同不变量相继 FAIL 不触发告警', () => {
  const prev = makeReport([
    makeResult({ page: 'home', viewport: 'iphone', failedInvariants: { A: ['抽屉未展开'] } }),
  ]);
  const diffInv = makeReport([
    makeResult({ page: 'home', viewport: 'iphone', failedInvariants: { B: ['图片变形'] } }),
  ]);
  const diffViewport = makeReport([
    makeResult({ page: 'home', viewport: 'desktop', failedInvariants: { A: ['下拉未展开'] } }),
  ]);
  const diffPage = makeReport([
    makeResult({ page: 'collection', viewport: 'iphone', failedInvariants: { A: ['筛选未展开'] } }),
  ]);

  assert.equal(evaluatePatrolAlert(prev, diffInv).action, 'none');
  assert.equal(evaluatePatrolAlert(prev, diffViewport).action, 'none');
  assert.equal(evaluatePatrolAlert(prev, diffPage).action, 'none');
});

test('单次 FAIL、首次运行（无上次报告）与 WARN（不稳定）均不通知', () => {
  const pass = makeReport([makeResult({ page: 'home', viewport: 'iphone', status: 'PASS' })]);
  const fail = makeReport([makeResult({ page: 'home', viewport: 'iphone', failedInvariants: { A: ['未展开'] } })]);
  const warn = makeReport([makeResult({ page: 'home', viewport: 'iphone', status: 'WARN', warnings: ['控制台错误'] })]);

  assert.equal(evaluatePatrolAlert(null, fail).action, 'none');
  assert.equal(evaluatePatrolAlert(pass, fail).action, 'none');
  assert.equal(evaluatePatrolAlert(warn, warn).action, 'none');
  assert.equal(evaluatePatrolAlert(fail, warn).action, 'none');
  assert.equal(evaluatePatrolAlert(warn, fail).action, 'none');
});

test('连续两次 INFRA_WARN 触发告警并 @NanakoAmber；单次 INFRA_WARN 不触发', () => {
  const infra1 = makeReport([], { infraAborted: true, infraReason: '检测到 Cloudflare 挑战页' });
  const infra2 = makeReport([], { infraAborted: true, infraReason: 'HTTP 403（限流或访问受限）' });
  const pass = makeReport([makeResult({ status: 'PASS' })]);
  const fail = makeReport([makeResult({ failedInvariants: { A: ['未展开'] } })]);

  assert.equal(evaluatePatrolAlert(null, infra1).action, 'none');
  assert.equal(evaluatePatrolAlert(pass, infra1).action, 'none');
  assert.equal(evaluatePatrolAlert(infra1, fail).action, 'none');
  assert.equal(evaluatePatrolAlert(fail, infra1).action, 'none');

  const decision = evaluatePatrolAlert(infra1, infra2);
  assert.equal(decision.action, 'alert');
  assert.equal(decision.shouldAlert, true);
  assert.deepEqual(decision.infraAlert, {
    prevReason: '检测到 Cloudflare 挑战页',
    currReason: 'HTTP 403（限流或访问受限）',
  });

  const comment = formatPatrolComment(decision, {
    currReport: infra2,
    runUrl: 'https://github.com/hitoami/yarn-commerce-platform/actions/runs/1000',
  });
  assert.ok(comment.includes(ALERT_MENTION));
  assert.ok(comment.includes('INFRA_WARN'));
  assert.ok(comment.includes('HTTP 403（限流或访问受限）'));
  assert.ok(comment.includes('检测到 Cloudflare 挑战页'));
  assert.ok(comment.includes(STATE_ALERT_MARKER));
});

test('之前告警过且本次全量 PASS 触发恢复评论且不 @任何人', () => {
  const prevFail = makeReport([makeResult({ page: 'pdp', viewport: 'iphone', failedInvariants: { B: ['灯箱溢界'] } })]);
  const currPass = makeReport([
    makeResult({ page: 'home', viewport: 'iphone', status: 'PASS' }),
    makeResult({ page: 'pdp', viewport: 'iphone', status: 'PASS' }),
  ]);

  const decision = evaluatePatrolAlert(prevFail, currPass, { hasActiveAlert: true });
  assert.equal(decision.action, 'recover');
  assert.equal(decision.shouldAlert, false);
  assert.equal(decision.recovered, true);

  const comment = formatPatrolComment(decision, {
    currReport: currPass,
    runUrl: 'https://github.com/hitoami/yarn-commerce-platform/actions/runs/1001',
  });
  assert.ok(comment.includes('已恢复'));
  assert.equal(comment.includes('@'), false, '恢复评论不应 @ 任何人');
  assert.ok(comment.includes(STATE_RECOVERED_MARKER));
});

test('未告警过的单次失败恢复、空结果或仅恢复到 WARN 不触发已恢复评论', () => {
  const prevFail = makeReport([makeResult({ page: 'pdp', viewport: 'iphone', failedInvariants: { B: ['灯箱溢界'] } })]);
  const currPass = makeReport([makeResult({ page: 'pdp', viewport: 'iphone', status: 'PASS' })]);
  const currWarn = makeReport([makeResult({ page: 'pdp', viewport: 'iphone', status: 'WARN' })]);
  const currEmptyPass = makeReport([], { overall: 'PASS' });
  const currInfra = makeReport([], { infraAborted: true, infraReason: 'HTTP 429' });

  // 未告警过（例如上次只是单次 FAIL）
  assert.equal(evaluatePatrolAlert(prevFail, currPass, { hasActiveAlert: false }).action, 'none');
  // 已告警过，但本次仍为 WARN / INFRA_WARN / 空结果
  assert.equal(evaluatePatrolAlert(prevFail, currWarn, { hasActiveAlert: true }).action, 'none');
  assert.equal(evaluatePatrolAlert(prevFail, currInfra, { hasActiveAlert: true }).action, 'none');
  assert.equal(evaluatePatrolAlert(prevFail, currEmptyPass, { hasActiveAlert: true }).action, 'none');
});

test('detectActiveAlertFromIssue 依据 Issue 状态与最近标记判断当前是否处于告警态', () => {
  assert.equal(detectActiveAlertFromIssue(null, []), false);
  assert.equal(detectActiveAlertFromIssue({ state: 'CLOSED' }, [{ body: STATE_ALERT_MARKER }]), false);
  assert.equal(detectActiveAlertFromIssue({ state: 'OPEN' }, []), false);
  assert.equal(detectActiveAlertFromIssue({ state: 'OPEN' }, [{ body: `告警\n${STATE_ALERT_MARKER}` }]), true);
  assert.equal(detectActiveAlertFromIssue({ state: 'OPEN' }, [
    { body: `告警\n${STATE_ALERT_MARKER}` },
    { body: `已恢复\n${STATE_RECOVERED_MARKER}` },
  ]), false);
  // 支持 gh api --paginate --slurp 产生的嵌套数组
  assert.equal(detectActiveAlertFromIssue({ state: 'OPEN' }, [
    [{ body: `告警\n${STATE_ALERT_MARKER}` }, { body: `已恢复\n${STATE_RECOVERED_MARKER}` }],
    [{ body: `再次告警\n${STATE_ALERT_MARKER}` }, { body: '人工补充说明（无标记）' }],
  ]), true);
});

test('extractFailedItems 忽略 WARN/PASS 且按稳定 key 去重', () => {
  const report = makeReport([
    makeResult({ page: 'home', viewport: 'iphone', status: 'WARN' }),
    makeResult({ page: 'pdp', viewport: 'desktop', failedInvariants: { C: ['破图'] } }),
    makeResult({ page: 'pdp', viewport: 'desktop', failedInvariants: { C: ['重复项'] } }),
  ]);
  const items = extractFailedItems(report);
  assert.equal(items.length, 1);
  assert.equal(items[0].key, 'ja:pdp:desktop:C');
});

test('CLI 端到端读取两份 report.json 输出判定与评论正文', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'patrol-alert-test-'));
  try {
    const prevPath = path.join(tmpDir, 'prev.json');
    const currFailPath = path.join(tmpDir, 'curr-fail.json');
    const currPassPath = path.join(tmpDir, 'curr-pass.json');
    const commentsPath = path.join(tmpDir, 'comments.json');
    const bodyPath = path.join(tmpDir, 'body.md');

    fs.writeFileSync(prevPath, JSON.stringify(makeReport([
      makeResult({ page: 'cart-drawer', viewport: 'iphone', failedInvariants: { A: ['抽屉未展开'] } }),
    ])));
    fs.writeFileSync(currFailPath, JSON.stringify(makeReport([
      makeResult({ page: 'cart-drawer', viewport: 'iphone', failedInvariants: { A: ['抽屉像素无变化'] } }),
    ])));
    fs.writeFileSync(currPassPath, JSON.stringify(makeReport([
      makeResult({ page: 'cart-drawer', viewport: 'iphone', status: 'PASS' }),
    ])));
    fs.writeFileSync(commentsPath, JSON.stringify([[{ body: `历史告警\n${STATE_ALERT_MARKER}` }]]));

    const scriptPath = path.join(__dirname, '..', 'scripts', 'patrol-alert.cjs');

    // 场景 1：连续两次 FAIL
    const outAlert = JSON.parse(execFileSync(process.execPath, [
      scriptPath,
      '--prev', prevPath,
      '--curr', currFailPath,
      '--run-url', 'https://github.com/example/repo/actions/runs/1',
      '--out-body', bodyPath,
    ], { encoding: 'utf8' }));
    assert.equal(outAlert.action, 'alert');
    assert.equal(outAlert.alertCount, 1);
    const alertBody = fs.readFileSync(bodyPath, 'utf8');
    assert.ok(alertBody.includes('@NanakoAmber'));
    assert.ok(alertBody.includes('抽屉像素无变化'));

    // 场景 2：此前告警过 + 本次全部 PASS
    fs.rmSync(bodyPath, { force: true });
    const outRecover = JSON.parse(execFileSync(process.execPath, [
      scriptPath,
      '--prev', currFailPath,
      '--curr', currPassPath,
      '--issue-state', 'OPEN',
      '--comments-json', commentsPath,
      '--run-url', 'https://github.com/example/repo/actions/runs/2',
      '--out-body', bodyPath,
    ], { encoding: 'utf8' }));
    assert.equal(outRecover.action, 'recover');
    assert.equal(outRecover.recovered, true);
    const recoverBody = fs.readFileSync(bodyPath, 'utf8');
    assert.ok(recoverBody.includes('已恢复'));
    assert.equal(recoverBody.includes('@'), false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

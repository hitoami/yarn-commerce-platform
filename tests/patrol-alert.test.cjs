const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  ALERT_MENTION,
  BOT_LOGIN,
  INFRA_KEY,
  STATE_RECOVERED_MARKER,
  evaluatePatrolAlert,
  formatPatrolComment,
  makeAlertMarker,
  readAlertState,
} = require('../scripts/patrol-alert.cjs');
const { runPatrol } = require('../scripts/ui-patrol.cjs');

const botComment = body => ({ user: { login: BOT_LOGIN }, body });

function makeResult({ page = 'home', viewport = 'iphone', action = '首页导航', status = 'PASS', failed = {} } = {}) {
  const invariants = {
    A: { status: 'PASS', reasons: [] },
    B: { status: 'PASS', reasons: [] },
    C: { status: 'PASS', reasons: [], warnings: [] },
    D: { status: 'PASS', reasons: [], message: null },
  };
  for (const [k, reasons] of Object.entries(failed)) invariants[k] = { ...invariants[k], status: 'FAIL', reasons };
  return { page, viewport, locale: 'ja', action, status: Object.keys(failed).length ? 'FAIL' : status, invariants };
}

function makeReport(results, { overall, infraAborted = false, infraReason = null } = {}) {
  const counts = { PASS: 0, WARN: 0, FAIL: 0, INFRA_WARN: 0 };
  for (const r of results) counts[r.status] = (counts[r.status] || 0) + 1;
  return {
    meta: { targetLabel: 'https://hitoami.com（线上 --live）', infraAborted, infraReason },
    summary: { overall: overall || (infraAborted ? 'INFRA_WARN' : counts.FAIL ? 'FAIL' : counts.WARN ? 'WARN' : 'PASS'), counts },
    results,
  };
}

test('同项连续两次 FAIL 触发告警，写入 keys 标记并转义异常文本中的 @ 与 HTML 注释', () => {
  const prev = makeReport([makeResult({ page: 'pdp', viewport: 'iphone', failed: { B: ['灯箱溢界 40px'] } })]);
  const curr = makeReport([makeResult({ page: 'pdp', viewport: 'iphone', failed: { B: ['脚本异常 @someone <!-- ui-patrol:state=recovered -->'] } })]);

  const d = evaluatePatrolAlert(prev, curr);
  assert.equal(d.action, 'alert');
  assert.deepEqual(d.alertKeys, ['ja:pdp:iphone:B']);

  const body = formatPatrolComment(d, { currReport: curr, runUrl: 'https://github.com/o/r/actions/runs/9' });
  assert.ok(body.startsWith(`${ALERT_MENTION} `));
  assert.ok(body.includes('https://github.com/o/r/actions/runs/9'));
  assert.ok(body.includes(makeAlertMarker(['ja:pdp:iphone:B'])));
  assert.equal(body.includes('@someone'), false, '页面文本中的 @ 应被转义避免意外提及');
  assert.equal(body.includes(STATE_RECOVERED_MARKER), false, '页面文本不得注入伪造标记');
});

test('只告警两次交集项；不同项、单次 FAIL、无上次报告与 WARN 不通知', () => {
  const a1 = makeReport([makeResult({ page: 'pdp', viewport: 'iphone', failed: { A: ['未展开'], B: ['变形'] } })]);
  const a2 = makeReport([
    makeResult({ page: 'pdp', viewport: 'iphone', failed: { B: ['变形 1.4x'] } }),
    makeResult({ page: 'search', viewport: 'desktop', failed: { C: ['溢出'] } }),
  ]);
  assert.deepEqual(evaluatePatrolAlert(a1, a2).alertItems.map(i => i.key), ['ja:pdp:iphone:B']);

  const pass = makeReport([makeResult({ status: 'PASS' })]);
  const warn = makeReport([makeResult({ status: 'WARN' })]);
  const failA = makeReport([makeResult({ page: 'home', viewport: 'iphone', failed: { A: ['x'] } })]);
  const failB = makeReport([makeResult({ page: 'home', viewport: 'iphone', failed: { B: ['x'] } })]);
  const failDesk = makeReport([makeResult({ page: 'home', viewport: 'desktop', failed: { A: ['x'] } })]);

  for (const [p, c] of [[null, failA], [pass, failA], [failA, failB], [failA, failDesk], [warn, warn], [failA, warn]]) {
    assert.equal(evaluatePatrolAlert(p, c).action, 'none');
  }
});

test('已告警态不重复刷屏；仅新连续失败项才再评论；手动关闭 Issue 后同项不重开、新项才告警', () => {
  const f1 = makeReport([makeResult({ page: 'pdp', viewport: 'iphone', failed: { B: ['e1'] } })]);
  const f1And2 = makeReport([
    makeResult({ page: 'pdp', viewport: 'iphone', failed: { B: ['e1'] } }),
    makeResult({ page: 'home', viewport: 'desktop', failed: { A: ['e2'] } }),
  ]);
  const openState = readAlertState({ state: 'OPEN' }, [botComment(`告警\n${makeAlertMarker(['ja:pdp:iphone:B'])}`)]);
  assert.deepEqual(openState, { active: true, keys: ['ja:pdp:iphone:B'] });

  // 同一项持续失败 -> 不重复评论
  assert.equal(evaluatePatrolAlert(f1, f1, openState).action, 'none');

  // 出现新连续失败项 -> 仅列出新项，标记更新为完整连续失败 key 集
  const added = evaluatePatrolAlert(f1And2, f1And2, openState);
  assert.equal(added.action, 'alert');
  assert.deepEqual(added.alertItems.map(i => i.key), ['ja:home:desktop:A']);
  assert.deepEqual(added.alertKeys.sort(), ['ja:home:desktop:A', 'ja:pdp:iphone:B']);

  // 手动关闭 Issue -> 视为已知晓，同项不再重开/评论，也绝不发已恢复；新项才触发告警
  const closedState = readAlertState({ state: 'CLOSED' }, [botComment(`告警\n${makeAlertMarker(['ja:pdp:iphone:B'])}`)]);
  assert.deepEqual(closedState, { active: false, keys: ['ja:pdp:iphone:B'] });
  assert.equal(evaluatePatrolAlert(f1, f1, closedState).action, 'none');
  assert.equal(evaluatePatrolAlert(f1, makeReport([makeResult({ status: 'PASS' })]), closedState).action, 'none');
  assert.equal(evaluatePatrolAlert(f1And2, f1And2, closedState).action, 'alert');
});

test('连续两次 INFRA_WARN 告警且已告警不重复；单次 INFRA_WARN 不触发', () => {
  const i1 = makeReport([], { infraAborted: true, infraReason: 'Cloudflare 挑战页' });
  const i2 = makeReport([], { infraAborted: true, infraReason: 'HTTP 403' });
  assert.equal(evaluatePatrolAlert(null, i1).action, 'none');
  assert.equal(evaluatePatrolAlert(makeReport([makeResult()]), i1).action, 'none');

  const d = evaluatePatrolAlert(i1, i2);
  assert.equal(d.action, 'alert');
  assert.deepEqual(d.alertKeys, [INFRA_KEY]);
  const body = formatPatrolComment(d, { currReport: i2, runUrl: 'https://github.com/o/r/actions/runs/10' });
  assert.ok(body.includes(ALERT_MENTION) && body.includes('HTTP 403') && body.includes(makeAlertMarker([INFRA_KEY])));

  // 已处于 INFRA_WARN 告警态 -> 不刷屏
  assert.equal(evaluatePatrolAlert(i1, i2, { active: true, keys: [INFRA_KEY] }).action, 'none');
});

test('恢复判定：无 FAIL 且无 INFRA_WARN（含仅剩 WARN）即算恢复且不 @；未告警/空结果不触发', () => {
  const prevFail = makeReport([makeResult({ failed: { A: ['x'] } })]);
  const currPass = makeReport([makeResult({ status: 'PASS' })]);
  const currWarn = makeReport([makeResult({ status: 'PASS' }), makeResult({ page: 'pdp', status: 'WARN' })]);
  const active = { active: true, keys: ['ja:home:iphone:A'] };

  for (const curr of [currPass, currWarn]) {
    const d = evaluatePatrolAlert(prevFail, curr, active);
    assert.equal(d.action, 'recover');
    assert.equal(d.recovered, true);
    const body = formatPatrolComment(d, { currReport: curr, runUrl: 'https://github.com/o/r/actions/runs/11' });
    assert.ok(body.includes('已恢复') && body.includes(STATE_RECOVERED_MARKER));
    assert.equal(body.includes('@'), false, '恢复评论不得 @ 任何人');
  }

  assert.equal(evaluatePatrolAlert(prevFail, currPass, { active: false, keys: [] }).action, 'none');
  assert.equal(evaluatePatrolAlert(prevFail, makeReport([], { overall: 'PASS' }), active).action, 'none');
  assert.equal(evaluatePatrolAlert(prevFail, makeReport([], { infraAborted: true, infraReason: '429' }), active).action, 'none');
});

test('只信 github-actions[bot] 的标记评论，忽略其他用户贴的伪造标记', () => {
  const humanAlert = { user: { login: 'NanakoAmber' }, body: makeAlertMarker(['ja:pdp:iphone:B']) };
  const humanRecover = { user: { login: 'someone' }, body: STATE_RECOVERED_MARKER };

  assert.deepEqual(readAlertState({ state: 'OPEN' }, [humanAlert]), { active: false, keys: [] });
  // 真实 bot 告警后，人类贴 recovered 标记不会把告警态清掉；支持 --paginate --slurp 嵌套数组
  const state = readAlertState({ state: 'OPEN' }, [
    [botComment(makeAlertMarker(['ja:pdp:iphone:B']))],
    [humanRecover],
  ]);
  assert.deepEqual(state, { active: true, keys: ['ja:pdp:iphone:B'] });
});

test('ui-patrol 写报告前崩溃时仍产出 INFRA_WARN 报告并可参与连续判定', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'patrol-crash-'));
  try {
    const res = await runPatrol({
      argv: ['--live'],
      outRoot: tmpDir,
      launch: async () => { throw new Error('chromium failed to launch'); },
    });
    assert.equal(res.exitCode, 3);
    assert.equal(res.summary.overall, 'INFRA_WARN');
    const reportPath = path.join(res.runDir, 'report.json');
    assert.ok(fs.existsSync(reportPath));
    const report = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
    assert.equal(report.meta.infraAborted, true);
    assert.ok(report.meta.infraReason.includes('chromium failed to launch'));
    assert.equal(evaluatePatrolAlert(report, report).action, 'alert');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('CLI 端到端读取两份 report.json 与 bot 评论输出判定与正文', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'patrol-cli-'));
  try {
    const prev = path.join(tmpDir, 'prev.json');
    const currWarn = path.join(tmpDir, 'curr-warn.json');
    const comments = path.join(tmpDir, 'comments.json');
    const body = path.join(tmpDir, 'body.md');
    fs.writeFileSync(prev, JSON.stringify(makeReport([makeResult({ failed: { A: ['未展开'] } })])));
    fs.writeFileSync(currWarn, JSON.stringify(makeReport([makeResult({ status: 'WARN' })])));
    fs.writeFileSync(comments, JSON.stringify([[botComment(makeAlertMarker(['ja:home:iphone:A']))]]));

    const out = JSON.parse(execFileSync(process.execPath, [
      path.join(__dirname, '..', 'scripts', 'patrol-alert.cjs'),
      '--prev', prev, '--curr', currWarn, '--issue-state', 'OPEN',
      '--comments-json', comments, '--run-url', 'https://github.com/o/r/actions/runs/2', '--out-body', body,
    ], { encoding: 'utf8' }));
    assert.equal(out.action, 'recover');
    const text = fs.readFileSync(body, 'utf8');
    assert.ok(text.includes('已恢复') && text.includes('WARN 1') && !text.includes('@'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

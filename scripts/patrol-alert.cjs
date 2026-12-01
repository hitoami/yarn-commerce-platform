#!/usr/bin/env node
// UI 巡检连续异常告警与恢复判定：纯函数供 node:test 单测，CLI 供 .github/workflows/ui-patrol.yml 调用。

const fs = require('node:fs');

const ISSUE_TITLE = '[UI巡检] 线上异常';
const ISSUE_LABEL = 'ui-patrol';
const ALERT_MENTION = '@NanakoAmber';
const STATE_MARKER_RE = /<!--\s*ui-patrol:state=(alert|recovered)\s*-->/g;
const STATE_ALERT_MARKER = '<!-- ui-patrol:state=alert -->';
const STATE_RECOVERED_MARKER = '<!-- ui-patrol:state=recovered -->';
const INVARIANT_KEYS = ['A', 'B', 'C', 'D'];

function isInfraWarnReport(report) {
  if (!report || typeof report !== 'object') return false;
  return report.summary?.overall === 'INFRA_WARN' || Boolean(report.meta?.infraAborted);
}

function getInfraReason(report) {
  if (!report || typeof report !== 'object') return '限流或挑战页拦截';
  const fromMeta = report.meta?.infraReason;
  if (typeof fromMeta === 'string' && fromMeta.trim()) return fromMeta.trim();
  const fromResult = Array.isArray(report.results)
    ? report.results.find(r => r && typeof r.infraReason === 'string' && r.infraReason.trim())?.infraReason
    : null;
  return fromResult ? fromResult.trim() : '限流或挑战页拦截';
}

function isAllPassReport(report) {
  if (!report || typeof report !== 'object' || isInfraWarnReport(report)) return false;
  const results = Array.isArray(report.results) ? report.results : [];
  if (results.length === 0) return false;
  if (report.summary?.overall && report.summary.overall !== 'PASS') return false;
  return results.every(r => r && r.status === 'PASS');
}

function makeItemKey(result, invariant) {
  const locale = result?.locale || 'ja';
  const page = result?.page || 'unknown';
  const viewport = result?.viewport || 'unknown';
  return `${locale}:${page}:${viewport}:${invariant}`;
}

function extractFailedItems(report) {
  if (!report || typeof report !== 'object' || isInfraWarnReport(report)) return [];
  const results = Array.isArray(report.results) ? report.results : [];
  const seen = new Set();
  const items = [];

  for (const r of results) {
    if (!r || r.status !== 'FAIL') continue;
    const locale = r.locale || 'ja';
    const failedInvs = INVARIANT_KEYS.filter(inv => r.invariants?.[inv]?.status === 'FAIL');
    const invariantsToRecord = failedInvs.length ? failedInvs : ['unknown'];

    for (const inv of invariantsToRecord) {
      const key = makeItemKey(r, inv);
      if (seen.has(key)) continue;
      seen.add(key);
      const rawReasons = inv !== 'unknown' && Array.isArray(r.invariants?.[inv]?.reasons)
        ? r.invariants[inv].reasons.filter(Boolean)
        : [];
      items.push({
        key,
        locale,
        page: r.page || 'unknown',
        viewport: r.viewport || 'unknown',
        invariant: inv,
        action: r.action || '',
        url: r.url || '',
        reasons: rawReasons.length ? rawReasons : ['巡检失败（无具体原因）'],
      });
    }
  }
  return items;
}

function detectActiveAlertFromIssue(issue, comments) {
  if (!issue || String(issue.state || '').toUpperCase() !== 'OPEN') return false;
  const list = Array.isArray(comments) ? comments.flat(Infinity) : [];
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const entry = list[i];
    const body = typeof entry === 'string' ? entry : entry?.body;
    if (typeof body !== 'string') continue;
    const matches = [...body.matchAll(STATE_MARKER_RE)];
    if (matches.length) {
      return matches[matches.length - 1][1] === 'alert';
    }
  }
  return false;
}

function evaluatePatrolAlert(prevReport, currReport, { hasActiveAlert = false } = {}) {
  const none = { action: 'none', shouldAlert: false, recovered: false, alertItems: [], infraAlert: null };
  if (!currReport || typeof currReport !== 'object') return none;

  const prevInfra = isInfraWarnReport(prevReport);
  const currInfra = isInfraWarnReport(currReport);

  if (prevInfra && currInfra) {
    return {
      action: 'alert',
      shouldAlert: true,
      recovered: false,
      alertItems: [],
      infraAlert: {
        prevReason: getInfraReason(prevReport),
        currReason: getInfraReason(currReport),
      },
    };
  }

  if (!currInfra && prevReport && !prevInfra) {
    const prevKeys = new Set(extractFailedItems(prevReport).map(item => item.key));
    if (prevKeys.size > 0) {
      const alertItems = extractFailedItems(currReport).filter(item => prevKeys.has(item.key));
      if (alertItems.length > 0) {
        return {
          action: 'alert',
          shouldAlert: true,
          recovered: false,
          alertItems,
          infraAlert: null,
        };
      }
    }
  }

  if (hasActiveAlert && isAllPassReport(currReport)) {
    return {
      action: 'recover',
      shouldAlert: false,
      recovered: true,
      alertItems: [],
      infraAlert: null,
    };
  }

  return none;
}

function formatPatrolComment(decision, { currReport = null, runUrl = '', mention = ALERT_MENTION } = {}) {
  if (!decision || decision.action === 'none') return null;

  const targetLabel = currReport?.meta?.targetLabel || '';
  const metaLines = [];
  if (runUrl) metaLines.push(`- 本次运行：${runUrl}`);
  if (targetLabel) metaLines.push(`- 目标：${targetLabel}`);

  if (decision.action === 'alert' && decision.infraAlert) {
    const lines = [
      `${mention} 线上 UI 定时巡检连续两次 **INFRA_WARN**（未能完成全量巡检）：`,
      '',
      `- 本次原因：${decision.infraAlert.currReason}`,
      `- 上次原因：${decision.infraAlert.prevReason}`,
      ...metaLines,
      '',
      STATE_ALERT_MARKER,
    ];
    return `${lines.join('\n')}\n`;
  }

  if (decision.action === 'alert' && decision.alertItems?.length) {
    const itemLines = decision.alertItems.map(item => {
      const localePrefix = item.locale && item.locale !== 'ja' ? `\`${item.locale}\` / ` : '';
      const invLabel = item.invariant === 'unknown' ? '未知不变量' : `不变量 \`${item.invariant}\``;
      const actionSuffix = item.action ? `（${item.action}）` : '';
      return `- **${localePrefix}\`${item.page}\` / \`${item.viewport}\` / ${invLabel}**${actionSuffix}：${item.reasons.join('；')}`;
    });
    const lines = [
      `${mention} 线上 UI 定时巡检发现连续两次 FAIL：`,
      '',
      ...itemLines,
      ...(metaLines.length ? ['', ...metaLines] : []),
      '',
      STATE_ALERT_MARKER,
    ];
    return `${lines.join('\n')}\n`;
  }

  if (decision.action === 'recover') {
    const passCount = currReport?.summary?.counts?.PASS ?? (Array.isArray(currReport?.results) ? currReport.results.length : 0);
    const countText = passCount > 0 ? `（PASS ${passCount} 项）` : '';
    const lines = [
      `已恢复：本次线上 UI 定时巡检全部通过${countText}。`,
      ...(metaLines.length ? ['', ...metaLines] : []),
      '',
      STATE_RECOVERED_MARKER,
    ];
    return `${lines.join('\n')}\n`;
  }

  return null;
}

function readJsonSafe(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function parseCliArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    const next = argv[i + 1];
    if (next && !next.startsWith('--')) {
      args[key] = next;
      i += 1;
    } else {
      args[key] = true;
    }
  }
  return args;
}

function main() {
  const args = parseCliArgs(process.argv.slice(2));
  const currReport = readJsonSafe(args.curr);
  const prevReport = readJsonSafe(args.prev);
  const comments = readJsonSafe(args['comments-json']) || [];
  const issue = args['issue-state'] ? { state: args['issue-state'] } : null;
  const hasActiveAlert = detectActiveAlertFromIssue(issue, comments);
  const decision = evaluatePatrolAlert(prevReport, currReport, { hasActiveAlert });
  const body = formatPatrolComment(decision, { currReport, runUrl: args['run-url'] || '' });

  if (args['out-body'] && body) {
    fs.writeFileSync(args['out-body'], body, 'utf8');
  }

  console.log(JSON.stringify({
    action: decision.action,
    shouldAlert: decision.shouldAlert,
    recovered: decision.recovered,
    alertCount: decision.alertItems.length,
    hasInfraAlert: Boolean(decision.infraAlert),
    hasActiveAlert,
  }));
}

if (require.main === module) {
  main();
}

module.exports = {
  ALERT_MENTION,
  ISSUE_LABEL,
  ISSUE_TITLE,
  STATE_ALERT_MARKER,
  STATE_RECOVERED_MARKER,
  detectActiveAlertFromIssue,
  evaluatePatrolAlert,
  extractFailedItems,
  formatPatrolComment,
  getInfraReason,
  isAllPassReport,
  isInfraWarnReport,
  makeItemKey,
};

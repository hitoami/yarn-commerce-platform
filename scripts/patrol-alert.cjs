#!/usr/bin/env node
// UI 巡检连续异常告警与恢复判定：纯函数供 node:test 单测，CLI 供 .github/workflows/ui-patrol.yml 调用。

const fs = require('node:fs');

const ALERT_MENTION = '@NanakoAmber';
const BOT_LOGIN = 'github-actions[bot]';
const INFRA_KEY = 'INFRA_WARN';
const MARKER_RE = /<!--\s*ui-patrol:state=(alert|recovered)(?:\s+keys=([^\s>]*))?\s*-->/g;
const STATE_RECOVERED_MARKER = '<!-- ui-patrol:state=recovered -->';
const INVARIANTS = ['A', 'B', 'C', 'D'];

const makeAlertMarker = keys => `<!-- ui-patrol:state=alert keys=${[...new Set(keys)].sort().join(',')} -->`;

const sanitizeText = text => String(text || '')
  .replace(/[\r\n]+/g, ' ')
  .replace(/<!--|-->/g, '')
  .replace(/@/g, '@\u200b')
  .trim();

const isInfraWarnReport = r => Boolean(r && typeof r === 'object' && (r.summary?.overall === 'INFRA_WARN' || r.meta?.infraAborted));

function getInfraReason(report) {
  const fromMeta = report?.meta?.infraReason;
  if (typeof fromMeta === 'string' && fromMeta.trim()) return fromMeta.trim();
  const fromRes = Array.isArray(report?.results) ? report.results.find(r => r?.infraReason?.trim())?.infraReason : null;
  return fromRes ? fromRes.trim() : '限流或挑战页拦截';
}

function isRecoveredReport(report) {
  if (!report || isInfraWarnReport(report)) return false;
  const results = Array.isArray(report.results) ? report.results : [];
  if (!results.length) return false;
  const overall = report.summary?.overall;
  if (overall === 'FAIL' || overall === 'INFRA_WARN') return false;
  return results.every(r => r && r.status !== 'FAIL' && r.status !== 'INFRA_WARN');
}

function extractFailedItems(report) {
  if (!report || isInfraWarnReport(report) || !Array.isArray(report.results)) return [];
  const seen = new Set();
  const items = [];
  for (const r of report.results) {
    if (!r || r.status !== 'FAIL') continue;
    const locale = r.locale || 'ja';
    const failedInvs = INVARIANTS.filter(inv => r.invariants?.[inv]?.status === 'FAIL');
    for (const inv of failedInvs.length ? failedInvs : ['unknown']) {
      const key = `${locale}:${r.page || 'unknown'}:${r.viewport || 'unknown'}:${inv}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const reasons = inv !== 'unknown' && Array.isArray(r.invariants?.[inv]?.reasons)
        ? r.invariants[inv].reasons.filter(Boolean)
        : [];
      items.push({
        key, locale, page: r.page || 'unknown', viewport: r.viewport || 'unknown',
        invariant: inv, action: r.action || '', reasons: reasons.length ? reasons : ['巡检失败（无具体原因）'],
      });
    }
  }
  return items;
}

function readAlertState(issue, comments) {
  const list = Array.isArray(comments) ? comments.flat(Infinity) : [];
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const c = list[i];
    if (!c || typeof c !== 'object') continue;
    const login = c.user?.login ?? c.author?.login ?? '';
    if (login !== BOT_LOGIN || typeof c.body !== 'string') continue;
    const matches = [...c.body.matchAll(MARKER_RE)];
    if (!matches.length) continue;
    const [, state, rawKeys = ''] = matches[matches.length - 1];
    if (state === 'recovered') return { active: false, keys: [] };
    const keys = rawKeys.split(',').map(s => s.trim()).filter(Boolean);
    return { active: String(issue?.state || '').toUpperCase() === 'OPEN', keys };
  }
  return { active: false, keys: [] };
}

function evaluatePatrolAlert(prevReport, currReport, { active = false, keys = [] } = {}) {
  const none = { action: 'none', shouldAlert: false, recovered: false, alertItems: [], alertKeys: [], infraAlert: null };
  if (!currReport || typeof currReport !== 'object') return none;

  const known = new Set(keys);
  const prevInfra = isInfraWarnReport(prevReport);
  const currInfra = isInfraWarnReport(currReport);

  if (prevInfra && currInfra) {
    if (known.has(INFRA_KEY)) return none;
    return {
      action: 'alert', shouldAlert: true, recovered: false, alertItems: [], alertKeys: [INFRA_KEY],
      infraAlert: { prevReason: getInfraReason(prevReport), currReason: getInfraReason(currReport) },
    };
  }

  if (!currInfra && prevReport && !prevInfra) {
    const prevKeys = new Set(extractFailedItems(prevReport).map(i => i.key));
    const consecutive = prevKeys.size ? extractFailedItems(currReport).filter(i => prevKeys.has(i.key)) : [];
    const newItems = consecutive.filter(i => !known.has(i.key));
    if (newItems.length) {
      return {
        action: 'alert', shouldAlert: true, recovered: false,
        alertItems: newItems, alertKeys: consecutive.map(i => i.key), infraAlert: null,
      };
    }
    if (consecutive.length) return none;
  }

  if (active && isRecoveredReport(currReport)) {
    return { ...none, action: 'recover', recovered: true };
  }
  return none;
}

function formatPatrolComment(decision, { currReport = null, runUrl = '', mention = ALERT_MENTION } = {}) {
  if (!decision || decision.action === 'none') return null;
  const meta = [];
  if (runUrl) meta.push(`- 本次运行：${runUrl}`);
  if (currReport?.meta?.targetLabel) meta.push(`- 目标：${sanitizeText(currReport.meta.targetLabel)}`);

  if (decision.action === 'alert' && decision.infraAlert) {
    return [
      `${mention} 线上 UI 定时巡检连续两次 **INFRA_WARN**（未能完成全量巡检）：`, '',
      `- 本次原因：${sanitizeText(decision.infraAlert.currReason)}`,
      `- 上次原因：${sanitizeText(decision.infraAlert.prevReason)}`,
      ...meta, '', makeAlertMarker(decision.alertKeys),
    ].join('\n') + '\n';
  }

  if (decision.action === 'alert' && decision.alertItems?.length) {
    const items = decision.alertItems.map(i => {
      const loc = i.locale && i.locale !== 'ja' ? `\`${sanitizeText(i.locale)}\` / ` : '';
      const inv = i.invariant === 'unknown' ? '未知不变量' : `不变量 \`${i.invariant}\``;
      const act = i.action ? `（${sanitizeText(i.action)}）` : '';
      return `- **${loc}\`${sanitizeText(i.page)}\` / \`${sanitizeText(i.viewport)}\` / ${inv}**${act}：${i.reasons.map(sanitizeText).join('；')}`;
    });
    return [
      `${mention} 线上 UI 定时巡检发现连续两次 FAIL：`, '',
      ...items, ...(meta.length ? ['', ...meta] : []), '', makeAlertMarker(decision.alertKeys),
    ].join('\n') + '\n';
  }

  if (decision.action === 'recover') {
    const counts = currReport?.summary?.counts || {};
    const passN = counts.PASS ?? (Array.isArray(currReport?.results) ? currReport.results.filter(r => r?.status === 'PASS').length : 0);
    const warnN = counts.WARN ?? (Array.isArray(currReport?.results) ? currReport.results.filter(r => r?.status === 'WARN').length : 0);
    const detail = warnN > 0 ? `无 FAIL / INFRA_WARN（PASS ${passN} / WARN ${warnN}）` : `全部通过（PASS ${passN} 项）`;
    return [`已恢复：本次线上 UI 定时巡检${detail}。`, ...(meta.length ? ['', ...meta] : []), '', STATE_RECOVERED_MARKER].join('\n') + '\n';
  }
  return null;
}

function readJsonSafe(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return null;
  try { return JSON.parse(fs.readFileSync(filePath, 'utf8')); } catch { return null; }
}

function main() {
  const argv = process.argv.slice(2);
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i].startsWith('--') && argv[i + 1] && !argv[i + 1].startsWith('--')) args[argv[i].slice(2)] = argv[++i];
  }
  const currReport = readJsonSafe(args.curr);
  const prevReport = readJsonSafe(args.prev);
  const comments = readJsonSafe(args['comments-json']) || [];
  const state = readAlertState(args['issue-state'] ? { state: args['issue-state'] } : null, comments);
  const decision = evaluatePatrolAlert(prevReport, currReport, state);
  const body = formatPatrolComment(decision, { currReport, runUrl: args['run-url'] || '' });
  if (args['out-body'] && body) fs.writeFileSync(args['out-body'], body, 'utf8');
  console.log(JSON.stringify({
    action: decision.action, shouldAlert: decision.shouldAlert, recovered: decision.recovered,
    alertCount: decision.alertItems.length, hasInfraAlert: Boolean(decision.infraAlert), active: state.active,
  }));
}

if (require.main === module) main();

module.exports = {
  ALERT_MENTION, BOT_LOGIN, INFRA_KEY, STATE_RECOVERED_MARKER,
  evaluatePatrolAlert, extractFailedItems, formatPatrolComment, isRecoveredReport,
  makeAlertMarker, readAlertState, sanitizeText,
};

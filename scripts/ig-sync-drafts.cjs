#!/usr/bin/env node
// Instagram 最火 Top N 自动同步进 Shopify ig_post（二期：上限内自动发布 + 满额转草稿 + 热度分保鲜）。
//
// 安全默认与核心规则：
//   - 默认 dry-run（只读），加 --write 才上传 Shopify Files 并写入 Shopify。
//   - 按 ig_url 里的 Instagram shortcode 严格去重：已存在的条目（无论 ACTIVE 还是运营手工下架的 DRAFT）
//     绝不改状态、绝不覆盖运营勾选的材料包/毛线/备注/文案，也绝不复活已下架的帖子。
//   - 当 Shopify 现有已发布（ACTIVE）条目数 < --active-cap（默认 24，匹配 /pages/ig 上限）：
//     新进榜的爆款直接发布为 ACTIVE，填满全部 IG 精选；
//   - 当现有 ACTIVE 条目数达到上限：新进榜的爆款自动存为 DRAFT（草稿），等运营审核决定是否替换旧帖。
//   - 若后台 ig_post 已启用 hot_score 字段，同步会写入/刷新热度分（只更新 hot_score，不改状态与其他字段），
//     首页（Top 8）与 /pages/ig（Top 24）按 hot_score 倒序自动把最火的作品浮到最前。
//
// 用法：
//   npm run ig:sync                                               # 默认 dry-run，预览 Top 24
//   npm run ig:sync -- --window-days 30 --top 24 --active-cap 24  # 预览近 30 天 Top 24
//   npm run ig:sync -- --write --top 24 --active-cap 24 --max-new 5
//   npm run ig:sync -- --input ./sample-ig.json                   # 本地 JSON 离线演练
//   npm run ig:sync -- --refresh-token                            # 检查/续期 60 天 IG 长期 Token

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const {
  resolveEnvCandidatePaths,
  loadEnv,
  getToken,
  client,
} = require('./shopify-admin.cjs');

const DEFAULT_API_BASE = 'https://graph.instagram.com/v22.0';
const DEFAULT_TOP = 24;
const DEFAULT_ACTIVE_CAP = 24;
const DEFAULT_MAX_NEW = 5;
const DEFAULT_FETCH_LIMIT = 100;
const DEFAULT_CAPTION_MAX = 140;

const IG_SHORTCODE_RE = /instagram\.com\/(?:[^/?#]+\/)?(reel|p|tv)\/([^/?#]+)/i;

function parseArgs(argv) {
  const opts = {
    write: false,
    json: false,
    refreshToken: false,
    top: DEFAULT_TOP,
    activeCap: DEFAULT_ACTIVE_CAP,
    windowDays: 0,
    maxNew: DEFAULT_MAX_NEW,
    fetchLimit: DEFAULT_FETCH_LIMIT,
    minScore: 0,
    hashtag: '',
    input: null,
    summaryFile: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--write') opts.write = true;
    else if (arg === '--dry-run') opts.write = false;
    else if (arg === '--json') opts.json = true;
    else if (arg === '--refresh-token') opts.refreshToken = true;
    else if (arg === '--top') opts.top = Math.max(1, Number(argv[++i]) || DEFAULT_TOP);
    else if (arg === '--active-cap') {
      const raw = argv[++i];
      const n = Number(raw);
      // 传入非法或负数时安全退回 0（全存草稿），避免意外自动发布
      opts.activeCap = raw !== undefined && raw !== '' && Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
    } else if (arg === '--window-days') opts.windowDays = Math.max(0, Number(argv[++i]) || 0);
    else if (arg === '--max-new') opts.maxNew = Math.max(1, Number(argv[++i]) || DEFAULT_MAX_NEW);
    else if (arg === '--fetch-limit') opts.fetchLimit = Math.max(1, Number(argv[++i]) || DEFAULT_FETCH_LIMIT);
    else if (arg === '--min-score') opts.minScore = Math.max(0, Number(argv[++i]) || 0);
    else if (arg === '--hashtag') opts.hashtag = String(argv[++i] || '').trim();
    else if (arg === '--input') opts.input = argv[++i] || null;
    else if (arg === '--summary-file') opts.summaryFile = argv[++i] || null;
    else if (arg === '--help' || arg === '-h') opts.help = true;
  }
  return opts;
}

function parseSimpleEnvFile(filePath) {
  const out = {};
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim().replace(/^export\s+/, '');
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (key) out[key] = val;
  }
  return out;
}

function loadInstagramEnv(root, options = {}) {
  const env = options.env || process.env;
  const merged = {
    IG_ACCESS_TOKEN: env.IG_ACCESS_TOKEN || '',
    IG_USER_ID: env.IG_USER_ID || '',
    IG_API_BASE: env.IG_API_BASE || '',
    IG_HANDLE: env.IG_HANDLE || '',
  };
  const candidates = resolveEnvCandidatePaths(root, options);
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue;
    const parsed = parseSimpleEnvFile(file);
    for (const k of Object.keys(merged)) {
      if (!merged[k] && parsed[k]) merged[k] = parsed[k];
    }
  }
  return {
    accessToken: merged.IG_ACCESS_TOKEN.trim(),
    userId: merged.IG_USER_ID.trim() || 'me',
    apiBase: (merged.IG_API_BASE.trim() || DEFAULT_API_BASE).replace(/\/+$/, ''),
    handle: merged.IG_HANDLE.trim().replace(/^@/, '') || 'hitoami_official',
  };
}

function extractShortcode(url) {
  const match = String(url || '').match(IG_SHORTCODE_RE);
  if (!match) return null;
  return { kind: match[1].toLowerCase(), shortcode: match[2] };
}

function canonicalIgUrl(url, handle = 'hitoami_official') {
  const parsed = extractShortcode(url);
  if (!parsed) return String(url || '').split('?')[0].trim();
  const cleanHandle = String(handle || '').trim().replace(/^@/, '');
  if (cleanHandle) {
    return `https://www.instagram.com/${cleanHandle}/${parsed.kind}/${parsed.shortcode}/`;
  }
  return `https://www.instagram.com/${parsed.kind}/${parsed.shortcode}/`;
}

// Instagram shortcodes 区分大小写且可能含下划线，Shopify Metaobject handle 只允许小写字母数字和连字符。
// 先按小写 slug 生成易读 handle；若不同大小写 shortcode 恰好碰撞，则追加 4 位稳定哈希。
function buildSafeHandle(shortcode, usedHandles = new Set()) {
  const slug = String(shortcode || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const base = `ig-${slug || 'post'}`;
  if (!usedHandles.has(base)) {
    usedHandles.add(base);
    return base;
  }
  const hash = crypto.createHash('sha1').update(String(shortcode)).digest('hex').slice(0, 6);
  const candidate = `${base}-${hash}`;
  usedHandles.add(candidate);
  return candidate;
}

// 清理 IG 文案：去掉末尾标签墙与多余空行，保留前 1–2 句适合官网卡片与灯箱展示的说明。
function cleanCaption(raw, maxChars = DEFAULT_CAPTION_MAX) {
  if (!raw) return '';
  const lines = String(raw)
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim());

  // 从底部剥离纯 hashtag 行或空行
  while (lines.length > 0) {
    const tail = lines[lines.length - 1];
    if (!tail || /^(?:#[^\s#]+[\s　]*)+$/.test(tail)) {
      lines.pop();
    } else {
      break;
    }
  }

  let text = lines
    .filter(Boolean)
    .join(' ')
    .replace(/(?:^|[\s　])#[^\s#]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!text) return '';
  const chars = [...text];
  if (chars.length <= maxChars) return text;
  const sliced = chars.slice(0, maxChars - 1).join('').trimEnd();
  return `${sliced}…`;
}

// 毛线/编织内容热度分：收藏(×5)与评论/转发(×4)代表强烈“想跟着织/想买同款线”意向，
// 点赞(×1)与播放量(÷100)作为基础热度补充。无 insights 字段时自动退化为评论+点赞。
function computeHotScore(post) {
  const likes = Math.max(0, Number(post.like_count ?? post.likes ?? 0) || 0);
  const comments = Math.max(0, Number(post.comments_count ?? post.comments ?? 0) || 0);
  const saved = Math.max(0, Number(post.insights?.saved ?? post.saved ?? 0) || 0);
  const shares = Math.max(0, Number(post.insights?.shares ?? post.shares ?? 0) || 0);
  const views = Math.max(0, Number(post.insights?.views ?? post.insights?.plays ?? post.views ?? 0) || 0);
  const score = saved * 5 + comments * 4 + shares * 4 + likes + Math.round(views / 100);
  return { score, likes, comments, saved, shares, views };
}

function matchesHashtag(caption, hashtag) {
  const want = String(hashtag || '').trim().replace(/^#/, '').toLowerCase();
  if (!want) return true;
  const text = String(caption || '').toLowerCase();
  const re = new RegExp(`#${want.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=$|[\\s　#.,!?。、！？])`, 'i');
  return re.test(text);
}

function pickCarouselCoverUrl(raw) {
  const children = Array.isArray(raw.children?.data)
    ? raw.children.data
    : Array.isArray(raw.children)
      ? raw.children
      : [];
  const firstImage = children.find((c) => String(c?.media_type || '').toUpperCase() === 'IMAGE' && c?.media_url);
  if (firstImage?.media_url) return String(firstImage.media_url).trim();
  const firstThumb = children.find((c) => c?.thumbnail_url);
  if (firstThumb?.thumbnail_url) return String(firstThumb.thumbnail_url).trim();
  const firstMedia = children.find((c) => c?.media_url && String(c?.media_type || '').toUpperCase() !== 'VIDEO');
  if (firstMedia?.media_url) return String(firstMedia.media_url).trim();
  return String(raw.thumbnail_url || raw.media_url || '').trim();
}

function normalizePost(raw, handle = 'hitoami_official') {
  const parsed = extractShortcode(raw.permalink || raw.ig_url);
  if (!parsed) return null;
  const mediaType = String(raw.media_type || 'IMAGE').toUpperCase();
  const isVideo = mediaType === 'VIDEO' || parsed.kind === 'reel';
  const mediaUrl = mediaType === 'CAROUSEL_ALBUM'
    ? pickCarouselCoverUrl(raw)
    : String(raw.media_url || '').trim();
  const thumbUrl = String(raw.thumbnail_url || '').trim();
  if (!mediaUrl && !thumbUrl) return null;

  const metrics = computeHotScore(raw);
  const ts = raw.timestamp ? Date.parse(raw.timestamp) : 0;
  return {
    igId: String(raw.id || ''),
    shortcode: parsed.shortcode,
    kind: parsed.kind,
    igUrl: canonicalIgUrl(raw.permalink || raw.ig_url, handle),
    mediaType,
    mediaProductType: String(raw.media_product_type || (isVideo ? 'REELS' : 'FEED')).toUpperCase(),
    isVideo,
    mediaUrl,
    thumbnailUrl: thumbUrl,
    rawCaption: String(raw.caption || ''),
    cleanedCaption: cleanCaption(raw.caption || ''),
    timestamp: raw.timestamp || '',
    timestampMs: Number.isFinite(ts) ? ts : 0,
    ...metrics,
  };
}

function rankCandidates(rawPosts, options = {}) {
  const {
    top = DEFAULT_TOP,
    windowDays = 0,
    minScore = 0,
    hashtag = '',
    handle = 'hitoami_official',
    nowMs = Date.now(),
  } = options;

  const cutoffMs = windowDays > 0 ? nowMs - windowDays * 24 * 60 * 60 * 1000 : 0;
  const seen = new Set();
  const candidates = [];

  for (const raw of rawPosts || []) {
    const norm = normalizePost(raw, handle);
    if (!norm) continue;
    if (seen.has(norm.shortcode)) continue;
    seen.add(norm.shortcode);
    if (cutoffMs > 0 && norm.timestampMs > 0 && norm.timestampMs < cutoffMs) continue;
    if (!matchesHashtag(norm.rawCaption, hashtag)) continue;
    if (norm.score < minScore) continue;
    candidates.push(norm);
  }

  candidates.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.timestampMs !== a.timestampMs) return b.timestampMs - a.timestampMs;
    return a.shortcode.localeCompare(b.shortcode);
  });

  return candidates.slice(0, top);
}

function buildExistingIndex(existingMetaobjects) {
  const byShortcode = new Map();
  const handles = new Set();

  for (const node of existingMetaobjects || []) {
    if (!node) continue;
    if (node.handle) handles.add(String(node.handle));
    const fields = Array.isArray(node.fields) ? node.fields : [];
    const igUrlField = fields.find((f) => f.key === 'ig_url');
    const scoreField = fields.find((f) => f.key === 'hot_score');
    const parsed = extractShortcode(igUrlField?.value);
    const status = node.capabilities?.publishable?.status || 'UNKNOWN';
    const hotScore = scoreField?.value !== undefined && scoreField?.value !== null && scoreField?.value !== ''
      ? Number(scoreField.value)
      : null;
    if (parsed) {
      byShortcode.set(parsed.shortcode, {
        id: node.id,
        handle: node.handle,
        status,
        hotScore: Number.isFinite(hotScore) ? hotScore : null,
      });
    }
  }

  return { byShortcode, handles };
}

function planSyncActions(rankedCandidates, existingMetaobjects, options = {}) {
  const {
    maxNew = DEFAULT_MAX_NEW,
    activeCap = DEFAULT_ACTIVE_CAP,
    hasHotScoreField = false,
  } = options;
  const { byShortcode, handles } = buildExistingIndex(existingMetaobjects);
  const usedHandles = new Set(handles);
  const existingActive = (existingMetaobjects || []).filter(
    (n) => n?.capabilities?.publishable?.status === 'ACTIVE'
  ).length;
  let activeSlotsRemaining = Math.max(0, activeCap - existingActive);
  const actions = [];
  let createCount = 0;
  let createActiveCount = 0;
  let createDraftCount = 0;
  let refreshScoreCount = 0;

  for (let i = 0; i < rankedCandidates.length; i++) {
    const item = rankedCandidates[i];
    const rank = i + 1;
    const existing = byShortcode.get(item.shortcode);
    if (existing) {
      if (hasHotScoreField && existing.status === 'ACTIVE' && existing.hotScore !== item.score) {
        refreshScoreCount++;
        actions.push({
          rank,
          action: 'refresh_score',
          reason: `更新已发布条目热度分（${existing.hotScore ?? '空'} → ${item.score}，不动状态与商品）`,
          existing,
          post: item,
        });
      } else {
        actions.push({
          rank,
          action: 'skip_existing',
          reason: `已在 Shopify 中（${existing.handle} · ${existing.status}）`,
          existing,
          post: item,
        });
      }
      continue;
    }

    if (createCount < maxNew) {
      const targetHandle = buildSafeHandle(item.shortcode, usedHandles);
      createCount++;
      if (activeSlotsRemaining > 0) {
        activeSlotsRemaining--;
        createActiveCount++;
        actions.push({
          rank,
          action: 'create_active',
          targetStatus: 'ACTIVE',
          targetHandle,
          post: item,
        });
      } else {
        createDraftCount++;
        actions.push({
          rank,
          action: 'create_draft',
          targetStatus: 'DRAFT',
          targetHandle,
          post: item,
        });
      }
    } else {
      actions.push({
        rank,
        action: 'defer_max_new',
        reason: `超过单次新建上限（--max-new ${maxNew}），下次运行继续补齐`,
        post: item,
      });
    }
  }

  return {
    actions,
    summary: {
      existingTotal: (existingMetaobjects || []).length,
      existingActive,
      activeCap,
      activeSlotsBefore: Math.max(0, activeCap - existingActive),
      rankedCount: rankedCandidates.length,
      toCreate: createCount,
      toCreateActive: createActiveCount,
      toCreateDraft: createDraftCount,
      toRefreshScore: refreshScoreCount,
      skippedExisting: actions.filter((a) => a.action === 'skip_existing').length,
      deferred: actions.filter((a) => a.action === 'defer_max_new').length,
    },
  };
}

async function fetchJson(url) {
  const res = await fetch(url);
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = null;
  }
  if (!res.ok || data?.error) {
    const errMsg = data?.error?.message || `HTTP ${res.status}`;
    const err = new Error(`Instagram API error: ${errMsg}`);
    err.status = res.status;
    err.code = data?.error?.code;
    throw err;
  }
  return data;
}

async function fetchMediaInsights(mediaId, { accessToken, apiBase }) {
  const metricSets = ['views,saved,shares,reach', 'saved,shares,reach'];
  for (const metrics of metricSets) {
    try {
      const url = `${apiBase}/${encodeURIComponent(mediaId)}/insights?metric=${metrics}&access_token=${encodeURIComponent(accessToken)}`;
      const data = await fetchJson(url);
      const out = {};
      for (const entry of data?.data || []) {
        const val = entry?.values?.[0]?.value;
        if (typeof val === 'number') out[entry.name] = val;
      }
      return { ok: true, data: out };
    } catch {
      // 某些帖子类型（旧图文、未转为商业号前的历史帖）不支持部分 insights 指标，降级重试。
    }
  }
  return { ok: false, data: {} };
}

async function fetchInstagramPosts({ accessToken, userId, apiBase, fetchLimit = DEFAULT_FETCH_LIMIT, windowDays = 0, hashtag = '' }) {
  if (!accessToken) {
    throw new Error('Missing IG_ACCESS_TOKEN. Configure IG_ACCESS_TOKEN in .env or GitHub Actions Secrets, or pass --input <file.json> for offline dry-run.');
  }
  const fields = 'id,caption,media_type,media_product_type,media_url,thumbnail_url,children{media_type,media_url,thumbnail_url},permalink,timestamp,like_count,comments_count';
  const pageSize = Math.min(50, fetchLimit);
  let nextUrl = `${apiBase}/${encodeURIComponent(userId)}/media?fields=${fields}&limit=${pageSize}&access_token=${encodeURIComponent(accessToken)}`;
  const rawPosts = [];

  while (nextUrl && rawPosts.length < fetchLimit) {
    const page = await fetchJson(nextUrl);
    const items = Array.isArray(page?.data) ? page.data : [];
    for (const item of items) {
      rawPosts.push(item);
      if (rawPosts.length >= fetchLimit) break;
    }
    nextUrl = page?.paging?.next || null;
  }

  let insightsFailedCount = 0;
  const cutoffMs = windowDays > 0 ? Date.now() - windowDays * 24 * 60 * 60 * 1000 : 0;
  for (const post of rawPosts) {
    const ts = post.timestamp ? Date.parse(post.timestamp) : 0;
    if (cutoffMs > 0 && ts > 0 && ts < cutoffMs) continue;
    if (!matchesHashtag(post.caption, hashtag)) continue;
    if (post.id) {
      const ins = await fetchMediaInsights(post.id, { accessToken, apiBase });
      post.insights = ins.data;
      if (!ins.ok) insightsFailedCount++;
    }
  }

  return { posts: rawPosts, insightsFailedCount };
}

async function refreshInstagramToken({ accessToken, apiBase }) {
  if (!accessToken) throw new Error('Missing IG_ACCESS_TOKEN for --refresh-token.');
  const base = apiBase.includes('graph.instagram.com') ? 'https://graph.instagram.com' : apiBase;
  const url = `${base}/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(accessToken)}`;
  const data = await fetchJson(url);
  return {
    tokenType: data.token_type || 'bearer',
    expiresInSeconds: Number(data.expires_in || 0),
    expiresInDays: Math.round((Number(data.expires_in || 0) / 86400) * 10) / 10,
    refreshed: Boolean(data.access_token),
  };
}

async function fetchExistingIgPosts(gql) {
  const query = `query($after: String) {
    metaobjects(type: "ig_post", first: 100, after: $after) {
      nodes {
        id
        handle
        capabilities { publishable { status } }
        fields { key value }
      }
      pageInfo { hasNextPage endCursor }
    }
  }`;
  const nodes = [];
  let after = null;
  do {
    const page = (await gql(query, { after })).metaobjects;
    nodes.push(...(page?.nodes || []));
    after = page?.pageInfo?.hasNextPage ? page.pageInfo.endCursor : null;
  } while (after);
  return nodes;
}

async function waitForFileReady(gql, fileId, { maxAttempts = 12, delayMs = 2500 } = {}) {
  const query = `query($id: ID!) {
    node(id: $id) {
      ... on MediaImage { id fileStatus }
      ... on Video { id fileStatus }
      ... on GenericFile { id fileStatus }
    }
  }`;
  let status = 'PROCESSING';
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const data = await gql(query, { id: fileId });
    status = data?.node?.fileStatus || 'UNKNOWN';
    if (status === 'READY' || status === 'FAILED') return status;
    await new Promise((r) => setTimeout(r, delayMs));
  }
  return status;
}

async function createShopifyFile(gql, { sourceUrl, contentType, alt }) {
  if (!sourceUrl) return null;
  const mutation = `mutation($files: [FileCreateInput!]!) {
    fileCreate(files: $files) {
      files { id fileStatus }
      userErrors { field message code }
    }
  }`;
  const res = (await gql(mutation, {
    files: [{ originalSource: sourceUrl, contentType, alt: alt || 'hitoami Instagram' }],
  })).fileCreate;
  if (res?.userErrors?.length) {
    throw new Error(`fileCreate failed: ${res.userErrors.map((e) => e.message).join('; ')}`);
  }
  const file = res?.files?.[0];
  if (!file?.id) return null;
  const finalStatus = await waitForFileReady(gql, file.id);
  if (finalStatus === 'FAILED') {
    throw new Error(`Shopify file processing FAILED for ${file.id}`);
  }
  return { id: file.id, status: finalStatus };
}

const MAX_VIDEO_BYTES = 100 * 1024 * 1024;

async function uploadVideoViaStagedUpload(gql, { sourceUrl, filename, alt }) {
  const mediaRes = await fetch(sourceUrl);
  if (!mediaRes.ok) {
    throw new Error(`下载 IG 视频失败（HTTP ${mediaRes.status}）`);
  }
  const buf = Buffer.from(await mediaRes.arrayBuffer());
  if (!buf.length) throw new Error('下载到的 IG 视频为空');
  if (buf.length > MAX_VIDEO_BYTES) {
    throw new Error(`IG 视频体积超过 100MB 上限（${Math.round(buf.length / 1024 / 1024)}MB）`);
  }

  const stagedMutation = `mutation($input: [StagedUploadInput!]!) {
    stagedUploadsCreate(input: $input) {
      stagedTargets {
        url
        resourceUrl
        parameters { name value }
      }
      userErrors { field message }
    }
  }`;
  const staged = (await gql(stagedMutation, {
    input: [{
      filename: filename || 'ig-reel.mp4',
      mimeType: 'video/mp4',
      resource: 'VIDEO',
      fileSize: String(buf.length),
      httpMethod: 'POST',
    }],
  })).stagedUploadsCreate;
  if (staged?.userErrors?.length || !staged?.stagedTargets?.[0]) {
    throw new Error(`stagedUploadsCreate failed: ${staged?.userErrors?.map((e) => e.message).join('; ') || 'no target'}`);
  }
  const target = staged.stagedTargets[0];
  const form = new FormData();
  for (const p of target.parameters || []) {
    form.append(p.name, p.value);
  }
  form.append('file', new Blob([buf], { type: 'video/mp4' }), filename || 'ig-reel.mp4');

  const uploadRes = await fetch(target.url, { method: 'POST', body: form });
  if (!uploadRes.ok) {
    throw new Error(`Shopify staged video upload failed (HTTP ${uploadRes.status})`);
  }

  return createShopifyFile(gql, {
    sourceUrl: target.resourceUrl,
    contentType: 'VIDEO',
    alt,
  });
}

async function checkIgPostHasHotScore(gql) {
  try {
    const data = await gql(`{ metaobjectDefinitionByType(type: "ig_post") { fieldDefinitions { key } } }`);
    const keys = (data?.metaobjectDefinitionByType?.fieldDefinitions || []).map((f) => f.key);
    return keys.includes('hot_score');
  } catch {
    return false;
  }
}

async function updateExistingHotScore(gql, { id, score }) {
  const mutation = `mutation($id: ID!, $metaobject: MetaobjectUpdateInput!) {
    metaobjectUpdate(id: $id, metaobject: $metaobject) {
      metaobject { id handle }
      userErrors { field message code }
    }
  }`;
  // 仅更新 hot_score 字段，不传 capabilities（不动发布状态）也不动其他任何字段
  const res = (await gql(mutation, {
    id,
    metaobject: {
      fields: [{ key: 'hot_score', value: String(Math.max(0, Math.round(score))) }],
    },
  })).metaobjectUpdate;
  if (res?.userErrors?.length) {
    throw new Error(`hot_score update failed: ${res.userErrors.map((e) => e.message).join('; ')}`);
  }
  return res.metaobject;
}

async function createIgPostEntry(gql, { targetHandle, targetStatus = 'DRAFT', post, hasHotScoreField = false }) {
  let videoFile = null;
  let coverFile = null;
  const warnings = [];

  if (post.isVideo) {
    if (post.mediaUrl) {
      try {
        videoFile = await uploadVideoViaStagedUpload(gql, {
          sourceUrl: post.mediaUrl,
          filename: `${targetHandle}.mp4`,
          alt: post.cleanedCaption || targetHandle,
        });
      } catch (err) {
        warnings.push(`视频转存失败（将走 IG Embed 兜底）：${err.message}`);
      }
    }
    if (post.thumbnailUrl) {
      try {
        coverFile = await createShopifyFile(gql, {
          sourceUrl: post.thumbnailUrl,
          contentType: 'IMAGE',
          alt: post.cleanedCaption || targetHandle,
        });
      } catch (err) {
        warnings.push(`封面图转存失败：${err.message}`);
      }
    }
  } else if (post.mediaUrl || post.thumbnailUrl) {
    const coverCandidates = [post.mediaUrl, post.thumbnailUrl].filter(Boolean);
    let lastErr = null;
    for (const candidateUrl of [...new Set(coverCandidates)]) {
      try {
        coverFile = await createShopifyFile(gql, {
          sourceUrl: candidateUrl,
          contentType: 'IMAGE',
          alt: post.cleanedCaption || targetHandle,
        });
        if (coverFile) break;
      } catch (err) {
        lastErr = err;
      }
    }
    if (!coverFile && lastErr) {
      warnings.push(`图片转存失败：${lastErr.message}`);
    }
  }

  if (!videoFile && !coverFile) {
    throw new Error(`帖子 ${post.shortcode} 既无可用视频也无可用封面，跳过写入`);
  }

  const fields = [{ key: 'ig_url', value: post.igUrl }];
  if (videoFile?.id) fields.push({ key: 'video', value: videoFile.id });
  if (coverFile?.id) fields.push({ key: 'cover', value: coverFile.id });
  if (post.cleanedCaption) fields.push({ key: 'caption', value: post.cleanedCaption });
  if (hasHotScoreField) fields.push({ key: 'hot_score', value: String(Math.max(0, Math.round(post.score))) });

  const status = targetStatus === 'ACTIVE' ? 'ACTIVE' : 'DRAFT';
  const mutation = `mutation($metaobject: MetaobjectCreateInput!) {
    metaobjectCreate(metaobject: $metaobject) {
      metaobject {
        id
        handle
        capabilities { publishable { status } }
      }
      userErrors { field message code }
    }
  }`;
  const created = (await gql(mutation, {
    metaobject: {
      type: 'ig_post',
      handle: targetHandle,
      capabilities: { publishable: { status } },
      fields,
    },
  })).metaobjectCreate;

  if (created?.userErrors?.length) {
    throw new Error(`metaobjectCreate failed: ${created.userErrors.map((e) => e.message).join('; ')}`);
  }
  return {
    metaobject: created.metaobject,
    videoId: videoFile?.id || null,
    coverId: coverFile?.id || null,
    warnings,
  };
}

function adminMetaobjectUrl(store, metaobjectGid) {
  const storeSlug = String(store || '').replace(/\.myshopify\.com$/i, '').trim();
  const numericId = String(metaobjectGid || '').split('/').pop();
  if (!storeSlug || !numericId || !/^\d+$/.test(numericId)) return '';
  return `https://admin.shopify.com/store/${storeSlug}/content/metaobjects/entries/ig_post/${numericId}`;
}

function formatMarkdownSummary(report) {
  const activeCap = report.options?.activeCap ?? report.summary?.activeCap ?? DEFAULT_ACTIVE_CAP;
  const modeLabel = report.write
    ? `写入模式（已发布上限 ${activeCap} 条，未满自动发布、满额转 DRAFT 草稿）`
    : `Dry-Run 预览模式（未写入 Shopify；已发布上限 ${activeCap} 条）`;
  const lines = [
    `## Instagram Top ${report.options.top} 自动同步报告`,
    '',
    `- 模式：${modeLabel}`,
    `- 时间窗口：${report.options.windowDays > 0 ? `近 ${report.options.windowDays} 天` : '全账号历史（受 --fetch-limit 限制）'}`,
    `- Shopify 现有 \`ig_post\`：共 ${report.summary.existingTotal} 条（其中已发布 ACTIVE ${report.summary.existingActive} / 上限 ${activeCap} 条）`,
    `- 本次进榜：${report.summary.rankedCount} 条｜已存在跳过：${report.summary.skippedExisting} 条｜${
      report.write
        ? `自动发布：${report.createdActiveCount ?? 0} 条｜新建草稿：${report.createdDraftCount ?? 0} 条｜刷新热度分：${report.refreshedScoreCount ?? 0} 条`
        : `计划自动发布：${report.summary.toCreateActive ?? 0} 条｜计划建草稿：${report.summary.toCreateDraft ?? report.summary.toCreate ?? 0} 条｜计划刷新热度分：${report.summary.toRefreshScore ?? 0} 条`
    }｜延后：${report.summary.deferred} 条`,
    '',
    '| # | 状态 | 热度分 | 收藏 / 评论 / 转发 / 点赞 / 播放 | 说明预览 | 链接与备注 |',
    '|---:|---|---:|---|---|---|',
  ];

  for (const row of report.results || report.actions || []) {
    const p = row.post;
    const stats = `${p.saved} / ${p.comments} / ${p.shares} / ${p.likes} / ${p.views}`;
    const preview = (p.cleanedCaption || p.shortcode).replace(/\|/g, '\\|').slice(0, 36);
    let badge = row.action;
    if (row.action === 'created_active') badge = '🚀 已自动发布 (ACTIVE)';
    else if (row.action === 'created_draft') badge = '🆕 已建草稿 (DRAFT)';
    else if (row.action === 'create_active') badge = '📤 计划自动发布 (ACTIVE)';
    else if (row.action === 'create_draft') badge = '📝 计划建草稿 (DRAFT)';
    else if (row.action === 'refreshed_score') badge = '📈 已刷新热度分';
    else if (row.action === 'refresh_score') badge = '📊 计划刷新热度分';
    else if (row.action === 'skip_existing') badge = `⏭️ 已存在 (${row.existing?.status || '-'})`;
    else if (row.action === 'defer_max_new') badge = '⏳ 延后至下次';
    else if (row.action === 'error') badge = '❌ 失败';

    const notes = [`[IG](${p.igUrl})`];
    if (row.adminUrl) notes.push(`[Shopify 审核](${row.adminUrl})`);
    if (row.error) notes.push(`错误：${String(row.error).replace(/\|/g, '\\|')}`);
    if (Array.isArray(row.warnings) && row.warnings.length) {
      notes.push(`注意：${row.warnings.join('；').replace(/\|/g, '\\|')}`);
    }
    lines.push(`| ${row.rank} | ${badge} | ${p.score} | ${stats} | ${preview} | ${notes.join(' · ')} |`);
  }

  if (report.insightsFailedCount > 0) {
    lines.push('');
    lines.push(`- ⚠️ 有 ${report.insightsFailedCount} 条帖子未能获取 Insights（收藏/转发/播放），已自动退化为点赞+评论计分`);
  }
  if (report.hasHotScoreField === false) {
    lines.push('');
    lines.push('- ℹ️ Shopify `ig_post` 尚未添加 `hot_score` 字段，本次未写入热度分（加字段后首页将自动按热度排序）');
  }

  return `${lines.join('\n')}\n`;
}

async function runSync(opts, { cwd = process.cwd(), env = process.env } = {}) {
  const igEnv = loadInstagramEnv(cwd, { env });
  if (opts.refreshToken) {
    return refreshInstagramToken(igEnv);
  }

  let insightsFailedCount = 0;
  let rawPosts;
  if (opts.input) {
    rawPosts = JSON.parse(fs.readFileSync(path.resolve(cwd, opts.input), 'utf8'));
  } else {
    const fetched = await fetchInstagramPosts({
      ...igEnv,
      fetchLimit: opts.fetchLimit,
      windowDays: opts.windowDays,
      hashtag: opts.hashtag,
    });
    rawPosts = fetched.posts;
    insightsFailedCount = fetched.insightsFailedCount;
  }

  const postList = Array.isArray(rawPosts) ? rawPosts : (Array.isArray(rawPosts?.data) ? rawPosts.data : []);
  const ranked = rankCandidates(postList, {
    top: opts.top,
    windowDays: opts.windowDays,
    minScore: opts.minScore,
    hashtag: opts.hashtag,
    handle: igEnv.handle,
  });

  const shopifyEnv = loadEnv(cwd, { env });
  const gql = client(shopifyEnv.store, await getToken(shopifyEnv));
  const [existing, hasHotScoreField] = await Promise.all([
    fetchExistingIgPosts(gql),
    checkIgPostHasHotScore(gql),
  ]);
  const plan = planSyncActions(ranked, existing, {
    maxNew: opts.maxNew,
    activeCap: opts.activeCap,
    hasHotScoreField,
  });

  const results = [];
  let createdCount = 0;
  let createdActiveCount = 0;
  let createdDraftCount = 0;
  let refreshedScoreCount = 0;

  for (const item of plan.actions) {
    if (!opts.write) {
      const existingUrl = item.existing?.id ? adminMetaobjectUrl(shopifyEnv.store, item.existing.id) : '';
      results.push({ ...item, ...(existingUrl ? { adminUrl: existingUrl } : {}) });
      continue;
    }

    if (item.action === 'refresh_score' && hasHotScoreField && item.existing?.id) {
      try {
        await updateExistingHotScore(gql, { id: item.existing.id, score: item.post.score });
        refreshedScoreCount++;
        results.push({
          ...item,
          action: 'refreshed_score',
          adminUrl: adminMetaobjectUrl(shopifyEnv.store, item.existing.id),
        });
      } catch (err) {
        results.push({
          ...item,
          action: 'error',
          error: err.message,
          adminUrl: adminMetaobjectUrl(shopifyEnv.store, item.existing.id),
        });
      }
      continue;
    }

    if (item.action !== 'create_active' && item.action !== 'create_draft') {
      const existingUrl = item.existing?.id ? adminMetaobjectUrl(shopifyEnv.store, item.existing.id) : '';
      results.push({ ...item, ...(existingUrl ? { adminUrl: existingUrl } : {}) });
      continue;
    }

    try {
      const created = await createIgPostEntry(gql, {
        targetHandle: item.targetHandle,
        targetStatus: item.targetStatus,
        post: item.post,
        hasHotScoreField,
      });
      createdCount++;
      const actualStatus = created.metaobject.capabilities?.publishable?.status || item.targetStatus;
      if (actualStatus === 'ACTIVE') createdActiveCount++;
      else createdDraftCount++;
      results.push({
        ...item,
        action: actualStatus === 'ACTIVE' ? 'created_active' : 'created_draft',
        metaobjectId: created.metaobject.id,
        handle: created.metaobject.handle,
        status: actualStatus,
        adminUrl: adminMetaobjectUrl(shopifyEnv.store, created.metaobject.id),
        videoId: created.videoId,
        coverId: created.coverId,
        warnings: created.warnings,
      });
    } catch (err) {
      results.push({
        ...item,
        action: 'error',
        error: err.message,
      });
    }
  }

  const report = {
    write: opts.write,
    hasHotScoreField,
    insightsFailedCount,
    options: {
      top: opts.top,
      activeCap: opts.activeCap,
      windowDays: opts.windowDays,
      maxNew: opts.maxNew,
      fetchLimit: opts.fetchLimit,
      minScore: opts.minScore,
      hashtag: opts.hashtag,
    },
    summary: plan.summary,
    createdCount,
    createdActiveCount,
    createdDraftCount,
    refreshedScoreCount,
    results,
  };

  if (opts.summaryFile) {
    fs.appendFileSync(opts.summaryFile, formatMarkdownSummary(report));
  }
  return report;
}

if (require.main === module) {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log('Usage: npm run ig:sync -- [--write] [--top 24] [--active-cap 24] [--window-days 0|30] [--max-new 5] [--fetch-limit 100] [--hashtag tag] [--input file.json] [--summary-file path] [--json] [--refresh-token]');
    process.exit(0);
  }
  runSync(opts)
    .then((report) => {
      if (opts.json || opts.refreshToken) {
        console.log(JSON.stringify(report, null, 2));
      } else {
        console.log(formatMarkdownSummary(report));
      }
      const hasErrors = Array.isArray(report.results) && report.results.some((r) => r.action === 'error');
      if (hasErrors) process.exit(1);
    })
    .catch((err) => {
      console.error(err.message);
      process.exit(1);
    });
}

module.exports = {
  DEFAULT_API_BASE,
  DEFAULT_TOP,
  DEFAULT_ACTIVE_CAP,
  DEFAULT_MAX_NEW,
  parseArgs,
  loadInstagramEnv,
  extractShortcode,
  canonicalIgUrl,
  buildSafeHandle,
  cleanCaption,
  computeHotScore,
  matchesHashtag,
  normalizePost,
  rankCandidates,
  buildExistingIndex,
  planSyncActions,
  adminMetaobjectUrl,
  formatMarkdownSummary,
  runSync,
};

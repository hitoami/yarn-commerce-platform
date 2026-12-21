const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const {
  parseArgs,
  extractShortcode,
  canonicalIgUrl,
  buildSafeHandle,
  cleanCaption,
  computeHotScore,
  matchesHashtag,
  rankCandidates,
  planSyncActions,
  adminMetaobjectUrl,
  formatMarkdownSummary,
} = require('../scripts/ig-sync-drafts.cjs');

test('extractShortcode preserves case-sensitive Instagram shortcode across reel/p/tv URLs', () => {
  assert.deepEqual(
    extractShortcode('https://www.instagram.com/hitoami_official/reel/DgZkQugzL_N/?igsh=abc'),
    { kind: 'reel', shortcode: 'DgZkQugzL_N' }
  );
  assert.deepEqual(
    extractShortcode('https://www.instagram.com/p/DgXrTZXE_o5/'),
    { kind: 'p', shortcode: 'DgXrTZXE_o5' }
  );
  assert.equal(extractShortcode('https://www.instagram.com/hitoami_official/'), null);
  assert.equal(
    canonicalIgUrl('https://www.instagram.com/reel/DgZkQugzL_N/?utm_source=ig_web'),
    'https://www.instagram.com/hitoami_official/reel/DgZkQugzL_N/'
  );
});

test('buildSafeHandle normalizes characters and avoids case-insensitive collisions', () => {
  const used = new Set();
  const h1 = buildSafeHandle('DgZkQugzL_N', used);
  const h2 = buildSafeHandle('dgzkqugzl_n', used);
  assert.equal(h1, 'ig-dgzkqugzl-n');
  assert.notEqual(h2, h1);
  assert.match(h2, /^ig-dgzkqugzl-n-[0-9a-f]{6}$/);
});

test('cleanCaption strips trailing hashtag walls and truncates cleanly', () => {
  const raw = '透かし編みのバケットバッグを作りました🧶\nやさしいイエローが春にぴったり。\n\n#編み物 #かぎ針編み #毛糸 #hitoami';
  assert.equal(
    cleanCaption(raw),
    '透かし編みのバケットバッグを作りました🧶 やさしいイエローが春にぴったり。'
  );
  assert.equal(cleanCaption('#編み物 #毛糸 #diy'), '');
  const longText = 'あ'.repeat(160);
  const clipped = cleanCaption(longText, 40);
  assert.equal([...clipped].length, 40);
  assert.ok(clipped.endsWith('…'));
});

test('computeHotScore weights saves/comments/shares higher and gracefully degrades without insights', () => {
  const highSave = computeHotScore({
    like_count: 100,
    comments_count: 10,
    insights: { saved: 80, shares: 15, views: 5000 },
  });
  // 80*5 + 10*4 + 15*4 + 100 + 50 = 650
  assert.equal(highSave.score, 650);

  const noInsights = computeHotScore({ like_count: 42, comments_count: 5 });
  // 5*4 + 42 = 62
  assert.equal(noInsights.score, 62);
});

test('rankCandidates filters by windowDays/hashtag/minScore and sorts by score desc', () => {
  const nowMs = Date.parse('2026-12-21T12:00:00Z');
  const posts = [
    {
      id: '1',
      permalink: 'https://www.instagram.com/reel/OldViral001/',
      media_type: 'VIDEO',
      media_url: 'https://cdn.example/old.mp4',
      thumbnail_url: 'https://cdn.example/old.jpg',
      caption: '古い人気投稿 #hitoami_shop',
      timestamp: '2026-10-01T00:00:00Z',
      like_count: 500,
      comments_count: 40,
      insights: { saved: 200, shares: 30, views: 20000 },
    },
    {
      id: '2',
      permalink: 'https://www.instagram.com/reel/RecentMid02/',
      media_type: 'VIDEO',
      media_url: 'https://cdn.example/mid.mp4',
      thumbnail_url: 'https://cdn.example/mid.jpg',
      caption: '新作かぎ針ポーチ #hitoami_shop',
      timestamp: '2026-12-18T00:00:00Z',
      like_count: 80,
      comments_count: 6,
      insights: { saved: 30, shares: 5, views: 3000 },
    },
    {
      id: '3',
      permalink: 'https://www.instagram.com/reel/RecentTop03/',
      media_type: 'VIDEO',
      media_url: 'https://cdn.example/top.mp4',
      thumbnail_url: 'https://cdn.example/top.jpg',
      caption: 'ふわふわマフラーの編み方 #hitoami_shop',
      timestamp: '2026-12-19T00:00:00Z',
      like_count: 150,
      comments_count: 25,
      insights: { saved: 120, shares: 20, views: 10000 },
    },
    {
      id: '4',
      permalink: 'https://www.instagram.com/p/NoMedia0004/',
      media_type: 'IMAGE',
      caption: 'No media url should be skipped',
      timestamp: '2026-12-20T00:00:00Z',
      like_count: 999,
    },
  ];

  const recent = rankCandidates(posts, { top: 12, windowDays: 30, nowMs });
  assert.deepEqual(
    recent.map((p) => p.shortcode),
    ['RecentTop03', 'RecentMid02']
  );

  const allTime = rankCandidates(posts, { top: 2, windowDays: 0, nowMs });
  assert.deepEqual(
    allTime.map((p) => p.shortcode),
    ['OldViral001', 'RecentTop03']
  );

  assert.equal(matchesHashtag('新作 #hitoami_shop #編み物', '#hitoami_shop'), true);
  assert.equal(matchesHashtag('新作 #hitoami_shop_extra', '#hitoami_shop'), false);
});

test('planSyncActions dedupes manually-named existing entries (ACTIVE or DRAFT), never overwrites, respects maxNew', () => {
  const ranked = rankCandidates([
    {
      id: '10',
      permalink: 'https://www.instagram.com/hitoami_official/reel/DgZkQugzL_N/',
      media_type: 'VIDEO',
      media_url: 'https://cdn.example/1.mp4',
      caption: '已有线上激活帖',
      like_count: 500,
    },
    {
      id: '11',
      permalink: 'https://www.instagram.com/reel/DraftedOp11/',
      media_type: 'VIDEO',
      media_url: 'https://cdn.example/2.mp4',
      caption: '运营已下架回草稿的帖，绝不能自动复活',
      like_count: 400,
    },
    {
      id: '12',
      permalink: 'https://www.instagram.com/reel/BrandNew012/',
      media_type: 'VIDEO',
      media_url: 'https://cdn.example/3.mp4',
      caption: '新爆款 1',
      like_count: 300,
    },
    {
      id: '13',
      permalink: 'https://www.instagram.com/p/BrandNew013/',
      media_type: 'IMAGE',
      media_url: 'https://cdn.example/4.jpg',
      caption: '新爆款 2（超出 maxNew=1 应延后）',
      like_count: 200,
    },
  ]);

  const existing = [
    {
      id: 'gid://shopify/Metaobject/689894916409',
      handle: 'ig-bucket-bag',
      capabilities: { publishable: { status: 'ACTIVE' } },
      fields: [{ key: 'ig_url', value: 'https://www.instagram.com/hitoami_official/reel/DgZkQugzL_N/' }],
    },
    {
      id: 'gid://shopify/Metaobject/700000000001',
      handle: 'ig-draftedop11',
      capabilities: { publishable: { status: 'DRAFT' } },
      fields: [{ key: 'ig_url', value: 'https://www.instagram.com/hitoami_official/reel/DraftedOp11/' }],
    },
  ];

  const plan = planSyncActions(ranked, existing, { maxNew: 1, activeCap: 0 });
  assert.equal(plan.summary.existingTotal, 2);
  assert.equal(plan.summary.existingActive, 1);
  assert.equal(plan.summary.skippedExisting, 2);
  assert.equal(plan.summary.toCreate, 1);
  assert.equal(plan.summary.toCreateDraft, 1);
  assert.equal(plan.summary.toCreateActive, 0);
  assert.equal(plan.summary.deferred, 1);

  assert.equal(plan.actions[0].action, 'skip_existing');
  assert.equal(plan.actions[0].existing.handle, 'ig-bucket-bag');
  assert.equal(plan.actions[1].action, 'skip_existing');
  assert.equal(plan.actions[1].existing.status, 'DRAFT');
  assert.equal(plan.actions[2].action, 'create_draft');
  assert.equal(plan.actions[2].targetStatus, 'DRAFT');
  assert.equal(plan.actions[2].targetHandle, 'ig-brandnew012');
  assert.equal(plan.actions[3].action, 'defer_max_new');

  // Under activeCap: fills remaining active slots as ACTIVE, then spills over to DRAFT;
  // existing DRAFT is NEVER resurrected, and ACTIVE gets refresh_score only when hasHotScoreField=true
  const planWithCap = planSyncActions(ranked, existing, {
    maxNew: 5,
    activeCap: 2,
    hasHotScoreField: true,
  });
  assert.equal(planWithCap.summary.activeSlotsBefore, 1);
  assert.equal(planWithCap.summary.toCreateActive, 1);
  assert.equal(planWithCap.summary.toCreateDraft, 1);
  assert.equal(planWithCap.summary.toRefreshScore, 1);
  assert.equal(planWithCap.actions[0].action, 'refresh_score');
  assert.equal(planWithCap.actions[1].action, 'skip_existing');
  assert.equal(planWithCap.actions[1].existing.status, 'DRAFT');
  assert.equal(planWithCap.actions[2].action, 'create_active');
  assert.equal(planWithCap.actions[2].targetStatus, 'ACTIVE');
  assert.equal(planWithCap.actions[3].action, 'create_draft');
  assert.equal(planWithCap.actions[3].targetStatus, 'DRAFT');

  assert.equal(
    adminMetaobjectUrl('tutaka-54.myshopify.com', 'gid://shopify/Metaobject/689894916409'),
    'https://admin.shopify.com/store/tutaka-54/content/metaobjects/entries/ig_post/689894916409'
  );

  const md = formatMarkdownSummary({
    write: false,
    createdCount: 0,
    hasHotScoreField: false,
    options: { top: 24, activeCap: 24, windowDays: 30 },
    summary: planWithCap.summary,
    results: [
      ...planWithCap.actions,
      {
        rank: 5,
        action: 'error',
        error: 'Shopify file upload timeout',
        warnings: ['视频转存失败'],
        post: ranked[0],
      },
    ],
  });
  assert.match(md, /Dry-Run/);
  assert.match(md, /计划自动发布：1 条/);
  assert.match(md, /计划建草稿：1 条/);
  assert.match(md, /错误：Shopify file upload timeout/);
  assert.match(md, /注意：视频转存失败/);
  assert.match(md, /已存在 \(DRAFT\)/);
});

test('CLI parseArgs defaults to dry-run and GitHub workflow guards secrets, weekly cron, and activeCap', () => {
  const def = parseArgs([]);
  assert.equal(def.write, false);
  assert.equal(def.top, 24);
  assert.equal(def.activeCap, 24);
  assert.equal(def.maxNew, 5);

  const custom = parseArgs(['--write', '--top', '15', '--active-cap', '0', '--window-days', '30', '--max-new', '8', '--fetch-limit', '150', '--hashtag', '#hitoami_shop']);
  assert.equal(custom.write, true);
  assert.equal(custom.top, 15);
  assert.equal(custom.activeCap, 0);
  assert.equal(custom.windowDays, 30);
  assert.equal(custom.maxNew, 8);
  assert.equal(custom.fetchLimit, 150);
  assert.equal(custom.hashtag, '#hitoami_shop');
  assert.equal(parseArgs(['--active-cap', '-1']).activeCap, 0);
  assert.equal(parseArgs(['--active-cap', 'abc']).activeCap, 0);

  const scriptSrc = fs.readFileSync('scripts/ig-sync-drafts.cjs', 'utf8');
  assert.match(scriptSrc, /targetStatus === 'ACTIVE' \? 'ACTIVE' : 'DRAFT'/);
  assert.doesNotMatch(scriptSrc, /metaobjectUpsert/, 'sync script must never upsert/overwrite existing entries');
  // metaobjectUpdate is strictly restricted to hot_score field only (never passes capabilities)
  const updateBlock = (scriptSrc.match(/async function updateExistingHotScore[\s\S]*?\n\}/)?.[0] || '').replace(/\/\/[^\n]*/g, '');
  assert.ok(updateBlock, 'updateExistingHotScore exists');
  assert.doesNotMatch(updateBlock, /capabilities/, 'hot_score refresh must never touch publishable status');
  assert.match(updateBlock, /key:\s*'hot_score'/);

  const wf = fs.readFileSync('.github/workflows/ig-sync-drafts.yml', 'utf8');
  assert.match(wf, /cron:\s*'0 11 \* \* 1'/);
  assert.match(wf, /dry_run:/);
  assert.match(wf, /active_cap:/);
  assert.match(wf, /fetch_limit:/);
  assert.match(wf, /default:\s*true/);
  assert.match(wf, /IG_ACCESS_TOKEN/);
  assert.match(wf, /IN_TOP:\s*\$\{\{\s*inputs\.top/);
  assert.match(wf, /IN_ACTIVE_CAP:\s*\$\{\{\s*inputs\.active_cap/);
  assert.match(wf, /IN_FETCH_LIMIT:\s*\$\{\{\s*inputs\.fetch_limit/);
  assert.doesNotMatch(wf, /"--top"\s+"\$\{\{/, 'workflow must pass inputs through env vars to prevent shell injection');
  assert.match(wf, /scripts\/ig-sync-drafts\.cjs/);
  assert.match(scriptSrc, /stagedUploadsCreate/, 'videos must upload via stagedUploadsCreate');
});

test('normalizePost handles CAROUSEL_ALBUM starting with a video by picking an image child or thumbnail', () => {
  const { normalizePost } = require('../scripts/ig-sync-drafts.cjs');
  const post = normalizePost({
    id: 'carousel-1',
    permalink: 'https://www.instagram.com/p/CarouselVid1/',
    media_type: 'CAROUSEL_ALBUM',
    media_url: 'https://cdn.example/first-slide-is-video.mp4',
    children: {
      data: [
        { media_type: 'VIDEO', media_url: 'https://cdn.example/v.mp4', thumbnail_url: 'https://cdn.example/v-thumb.jpg' },
        { media_type: 'IMAGE', media_url: 'https://cdn.example/slide2.jpg' },
      ],
    },
    caption: 'Carousel test',
  });
  assert.equal(post.isVideo, false);
  assert.equal(post.mediaUrl, 'https://cdn.example/slide2.jpg');
});

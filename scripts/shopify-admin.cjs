#!/usr/bin/env node
// Shopify Admin GraphQL CLI. Credentials come from .env (never committed); the
// access token is exchanged per run via client credentials and never stored.
//
//   npm run admin -- summary
//   npm run admin -- coverage ja
//   npm run admin -- coverage ja --active-only
//   npm run admin -- audit-health
//   npm run admin -- '{ shop { name } }'
//   npm run admin -- -f query.graphql --vars '{"first":5}'
//   npm run admin -- --write -f change.graphql   (mutations need --write)

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const API_VERSION = '2026-07';

const PRESETS = {
  summary: `{
    shop { name myshopifyDomain currencyCode }
    productsCount { count }
    metaobjectDefinitions(first: 50) { nodes { name type metaobjectsCount } }
    shopLocales { locale primary published }
    menus(first: 20) { nodes { title handle } }
  }`,
};

const COVERAGE_TYPES = [
  'PRODUCT', 'COLLECTION', 'METAOBJECT', 'METAFIELD', 'MENU', 'LINK', 'PAGE',
  'ONLINE_STORE_THEME_JSON_TEMPLATE', 'ONLINE_STORE_THEME_SECTION_GROUP', 'ONLINE_STORE_THEME_LOCALE_CONTENT',
];

const CORE_YARN_METAFIELDS = [
  'thickness',
  'composition',
  'color_type',
  'spec_line',
  'ball_weight_g',
  'ball_length_m',
];

// Retired yarn.* metafields per docs/design/yarn-taxonomy.md (PR #437):
// zero theme Liquid readers; leftover unstructured values pollute Translate & Adapt.
const RETIRED_YARN_METAFIELDS = [
  'short_description',
  'spec_line',
  'needle_knit',
  'needle_crochet',
  'needle_size',
  'gauge',
  'usage_estimates',
  'material',
  'texture',
  'use',
  'beginner_reason',
  'fluffy',
  'crochet',
  'undyed',
];

// Yarn-only 8-field spec keys that must not remain on 手工成品 products
// (display keys like yarn.card_image / yarn.subtitle / yarn.card_line are preserved).
const FINISHED_GOODS_FORBIDDEN_YARN_METAFIELDS = [
  'fiber',
  'composition',
  'ball_weight_g',
  'ball_length_m',
  'thickness',
  'color_type',
  'works',
  'care',
];

const RETIRED_YARN_METAFIELD_SET = new Set(RETIRED_YARN_METAFIELDS);
const FINISHED_GOODS_FORBIDDEN_YARN_SET = new Set(FINISHED_GOODS_FORBIDDEN_YARN_METAFIELDS);

// Products whose solid and variegated variants legitimately have two different fiber recipes
// documented together in body copy.
const COMPOSITION_AUDIT_EXEMPT_HANDLES = new Set([
  'yarn-fruit-candy-fluffy-100g',
]);

const FIBER_KEYWORD_RE = /(?:棉|綿|コットン|cotton|羊毛|ウール|wool|腈纶|アクリル|acrylic|锦纶|尼龙|ナイロン|nylon|聚酯|ポリエステル|polyester|羊驼|アルパカ|alpaca|马海毛|モヘア|mohair|真丝|シルク|silk|亚麻|リネン|linen|莫代尔|モダール|modal|山羊绒|カシミヤ|cashmere|纤维|繊維|fib(?:er|re)s?)/i;
const VARIEGATED_SEO_RE = /(?:段染|段染め|variegated|ombr[eé]|gradient)/i;

// Fiber families checked across title/SEO vs authoritative yarn.composition metafield.
// Patterns avoid non-fiber collisions (e.g. 棉花糖/marshmallow, 羊驼 vs 羊毛).
const FIBER_FAMILIES = [
  { id: 'cotton', re: /(?:纯棉|精梳棉|棉羊毛|棉混纺|棉线|棉纱|棉的|纯绵|純綿|コットン|\d\s*[%％]?\s*棉|棉\s*\d|\bcotton\b)/i, compRe: /(?:棉|綿|コットン|cotton)/i },
  { id: 'wool', re: /(?:美利奴|羊毛|ウール|\bwool\b|\bmerino\b)/i, compRe: /(?:美利奴|羊毛|ウール|wool|merino)/i },
  { id: 'alpaca', re: /(?:羊驼|アルパカ|\balpaca\b)/i, compRe: /(?:羊驼|アルパカ|alpaca)/i },
  { id: 'mohair', re: /(?:马海毛|モヘア|\bmohair\b)/i, compRe: /(?:马海毛|モヘア|mohair)/i },
  { id: 'silk', re: /(?:桑蚕丝|真丝|シルク|\bsilk\b)/i, compRe: /(?:桑蚕丝|蚕丝|真丝|シルク|silk)/i },
  { id: 'linen', re: /(?:亚麻|リネン|\blinen\b)/i, compRe: /(?:亚麻|リネン|linen)/i },
  { id: 'cashmere', re: /(?:山羊绒|羊绒|カシミヤ|\bcashmere\b)/i, compRe: /(?:山羊绒|羊绒|カシミヤ|cashmere)/i },
];

const AUDITED_COLLECTIONS = [
  'home-featured',
  'beginner-picks',
  'sale',
  'frontpage',
  'yarn',
  'finished-goods',
];

const INTERNAL_DEMO_HANDLE_RE = /^(demo-|e-2-e-|issue-\d+-demo-|sample-)/i;
const PROTOTYPE_MENU_RE = /^(issue-\d+)/i;
const SYSTEM_METAOBJECT_TYPE_RE = /^shopify--/i;

// Non-translatable fields that stay fixed across locales (URL handles, product_type enums).
const IGNORED_TRANSLATABLE_KEYS = new Set(['handle', 'product_type']);

// Metaobject enum fields marked non-translatable (keep yarn_project/yarn_material until Stage B deletes them).
const NON_TRANSLATABLE_METAOBJECT_KEYS = {
  yarn_project: new Set(['category', 'difficulty', 'release_scope']),
  yarn_material: new Set(['supply', 'component_type']),
  ig_post: new Set(['ig_url', 'video', 'cover', 'products', 'kits', 'hot_score']),
};

// Narrative product/variant metafields maintained in Translate & Adapt
// (see docs/shopify-content-onboarding.md).
const NARRATIVE_METAFIELD_KEYS = new Set([
  'yarn.subtitle',
  'yarn.spec_line',
  'yarn.card_line',
  'yarn.composition',
  'yarn.material',
  'yarn.gauge',
  'yarn.needle_knit',
  'yarn.needle_crochet',
  'yarn.needle_size',
  'yarn.care',
  'yarn.beginner_reason',
  'yarn.short_description',
  'kit.tools',
  'kit.contents',
]);

function parseArgs(argv) {
  const opts = { write: false, activeOnly: false, vars: {}, file: null, positional: [] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--write') opts.write = true;
    else if (arg === '--active-only') opts.activeOnly = true;
    else if (arg === '-f' || arg === '--file') opts.file = argv[++i];
    else if (arg === '--vars') opts.vars = JSON.parse(argv[++i]);
    else opts.positional.push(arg);
  }
  return opts;
}

function isMutation(query) {
  return /\bmutation\b/.test(String(query || ''));
}

function isInternalDemoHandle(handle) {
  return INTERNAL_DEMO_HANDLE_RE.test(String(handle || '').trim());
}

function isInternalDemoMetaobject(metaobject) {
  if (!metaobject) return false;
  if (isInternalDemoHandle(metaobject.handle)) return true;
  const fields = Array.isArray(metaobject.fields) ? metaobject.fields : [];
  for (const field of fields) {
    if ((field.key === 'release_scope' || field.key === 'publish_scope') && String(field.value || '').trim() === '仅内部原型') {
      return true;
    }
  }
  return false;
}

function classifyVendor(vendor) {
  const v = String(vendor || '').trim();
  if (!v) return 'empty';
  if (v === 'hitoami') return 'hitoami';
  if (/1688/i.test(v)) return 'marketplace_1688';
  if (/淘宝|taobao/i.test(v)) return 'marketplace_taobao';
  if (/待确认|待定|tbd|unknown/i.test(v)) return 'placeholder';
  return 'supplier_or_brand';
}

function isFinishedGoodsProduct(product) {
  if (!product) return false;
  const pt = String(product.productType || '').trim();
  if (pt === '手工成品') return true;
  if (pt === '毛线') return false;
  const handles = (product.collections?.nodes || []).map(c => c.handle);
  return handles.includes('finished-goods') && !handles.includes('yarn');
}

function isProblematicHandle(product) {
  const handle = String(product?.handle || '');
  const productType = String(product?.productType || '').trim();
  const reasons = [];
  if (/[^\x20-\x7E]/.test(handle) || /%[0-9A-Fa-f]{2}/.test(handle)) {
    reasons.push('non_ascii_handle');
  }
  if (/^kit-/i.test(handle) && productType === '毛线') {
    reasons.push('misnamed_kit_handle_on_yarn');
  }
  if (/^(yarn-|mvp-yarn-)/i.test(handle) && isFinishedGoodsProduct(product)) {
    reasons.push('misnamed_yarn_handle_on_finished_goods');
  }
  return reasons;
}

function isSystemMetaobject(metaobject) {
  if (!metaobject) return false;
  const type = typeof metaobject === 'string' ? metaobject : (metaobject.type || metaobject.metaobjectType || '');
  return SYSTEM_METAOBJECT_TYPE_RE.test(String(type).trim());
}

function isNarrativeMetafield(metafield) {
  if (!metafield) return false;
  if (typeof metafield === 'string') return NARRATIVE_METAFIELD_KEYS.has(metafield.trim());
  const fullKey = metafield.namespace && metafield.key
    ? `${metafield.namespace}.${metafield.key}`
    : String(metafield.key || '').trim();
  return NARRATIVE_METAFIELD_KEYS.has(fullKey);
}

function requiredTranslatableKeys(node, meta = {}) {
  const moType = meta.type || node.metaobjectType || node.type;
  const ignoredMoKeys = moType ? NON_TRANSLATABLE_METAOBJECT_KEYS[moType] : null;
  return (node.translatableContent || [])
    .filter(c => {
      if (!c.value || !String(c.value).trim()) return false;
      if (IGNORED_TRANSLATABLE_KEYS.has(c.key)) return false;
      if (ignoredMoKeys && ignoredMoKeys.has(c.key)) return false;
      return true;
    })
    .map(c => c.key);
}

// Summarise translatableResources nodes for one locale: a resource counts as
// translated when every required non-empty source field has a current translation.
function summarizeCoverage(nodes, options = {}) {
  const metaById = options.metaById || new Map();
  const result = { total: 0, full: 0, partial: 0, none: 0 };
  for (const node of nodes) {
    const meta = metaById.get(node.resourceId) || {};
    const keys = requiredTranslatableKeys(node, meta);
    if (!keys.length) continue;
    const done = new Set(node.translations.filter(t => !t.outdated && t.value).map(t => t.key));
    const hit = keys.filter(k => done.has(k)).length;
    result.total++;
    if (hit === keys.length) result.full++;
    else if (hit > 0) result.partial++;
    else result.none++;
  }
  return result;
}

function extractCoverageGaps(resourceType, nodes, metaById = new Map()) {
  const gaps = [];
  for (const node of nodes) {
    const meta = metaById.get(node.resourceId) || {};
    const keys = requiredTranslatableKeys(node, meta);
    if (!keys.length) continue;
    const current = new Set(node.translations.filter(t => !t.outdated && t.value).map(t => t.key));
    const outdated = new Set(node.translations.filter(t => t.outdated && t.value).map(t => t.key));
    const missingKeys = keys.filter(k => !current.has(k));
    if (!missingKeys.length) continue;
    const handleFromContent = node.translatableContent.find(c => c.key === 'handle')?.value;
    const titleFromContent = node.translatableContent.find(c => c.key === 'title' || c.key === 'name')?.value;
    gaps.push({
      resourceType,
      resourceId: node.resourceId,
      ...(meta.type ? { metaobjectType: meta.type } : {}),
      ...(meta.status ? { status: meta.status } : {}),
      handle: meta.handle || handleFromContent || null,
      title: meta.title || meta.displayName || titleFromContent || null,
      missingKeys,
      outdatedKeys: missingKeys.filter(k => outdated.has(k)),
    });
  }
  return gaps;
}

function filterActiveTranslatableNodes(resourceType, nodes, context = {}) {
  const archivedProductIds = context.archivedProductIds || new Set();
  const draftProductIds = context.draftProductIds || new Set();
  const inactiveProductIds = context.inactiveProductIds || new Set();
  const archivedMetafieldIds = context.archivedMetafieldIds || new Set();
  const draftMetafieldIds = context.draftMetafieldIds || new Set();
  const nonNarrativeMetafieldIds = context.nonNarrativeMetafieldIds || new Set();
  const narrativeMetafieldIds = context.narrativeMetafieldIds || null;
  const metafieldMetaById = context.metafieldMetaById || null;
  const internalMetaobjectIds = context.internalMetaobjectIds || new Set();
  const systemMetaobjectIds = context.systemMetaobjectIds || new Set();
  const metaById = context.metaById || new Map();
  const prototypeMenuIds = context.prototypeMenuIds || new Set();

  const kept = [];
  let excluded = 0;

  for (const node of nodes) {
    const id = node.resourceId;
    let drop = false;
    if (resourceType === 'PRODUCT') {
      if (archivedProductIds.has(id) || draftProductIds.has(id) || inactiveProductIds.has(id)) {
        drop = true;
      }
    } else if (resourceType === 'METAOBJECT') {
      const meta = metaById.get(id);
      if (
        internalMetaobjectIds.has(id) ||
        systemMetaobjectIds.has(id) ||
        isSystemMetaobject(meta) ||
        isSystemMetaobject(node)
      ) {
        drop = true;
      }
    } else if (resourceType === 'METAFIELD') {
      if (archivedMetafieldIds.has(id) || draftMetafieldIds.has(id) || nonNarrativeMetafieldIds.has(id)) {
        drop = true;
      } else if (metafieldMetaById && metafieldMetaById.has(id) && !isNarrativeMetafield(metafieldMetaById.get(id))) {
        drop = true;
      } else if (narrativeMetafieldIds && !narrativeMetafieldIds.has(id)) {
        drop = true;
      }
    } else if (resourceType === 'MENU' && prototypeMenuIds.has(id)) {
      drop = true;
    }
    if (drop) excluded++;
    else kept.push(node);
  }
  return { kept, excluded };
}

function resolveGitMainRepoRoot(root) {
  try {
    const raw = execFileSync('git', ['rev-parse', '--git-common-dir'], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    if (!raw) return null;
    const commonDir = path.isAbsolute(raw) ? raw : path.resolve(root, raw);
    return path.dirname(commonDir);
  } catch {
    return null;
  }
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

function resolveEnvCandidatePaths(root, { env = process.env, homeDir = os.homedir(), mainRepoRoot = undefined } = {}) {
  const candidates = [];
  if (env.SHOPIFY_ENV_FILE && String(env.SHOPIFY_ENV_FILE).trim()) {
    candidates.push(path.resolve(root, String(env.SHOPIFY_ENV_FILE).trim()));
  }
  candidates.push(path.join(root, '.env'));
  const resolvedMainRoot = mainRepoRoot !== undefined ? mainRepoRoot : resolveGitMainRepoRoot(root);
  if (resolvedMainRoot) {
    candidates.push(path.join(resolvedMainRoot, '.env'));
  }
  if (homeDir) {
    candidates.push(path.join(homeDir, '.config', 'hitoami', 'shopify.env'));
  }
  return [...new Set(candidates)];
}

function loadEnv(root, options = {}) {
  const env = options.env || process.env;
  const merged = {
    SHOPIFY_STORE: env.SHOPIFY_STORE,
    SHOPIFY_CLIENT_ID: env.SHOPIFY_CLIENT_ID,
    SHOPIFY_CLIENT_SECRET: env.SHOPIFY_CLIENT_SECRET,
  };
  const candidates = resolveEnvCandidatePaths(root, options);
  for (const file of candidates) {
    if (merged.SHOPIFY_STORE && merged.SHOPIFY_CLIENT_ID && merged.SHOPIFY_CLIENT_SECRET) break;
    if (!fs.existsSync(file)) continue;
    const parsed = parseSimpleEnvFile(file);
    for (const k of ['SHOPIFY_STORE', 'SHOPIFY_CLIENT_ID', 'SHOPIFY_CLIENT_SECRET']) {
      if (!merged[k] && parsed[k]) merged[k] = parsed[k];
    }
  }
  const { SHOPIFY_STORE, SHOPIFY_CLIENT_ID, SHOPIFY_CLIENT_SECRET } = merged;
  if (!SHOPIFY_STORE || !SHOPIFY_CLIENT_ID || !SHOPIFY_CLIENT_SECRET) {
    throw new Error(
      `Missing SHOPIFY_STORE / SHOPIFY_CLIENT_ID / SHOPIFY_CLIENT_SECRET. Checked: ${candidates.join(', ')} (see .env.example). Place .env in the main repo root or ~/.config/hitoami/shopify.env so all worktrees share it automatically.`
    );
  }
  return { store: SHOPIFY_STORE, clientId: SHOPIFY_CLIENT_ID, clientSecret: SHOPIFY_CLIENT_SECRET };
}

async function getToken({ store, clientId, clientSecret }) {
  const res = await fetch(`https://${store}/admin/oauth/access_token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: clientId, client_secret: clientSecret }),
  });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = null; }
  if (!res.ok || !data?.access_token) {
    const reason = text.match(/Oauth error[^<]*/)?.[0] || `HTTP ${res.status}`;
    throw new Error(`Token exchange failed: ${reason}`);
  }
  return data.access_token;
}

function client(store, token) {
  return async (query, variables = {}) => {
    const res = await fetch(`https://${store}/admin/api/${API_VERSION}/graphql.json`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': token },
      body: JSON.stringify({ query, variables }),
    });
    const data = await res.json();
    if (!res.ok || data.errors) throw new Error(JSON.stringify(data.errors || data, null, 2));
    return data.data;
  };
}

async function fetchAllProducts(gql) {
  const query = `query($after: String) {
    products(first: 100, after: $after) {
      nodes {
        id handle title status vendor productType totalInventory publishedAt updatedAt
        category { id fullName }
        collections(first: 20) { nodes { id handle title } }
        metafields(first: 100) { nodes { id namespace key value type } }
        compositionField: metafield(namespace: "yarn", key: "composition") {
          id value
          jaTranslations: translations(locale: "ja") { key value }
          enTranslations: translations(locale: "en") { key value }
        }
        description
        descriptionHtml
        seo { title description }
        jaTranslations: translations(locale: "ja") { key value }
        enTranslations: translations(locale: "en") { key value }
      }
      pageInfo { hasNextPage endCursor }
    }
  }`;
  const products = [];
  let after = null;
  do {
    const page = (await gql(query, { after })).products;
    products.push(...page.nodes);
    after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
  } while (after);
  return products;
}

async function fetchAllCollections(gql) {
  const query = `query($after: String) {
    collections(first: 50, after: $after) {
      nodes {
        id handle title
        productsCount { count }
        ruleSet { appliedDisjunctively rules { column relation condition } }
      }
      pageInfo { hasNextPage endCursor }
    }
  }`;
  const collections = [];
  let after = null;
  do {
    const page = (await gql(query, { after })).collections;
    collections.push(...page.nodes);
    after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
  } while (after);
  return collections;
}

async function fetchAllMetaobjects(gql) {
  const defs = (await gql(`{ metaobjectDefinitions(first: 50) { nodes { type name metaobjectsCount } } }`)).metaobjectDefinitions.nodes;
  const query = `query($type: String!, $after: String) {
    metaobjects(type: $type, first: 100, after: $after) {
      nodes {
        id handle type displayName
        fields {
          key value
          reference {
            __typename
            ... on Product { id handle status title }
            ... on ProductVariant { id product { id handle status title } }
          }
          references(first: 20) {
            nodes {
              __typename
              ... on Product { id handle status title }
              ... on ProductVariant { id product { id handle status title } }
            }
          }
        }
      }
      pageInfo { hasNextPage endCursor }
    }
  }`;
  const minimalQuery = `query($type: String!, $after: String) {
    metaobjects(type: $type, first: 100, after: $after) {
      nodes { id handle type displayName }
      pageInfo { hasNextPage endCursor }
    }
  }`;
  const all = [];
  for (const def of defs) {
    let after = null;
    try {
      do {
        const page = (await gql(query, { type: def.type, after })).metaobjects;
        all.push(...page.nodes);
        after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
      } while (after);
    } catch {
      // Fallback for system metaobjects whose fields query may be restricted.
      let fallbackAfter = null;
      try {
        do {
          const page = (await gql(minimalQuery, { type: def.type, after: fallbackAfter })).metaobjects;
          all.push(...page.nodes);
          fallbackAfter = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
        } while (fallbackAfter);
      } catch {
        // Skip restricted system metaobject types if any.
      }
    }
  }
  return { definitions: defs, metaobjects: all };
}

async function fetchAllMenus(gql) {
  const data = await gql(`{
    menus(first: 50) {
      nodes {
        id title handle
        items { id title url type }
      }
    }
  }`);
  return data.menus.nodes;
}

async function fetchAllUrlRedirects(gql) {
  const query = `query($after: String) {
    urlRedirects(first: 100, after: $after) {
      nodes { id path target }
      pageInfo { hasNextPage endCursor }
    }
  }`;
  const redirects = [];
  let after = null;
  do {
    const page = (await gql(query, { after })).urlRedirects;
    redirects.push(...page.nodes);
    after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
  } while (after);
  return redirects;
}

async function fetchProductTypeTranslations(gql, locales = null) {
  let targetLocales = Array.isArray(locales) && locales.length ? locales : null;
  if (!targetLocales) {
    const shopLocales = (await gql(`{ shopLocales { locale primary published } }`)).shopLocales || [];
    targetLocales = shopLocales.filter(l => !l.primary && l.published).map(l => l.locale);
  }
  const query = `query($locale: String!, $after: String) {
    translatableResources(resourceType: PRODUCT, first: 100, after: $after) {
      nodes {
        resourceId
        translations(locale: $locale) { key value outdated }
      }
      pageInfo { hasNextPage endCursor }
    }
  }`;
  const entries = [];
  for (const locale of targetLocales) {
    let after = null;
    do {
      const page = (await gql(query, { locale, after })).translatableResources;
      for (const node of page.nodes || []) {
        const pt = (node.translations || []).find(t => t.key === 'product_type' && t.value && String(t.value).trim());
        if (pt) {
          entries.push({
            resourceId: node.resourceId,
            locale,
            key: 'product_type',
            value: pt.value,
            outdated: Boolean(pt.outdated),
          });
        }
      }
      after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
    } while (after);
  }
  return entries;
}

function scanTemplateProductRefs(rootDir) {
  const templatesDir = path.join(rootDir, 'templates');
  if (!fs.existsSync(templatesDir)) return [];
  const refs = [];
  for (const entry of fs.readdirSync(templatesDir, { recursive: true })) {
    const fullPath = path.join(templatesDir, entry);
    if (!entry.endsWith('.json') || !fs.statSync(fullPath).isFile()) continue;
    const relPath = path.join('templates', entry).split(path.sep).join('/');
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
    } catch {
      continue;
    }
    const visit = (node, trail) => {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) {
        node.forEach((item, idx) => visit(item, `${trail}[${idx}]`));
        return;
      }
      for (const [k, v] of Object.entries(node)) {
        const nextTrail = trail ? `${trail}.${k}` : k;
        if (k === 'product' && typeof v === 'string' && v.trim()) {
          refs.push({ template: relPath, path: nextTrail, handle: v.trim() });
        } else if (k === 'products' && Array.isArray(v)) {
          for (const item of v) {
            if (typeof item === 'string' && item.trim()) {
              refs.push({ template: relPath, path: nextTrail, handle: item.trim() });
            }
          }
        } else if (v && typeof v === 'object') {
          visit(v, nextTrail);
        }
      }
    };
    visit(parsed, '');
  }
  return refs;
}

function stripHtmlText(html) {
  return String(html || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ').trim();
}

function extractPercentages(text, { requireFiberContext = false } = {}) {
  const plain = stripHtmlText(text);
  if (!plain) return [];
  const found = new Set();
  const clauses = requireFiberContext ? plain.split(/(?:[，,。;；!！?？\n]|(?<!\d)\.(?!\d))+/) : [plain];
  for (const clause of clauses) {
    const re = /(\d+(?:\.\d+)?)\s*[%％]/g;
    let match;
    while ((match = re.exec(clause)) !== null) {
      const num = Number(match[1]);
      if (!Number.isFinite(num)) continue;
      if (requireFiberContext) {
        const start = Math.max(0, match.index - 16);
        const end = Math.min(clause.length, match.index + match[0].length + 16);
        if (!FIBER_KEYWORD_RE.test(clause.slice(start, end))) continue;
      }
      found.add(`${Number.isInteger(num) ? String(num) : String(num)}%`);
    }
  }
  return [...found].sort();
}

function parseColorTypeValues(raw) {
  if (!raw) return [];
  const trimmed = String(raw).trim();
  if (!trimmed) return [];
  try {
    const parsed = JSON.parse(trimmed);
    if (Array.isArray(parsed)) return parsed.map(v => String(v).trim()).filter(Boolean);
  } catch {
    // plain string fallback
  }
  return [trimmed];
}

function extractPercentageNumbers(text) {
  const plain = stripHtmlText(text);
  if (!plain) return [];
  const nums = [];
  const re = /(\d+(?:\.\d+)?)\s*[%％]/g;
  let match;
  while ((match = re.exec(plain)) !== null) {
    const num = Number(match[1]);
    if (Number.isFinite(num)) nums.push(num);
  }
  return nums;
}

function extractFiberFamilies(text, { isComposition = false } = {}) {
  const plain = stripHtmlText(text)
    .replace(/\bcotton\s+candy\b/gi, ' ')
    .replace(/(?:not\s+(?:actual\s+)?cotton|no\s+cotton|不含棉|不是棉|コットンではありません)/gi, ' ');
  if (!plain) return [];
  return FIBER_FAMILIES
    .filter(f => (isComposition ? f.compRe : f.re).test(plain))
    .map(f => f.id);
}

function auditProductContentConsistency(activeProducts) {
  const compositionPercentageMismatches = [];
  const solidColorVariegatedSeoMismatches = [];
  const compositionTranslationAnomalies = [];
  const titleAndSeoFiberMismatches = [];

  for (const p of activeProducts) {
    const mfMap = new Map((p.metafields?.nodes || []).map(m => [`${m.namespace}.${m.key}`, m.value]));
    const compVal = p.compositionField?.value || mfMap.get('yarn.composition') || '';
    const refPercentages = extractPercentages(compVal);
    const refNums = extractPercentageNumbers(compVal).sort((a, b) => a - b);
    const compFibers = extractFiberFamilies(compVal, { isComposition: true });

    const jaList = Array.isArray(p.jaTranslations) ? p.jaTranslations : (Array.isArray(p.ja) ? p.ja : []);
    const enList = Array.isArray(p.enTranslations) ? p.enTranslations : (Array.isArray(p.en) ? p.en : []);
    const getTrans = (list, key) => list.find(t => t.key === key)?.value || '';

    const titlePri = p.title || '';
    const titleJa = getTrans(jaList, 'title');
    const titleEn = getTrans(enList, 'title');
    const seoPri = p.seo?.description || '';
    const seoJa = getTrans(jaList, 'meta_description');
    const seoEn = getTrans(enList, 'meta_description');
    const bodyPri = p.descriptionHtml || p.description || '';
    const bodyJa = getTrans(jaList, 'body_html');
    const bodyEn = getTrans(enList, 'body_html');

    // Check yarn.composition primary + ja/en translations for sum > 100% or percentage drift
    if (compVal && !COMPOSITION_AUDIT_EXEMPT_HANDLES.has(p.handle)) {
      const compAnomalies = [];
      const checkCompLocale = (locale, text) => {
        if (!text) return;
        const nums = extractPercentageNumbers(text);
        const sum = nums.reduce((acc, n) => acc + n, 0);
        if (nums.length > 0 && sum > 100.5) {
          compAnomalies.push({ locale, reason: 'percentage_sum_exceeds_100', sum: Number(sum.toFixed(1)), value: text });
        }
        if (locale !== 'primary' && refNums.length > 0) {
          const sorted = [...nums].sort((a, b) => a - b);
          if (sorted.length !== refNums.length || sorted.some((v, idx) => Math.abs(v - refNums[idx]) > 0.01)) {
            compAnomalies.push({ locale, reason: 'percentage_mismatch_vs_primary', expected: refNums, found: sorted, value: text });
          }
        }
      };
      checkCompLocale('primary', compVal);
      const compJa = p.compositionField?.jaTranslations?.find(t => t.key === 'value')?.value || '';
      const compEn = p.compositionField?.enTranslations?.find(t => t.key === 'value')?.value || '';
      checkCompLocale('ja', compJa);
      checkCompLocale('en', compEn);
      if (compAnomalies.length) {
        compositionTranslationAnomalies.push({
          id: p.id,
          handle: p.handle,
          title: p.title,
          composition: compVal,
          anomalies: compAnomalies,
        });
      }
    }

    if (refPercentages.length > 0 && !COMPOSITION_AUDIT_EXEMPT_HANDLES.has(p.handle)) {
      const fields = [
        ['title', titlePri, true],
        ['ja.title', titleJa, true],
        ['en.title', titleEn, true],
        ['seo.description', seoPri, true],
        ['ja.meta_description', seoJa, true],
        ['en.meta_description', seoEn, true],
        ['body_html', bodyPri, true],
        ['ja.body_html', bodyJa, true],
        ['en.body_html', bodyEn, true],
      ];
      const conflicts = [];
      for (const [field, text, requireFiberContext] of fields) {
        const pcts = extractPercentages(text, { requireFiberContext });
        const unexpected = pcts.filter(x => !refPercentages.includes(x));
        if (unexpected.length) {
          conflicts.push({ field, found: pcts, unexpected });
        }
      }
      if (conflicts.length) {
        compositionPercentageMismatches.push({
          id: p.id,
          handle: p.handle,
          title: p.title,
          composition: compVal,
          expectedPercentages: refPercentages,
          conflicts,
        });
      }
    }

    // Check title & SEO claimed natural fibers against yarn.composition
    if (compVal && !COMPOSITION_AUDIT_EXEMPT_HANDLES.has(p.handle)) {
      const fiberConflicts = [];
      for (const [field, text] of [
        ['title', titlePri],
        ['ja.title', titleJa],
        ['en.title', titleEn],
        ['seo.description', seoPri],
        ['ja.meta_description', seoJa],
        ['en.meta_description', seoEn],
      ]) {
        const claimed = extractFiberFamilies(text, { isComposition: false });
        const unexpected = claimed.filter(f => !compFibers.includes(f));
        if (unexpected.length) {
          fiberConflicts.push({ field, claimed, unexpected, excerpt: stripHtmlText(text).slice(0, 120) });
        }
      }
      if (fiberConflicts.length) {
        titleAndSeoFiberMismatches.push({
          id: p.id,
          handle: p.handle,
          title: p.title,
          composition: compVal,
          compositionFibers: compFibers,
          conflicts: fiberConflicts,
        });
      }
    }

    const colorTypes = parseColorTypeValues(mfMap.get('yarn.color_type'));
    const isSolidOnly = colorTypes.length === 1 && colorTypes[0] === '纯色';
    if (isSolidOnly) {
      const seoHits = [];
      for (const [field, text] of [
        ['seo.description', seoPri],
        ['ja.meta_description', seoJa],
        ['en.meta_description', seoEn],
      ]) {
        if (text && VARIEGATED_SEO_RE.test(text)) {
          seoHits.push({ field, excerpt: stripHtmlText(text).slice(0, 140) });
        }
      }
      if (seoHits.length) {
        solidColorVariegatedSeoMismatches.push({
          id: p.id,
          handle: p.handle,
          title: p.title,
          colorType: colorTypes,
          seoHits,
        });
      }
    }
  }

  return {
    compositionPercentageMismatches: {
      count: compositionPercentageMismatches.length,
      items: compositionPercentageMismatches,
    },
    compositionTranslationAnomalies: {
      count: compositionTranslationAnomalies.length,
      items: compositionTranslationAnomalies,
    },
    titleAndSeoFiberMismatches: {
      count: titleAndSeoFiberMismatches.length,
      items: titleAndSeoFiberMismatches,
    },
    solidColorVariegatedSeoMismatches: {
      count: solidColorVariegatedSeoMismatches.length,
      items: solidColorVariegatedSeoMismatches,
    },
  };
}

function buildAuditHealthReport({ products, collections, metaobjects, menus, urlRedirects, templateProductRefs = [], productTypeTranslations = [] }) {
  const byStatus = { ACTIVE: 0, DRAFT: 0, ARCHIVED: 0, OTHER: 0 };
  const productByHandle = new Map();
  const productById = new Map();
  for (const p of products) {
    if (p.status in byStatus) byStatus[p.status]++;
    else byStatus.OTHER++;
    productByHandle.set(p.handle, p);
    productById.set(p.id, p);
  }

  const activeProducts = products.filter(p => p.status === 'ACTIVE');
  const archivedProducts = products.filter(p => p.status === 'ARCHIVED');

  // 1. Archived product references in collections
  const collectionMap = new Map(collections.map(c => [c.handle, c]));
  const archivedInCollections = {};
  for (const handle of AUDITED_COLLECTIONS) {
    const coll = collectionMap.get(handle);
    const archivedMembers = archivedProducts
      .filter(p => (p.collections?.nodes || []).some(c => c.handle === handle))
      .map(p => ({ id: p.id, handle: p.handle, title: p.title }));
    archivedInCollections[handle] = {
      exists: Boolean(coll),
      title: coll?.title || null,
      isSmart: Boolean(coll?.ruleSet),
      ruleSet: coll?.ruleSet || null,
      archivedCount: archivedMembers.length,
      archivedProducts: archivedMembers,
    };
  }

  // 2. Archived product references in templates/*.json
  const archivedInTemplates = [];
  for (const ref of templateProductRefs) {
    const product = productByHandle.get(ref.handle);
    if (!product || product.status !== 'ACTIVE') {
      archivedInTemplates.push({
        template: ref.template,
        path: ref.path,
        handle: ref.handle,
        status: product ? product.status : 'MISSING',
        title: product?.title || null,
      });
    }
  }

  // 3. Archived product references in metaobjects
  const archivedInMetaobjects = [];
  for (const mo of metaobjects) {
    for (const f of mo.fields || []) {
      const refs = [];
      if (f.reference) refs.push(f.reference);
      if (f.references?.nodes?.length) refs.push(...f.references.nodes);
      for (const r of refs) {
        if (!r) continue;
        const prod = r.__typename === 'Product' ? r : r.__typename === 'ProductVariant' ? r.product : null;
        if (prod && prod.status !== 'ACTIVE') {
          archivedInMetaobjects.push({
            metaobjectType: mo.type,
            metaobjectHandle: mo.handle,
            field: f.key,
            productHandle: prod.handle,
            productStatus: prod.status,
            productTitle: prod.title,
          });
        }
      }
    }
  }

  // Specific mvp-yarn-25 404 root-cause trace
  const mvp25 = productByHandle.get('mvp-yarn-25');
  const mvp25Redirects = (urlRedirects || []).filter(r => String(r.path || '').includes('mvp-yarn-25'));
  const mvp25InTemplates = templateProductRefs.filter(r => r.handle === 'mvp-yarn-25');
  const mvp25InMetaobjects = archivedInMetaobjects.filter(r => r.productHandle === 'mvp-yarn-25');
  const mvp25Collections = (mvp25?.collections?.nodes || []).map(c => c.handle);
  const mvpYarn25Trace = {
    exists: Boolean(mvp25),
    id: mvp25?.id || null,
    handle: 'mvp-yarn-25',
    title: mvp25?.title || null,
    status: mvp25?.status || 'MISSING',
    publishedAt: mvp25?.publishedAt || null,
    updatedAt: mvp25?.updatedAt || null,
    productType: mvp25?.productType || null,
    collectionsInAdmin: mvp25Collections,
    templateReferences: mvp25InTemplates,
    metaobjectReferences: mvp25InMetaobjects,
    urlRedirects: mvp25Redirects,
    rootCauseSummary: mvp25 && mvp25.status === 'ARCHIVED'
      ? `mvp-yarn-25 (${mvp25.title}) is ARCHIVED (publishedAt=null) with 0 urlRedirects, so any direct request to /products/mvp-yarn-25 returns HTTP 404. Its productType remains "${mvp25.productType}", keeping it matched in the Admin API by smart collection "yarn" (${archivedInCollections.yarn.archivedCount} archived total). Storefront Liquid auto-hides ARCHIVED items on fresh "/" and "/collections/yarn" renders, so /products/mvp-yarn-25 404s originate from stale client/session/search/prefetch URLs without a redirect; meanwhile ${archivedInTemplates.length} other archived handles are hardcoded in templates/page.season.json and ${archivedInCollections.frontpage.archivedCount} archived item remains in manual collection "frontpage".`
      : mvp25
        ? `mvp-yarn-25 currently has status ${mvp25.status}.`
        : 'mvp-yarn-25 does not exist in Shopify Admin.',
  };

  // 4. Non-hitoami vendors on ACTIVE products
  const nonHitoamiVendors = {
    total: 0,
    byCategory: { marketplace_1688: 0, marketplace_taobao: 0, placeholder: 0, supplier_or_brand: 0, empty: 0 },
    flaggedHighRisk: [],
    products: [],
  };
  for (const p of activeProducts) {
    const category = classifyVendor(p.vendor);
    if (category !== 'hitoami') {
      nonHitoamiVendors.total++;
      nonHitoamiVendors.byCategory[category]++;
      const entry = { id: p.id, handle: p.handle, title: p.title, vendor: p.vendor, category };
      nonHitoamiVendors.products.push(entry);
      if (category === 'marketplace_1688' || category === 'marketplace_taobao' || category === 'placeholder') {
        nonHitoamiVendors.flaggedHighRisk.push(entry);
      }
    }
  }

  // 5. Problematic handles on ACTIVE products
  const problematicHandles = [];
  for (const p of activeProducts) {
    const reasons = isProblematicHandle(p);
    if (reasons.length) {
      problematicHandles.push({
        id: p.id,
        handle: p.handle,
        title: p.title,
        productType: p.productType,
        reasons,
      });
    }
  }

  // 6. Taxonomy category, inventory, and core yarn.* metafields on ACTIVE products
  const missingCategory = [];
  const zeroInventory = [];
  const missingMetafieldsByField = Object.fromEntries(CORE_YARN_METAFIELDS.map(k => [k, 0]));
  const missingMetafieldsProducts = [];

  for (const p of activeProducts) {
    const catMissing = !p.category || p.category.id === 'gid://shopify/TaxonomyCategory/na' || p.category.fullName === 'Uncategorized';
    if (catMissing) {
      missingCategory.push({ id: p.id, handle: p.handle, title: p.title, category: p.category?.fullName || null });
    }
    if ((p.totalInventory ?? 0) <= 0) {
      zeroInventory.push({ id: p.id, handle: p.handle, title: p.title, totalInventory: p.totalInventory ?? 0 });
    }
    const mfMap = new Map((p.metafields?.nodes || []).map(m => [`${m.namespace}.${m.key}`, m.value]));
    const missing = CORE_YARN_METAFIELDS.filter(k => {
      const val = mfMap.get(`yarn.${k}`);
      return !val || !String(val).trim() || String(val).trim() === '[]';
    });
    if (missing.length) {
      for (const k of missing) missingMetafieldsByField[k]++;
      missingMetafieldsProducts.push({ id: p.id, handle: p.handle, title: p.title, missing });
    }
  }

  // 7. Leftover demo/e2e metaobjects (yarn_project) and prototype menus (issue-23)
  const yarnProjects = metaobjects.filter(m => m.type === 'yarn_project');
  const leftoverDemoProjects = yarnProjects
    .filter(m => isInternalDemoMetaobject(m))
    .map(m => ({
      id: m.id,
      handle: m.handle,
      displayName: m.displayName,
      releaseScope: (m.fields || []).find(f => f.key === 'release_scope')?.value || null,
      matchedByHandle: isInternalDemoHandle(m.handle),
    }));

  const prototypeMenus = (menus || [])
    .filter(m => PROTOTYPE_MENU_RE.test(m.handle) || /原型/.test(m.title || ''))
    .map(m => ({ id: m.id, handle: m.handle, title: m.title, itemCount: (m.items || []).length }));

  // 8. Data hygiene checks: retired yarn.* metafields, finished-goods yarn leakage, forbidden product_type translations
  const nonArchivedProducts = products.filter(p => p.status === 'ACTIVE' || p.status === 'DRAFT');
  const retiredYarnMetafields = [];
  const finishedGoodsWithYarnMetafields = [];
  for (const p of nonArchivedProducts) {
    const mfs = p.metafields?.nodes || [];
    const retiredHits = mfs.filter(m => m.namespace === 'yarn' && RETIRED_YARN_METAFIELD_SET.has(m.key));
    if (retiredHits.length) {
      retiredYarnMetafields.push({
        id: p.id,
        handle: p.handle,
        title: p.title,
        status: p.status,
        productType: p.productType,
        keys: retiredHits.map(m => `${m.namespace}.${m.key}`),
      });
    }
    if (isFinishedGoodsProduct(p)) {
      const yarnSpecHits = mfs.filter(m => m.namespace === 'yarn' && FINISHED_GOODS_FORBIDDEN_YARN_SET.has(m.key));
      if (yarnSpecHits.length) {
        finishedGoodsWithYarnMetafields.push({
          id: p.id,
          handle: p.handle,
          title: p.title,
          status: p.status,
          keys: yarnSpecHits.map(m => `${m.namespace}.${m.key}`),
        });
      }
    }
  }
  const translatedProductTypes = (productTypeTranslations || [])
    .map(entry => {
      const p = productById.get(entry.resourceId);
      if (!p || (p.status !== 'ACTIVE' && p.status !== 'DRAFT')) return null;
      return {
        id: p.id,
        handle: p.handle,
        title: p.title,
        status: p.status,
        productType: p.productType,
        locale: entry.locale,
        translatedValue: entry.value,
      };
    })
    .filter(Boolean);

  return {
    generatedAt: new Date().toISOString(),
    products: {
      total: products.length,
      active: byStatus.ACTIVE,
      draft: byStatus.DRAFT,
      archived: byStatus.ARCHIVED,
    },
    archivedReferences: {
      collections: archivedInCollections,
      templates: {
        count: archivedInTemplates.length,
        items: archivedInTemplates,
      },
      metaobjects: {
        count: archivedInMetaobjects.length,
        items: archivedInMetaobjects,
      },
      mvpYarn25Trace,
    },
    vendors: nonHitoamiVendors,
    handles: {
      count: problematicHandles.length,
      items: problematicHandles,
    },
    catalogHealth: {
      missingStandardTaxonomy: {
        count: missingCategory.length,
        handles: missingCategory.map(p => p.handle),
      },
      zeroInventory: {
        count: zeroInventory.length,
        items: zeroInventory,
      },
      missingCoreYarnMetafields: {
        productsAffected: missingMetafieldsProducts.length,
        byField: missingMetafieldsByField,
        items: missingMetafieldsProducts,
      },
    },
    dataHygiene: {
      retiredYarnMetafields: {
        productsAffected: retiredYarnMetafields.length,
        items: retiredYarnMetafields,
      },
      finishedGoodsWithYarnMetafields: {
        productsAffected: finishedGoodsWithYarnMetafields.length,
        items: finishedGoodsWithYarnMetafields,
      },
      translatedProductTypes: {
        count: translatedProductTypes.length,
        items: translatedProductTypes,
      },
      contentConsistency: auditProductContentConsistency(activeProducts),
    },
    leftovers: {
      demoYarnProjects: {
        totalYarnProjects: yarnProjects.length,
        leftoverCount: leftoverDemoProjects.length,
        items: leftoverDemoProjects,
      },
      prototypeMenus: {
        count: prototypeMenus.length,
        items: prototypeMenus,
      },
    },
  };
}

async function auditHealth(gql, rootDir = process.cwd()) {
  const [products, collections, { metaobjects }, menus, urlRedirects, productTypeTranslations] = await Promise.all([
    fetchAllProducts(gql),
    fetchAllCollections(gql),
    fetchAllMetaobjects(gql),
    fetchAllMenus(gql),
    fetchAllUrlRedirects(gql),
    fetchProductTypeTranslations(gql),
  ]);
  const templateProductRefs = scanTemplateProductRefs(rootDir);
  return buildAuditHealthReport({ products, collections, metaobjects, menus, urlRedirects, templateProductRefs, productTypeTranslations });
}

async function coverage(gql, locale, { activeOnly = false } = {}) {
  const query = `query($type: TranslatableResourceType!, $locale: String!, $after: String) {
    translatableResources(resourceType: $type, first: 100, after: $after) {
      nodes { resourceId translatableContent { key value } translations(locale: $locale) { key value outdated } }
      pageInfo { hasNextPage endCursor }
    }
  }`;

  let filterContext = null;
  let metaById = new Map();
  let filterSummary = null;

  if (activeOnly) {
    const [products, { metaobjects }, menus] = await Promise.all([
      fetchAllProducts(gql),
      fetchAllMetaobjects(gql),
      fetchAllMenus(gql),
    ]);
    const archivedProductIds = new Set();
    const draftProductIds = new Set();
    const archivedMetafieldIds = new Set();
    const draftMetafieldIds = new Set();
    const nonNarrativeMetafieldIds = new Set();
    const narrativeMetafieldIds = new Set();
    for (const p of products) {
      metaById.set(p.id, { handle: p.handle, title: p.title, status: p.status });
      const metafields = p.metafields?.nodes || [];
      if (p.status === 'ARCHIVED') {
        archivedProductIds.add(p.id);
        for (const mf of metafields) archivedMetafieldIds.add(mf.id);
      } else if (p.status !== 'ACTIVE') {
        draftProductIds.add(p.id);
        for (const mf of metafields) draftMetafieldIds.add(mf.id);
      } else {
        for (const mf of metafields) {
          if (isNarrativeMetafield(mf)) {
            narrativeMetafieldIds.add(mf.id);
            metaById.set(mf.id, {
              namespace: mf.namespace,
              key: mf.key,
              handle: p.handle,
              title: p.title,
              status: p.status,
            });
          } else {
            nonNarrativeMetafieldIds.add(mf.id);
          }
        }
      }
    }
    const internalMetaobjectIds = new Set();
    const systemMetaobjectIds = new Set();
    for (const mo of metaobjects) {
      metaById.set(mo.id, { handle: mo.handle, displayName: mo.displayName, type: mo.type });
      if (isSystemMetaobject(mo)) systemMetaobjectIds.add(mo.id);
      else if (isInternalDemoMetaobject(mo)) internalMetaobjectIds.add(mo.id);
    }
    const prototypeMenuIds = new Set();
    for (const m of menus) {
      metaById.set(m.id, { handle: m.handle, title: m.title });
      if (PROTOTYPE_MENU_RE.test(m.handle) || /原型/.test(m.title || '')) {
        prototypeMenuIds.add(m.id);
      }
    }
    filterContext = {
      archivedProductIds,
      draftProductIds,
      archivedMetafieldIds,
      draftMetafieldIds,
      nonNarrativeMetafieldIds,
      narrativeMetafieldIds,
      internalMetaobjectIds,
      systemMetaobjectIds,
      metaById,
      prototypeMenuIds,
    };
    filterSummary = {
      excludedArchivedProducts: archivedProductIds.size,
      excludedDraftProducts: draftProductIds.size,
      excludedArchivedProductMetafields: archivedMetafieldIds.size,
      excludedDraftProductMetafields: draftMetafieldIds.size,
      excludedNonNarrativeMetafields: nonNarrativeMetafieldIds.size,
      excludedInternalMetaobjects: internalMetaobjectIds.size,
      excludedSystemMetaobjects: systemMetaobjectIds.size,
      excludedPrototypeMenus: prototypeMenuIds.size,
    };
  }

  const out = {};
  const actionableGaps = {};
  for (const type of COVERAGE_TYPES) {
    const nodes = [];
    let after = null;
    try {
      do {
        const page = (await gql(query, { type, locale, after })).translatableResources;
        nodes.push(...page.nodes);
        after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
      } while (after);
      if (activeOnly) {
        const { kept, excluded } = filterActiveTranslatableNodes(type, nodes, filterContext);
        out[type] = { ...summarizeCoverage(kept, { metaById }), excluded };
        if (type === 'PRODUCT' || type === 'COLLECTION' || type === 'METAOBJECT' || type === 'PAGE') {
          const gaps = extractCoverageGaps(type, kept, metaById);
          if (gaps.length) actionableGaps[type] = gaps;
        }
      } else {
        out[type] = summarizeCoverage(nodes);
      }
    } catch (err) {
      out[type] = { error: err.message.split('\n').find(l => l.includes('"message"'))?.trim() || 'query failed' };
    }
  }

  if (activeOnly) {
    return { locale, activeOnly: true, filterSummary, coverage: out, actionableGaps };
  }
  return { locale, coverage: out };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const [first, ...rest] = opts.positional;
  const env = loadEnv(process.cwd());
  const gql = client(env.store, await getToken(env));

  if (first === 'coverage') {
    if (!rest[0]) throw new Error('Usage: coverage <locale> [--active-only], e.g. coverage ja --active-only');
    return coverage(gql, rest[0], { activeOnly: opts.activeOnly });
  }
  if (first === 'audit-health') {
    return auditHealth(gql, process.cwd());
  }
  const query = opts.file ? fs.readFileSync(opts.file, 'utf8') : PRESETS[first] || first;
  if (!query) throw new Error('Usage: npm run admin -- <summary | audit-health | coverage <locale> [--active-only] | GraphQL query | -f file.graphql> [--vars JSON] [--write]');
  if (isMutation(query) && !opts.write) throw new Error('Refusing to run a mutation without --write');
  return gql(query, opts.vars);
}

if (require.main === module) {
  main()
    .then(result => console.log(JSON.stringify(result, null, 2)))
    .catch(err => { console.error(err.message); process.exit(1); });
}

module.exports = {
  API_VERSION,
  CORE_YARN_METAFIELDS,
  RETIRED_YARN_METAFIELDS,
  FINISHED_GOODS_FORBIDDEN_YARN_METAFIELDS,
  AUDITED_COLLECTIONS,
  IGNORED_TRANSLATABLE_KEYS,
  NON_TRANSLATABLE_METAOBJECT_KEYS,
  NARRATIVE_METAFIELD_KEYS,
  parseArgs,
  isMutation,
  isInternalDemoHandle,
  isInternalDemoMetaobject,
  isSystemMetaobject,
  isNarrativeMetafield,
  isFinishedGoodsProduct,
  requiredTranslatableKeys,
  classifyVendor,
  isProblematicHandle,
  summarizeCoverage,
  extractCoverageGaps,
  filterActiveTranslatableNodes,
  scanTemplateProductRefs,
  auditProductContentConsistency,
  buildAuditHealthReport,
  resolveGitMainRepoRoot,
  resolveEnvCandidatePaths,
  loadEnv,
  getToken,
  client,
  fetchAllProducts,
  fetchAllCollections,
  fetchAllMetaobjects,
  fetchAllMenus,
  fetchAllUrlRedirects,
  fetchProductTypeTranslations,
  auditHealth,
  coverage,
};

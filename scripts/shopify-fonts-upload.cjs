#!/usr/bin/env node
// Build & upload hitoami Plan A web fonts to Shopify Content > Files.
//
// Safe by default:
//   node scripts/shopify-fonts-upload.cjs plan --dir <distDir>
//   node scripts/shopify-fonts-upload.cjs upload --dir <distDir> --write
//   node scripts/shopify-fonts-upload.cjs clean --prefix font-hitoami-v1- --write
//
// Credentials come from .env via scripts/shopify-admin.cjs (never committed).

const fs = require('node:fs');
const path = require('node:path');
const { loadEnv, getToken, client } = require('./shopify-admin.cjs');

const DEFAULT_PREFIX = 'font-hitoami-v1-';
const BATCH_SIZE = 8;

async function fetchWithRetry(url, init, label, tries = 4) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, init);
      if (res.ok || res.status < 500) return res;
      lastErr = new Error(`${label}: HTTP ${res.status}`);
    } catch (err) {
      lastErr = err;
    }
    await new Promise(r => setTimeout(r, 800 * (i + 1)));
  }
  throw new Error(`${label} failed after ${tries} tries: ${lastErr?.message || lastErr}`);
}

function parseArgs(argv) {
  const opts = { cmd: null, dir: null, prefix: DEFAULT_PREFIX, write: false };
  const pos = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--write') opts.write = true;
    else if (a === '--dir') opts.dir = argv[++i];
    else if (a === '--prefix') opts.prefix = argv[++i];
    else pos.push(a);
  }
  opts.cmd = pos[0] || 'plan';
  return opts;
}

function collectFiles(distDir) {
  if (!distDir || !fs.existsSync(distDir)) {
    throw new Error(`Font dist directory not found: ${distDir}`);
  }
  const langs = ['ja', 'zh', 'en'];
  const woff2 = [];
  const css = [];
  for (const lang of langs) {
    const sub = path.join(distDir, lang);
    if (!fs.existsSync(sub)) continue;
    for (const name of fs.readdirSync(sub).sort()) {
      const full = path.join(sub, name);
      if (!fs.statSync(full).isFile()) continue;
      const size = fs.statSync(full).size;
      if (name.endsWith('.woff2')) {
        woff2.push({ lang, name, full, size, mime: 'font/woff2' });
      } else if (name.endsWith('.css')) {
        css.push({ lang, name, full, size, mime: 'text/css' });
      }
    }
  }
  return { woff2, css };
}

async function listExistingFiles(gql, prefix) {
  const query = `query($q: String!, $after: String) {
    files(first: 100, after: $after, query: $q) {
      nodes {
        id
        fileStatus
        ... on GenericFile {
          url
          mimeType
          originalFileSize
        }
      }
      pageInfo { hasNextPage endCursor }
    }
  }`;
  const found = new Map();
  let after = null;
  do {
    const data = await gql(query, { q: `filename:${prefix}*`, after });
    for (const node of data.files.nodes) {
      if (!node.url) continue;
      const pathname = new URL(node.url).pathname;
      const base = path.posix.basename(pathname);
      found.set(base, { id: node.id, url: node.url, pathname, status: node.fileStatus });
    }
    after = data.files.pageInfo.hasNextPage ? data.files.pageInfo.endCursor : null;
  } while (after);
  return found;
}

async function uploadBatch(gql, items) {
  const stagedQuery = `mutation($input: [StagedUploadInput!]!) {
    stagedUploadsCreate(input: $input) {
      stagedTargets {
        url
        resourceUrl
        parameters { name value }
      }
      userErrors { field message }
    }
  }`;
  const input = items.map(it => ({
    resource: 'FILE',
    filename: it.name,
    mimeType: it.mime,
    fileSize: String(it.size),
    httpMethod: 'POST',
  }));
  const staged = (await gql(stagedQuery, { input })).stagedUploadsCreate;
  if (staged.userErrors?.length) {
    throw new Error(`stagedUploadsCreate error: ${JSON.stringify(staged.userErrors)}`);
  }

  await Promise.all(items.map(async (it, idx) => {
    const target = staged.stagedTargets[idx];
    const form = new FormData();
    for (const p of target.parameters) form.append(p.name, p.value);
    const bytes = fs.readFileSync(it.full);
    form.append('file', new Blob([bytes], { type: it.mime }), it.name);
    const res = await fetchWithRetry(target.url, { method: 'POST', body: form }, `staged POST ${it.name}`);
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`Staged POST failed for ${it.name}: HTTP ${res.status} ${body.slice(0, 200)}`);
    }
  }));

  const createQuery = `mutation($files: [FileCreateInput!]!) {
    fileCreate(files: $files) {
      files {
        id
        fileStatus
        ... on GenericFile { url }
      }
      userErrors { field message }
    }
  }`;
  const fileInputs = items.map((it, idx) => ({
    filename: it.name,
    originalSource: staged.stagedTargets[idx].resourceUrl,
    contentType: 'FILE',
  }));
  const created = (await gql(createQuery, { files: fileInputs })).fileCreate;
  if (created.userErrors?.length) {
    throw new Error(`fileCreate error: ${JSON.stringify(created.userErrors)}`);
  }
  return created.files.map((f, idx) => ({ localName: items[idx].name, id: f.id, status: f.fileStatus, url: f.url || null }));
}

async function waitForReady(gql, entries) {
  const pending = new Map(entries.map(e => [e.id, e]));
  const resolved = new Map();
  const q = `query($ids: [ID!]!) {
    nodes(ids: $ids) {
      ... on GenericFile { id fileStatus url }
    }
  }`;
  for (let attempt = 0; attempt < 25 && pending.size > 0; attempt++) {
    const ids = [...pending.keys()];
    const data = await gql(q, { ids });
    for (const node of data.nodes || []) {
      if (!node) continue;
      if (node.fileStatus === 'READY' && node.url) {
        const meta = pending.get(node.id);
        resolved.set(meta.localName, { id: node.id, url: node.url, pathname: new URL(node.url).pathname });
        pending.delete(node.id);
      } else if (node.fileStatus === 'FAILED') {
        throw new Error(`Shopify file processing FAILED for ${pending.get(node.id)?.localName} (${node.id})`);
      }
    }
    if (pending.size > 0) await new Promise(r => setTimeout(r, 1500));
  }
  if (pending.size > 0) {
    throw new Error(`Timed out waiting for READY on ${pending.size} files`);
  }
  return resolved;
}

async function runPlan(distDir) {
  const { woff2, css } = collectFiles(distDir);
  const byLang = {};
  for (const f of [...woff2, ...css]) {
    if (!byLang[f.lang]) byLang[f.lang] = { woff2: 0, css: 0, bytes: 0 };
    if (f.name.endsWith('.woff2')) byLang[f.lang].woff2++;
    else byLang[f.lang].css++;
    byLang[f.lang].bytes += f.size;
  }
  const totalBytes = [...woff2, ...css].reduce((a, b) => a + b.size, 0);
  return {
    mode: 'dry-run',
    distDir,
    totalFiles: woff2.length + css.length,
    woff2Count: woff2.length,
    cssCount: css.length,
    totalMB: +(totalBytes / 1024 / 1024).toFixed(2),
    byLang: Object.fromEntries(
      Object.entries(byLang).map(([k, v]) => [k, { ...v, mb: +(v.bytes / 1024 / 1024).toFixed(2) }])
    ),
    sampleFiles: [...woff2.slice(0, 3), ...css].map(f => f.name),
  };
}

async function runUpload(distDir, prefix) {
  const env = loadEnv(process.cwd());
  const gql = client(env.store, await getToken(env));
  const { woff2, css } = collectFiles(distDir);

  const existing = await listExistingFiles(gql, prefix);
  const urlMap = new Map();
  const toUpload = [];
  for (const f of woff2) {
    if (existing.has(f.name) && existing.get(f.name).status === 'READY') {
      urlMap.set(f.name, existing.get(f.name));
    } else {
      toUpload.push(f);
    }
  }

  const totalBatches = Math.ceil(toUpload.length / BATCH_SIZE);
  console.error(`[fonts-upload] total=${woff2.length}, reused=${woff2.length - toUpload.length}, toUpload=${toUpload.length} (${totalBatches} batches)`);
  for (let i = 0; i < toUpload.length; i += BATCH_SIZE) {
    const batch = toUpload.slice(i, i + BATCH_SIZE);
    const created = await uploadBatch(gql, batch);
    const ready = await waitForReady(gql, created);
    for (const [k, v] of ready.entries()) urlMap.set(k, v);
    console.error(`[fonts-upload] batch ${Math.floor(i / BATCH_SIZE) + 1}/${totalBatches} ready (+${ready.size})`);
  }

  // Rewrite each locale CSS to point to the exact same-origin Shopify Files path (/cdn/shop/files/<actual>)
  const rewrittenCssItems = [];
  const tmpCssDir = path.join(distDir, '_rewritten_css');
  fs.mkdirSync(tmpCssDir, { recursive: true });
  for (const c of css) {
    let text = fs.readFileSync(c.full, 'utf8');
    text = text.replace(/url\((['"]?)(?:\.\/)?([^'")\s]+\.woff2)\1\)/g, (m, q, fname) => {
      const info = urlMap.get(fname);
      if (!info) throw new Error(`Missing uploaded URL for ${fname} referenced in ${c.name}`);
      const actualBase = path.posix.basename(info.pathname);
      return `url('/cdn/shop/files/${actualBase}')`;
    });
    const outPath = path.join(tmpCssDir, c.name);
    fs.writeFileSync(outPath, text, 'utf8');
    rewrittenCssItems.push({ lang: c.lang, name: c.name, full: outPath, size: Buffer.byteLength(text, 'utf8'), mime: 'text/css' });
  }

  const createdCss = await uploadBatch(gql, rewrittenCssItems);
  const readyCss = await waitForReady(gql, createdCss);

  const cssResults = {};
  for (const c of rewrittenCssItems) {
    const info = readyCss.get(c.name);
    cssResults[c.lang] = {
      requestedName: c.name,
      actualFileName: path.posix.basename(info.pathname),
      url: info.url,
      bytes: c.size,
    };
  }
  return {
    uploadedWoff2: toUpload.length,
    reusedWoff2: woff2.length - toUpload.length,
    css: cssResults,
  };
}

async function runClean(prefix) {
  const env = loadEnv(process.cwd());
  const gql = client(env.store, await getToken(env));
  const existing = await listExistingFiles(gql, prefix);
  const ids = [...existing.values()].map(v => v.id);
  const delQuery = `mutation($fileIds: [ID!]!) {
    fileDelete(fileIds: $fileIds) {
      deletedFileIds
      userErrors { field message }
    }
  }`;
  let deleted = 0;
  for (let i = 0; i < ids.length; i += 50) {
    const res = (await gql(delQuery, { fileIds: ids.slice(i, i + 50) })).fileDelete;
    if (res.userErrors?.length) throw new Error(JSON.stringify(res.userErrors));
    deleted += (res.deletedFileIds || []).length;
  }
  return { prefix, deleted };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.cmd === 'plan') {
    return runPlan(opts.dir);
  }
  if (opts.cmd === 'upload') {
    if (!opts.write) throw new Error('Refusing to upload files to Shopify without --write');
    return runUpload(opts.dir, opts.prefix);
  }
  if (opts.cmd === 'clean') {
    if (!opts.write) throw new Error('Refusing to delete Shopify files without --write');
    return runClean(opts.prefix);
  }
  throw new Error('Usage: node scripts/shopify-fonts-upload.cjs <plan|upload|clean> [--dir <path>] [--prefix <str>] [--write]');
}

if (require.main === module) {
  main()
    .then(r => console.log(JSON.stringify(r, null, 2)))
    .catch(err => { console.error(err.message); process.exit(1); });
}

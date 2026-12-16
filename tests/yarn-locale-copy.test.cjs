const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

// 三语文案只有两条路：运营文案用 _zh / _en 设置，经 snippets/yarn-setting-text.liquid 取值；通用控件用 Theme locales。
const SNIPPET = 'snippets/yarn-setting-text.liquid';
const path = require('node:path');
function listLiquidFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return listLiquidFiles(full);
    return entry.name.endsWith('.liquid') ? [full] : [];
  });
}
const liquidFiles = ['sections', 'snippets', 'layout', 'templates', 'blocks'].flatMap(listLiquidFiles);
const withoutSchema = text => text.replace(/\{%-?\s*schema\s*-?%\}[\s\S]*?\{%-?\s*endschema\s*-?%\}/, '');

test('only the shared snippet switches copy by language', () => {
  for (const file of liquidFiles.filter(f => f !== SNIPPET)) {
    const text = withoutSchema(fs.readFileSync(file, 'utf8'));
    assert.doesNotMatch(text, /case\s+(request\.locale\.iso_code|req_locale)|when\s+'zh(-CN)?'/, `${file}: 用 render 'yarn-setting-text' 或 | t 取文案`);
  }
});

test('Liquid never reads _zh / _en settings directly', () => {
  for (const file of liquidFiles.filter(f => f !== SNIPPET)) {
    const text = withoutSchema(fs.readFileSync(file, 'utf8'));
    assert.doesNotMatch(text, /settings\.\w*_(zh|en)(_\w+)?\b/, `${file}: 经 yarn-setting-text 取译文`);
  }
});

test('every _zh setting has an _en partner in the same schema', () => {
  for (const file of liquidFiles) {
    const schema = (fs.readFileSync(file, 'utf8').match(/\{%-?\s*schema\s*-?%\}([\s\S]*?)\{%-?\s*endschema/) || [])[1];
    if (!schema) continue;
    const ids = new Set([...schema.matchAll(/"id"\s*:\s*"(\w+)"/g)].map(m => m[1]));
    for (const id of ids) {
      if (/_zh(_|$)/.test(id)) assert.ok(ids.has(id.replace(/_zh(_|$)/, '_en$1')), `${file}: ${id} 缺少英文设置`);
      if (/_en(_|$)/.test(id)) assert.ok(ids.has(id.replace(/_en(_|$)/, '_zh$1')), `${file}: ${id} 缺少中文设置`);
    }
  }
});

function findDoubleEscapedTranslations(source) {
  const withoutComments = withoutSchema(source).replace(/\{%-?\s*comment\s*-?%\}[\s\S]*?\{%-?\s*endcomment\s*-?%\}/g, '');
  const doubleEscapeRe = /\|\s*(?:t|translate)(?:\b|:)[\s\S]*?\|\s*escape\b/;
  const liquidStmtSplit = /\n(?=\s*(?:assign|echo|if|elsif|else|endif|unless|endunless|for|endfor|case|when|endcase|capture|endcapture|render|include|continue|break|cycle|increment|decrement|tablerow|endtablerow|comment|endcomment)\b)/;
  const hits = [];

  for (const [tag] of withoutComments.matchAll(/\{\{[\s\S]*?\}\}|\{%[\s\S]*?%\}/g)) {
    if (/^\{%-?\s*liquid\b/.test(tag)) {
      const body = tag
        .replace(/^\{%-?\s*liquid\b/, '')
        .replace(/-?%\}$/, '')
        .split('\n')
        .map(line => line.replace(/^\s*#.*$/, ''))
        .join('\n');
      for (const stmt of body.split(liquidStmtSplit)) {
        if (doubleEscapeRe.test(stmt)) hits.push(stmt.replace(/\s+/g, ' ').trim());
      }
    } else if (doubleEscapeRe.test(tag)) {
      hits.push(tag.replace(/\s+/g, ' ').trim());
    }
  }

  // Also catch variables assigned strictly from | t / | translate (never captured or assigned raw) and later escaped.
  const captured = new Set([...withoutComments.matchAll(/\bcapture\s+([a-zA-Z0-9_]+)\b/g)].map(m => m[1]));
  const varInfo = new Map();
  for (const m of withoutComments.matchAll(/\bassign\s+([a-zA-Z0-9_]+)\s*=\s*([^\n%]+)/g)) {
    const [, name, rhs] = m;
    const entry = varInfo.get(name) || { hasT: false, allFromT: true };
    if (/\|\s*(?:t|translate)(?:\b|:)/.test(rhs)) entry.hasT = true;
    else entry.allFromT = false;
    varInfo.set(name, entry);
  }
  for (const [name, info] of varInfo) {
    if (!info.hasT || !info.allFromT || captured.has(name)) continue;
    const useRe = new RegExp(`\\{\\{[^}]*\\b${name}\\b[^}]*\\|\\s*escape\\b[^}]*\\}\\}`, 'g');
    for (const [use] of withoutComments.matchAll(useRe)) {
      hits.push(use.replace(/\s+/g, ' ').trim());
    }
  }

  return hits;
}

test('Liquid never double-escapes | t or | translate output with | escape (including {% liquid %} multiline and pure t-variables)', () => {
  // Self-checks for blind spots: {% liquid %} multiline, | translate | escape, pure t-variable | escape, and valid raw | escape.
  assert.equal(findDoubleEscapedTranslations("{% liquid\n  assign a = 'k' | t\n    | escape\n%}").length, 1);
  assert.equal(findDoubleEscapedTranslations("{{ 'k' | translate | escape }}").length, 1);
  assert.equal(findDoubleEscapedTranslations("{% assign lbl = 'k' | t %}{{ lbl | escape }}").length, 1);
  assert.equal(findDoubleEscapedTranslations("{{ section.settings.title | escape }}").length, 0);

  for (const file of liquidFiles) {
    const hits = findDoubleEscapedTranslations(fs.readFileSync(file, 'utf8'));
    assert.deepEqual(hits, [], `${file}: | t / | translate 已自动转义 HTML，不得再接 | escape (${hits.join('; ')})`);
  }
});
test('sections/video.liquid passes unescaped poster_alt to image_tag while keeping escaped alt on aria-label', () => {
  const video = withoutSchema(fs.readFileSync('sections/video.liquid', 'utf8'));
  assert.match(video, /assign alt = 'sections\.video\.load_video' \| t: description: video_alt/);
  assert.match(video, /assign poster_alt = 'sections\.video\.load_video' \| t: description: '__DESC__' \| replace: '__DESC__', video_alt/);
  assert.match(video, /aria-label="\{\{ alt \}\}"/);
  assert.match(video, /image_tag:[^\n]*alt: poster_alt/);
});

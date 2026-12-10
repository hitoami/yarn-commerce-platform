const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

// 三语文案只有两条路：运营文案用 _zh / _en 设置，经 snippets/yarn-setting-text.liquid 取值；通用控件用 Theme locales。
const SNIPPET = 'snippets/yarn-setting-text.liquid';
const liquidFiles = ['sections', 'snippets', 'layout', 'blocks']
  .filter(dir => fs.existsSync(dir))
  .flatMap(dir => fs.readdirSync(dir).filter(name => name.endsWith('.liquid')).map(name => `${dir}/${name}`));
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

test('Liquid never double-escapes | t output with | escape', () => {
  const withoutComments = text => withoutSchema(text).replace(/\{%-?\s*comment\s*-?%\}[\s\S]*?\{%-?\s*endcomment\s*-?%\}/g, '');
  const doubleEscapeRe = /\|\s*t(?:\b|:)[^%}]*\|\s*escape\b/;
  for (const file of liquidFiles) {
    const text = withoutComments(fs.readFileSync(file, 'utf8'));
    for (const [tag] of text.matchAll(/\{\{[\s\S]*?\}\}|\{%[\s\S]*?%\}/g)) {
      if (/^\{%-?\s*liquid\b/.test(tag)) {
        for (const line of tag.split('\n')) {
          const code = line.replace(/#.*$/, '');
          assert.doesNotMatch(code, doubleEscapeRe, `${file}: | t 已自动转义 HTML，不得再接 | escape (${code.trim()})`);
        }
      } else {
        assert.doesNotMatch(tag, doubleEscapeRe, `${file}: | t 已自动转义 HTML，不得再接 | escape (${tag.replace(/\s+/g, ' ').trim()})`);
      }
    }
  }
});

test('sections/video.liquid passes unescaped poster_alt to image_tag while keeping escaped alt on aria-label', () => {
  const video = withoutSchema(fs.readFileSync('sections/video.liquid', 'utf8'));
  assert.match(video, /assign alt = 'sections\.video\.load_video' \| t: description: video_alt/);
  assert.match(video, /assign poster_alt = 'sections\.video\.load_video' \| t: description: '__DESC__' \| replace: '__DESC__', video_alt/);
  assert.match(video, /aria-label="\{\{ alt \}\}"/);
  assert.match(video, /image_tag:[^\n]*alt: poster_alt/);
});

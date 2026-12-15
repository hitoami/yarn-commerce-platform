const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function read(file) {
  return fs.readFileSync(file, 'utf8');
}

function loadVideoElement() {
  const registry = new Map();
  class FakeElement {
    constructor(tag = 'div') {
      this.tagName = tag.toUpperCase();
      this.dataset = {};
      this.listeners = {};
      this.children = [];
      this.innerHTML = '';
    }
    addEventListener(type, fn) { this.listeners[type] = fn; }
    querySelector(sel) { return this._nodes?.[sel] || null; }
    appendChild(child) { this.children.push(child); return child; }
  }
  const sandbox = {
    HTMLElement: FakeElement,
    customElements: {
      get: (name) => registry.get(name),
      define: (name, cls) => registry.set(name, cls),
    },
    document: {
      createElement: (tag) => new FakeElement(tag),
    },
    encodeURIComponent,
  };
  vm.runInNewContext(read('assets/yarn-kit-video.js'), sandbox);
  return { YarnKitVideo: registry.get('yarn-kit-video'), FakeElement };
}

test('Plan B kit template uses main-product with variant image switching and no legacy metaobject template', () => {
  assert.equal(fs.existsSync('templates/metaobject/yarn_project.json'), false);
  const raw = read('templates/product.kit.json').replace(/^\s*\/\*[\s\S]*?\*\//, '');
  const tpl = JSON.parse(raw);
  assert.equal(tpl.sections.main.type, 'main-product');
  assert.equal(tpl.sections.main.settings.hide_variants, true);
});

test('main-product wires kit contents, badges, gallery ref, bidirectional cross-links, video body, and product-info variant refresh', () => {
  const main = read('sections/main-product.liquid');
  assert.match(main, /render 'yarn-kit-pdp-contents', product: product, section_id: section\.id/);
  assert.match(main, /render 'yarn-kit-pdp-body', product: product, section_id: section\.id/);
  assert.match(main, /render 'yarn-kit-crosslinks', product: product, kind: 'finished'/);
  assert.match(main, /render 'yarn-kit-crosslinks', product: product, kind: 'kit-from-finished'/);
  assert.doesNotMatch(main, /render 'yarn-kit-crosslinks', product: product, kind: 'yarn'/);
  assert.match(main, /yk-pdp-badge--kit/);
  assert.match(main, /product-media-gallery', variant_images: variant_images, is_kit: is_kit_pdp/);

  const gallery = read('snippets/product-media-gallery.liquid');
  assert.match(gallery, /yk-gallery-ref/);

  const contents = read('snippets/yarn-kit-pdp-contents.liquid');
  assert.match(contents, /kit_variant\.metafields\.kit\.yarn_variants\.value/);
  assert.match(contents, /yk-pdp-yarn-tiles/);

  const body = read('snippets/yarn-kit-pdp-body.liquid');
  assert.match(body, /kit_variant\.metafields\.kit\.yarn_variants\.value/);
  assert.match(body, /id="KitInBox-\{\{ section_id \}\}"[\s\S]*yk-pdp-yarn-tiles/);

  const buyBtns = read('snippets/buy-buttons.liquid');
  assert.match(buyBtns, /yarn_project\.kit_add_to_cart/);

  const infoJs = read('assets/product-info.js');
  assert.match(infoJs, /updateSourceFromDestination\('KitContents'/);
  assert.match(infoJs, /updateSourceFromDestination\('KitInBox'/);
});

test('kit cross-links use single-source kit.finished_product, auto-hide when sold out, and drop legacy metafields', () => {
  const cross = read('snippets/yarn-kit-crosslinks.liquid');
  assert.match(cross, /product\.metafields\.kit\.yarns\.value/);
  assert.match(cross, /product\.metafields\.kit\.finished_product\.value/);
  assert.match(cross, /fin != blank and fin\.available and fin\.price > 0/);
  assert.match(cross, /collections\['knit-kits'\]/);
  assert.match(cross, /matched_kit != blank and matched_kit\.available and matched_kit\.price > 0/);
  assert.doesNotMatch(cross, /finished_counterpart|kit_counterpart|related_kits|related_products/);
});

test('yarn-kit-video mounts youtube-nocookie iframe only on click and rejects invalid video IDs', () => {
  const { YarnKitVideo, FakeElement } = loadVideoElement();
  const host = new YarnKitVideo();
  const button = new FakeElement('button');
  const frame = new FakeElement('div');
  host.dataset.videoId = 'TTwHKPgL1Pw';
  host.dataset.videoTitle = 'Yukichan Scarf Video';
  host._nodes = { '[data-kit-video-play]': button, '[data-kit-video-frame]': frame };
  host.connectedCallback();

  assert.equal(frame.children.length, 0);
  button.listeners.click();
  assert.equal(frame.children.length, 1);
  assert.equal(frame.children[0].tagName, 'IFRAME');
  assert.equal(frame.children[0].src, 'https://www.youtube-nocookie.com/embed/TTwHKPgL1Pw?autoplay=1&rel=0');
  assert.equal(frame.children[0].title, 'Yukichan Scarf Video');

  const badHost = new YarnKitVideo();
  const badBtn = new FakeElement('button');
  const badFrame = new FakeElement('div');
  badHost.dataset.videoId = 'javascript:alert(1)';
  badHost._nodes = { '[data-kit-video-play]': badBtn, '[data-kit-video-frame]': badFrame };
  badHost.connectedCallback();
  badBtn.listeners.click();
  assert.equal(badFrame.children.length, 0);
});

test('all kit surfaces read collections[knit-kits] with zero yarn_project or yarn_material metaobject refs', () => {
  const files = [
    'sections/yarn-kit-list.liquid',
    'sections/yarn-project-picks.liquid',
    'sections/yarn-search.liquid',
    'sections/main-list-collections.liquid',
    'sections/yarn-content-pick.liquid',
    'snippets/yarn-project-pick-card.liquid',
    'snippets/yarn-pdp-details.liquid',
  ];
  for (const file of files) {
    const content = read(file);
    assert.doesNotMatch(content, /shop\.metaobjects\.yarn_project|metaobject_type.*yarn_project|yarn_material/, file);
  }
  for (const file of ['sections/yarn-kit-list.liquid', 'sections/yarn-project-picks.liquid', 'sections/yarn-search.liquid', 'snippets/yarn-pdp-details.liquid']) {
    assert.match(read(file), /collections\['knit-kits'\]/, file);
  }
});

test('three primary locales share Plan B kit keys and drop outdated LINE tutorial delivery wording', () => {
  const strip = (s) => s.replace(/^\s*\/\*[\s\S]*?\*\//, '');
  const locales = ['ja', 'zh-CN', 'en.default'].map((l) => JSON.parse(strip(read(`locales/${l}.json`))));
  const required = [
    'kit_video_heading',
    'kit_video_play',
    'kit_video_open',
    'kit_selected_contents',
    'kit_view_finished',
    'kit_about_heading',
    'kit_badge_not_finished',
    'kit_gallery_reference',
    'kit_ships_yarn_label',
    'kit_view_single_yarn',
    'kit_shade_label',
    'kit_add_to_cart',
    'kit_bring_badge',
  ];
  for (const loc of locales) {
    for (const key of required) {
      assert.ok(loc.yarn_project[key], `missing yarn_project.${key}`);
    }
    assert.doesNotMatch(loc.yarn_cart.kit_text, /LINE/);
    assert.doesNotMatch(loc.yarn_project.kit_check_tutorial, /LINE/);
    assert.doesNotMatch(loc.yarn_project.kit_tutorial_line, /LINE/);
  }
});

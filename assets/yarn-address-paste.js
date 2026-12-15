/* Scheme B prototype: Japanese full-address paste parser & Shopify Checkout prefill.
 * Pure browser-side parsing (no customer address sent to third-party servers except
 * optional public zipcloud postal-code lookup when prefecture/city is missing).
 * Exports pure functions under CommonJS for node:test unit testing. */
((root, factory) => {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.yarnAddressPaste = api;
    if (typeof document !== 'undefined') {
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => api.init());
      } else {
        api.init();
      }
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : window, () => {
  const STORAGE_KEY = 'yarn_jp_addr_paste_v1';

  const PREFECTURES = [
    ['JP-01', '北海道', ['北海道', 'Hokkaido']],
    ['JP-02', '青森県', ['青森県', '青森县', 'Aomori']],
    ['JP-03', '岩手県', ['岩手県', '岩手县', 'Iwate']],
    ['JP-04', '宮城県', ['宮城県', '宫城县', 'Miyagi']],
    ['JP-05', '秋田県', ['秋田県', '秋田县', 'Akita']],
    ['JP-06', '山形県', ['山形県', '山形县', 'Yamagata']],
    ['JP-07', '福島県', ['福島県', '福岛县', 'Fukushima']],
    ['JP-08', '茨城県', ['茨城県', '茨城县', 'Ibaraki']],
    ['JP-09', '栃木県', ['栃木県', '栃木县', 'Tochigi']],
    ['JP-10', '群馬県', ['群馬県', '群马县', 'Gunma']],
    ['JP-11', '埼玉県', ['埼玉県', '埼玉县', '崎玉县', 'Saitama']],
    ['JP-12', '千葉県', ['千葉県', '千叶县', 'Chiba']],
    ['JP-13', '東京都', ['東京都', '东京都', '东京', 'Tokyo']],
    ['JP-14', '神奈川県', ['神奈川県', '神奈川县', 'Kanagawa']],
    ['JP-15', '新潟県', ['新潟県', '新潟县', 'Niigata']],
    ['JP-16', '富山県', ['富山県', '富山县', 'Toyama']],
    ['JP-17', '石川県', ['石川県', '石川县', 'Ishikawa']],
    ['JP-18', '福井県', ['福井県', '福井县', 'Fukui']],
    ['JP-19', '山梨県', ['山梨県', '山梨县', 'Yamanashi']],
    ['JP-20', '長野県', ['長野県', '长野县', 'Nagano']],
    ['JP-21', '岐阜県', ['岐阜県', '岐阜县', 'Gifu']],
    ['JP-22', '静岡県', ['静岡県', '静冈县', 'Shizuoka']],
    ['JP-23', '愛知県', ['愛知県', '爱知县', 'Aichi']],
    ['JP-24', '三重県', ['三重県', '三重县', 'Mie']],
    ['JP-25', '滋賀県', ['滋賀県', '滋贺县', 'Shiga']],
    ['JP-26', '京都府', ['京都府', 'Kyoto']],
    ['JP-27', '大阪府', ['大阪府', 'Osaka']],
    ['JP-28', '兵庫県', ['兵庫県', '兵库县', 'Hyogo']],
    ['JP-29', '奈良県', ['奈良県', '奈良县', 'Nara']],
    ['JP-30', '和歌山県', ['和歌山県', '和歌山县', 'Wakayama']],
    ['JP-31', '鳥取県', ['鳥取県', '鸟取县', 'Tottori']],
    ['JP-32', '島根県', ['島根県', '岛根县', 'Shimane']],
    ['JP-33', '岡山県', ['岡山県', '冈山县', 'Okayama']],
    ['JP-34', '広島県', ['広島県', '广岛县', 'Hiroshima']],
    ['JP-35', '山口県', ['山口県', '山口县', 'Yamaguchi']],
    ['JP-36', '徳島県', ['徳島県', '德岛县', 'Tokushima']],
    ['JP-37', '香川県', ['香川県', '香川县', 'Kagawa']],
    ['JP-38', '愛媛県', ['愛媛県', '爱媛县', 'Ehime']],
    ['JP-39', '高知県', ['高知県', '高知县', 'Kochi']],
    ['JP-40', '福岡県', ['福岡県', '福冈县', 'Fukuoka']],
    ['JP-41', '佐賀県', ['佐賀県', '佐贺县', 'Saga']],
    ['JP-42', '長崎県', ['長崎県', '长崎县', 'Nagasaki']],
    ['JP-43', '熊本県', ['熊本県', '熊本县', 'Kumamoto']],
    ['JP-44', '大分県', ['大分県', '大分县', 'Oita']],
    ['JP-45', '宮崎県', ['宮崎県', '宫崎县', 'Miyazaki']],
    ['JP-46', '鹿児島県', ['鹿児島県', '鹿儿岛县', 'Kagoshima']],
    ['JP-47', '沖縄県', ['沖縄県', '冲绳县', 'Okinawa']],
  ];

  const PREF_BY_CODE = Object.fromEntries(PREFECTURES.map(([code, name]) => [code, name]));
  const PREF_ALIASES = PREFECTURES
    .flatMap(([code, name, aliases]) => aliases.map((alias) => ({ code, name, alias })))
    .sort((a, b) => b.alias.length - a.alias.length);

  const BUILDING_HINT_RE = /(マンション|ハイツ|コーポ|メゾン|レジデンス|アパート|ビル|タワー|ヒルズ|テラス|ハウス|コート|プラザ|パレス|ヴィラ|シャトー|ロイヤル|グランド|パーク|荘|棟|号室|\d+\s*(?:階|F|号)|^\d{2,4}[A-Za-z]?$)/i;

  const JP_3CHAR_SURNAMES = [
    '五十嵐', '佐々木', '長谷川', '宇都宮', '久保田', '小野寺', '大久保', '小笠原',
    '阿久津', '海老原', '波多野', '佐久間', '与那嶺', '喜屋武',
  ];

  const JP_2CHAR_SURNAMES = new Set([
    '佐藤', '鈴木', '高橋', '田中', '伊藤', '渡辺', '山本', '中村', '小林', '加藤',
    '吉田', '山田', '山口', '松本', '井上', '木村', '清水', '山崎', '池田', '阿部',
    '橋本', '山下', '石川', '中島', '前田', '藤田', '小川', '後藤', '岡田', '村上',
    '近藤', '石井', '斉藤', '斎藤', '坂本', '遠藤', '青木', '藤井', '西村', '福田',
    '太田', '三浦', '藤原', '岡本', '松田', '中川', '中野', '原田', '小野', '田村',
    '竹内', '金子', '和田', '中山', '石田', '上田', '森田', '小島', '柴田', '宮崎',
    '酒井', '工藤', '横山', '宮本', '内田', '高木', '安藤', '島田', '谷口', '大野',
    '高田', '丸山', '今井', '河野', '藤本', '村田', '武田', '上野', '杉山', '増田',
    '小山', '大塚', '平野', '菅原', '久保', '松井', '千葉', '岩崎', '桜井', '木下',
    '野口', '松尾', '菊地', '野村', '新井', '渡部', '佐野', '杉本', '大西', '古川',
    '浜田', '市川', '小松', '高野', '水野', '吉川', '山内', '西田', '西川', '菊池',
    '北村', '安田', '中田', '川口', '平田', '川崎', '飯田', '吉村', '本田',
  ]);

  const JP_1CHAR_SURNAMES = new Set([
    '森', '林', '原', '関', '岡', '星', '辻', '泉', '堀', '東', '西', '南', '北', '菅', '堤', '秦', '牧', '湊', '沖', '境',
  ]);

  const CN_1CHAR_SURNAMES = new Set(
    '王李张刘陈杨黄赵周吴徐孙马朱胡郭林何高罗郑梁谢宋唐许邓冯韩曹曾彭萧蔡潘田董袁于余叶蒋杜苏魏程吕丁沈任姚卢傅钟姜崔谭陆汪范金石廖贾夏韦付方白邹孟熊秦邱江尹薛闫段雷侯龙史陶黎贺顾毛郝龚邵万钱严覃武戴莫孔向汤張劉陳楊黃趙吳孫馬胡鄭謝鄧馮韓蕭葉蔣蘇呂鍾譚陸範韋鄒龍嚴錢湯'.split('')
  );

  function toHalfWidth(str) {
    return String(str || '')
      .replace(/[０-９Ａ-Ｚａ-ｚ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
      .replace(/＋/g, '+')
      .replace(/：/g, ':')
      .replace(/（/g, '(')
      .replace(/）/g, ')')
      .replace(/\u3000/g, ' ')
      // Convert dashes only when adjacent to digits so katakana ー (e.g. タワー, コート) stays intact
      .replace(/(\d)[ー−―‐－–—]+(\d)/g, '$1-$2')
      .replace(/(\d)[ー−―‐－–—]+(\d)/g, '$1-$2');
  }

  function normalizeZip(raw) {
    const digits = String(raw || '').replace(/\D/g, '');
    if (digits.length !== 7) return '';
    return `${digits.slice(0, 3)}-${digits.slice(3)}`;
  }

  function normalizePhone(raw) {
    let s = toHalfWidth(raw).trim();
    s = s.replace(/[()]/g, '-').replace(/[\s\-−―‐－–—]+/g, '-').replace(/^-|-$/g, '');
    const plus81 = s.startsWith('+81');
    const digits = s.replace(/\D/g, '');
    if (plus81 && digits.length >= 11 && digits.length <= 12) {
      return `0${digits.slice(2)}`;
    }
    if (digits.startsWith('0') && digits.length >= 10 && digits.length <= 11) {
      return digits;
    }
    return '';
  }

  function extractPhone(text) {
    // Match +81 or 0-prefixed JP phone numbers (10-11 digits total)
    const patterns = [
      /(?:(?:電話|電話番号|携帯|手机|电话|联系电话|TEL|Tel|Phone)\s*[:：]?\s*)?(\+81[\s\-−―‐－]?\d{1,4}[\s\-−―‐－]?\d{1,4}[\s\-−―‐－]?\d{3,4})/i,
      /(?:(?:電話|電話番号|携帯|手机|电话|联系电话|TEL|Tel|Phone)\s*[:：]?\s*)?(0(?:70|80|90|50)[\s\-−―‐－]?\d{4}[\s\-−―‐－]?\d{4})/i,
      /(?:(?:電話|電話番号|携帯|手机|电话|联系电话|TEL|Tel|Phone)\s*[:：]?\s*)?(0\d{1,4}[\s\-−―‐－(]\d{1,4}[\s\-−―‐－)]\d{3,4})/i,
      /(?:(?:電話|電話番号|携帯|手机|电话|联系电话|TEL|Tel|Phone)\s*[:：]?\s*)?(?<!\d)(0\d{9,10})(?!\d)/i,
    ];
    for (const re of patterns) {
      const m = text.match(re);
      if (m) {
        const phone = normalizePhone(m[1]);
        if (phone) {
          return {
            phone,
            rest: `${text.slice(0, m.index)} ${text.slice(m.index + m[0].length)}`,
          };
        }
      }
    }
    return { phone: '', rest: text };
  }

  function extractZip(text) {
    const patterns = [
      /(?:(?:郵便番号|邮编|邮政编码|ZIP|Zip)\s*[:：]?\s*)?〒\s*(\d{3})[\s\-−―‐－]?(\d{4})(?!\d)/i,
      /(?:(?:郵便番号|邮编|邮政编码|ZIP|Zip)\s*[:：]\s*)(?<!\d)(\d{3})[\s\-−―‐－]?(\d{4})(?!\d)/i,
      /(?<!\d)(\d{3})[\-−―‐－](\d{4})(?!\d)/,
      /(?:^|[\s,，、])(\d{7})(?=$|[\s,，、])/,
    ];
    for (const re of patterns) {
      const m = text.match(re);
      if (m) {
        const zip = `${m[1]}-${m[2]}`;
        return {
          zip,
          rest: `${text.slice(0, m.index)} ${text.slice(m.index + m[0].length)}`,
        };
      }
    }
    return { zip: '', rest: text };
  }

  function matchPrefecture(text) {
    for (const item of PREF_ALIASES) {
      const idx = text.toLowerCase().indexOf(item.alias.toLowerCase());
      if (idx !== -1) {
        return { ...item, index: idx, length: item.alias.length };
      }
    }
    return null;
  }

  function splitName(raw) {
    const cleaned = toHalfWidth(raw)
      .replace(/^(?:收件人|收货人|姓名|名字|お名前|名前|氏名|宛名|Name)\s*[:：]?\s*/i, '')
      .replace(/(?:様|さん|殿|先生|女士|小姐)$/, '')
      .replace(/[,，、。]+$/g, '')
      .trim();
    if (!cleaned) return { last_name: '', first_name: '' };

    const parts = cleaned.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return { last_name: parts[0], first_name: parts.slice(1).join(' ') };
    }

    const s = parts[0];
    // Pure Latin single word
    if (/^[A-Za-z.-]+$/.test(s)) return { last_name: s, first_name: '' };
    if (s.length <= 1) return { last_name: s, first_name: '' };
    if (s.length === 2) return { last_name: s.slice(0, 1), first_name: s.slice(1) };

    for (const tri of JP_3CHAR_SURNAMES) {
      if (s.startsWith(tri) && s.length > 3) {
        return { last_name: tri, first_name: s.slice(3) };
      }
    }
    if (JP_2CHAR_SURNAMES.has(s.slice(0, 2))) {
      return { last_name: s.slice(0, 2), first_name: s.slice(2) };
    }
    if (s.length === 3 && (CN_1CHAR_SURNAMES.has(s[0]) || JP_1CHAR_SURNAMES.has(s[0]))) {
      return { last_name: s.slice(0, 1), first_name: s.slice(1) };
    }
    if (s.length >= 4) {
      return { last_name: s.slice(0, 2), first_name: s.slice(2) };
    }
    return { last_name: s.slice(0, 2), first_name: s.slice(2) };
  }

  function looksLikeName(token) {
    const t = token.trim();
    if (!t || /\d/.test(t)) return false;
    if (BUILDING_HINT_RE.test(t)) return false;
    if (/(?:都|道|府|県|县|市|区|郡|町|村|丁目|番地|号)$/.test(t)) return false;
    // 2-6 CJK/Kana chars or 1-3 Latin words
    if (/^[\u3040-\u30ff\u3400-\u9fff]{2,6}(?:\s+[\u3040-\u30ff\u3400-\u9fff]{1,5})?$/.test(t)) return true;
    if (/^[A-Za-z]{2,20}(?:\s+[A-Za-z]{2,20}){1,2}$/.test(t)) return true;
    return false;
  }

  function extractCityAndRest(afterPref) {
    const trimmed = afterPref.trim().replace(/^[,，、\s]+/, '');
    // 1. Designated cities with ward (e.g. 大阪市北区, 横浜市青葉区, 札幌市中央区, さいたま市大宮区)
    // 2. County + town/village (e.g. 西多摩郡奥多摩町)
    // 3. Special city names containing 市 (四日市市, 廿日市市, 野々市市)
    // 4. Standard city / Tokyo 23 wards / town / village (avoiding 丁目)
    const cityPatterns = [
      /^((?:四日市|廿日市|野々市|[\u3040-\u30ff\u3400-\u9fff]{1,6})市[\u3040-\u30ff\u3400-\u9fff]{1,6}区)/,
      /^([\u3040-\u30ff\u3400-\u9fff]{1,6}郡[\u3040-\u30ff\u3400-\u9fff]{1,6}[町村])/,
      /^((?:四日市|廿日市|野々市)市)/,
      /^([\u3040-\u30ff\u3400-\u9fff]{1,6}[市区])/,
      /^([\u3040-\u30ff\u3400-\u9fff]{1,6}(?:町(?!目)|村))/,
    ];
    for (const re of cityPatterns) {
      const m = trimmed.match(re);
      if (m) {
        return { city: m[1], rest: trimmed.slice(m[1].length).trim() };
      }
    }
    return { city: '', rest: trimmed };
  }

  function splitStreetAndBuilding(streetText, needName) {
    let text = streetText.trim();
    let nameCandidate = '';

    // Check if trailing space-separated tokens are a recipient name (common in single-line pastes)
    if (needName && text.includes(' ')) {
      const tokens = text.split(/\s+/).filter(Boolean);
      // Try last 2 tokens as "Last First" (e.g. "山田 花子" or "LI HUA")
      if (tokens.length >= 3) {
        const lastTwo = `${tokens[tokens.length - 2]} ${tokens[tokens.length - 1]}`;
        if (looksLikeName(lastTwo)) {
          nameCandidate = lastTwo;
          tokens.splice(-2, 2);
          text = tokens.join(' ');
        }
      }
      if (!nameCandidate && tokens.length >= 2) {
        const lastOne = tokens[tokens.length - 1];
        if (looksLikeName(lastOne)) {
          nameCandidate = lastOne;
          tokens.pop();
          text = tokens.join(' ');
        }
      }
    }

    // Split address1 and address2 on space after street/banchi part
    if (text.includes(' ')) {
      const tokens = text.split(/\s+/).filter(Boolean);
      if (tokens.length >= 2) {
        // Find first token after index 0 that looks like a building or follows a numbered block
        let splitAt = -1;
        for (let i = 1; i < tokens.length; i++) {
          if (BUILDING_HINT_RE.test(tokens[i]) || /\d/.test(tokens[i - 1])) {
            splitAt = i;
            break;
          }
        }
        if (splitAt > 0) {
          return {
            address1: tokens.slice(0, splitAt).join(' '),
            address2: tokens.slice(splitAt).join(' '),
            nameCandidate,
          };
        }
      }
    }

    return { address1: text, address2: '', nameCandidate };
  }

  function parseJapaneseAddress(rawInput) {
    const result = {
      last_name: '',
      first_name: '',
      zip: '',
      province: '',
      province_code: '',
      city: '',
      address1: '',
      address2: '',
      phone: '',
    };

    const normalized = toHalfWidth(rawInput).replace(/\r\n?/g, '\n').trim();
    if (!normalized) return result;

    // 1. Extract explicit labeled lines first (Name / Address / Phone / Zip)
    let explicitName = '';
    const keptLines = [];
    for (const rawLine of normalized.split('\n')) {
      const line = rawLine.trim();
      if (!line) continue;

      const nameMatch = line.match(/^(?:收件人|收货人|姓名|名字|お名前|名前|氏名|宛名|Name)\s*[:：]\s*(.+)$/i);
      if (nameMatch) {
        // Keep any phone/zip that might be on the same line
        const { phone, rest: r1 } = extractPhone(nameMatch[1]);
        if (phone && !result.phone) result.phone = phone;
        const { zip, rest: r2 } = extractZip(r1);
        if (zip && !result.zip) result.zip = zip;
        const candidate = r2.trim();
        if (candidate) explicitName = candidate;
        continue;
      }

      // Strip leading address label if present
      const stripped = line.replace(/^(?:收货地址|送货地址|详细地址|地址|住所|お届け先|ご住所|Address)\s*[:：]\s*/i, '').trim();
      if (stripped) keptLines.push(stripped);
    }

    let working = keptLines.join('\n');

    // 2. Extract phone and postal code
    if (!result.phone) {
      const ph = extractPhone(working);
      result.phone = ph.phone;
      working = ph.rest;
    } else {
      working = extractPhone(working).rest;
    }

    if (!result.zip) {
      const zp = extractZip(working);
      result.zip = zp.zip;
      working = zp.rest;
    } else {
      working = extractZip(working).rest;
    }

    // Clean standalone country markers and stray labels
    const lines = working
      .split('\n')
      .map((l) =>
        l
          .replace(/^(?:日本|Japan|JP)\s*/i, '')
          .replace(/^(?:電話|電話番号|携帯|手机|电话|TEL|郵便番号|邮编|〒)\s*[:：]?\s*$/i, '')
          .replace(/\s+/g, ' ')
          .trim()
      )
      .filter(Boolean);

    // 3. Locate address line(s) vs name line(s)
    let addrLineIndex = -1;
    let prefMatch = null;
    for (let i = 0; i < lines.length; i++) {
      const pm = matchPrefecture(lines[i]);
      if (pm) {
        addrLineIndex = i;
        prefMatch = pm;
        break;
      }
    }

    // Fallback: line containing Japanese city/ward/chome markers
    if (addrLineIndex === -1) {
      for (let i = 0; i < lines.length; i++) {
        if (/(?:市|区|郡|町|村|丁目|番地)/.test(lines[i])) {
          addrLineIndex = i;
          break;
        }
      }
    }

    const otherLines = [];
    let addressBlock = '';

    if (addrLineIndex !== -1) {
      let addrLine = lines[addrLineIndex];
      if (prefMatch) {
        // Text before prefecture on the same line might be a name (e.g. "山田太郎 東京都...")
        const beforePref = addrLine.slice(0, prefMatch.index).trim();
        if (beforePref && !explicitName && looksLikeName(beforePref)) {
          explicitName = beforePref;
        }
        result.province = prefMatch.name;
        result.province_code = prefMatch.code;
        addressBlock = addrLine.slice(prefMatch.index + prefMatch.length).trim();
      } else {
        addressBlock = addrLine;
      }

      // Check remaining lines: building continuation vs name
      for (let i = 0; i < lines.length; i++) {
        if (i === addrLineIndex) continue;
        const candidate = lines[i];
        if (i === addrLineIndex + 1 && BUILDING_HINT_RE.test(candidate)) {
          addressBlock = `${addressBlock} ${candidate}`.trim();
        } else {
          otherLines.push(candidate);
        }
      }
    } else {
      otherLines.push(...lines);
    }

    // 4. Parse city / address1 / address2 from addressBlock
    if (addressBlock) {
      const { city, rest } = extractCityAndRest(addressBlock);
      result.city = city;
      const split = splitStreetAndBuilding(rest, !explicitName && otherLines.length === 0);
      result.address1 = split.address1;
      result.address2 = split.address2;
      if (!explicitName && split.nameCandidate) {
        explicitName = split.nameCandidate;
      }
    }

    // 5. Pick recipient name from remaining lines if not yet found
    if (!explicitName && otherLines.length > 0) {
      const nameLine = otherLines.find((l) => looksLikeName(l)) || otherLines[0];
      if (nameLine && !BUILDING_HINT_RE.test(nameLine)) {
        explicitName = nameLine;
      }
    }

    if (explicitName) {
      const { last_name, first_name } = splitName(explicitName);
      result.last_name = last_name;
      result.first_name = first_name;
    }

    return result;
  }

  function countFilledFields(addr) {
    if (!addr) return 0;
    return ['last_name', 'first_name', 'zip', 'province_code', 'city', 'address1', 'address2', 'phone']
      .filter((k) => Boolean(String(addr[k] || '').trim()))
      .length;
  }

  function getCheckoutPath(cartUrl) {
    const url = String(cartUrl || '/cart').trim();
    if (/\/cart\/?$/.test(url)) return url.replace(/\/cart\/?$/, '/checkout');
    return '/checkout';
  }

  function buildCheckoutUrl(cartUrl, addr) {
    const base = getCheckoutPath(cartUrl);
    const params = new URLSearchParams();
    params.set('checkout[shipping_address][country]', 'JP');
    const map = [
      ['last_name', addr.last_name],
      ['first_name', addr.first_name],
      ['zip', addr.zip],
      ['province', addr.province_code || addr.province],
      ['city', addr.city],
      ['address1', addr.address1],
      ['address2', addr.address2],
      ['phone', addr.phone],
    ];
    for (const [key, val] of map) {
      const cleaned = String(val || '').trim();
      if (cleaned) params.set(`checkout[shipping_address][${key}]`, cleaned);
    }
    return `${base}?${params.toString()}`;
  }

  async function lookupZipCloud(zip) {
    const digits = String(zip || '').replace(/\D/g, '');
    if (digits.length !== 7 || typeof fetch !== 'function') return null;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    try {
      const res = await fetch(`https://zipcloud.ibsnet.co.jp/api/search?zipcode=${digits}`, {
        signal: controller.signal,
      });
      if (!res.ok) return null;
      const data = await res.json();
      const first = data?.results?.[0];
      if (!first) return null;
      const pref = matchPrefecture(first.address1 || '');
      return {
        province: pref ? pref.name : first.address1 || '',
        province_code: pref ? pref.code : '',
        city: first.address2 || '',
        town: first.address3 || '',
      };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  function readStoredAddress() {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function writeStoredAddress(addr) {
    try {
      if (!addr || countFilledFields(addr) === 0) {
        sessionStorage.removeItem(STORAGE_KEY);
      } else {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify(addr));
      }
    } catch {
      // Ignore private-mode storage restrictions
    }
  }

  function readFieldsFromWidget(widget) {
    const get = (field) => (widget.querySelector(`[data-addr-field="${field}"]`)?.value || '').trim();
    const provinceCode = get('province_code');
    return {
      last_name: get('last_name'),
      first_name: get('first_name'),
      zip: normalizeZip(get('zip')) || get('zip'),
      province_code: provinceCode,
      province: PREF_BY_CODE[provinceCode] || '',
      city: get('city'),
      address1: get('address1'),
      address2: get('address2'),
      phone: get('phone'),
    };
  }

  function syncAllWidgets(addr, sourceWidget) {
    const filled = countFilledFields(addr);
    writeStoredAddress(addr);
    document.querySelectorAll('[data-yarn-addr-paste]').forEach((widget) => {
      const badge = widget.querySelector('[data-addr-badge]');
      if (badge) badge.hidden = filled === 0;
      const resultsBox = widget.querySelector('[data-addr-results]');
      if (resultsBox && filled > 0) resultsBox.hidden = false;
      const clearBtn = widget.querySelector('[data-addr-clear]');
      if (clearBtn) clearBtn.hidden = filled === 0 && !(widget.querySelector('[data-addr-input]')?.value || '').trim();
      if (widget === sourceWidget) return;
      for (const field of ['last_name', 'first_name', 'zip', 'province_code', 'city', 'address1', 'address2', 'phone']) {
        const el = widget.querySelector(`[data-addr-field="${field}"]`);
        if (el) el.value = addr[field] || '';
      }
    });
  }

  function setStatus(widget, message) {
    const el = widget.querySelector('[data-addr-status]');
    if (!el) return;
    el.textContent = message || '';
    el.hidden = !message;
  }

  async function runParse(widget) {
    const input = widget.querySelector('[data-addr-input]');
    const raw = (input?.value || '').trim();
    if (!raw) {
      setStatus(widget, widget.dataset.msgEmpty || '');
      return;
    }

    const parsed = parseJapaneseAddress(raw);

    // Optional postal-code lookup only if prefecture or city is missing
    if (parsed.zip && (!parsed.province_code || !parsed.city)) {
      const looked = await lookupZipCloud(parsed.zip);
      if (looked) {
        if (!parsed.province_code && looked.province_code) {
          parsed.province_code = looked.province_code;
          parsed.province = looked.province;
        }
        if (!parsed.city && looked.city) {
          parsed.city = looked.city;
        }
        if (!parsed.address1 && looked.town) {
          parsed.address1 = looked.town;
        }
      }
    }

    for (const field of ['last_name', 'first_name', 'zip', 'province_code', 'city', 'address1', 'address2', 'phone']) {
      const el = widget.querySelector(`[data-addr-field="${field}"]`);
      if (el) el.value = parsed[field] || '';
    }

    const resultsBox = widget.querySelector('[data-addr-results]');
    if (resultsBox) resultsBox.hidden = false;

    const filled = countFilledFields(parsed);
    syncAllWidgets(parsed, widget);
    const tpl = filled > 0 ? (widget.dataset.msgReady || '') : (widget.dataset.msgNotFound || '');
    setStatus(widget, tpl.replace('{{ count }}', String(filled)));
  }

  function hydrateWidgets() {
    const stored = readStoredAddress();
    if (!stored || countFilledFields(stored) === 0) return;
    syncAllWidgets(stored, null);
  }

  function init() {
    if (window.__yarnAddressPasteInit) {
      hydrateWidgets();
      return;
    }
    window.__yarnAddressPasteInit = true;
    hydrateWidgets();

    // Re-hydrate badge/fields if Cart Drawer DOM is replaced via Section Rendering API
    if (typeof MutationObserver === 'function') {
      const drawer = document.querySelector('cart-drawer');
      if (drawer) {
        new MutationObserver(() => {
          const widget = drawer.querySelector('[data-yarn-addr-paste]');
          if (widget && !widget.dataset.addrHydrated) {
            widget.dataset.addrHydrated = '1';
            hydrateWidgets();
          }
        }).observe(drawer, { childList: true, subtree: true });
      }
    }

    // Auto-recognize on paste into textarea
    document.addEventListener('paste', (event) => {
      const input = event.target.closest?.('[data-addr-input]');
      if (!input) return;
      const widget = input.closest('[data-yarn-addr-paste]');
      if (!widget) return;
      setTimeout(() => runParse(widget), 20);
    });

    // Keep state synced when user edits any parsed field
    document.addEventListener('input', (event) => {
      const field = event.target.closest?.('[data-addr-field]');
      if (field) {
        const widget = field.closest('[data-yarn-addr-paste]');
        if (!widget) return;
        const addr = readFieldsFromWidget(widget);
        syncAllWidgets(addr, widget);
        return;
      }
      const input = event.target.closest?.('[data-addr-input]');
      if (input) {
        const widget = input.closest('[data-yarn-addr-paste]');
        const clearBtn = widget?.querySelector('[data-addr-clear]');
        if (clearBtn) clearBtn.hidden = !input.value.trim() && countFilledFields(readFieldsFromWidget(widget)) === 0;
      }
    });

    document.addEventListener('change', (event) => {
      const field = event.target.closest?.('[data-addr-field]');
      if (!field) return;
      const widget = field.closest('[data-yarn-addr-paste]');
      if (!widget) return;
      const addr = readFieldsFromWidget(widget);
      syncAllWidgets(addr, widget);
    });

    // Button clicks: Paste from clipboard, Recognize, Clear, and Checkout interception
    document.addEventListener('click', async (event) => {
      const pasteBtn = event.target.closest?.('[data-addr-paste-btn]');
      if (pasteBtn) {
        const widget = pasteBtn.closest('[data-yarn-addr-paste]');
        const input = widget?.querySelector('[data-addr-input]');
        if (!widget || !input) return;
        try {
          if (!navigator.clipboard?.readText) throw new Error('no-clipboard');
          const clip = await navigator.clipboard.readText();
          if (clip && clip.trim()) {
            input.value = clip.trim();
            await runParse(widget);
            return;
          }
          setStatus(widget, widget.dataset.msgEmpty || '');
        } catch {
          input.focus();
          setStatus(widget, widget.dataset.msgClipboardDenied || '');
        }
        return;
      }

      const parseBtn = event.target.closest?.('[data-addr-parse-btn]');
      if (parseBtn) {
        const widget = parseBtn.closest('[data-yarn-addr-paste]');
        if (widget) await runParse(widget);
        return;
      }

      const clearBtn = event.target.closest?.('[data-addr-clear]');
      if (clearBtn) {
        const widget = clearBtn.closest('[data-yarn-addr-paste]');
        if (!widget) return;
        const input = widget.querySelector('[data-addr-input]');
        if (input) input.value = '';
        widget.querySelectorAll('[data-addr-field]').forEach((el) => { el.value = ''; });
        const resultsBox = widget.querySelector('[data-addr-results]');
        if (resultsBox) resultsBox.hidden = true;
        setStatus(widget, '');
        syncAllWidgets({}, null);
        return;
      }

      // Intercept main Checkout button ONLY when user has prepared a prefill address
      const checkoutBtn = event.target.closest?.('#checkout, #CartDrawer-Checkout');
      if (!checkoutBtn || checkoutBtn.disabled) return;
      const stored = readStoredAddress();
      if (!stored || countFilledFields(stored) === 0) return;

      event.preventDefault();
      event.stopPropagation();

      // Sync cart note first if present on the page/drawer
      const container = checkoutBtn.closest('cart-drawer, #main-cart-footer') || document;
      const noteEl = container.querySelector('textarea[name="note"]');
      if (noteEl && noteEl.value.trim()) {
        try {
          const updateUrl = window.routes?.cart_update_url || '/cart/update';
          await fetch(`${updateUrl}.js`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({ note: noteEl.value }),
          });
        } catch {
          // Non-blocking: still proceed to checkout with prefilled address
        }
      }

      const targetUrl = buildCheckoutUrl(window.routes?.cart_url || '/cart', stored);
      window.location.assign(targetUrl);
    }, true);
  }

  return {
    PREFECTURES,
    toHalfWidth,
    normalizeZip,
    normalizePhone,
    splitName,
    parseJapaneseAddress,
    countFilledFields,
    getCheckoutPath,
    buildCheckoutUrl,
    init,
  };
});

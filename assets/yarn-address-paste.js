/* Japanese full-address paste parser & Shopify Checkout prefill (Scheme B).
 * Parses locally in the browser; only queries public zipcloud postal API when
 * a 7-digit JP postal code is present but prefecture/city is missing.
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
  const STORAGE_KEY = 'yarn_jp_addr_paste_v2';
  const ZIPCLOUD_EMPTY_TOWN = '以下に掲載がない場合';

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
    .flatMap(([code, name, aliases]) => aliases.map((alias) => ({
      code,
      name,
      alias,
      isLatin: /^[A-Za-z]+$/.test(alias),
      re: /^[A-Za-z]+$/.test(alias) ? new RegExp(`(?<![A-Za-z])${alias}(?![A-Za-z])`, 'i') : null,
    })))
    .sort((a, b) => b.alias.length - a.alias.length);

  const BUILDING_HINT_RE = /(マンション|ハイツ|コーポ|メゾン|レジデンス|アパート|ビル|タワー|ヒルズ|テラス|ハウス|コート|プラザ|パレス|ヴィラ|シャトー|ロイヤル|グランド|パーク|荘|棟|号室|\d+\s*(?:階|F|号)|^\d{2,4}[A-Za-z]?$)/i;
  const STREET_CONT_RE = /^\d+(?:-\d+)*(?:番地?|号)?$/;
  const STREET_DONE_RE = /(?:\d+-\d+|番地?|号)$/;
  const NON_NAME_CHAT_RE = /(?:谢谢|謝謝|麻烦|麻煩|发货|發貨|尽快|儘快|老板|老闆|请|請|感谢|感謝|注意|备注|備註|配送|快递|快遞|hello|thanks|thank|please|world|urgent|shipping)/i;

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

  function createSeqGuard() {
    let seq = 0;
    return {
      next() {
        seq += 1;
        return seq;
      },
      invalidate() {
        seq += 1;
        return seq;
      },
      isCurrent(token) {
        return token === seq;
      },
    };
  }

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
      // Glued 7-digit postal code directly preceding Japanese characters (e.g. "1500001東京都...")
      /(?<!\d)(\d{3})(\d{4})(?=[\u3040-\u30ff\u3400-\u9fff])/,
      /(?:^|[\s,，、])(\d{7})(?=$|[\s,，、])/,
    ];
    for (const re of patterns) {
      const m = text.match(re);
      if (m) {
        const zip = m[2] ? `${m[1]}-${m[2]}` : normalizeZip(m[1]);
        if (zip) {
          return {
            zip,
            rest: `${text.slice(0, m.index)} ${text.slice(m.index + m[0].length)}`,
          };
        }
      }
    }
    return { zip: '', rest: text };
  }

  function matchPrefecture(text) {
    for (const item of PREF_ALIASES) {
      if (item.isLatin) {
        const m = item.re.exec(text);
        if (m) return { code: item.code, name: item.name, alias: item.alias, index: m.index, length: m[0].length };
      } else {
        const idx = text.indexOf(item.alias);
        if (idx !== -1) return { code: item.code, name: item.name, alias: item.alias, index: idx, length: item.alias.length };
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
    if (/^[A-Za-z.-]+$/.test(s)) return { last_name: s, first_name: '' };
    if (s.length <= 1) return { last_name: s, first_name: '' };
    if (s.length === 2) return { last_name: s.slice(0, 1), first_name: s.slice(1) };

    for (const tri of JP_3CHAR_SURNAMES) {
      if (s === tri) return { last_name: tri, first_name: '' };
      if (s.startsWith(tri)) return { last_name: tri, first_name: s.slice(3) };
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
    if (/[,，、。!！?？;；:：/\\]/.test(t)) return false;
    if (NON_NAME_CHAT_RE.test(t)) return false;
    if (BUILDING_HINT_RE.test(t)) return false;
    if (/(?:都|道|府|県|县|市|区|郡|町|村|丁目|番地|号)$/.test(t)) return false;
    if (/^[\u3040-\u30ff\u3400-\u9fff]{2,6}(?:\s+[\u3040-\u30ff\u3400-\u9fff]{1,5})?$/.test(t)) return true;
    if (/^[A-Za-z]{2,20}(?:\s+[A-Za-z]{2,20}){1,2}$/.test(t)) return true;
    return false;
  }

  function extractCityAndRest(afterPref) {
    const trimmed = afterPref.trim().replace(/^[,，、\s]+/, '');
    // Non-greedy character class excluding administrative delimiters prevents over-matching:
    // e.g. 新宿区市谷加賀町 -> 新宿区, 姫路市市之郷 -> 姫路市, 大和郡山市北郡山町 -> 大和郡山市.
    const P = '[^\\s,，、市区町村\\d]';
    const cityPatterns = [
      new RegExp(`^((?:四日市|廿日市|野々市|${P}{1,6}?)市${P}{1,6}?区)`),
      /^((?:四日市|廿日市|野々市)市)/,
      new RegExp(`^(${P}{1,6}?市)`),
      new RegExp(`^(${P}{1,6}?区)`),
      new RegExp(`^(${P}{1,6}?郡${P}{1,6}?[町村])`),
      new RegExp(`^(${P}{1,6}?(?:町(?!目)|村))`),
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

    if (needName && text.includes(' ')) {
      const tokens = text.split(/\s+/).filter(Boolean);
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

    if (text.includes(' ')) {
      const tokens = text.split(/\s+/).filter(Boolean);
      if (tokens.length >= 2) {
        let splitAt = -1;
        for (let i = 1; i < tokens.length; i++) {
          const prev = tokens[i - 1];
          const curr = tokens[i];
          if (BUILDING_HINT_RE.test(curr)) {
            splitAt = i;
            break;
          }
          // Only split after a complete block/banchi (e.g. "1-2-3" or "3号"), NOT after "1丁目" followed by "2-3"
          if (STREET_DONE_RE.test(prev) && !STREET_CONT_RE.test(curr)) {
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

    let explicitName = '';
    const keptLines = [];
    for (const rawLine of normalized.split('\n')) {
      const line = rawLine.trim();
      if (!line) continue;

      const nameMatch = line.match(/^(?:收件人|收货人|姓名|名字|お名前|名前|氏名|宛名|Name)\s*[:：]\s*(.+)$/i);
      if (nameMatch) {
        const { phone, rest: r1 } = extractPhone(nameMatch[1]);
        if (phone && !result.phone) result.phone = phone;
        const { zip, rest: r2 } = extractZip(r1);
        if (zip && !result.zip) result.zip = zip;
        const candidate = r2.trim();
        if (candidate) explicitName = candidate;
        continue;
      }

      const stripped = line.replace(/^(?:收货地址|送货地址|详细地址|地址|住所|お届け先|ご住所|Address)\s*[:：]\s*/i, '').trim();
      if (stripped) keptLines.push(stripped);
    }

    let working = keptLines.join('\n');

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
    let extraBuildingLine = '';

    if (addrLineIndex !== -1) {
      const addrLine = lines[addrLineIndex];
      if (prefMatch) {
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

      for (let i = 0; i < lines.length; i++) {
        if (i === addrLineIndex) continue;
        const candidate = lines[i];
        // A line directly after the address line containing digits or building words is address2 (e.g. "サンシャイン201")
        if (i === addrLineIndex + 1 && (BUILDING_HINT_RE.test(candidate) || /\d/.test(candidate))) {
          extraBuildingLine = candidate;
        } else {
          otherLines.push(candidate);
        }
      }
    } else {
      otherLines.push(...lines);
    }

    if (addressBlock) {
      const { city, rest } = extractCityAndRest(addressBlock);
      result.city = city;
      const split = splitStreetAndBuilding(rest, !explicitName && otherLines.length === 0);
      result.address1 = split.address1;
      result.address2 = [split.address2, extraBuildingLine].filter(Boolean).join(' ');
      if (!explicitName && split.nameCandidate) {
        explicitName = split.nameCandidate;
      }
    }

    // Strict name detection: never blindly accept random text or building lines as a name
    if (!explicitName && otherLines.length > 0) {
      const nameLine = otherLines.find((l) => looksLikeName(l));
      if (nameLine) {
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

  // Require real Japanese location anchors so casual chat or foreign addresses never force country=JP
  function isValidJapaneseAddress(addr) {
    if (!addr) return false;
    const hasZip = Boolean(normalizeZip(addr.zip));
    const hasPref = Boolean(String(addr.province_code || '').trim());
    const hasCity = Boolean(String(addr.city || '').trim());
    const hasStreet = Boolean(String(addr.address1 || '').trim());
    const hasAnchor = hasZip || hasPref || hasCity;
    if (!hasAnchor) return false;
    if (hasStreet) return true;
    return hasZip && hasPref && hasCity;
  }

  function formatAddressSlip(addr) {
    if (!addr) return { line1: '', line2: '', line3: '', summary: '' };
    const prefName = String(addr.province || PREF_BY_CODE[addr.province_code] || '').trim();
    const zipText = normalizeZip(addr.zip) || String(addr.zip || '').trim();
    const city = String(addr.city || '').trim();
    const addr1 = String(addr.address1 || '').trim();
    const addr2 = String(addr.address2 || '').trim();
    const fullName = [addr.last_name, addr.first_name].map((s) => String(s || '').trim()).filter(Boolean).join(' ');
    const phone = String(addr.phone || '').trim();

    const region = [prefName, city].filter(Boolean).join(' ');
    const line1 = [zipText ? `〒${zipText}` : '', region].filter(Boolean).join('  ');
    const line2 = [addr1, addr2].filter(Boolean).join(' · ');
    const line3 = [fullName, phone].filter(Boolean).join(' · ');

    const placeRaw = [prefName, city, addr1].filter(Boolean).join('') || zipText;
    const placeShort = placeRaw.length > 14 ? `${placeRaw.slice(0, 12)}…` : placeRaw;
    const summary = [placeShort, fullName].filter(Boolean).join(' · ');

    return { line1, line2, line3, summary };
  }

  function getCheckoutPath(cartUrl) {
    const url = String(cartUrl || '/cart').trim();
    if (/\/cart\/?$/.test(url)) return url.replace(/\/cart\/?$/, '/checkout');
    return '/checkout';
  }

  function buildCheckoutUrl(cartUrl, addr) {
    const base = getCheckoutPath(cartUrl);
    if (!addr || !isValidJapaneseAddress(addr)) return base;
    const params = new URLSearchParams();
    // Bypass Shop Pay automatic redirect when the customer explicitly entered a Japanese shipping address.
    params.set('skip_shop_pay', 'true');
    params.set('checkout[shipping_address][country]', 'JP');
    const map = [
      ['last_name', addr.last_name],
      ['first_name', addr.first_name],
      ['zip', normalizeZip(addr.zip) || addr.zip],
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
      const rawTown = String(first.address3 || '').trim();
      const town = rawTown === ZIPCLOUD_EMPTY_TOWN ? '' : rawTown;
      return {
        province: pref ? pref.name : first.address1 || '',
        province_code: pref ? pref.code : '',
        city: first.address2 || '',
        town,
      };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  let cachedCartToken = '';

  async function resolveCartToken(force = false) {
    if (cachedCartToken && !force) return cachedCartToken;
    if (typeof fetch !== 'function') return cachedCartToken;
    try {
      const res = await fetch('/cart.js', { headers: { Accept: 'application/json' }, cache: 'no-store' });
      if (!res.ok) return cachedCartToken;
      const cart = await res.json();
      if (!cart || Number(cart.item_count) === 0 || !cart.token) {
        cachedCartToken = '';
        clearStoredAddress();
        return '';
      }
      cachedCartToken = String(cart.token);
      return cachedCartToken;
    } catch {
      return cachedCartToken;
    }
  }

  function clearStoredAddress() {
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore private-mode storage restrictions
    }
  }

  function readStoredAddress(currentToken) {
    if (!currentToken) return null;
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.address) {
        clearStoredAddress();
        return null;
      }
      // Invalidate automatically whenever Shopify starts a new cart (e.g. after checkout completion)
      if (parsed.token !== currentToken) {
        clearStoredAddress();
        return null;
      }
      if (!isValidJapaneseAddress(parsed.address)) {
        clearStoredAddress();
        return null;
      }
      return parsed.address;
    } catch {
      return null;
    }
  }

  function writeStoredAddress(addr, token) {
    try {
      if (!token || !addr || !isValidJapaneseAddress(addr)) {
        sessionStorage.removeItem(STORAGE_KEY);
      } else {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ token, address: addr }));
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

  function getWidgetGuard(widget) {
    if (!widget.__addrSeqGuard) {
      widget.__addrSeqGuard = createSeqGuard();
    }
    return widget.__addrSeqGuard;
  }

  function defaultCollapsedState(widget) {
    return widget.dataset.hasSavedAddr === '1' ? 'saved' : 'collapsed';
  }

  function isIOSDevice() {
    if (typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent || '';
    return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1);
  }

  function applyWidgetState(widget, state, addr) {
    const valid = isValidJapaneseAddress(addr);
    widget.dataset.addrState = state;

    const iosNote = widget.querySelector('[data-addr-ios-note]');
    if (iosNote) iosNote.hidden = state !== 'empty' || !isIOSDevice();

    const savedView = widget.querySelector('[data-addr-saved-view]');
    if (savedView) savedView.hidden = state !== 'saved';

    const collapsedView = widget.querySelector('[data-addr-collapsed-view]');
    if (collapsedView) collapsedView.hidden = state !== 'collapsed';

    const expandBtn = widget.querySelector('[data-addr-expand]');
    if (expandBtn) expandBtn.setAttribute('aria-expanded', state === 'collapsed' ? 'false' : 'true');

    const mainView = widget.querySelector('[data-addr-main-view]');
    if (mainView) mainView.hidden = state === 'saved' || state === 'collapsed';

    const isReadyOrEdit = state === 'ready' || state === 'edit';
    const titleEmpty = widget.querySelector('[data-addr-title-empty]');
    const subEmpty = widget.querySelector('[data-addr-sub-empty]');
    const titleReady = widget.querySelector('[data-addr-title-ready]');
    const subReady = widget.querySelector('[data-addr-sub-ready]');
    if (titleEmpty) titleEmpty.hidden = isReadyOrEdit;
    if (subEmpty) subEmpty.hidden = isReadyOrEdit;
    if (titleReady) titleReady.hidden = !isReadyOrEdit;
    if (subReady) subReady.hidden = !isReadyOrEdit;

    const pasteView = widget.querySelector('[data-addr-paste-view]');
    if (pasteView) pasteView.hidden = isReadyOrEdit;

    const slipBox = widget.querySelector('[data-addr-slip]');
    if (slipBox) slipBox.hidden = state !== 'ready';

    const resultsBox = widget.querySelector('[data-addr-results]');
    if (resultsBox) resultsBox.hidden = state !== 'edit';

    const caveat = widget.querySelector('[data-addr-caveat]');
    if (caveat) caveat.hidden = !isReadyOrEdit;

    if (valid) {
      const slip = formatAddressSlip(addr);
      const pill = widget.querySelector('[data-addr-count-pill]');
      if (pill) {
        pill.textContent = (widget.dataset.msgCount || '[count]').replace('[count]', String(countFilledFields(addr)));
      }
      const l1 = widget.querySelector('[data-addr-line1]');
      const l2 = widget.querySelector('[data-addr-line2]');
      const l3 = widget.querySelector('[data-addr-line3]');
      if (l1) l1.textContent = slip.line1;
      if (l2) {
        l2.textContent = slip.line2;
        l2.hidden = !slip.line2;
      }
      if (l3) {
        l3.textContent = slip.line3;
        l3.hidden = !slip.line3;
      }
    }
  }

  function updateLinkages(addr) {
    const valid = isValidJapaneseAddress(addr);
    const summary = valid ? formatAddressSlip(addr).summary : '';
    document.querySelectorAll('[data-yarn-addr-linkage]').forEach((el) => {
      if (!valid || !summary) {
        el.hidden = true;
        return;
      }
      const textEl = el.querySelector('[data-addr-linkage-text]') || el;
      textEl.textContent = (el.dataset.tpl || '[summary]').replace('[summary]', summary);
      el.hidden = false;
    });
  }

  function syncAllWidgets(addr, sourceWidget, token, options = {}) {
    const activeToken = token !== undefined ? token : cachedCartToken;
    const valid = isValidJapaneseAddress(addr);
    writeStoredAddress(valid ? addr : null, activeToken);
    updateLinkages(valid ? addr : null);

    document.querySelectorAll('[data-yarn-addr-paste]').forEach((widget) => {
      if (widget !== sourceWidget || !options.keepFields) {
        for (const field of ['last_name', 'first_name', 'zip', 'province_code', 'city', 'address1', 'address2', 'phone']) {
          const el = widget.querySelector(`[data-addr-field="${field}"]`);
          if (el) el.value = addr?.[field] || '';
        }
      }

      const currentState = widget.dataset.addrState || defaultCollapsedState(widget);
      let nextState = currentState;
      if (widget === sourceWidget && options.nextState) {
        nextState = options.nextState;
      } else if (valid) {
        nextState = currentState === 'edit' ? 'edit' : 'ready';
      } else if (widget === sourceWidget && currentState === 'edit') {
        nextState = 'edit';
      } else {
        nextState = defaultCollapsedState(widget);
      }

      applyWidgetState(widget, nextState, valid ? addr : null);
    });
  }

  function setStatus(widget, message) {
    const el = widget.querySelector('[data-addr-status]');
    if (!el) return;
    el.textContent = message || '';
  }

  async function runParse(widget) {
    const input = widget.querySelector('[data-addr-input]');
    const raw = (input?.value || '').trim();
    const guard = getWidgetGuard(widget);
    if (!raw) {
      guard.invalidate();
      setStatus(widget, widget.dataset.msgEmpty || '');
      return;
    }

    const seq = guard.next();
    const parsed = parseJapaneseAddress(raw);

    const tokenPromise = resolveCartToken();

    if (parsed.zip && (!parsed.province_code || !parsed.city)) {
      const looked = await lookupZipCloud(parsed.zip);
      if (!guard.isCurrent(seq)) return;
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

    const token = await tokenPromise;
    if (!guard.isCurrent(seq)) return;

    const valid = isValidJapaneseAddress(parsed);
    if (valid) {
      setStatus(widget, '');
      syncAllWidgets(parsed, widget, token, { nextState: 'ready' });
    } else {
      syncAllWidgets({}, widget, token, { nextState: 'edit' });
      setStatus(widget, widget.dataset.msgNotFound || '');
    }
  }

  function hasRawStoredEntry() {
    try {
      return Boolean(sessionStorage.getItem(STORAGE_KEY));
    } catch {
      return false;
    }
  }

  async function hydrateWidgets(forceTokenCheck = true) {
    const widgets = document.querySelectorAll('[data-yarn-addr-paste]');
    if (!widgets.length) {
      const isEmptyCart = Boolean(document.querySelector('cart-drawer.is-empty, cart-items.is-empty'));
      if (isEmptyCart) {
        cachedCartToken = '';
        clearStoredAddress();
        updateLinkages(null);
      }
      return;
    }
    widgets.forEach((w) => { w.dataset.addrHydrated = '1'; });
    if (!hasRawStoredEntry()) {
      updateLinkages(null);
      widgets.forEach((w) => {
        applyWidgetState(w, defaultCollapsedState(w), null);
      });
      return;
    }
    // Synchronously apply cached-token address in the same frame to prevent empty -> ready CLS flash after cart updates.
    if (cachedCartToken) {
      const fastStored = readStoredAddress(cachedCartToken);
      if (fastStored) syncAllWidgets(fastStored, null, cachedCartToken);
    }
    const token = await resolveCartToken(forceTokenCheck);
    const stored = readStoredAddress(token);
    if (!stored) {
      updateLinkages(null);
      widgets.forEach((w) => {
        applyWidgetState(w, defaultCollapsedState(w), null);
      });
      return;
    }
    syncAllWidgets(stored, null, token);
  }

  function restorePendingCheckoutButtons() {
    document.querySelectorAll('[data-addr-pending="1"]').forEach((btn) => {
      delete btn.dataset.addrPending;
      btn.disabled = false;
      btn.removeAttribute('aria-busy');
    });
  }

  function init() {
    if (window.__yarnAddressPasteInit) {
      hydrateWidgets();
      return;
    }
    window.__yarnAddressPasteInit = true;
    hydrateWidgets();

    // Restore checkout button & re-sync cart token if user navigates back from Checkout via bfcache (iOS swipe-back / Firefox)
    window.addEventListener('pageshow', (event) => {
      restorePendingCheckoutButtons();
      if (event.persisted) hydrateWidgets(true);
    });
    window.addEventListener('pagehide', restorePendingCheckoutButtons);

    if (typeof MutationObserver === 'function') {
      const observeHost = (host) => {
        if (!host) return;
        new MutationObserver(() => {
          if (host.classList.contains('is-empty')) {
            clearStoredAddress();
            updateLinkages(null);
            return;
          }
          const widget = host.querySelector('[data-yarn-addr-paste]');
          if (widget && !widget.dataset.addrHydrated) {
            widget.dataset.addrHydrated = '1';
            hydrateWidgets(false);
          }
        }).observe(host, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
      };
      observeHost(document.querySelector('cart-drawer'));
      observeHost(document.querySelector('#main-cart-items'));
    }

    const keepFocusedAddrInputVisible = (el) => {
      if (!el || typeof el.scrollIntoView !== 'function') return;
      if (!el.closest?.('cart-drawer-items [data-yarn-addr-paste]')) return;
      const scroll = () => {
        if (document.activeElement !== el) return;
        const shrunkLayout = typeof window !== 'undefined' && window.innerHeight <= 500;
        const opts = shrunkLayout ? { block: 'center', behavior: 'instant' } : { block: 'nearest' };
        try {
          el.scrollIntoView(opts);
        } catch {
          el.scrollIntoView({ block: 'nearest' });
        }
      };
      if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
        window.requestAnimationFrame(scroll);
      } else {
        scroll();
      }
    };

    if (typeof window !== 'undefined' && window.visualViewport) {
      window.visualViewport.addEventListener(
        'resize',
        () => {
          keepFocusedAddrInputVisible(document.activeElement);
        },
        { passive: true }
      );
    }

    document.addEventListener('focusin', (event) => {
      const field = event.target?.closest?.('[data-addr-input], [data-addr-field]');
      if (!field) return;
      if (typeof window !== 'undefined' && window.innerHeight <= 500) {
        keepFocusedAddrInputVisible(field);
      }
    });

    document.addEventListener('paste', (event) => {
      const input = event.target.closest?.('[data-addr-input]');
      if (!input) return;
      const widget = input.closest('[data-yarn-addr-paste]');
      if (!widget) return;
      setTimeout(() => runParse(widget), 20);
    });

    document.addEventListener('focusout', (event) => {
      const input = event.target.closest?.('[data-addr-input]');
      if (!input) return;
      const widget = input.closest('[data-yarn-addr-paste]');
      if (!widget || widget.dataset.addrState !== 'empty') return;
      if (event.relatedTarget?.closest?.('[data-addr-paste-btn], [data-addr-use-saved], [data-addr-collapse], [data-addr-clear]')) return;
      if (input.value.trim()) {
        runParse(widget);
      }
    });

    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229) return;
      const field = event.target.closest?.('[data-addr-field]');
      if (!field) return;
      event.preventDefault();
      const widget = field.closest('[data-yarn-addr-paste]');
      if (!widget) return;
      const addr = readFieldsFromWidget(widget);
      if (isValidJapaneseAddress(addr)) {
        setStatus(widget, '');
        resolveCartToken().then((token) => syncAllWidgets(addr, widget, token, { nextState: 'ready', keepFields: true }));
      }
    });

    const syncEditedField = (field) => {
      const widget = field.closest('[data-yarn-addr-paste]');
      if (!widget) return;
      getWidgetGuard(widget).invalidate();
      const addr = readFieldsFromWidget(widget);
      resolveCartToken().then((token) => syncAllWidgets(addr, widget, token, { keepFields: true }));
    };

    document.addEventListener('input', (event) => {
      if (event.isComposing) return;
      const field = event.target.closest?.('[data-addr-field]');
      if (field) syncEditedField(field);
    });

    document.addEventListener('compositionend', (event) => {
      const field = event.target.closest?.('[data-addr-field]');
      if (field) syncEditedField(field);
    });

    document.addEventListener('change', (event) => {
      const field = event.target.closest?.('[data-addr-field]');
      if (!field) return;
      const widget = field.closest('[data-yarn-addr-paste]');
      if (!widget) return;
      getWidgetGuard(widget).invalidate();
      const addr = readFieldsFromWidget(widget);
      resolveCartToken().then((token) => syncAllWidgets(addr, widget, token, { keepFields: true }));
    });

    document.addEventListener('click', async (event) => {
      const linkageBtn = event.target.closest?.('[data-yarn-addr-linkage]');
      if (linkageBtn) {
        const targetPlacement = linkageBtn.dataset.yarnAddrLinkage;
        const widget = document.querySelector(`[data-yarn-addr-paste="${targetPlacement}"]`);
        if (widget && typeof widget.scrollIntoView === 'function') {
          widget.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        return;
      }

      const isCoarsePointer = () =>
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(pointer: coarse)').matches;

      const expandBtn = event.target.closest?.('[data-addr-expand]');
      if (expandBtn) {
        const widget = expandBtn.closest('[data-yarn-addr-paste]');
        if (!widget) return;
        setStatus(widget, '');
        applyWidgetState(widget, 'empty', null);
        if (isCoarsePointer()) {
          // On touch devices, expanding reveals the card & one-tap clipboard paste button without forcibly opening the iOS keyboard (which jumps fixed drawers).
          if (typeof widget.scrollIntoView === 'function') {
            widget.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          }
        } else {
          const input = widget.querySelector('[data-addr-input]');
          if (input) input.focus({ preventScroll: true });
        }
        return;
      }

      const collapseBtn = event.target.closest?.('[data-addr-collapse]');
      if (collapseBtn) {
        const widget = collapseBtn.closest('[data-yarn-addr-paste]');
        if (!widget) return;
        getWidgetGuard(widget).invalidate();
        const input = widget.querySelector('[data-addr-input]');
        if (input) input.value = '';
        setStatus(widget, '');
        syncAllWidgets({}, widget, cachedCartToken, { nextState: defaultCollapsedState(widget) });
        return;
      }

      const useOtherBtn = event.target.closest?.('[data-addr-use-other]');
      if (useOtherBtn) {
        const widget = useOtherBtn.closest('[data-yarn-addr-paste]');
        if (!widget) return;
        setStatus(widget, '');
        applyWidgetState(widget, 'empty', null);
        if (isCoarsePointer()) {
          if (typeof widget.scrollIntoView === 'function') {
            widget.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          }
        } else {
          const input = widget.querySelector('[data-addr-input]');
          if (input) input.focus({ preventScroll: true });
        }
        return;
      }

      const useSavedBtn = event.target.closest?.('[data-addr-use-saved]');
      if (useSavedBtn) {
        const widget = useSavedBtn.closest('[data-yarn-addr-paste]');
        if (!widget) return;
        getWidgetGuard(widget).invalidate();
        const input = widget.querySelector('[data-addr-input]');
        if (input) input.value = '';
        setStatus(widget, '');
        syncAllWidgets({}, widget, cachedCartToken, { nextState: 'saved' });
        return;
      }

      const editBtn = event.target.closest?.('[data-addr-edit-btn]');
      if (editBtn) {
        const widget = editBtn.closest('[data-yarn-addr-paste]');
        if (!widget) return;
        setStatus(widget, '');
        applyWidgetState(widget, 'edit', readFieldsFromWidget(widget));
        const firstInput = widget.querySelector('[data-addr-field="last_name"]');
        if (firstInput) firstInput.focus();
        return;
      }

      const doneBtn = event.target.closest?.('[data-addr-done-btn]');
      if (doneBtn) {
        const widget = doneBtn.closest('[data-yarn-addr-paste]');
        if (!widget) return;
        const addr = readFieldsFromWidget(widget);
        if (isValidJapaneseAddress(addr)) {
          setStatus(widget, '');
          const token = await resolveCartToken();
          syncAllWidgets(addr, widget, token, { nextState: 'ready', keepFields: true });
        } else {
          setStatus(widget, widget.dataset.msgNotFound || '');
        }
        return;
      }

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
          if (!isCoarsePointer()) input.focus({ preventScroll: true });
          setStatus(widget, widget.dataset.msgClipboardDenied || '');
        }
        return;
      }

      const clearBtn = event.target.closest?.('[data-addr-clear]');
      if (clearBtn) {
        const widget = clearBtn.closest('[data-yarn-addr-paste]');
        if (!widget) return;
        getWidgetGuard(widget).invalidate();
        const input = widget.querySelector('[data-addr-input]');
        if (input) input.value = '';
        setStatus(widget, '');
        syncAllWidgets({}, widget, cachedCartToken, { nextState: 'empty' });
        if (isCoarsePointer()) {
          if (typeof widget.scrollIntoView === 'function') {
            widget.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          }
        } else if (input) {
          input.focus({ preventScroll: true });
        }
        return;
      }

      // Intercept main Checkout button ONLY when a valid, cart-token-matched JP address is ready
      const checkoutBtn = event.target.closest?.('#checkout, #CartDrawer-Checkout');
      if (!checkoutBtn || checkoutBtn.disabled) return;
      if (!cachedCartToken && !hasRawStoredEntry()) return;
      const container = checkoutBtn.closest('cart-drawer, #main-cart-footer') || document;
      let stored = cachedCartToken ? readStoredAddress(cachedCartToken) : null;
      if (!stored && !hasRawStoredEntry()) return;

      event.preventDefault();
      event.stopPropagation();
      checkoutBtn.dataset.addrPending = '1';
      checkoutBtn.disabled = true;
      checkoutBtn.setAttribute('aria-busy', 'true');

      try {
        if (!stored) {
          const token = await resolveCartToken(false);
          stored = readStoredAddress(token);
          if (!stored) {
            throw new Error('no-valid-stored-address');
          }
        }
        // Flush pending debounced quantity updates (keyed by line key to avoid row shift) and cart note before redirect
        const form = checkoutBtn.form;
        const payload = {};
        if (form) {
          const qtyInputs = Array.from(form.querySelectorAll('input[name="updates[]"]'));
          if (qtyInputs.length > 0) {
            const allKeyed = qtyInputs.every((el) => Boolean(el.dataset.quantityLineKey));
            if (allKeyed) {
              payload.updates = Object.fromEntries(
                qtyInputs.map((el) => [el.dataset.quantityLineKey, Math.max(0, parseInt(el.value, 10) || 0)])
              );
            } else {
              payload.updates = qtyInputs.map((el) => Math.max(0, parseInt(el.value, 10) || 0));
            }
          }
        }
        const noteEl = container.querySelector('textarea[name="note"]');
        if (noteEl) {
          payload.note = noteEl.value;
        }
        if (payload.updates || 'note' in payload) {
          const updateUrl = window.routes?.cart_update_url || '/cart/update';
          const res = await fetch(`${updateUrl}.js`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify(payload),
          });
          if (!res.ok) throw new Error('cart-update-rejected');
        }

        // Keep button pending during navigation; pageshow/pagehide restores it on bfcache return.
        const targetUrl = buildCheckoutUrl(window.routes?.cart_url || '/cart', stored);
        window.location.assign(targetUrl);
      } catch {
        // Fallback: re-enable button and submit via requestSubmit(checkoutBtn) so name="checkout" reaches Checkout
        delete checkoutBtn.dataset.addrPending;
        checkoutBtn.disabled = false;
        checkoutBtn.removeAttribute('aria-busy');
        if (checkoutBtn.form) {
          if (typeof checkoutBtn.form.requestSubmit === 'function') {
            checkoutBtn.form.requestSubmit(checkoutBtn);
          } else {
            checkoutBtn.form.submit();
          }
        }
      }
    }, true);
  }

  return {
    PREFECTURES,
    createSeqGuard,
    toHalfWidth,
    normalizeZip,
    normalizePhone,
    splitName,
    parseJapaneseAddress,
    countFilledFields,
    isValidJapaneseAddress,
    formatAddressSlip,
    getCheckoutPath,
    buildCheckoutUrl,
    init,
  };
});

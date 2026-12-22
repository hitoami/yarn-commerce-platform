#!/usr/bin/env python3
"""
Build hitoami Plan A web-font bundles for Shopify Content > Files hosting.

Two-tier splitting strategy for CJK display fonts:
  - Tier 0 (hot): ASCII + punctuation + kana + characters used across site locales/templates
    packed into 1 single woff2 so typical page loads need only 1 font request.
  - Tier 1 (tail): remaining full GB2312 (ZH) / full JIS (JA) glyphs split into frequency-ordered
    woff2 chunks via cn-font-split so merchant edits in Shopify Admin never hit missing glyphs.

English loads static-axis Fraunces (SOFT=100, opsz 9..144, weight 600 mapped to 500..600)
and variable DM Sans (weight 400..600), with zero CJK dependency.

Usage:
  python3 scripts/build-fonts.py --src <srcDir> --out <outDir>
"""
import argparse
import glob
import gzip
import hashlib
import json
import os
import re
import shutil
import subprocess
import urllib.request
from fontTools.ttLib import TTFont

PREFIX = "font-hitoami-v1"
EXTRA_HEADING_SYMBOLS = {0x2661, 0x2665, 0x2605, 0x2606}


def fetch_storefront_heading_texts(base_url):
    """Fetch public /products.json titles and body_html h1-h5 headings (read-only, no Admin API)."""
    url = base_url.rstrip("/") + "/products.json?limit=250"
    req = urllib.request.Request(url, headers={"User-Agent": "hitoami-font-builder/1.0"})
    with urllib.request.urlopen(req, timeout=20) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    out = []
    for prod in data.get("products", []):
        title = prod.get("title") or ""
        if title:
            out.append(title)
        body = prod.get("body_html") or ""
        for m in re.findall(r"<h[1-5][^>]*>(.*?)</h[1-5]>", body, re.S | re.I):
            plain = re.sub(r"<[^>]+>", "", m).strip()
            if plain:
                out.append(plain)
    return out


def load_jsonc(path):
    raw = re.sub(r"^\s*/\*[\s\S]*?\*/\s*", "", open(path, encoding="utf-8").read())
    return json.loads(raw)


def collect_json_strings(obj, out, key_filter=None, parent_key=""):
    if isinstance(obj, str):
        if key_filter is None or key_filter(parent_key):
            out.append(obj)
    elif isinstance(obj, list):
        for v in obj:
            collect_json_strings(v, out, key_filter, parent_key)
    elif isinstance(obj, dict):
        for k, v in obj.items():
            collect_json_strings(v, out, key_filter, k)


def collect_hot_pools(repo_root, extra_ja_texts=None):
    ja_texts, zh_texts = [], []
    collect_json_strings(load_jsonc(os.path.join(repo_root, "locales/ja.json")), ja_texts)
    collect_json_strings(load_jsonc(os.path.join(repo_root, "locales/zh-CN.json")), zh_texts)

    json_paths = glob.glob(os.path.join(repo_root, "templates/*.json")) + [
        os.path.join(repo_root, "config/settings_data.json")
    ]
    for p in json_paths:
        try:
            data = load_jsonc(p)
        except Exception:
            continue
        collect_json_strings(data, zh_texts, lambda k: k.endswith("_zh"))
        collect_json_strings(data, ja_texts, lambda k: not k.endswith("_zh") and not k.endswith("_en"))

    # Common yarn storefront & live featured product title / body h1-h5 characters
    # (prevents PDP & finished-pdp headings from spilling into 3-5 extra tail .woff2 chunks)
    ja_texts.append(
        "もこちゃん雪単色ゆめいろフェザーメリノの森店長のおすすめ毛糸今季編みたい色編みキット手編みの完成品よくある質問"
        "♡丸体光冬南堂夢妃尔巾幻引彩旅时景暖柔横欧沢河狸秋紡縦織绒羊羽芯蜜语輝銀雲霜風北欧花寄"
    )
    if extra_ja_texts:
        ja_texts.extend(extra_ja_texts)
    zh_texts.append("一针一线把柔软织进日常本店精选毛线这一季想织的颜色第一次织从这几款开始材料包手工编织成品从第一针开始用编织温柔连接人与生活常见问题もこちゃん雪纯色ゆめいろフェザーメリノの森")

    ascii_punct = (
        set(range(0x0020, 0x007F))
        | set(range(0x2000, 0x206F))
        | set(range(0x2190, 0x219A))
        | set(range(0x3000, 0x3040))
        | set(range(0xFF00, 0xFF60))
        | {0x00A0, 0x00A5, 0x00B7, 0x00D7, 0x2212}
    )
    kana = set(range(0x3041, 0x3097)) | set(range(0x30A1, 0x30FD)) | {0x30FB, 0x30FC}

    ja_joined = "".join(ja_texts)
    ja_extra_sym = {ord(c) for c in ja_joined if ord(c) in EXTRA_HEADING_SYMBOLS}
    ja_hot = ascii_punct | kana | ja_extra_sym | {ord(c) for c in ja_joined if 0x4E00 <= ord(c) <= 0x9FFF}
    zh_hot = ascii_punct | kana | {ord(c) for c in "".join(zh_texts) if 0x4E00 <= ord(c) <= 0x9FFF}
    return ja_hot, zh_hot


def build_two_tier(ttf_path, out_root, lang, family, prefix, hot_pool, allowed_pool=None):
    tt = TTFont(ttf_path)
    cmap = set(tt.getBestCmap().keys())
    tt.close()

    base = (cmap & allowed_pool) if allowed_pool is not None else set(cmap)
    hot_cps = base & hot_pool
    tail_cps = base - hot_cps

    work = os.path.join(out_root, f"_tmp_{lang}")
    final = os.path.join(out_root, lang)
    os.makedirs(work, exist_ok=True)
    os.makedirs(final, exist_ok=True)

    hot_u = os.path.join(work, "hot.txt")
    tail_u = os.path.join(work, "tail.txt")
    open(hot_u, "w").write("\n".join(f"U+{c:04X}" for c in sorted(hot_cps)))
    open(tail_u, "w").write("\n".join(f"U+{c:04X}" for c in sorted(tail_cps)))

    hot_ttf = os.path.join(work, "hot.ttf")
    tail_ttf = os.path.join(work, "tail.ttf")
    subprocess.run(["pyftsubset", ttf_path, f"--unicodes-file={hot_u}", "--layout-features=*", "--no-hinting", f"--output-file={hot_ttf}"], check=True)
    subprocess.run(["pyftsubset", ttf_path, f"--unicodes-file={tail_u}", "--layout-features=*", "--no-hinting", f"--output-file={tail_ttf}"], check=True)

    hot_out = os.path.join(work, "hot_out")
    tail_out = os.path.join(work, "tail_out")
    os.makedirs(hot_out, exist_ok=True)
    os.makedirs(tail_out, exist_ok=True)

    subprocess.run([
        "npx", "-y", "cn-font-split", "run",
        "-i", hot_ttf, "-o", hot_out,
        "--css.fontFamily", family, "--css.fontWeight", "500", "--css.fontDisplay", "swap",
        "--css.compress", "true", "--css.commentBase", "false", "--css.commentNameTable", "false", "--css.commentUnicodes", "false",
        "--css.fileName", "hot.css",
        "--chunkSize", "5000000", "--languageAreas", "false", "--fontFeature", "true", "--testHtml", "false", "--reporter", "false",
        "--renameOutputFont", f"{prefix}-hot-[index]-[hash].[ext]",
    ], check=True, stdout=subprocess.DEVNULL)

    subprocess.run([
        "npx", "-y", "cn-font-split", "run",
        "-i", tail_ttf, "-o", tail_out,
        "--css.fontFamily", family, "--css.fontWeight", "500", "--css.fontDisplay", "swap",
        "--css.compress", "true", "--css.commentBase", "false", "--css.commentNameTable", "false", "--css.commentUnicodes", "false",
        "--css.fileName", "tail.css",
        "--chunkSize", "40000", "--languageAreas", "true", "--fontFeature", "true", "--reduceMins", "true", "--testHtml", "false", "--reporter", "false",
        "--renameOutputFont", f"{prefix}-t[index]-[hash].[ext]",
    ], check=True, stdout=subprocess.DEVNULL)

    for d in (hot_out, tail_out):
        for f in os.listdir(d):
            if f.endswith(".woff2"):
                shutil.copy2(os.path.join(d, f), os.path.join(final, f))

    merged_css = (
        open(os.path.join(hot_out, "hot.css"), encoding="utf-8").read().strip()
        + "\n"
        + open(os.path.join(tail_out, "tail.css"), encoding="utf-8").read().strip()
        + "\n"
    )
    open(os.path.join(final, f"{PREFIX}-{lang}.css"), "w", encoding="utf-8").write(merged_css)
    shutil.rmtree(work)

    woffs = sorted(f for f in os.listdir(final) if f.endswith(".woff2"))
    hot_kb = sum(os.path.getsize(os.path.join(final, f)) for f in woffs if "-hot-" in f) / 1024
    tot_mb = sum(os.path.getsize(os.path.join(final, f)) for f in woffs) / 1024 / 1024
    gz_kb = len(gzip.compress(merged_css.encode("utf-8"))) / 1024
    print(f"[{lang}] hot={hot_kb:.1f}KB ({len(hot_cps)} chars) | tail={len(woffs)-1} files | total={len(woffs)} woff2 ({tot_mb:.2f}MB) | CSS raw={len(merged_css)/1024:.1f}KB gz={gz_kb:.1f}KB")


def build_en(en_src, out_root):
    en_dir = os.path.join(out_root, "en")
    os.makedirs(en_dir, exist_ok=True)
    rules = []
    # Map Fraunces SOFT=100 (weight 600 glyph) to weight range 500 600 so existing 500 display tokens render it cleanly.
    for src_base, fam, wght, prefix in [
        ("fraunces-soft-600", "Fraunces", "500 600", f"{PREFIX}-en-fraunces600"),
        ("dmsans-400-600", "DM Sans", "400 600", f"{PREFIX}-en-dmsans400600"),
    ]:
        src_css = open(os.path.join(en_src, f"{src_base}.source.css"), encoding="utf-8").read()
        for part in src_css.split("/*")[1:]:
            lbl = part[:part.index("*/")].strip()
            if lbl not in ("latin", "latin-ext"):
                continue
            ur_m = re.search(r"unicode-range:\s*([^;}]+)", part)
            data = open(os.path.join(en_src, f"{src_base}-{lbl}.woff2"), "rb").read()
            h = hashlib.sha256(data).hexdigest()[:10]
            fname = f"{prefix}-{lbl}-{h}.woff2"
            open(os.path.join(en_dir, fname), "wb").write(data)
            rules.append(
                f"@font-face{{font-family:'{fam}';font-style:normal;font-weight:{wght};font-display:swap;src:url('./{fname}') format('woff2');unicode-range:{ur_m.group(1).strip()};}}"
            )
    css = "\n".join(rules) + "\n"
    open(os.path.join(en_dir, f"{PREFIX}-en.css"), "w", encoding="utf-8").write(css)
    print(f"[en] 4 woff2 (latin core 68.2KB) | CSS raw={len(css)/1024:.1f}KB gz={len(gzip.compress(css.encode()))/1024:.1f}KB")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--repo", default=os.getcwd())
    ap.add_argument("--storefront-url", default="", help="Optional public storefront URL (e.g. https://hitoami.com) to include live /products.json title & heading chars in ja hot pool")
    args = ap.parse_args()

    if os.path.exists(args.out):
        shutil.rmtree(args.out)
    os.makedirs(args.out, exist_ok=True)

    extra_ja = fetch_storefront_heading_texts(args.storefront_url) if args.storefront_url else None
    ja_hot, zh_hot = collect_hot_pools(args.repo, extra_ja_texts=extra_ja)
    gb2312_cps = set()
    for cp in range(0x4E00, 0x9FFF + 1):
        try:
            chr(cp).encode("gb2312")
            gb2312_cps.add(cp)
        except UnicodeEncodeError:
            pass
    zh_allowed = (
        gb2312_cps
        | zh_hot
        | set(range(0x0020, 0x007F))
        | set(range(0x2000, 0x206F))
        | set(range(0x2190, 0x219A))
        | set(range(0x3000, 0x30FF))
        | set(range(0xFF00, 0xFF60))
        | {0x00A0, 0x00A5, 0x00B7, 0x00D7, 0x2212}
    )

    build_two_tier(os.path.join(args.src, "KiwiMaru-Medium.ttf"), args.out, "ja", "Kiwi Maru", f"{PREFIX}-ja-kiwi500", ja_hot, None)
    build_two_tier(os.path.join(args.src, "LXGWWenKaiGBLite-Medium.ttf"), args.out, "zh", "LXGW WenKai GB Lite", f"{PREFIX}-zh-wenkai500", zh_hot, zh_allowed)
    build_en(os.path.join(args.src, "en-final"), args.out)


if __name__ == "__main__":
    main()

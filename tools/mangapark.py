"""立川まんがぱーくの蔵書検索の結果から、作品の一覧（data/mangapark.json）を作る。1回作れば足りる。

出典：立川まんがぱーく 蔵書検索 https://mangapark.jp/mangasearch/main/search.php
      （robots.txt なし。サイトポリシーに自動の読み取りを禁じる記載なし。2026-12-28 確認）
読み方：全件の検索結果（1ページ25件・約350ページ）を、5秒おきに1回だけ読んで保存したもの（<保存したフォルダ>/0001.html …）を使う。
        毎日の巡回には入れない。蔵書が増えたころ（年に1回くらい）に、手で読み直す。
使い方：python3 -I tools/mangapark.py <保存したフォルダ> data/mangapark.json

取るもの：作品名・巻数・作者・出版社だけ（棚の場所は取らない）。
まとめ方：同じ作品名・同じ作者の版（文庫版など）は1つにまとめ、巻数のいちばん多い版を残す。
          雑誌・ガイドブック・画集・絵本・学習まんがなどは除く。アプリに出すのは、ほかのデータにない作品だけ（scripts/build.mjs）。
"""
import glob, html, json, re, sys, unicodedata, collections

BAD_TITLE = re.compile(r'ガイドブック|QUIZ|データブック|ビジュアルブック|ファンブック|公式|画集|イラスト|アンソロジー|クイズ|塗り絵|ぬりえ|攻略|日本の歴史|世界の歴史|学習|図鑑|事典|辞典|入門|のひみつ|伝記|名作選|総集編|キャラクターブック|設定資料|原画|絵本|えほん|小説|ノベライズ|[0-9０-９]{4}年[0-9０-９]{1,2}月号|増刊')
BAD_LABEL = re.compile(r'学習|伝記|図鑑|絵本|文学|新書|選書|ムック|MOOK|mook|ガイド|画集|アニメ|フィルム|ノベル|文庫ノベル|児童')
def norm(s): return re.sub(r'[\s\W_]+', '', unicodedata.normalize('NFKC', s).lower())
def clean(s): return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', '', s))).strip()
def fnv(s):
    h = 2166136261
    for ch in s: h = ((h ^ ord(ch)) * 16777619) & 0xffffffff
    return h

rows = []
for f in sorted(glob.glob(sys.argv[1] + '/*.html')):
    h = open(f, encoding='utf8', errors='replace').read()
    for tr in re.findall(r'<tr[^>]*>([\s\S]*?)</tr>', h):
        c = [clean(x) for x in re.findall(r'<td[^>]*>([\s\S]*?)</td>', tr)]
        if len(c) >= 4 and re.search(r'全\d+巻', c[1]): rows.append(c[:4])

groups = collections.defaultdict(list)
skipped = collections.Counter()
for title, vols, author, pub in rows:
    # 「作品名 (レーベル名)」の、おしまいのかっこがレーベル名
    m = re.match(r'^(.*?)\s*[(（]([^()（）]*)[)）]\s*$', title)
    name, label = (m[1], m[2]) if m and m[1] else (title, '')
    name = re.sub(r'\s*[(（]\s*[0-9０-９]+\s*[)）]\s*$', '', name).strip()
    # 「(レーベル名)作品名」と、頭に付いている形もある
    m2 = re.match(r'^[(（]([^()（）]*)[)）]\s*(.+)$', name)
    if m2: label, name = (label + ' ' + m2[1]).strip(), m2[2].strip()
    n = int(re.search(r'全(\d+)巻', vols)[1])
    who = [a for a in (x.strip() for x in re.split(r'[、,，/／]|\s{2,}', author)) if a and not re.search(r'編集部|製作委員会|プロジェクト', a)][:3]
    if not name: skipped['作品名なし'] += 1; continue
    if not who: skipped['作者なし'] += 1; continue
    if BAD_TITLE.search(name) or BAD_LABEL.search(label): skipped['まんが以外・関連本'] += 1; continue
    groups[norm(name)].append(dict(title=name, n=n, who=who, pub=pub))
out = []
for g in groups.values():
    parts = []  # 作者が1人でも同じ版を、1つにまとめる
    for e in g:
        names = {norm(w) for w in e['who']}
        same = [q for q in parts if q[0] & names]
        merged = (set().union(names, *(q[0] for q in same)), sum((q[1] for q in same), []) + [e])
        parts = [q for q in parts if q not in same] + [merged]
    for _, es in parts:
        main = max(es, key=lambda e: e['n'])
        out.append(['T%08x' % fnv(norm(main['title']) + '/' + norm(main['who'][0])), main['title'], '', '、'.join(main['who']), main['pub'], '', main['n'], 0])
assert len({r[0] for r in out}) == len(out), 'IDが重なりました'
out.sort(key=lambda r: r[1])
with open(sys.argv[2], 'w', encoding='utf8') as f:
    f.write('{"source":"立川まんがぱーく 蔵書検索（2026年12月）を編集・加工","keys":' + json.dumps(['id', 'title', 'kana', 'authors', 'publisher', 'label', 'volumes', 'year']) + ',"rows":[\n')
    f.write(',\n'.join(json.dumps(r, ensure_ascii=False, separators=(',', ':')) for r in out) + '\n]}\n')
print(len(rows), '行 →', len(out), '作品', dict(skipped))

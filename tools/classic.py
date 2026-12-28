"""昔の雑誌連載・単行本作品の一覧（data/classic.json）を作る。1回作れば足りる（データベースが更新されたときだけ作り直す）。

出典：メディア芸術データベースデータセット（国立アートリサーチセンター）https://github.com/mediaarts-db/dataset
      「マンガ単行本シリーズ」（cm104）。自由に二次利用できる。編集・加工したことを記載する（README の 1.2）。
使い方：python3 -I tools/classic.py <展開した json のフォルダ> data/classic.json data/classic-more.json data/classic-adult.json

選び方
・3巻以上出た作品は classic.json、1〜2巻の作品は classic-more.json へ（文庫版・愛蔵版などは、同じ作品名・同じ作者なら1つにまとめる）
・BL・TL・成人向け（成人向けの印がある作品、それが中心の出版社、それらしい作品名）は classic-adult.json へ。
  アプリでは、設定で「表示する」を選んだ人だけが、検索で見つけられる
・主なマンガの出版社だけ（classic.json）。成人向けの印がある作品、アニメのコマを使った本、学習まんが、ガイドブック、作者の分からない作品は除く
"""
import collections, glob, json, re, sys, unicodedata

OK = set("""集英社 講談社 小学館 小学館クリエイティブ 秋田書店 白泉社 双葉社 スクウェア・エニックス エニックス 芳文社 角川書店 KADOKAWA 日本文芸社 少年画報社 竹書房 徳間書店 一迅社 朝日ソノラマ
リイド社 メディアファクトリー メディアワークス アスキー・メディアワークス アスキー 富士見書房 実業之日本社 マッグガーデン 新潮社 新書館 エンターブレイン ぶんか社 学習研究社 祥伝社 宙出版 中央公論社 中央公論新社 冬水社 スコラ
ワニブックス 小池書院 曙出版 光文社 ジャイブ 潮出版社 スタジオ・シップ 朝日新聞社 朝日新聞出版 若木書房 主婦と生活社 ソニー・マガジンズ 立風書房 大都社 虫プロ商事 筑摩書房 扶桑社 ホビージャパン
ノース・スターズ・ピクチャーズ 太田出版 青林堂 青林工芸舎 サンケイ出版 東京三世社 マイクロマガジン社 平凡社 文藝春秋 文芸春秋 マガジンハウス 幻冬舎 幻冬舎コミックス イースト・プレス 早川書房 フレックスコミックス
ひばり書房 創美社 ホーム社 アース・スターエンターテイメント 泰文堂 徳間書店インターメディア 宝島社 飛鳥新社 河出書房新社 ほるぷ出版 日本文華社 復刊ドットコム コミックス""".split())
SPECIAL = re.compile(r'文庫|ワイド|愛蔵|デラックス|DX|全集|完全版|豪華|remix|リミックス|スペシャル|セレクション|傑作選|総集編|コンビニ|廉価|プラチナ|My first|まんが家|新装|復刻|bilingual|バイリンガル|english', re.I)
BAD_BRAND = re.compile(r'アニメ|フィルム|学習|ガイド|イラスト|画集|ゲーム攻略|攻略|成年|アダルト|美少女|ビーストシリーズ|レモン・?コミックス|歴史まんが|伝記|キャラクター')
BAD_TITLE = re.compile(r'アニメ(版|コミック)|ガイドブック|ファンブック|画集|アンソロジー|公式|クイズ|塗り絵|攻略|日本の歴史|世界の歴史|テレビ版|TV版|劇場版|名作選|英語版')

# 成人向けが中心の出版社（成人向けの印が付いていない作品も、まとめて除く）
ADULT_PUB = re.compile(r'フランス書院|コアマガジン|茜新社|ワニマガジン|三和出版|一水社|松文館|ヒット出版|富士美出版|東京三世社|久保書店|司書房|桜桃書房|シュベール|エンジェル出版|ティーアイネット|キルタイム|ジーウォーク|オークス|メディアックス|文苑堂|ジーオーティー|クロエ出版|若生出版|スコラマガジン|マックス|晋遊舎|三交社|メディエイション|ダイアプレス|辰巳出版|大洋図書|ミリオン出版|サン出版|光彩書房|蒼竜社|心交社|二見書房|笠倉出版|白夜書房|竹書房バンブー|ジュネット|マガジン・マガジン|ヒット出版社|オークラ出版|海王社|ブライト出版|リブレ|ビブロス|ふゅーじょんぷろだくと|幻冬舎コミックス|プランタン出版|イースト・プレス|宙出版|ハーパーコリンズ|ハーレクイン')
ADULT_TITLE = re.compile(r'R-?18|18禁|セックス|SEX|エッチ|Hな|エロ|性癖|性欲|性奴|淫|絶頂|発情|媚薬|官能|ポルノ|孕|寝取|痴漢|痴女|風俗|おっぱい|巨乳|爆乳|乳首|童貞|処女|レイプ|凌辱|陵辱|調教|人妻|ラブホ|快楽|快感|愛撫|悶|濡れ|蜜|艶|乱れ|いけない|イケナイ|秘書|女教師|未亡人|ナース|熟女|義母|若妻|団地妻|奥さま|奥様|おねだり|ハーレム|下着|パンティ|ブルマ|スケベ|変態', re.I)

def text(v):
    v = v if isinstance(v, list) else [v]
    return next((x for x in v if isinstance(x, str)), '')
def kana(v):
    for x in (v if isinstance(v, list) else [v]):
        if isinstance(x, dict) and x.get('@language') == 'ja-hrkt':
            for t in x.get('@value', '').split(','):
                if re.search(r'[ァ-ヶ]', t): return t.replace(' ', '')
    return ''
def norm(s):
    s = unicodedata.normalize('NFKC', s).lower()
    return re.sub(r'[\s\W_]+', '', s)
def people(x):
    raw = text(x.get('schema:creator')) or ''
    if not raw:
        c = text(x.get('creator')); raw = '' if c.startswith('http') else c
    raw = raw.split('∥')[0]
    out, role = [], ''
    for part in re.split(r'[,、，]|(?=\[)', raw):
        m = re.match(r'\s*\[([^\]]*)\]\s*(.*)', part)
        if m: role, part = m[1], m[2]
        name = re.sub(r'[（(].*?[）)]', '', part).strip(' ／/　')
        if name and not re.search(r'編|解説|監修|訳|協力|装|取材', role) and not re.search(r'編集部|製作委員会|プロジェクト|研究会', name) and name not in out: out.append(name)
    return out[:3]
year = lambda s: int(s[:4]) if s and re.match(r'(18|19|20)\d\d', s) else None

rows = []
for f in sorted(glob.glob(sys.argv[1] + '/metadata_cm-col_cm104_*.json')):
    rows += json.load(open(f, encoding='utf8'))['@graph']
# レーベル名から出版社を補う（出版社の欄が空の行があるため）
votes = collections.defaultdict(collections.Counter)
publisher = lambda x: re.split(r'\s*∥\s*', text(x.get('schema:publisher')))[0].strip()
for x in rows:
    if publisher(x) and text(x.get('brand')): votes[text(x['brand'])][publisher(x)] += 1

groups = collections.defaultdict(list)
groups2 = collections.defaultdict(list)
groups3 = collections.defaultdict(list)  # BL・TL・成人向け
NOT_MANGA = re.compile(r'アニメ|フィルム|学習|ガイド|イラスト|画集|ゲーム攻略|攻略|歴史まんが|伝記|キャラクター')
for x in rows:
    try: n = int(x.get('numberOfItems') or 0)
    except ValueError: n = 0
    title, brand, who = str(x.get('label') or '').strip(), text(x.get('brand')), people(x)
    if not title or not who or n < 1 or NOT_MANGA.search(brand) or BAD_TITLE.search(title): continue
    pub = publisher(x) or (votes[brand].most_common(1)[0][0] if votes.get(brand) else '')
    # 主な出版社でない作品は、あとから読むファイルへ。成人向けの印・成人向けが中心の出版社・成人向けらしい作品名は、設定で選んだ人だけが読むファイルへ
    wide = pub not in OK
    adult = bool(x.get('contentRating')) or bool(BAD_BRAND.search(brand)) or (wide and bool(pub) and bool(ADULT_PUB.search(pub) or ADULT_TITLE.search(title)))
    if wide and not pub and not adult: continue
    (groups3 if adult else groups2 if wide else groups)[norm(title)].append(dict(x=x, n=n, title=title, brand=brand, who=who, pub=pub, special=bool(SPECIAL.search(brand)),
        first=year(x.get('datePublished')), last=year(x.get('datePublishedFinal'))))
# 同じ作品名の中で、作者が1人でも同じ版を1つにまとめる（作者の並び順や、原作者の書き漏れがあるため）
clusters = []
for g in [*groups.values(), *[[dict(e, wide=True) for e in g] for k, g in groups2.items() if k not in groups],
          *[[dict(e, wide=True, adult=True) for e in g] for k, g in groups3.items() if k not in groups and k not in groups2]]:
    parts = []
    for e in g:
        names = {norm(w) for w in e['who']}
        same = [q for q in parts if q[0] & names]
        merged = (set().union(names, *(q[0] for q in same)), sum((q[1] for q in same), []) + [e])
        parts = [q for q in parts if q not in same] + [merged]
    clusters += [q[1] for q in parts]
out, more, adult_rows = [], [], []
for g in clusters:
    small = max(e['n'] for e in g) < 3 or g[0].get('wide')
    # 雑誌のコミックスとして出た版を代表にする（なければ巻数の多い版）
    main = sorted(g, key=lambda e: (e['special'], -e['n']))[0]
    if main['n'] < 3 and not small: main = max(g, key=lambda e: e['n'])
    years = [e['first'] for e in g if e['first']]
    brand = re.split(r'\s*／\s*', main['brand'])[0]
    (adult_rows if g[0].get('adult') else more if small else out).append([main['x']['identifier'], main['title'], kana(main['x'].get('name')) or next((k for k in (kana(e['x'].get('name')) for e in g) if k), ''),
                '、'.join(main['who']), main['pub'], '' if len(brand) > 24 else brand, main['n'], min(years) if years else (main['last'] or 0)])
SOURCE = 'メディア芸術データベースデータセット（国立アートリサーチセンター）を編集・加工'
KEYS = ['id', 'title', 'kana', 'authors', 'publisher', 'label', 'volumes', 'year']
def save(path, rows):
    rows.sort(key=lambda r: r[2] or r[1])
    with open(path, 'w', encoding='utf8') as f:
        f.write('{"source":' + json.dumps(SOURCE, ensure_ascii=False) + ',"keys":' + json.dumps(KEYS) + ',"rows":[\n')
        f.write(',\n'.join(json.dumps(r, ensure_ascii=False, separators=(',', ':')) for r in rows) + '\n]}\n')
save(sys.argv[2], out)
if len(sys.argv) > 3: save(sys.argv[3], more)
if len(sys.argv) > 4: save(sys.argv[4], adult_rows)
print(len(rows), '→', len(out), '＋', len(more), '＋ BL・TL・成人向け', len(adult_rows))

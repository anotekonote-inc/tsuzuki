"""雑誌に載った作品の一覧（data/classic-mag.json）を作る。単行本になっていない作品も探せるようにするため。1回作れば足りる。

出典：メディア芸術データベースデータセット（国立アートリサーチセンター）https://github.com/mediaarts-db/dataset
      「マンガ雑誌掲載履歴」（cm106）。自由に二次利用できる。編集・加工したことを記載する。
使い方：python3 -I tools/magazine.py <展開した json のフォルダ> data/classic-mag.json
取るもの：作品名・読み・作者・載りはじめた年。巻数は 0（単行本の情報なし）。
          作者の分からない作品、成人向けらしい作品名、記事・企画ものは除く。アプリに出すのは、ほかのデータにない作品だけ（scripts/build.mjs）。
"""
import glob, json, re, sys, unicodedata
ADULT_TITLE = re.compile(r'R-?18|18禁|セックス|SEX|エッチ|Hな|エロ|性癖|性欲|性奴|淫|絶頂|発情|媚薬|官能|ポルノ|孕|寝取|痴漢|痴女|風俗|おっぱい|巨乳|爆乳|乳首|童貞|処女|レイプ|凌辱|陵辱|調教|人妻|ラブホ|快楽|快感|愛撫|悶|濡れ|蜜|艶|乱れ|いけない|イケナイ|秘書|女教師|未亡人|ナース|熟女|義母|若妻|団地妻|奥さま|奥様|おねだり|ハーレム|下着|パンティ|ブルマ|スケベ|変態', re.I)
BAD_TITLE = re.compile(r'ニュース|予告|お知らせ|プレゼント|懸賞|読者|投稿|コーナー|特集|情報|インタビュー|対談|座談会|レポート|ルポ|講座|教室|入門|クイズ|パズル|占い|グラビア|ピンナップ|ポスター|カレンダー|目次|表紙|広告|募集|発表|通信|だより|ガイド|紹介|図解|大百科|ひみつ|交通安全|4コマ傑作|傑作選|名作選|総集編')
def strs(v): return [x for x in (v if isinstance(v, list) else [v]) if isinstance(x, str)]
def kana(v):
    for x in (v if isinstance(v, list) else [v]):
        if isinstance(x, dict) and x.get('@language') == 'ja-hrkt': return x.get('@value', '').split(',')[0].replace(' ', '')
    return ''
def norm(s): return re.sub(r'[\s\W_]+', '', unicodedata.normalize('NFKC', s).lower())
rows = []
for f in sorted(glob.glob(sys.argv[1] + '/metadata_cm-col_cm106_*.json')): rows += json.load(open(f, encoding='utf8'))['@graph']
seen, out = set(), []
for x in rows:
    title = str(x.get('label') or '').strip()
    who = [n for n in strs(x.get('creator')) + strs(x.get('originalWorkCreator')) if n and not n.startswith('http') and not re.search(r'編集部|取材班|製作委員会', n)]
    who = [p for n in who for p in re.split(r'\s*[／/]\s*', re.sub(r'[（(\[［].*?[）)\]］]', '', n)) if p.strip()]
    who = list(dict.fromkeys(n.strip() for n in who))[:3]
    if any(re.search(r'紹介|取材|構成$|^文$|選$', n) for n in who): continue  # 記事・企画もの
    if not title or not who or len(title) > 60 or ADULT_TITLE.search(title) or BAD_TITLE.search(title): continue
    key = norm(title) + '/' + norm(who[0])
    if key in seen: continue
    seen.add(key)
    d = str(x.get('datePublished') or '')
    out.append([x['identifier'], title, kana(x.get('name')), '、'.join(who), '', '', 0, int(d[:4]) if re.match(r'(18|19|20)\d\d', d) else 0])
out.sort(key=lambda r: r[2] or r[1])
with open(sys.argv[2], 'w', encoding='utf8') as f:
    f.write('{"source":"メディア芸術データベースデータセット（国立アートリサーチセンター）マンガ雑誌掲載履歴を編集・加工","keys":' + json.dumps(['id', 'title', 'kana', 'authors', 'publisher', 'label', 'volumes', 'year']) + ',"rows":[\n')
    f.write(',\n'.join(json.dumps(r, ensure_ascii=False, separators=(',', ':')) for r in out) + '\n]}\n')
print(len(rows), '→', len(out))

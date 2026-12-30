"""Wikidata の漫画の一覧から、作品とジャンルの一覧（data/wikidata.json）を作る。年に数回、作り直せば足りる。

出典：Wikidata（https://www.wikidata.org/）。CC0（だれでも自由に使える）。
読み方：公開の問い合わせ窓口（query.wikidata.org）に、「漫画」に分類された項目の 日本語名・読み・作者・ジャンル・出版社・始まった年・巻数 を
        5,000件ずつ聞いて保存したもの（tools/wikidata-fetch.py）を使う。
使い方：python3 -I tools/wikidata.py <保存した json> data/wikidata.json
取るもの：上に加えて、掲載誌（1つめ）。
使い道：(1) ほかのデータにない作品を足す (2) すでにある作品に、ジャンルを「成分」として付ける（scripts/build.mjs）
"""
import json, re, sys, unicodedata
GENRE = {'ファンタジー': ['ファンタジー'], 'ダーク・ファンタジー': ['ファンタジー', 'ダークファンタジー'], 'ハイ・ファンタジー': ['ファンタジー'], 'コメディ': ['コメディ'], 'ギャグ漫画': ['ギャグ'], 'コメディドラマ': ['コメディ', 'ヒューマンドラマ'],
  '恋愛': ['恋愛'], '三角関係ロマンス': ['恋愛'], 'アクション': ['バトル'], 'ラブコメ': ['ラブコメ'], '学園もの': ['学園'], 'SFアニメ及びSF漫画': ['SF'], 'ミリタリーSF': ['SF'], 'サイバーパンク': ['SF'], 'ロボットもの': ['SF', 'ロボット'],
  '日常系': ['日常'], '癒やし系': ['日常'], 'ドラマ': ['ヒューマンドラマ'], 'アドベンチャー': ['冒険'], '異世界': ['異世界', 'ファンタジー'], '百合': ['百合'], 'ホラー': ['ホラー'], 'ミステリー': ['ミステリー'],
  '歴史アニメ・漫画': ['歴史'], '時代劇': ['歴史'], 'やおい': ['BL'], 'ボーイズラブ': ['BL'], '少年愛': ['BL'], '魔法少女もの': ['魔法少女'], 'スポ根': ['スポーツ'], 'スポーツ漫画': ['スポーツ'], '野球漫画': ['スポーツ', '野球'],
  'サスペンス': ['サスペンス'], 'スリラー': ['サスペンス'], '料理・グルメ漫画': ['グルメ'], '医療漫画': ['医療'], 'サバイバルアニメ・漫画': ['サバイバル'], '終末ものアニメ・漫画': ['終末'], 'スーパーナチュラルアニメおよび漫画': ['オカルト']}
# Wikidata ではギャグ漫画も「コメディ」になっていることが多い。ギャグ漫画として知られる作品は、ここに書いて「ギャグ」にする
GAG = {'ボボボーボ・ボーボボ', '真説ボボボーボ・ボーボボ', 'ギャグマンガ日和', '天才バカボン', 'もーれつア太郎', 'がきデカ', 'まことちゃん', 'セクシーコマンドー外伝 すごいよ!!マサルさん', 'ピューと吹く!ジャガー', '浦安鉄筋家族', '世紀末リーダー伝たけし!', '僕とロボコ', 'めちゃめちゃ!ブサイくん', 'ついでにとんちんかん', 'つるピカハゲ丸', '燃える!お兄さん', 'とっても!ラッキーマン', 'スーパーマリオくん', 'ペンギンの問題', '魁!!クロマティ高校', '未来町内会', '北斗の拳 イチゴ味', '機動戦士ガンダムさん', '究極!!変態仮面', 'スナックバス江', '青春兵器ナンバーワン', 'チャゲチャ', 'うちゅう人 田中太郎', 'ど根性ガエル', 'レッツゴー怪奇組'}
ADULT = {'エッチ', 'ヘンタイ', '成人向け漫画', 'ハーレム系', 'アダルトアニメ'}
ADULT_TITLE = re.compile(r'R-?18|18禁|セックス|SEX|エッチ|Hな|エロ|性癖|性欲|性奴|淫|絶頂|発情|媚薬|官能|ポルノ|孕|寝取|痴漢|痴女|風俗|おっぱい|巨乳|爆乳|乳首|童貞|レイプ|凌辱|陵辱|調教|人妻|ハーレム', re.I)
v = lambda x, k: x.get(k, {}).get('value', '')
out, seen = [], set()
for x in json.load(open(sys.argv[1], encoding='utf8')):
    title = re.sub(r'\s*[(（](漫画|マンガ|まんが|コミック)[^()（）]*[)）]\s*$', '', v(x, 'l')).strip()
    gs = [g for g in v(x, 'genres').split('、') if g]
    if not title or re.match(r'^Q\d+$', title) or set(gs) & ADULT or ADULT_TITLE.search(title): continue
    qid = v(x, 'i').rsplit('/', 1)[-1]
    if qid in seen: continue
    seen.add(qid)
    tags = list(dict.fromkeys(t for g in gs for t in GENRE.get(g, [])))
    if title in GAG: tags = list(dict.fromkeys('ギャグ' if t == 'コメディ' else t for t in tags))
    authors = [a for a in v(x, 'authors').split('、') if a and not re.match(r'^Q\d+$', a)][:3]
    # 掲載誌（1つめ）。番号だけのもの・長すぎるものは使わない
    mag = next((m.strip() for m in v(x, 'mags').split('、') if m.strip() and not re.match(r'^Q\d+$', m.strip()) and len(m.strip()) <= 30), '')
    try: vols = int(float(v(x, 'vols') or 0))
    except ValueError: vols = 0
    out.append([qid, title, v(x, 'kana'), '、'.join(authors), (v(x, 'pubs').split('、') or [''])[0], '', vols if 0 < vols < 400 else 0, int(v(x, 'start')[:4]) if re.match(r'(18|19|20)\d\d', v(x, 'start')) else 0, ' '.join(tags), mag])
out.sort(key=lambda r: r[1])
with open(sys.argv[2], 'w', encoding='utf8') as f:
    f.write('{"source":"Wikidata（CC0）を編集・加工","keys":' + json.dumps(['id', 'title', 'kana', 'authors', 'publisher', 'label', 'volumes', 'year', 'tags', 'mag']) + ',"rows":[\n')
    f.write(',\n'.join(json.dumps(r, ensure_ascii=False, separators=(',', ':')) for r in out) + '\n]}\n')
print(len(out), '作品（ジャンルつき', sum(1 for r in out if r[8]), '）')

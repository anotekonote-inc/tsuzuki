"""手元で書き写した作品リスト（CSV。列は「手入力」タブと同じ）を data/hand-list.csv にまとめる。
使い方：python3 -I tools/hand-list.py data/hand-list.csv a.csv b.csv
・ブンコミは自動の巡回で読むので除く  ・曜日「月」→「毎週月曜（推定）」（毎週か隔週か分からないため）
・新人賞や読切のページの作品は「読切」にする  ・外したいときは data/hand-list.csv を消すだけでよい"""
import csv, re, sys
NAME = {'Palcy (パルシィ)': 'Palcyパルシー'}
rows = []
for f in sys.argv[2:]:
    for r in csv.DictReader(open(f, encoding='utf-8-sig')):
        site = NAME.get(r['サイト・雑誌名'], r['サイト・雑誌名']); day = r['連載曜日'].strip()
        if site == 'ブンコミ': continue
        shot = bool(re.search(r'賞|デビュー|読切', site))
        site = re.sub(r'（読切ページ）$', '', site)
        title = re.sub(r'\s+', ' ', r['作品名'].replace('〖', '【').replace('〗', '】')).strip()
        rows.append([title, r['作者'].strip().replace('／', '、'), site, r['URL'].strip(), '読切' if shot else f'毎週{day}曜（推定）' if re.fullmatch('[月火水木金土日]', day) else day, '', '', r['読みがな'].strip()])
with open(sys.argv[1], 'w', newline='', encoding='utf-8') as o:
    w = csv.writer(o, lineterminator='\n'); w.writerow(['title', 'authors', 'site', 'url', 'schedule', 'cover_color', 'cover_color_bottom', 'title_kana']); w.writerows(rows)
print(len(rows))

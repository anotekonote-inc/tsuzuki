# Wikidata の漫画の一覧を、5,000件ずつ・5秒おきに聞いて wikidata-raw.json に保存する（tools/wikidata.py の材料）
import json,subprocess,time,sys
UA='TsuzukiBot/0.1 (+https://app.anotekonote-inc.com/tsuzuki-manga/)'
Q='''SELECT ?i ?l ?kana (GROUP_CONCAT(DISTINCT ?al;separator="、") AS ?authors) (GROUP_CONCAT(DISTINCT ?gl;separator="、") AS ?genres) (GROUP_CONCAT(DISTINCT ?pl;separator="、") AS ?pubs) (GROUP_CONCAT(DISTINCT ?ml;separator="、") AS ?mags) (MIN(?st) AS ?start) (MAX(?en) AS ?end) (MAX(?vol) AS ?vols) WHERE {
 ?i wdt:P31/wdt:P279* wd:Q21198342 . ?i rdfs:label ?l . FILTER(LANG(?l)="ja")
 OPTIONAL { ?i wdt:P1814 ?kana } OPTIONAL { ?i wdt:P50 ?a . ?a rdfs:label ?al . FILTER(LANG(?al)="ja") }
 OPTIONAL { ?i wdt:P136 ?g . ?g rdfs:label ?gl . FILTER(LANG(?gl)="ja") } OPTIONAL { ?i wdt:P123 ?p . ?p rdfs:label ?pl . FILTER(LANG(?pl)="ja") }
 OPTIONAL { ?i wdt:P1433 ?m . ?m rdfs:label ?ml . FILTER(LANG(?ml)="ja") } OPTIONAL { ?i wdt:P580 ?st } OPTIONAL { ?i wdt:P582 ?en } OPTIONAL { ?i wdt:P1113 ?vol }
} GROUP BY ?i ?l ?kana LIMIT %d OFFSET %d'''
out=[]
for off in range(0,30000,5000):
    r=subprocess.run(['curl','-s','-m','120','-A',UA,'-G','https://query.wikidata.org/sparql','--data-urlencode','format=json','--data-urlencode','query='+Q%(5000,off)],capture_output=True)
    try: b=json.loads(r.stdout)['results']['bindings']
    except Exception as e: print('fail',off,r.stdout[:200]); break
    out+=b; print(off,len(b),flush=True)
    if len(b)<5000: break
    time.sleep(5)
json.dump(out,open('wikidata-raw.json','w'),ensure_ascii=False)

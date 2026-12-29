// 国立国会図書館サーチ（NDLサーチ）のAPIから、月ごとの漫画の単行本を読んで、作品ごとにまとめる（data/ndl/2026-11.json など）。
// メディア芸術データベースのデータが2022年ごろまでなので、それ以降に出た作品と巻数を補うために使う。
//
// 出典：国立国会図書館サーチ API（https://ndlsearch.ndl.go.jp/help/api）。国立国会図書館の書誌データ（dpid=iss-ndl-opac）だけを使う
// 読み方：分類が「漫画」（NDC 726.1）の本を、出た月ごと・出版社ごとに聞く（1回の問い合わせで500件までしか読めないため）。
//         1回ごとに6秒あける（混み合っていると言われたら90秒休む）。読み終えた月は data/ndl/ に保存して、次からは読まない（今月と先月だけは読み直す）
// 使い方：node tools/ndl-books.mjs 2022-01 2026-12   （月の範囲。途中で止まっても、もう一度動かせば続きから）
//         環境変数 NDL_BUDGET_MIN（何分で切り上げるか。既定 280）、NDL_PUBLISHERS（試すときに出版社をしぼる。カンマ区切り）
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const API = 'https://ndlsearch.ndl.go.jp/api/sru';
const UA = 'TsuzukiBot/0.1 (+https://app.anotekonote-inc.com/tsuzuki-manga/)';
const PUBLISHERS = (process.env.NDL_PUBLISHERS || '講談社,集英社,小学館,KADOKAWA,秋田書店,白泉社,双葉社,スクウェア・エニックス,芳文社,竹書房,一迅社,日本文芸社,少年画報社,新潮社,徳間書店,マッグガーデン,祥伝社,リイド社,ぶんか社,宙出版,新書館,アルファポリス,オーバーラップ,TOブックス,マイクロマガジン社,ホビージャパン,フロンティアワークス,主婦と生活社,実業之日本社,幻冬舎コミックス,イースト・プレス,アース・スターエンターテイメント,SBクリエイティブ,ブシロードワークス,Cygames,コアミックス,ヒーローズ,文藝春秋,朝日新聞出版,光文社,宝島社,太田出版,リブレ,ジーオーティー,スターツ出版,一二三書房,インプレス,トゥーヴァージンズ,KADOKAWA Game Linkage,小学館クリエイティブ').split(',');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const decode = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const plain = s => (s || '').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');

async function ask(query) {
  const url = `${API}?operation=searchRetrieve&maximumRecords=500&recordSchema=dcndl&query=${encodeURIComponent(query)}`;
  for (let i = 0; i < 10; i++) {
    try {
      const res = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(240000) });
      if (res.status === 429) { await sleep(300000); throw new Error('混み合っています（429）'); } // 5分休んでから試し直す
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const xml = await res.text();
      if (xml.includes('Record does not exist')) return { total: 0, records: [] }; // 0件のときは、件数ではなくこの知らせが返る
      const total = Number((xml.match(/<numberOfRecords>(\d+)/) || [])[1] ?? NaN);
      if (Number.isNaN(total)) throw new Error('件数が読めませんでした');
      return { total, records: xml.split('<recordData>').slice(1).map(x => decode(x.split('</recordData>')[0])) };
    } catch (e) { if (i === 9) throw e; await sleep(20000 * (i + 1)); }
    finally { await sleep(6000); }
  }
}

// 「尾田栄一郎 著」「原作:A 漫画:B」などから、名前だけを取り出す（編者・訳者は除く）
function people(list) {
  const out = [];
  for (const raw of list) for (const part of raw.split(/[,，;；]|\s{2,}/)) {
    if (/編|訳|監修|協力|デザイン|解説|企画/.test(part) && !/原作|漫画|作画|著/.test(part)) continue;
    const name = part.replace(/[\[［(（][^\]］)）]*[\]］)）]/g, '').replace(/(原作|漫画|作画|著者?|作|画|原案|キャラクター原案|キャラクターデザイン|構成|脚本|ネーム|原著)\s*[:：]/g, '').replace(/\s+(原作|漫画|作画|著|作|画|原案|キャラクター原案|キャラクターデザイン|構成|脚本|ネーム|原著|ほか)(・(原作|漫画|作画|著|作|画|原案|構成|脚本))*$/g, '').trim();
    if (name && name.length <= 30 && !out.includes(name)) out.push(name);
  }
  return out.slice(0, 3);
}
function parse(rec) {
  const pick = (re) => decode((rec.match(re) || [])[1]?.trim() || ''); // 文字の置きかえ（&amp; など）が二重になっていることがある
  const title = pick(/<dc:title>\s*<rdf:Description>\s*<rdf:value>([^<]*)<\/rdf:value>/);
  const kana = pick(/<dc:title>\s*<rdf:Description>\s*<rdf:value>[^<]*<\/rdf:value>\s*<dcndl:transcription>([^<]*)</);
  const vol = pick(/<dcndl:volume>\s*<rdf:Description>\s*<rdf:value>([^<]*)</);
  const creators = [...rec.matchAll(/<dc:creator>([^<]*)<\/dc:creator>/g)].map(m => decode(m[1]));
  const publisher = pick(/<dcterms:publisher>\s*<foaf:Agent[^>]*>\s*<foaf:name>([^<]*)</);
  const label = pick(/<dcndl:seriesTitle>\s*<rdf:Description>\s*<rdf:value>([^<]*)</).split(/[.;；]/)[0].trim();
  const id = pick(/NDLBibID">([^<]*)</);
  return { id, title: title.split(' : ')[0].trim(), kana: kana.split(/\s*[:：]\s*/)[0].replace(/\s+/g, ''), vol, authors: people(creators), publisher, label };
}

async function readMonth(month) {
  const seen = new Set(), books = [];
  const base = `ndc="726.1" AND from="${month}" AND until="${month}" AND dpid="iss-ndl-opac"`;
  let over = 0;
  const take = (r) => { for (const rec of r.records) { const b = parse(rec); if (b.title && b.id && !seen.has(b.id)) { seen.add(b.id); books.push(b); } } if (r.total > 500) over++; };
  for (const p of PUBLISHERS) take(await ask(`${base} AND publisher="${p}"`));
  const all = await ask(base); // 出版社をしぼらない問い合わせ（500件まで）で、上の一覧にない出版社の本も拾えるだけ拾う
  take({ ...all, total: 0 });
  // 作品ごとにまとめる：作品名＋最初の作者。巻数は、巻の番号のいちばん大きいもの（番号がなければ冊数）
  const works = new Map();
  for (const b of books) {
    const k = `${plain(b.title)}/${plain(b.authors[0] || '')}`;
    const w = works.get(k) || works.set(k, { title: b.title, kana: b.kana, authors: b.authors, publisher: b.publisher, label: b.label, max: 0, n: 0 }).get(k);
    const num = Number((b.vol.normalize('NFKC').match(/\d+/) || [])[0] || 0);
    w.max = Math.max(w.max, num < 400 ? num : 0); w.n++;
  }
  const rows = [...works.values()].map(w => [w.title, w.kana, w.authors.join('、'), w.publisher, w.label, w.max, w.n]);
  return { month, total: all.total, read: books.length, over, keys: ['title', 'kana', 'authors', 'publisher', 'label', 'max_volume', 'books'], rows };
}

const [from, until] = process.argv.slice(2);
if (!/^\d{4}-\d{2}$/.test(from || '') || !/^\d{4}-\d{2}$/.test(until || '')) { console.error('使い方：node tools/ndl-books.mjs 2022-01 2026-12'); process.exit(1); }
const deadline = Date.now() + Number(process.env.NDL_BUDGET_MIN || 280) * 60e3;
const now = new Date(Date.now() + 9 * 3600e3), thisMonth = now.toISOString().slice(0, 7);
const last = new Date(now); last.setUTCMonth(last.getUTCMonth() - 1);
const redo = new Set([thisMonth, last.toISOString().slice(0, 7)]);
await mkdir('data/ndl', { recursive: true });
// 新しい月から読む（新しい作品ほど、ほかのデータにないため）
for (let [y, m] = until.split('-').map(Number); `${y}-${String(m).padStart(2, '0')}` >= from; m === 1 ? (y--, m = 12) : m--) {
  const month = `${y}-${String(m).padStart(2, '0')}`;
  if (month > thisMonth) continue;
  const file = `data/ndl/${month}.json`;
  const old = await readFile(file, 'utf8').then(JSON.parse, () => null);
  if (old && !(redo.has(month) && !process.env.NDL_NO_REDO)) continue;
  if (Date.now() > deadline) { console.log(`時間切れ：${month} より前は次の回に読みます`); break; }
  let d;
  try { d = await readMonth(month); }
  catch (e) { console.log(`${month}：読めませんでした（${e.message}）。ここまでを保存して、次の回に続きを読みます`); break; }
  await writeFile(file, '{"month":' + JSON.stringify(d.month) + `,"total":${d.total},"read":${d.read},"keys":${JSON.stringify(d.keys)},"rows":[\n` + d.rows.map(r => JSON.stringify(r)).join(',\n') + '\n]}\n');
  console.log(`${month}：国会図書館にある漫画 ${d.total}冊のうち ${d.read}冊を読み、${d.rows.length}作品にまとめました${d.over ? `（500冊をこえた出版社 ${d.over}）` : ''}`);
}

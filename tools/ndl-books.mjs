// 国立国会図書館サーチ（NDLサーチ）のAPIから、月ごとの漫画の単行本を読んで、作品ごとにまとめる（data/ndl/2026-11.json など）。
// メディア芸術データベースのデータが2022年ごろまでなので、それ以降に出た作品と巻数を補うために使う。
//
// 出典：国立国会図書館サーチ API（https://ndlsearch.ndl.go.jp/help/api）。国立国会図書館の書誌データ（dpid=iss-ndl-opac）だけを使う
// 読み方：分類が「漫画」（NDC 726.1）の本を、出た月ごとに聞く。1回の問い合わせで読めるのは500件まで（501件目からは読めない決まり）なので、
//         500件をこえる月は、並び順を変えて（作品名の前から・後ろから、作者の前から・後ろから…）読む。それでも足りない月だけ、出版社ごとに聞く。
//         相手のサーバーに負担をかけないよう、同時には聞かず、1回ごとに10秒あける。断られたら（429・503など）長めに休み、続けて断られたらその回はやめる。
// 保存：読み終えた月は data/ndl/月.json。途中の月は data/ndl/progress.json に残し、次の回はその続きから聞く。
//       あとから登録される本があるので、3か月前までの月は、前に読んでから25日たったら読み直す。
// 終わり方：新しく読めたものが1つもなく、断られて終わったときは、失敗（終了コード1）にする。GitHub の表示が赤くなり、メールで知らせが届く。
// 使い方：node tools/ndl-books.mjs 2022-01 2026-12   （月の範囲。途中で止まっても、もう一度動かせば続きから）
//         環境変数 NDL_BUDGET_MIN（何分で切り上げるか。既定 120）、NDL_MAX_MONTHS（試すときに、読む月の数をしぼる）、
//                  NDL_PUBLISHERS（出版社をしぼる。カンマ区切り）、NDL_API・NDL_WAIT_SCALE（点検用：問い合わせ先と、待ち時間の倍率）
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';

const API = process.env.NDL_API || 'https://ndlsearch.ndl.go.jp/api/sru';
const SCALE = Number(process.env.NDL_WAIT_SCALE || 1);
const UA = 'TsuzukiBot/0.1 (+https://app.anotekonote-inc.com/tsuzuki-manga/)';
const PUBLISHERS = (process.env.NDL_PUBLISHERS || '講談社,集英社,小学館,KADOKAWA,秋田書店,白泉社,双葉社,スクウェア・エニックス,芳文社,竹書房,一迅社,日本文芸社,少年画報社,新潮社,徳間書店,マッグガーデン,祥伝社,リイド社,ぶんか社,宙出版,新書館,アルファポリス,オーバーラップ,TOブックス,マイクロマガジン社,ホビージャパン,フロンティアワークス,主婦と生活社,実業之日本社,幻冬舎コミックス,イースト・プレス,アース・スターエンターテイメント,SBクリエイティブ,ブシロードワークス,Cygames,コアミックス,ヒーローズ,文藝春秋,朝日新聞出版,光文社,宝島社,太田出版,リブレ,ジーオーティー,スターツ出版,一二三書房,インプレス,トゥーヴァージンズ,KADOKAWA Game Linkage,小学館クリエイティブ').split(',');
const sleep = ms => new Promise(r => setTimeout(r, ms * SCALE));
const decode = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const plain = s => (s || '').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');

const deadline = Date.now() + Number(process.env.NDL_BUDGET_MIN || 120) * 60e3;
class OutOfTime extends Error {}
class BadQuery extends Error {} // 聞き方が受けつけられなかった（休んでも直らないので、試し直さない）
let asked = 0;

async function ask(query) {
  const url = `${API}?operation=searchRetrieve&version=1.2&maximumRecords=500&recordSchema=dcndl&query=${encodeURIComponent(query)}`;
  const rests = [120e3, 300e3, 600e3]; // 断られたら 2分→5分→10分 休む。4回続けてだめなら、この回はあきらめる
  for (let i = 0; ; i++) {
    if (Date.now() > deadline) throw new OutOfTime('時間切れ');
    let rest = rests[i];
    try {
      asked++;
      const res = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(240000) });
      if (!res.ok) {
        const after = Number(res.headers.get('retry-after')); // 「◯秒後に」と言われたら、それより早くは聞かない
        if (after > 0 && rest) rest = Math.max(rest, after * 1000);
        await res.body?.cancel();
        throw new Error(res.status === 429 ? '混み合っています（429）' : `HTTP ${res.status}`);
      }
      const xml = await res.text();
      if (xml.includes('Record does not exist')) return { total: 0, records: [] }; // 0件のときは、件数ではなくこの知らせが返る
      const total = Number((xml.match(/<numberOfRecords>(\d+)/) || [])[1] ?? NaN);
      if (Number.isNaN(total)) {
        const illegal = xml.match(/illegal [^<]*/);
        if (illegal) throw new BadQuery(illegal[0]);
        throw new Error('件数が読めませんでした');
      }
      return { total, records: xml.split('<recordData>').slice(1).map(x => decode(x.split('</recordData>')[0])) };
    } catch (e) {
      if (e instanceof BadQuery || !rest) throw e;
      console.log(`  ${e.message}。${Math.round(rest / 60e3)}分休みます`);
      if (Date.now() + rest * SCALE > deadline) throw e;
      await sleep(rest);
    } finally { await sleep(10000); }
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

// 1か月分を読む。1回聞くたびに progress.json に残すので、途中で断られても、次の回は続きから聞ける
const PROGRESS = 'data/ndl/progress.json';
const SORTS = ['title/sort.ascending', 'title/sort.descending', 'creator/sort.ascending', 'creator/sort.descending', 'created_date/sort.ascending', 'created_date/sort.descending'];
const ENOUGH = 30; // 残りがこの冊数までなら、出版社ごとには聞かない（管理表の「まだ入っていないもの」に出す基準と同じ）
let gained = 0; // この回に新しく読めた問い合わせの数

async function readMonth(month) {
  const base = `ndc="726.1" AND from="${month}" AND until="${month}" AND dpid="iss-ndl-opac"`;
  const saved = await readFile(PROGRESS, 'utf8').then(JSON.parse, () => null);
  // 続きから読むのは、7日以内の途中だけ（古いと、件数が変わっているため）
  const st = saved?.month === month && Date.now() - Date.parse(saved.at) < 7 * 864e5 ? saved : { month, at: new Date().toISOString(), total: null, done: [], books: [] };
  const books = new Map(st.books.map(b => [b.id, b]));
  const step = async (name, query) => {
    if (st.done.includes(name)) return;
    const r = await ask(query);
    // 漫画の単行本が1冊も出ない月はない。過ぎた月が0件なら、相手側の不調とみて残さない
    if (st.total === null && r.total === 0 && month < monthOf(0)) throw new Error('0件と返ってきました');
    const before = books.size;
    for (const rec of r.records) { const b = parse(rec); if (b.title && b.id) books.set(b.id, b); }
    if (st.total === null) st.total = r.total;
    st.done.push(name); st.books = [...books.values()]; gained++;
    await writeFile(PROGRESS, JSON.stringify(st) + '\n');
    return books.size - before;
  };
  const left = () => st.total - books.size;
  for (const s of SORTS) {
    if (st.total !== null && (st.total <= 500 || left() <= 0)) break;
    try { if (await step(s, `${base} sortBy ${s}`) === 0) break; } // 新しい本が1冊も増えないなら、並びかえが効いていないので、出版社ごとに切りかえる
    catch (e) {
      if (!(e instanceof BadQuery)) throw e;
      console.log(`  並びかえは使えませんでした（${e.message}）`); // 並びかえなしで聞き、足りない分は出版社ごとに聞く
      await step('all', base);
      break;
    }
  }
  if (st.total > 500) for (const p of PUBLISHERS) {
    if (left() <= ENOUGH) break;
    await step(`publisher:${p}`, `${base} AND publisher="${p}"`);
  }
  // 作品ごとにまとめる：作品名＋最初の作者。巻数は、巻の番号のいちばん大きいもの（番号がなければ冊数）
  const works = new Map();
  for (const b of books.values()) {
    const k = `${plain(b.title)}/${plain(b.authors[0] || '')}`;
    const w = works.get(k) || works.set(k, { title: b.title, kana: b.kana, authors: b.authors, publisher: b.publisher, label: b.label, max: 0, n: 0 }).get(k);
    const num = Number((b.vol.normalize('NFKC').match(/\d+/) || [])[0] || 0);
    w.max = Math.max(w.max, num < 400 ? num : 0); w.n++;
  }
  const rows = [...works.values()].map(w => [w.title, w.kana, w.authors.join('、'), w.publisher, w.label, w.max, w.n]);
  return { month, total: st.total, read: books.size, asks: st.done.length, keys: ['title', 'kana', 'authors', 'publisher', 'label', 'max_volume', 'books'], rows };
}

const [from, until] = process.argv.slice(2);
if (!/^\d{4}-\d{2}$/.test(from || '') || !/^\d{4}-\d{2}$/.test(until || '')) { console.error('使い方：node tools/ndl-books.mjs 2022-01 2026-12'); process.exit(1); }
const monthOf = (back) => { const d = new Date(Date.now() + 9 * 3600e3); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - back); return d.toISOString().slice(0, 7); };
const thisMonth = monthOf(0), redoFrom = monthOf(3);
await mkdir('data/ndl', { recursive: true });
// 読む月を決める：まだ読んでいない月を、新しいほうから（新しい作品ほど、ほかのデータにないため）。そのあとに、読み直す月
const unread = [], stale = [];
for (let [y, m] = until.split('-').map(Number); `${y}-${String(m).padStart(2, '0')}` >= from; m === 1 ? (y--, m = 12) : m--) {
  const month = `${y}-${String(m).padStart(2, '0')}`;
  if (month > thisMonth) continue;
  const old = await readFile(`data/ndl/${month}.json`, 'utf8').then(JSON.parse, () => null);
  if (!old) unread.push(month);
  else if (month >= redoFrom && Date.now() - Date.parse(old.read_at || 0) > 25 * 864e5) stale.push(month);
}
const todo = [...unread, ...stale].slice(0, Number(process.env.NDL_MAX_MONTHS || Infinity));
let finished = 0, stopped = '', failed = false;
for (const month of todo) {
  let d;
  try { d = await readMonth(month); }
  catch (e) {
    if (e instanceof OutOfTime) stopped = `時間切れ。${month} の途中から、次の回に続きを読みます`;
    else { stopped = `${month} で止まりました（${e.message}）。次の回に続きを読みます`; failed = true; }
    break;
  }
  await writeFile(`data/ndl/${month}.json`, `{"month":${JSON.stringify(d.month)},"read_at":"${new Date().toISOString()}","total":${d.total},"read":${d.read},"keys":${JSON.stringify(d.keys)},"rows":[\n` + d.rows.map(r => JSON.stringify(r)).join(',\n') + '\n]}\n');
  await writeFile(PROGRESS, '{}\n');
  finished++;
  console.log(`${month}：国会図書館にある漫画 ${d.total}冊のうち ${d.read}冊を ${d.asks}回で読み、${d.rows.length}作品にまとめました`);
}
const remain = unread.length - Math.min(finished, unread.length);
const report = [todo.length ? `この回に読み終えた月：${finished}` : '新しく読む月はありません', `まだ読んでいない月：${remain}`, `問い合わせた回数：${asked}`, stopped].filter(Boolean);
console.log(report.join('\n'));
if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, `### 国会図書館の読み込み\n\n${report.map(x => `- ${x}`).join('\n')}\n`);
if (failed) {
  const nothing = gained === 0;
  console.log(`::${nothing ? 'error' : 'warning'} title=国会図書館の読み込み::${nothing ? '1つも読めませんでした。' : ''}${stopped}（まだ読んでいない月：${remain}）`);
  if (nothing) process.exitCode = 1;
}

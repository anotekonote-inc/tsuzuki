// 国立国会図書館が毎週配っている書誌データのファイル（JAPAN/MARC 毎週更新）から、漫画の単行本だけを取り出す。
// 1つずつ問い合わせるAPI（ndl-books.mjs）とちがい、配布用のファイルを週に1つ受け取るだけなので、相手のサーバーに負担をかけない。
//
// 出典：国立国会図書館書誌データ https://www.ndl.go.jp/data/data_service/jnb_product （目的を問わず無償で使える。出典と、加工したことを書く）
// 読み方：1冊ごとの記録のうち、分類（084）が漫画（NDC 726.1）の本だけを残す（726.101 などの、漫画についての本や画集は除く）。同じ本が別の週にも出たら、新しい週のほうを使う
// 保存：1冊ごとの控えは data/ndl-marc.json、作品ごとにまとめたものは data/ndl/月.json（出た月ごと）
//       ファイルのある期間より前に出た本は一部しか入っていないので、その月には partial の印を付ける
// 使い方：node tools/ndl-marc.mjs             まだ読んでいない週のファイルを受け取って足す（毎週の自動実行はこれ）
//         node tools/ndl-marc.mjs --dir フォルダ   手元にある jmo*.zip を読む（問い合わせはしない）
//         node tools/ndl-marc.mjs --dir フォルダ --tsv jm2025.tsv   1年分の一覧ファイル（オープンデータセット）も足す。
//             この一覧には分類がないので、レーベル（シリーズ名）で漫画を見分ける：jmo*.zip の中で9割以上が漫画だったレーベルの本だけを足す
//             （2026年のデータで試すと、足した本の99%以上が漫画で、漫画の8〜9割を拾えた）
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { KEYS, notManga, people, plain, toRows } from './ndl-lib.mjs';

const SITE = 'https://www.ndl.go.jp', PAGE = `${SITE}/data/data_service/jnb_product`;
const UA = 'TsuzukiBot/0.1 (+https://app.anotekonote-inc.com/tsuzuki-manga/)';
const STORE = 'data/ndl-marc.json', FROM = '2022-01';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const run = promisify(execFile);

// MARC（ISO 2709）：先頭24文字の見出し、項目の場所の一覧、中身、の順に並んでいる
function* records(buf) {
  for (let at = 0; at + 24 < buf.length;) {
    const len = Number(buf.toString('latin1', at, at + 5)), base = Number(buf.toString('latin1', at + 12, at + 17));
    if (!(len > 24) || !(base > 24) || at + len > buf.length) throw new Error('ファイルの形が思っていたものと違います');
    const fields = [];
    for (let p = at + 24; buf[p] !== 0x1e && p < at + base; p += 12) {
      const e = buf.toString('latin1', p, p + 12), start = at + base + Number(e.slice(7));
      fields.push([e.slice(0, 3), buf.toString('utf8', start, start + Number(e.slice(3, 7)) - 1)]);
    }
    yield { status: String.fromCharCode(buf[at + 5]), fields };
    at += len;
    while (buf[at] === 0x0a || buf[at] === 0x0d) at++;
  }
}
const sub = (f, code) => (f || '').split('\x1f').slice(1).filter(x => x[0] === code).map(x => x.slice(1).trim());
const tidy = s => (s || '').replace(/[\s/:;=,.]+$/u, '').replace(/^\[(.*)\]$/, '$1').trim();
function toBook(r) {
  const all = t => r.fields.filter(f => f[0] === t).map(f => f[1]);
  const id = all('001')[0]?.trim();
  if (r.status === 'd') return { id, gone: true };
  if (!all('084').some(f => sub(f, 'a').some(x => x === '726.1'))) return { id, gone: true };
  if (notManga([...sub(all('245')[0], 'a'), ...sub(all('245')[0], 'b')].map(tidy).join(' : '))) return { id, gone: true, book: true };
  const t = all('245')[0], pub = all('264')[0] || all('260')[0];
  const read = all('880').find(f => sub(f, '6')[0]?.startsWith('245') && sub(f, '6')[0].includes('$1')) || '';
  const date = sub(pub, 'c').join(' ').normalize('NFKC').match(/(\d{4})(?:\.(\d{1,2}))?/);
  return {
    id, title: tidy(sub(t, 'a')[0]), kana: tidy(sub(read, 'a')[0]).replace(/\s+/g, ''), vol: tidy(sub(t, 'n')[0]),
    authors: people(sub(t, 'c').map(x => x.replace(/^\[|\]$/g, ''))), publisher: tidy(sub(pub, 'b')[0]), label: tidy(sub(all('490')[0], 'a')[0]),
    ym: date ? `${date[1]}-${(date[2] || '0').padStart(2, '0')}` : '', adult: all('521').some(f => /成年|成人/.test(f)) ? 1 : 0,
  };
}

const arg = n => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
const dir = arg('--dir'), tsv = arg('--tsv');
const known = new Set(); // 分類から、漫画ではないと分かっている本
const store = await readFile(STORE, 'utf8').then(JSON.parse, () => ({ files: [], rows: [] }));
const COLS = ['id', 'title', 'kana', 'authors', 'publisher', 'label', 'vol', 'ym', 'adult', 'week'];
const books = new Map(store.rows.map(r => { const b = Object.fromEntries(COLS.map((c, i) => [c, r[i]])); b.authors = b.authors ? b.authors.split('、') : []; return [b.id, b]; }));
const done = new Set(store.files);

const labels = new Map(); // レーベル → [漫画の冊数, 漫画でない冊数]（--tsv のときに使う）
const labelKeys = s => { const a = (s || '').split(/\s[=;]\s/)[0].trim(); return [a, a.split('. ')[0]].map(plain).filter(Boolean); };
async function add(name, zip) {
  const { stdout } = await run('unzip', ['-p', zip, '*.dat'], { encoding: 'buffer', maxBuffer: 1 << 30 });
  let total = 0, n = 0;
  for (const r of records(stdout)) {
    total++;
    const b = toBook(r);
    if (tsv) for (const k of new Set(labelKeys(sub(r.fields.find(f => f[0] === '490')?.[1], 'a')[0]))) { const c = labels.get(k) || labels.set(k, [0, 0]).get(k); c[b.gone && !b.book ? 1 : 0]++; if (b.gone) known.add(b.id); }
    if (!b.id || (books.get(b.id)?.week || '') > name) continue; // もう新しい週のものがある
    if (b.gone || !b.title || b.ym < FROM) { books.delete(b.id); continue; }
    books.set(b.id, { ...b, week: name }); n++;
  }
  if (!total) throw new Error(`${name}：中身が空です`);
  done.add(name);
  console.log(`${name}：${total}件のうち、漫画の単行本 ${n}冊`);
}

if (dir) {
  for (const f of (await readdir(dir)).filter(f => /^jmo\d{6}\.zip$/.test(f)).sort()) if (tsv || !done.has(f.slice(3, 9))) await add(f.slice(3, 9), join(dir, f));
} else {
  const get = async (url) => { const res = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(120000) }); if (!res.ok) throw new Error(`HTTP ${res.status}：${url}`); return res; };
  const html = await (await get(PAGE)).text();
  const links = [...new Set(html.match(/\/file\/data\/data_service\/jnb_product\/jmo\d{6}\.zip/g) || [])].sort();
  if (!links.length) throw new Error('配布ページに、ファイルが見つかりませんでした（ページの形が変わったのかもしれません）');
  const tmp = await mkdtemp(join(tmpdir(), 'marc-'));
  for (const l of links) {
    const name = l.slice(-10, -4);
    if (done.has(name)) continue;
    await sleep(8000);
    await writeFile(join(tmp, 'w.zip'), Buffer.from(await (await get(SITE + l)).arrayBuffer()));
    await add(name, join(tmp, 'w.zip'));
  }
  await rm(tmp, { recursive: true, force: true });
}

if (tsv) {
  const isManga = s => { const c = labelKeys(s).map(k => labels.get(k)).find(Boolean); return !!c && c[0] >= 2 && c[0] / (c[0] + c[1]) >= 0.9; };
  const [head, ...lines] = (await readFile(tsv, 'utf8')).split(/\r?\n/).map(l => l.split('\t'));
  const col = n => head.indexOf(n), T = col('タイトル・著者'), S = col('シリーズ'), P = col('出版事項'), I = col('書誌ID'), F = col('FMT'), Z = col('大きさ等');
  if ([T, S, P, I, F, Z].includes(-1)) throw new Error('一覧ファイルの列の名前が、思っていたものと違います');
  let n = 0;
  for (const r of lines) {
    const id = r[I]?.trim(), date = (r[P] || '').normalize('NFKC').match(/^(.*), \[?(\d{4})(?:\.(\d{1,2}))?/);
    if (!id || !date || books.has(id) || known.has(id) || !isManga(r[S])) continue;
    if (r[F] !== 'BK' || /^絵はがき/.test(r[Z]) || notManga(r[T].split(' / ')[0].split(/ [=] /).join(' : '))) continue; // 漫画のレーベルから出た、漫画ではないもの
    const ym = `${date[2]}-${(date[3] || '0').padStart(2, '0')}`;
    if (ym < FROM) continue;
    const cut = r[T].lastIndexOf(' / '), left = cut > 0 ? r[T].slice(0, cut) : r[T], who = cut > 0 ? r[T].slice(cut + 3) : '';
    const v = left.match(/^(.*?)\.\s+([^.]*\d[^.]*)$/); // 「作品名. 5」の数字が巻
    const title = tidy((v ? v[1] : left).split(/ [:=] /)[0]);
    if (!title) continue;
    books.set(id, { id, title, kana: '', vol: v ? v[2].trim() : '', authors: people([who]), publisher: tidy(date[1].split(' ; ')[0].split(' : ').at(-1)), label: labelKeys(r[S]).length ? r[S].split(/\s[=;]\s/)[0].split('. ')[0].trim() : '', ym, adult: 0, week: '000000' });
    n++;
  }
  console.log(`一覧ファイルから、漫画のレーベルの単行本 ${n}冊`);
}

const files = [...done].sort();
const list = [...books.values()].sort((a, b) => (a.id < b.id ? -1 : 1));
const lines = rows => '[\n' + rows.map(r => JSON.stringify(r)).join(',\n') + '\n]';
await writeFile(STORE, `{"files":${JSON.stringify(files)},"keys":${JSON.stringify(COLS)},"rows":${lines(list.map(b => COLS.map(c => (c === 'authors' ? b.authors.join('、') : b[c]))))}}\n`);
// 出た月ごとに分けて書く。月の分からない本は、その年の1月に入れる
const months = new Map();
for (const b of list) { const k = b.ym.endsWith('-00') ? `${b.ym.slice(0, 4)}-01` : b.ym; if (!months.has(k)) months.set(k, []); months.get(k).push(b); }
// ファイルが欠けずにそろっている期間のうち、いちばん古い週の年（週の番号は、その年の何番目か。最後の週だけの年は、そろっていないとみる）
const years = new Map();
for (const f of files) { const y = f.slice(0, 4); if (!years.has(y)) years.set(y, new Set()); years.get(y).add(Number(f.slice(4))); }
const whole = y => { const w = years.get(String(y)); return !!w && w.has(1) && w.size === Math.max(...w); };
let since = null; // この年より前に出た本は、一部だけ
for (let y = Number(files.at(-1)?.slice(0, 4)); whole(y); y--) since = y;
await mkdir('data/ndl', { recursive: true });
for (const [m, bs] of months) {
  const old = await readFile(`data/ndl/${m}.json`, 'utf8').then(JSON.parse, () => null);
  if (old && old.source !== 'marc' && old.read > bs.length) continue; // APIで読んだもののほうが多ければ、そちらを残す
  const partial = since === null || Number(m.slice(0, 4)) < since;
  await writeFile(`data/ndl/${m}.json`, `{"month":"${m}","source":"marc",${partial ? '"partial":true,' : ''}"total":${bs.length},"read":${bs.length},"keys":${JSON.stringify(KEYS)},"rows":${lines(toRows(bs))}}\n`);
}
console.log(`漫画の単行本 ${list.length}冊・${months.size}か月分（そろっているのは ${since ?? '—'}年から）`);

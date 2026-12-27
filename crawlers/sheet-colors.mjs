// 管理表の作品（単行本）の色を、1巻の書影から取り出す。書影の場所は openBD（版元ドットコム）のAPIで調べ、なければ Google Books のAPIで調べる。
// 小学館の本と、下の PAGES に書いた作品は、出版社の公式の書籍ページの共有用画像（og:image）を先に使う。
// （2026-12-27 確認：小学館・KADOKAWA の robots.txt はこのページの読み取りを禁止していない。指定の間隔をあけて読む。
//   講談社・竹書房はAIのロボットを断っているため、集英社の書籍ページは403で断られるため、読まない）
// 画像は保存しない。結果は data/crawl/sheet-colors.json（作品ID → [メイン色, 差し色]）。管理表に色が入っている作品は、管理表が優先。
//   node crawlers/sheet-colors.mjs dist/master.json
import { readFile } from 'node:fs/promises';
import { paletteOf } from './palette.mjs';
import { loadJson, saveJson, sleep, USER_AGENT } from './lib.mjs';

const master = JSON.parse(await readFile(process.argv[2] || 'dist/master.json', 'utf8'));
const PATH = 'data/crawl/sheet-colors.json';
const state = await loadJson(PATH, { works: {} });
const firstVol = new Map();
for (const v of master.volumes) if (v.isbn && (!firstVol.has(v.work_id) || v.number < firstVol.get(v.work_id).number)) firstVol.set(v.work_id, v);
// 作品ID → [公式の書籍ページ, 次に読むまで空ける秒数]
const PAGES = {
  'fx-kurumi': ['https://www.kadokawa.co.jp/product/322104000242/', 20],
  'girlpan-lovelove': ['https://www.kadokawa.co.jp/product/301505003240/', 20],
  'kikansha-mahou': ['https://www.kadokawa.co.jp/product/322104000234/', 20],
};
const officialPage = (id, isbn) => PAGES[id]
  // 小学館は、ISBN（978-4-09-…）から書籍ページの番号がわかる
  || (/^978409\d{7}$/.test(isbn || '') ? [`https://www.shogakukan.co.jp/books/${isbn.slice(4, 12)}`, 10] : null);
let ok = 0, none = 0;
for (const w of master.works.filter(w => !w.from_crawl && !w.from_memo)) {
  const v = firstVol.get(w.work_id);
  const page = officialPage(w.work_id, v?.isbn);
  if ((!v && !page) || (state.works[w.work_id]?.isbn === v?.isbn && state.works[w.work_id]?.colors)) continue;
  let cover = null;
  if (page) {
    try {
      const res = await fetch(page[0], { headers: { 'user-agent': USER_AGENT } });
      const image = res.ok ? ((await res.text()).match(/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/) || [])[1] : null;
      if (image && !/ogp\.(png|jpg)|default/i.test(image)) cover = image;
    } catch { /* 次へ */ }
    await sleep(page[1] * 1000);
  }
  if (!cover && v) try {
    const res = await fetch(`https://api.openbd.jp/v1/get?isbn=${v.isbn}`, { headers: { 'user-agent': USER_AGENT } });
    cover = (await res.json())?.[0]?.summary?.cover || null;
  } catch { /* 次へ */ }
  await sleep(1000);
  if (!cover && v) {
    try {
      const res = await fetch(`https://www.googleapis.com/books/v1/volumes?q=isbn:${v.isbn}`, { headers: { 'user-agent': USER_AGENT } });
      const links = (await res.json())?.items?.[0]?.volumeInfo?.imageLinks;
      cover = (links?.thumbnail || links?.smallThumbnail || '').replace(/^http:/, 'https:') || null;
    } catch { /* 次へ */ }
    await sleep(1000);
  }
  if (!cover && v) {
    // 国立国会図書館サーチの書影（巻のISBN・発売年月と同じく、NDLサーチから）
    try {
      const res = await fetch(`https://ndlsearch.ndl.go.jp/thumbnail/${v.isbn}.jpg`, { headers: { 'user-agent': USER_AGENT } });
      if (res.ok && /^image\//.test(res.headers.get('content-type') || '')) cover = `https://ndlsearch.ndl.go.jp/thumbnail/${v.isbn}.jpg`;
      else console.log(`  NDLの書影：HTTP ${res.status}`);
    } catch { /* 次へ */ }
    await sleep(1000);
  }
  if (!cover) { state.works[w.work_id] = { isbn: v?.isbn, colors: null }; none++; console.log(`  ${w.title}：書影が見つかりません`); continue; }
  const img = await fetch(cover, { headers: { 'user-agent': USER_AGENT } });
  state.works[w.work_id] = { isbn: v?.isbn, colors: img.ok ? await paletteOf(Buffer.from(await img.arrayBuffer())) : null };
  ok++;
  console.log(`  ${w.title}：${state.works[w.work_id].colors}`);
  await sleep(1000);
}
await saveJson(PATH, state);
console.log(`書影から色：${ok}件・書影なし ${none}件`);

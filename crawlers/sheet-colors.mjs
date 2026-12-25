// 管理表の作品（単行本）の色を、1巻の書影から取り出す。書影の場所は openBD（版元ドットコム）のAPIで調べ、なければ Google Books のAPIで調べる。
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
let ok = 0, none = 0;
for (const w of master.works.filter(w => !w.from_crawl && !w.from_memo)) {
  const v = firstVol.get(w.work_id);
  if (!v || (state.works[w.work_id]?.isbn === v.isbn && state.works[w.work_id]?.colors)) continue;
  let cover = null;
  try {
    const res = await fetch(`https://api.openbd.jp/v1/get?isbn=${v.isbn}`, { headers: { 'user-agent': USER_AGENT } });
    cover = (await res.json())?.[0]?.summary?.cover || null;
  } catch { /* 次へ */ }
  await sleep(1000);
  if (!cover) {
    try {
      const res = await fetch(`https://www.googleapis.com/books/v1/volumes?q=isbn:${v.isbn}`, { headers: { 'user-agent': USER_AGENT } });
      const links = (await res.json())?.items?.[0]?.volumeInfo?.imageLinks;
      cover = (links?.thumbnail || links?.smallThumbnail || '').replace(/^http:/, 'https:') || null;
    } catch { /* 次へ */ }
    await sleep(1000);
  }
  if (!cover) {
    // 国立国会図書館サーチの書影（巻のISBN・発売年月と同じく、NDLサーチから）
    try {
      const res = await fetch(`https://ndlsearch.ndl.go.jp/thumbnail/${v.isbn}.jpg`, { headers: { 'user-agent': USER_AGENT } });
      if (res.ok && /^image\//.test(res.headers.get('content-type') || '')) cover = `https://ndlsearch.ndl.go.jp/thumbnail/${v.isbn}.jpg`;
      else console.log(`  NDLの書影：HTTP ${res.status}`);
    } catch { /* 次へ */ }
    await sleep(1000);
  }
  if (!cover) { state.works[w.work_id] = { isbn: v.isbn, colors: null }; none++; console.log(`  ${w.title}：書影が見つかりません`); continue; }
  const img = await fetch(cover, { headers: { 'user-agent': USER_AGENT } });
  state.works[w.work_id] = { isbn: v.isbn, colors: img.ok ? await paletteOf(Buffer.from(await img.arrayBuffer())) : null };
  ok++;
  console.log(`  ${w.title}：${state.works[w.work_id].colors}`);
  await sleep(1000);
}
await saveJson(PATH, state);
console.log(`書影から色：${ok}件・書影なし ${none}件`);

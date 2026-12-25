// カドコミ（KADOKAWA） https://comic-walker.com/
// 確認（2026-12-26）：robots.txt は全体を許可（/api/・/auth/・/? だけ拒否）。規約に巡回の禁止なし。
// 作品の一覧は、検索エンジン向けに公開されているサイトマップ（sitemap-series.xml）から取る。作品ごとの更新日時も載っている。
// 作品ページは最初から中身が入って届く（ブラウザ不要）。ページに埋め込まれた作品情報から、作品名・作者・連載状態・
// 最初と最新の話（番号・日付）・作品画像（色を取るためだけ）を読む。/api/ は呼ばない。紹介文は保存しない。
// 作品ページには最初の数話と最新の数話しか出ないので、話の多い作品は途中が抜ける（全話数は記録する）。
import { decodeHtml, jstDate } from '../lib.mjs';

export const site = {
  site_id: 'kadocomi', name: 'カドコミ', url: 'https://comic-walker.com/', host: 'comic-walker.com', publisher: 'KADOKAWA',
  browser: false,
  maxPerRun: 1500, // 作品が8,000以上あるため、1回の巡回で詳しく見るのはここまで（残りは次回以降）
};
const BASE = 'https://comic-walker.com';
export const idFromUrl = (url) => (url.match(/comic-walker\.com\/detail\/(KC_\w+?_S)/) || [])[1] || null;

export async function listSerials(b) {
  const xml = await b.get(`${BASE}/sitemap-series.xml`);
  // 更新の新しい順に並べる（1回で見きれないとき、連載中の作品から先に見るため）
  const rows = [...xml.matchAll(/<loc>https:\/\/comic-walker\.com\/detail\/(KC_\w+?_S)<\/loc>\s*<lastmod>([^<]+)<\/lastmod>/g)]
    .map(m => [m[1], m[2]]).sort((a, b) => new Date(b[1]) - new Date(a[1]));
  const out = new Map();
  // 作品名は作品ページを読むまで分からないので空にしておく（読んだら作品名が入る）
  for (const [id, lastmod] of rows) if (!out.has(id)) out.set(id, { title: '', url: `${BASE}/detail/${id}`, list_date: lastmod });
  return out;
}

export async function readTitle(b, url) {
  const html = await b.get(url);
  const m = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
  if (!m) throw new Error('作品の情報が見つかりませんでした');
  const q = JSON.parse(m[1]).props.pageProps.dehydratedState.queries.find(x => /details\/work/.test(String(x.queryKey?.[0])));
  const d = q?.state?.data;
  if (!d?.work) throw new Error('作品の情報が見つかりませんでした');
  const w = d.work;
  const eps = new Map();
  for (const e of [...(d.firstEpisodes?.result || []), ...(d.latestEpisodes?.result || [])]) {
    if (eps.has(e.code)) continue;
    eps.set(e.code, {
      cid: e.code, label: (e.title || '').normalize('NFKC'), subtitle: e.subTitle || '',
      date: jstDate(e.updateDate), badge: null, n: e.internal?.episodeNo ?? null,
    });
  }
  const chapters = [...eps.values()].sort((a, b) => (a.n ?? 0) - (b.n ?? 0) || (a.date || '').localeCompare(b.date || '')).map(({ n, ...c }) => c);
  return {
    title: decodeHtml(w.title || ''), authors: (w.authors || []).map(a => a.name).filter(Boolean),
    total: d.latestEpisodes?.total ?? d.firstEpisodes?.total ?? chapters.length,
    schedule: '', next_update: null, chapters, volumes: [],
    status: w.serializationStatus || '', oneshot: !!w.isOneShot, rating: w.ratingLevel || '', language: w.language || '',
    thumb: w.thumbnail || w.bookCover || undefined,
  };
}

// ガンガンONLINE（スクウェア・エニックス） https://www.ganganonline.com/
// 確認（2026-12-26）：robots.txt なし。規約に巡回の禁止なし。ページは最初から中身が入って届く（ブラウザ不要）。
// 連載一覧（/rensai）と作品ページに埋め込まれた情報から、作品名・作者・更新日・話（番号・副題・公開期間）・作品画像（色を取るためだけ）を読む。
// 作品ページには、いま読める話と第1話などしか出ないため、途中の話が抜ける。
import { decodeHtml } from '../lib.mjs';

export const site = { site_id: 'gangan-online', name: 'ガンガンONLINE', url: 'https://www.ganganonline.com/', host: 'ganganonline.com', publisher: 'スクウェア・エニックス', browser: false };
const BASE = 'https://www.ganganonline.com';
export const idFromUrl = (url) => (url.match(/ganganonline\.com\/title\/(\d+)/) || [])[1] || null;
const pageData = (html) => {
  const m = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
  if (!m) throw new Error('ページの情報が見つかりませんでした');
  return JSON.parse(m[1]).props.pageProps.data;
};

export async function listSerials(b) {
  const d = pageData(await b.get(`${BASE}/rensai`));
  const out = new Map();
  for (const sec of d.titleSections || []) {
    for (const t of sec.titles || []) {
      if (!t.titleId || out.has(String(t.titleId))) continue;
      out.set(String(t.titleId), {
        title: decodeHtml(t.header || ''), url: `${BASE}/title/${t.titleId}`,
        list_date: (t.updated || '').replace(/更新$/, ''),
        thumb: t.imageUrl ? BASE + t.imageUrl : undefined,
        schedule: /曜/.test(sec.name || '') ? `毎週${(sec.name.match(/([月火水木金土日])曜/) || [])[1] || ''}曜` : '',
      });
    }
  }
  return out;
}

export async function readTitle(b, url) {
  const d = pageData(await b.get(url)).default;
  const chapters = (d.chapters || [])
    .filter(c => c.id && !/^次回更新/.test(c.mainText || ''))
    .map(c => {
      const start = (c.publishingPeriod || '').match(/^(\d{4})\.(\d{2})\.(\d{2})/);
      return { cid: String(c.id), label: (c.mainText || '').trim(), subtitle: (c.subText || '').replace(/^※.*$/, '').trim(), date: start ? `${start[1]}/${start[2]}/${start[3]}` : null, badge: null };
    })
    .sort((a, b) => Number(a.cid) - Number(b.cid));
  // 「原作／東夷(ファンタジア文庫　KADOKAWA刊)　漫画／棚橋なもしろ」のような書き方から、名前だけを取り出す
  const raw = String(d.author || '');
  const roles = [...raw.matchAll(/(?:原作|漫画|作画|キャラクター原案|原案|構成|著|脚本|作)[／/：:]\s*((?:[^　(（]|\([^)]*\)|（[^）]*）)+)/g)].map(m => m[1].replace(/[(（][^)）]*[)）]/g, '').trim());
  const authors = (roles.length ? roles : raw.split(/[／/　]/)).map(s => s.trim()).filter(Boolean);
  const next = (d.chapters || []).find(c => /^次回更新/.test(c.mainText || ''));
  const nx = next && next.mainText.match(/(\d{1,2})月(\d{1,2})日/);
  return { title: decodeHtml(d.titleName || ''), authors, total: null, schedule: '', next_update: nx ? [Number(nx[1]), Number(nx[2])] : null, chapters, volumes: [] };
}

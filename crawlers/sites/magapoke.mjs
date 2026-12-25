// マガポケ（講談社） https://pocket.shonenmagazine.com/
// 規約：巡回を禁じる条文はない（禁止は、漫画データの複製・埋め込み表示など）。robots.txt は全体を許可（Allow: /）。
// 作品ページの話の一覧は、ページを開いた後に読み込まれるため、ブラウザで開いて読む。内部API（api.pocket.shonenmagazine.com）は直接呼ばない。
// 作品ページには「最新の5話＋最初の5話」しか出ないので、話の多い作品は途中の話が抜ける（全話数は別に記録する）。
// 更新の見分け：サイトが検索エンジン向けに公開しているサイトマップ（sitemap_viewer）に載る、作品ごとの最新の話IDを見る。
import { USER_AGENT } from '../lib.mjs';

export const site = {
  site_id: 'magapoke', name: 'マガポケ', url: 'https://pocket.shonenmagazine.com/',
  host: 'shonenmagazine.com', publisher: '講談社',
};
const BASE = 'https://pocket.shonenmagazine.com';
export const idFromUrl = (url) => (url.match(/pocket\.shonenmagazine\.com\/title\/(\d+)/) || [])[1] || null;
const decode = s => (s || '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&#x2F;/g, '/').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();

async function latestIds() {
  const res = await fetch(`${BASE}/sitemap_viewer_1.xml`, { headers: { 'user-agent': USER_AGENT } });
  const xml = res.ok ? await res.text() : '';
  const m = new Map();
  for (const [, t, e] of xml.matchAll(/title\/(\d+)\/episode\/(\d+)/g)) if (!m.has(t) || Number(e) > Number(m.get(t))) m.set(t, e);
  return m;
}

export async function listSerials(b) {
  const page = await b.visit(`${BASE}/series`);
  const html = await page.content();
  const latest = await latestIds();
  const out = new Map();
  let day = '';
  for (const m of html.matchAll(/<h3 class="c-ttl">([^<]*)<\/h3>|<a href="(\/title\/(\d+)\/episode\/\d+)" class="c-series-item">([\s\S]*?)<\/a>/g)) {
    if (m[1] !== undefined) { day = decode(m[1]); continue; }
    const [, , href, id, inner] = m;
    if (out.has(id)) continue;
    const title = decode((inner.match(/c-series-item__ttl">([\s\S]*?)<\/h3>/) || [])[1]);
    const author = decode((inner.match(/c-series-item__name">([\s\S]*?)<\/p>/) || [])[1]);
    if (!title) continue;
    const thumb = (inner.match(/<img src="(https:[^"]+)"/) || [])[1];
    out.set(id, { title, url: BASE + href, author, thumb, schedule: /^[月火水木金土日]曜日$/.test(day) ? `毎週${day[0]}曜` : '', list_date: latest.get(id) || '' });
  }
  return out;
}

export async function readTitle(b, url) {
  const page = await b.visit(url);
  await page.waitForSelector('li.c-episode-items__item', { timeout: 15000 }).catch(() => {});
  const items = await page.$$eval('li.c-episode-items__item a.c-episode-item', as => as.map(a => ({
    href: a.getAttribute('href'),
    ttl: a.querySelector('.c-episode-item__ttl')?.innerText.trim() || '',
    date: a.querySelector('.c-episode-item__date')?.innerText.trim() || null,
  })));
  // 作品の情報は「全N話」より前にある（後ろは「あなたへのオススメ」など別の作品）
  const all = await page.evaluate(() => document.body.innerText);
  const cut = all.search(/全\s*\d+\s*話/);
  const text = cut > 0 ? all.slice(0, cut + 20) : all;
  const total = Number((text.match(/全\s*(\d+)\s*話/) || [])[1]) || null;
  const schedule = ((text.match(/最新話更新：([^\n]+)/) || [])[1] || '').trim();
  const nx = text.match(/次回(?:無料)?更新は(\d{1,2})\/(\d{1,2})/);
  const authors = decode((await page.content()).match(/c-episode-detail__author[^>]*>([\s\S]*?)<\//)?.[1] || '').split(/[/／]/).map(s => s.replace(/^[^/]*?[／/]?(漫画|原作|作画|キャラクター原案|構成|歴史監修|取材協力)\/?/, '').trim()).filter(Boolean);
  const chapters = items.map(it => {
    const m = it.ttl.match(/^【([^】]*)】\s*(.*)$/);
    const head = m ? m[1] : it.ttl, sub = m ? m[2] : '';
    return { cid: (it.href.match(/episode\/(\d+)/) || [])[1] || null, label: head, subtitle: sub, date: it.date, badge: null };
  });
  chapters.sort((a, b) => Number(a.cid) - Number(b.cid));
  return { title: '', authors, total, schedule, next_update: nx ? [Number(nx[1]), Number(nx[2])] : null, chapters, volumes: [] };
}

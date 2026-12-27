// コミックノーラ（Gakken） https://nora.gakken.jp/  確認（2026-12-27）：robots.txt・サイトの方針に自動の読み取りを禁じる記載なし
import { makeListSite, pick } from '../list-site.mjs';
const m = makeListSite({
  site: { site_id: 'nora', name: 'コミックノーラ', url: 'https://nora.gakken.jp/', host: 'nora.gakken.jp', publisher: 'Gakken' },
  link: /^\/comic\/page-([\w-]+)\/?$/, url: id => `https://nora.gakken.jp/comic/page-${id}/`,
  pages: { url: n => `https://nora.gakken.jp/comic/${n > 1 ? `page/${n}/` : ''}`, light: 5, max: 10 },
  fields: {
    date: h => pick(h, /<time[^>]*>([\s\S]*?)<\/time>/),
    schedule: h => { const s = pick(h, /class="chip[^"]*">([\s\S]*?)<\/p>/); return /^毎週.曜/.test(s) ? s.match(/^毎週.曜/)[0] : /^第([\d])[・、](\d)(.)曜/.test(s) ? s.replace(/^第\d[・、]\d(.)曜.*/, '隔週$1曜') : ''; },
    kind: h => /完結/.test(pick(h, /class="chip[^"]*">([\s\S]*?)<\/p>/)) ? '完結' : /読切|読み切り/.test(pick(h, /class="chip[^"]*">([\s\S]*?)<\/p>/)) ? '読切' : '',
  },
  read: h => (h.replace(/<[^>]+>/g, '\n').match(/作家名[：:]\s*([^\n]+)/) || [])[1] || '',
});
export const { site, idFromUrl, listSerials, listOneshots, listFinished, readTitle } = m;

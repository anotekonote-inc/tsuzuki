// コミックポルカ（一二三書房） https://www.123hon.com/polca/  確認（2026-12-27）：robots.txt に禁止なし。利用規約のページは見つからなかった
// トップの更新一覧だけを読む（作者は一覧にも作品ページにも決まった形で出ていないため空）
import { makeListSite, pick } from '../list-site.mjs';
const m = makeListSite({
  site: { site_id: 'polca', name: 'コミックポルカ', url: 'https://www.123hon.com/polca/', host: 'www.123hon.com', publisher: '一二三書房' },
  link: /^\/polca\/web-comic\/([\w-]+)\/?$/, url: id => `https://www.123hon.com/polca/web-comic/${id}/`,
  pages: ['https://www.123hon.com/polca/'],
  fields: { title: h => pick(h, /<h3>([\s\S]*?)<\/h3>/).replace(/\s*(第\s*[\d０-９.]+(-\d+)?\s*話.*|最終話.*|プロローグ)$/, '').replace(/【休載.*?】$/, ''), date: h => pick(h, /class="date">([\s\S]*?)<\/div>/) },
});
export const { site, idFromUrl, listSerials, listOneshots, listFinished, readTitle } = m;

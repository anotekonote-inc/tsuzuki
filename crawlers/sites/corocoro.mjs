// 週刊コロコロコミック（小学館） https://www.corocoro.jp/  確認（2026-12-27）：robots.txt・利用規約に自動の読み取りを禁じる記載なし
import { makeListSite, pick } from '../list-site.mjs';
const m = makeListSite({
  site: { site_id: 'corocoro', name: '週刊コロコロコミック', url: 'https://www.corocoro.jp/', host: 'www.corocoro.jp', publisher: '小学館', browser: true },
  link: /^\/title\/(\d+)$/, url: id => `https://www.corocoro.jp/title/${id}`,
  pages: ['https://www.corocoro.jp/rensai'], tabs: true,
  fields: { title: h => pick(h, /<img[^>]+alt="([^"]+?) の作品サムネイル"/), author: () => '' },
  // ページの題名は「作品名 作者名 | 週刊コロコロコミック」。作品名の部分は一覧と同じなので、残りが作者
  read: (h, t) => { const s = pick(h, /<title>([\s\S]*?)<\/title>/).split(' | ')[0]; return t && s.startsWith(t) ? s.slice(t.length).trim() : ''; },
});
export const { site, idFromUrl, listSerials, listOneshots, listFinished, readTitle } = m;

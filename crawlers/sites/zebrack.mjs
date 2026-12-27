// ゼブラック（集英社） https://zebrack-comic.shueisha.co.jp/  確認（2026-12-27）：robots.txt に禁止なし。利用規約は巡回を名指しでは禁じていないが、「私的利用の範囲を超える使用」を禁じる条文がある（ジャンプ＋と同じ）
//   → 公開の発表前に弁護士へ確認する予定。止めるときは groups.mjs から外す。連載の一覧（1ページ）だけを読み、総合書店の部分は読まない
import { makeListSite, pick } from '../list-site.mjs';
const m = makeListSite({
  site: { site_id: 'zebrack', name: 'ゼブラック', url: 'https://zebrack-comic.shueisha.co.jp/', host: 'zebrack-comic.shueisha.co.jp', hosts: ['zebrack-comic.com'], publisher: '集英社', browser: true },
  link: /^\/title\/(\d+)$/, url: id => `https://zebrack-comic.shueisha.co.jp/title/${id}`,
  pages: ['https://zebrack-comic.shueisha.co.jp/rensai'], tabs: true, panel: 'div[style*="flex: 0 0 100%"]',
  fields: { title: h => pick(h, /<img[^>]+alt="([^"]+?)のサムネイル"/), author: () => '' },
});
export const { site, idFromUrl, listSerials, listOneshots, listFinished, readTitle } = m;

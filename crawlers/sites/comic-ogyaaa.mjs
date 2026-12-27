// コミックオギャー!! https://comic-ogyaaa.com/
// 確認（2026-12-25）：robots.txt で巡回の禁止なし。規約ページは見つからず。サイトが自動のアクセスを断っていないことも確認済み。
// GigaViewer のサイトなので、公式のRSSだけを読む（共通部品：gigaviewer.mjs）。
import { makeGigaViewer } from './gigaviewer.mjs';
const g = makeGigaViewer({ site_id: 'comic-ogyaaa', name: 'コミックオギャー!!', url: 'https://comic-ogyaaa.com/', host: 'comic-ogyaaa.com', publisher: '' });
export const { site, idFromUrl, listSerials, listOneshots, listFinished, readTitle } = g;

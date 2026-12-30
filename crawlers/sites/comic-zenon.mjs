// ゼノンプラス https://comic-zenon.com/
// 確認（2026-12-25）：robots.txt で巡回の禁止なし。規約に巡回の禁止なし。サイトが自動のアクセスを断っていないことも確認済み。
// GigaViewer のサイトなので、公式のRSSだけを読む（共通部品：gigaviewer.mjs）。
// 新人賞のページ（/series/newcomer）も読む（2026-12-30に確認：robots.txt なし、ページに断り書きなし）。
import { makeGigaViewer } from './gigaviewer.mjs';
const g = makeGigaViewer({ site_id: 'comic-zenon', name: 'ゼノンプラス', url: 'https://comic-zenon.com/', host: 'comic-zenon.com', publisher: 'コアミックス' }, { awards: ['/series/newcomer'] });
export const { site, idFromUrl, listSerials, listOneshots, listFinished, readTitle } = g;

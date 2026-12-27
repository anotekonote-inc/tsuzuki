// コミックガルド https://comic-gardo.com/
// 確認（2026-12-25）：robots.txt で巡回の禁止なし。規約（オーバーラップ）に巡回の禁止なし。サイトが自動のアクセスを断っていないことも確認済み。
// GigaViewer のサイトなので、公式のRSSだけを読む（共通部品：gigaviewer.mjs）。
import { makeGigaViewer } from './gigaviewer.mjs';
const g = makeGigaViewer({ site_id: 'comic-gardo', name: 'コミックガルド', url: 'https://comic-gardo.com/', host: 'comic-gardo.com', publisher: 'オーバーラップ' });
export const { site, idFromUrl, listSerials, listOneshots, listFinished, readTitle } = g;

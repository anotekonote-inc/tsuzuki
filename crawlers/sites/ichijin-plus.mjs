// 一迅プラス（2026年12月時点で https://ichicomi.com/ に移転）
// 確認（2026-12-25）：robots.txt で巡回の禁止なし。規約に巡回の禁止なし。サイトが自動のアクセスを断っていないことも確認済み。
// GigaViewer のサイトなので、公式のRSSだけを読む（共通部品：gigaviewer.mjs）。
import { makeGigaViewer } from './gigaviewer.mjs';
const g = makeGigaViewer({ site_id: 'ichijin-plus', name: '一迅プラス', url: 'https://ichicomi.com/', host: 'ichicomi.com', publisher: '一迅社' });
export const { site, idFromUrl, listSerials, listOneshots, listFinished, readTitle } = g;

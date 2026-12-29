// サンデーうぇぶり（小学館） https://www.sunday-webry.com/
// 規約：巡回を名指しで禁じる条文はない。「営業、宣伝、広告、勧誘、その他営利を目的とする行為」を禁じる条文があるため、
//   収益化の前に確認するのが安全。robots.txt：なし（404）。公式のRSSだけを読む。
// 新人賞のページ（/newcomer）も読む（2026-12-30に確認：robots.txt なし、ページに断り書きなし）。
import { makeGigaViewer } from './gigaviewer.mjs';
const g = makeGigaViewer({ site_id: 'sunday-webry', name: 'サンデーうぇぶり', url: 'https://www.sunday-webry.com/', host: 'sunday-webry.com', publisher: '小学館' }, { awards: ['/newcomer'] });
export const { site, idFromUrl, listSerials, listOneshots, listFinished, readTitle } = g;

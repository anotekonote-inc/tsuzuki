// 水曜日はまったりダッシュエックスコミック（ニコニコ漫画の公式レーベル） https://manga.nicovideo.jp/official/dashcomic
import { makeNico } from './niconico.mjs';
const g = makeNico('dashcomic', { site_id: 'nico-dashcomic', name: '水曜日はまったりダッシュエックスコミック', url: 'https://manga.nicovideo.jp/official/dashcomic', host: 'manga.nicovideo.jp', publisher: '集英社' });
export const { site, idFromUrl, listSerials, readTitle } = g;

// きららベース（ニコニコ漫画の公式レーベル） https://manga.nicovideo.jp/official/kirara
import { makeNico } from './niconico.mjs';
const g = makeNico('kirara', { site_id: 'nico-kirara', name: 'きららベース', url: 'https://manga.nicovideo.jp/official/kirara', host: 'manga.nicovideo.jp', publisher: '芳文社' });
export const { site, idFromUrl, listSerials, readTitle } = g;

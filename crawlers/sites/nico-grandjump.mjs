// いま、グランドジャンプって!!（ニコニコ漫画の公式レーベル） https://manga.nicovideo.jp/official/grandjump
import { makeNico } from './niconico.mjs';
const g = makeNico('grandjump', { site_id: 'nico-grandjump', name: 'いま、グランドジャンプって!!', url: 'https://manga.nicovideo.jp/official/grandjump', host: 'manga.nicovideo.jp', publisher: '集英社' });
export const { site, idFromUrl, listSerials, readTitle } = g;

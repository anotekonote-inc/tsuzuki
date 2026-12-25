// comic POOL（pixivコミックの掲載誌） https://comic.pixiv.net/magazines/113
import { makePixiv } from './pixiv-comic.mjs';
const g = makePixiv('113', { site_id: 'pixiv-pool', name: 'comic POOL', url: 'https://comic.pixiv.net/magazines/113', host: 'comic.pixiv.net', publisher: '' });
export const { site, idFromUrl, listSerials, readTitle } = g;

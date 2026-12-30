// 国立国会図書館のデータを、作品ごとの行（data/ndl/月.json の形）にまとめる。ndl-marc.mjs と ndl-books.mjs で使う
export const plain = s => (s || '').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');

// 「尾田栄一郎 著」「原作:A 漫画:B」などから、名前だけを取り出す（編者・訳者は除く）
// 名前の後ろに付く役割（「原作」「漫画・キャラクター原案」「原作イラスト」など）
const ROLE = '(?:原作|漫画|マンガ|まんが|作画|劇画|著|作|画|原案|キャラクター|デザイン|イラスト(?:レーター)?|構成|脚本|脚色|ネーム|コンテ|原著|ストーリー|シナリオ|文|絵|制作|監修|協力|企画|演出|コミカライズ|コミック|医療|他|ほか)+';
const ROLE_AT_END = new RegExp(`\\s+${ROLE}(?:・${ROLE})*$`, 'u');
export function people(list) {
  const out = [];
  for (const raw of list) for (const part of raw.split(/[,，;；]|\s{2,}/)) {
    if (/編|訳|監修|協力|デザイン|解説|企画/.test(part) && !/原作|漫画|作画|著/.test(part)) continue;
    const name = part.trim().replace(/[,.、]+$/, '').replace(/[\[［(（][^\]］)）]*[\]］)）]/g, '').replace(/(原作|漫画|作画|著者?|作|画|原案|キャラクター原案|キャラクターデザイン|構成|脚本|ネーム|原著)\s*[:：]/g, '').trim().replace(ROLE_AT_END, '').trim();
    if (name && name.length <= 30 && !out.includes(name)) out.push(name);
  }
  return out.slice(0, 3);
}

export const KEYS = ['title', 'kana', 'authors', 'publisher', 'label', 'max_volume', 'books', 'adult'];
// 作品ごとにまとめる：作品名＋最初の作者。巻数は、巻の番号のいちばん大きいもの（番号がなければ冊数）。adult は「成年コミック」の印
export function toRows(books) {
  const works = new Map();
  for (const b of books) {
    const k = `${plain(b.title)}/${plain(b.authors[0] || '')}`;
    const w = works.get(k) || works.set(k, { title: b.title, kana: b.kana, authors: b.authors, publisher: b.publisher, label: b.label, max: 0, n: 0, adult: 0 }).get(k);
    const num = Number((b.vol.normalize('NFKC').match(/\d+/) || [])[0] || 0);
    w.max = Math.max(w.max, num < 400 ? num : 0); w.n++; if (b.adult) w.adult = 1;
  }
  return [...works.values()].map(w => [w.title, w.kana, w.authors.join('、'), w.publisher, w.label, w.max, w.n, w.adult]);
}

// 漫画のレーベルから出ていても、漫画ではない本（画集・ポストカード・ファンブック・小説版など）。副題まで含めた作品名で見る
//   「小説」「レシピ」「図鑑」「ファン」などの言葉だけでは決めない（「小説家」「〜の図鑑」など、本物の漫画の題名に多いため）
const NOT_MANGA = /(?<!映)画集|ポストカード|ファン\s*ブック|fan\s*book|ガイド\s*ブック|guide\s*book|visual\s*book|ビジュアルブック|キャラクターブック|設定資料|イラスト(?:コレクション|集|ブック)|公式[^\s]*(?:図鑑|レシピ|ガイド)|(?:部|代表)ガイド|塗り絵|ぬりえ|カレンダー$/i;
export const notManga = full => { const t = (full || '').normalize('NFKC').trim(); return NOT_MANGA.test(t) || /^[〈<「]?(?:小説|ノベル)(?!家)/.test(t); };

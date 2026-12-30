// 作品名に読みがなが付いている作品を見つけて、「名前」だけの作品にそろえる。
//   例：「BLUE GIANT MOMENTUM（ブルー ジャイアント モメンタム）」と「BLUE GIANT MOMENTUM」は同じ作品
// 決まり
//   - 読みがなを外した名前の作品がほかにあり、作者も1人は同じときだけ外す（ほかにない作品の名前は、そのままにする）
//   - かっこの中が読みがなでないもの（「（新）」「〈完全版〉」「（そしてもっと）」など）は、別の作品や別の版かもしれないので触らない
// ここでは名前をそろえるだけ。同じ名前・同じ作者になった作品を1つにまとめるのは build.mjs と crawl-merge.mjs
export const plainTitle = s => (s || '').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');

// 作品名も作者の1人も同じ2つの作品が、本当に同じ作品か（authorsA・authorsB は作者名の並び）
// 原作者だけが同じで、漫画を描いた人が違う作品（ますむらひろしの『銀河鉄道の夜』と、まんがで読破の『銀河鉄道の夜』など）は、別の作品
// 見分け方：どちらにも相手にいない作者がいて、しかも先頭の作者（ふつうは漫画を描いた人）が相手にいないなら、別の作品とみなす
export function sameWork(authorsA, authorsB, key = plainTitle) {
  const clean = l => l.map(a => key((a || '').replace(/[（(].*?[）)]/g, ''))).filter(Boolean);
  const a = clean(authorsA), b = clean(authorsB);
  if (!a.some(x => b.includes(x))) return false;
  const near = (x, y) => x.includes(y) || y.includes(x) || (x.length === y.length && x.length >= 3 && [...x].filter((c, i) => c !== y[i]).length === 1); // 字の書きまちがい1つまでは同じ人
  const within = (l, m) => l.every(x => m.some(y => near(x, y)));
  if (within(a, b) || within(b, a)) return true;
  return b.some(y => near(a[0], y)) && a.some(x => near(b[0], x));
}

const BRACKETS = /[(\[〈<《【]([^()\[\]〈〉<>《》【】]+)[)\]〉>》】]/gu;
// 読みがなに見えても、版やレーベルの名前などのもの
const NOT_READING = /コミック|ブックス|カラー|モノクロ|タテヨミ|ノベル|アンソロジー|シーズン|シリーズ|リメイク/;
// 英字や漢字で読み・別の書き方が付いている作品は、機械では「別の版」と見分けられないので、1つずつ書く
const ALSO_READING = new Set(['エルドライブ【elDLIVE】', 'エルドライブ[elDLIVE]', 'エルドライブ【élDLIVE】', 'エルドライブ【ēlDLIVE】', 'テラフォーマーズ[TERRA FORMARS]',
  '魔法騎士(MAGIC KNIGHT)レイアース', '愛人[AI-REN]', 'ノイズ【noise】', 'キン肉マンII世(Second generations)', '炎炎ノ消防隊 (炎炎の消防隊)', 'オトメン(乙男)'].map(s => s.normalize('NFKC')));

// 読みがなを外した名前と、外した読みがな。読みがなが付いていなければ null
export function splitReading(title, authors = []) {
  const t = (title || '').normalize('NFKC');
  if (!/[(\[〈<《【]/.test(t)) return null;
  const names = authors.map(plainTitle);
  const readings = [];
  const base = t.replace(BRACKETS, (all, inside, at) => {
    const before = t.slice(0, at).trimEnd().at(-1) || '';
    const kana = /^[\p{sc=Hiragana}\p{sc=Katakana}ー・･\s、。!?~〜=\-&]+$/u.test(inside) && /[\p{sc=Hiragana}\p{sc=Katakana}]/u.test(inside);
    // 読みがなは、漢字・英字・数字のすぐ後ろに付く（かなの後ろのかっこは、副題や作者名のことが多い）
    const isReading = ALSO_READING.has(t) || (kana && /[\p{sc=Han}\p{sc=Latin}\p{N}!?。]/u.test(before) && !NOT_READING.test(inside) && !names.includes(plainTitle(inside)));
    if (!isReading) return all;
    readings.push(inside.trim());
    return ' ';
  });
  if (!readings.length) return null;
  // 外したあとに残る空白は、もとの名前に空白がなかったところでは詰める
  const tidy = base.replace(/\s+/g, ' ').replace(/(?<=[^\x00-\x7f]) | (?=[^\x00-\x7f])/g, m => (/\s/.test(t.replace(BRACKETS, '')) ? m : '')).trim();
  return plainTitle(tidy) ? { base: tidy, reading: readings.join(' ') } : null;
}

// items：{ title, authors: [名前], rename(作品名) } の並び。名前をそろえた作品の「作品名（記号などを除いた形）→ [{ 外した読みがな, 作者 }]」を返す
export function alignReadings(items) {
  const bare = new Map(); // 読みがなの付いていない作品名 → [{ title, names }]
  const withReading = [];
  for (const it of items) {
    const s = splitReading(it.title, it.authors);
    if (s) { withReading.push([it, s]); continue; }
    const k = plainTitle(it.title);
    if (!bare.has(k)) bare.set(k, []);
    bare.get(k).push({ title: it.title, names: it.authors.map(plainTitle).filter(Boolean) });
  }
  const aligned = new Map();
  const full = new Map(); // 読みがなまで続けて書いた形（「MWムウ」など）→ そろえた作品
  for (const [it, s] of withReading) {
    const k = plainTitle(s.base), names = it.authors.map(plainTitle).filter(Boolean);
    const same = (bare.get(k) || []).find(b => b.names.some(n => names.includes(n)));
    if (!same) continue;
    if (!aligned.has(k)) aligned.set(k, []);
    aligned.get(k).push({ reading: s.reading, names });
    const f = plainTitle(it.title);
    if (!full.has(f)) full.set(f, { title: same.title, names: new Set() });
    names.forEach(n => full.get(f).names.add(n));
    it.rename(same.title);
  }
  // かっこなしで読みがなを続けて書いた同じ作品（「MW ムウ」など）も、同じ名前にそろえる。作者の書かれていないデータは、名前が同じなら同じ作品とみなす（build.mjs と同じ決まり）
  for (const it of items) {
    const f = full.get(plainTitle(it.title));
    if (!f) continue;
    const names = it.authors.map(plainTitle).filter(Boolean);
    if ((!names.length || names.some(n => f.names.has(n)))) it.rename(f.title);
  }
  return aligned;
}

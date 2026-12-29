// 設定（コレクションを含む）を、2台の端末の分で合わせる。
// base（前に合わせたときの控え）と比べて、どちらかが変えた項目はその変更を使う。両方が変えた項目は新しい方を使う。
// 並び（コレクションの中身・使わないサービスなど）は、両方の「足した・外した」を反映する。
// 控えがないとき（はじめてログインしたとき）は、外したかどうかが分からないので、両方の中身を足し合わせる
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const isEmpty = (v) => v == null || (Array.isArray(v) && v.length === 0);
const isList = (v) => Array.isArray(v) && v.every(x => typeof x === 'string');

// a の並びを先に、b にだけある分を後ろへ。base にあったのに片方から消えたものは、外したとみなす
function mergeList(base, a = [], b = []) {
  const was = new Set(base || []), inA = new Set(a), inB = new Set(b);
  return [...a.filter(k => inB.has(k) || !was.has(k)), ...b.filter(k => !inA.has(k) && !was.has(k))];
}

function mergeCollections(base, a = [], b = []) {
  const at = (list, id) => (list || []).find(c => c.id === id);
  const out = [];
  for (const id of mergeList((base || []).map(c => c.id), a.map(c => c.id), b.map(c => c.id))) {
    const x = at(a, id), y = at(b, id), w = at(base, id);
    if (!x || !y) { out.push(x || y); continue; }
    out.push({ ...y, ...x, name: w && same(x.name, w.name) ? y.name : x.name, items: mergeList(w?.items, x.items, y.items) });
  }
  return out;
}

const UNION = ['toasts_seen', 'hints_seen', 'fav_ever']; // 増えるだけの並び

// 変わりがなければ theirs をそのまま返す（呼び出し側は、同じものなら書き込まない）
export function mergeSettings(base, mine, theirs) {
  if (mine._u && mine._u === theirs._u) return theirs;
  const mineNewer = (mine._u || '') > (theirs._u || '');
  const [newer, older] = mineNewer ? [mine, theirs] : [theirs, mine];
  const out = {};
  for (const k of new Set([...Object.keys(older), ...Object.keys(newer)])) {
    const n = newer[k], o = older[k], w = base?.[k];
    if (k === '_u') continue;
    if (k === 'collections') out[k] = mergeCollections(w, n, o);
    else if (UNION.includes(k)) out[k] = [...new Set([...(n || []), ...(o || [])])];
    else if (!base) out[k] = isEmpty(n) && !isEmpty(o) ? o : n;
    else if (isList(n) && isList(o)) out[k] = mergeList(w, n, o);
    else out[k] = same(n, w) ? o : n;
    if (out[k] === undefined) delete out[k];
  }
  const keys = new Set([...Object.keys(out), ...Object.keys(theirs)]);
  keys.delete('_u');
  if ([...keys].every(k => same(out[k], theirs[k]))) return theirs;
  // 合わせた結果は、どちらの端末の設定よりも新しい扱いにする
  const top = [mine._u, theirs._u, new Date().toISOString()].filter(Boolean).sort().pop();
  out._u = top === mine._u || top === theirs._u ? new Date(Date.parse(top) + 1).toISOString() : top;
  return out;
}
